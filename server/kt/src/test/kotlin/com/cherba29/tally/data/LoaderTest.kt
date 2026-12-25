package com.cherba29.tally.data

import app.cash.turbine.test
import com.cherba29.tally.core.Balance
import com.cherba29.tally.core.MonthName.MAR
import com.cherba29.tally.statement.TransactionStatement
import com.cherba29.tally.utils.WatchResult
import com.cherba29.tally.utils.root
import com.cherba29.tally.utils.watchedEventFlow
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.engine.coroutines.testScheduler
import io.kotest.engine.spec.tempdir
import io.kotest.matchers.comparables.shouldBeLessThan
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.types.shouldBeInstanceOf
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.launch
import kotlinx.datetime.LocalDate
import java.io.IOException
import java.nio.file.Path
import java.nio.file.Paths
import kotlin.io.path.createFile
import kotlin.io.path.div
import kotlin.io.path.writeText
import kotlin.time.Duration
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.seconds
import kotlin.time.TestTimeSource

@OptIn(ExperimentalCoroutinesApi::class)
class LoaderTest : DescribeSpec({
  describe("loadBudget") {
    it("just single account") {
      val tallyPath = tempdir("tally-", keepOnFailure = false).toPath()
      (tallyPath / "file2.yaml").createFile().writeText(
        """
        name: test-account
        owner: [someone]
        path: [external]
        opened_on: Mar2019
        balances:
          - { grp: Mar2019, date: 2019-03-01, camt: 100.00 }
        """.trimIndent()
      )

      Loader(tallyPath.watchedEventFlow { true }).use { loader ->
        val result = loader.budget()

        result.nodeToStatement.size shouldBe 3
        val accountNode = result.tree[listOf("someone", "external", "test-account")]
        val tranStatement = result.nodeToStatement[accountNode]?.get(MAR / 2019)!!
        tranStatement.monthRange shouldBe MAR / 2019..MAR / 2019

        tranStatement.startBalance shouldBe Balance(
          10000,
          LocalDate(2019, 3, 1),
          Balance.Type.CONFIRMED
        )
      }
    }

    describe("load") {
      it("just single account") {
        val tallyPath = tempdir("tally-", keepOnFailure = false).toPath()
        (tallyPath / "file2.yaml").createFile().writeText(
          """
          name: test-account
          owner: [someone]
          path: [external]
          opened_on: Mar2019
          balances:
            - { grp: Mar2019, date: 2019-03-01, camt: 100.00 }
          """.trimIndent()
        )

        val result = Loader.loadFrom(tallyPath)

        result.nodeToStatement.size shouldBe 3
        val tranStatement =
          result.nodeToStatement[result.tree[listOf("someone", "external", "test-account")]]?.get(MAR / 2019)!!
        tranStatement.monthRange shouldBe MAR / 2019..MAR / 2019

        tranStatement.startBalance shouldBe Balance(
          10000,
          LocalDate(2019, 3, 1),
          Balance.Type.CONFIRMED
        )
      }
    }

    describe("reloads when changed") {
      coroutineTestScope = true

      it("reloads when added") {
        val testTimeSource = TestTimeSource()
        val channel = Channel<WatchResult>(Channel.BUFFERED)
        val rootPath = Paths.get("/tmp")
        val relativePath = Paths.get("file.yaml")
        channel.trySend(WatchResult(rootPath, relativePath, WatchResult.Action.ADD)).isSuccess shouldBe true
        val processedBudget = mockk<ProcessedBudget> {
          var count = 1
          val startTime = testTimeSource.markNow()
          var mockLoadedOn: Duration? = null
          every { timeSource } answers { testTimeSource }
          every { loadedOn } answers { mockLoadedOn }
          every { addFile(any<Path>(), any()) } answers { }
          every { reProcess() } answers { mockLoadedOn = startTime.elapsedNow() }
          every { dataPayload } answers {
            mockk<Budget> {
              every { tree } returns root(Profile()) { leaf("testAccount${count++}", Profile()) }
            }
          }
        }

        testTimeSource += 50.seconds
        Loader(channel.receiveAsFlow(), this, testTimeSource, processedBudget).use { loader ->
          channel.trySend(WatchResult(rootPath, null, WatchResult.Action.REPROCESS)).isSuccess shouldBe true

          val result1 = loader.budget()
          result1.tree shouldBe root(Profile()) { leaf("testAccount1", Profile()) }
          val loadedOn = loader.loadedOn
          loader.loadedOn shouldBe 50.seconds

          testTimeSource += 10.seconds

          channel.trySend(WatchResult(rootPath, relativePath, WatchResult.Action.REPROCESS)).isSuccess shouldBe true
          testTimeSource += 10.seconds

          testScheduler.advanceTimeBy(1000)

          // Now new reloaded budget.
          loadedOn!! shouldBeLessThan loader.loadedOn!!
          loader.loadedOn shouldBe 70.seconds

          val result2 = loader.budget()
          result2.tree shouldBe root(Profile()) { leaf("testAccount2", Profile()) }

          verify { processedBudget.addFile(rootPath, relativePath) }
          verify(exactly = 2) { processedBudget.reProcess() }
        }
      }

      it("reloads when removed") {
        val testTimeSource = TestTimeSource()
        val channel = Channel<WatchResult>(Channel.BUFFERED)
        val rootPath = Paths.get("/tmp")
        val relativePath = Paths.get("file1.yaml")
        channel.trySend(WatchResult(rootPath, relativePath, WatchResult.Action.ADD)).isSuccess shouldBe true
        val processedBudget = mockk<ProcessedBudget> {
          var count = 1
          val startTime = testTimeSource.markNow()
          var mockLoadedOn: Duration? = null
          every { timeSource } answers { testTimeSource }
          every { loadedOn } answers { mockLoadedOn }
          every { addFile(any<Path>(), any()) } answers { }
          every { removeFile(any()) } answers { }
          every { reProcess() } answers { mockLoadedOn = startTime.elapsedNow() }
          every { dataPayload } answers {
            mockk<Budget> {
              every { tree } returns root(Profile()) { leaf("testAccount${count++}", Profile()) }
            }
          }
        }

        testTimeSource += 50.seconds
        Loader(channel.receiveAsFlow(), this, testTimeSource, processedBudget).use { loader ->
          channel.trySend(WatchResult(rootPath, null, WatchResult.Action.REPROCESS)).isSuccess shouldBe true

          val result1 = loader.budget()
          result1.tree shouldBe root(Profile()) { leaf("testAccount1", Profile()) }
          val loadedOn = loader.loadedOn
          loader.loadedOn shouldBe 50.seconds

          testTimeSource += 10.seconds

          channel.trySend(WatchResult(rootPath, relativePath, WatchResult.Action.REMOVE)).isSuccess shouldBe true
          testTimeSource += 10.seconds

          testScheduler.advanceTimeBy(1000)

          // Now new reloaded budget.
          loadedOn!! shouldBeLessThan loader.loadedOn!!
          loader.loadedOn shouldBe 70.seconds

          val result2 = loader.budget()
          result2.tree shouldBe root(Profile()) { leaf("testAccount2", Profile()) }

          verify { processedBudget.addFile(rootPath, relativePath) }
          verify(exactly = 2) { processedBudget.reProcess() }
        }
      }

      it("captures add file error and recovers once fixed") {
        val testTimeSource = TestTimeSource()
        val channel = Channel<WatchResult>(Channel.BUFFERED)
        val rootPath = Paths.get("/tmp")
        val relativePath = Paths.get("file.yaml")
        channel.trySend(WatchResult(rootPath, relativePath, WatchResult.Action.ADD)).isSuccess shouldBe true
        var addFileFails = false
        val processedBudget = mockk<ProcessedBudget> {
          var count = 1
          val startTime = testTimeSource.markNow()
          var mockLoadedOn: Duration? = null
          every { timeSource } answers { testTimeSource }
          every { loadedOn } answers { mockLoadedOn }
          every { addFile(any<Path>(), any()) } answers {
            if (addFileFails) throw IllegalArgumentException("error in $relativePath")
          }
          every { reProcess() } answers { mockLoadedOn = startTime.elapsedNow() }
          every { dataPayload } answers {
            mockk<Budget> {
              every { tree } returns root(Profile()) { leaf("testAccount${count++}", Profile()) }
            }
          }
        }
        testTimeSource += 50.seconds
        Loader(channel.receiveAsFlow(), this, testTimeSource, processedBudget).use { loader ->
          channel.trySend(WatchResult(rootPath, null, WatchResult.Action.REPROCESS)).isSuccess shouldBe true
          testTimeSource += 100.seconds

          val result1 = loader.budget()
          result1.tree shouldBe root(Profile()) { leaf("testAccount1", Profile()) }
          loader.loadedOn shouldBe 150.seconds

          // Trigger error on reprocess
          addFileFails = true
          testTimeSource += 100.seconds
          channel.trySend(WatchResult(rootPath, relativePath, WatchResult.Action.REPROCESS)).isSuccess shouldBe true
          testScheduler.advanceTimeBy(1000)

          loader.loadedOn shouldBe 150.seconds // Should not change since add file fails.
          val ex = shouldThrow<BudgetLoadingException> { loader.budget() }
          ex.message shouldContain "error in file.yaml"

          // Fix error and reprocess
          addFileFails = false
          testTimeSource += 50.seconds
          channel.trySend(WatchResult(rootPath, relativePath, WatchResult.Action.REPROCESS)).isSuccess shouldBe true
          testScheduler.advanceTimeBy(1000)

          loader.loadedOn shouldBe 300.seconds
          val result2 = loader.budget()
          result2.tree shouldBe root(Profile()) { leaf("testAccount2", Profile()) }
          channel.close() shouldBe true

          verify(exactly = 3) { processedBudget.addFile(rootPath, relativePath) }
          verify(exactly = 2) { processedBudget.reProcess() }
        }
      }

      it("captures reprocess error and recovers once fixed") {
        val testTimeSource = TestTimeSource()
        val channel = Channel<WatchResult>(Channel.BUFFERED)
        val rootPath = Paths.get("/tmp")
        val relativePath = Paths.get("file.yaml")
        channel.trySend(WatchResult(rootPath, relativePath, WatchResult.Action.ADD)).isSuccess shouldBe true
        var reprocessFails = false
        val processedBudget = mockk<ProcessedBudget> {
          var count = 1
          val startTime = testTimeSource.markNow()
          var mockLoadedOn: Duration? = null
          every { timeSource } answers { testTimeSource }
          every { loadedOn } answers { mockLoadedOn }
          every { addFile(any<Path>(), any()) } answers { }
          every { reProcess() } answers {
            if (reprocessFails) throw IllegalArgumentException("error in reprocess")
            mockLoadedOn = startTime.elapsedNow()
          }
          every { dataPayload } answers {
            mockk<Budget> {
              every { tree } returns root(Profile()) { leaf("testAccount${count++}", Profile()) }
            }
          }
        }
        testTimeSource += 50.seconds
        Loader(channel.receiveAsFlow(), this, testTimeSource, processedBudget).use { loader ->
          channel.trySend(WatchResult(rootPath, null, WatchResult.Action.REPROCESS)).isSuccess shouldBe true
          testTimeSource += 100.seconds

          val result1 = loader.budget()
          result1.tree shouldBe root(Profile()) { leaf("testAccount1", Profile()) }
          loader.loadedOn shouldBe 150.seconds

          // Trigger reprocess error
          reprocessFails = true
          testTimeSource += 100.seconds
          channel.trySend(WatchResult(rootPath, relativePath, WatchResult.Action.REPROCESS)).isSuccess shouldBe true
          testScheduler.advanceTimeBy(1000)

          loader.loadedOn shouldBe 150.seconds // Should not change since reprocess fails.
          val ex = shouldThrow<BudgetLoadingException> { loader.budget() }
          ex.message shouldContain "error in reprocess"

          // Fix error and reprocess
          reprocessFails = false
          testTimeSource += 50.seconds
          channel.trySend(WatchResult(rootPath, relativePath, WatchResult.Action.REPROCESS)).isSuccess shouldBe true
          testScheduler.advanceTimeBy(1000)

          loader.loadedOn shouldBe 300.seconds
          val result2 = loader.budget()
          result2.tree shouldBe root(Profile()) { leaf("testAccount2", Profile()) }
          channel.close() shouldBe true

          verify(exactly = 3) { processedBudget.addFile(rootPath, relativePath) }
          verify(exactly = 3) { processedBudget.reProcess() }
          verify(exactly = 2) { processedBudget.dataPayload }
        }
      }

      it("retries transient IO or parse error without emitting failure") {
        val testTimeSource = TestTimeSource()
        val channel = Channel<WatchResult>(Channel.BUFFERED)
        val rootPath = Paths.get("/tmp")
        val relativePath = Paths.get("file.yaml")
        channel.trySend(WatchResult(rootPath, relativePath, WatchResult.Action.ADD)).isSuccess shouldBe true
        var failAttemptsRemaining = 0
        val processedBudget = mockk<ProcessedBudget> {
          var count = 1
          val startTime = testTimeSource.markNow()
          var mockLoadedOn: Duration? = null
          every { timeSource } answers { testTimeSource }
          every { loadedOn } answers { mockLoadedOn }
          every { addFile(any<Path>(), any()) } answers {
            if (failAttemptsRemaining > 0) {
              failAttemptsRemaining--
              throw BudgetLoadingException(
                message = "No content to map due to end-of-input while processing $relativePath:1",
                cause = IOException("transient eof"),
                fileName = relativePath.toString()
              )
            }
          }
          every { reProcess() } answers { mockLoadedOn = startTime.elapsedNow() }
          every { dataPayload } answers {
            mockk<Budget> {
              every { tree } returns root(Profile()) { leaf("testAccount${count++}", Profile()) }
            }
          }
        }

        val emittedUpdates = mutableListOf<LoadResult>()
        testTimeSource += 50.seconds
        Loader(
          channel.receiveAsFlow(),
          this,
          testTimeSource,
          processedBudget,
          transientErrorRetryDelays = listOf(20.milliseconds, 40.milliseconds)
        ).use { loader ->
          val collectJob = launch { loader.updates.collect { emittedUpdates.add(it) } }
          channel.trySend(WatchResult(rootPath, null, WatchResult.Action.REPROCESS)).isSuccess shouldBe true
          loader.budget().tree shouldBe root(Profile()) { leaf("testAccount1", Profile()) }

          // Simulate two transient read/parse failures followed by success on 3rd attempt.
          failAttemptsRemaining = 2
          channel.trySend(WatchResult(rootPath, relativePath, WatchResult.Action.REPROCESS)).isSuccess shouldBe true
          testScheduler.advanceTimeBy(100)

          loader.budget().tree shouldBe root(Profile()) { leaf("testAccount2", Profile()) }
          emittedUpdates.all { it is LoadResult.Success } shouldBe true
          verify(exactly = 4) { processedBudget.addFile(rootPath, relativePath) }
          collectJob.cancel()
          channel.close() shouldBe true
        }
      }

      it("emits failure after exhausting transient retries") {
        val testTimeSource = TestTimeSource()
        val channel = Channel<WatchResult>(Channel.BUFFERED)
        val rootPath = Paths.get("/tmp")
        val relativePath = Paths.get("file.yaml")
        channel.trySend(WatchResult(rootPath, relativePath, WatchResult.Action.ADD)).isSuccess shouldBe true
        var alwaysFail = false
        val processedBudget = mockk<ProcessedBudget> {
          var count = 1
          val startTime = testTimeSource.markNow()
          var mockLoadedOn: Duration? = null
          every { timeSource } answers { testTimeSource }
          every { loadedOn } answers { mockLoadedOn }
          every { addFile(any<Path>(), any()) } answers {
            if (alwaysFail) {
              throw BudgetLoadingException(
                message = "No content to map due to end-of-input while processing $relativePath:1",
                cause = IOException("still empty"),
                fileName = relativePath.toString()
              )
            }
          }
          every { reProcess() } answers { mockLoadedOn = startTime.elapsedNow() }
          every { dataPayload } answers {
            mockk<Budget> {
              every { tree } returns root(Profile()) { leaf("testAccount${count++}", Profile()) }
            }
          }
        }

        testTimeSource += 50.seconds
        Loader(
          channel.receiveAsFlow(),
          this,
          testTimeSource,
          processedBudget,
          transientErrorRetryDelays = listOf(20.milliseconds, 40.milliseconds)
        ).use { loader ->
          channel.trySend(WatchResult(rootPath, null, WatchResult.Action.REPROCESS)).isSuccess shouldBe true
          loader.budget().tree shouldBe root(Profile()) { leaf("testAccount1", Profile()) }

          alwaysFail = true
          channel.trySend(WatchResult(rootPath, relativePath, WatchResult.Action.REPROCESS)).isSuccess shouldBe true
          testScheduler.advanceTimeBy(100)

          val ex = shouldThrow<BudgetLoadingException> { loader.budget() }
          ex.message shouldContain "No content to map due to end-of-input"
          // 1 initial ADD + 1 initial REPROCESS attempt + 2 retries = 4 calls.
          verify(exactly = 4) { processedBudget.addFile(rootPath, relativePath) }
          channel.close() shouldBe true
        }
      }
    }

    describe("recovers from truncated in-flight YAML write") {
      it("retries when file is empty or mid-write and succeeds once editor finishes writing") {
        val tallyPath = tempdir("tally-retry-", keepOnFailure = false).toPath()
        val relativePath = Paths.get("account.yaml")
        val targetFile = (tallyPath / relativePath).createFile()
        targetFile.writeText(
          """
          name: test-account
          owner: [someone]
          path: [external]
          opened_on: Mar2019
          balances:
            - { grp: Mar2019, date: 2019-03-01, camt: 100.00 }
          """.trimIndent()
        )

        val channel = Channel<WatchResult>(Channel.BUFFERED)
        val loaderScope = CoroutineScope(Dispatchers.IO + SupervisorJob())
        try {
          Loader(
            pathUpdates = channel.receiveAsFlow(),
            watchScope = loaderScope,
            transientErrorRetryDelays = listOf(40.milliseconds, 80.milliseconds, 160.milliseconds)
          ).use { loader ->
            channel.send(WatchResult(tallyPath, relativePath, WatchResult.Action.ADD))
            channel.send(WatchResult(tallyPath, null, WatchResult.Action.REPROCESS))
            val initial = loader.budget()
            val initialStmt =
              initial.nodeToStatement[initial.tree[listOf("someone", "external", "test-account")]]?.get(MAR / 2019)!!
            initialStmt.startBalance shouldBe Balance(10000, LocalDate(2019, 3, 1), Balance.Type.CONFIRMED)

            // Simulate VS Code truncating the file to 0 bytes before streaming the updated YAML.
            loader.updates.test {
              targetFile.writeText("")
              val writerJob = loaderScope.launch {
                delay(30.milliseconds)
                targetFile.writeText(
                  """
                  name: test-account
                  owner: [someone]
                  path: [external]
                  opened_on: Mar2019
                  balances:
                    - { grp: Mar2019, date: 2019-03-01, camt: 250.00 }
                  """.trimIndent()
                )
              }

              channel.send(WatchResult(tallyPath, relativePath, WatchResult.Action.REPROCESS))
              val update = awaitItem()
              writerJob.join()

              val success = update.shouldBeInstanceOf<LoadResult.Success>()
              val updatedStmt =
                success.budget.nodeToStatement[success.budget.tree[listOf("someone", "external", "test-account")]]
                  ?.get(MAR / 2019)!!
              updatedStmt.startBalance shouldBe Balance(25000, LocalDate(2019, 3, 1), Balance.Type.CONFIRMED)
              cancelAndIgnoreRemainingEvents()
            }
          }
        } finally {
          channel.close()
          loaderScope.cancel()
        }
      }
    }

    describe("camt and pamt precedence") {
      it("prefers confirmed camt over projected pamt for both balances and transfers") {
        val tallyPath = tempdir("tally-precedence-", keepOnFailure = false).toPath()
        (tallyPath / "checking.yaml").createFile().writeText(
          """
          name: checking
          owner: [someone]
          path: [bank]
          opened_on: Mar2019
          balances:
            - { grp: Mar2019, date: 2019-03-01, camt: 120.00, pamt: 999.00 }
          transfers_to:
            grocery:
              - { grp: Mar2019, date: 2019-03-10, camt: 45.00, pamt: 88.00, desc: "weekly food" }
          """.trimIndent()
        )
        (tallyPath / "grocery.yaml").createFile().writeText(
          """
          name: grocery
          owner: [someone]
          path: [external]
          opened_on: Mar2019
          balances:
            - { grp: Mar2019, date: 2019-03-01, camt: 0.00 }
          """.trimIndent()
        )

        val result = Loader.loadFrom(tallyPath)
        val checkingNode = result.tree[listOf("someone", "bank", "checking")]!!
        val stmt = result.nodeToStatement[checkingNode]!![MAR / 2019] as TransactionStatement
        stmt.startBalance shouldBe Balance(12000, LocalDate(2019, 3, 1), Balance.Type.CONFIRMED)
        stmt.transactions.single().balance shouldBe Balance(-4500, LocalDate(2019, 3, 10), Balance.Type.CONFIRMED)
      }
    }
  }
})
