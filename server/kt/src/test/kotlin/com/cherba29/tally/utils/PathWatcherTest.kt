package com.cherba29.tally.utils

import app.cash.turbine.test
import app.cash.turbine.turbineScope
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.engine.coroutines.backgroundScope
import io.kotest.engine.spec.tempdir
import io.kotest.matchers.longs.shouldBeGreaterThanOrEqual
import io.kotest.matchers.longs.shouldBeLessThan
import io.kotest.matchers.shouldBe
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.takeWhile
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.withContext
import java.nio.file.ClosedWatchServiceException
import java.nio.file.Paths
import java.nio.file.StandardWatchEventKinds
import java.nio.file.WatchEvent
import java.nio.file.WatchKey
import java.nio.file.WatchService
import java.util.concurrent.atomic.AtomicInteger
import kotlin.io.path.createDirectory
import kotlin.io.path.createFile
import kotlin.io.path.deleteIfExists
import kotlin.io.path.div
import kotlin.io.path.readText
import kotlin.io.path.writeText
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.TimeSource

class PathWatcherTest : DescribeSpec({
  describe("empty directory") {
    it("returns empty on non-existent directory") {
      val folder = Paths.get("tmp/tally-123")
      val result = mutableListOf<WatchResult>()
      folder.watchedEventFlow { true }.takeWhile { it.action != WatchResult.Action.REPROCESS }.toList(result)
      result shouldBe listOf()
    }

    it("returns empty on empty directory") {
      val folder = tempdir("tally-", keepOnFailure = false).toPath()
      val result = mutableListOf<WatchResult>()
      folder.watchedEventFlow { true }.takeWhile { it.action != WatchResult.Action.REPROCESS }.toList(result)
      result shouldBe listOf()
    }

    it("returns empty if only subdirectory exists") {
      val folder = tempdir("tally-", keepOnFailure = false).toPath()
      (folder / "subdirectory").createDirectory()
      val result = mutableListOf<WatchResult>()
      folder.watchedEventFlow { true }.takeWhile { it.action != WatchResult.Action.REPROCESS }.toList(result)
      result shouldBe listOf()
    }
  }

  describe("emits existing") {
    it("returns single file in root") {
      val folder = tempdir("tally-", keepOnFailure = false).toPath()
      (folder / "file2.yaml").createFile()

      folder.watchedEventFlow { true }.takeWhile { it.action != WatchResult.Action.REPROCESS }.test {
        awaitItem() shouldBe WatchResult(folder, Paths.get("file2.yaml"), WatchResult.Action.ADD)
        awaitComplete()
      }
    }

    it("returns single file in subdirectory") {
      val folder = tempdir("tally-", keepOnFailure = false).toPath()
      (folder / "subfolder").createDirectory()
      (folder / "subfolder" / "file2.yaml").createFile()

      folder.watchedEventFlow { true }.takeWhile { it.action != WatchResult.Action.REPROCESS }.test {
        awaitItem() shouldBe WatchResult(folder, Paths.get("subfolder/file2.yaml"), WatchResult.Action.ADD)
        awaitComplete()
      }
    }
  }

  describe("emits modified") {
    coroutineTestScope = true

    it("returns single file in root") {
      val folder = tempdir("tally-", keepOnFailure = false).toPath()
      val targetFile = (folder / "file2.yaml").createFile()

      turbineScope {
        val flow = folder.watchedEventFlow { true }.testIn(backgroundScope)
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = Paths.get("file2.yaml"), WatchResult.Action.ADD)
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = null, WatchResult.Action.REPROCESS)
        targetFile.writeText("hello")
        flow.awaitItem() shouldBe
          WatchResult(folder, relativePath = Paths.get("file2.yaml"), WatchResult.Action.REPROCESS)
        flow.cancelAndConsumeRemainingEvents() shouldBe listOf()
      }
    }

    it("multiple updates as one") {
      val folder = tempdir("tally-", keepOnFailure = false).toPath()
      val targetFile = (folder / "file2.yaml").createFile()

      turbineScope {
        val flow = folder.watchedEventFlow { true }.testIn(backgroundScope)
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = Paths.get("file2.yaml"), WatchResult.Action.ADD)
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = null, WatchResult.Action.REPROCESS)
        targetFile.toFile().bufferedWriter().use {
          it.write("First line")
          it.write("Second line")
        }
        flow.awaitItem() shouldBe
          WatchResult(folder, relativePath = Paths.get("file2.yaml"), WatchResult.Action.REPROCESS)
        flow.cancelAndConsumeRemainingEvents() shouldBe listOf()
      }
    }

    it("returns new file") {
      val folder = tempdir("tally-", keepOnFailure = false).toPath()
      (folder / "file1.yaml").createFile()

      turbineScope {
        val flow = folder.watchedEventFlow { true }.testIn(backgroundScope)
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = Paths.get("file1.yaml"), WatchResult.Action.ADD)
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = null, WatchResult.Action.REPROCESS)
        (folder / "file2.yaml").createFile()
        flow.awaitItem() shouldBe
          WatchResult(folder, relativePath = Paths.get("file2.yaml"), WatchResult.Action.REPROCESS)
        flow.cancelAndConsumeRemainingEvents() shouldBe listOf()
      }
    }

    it("returns new file within new directory") {
      val folder = tempdir("tally-", keepOnFailure = false).toPath()
      (folder / "file1.yaml").createFile()

      turbineScope {
        val flow = folder.watchedEventFlow { true }.testIn(backgroundScope)
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = Paths.get("file1.yaml"), WatchResult.Action.ADD)
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = null, WatchResult.Action.REPROCESS)
        val subFolder = (folder / "subpath").createDirectory()
        (subFolder / "file2.yaml").createFile()
        flow.awaitItem() shouldBe
          WatchResult(folder, relativePath = Paths.get("subpath/file2.yaml"), WatchResult.Action.ADD)
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = null, WatchResult.Action.REPROCESS)
        flow.cancelAndConsumeRemainingEvents() shouldBe listOf()
      }
    }

    it("notifies of file removal") {
      val folder = tempdir("tally-", keepOnFailure = false).toPath()
      val file1 = (folder / "file1.yaml").createFile()

      turbineScope {
        val flow = folder.watchedEventFlow { true }.testIn(backgroundScope)
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = Paths.get("file1.yaml"), WatchResult.Action.ADD)
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = null, WatchResult.Action.REPROCESS)
        file1.deleteIfExists() shouldBe true
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = Paths.get("file1.yaml"), WatchResult.Action.REMOVE)
        flow.cancelAndConsumeRemainingEvents() shouldBe listOf()
      }
    }

    it("notifies of directory removal") {
      val folder = tempdir("tally-", keepOnFailure = false).toPath()
      val subFolder = (folder / "subpath").createDirectory()
      (subFolder / "file1.yaml").createFile()

      turbineScope {
        val flow = folder.watchedEventFlow { true }.testIn(backgroundScope)
        flow.awaitItem() shouldBe
          WatchResult(folder, relativePath = Paths.get("subpath/file1.yaml"), WatchResult.Action.ADD)
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = null, WatchResult.Action.REPROCESS)

        subFolder.toFile().deleteRecursively() shouldBe true
        flow.awaitItem() shouldBe
          WatchResult(folder, relativePath = Paths.get("subpath/file1.yaml"), WatchResult.Action.REMOVE)
        flow.cancelAndConsumeRemainingEvents() shouldBe listOf()

        // Verify watcher is still active and detects new files after directory delete
        val flow2 = folder.watchedEventFlow { true }.testIn(backgroundScope)
        flow2.awaitItem() shouldBe WatchResult(folder, relativePath = null, WatchResult.Action.REPROCESS)
        (folder / "file2.yaml").createFile()
        flow2.awaitItem() shouldBe
          WatchResult(folder, relativePath = Paths.get("file2.yaml"), WatchResult.Action.REPROCESS)
        flow2.cancelAndConsumeRemainingEvents() shouldBe listOf()
      }
    }

    it("handles empty directory removal and keeps watcher alive") {
      val folder = tempdir("tally-", keepOnFailure = false).toPath()
      val subFolder = (folder / "subpath").createDirectory()

      turbineScope {
        val flow = folder.watchedEventFlow { true }.testIn(backgroundScope)
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = null, WatchResult.Action.REPROCESS)

        subFolder.toFile().delete() shouldBe true

        // Directory deletion itself shouldn't emit a file REMOVE event.
        // Creating a new file in root should be detected, confirming watcher didn't break.
        (folder / "file1.yaml").createFile()
        flow.awaitItem() shouldBe
          WatchResult(folder, relativePath = Paths.get("file1.yaml"), WatchResult.Action.REPROCESS)
        flow.cancelAndConsumeRemainingEvents() shouldBe listOf()
      }
    }

    it("handles directory creation and deletion with extension filter") {
      val folder = tempdir("tally-", keepOnFailure = false).toPath()

      turbineScope {
        val flow = folder.watchedEventFlow { it.toString().endsWith(".yaml") }.testIn(backgroundScope)
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = null, WatchResult.Action.REPROCESS)

        val subFolder = (folder / "subpath").createDirectory()
        (subFolder / "file1.yaml").createFile()
        flow.awaitItem() shouldBe
          WatchResult(folder, relativePath = Paths.get("subpath/file1.yaml"), WatchResult.Action.ADD)
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = null, WatchResult.Action.REPROCESS)

        subFolder.toFile().deleteRecursively() shouldBe true
        flow.awaitItem() shouldBe
          WatchResult(folder, relativePath = Paths.get("subpath/file1.yaml"), WatchResult.Action.REMOVE)
        flow.cancelAndConsumeRemainingEvents() shouldBe listOf()
      }
    }

    it("detects single-file modification promptly on Linux and reliably on all OSes") {
      val folder = tempdir("tally-fast-", keepOnFailure = false).toPath()
      val targetFile = (folder / "file.yaml").createFile()
      targetFile.writeText("initial: 1")

      turbineScope {
        val flow = folder.watchedEventFlow { true }.testIn(backgroundScope)
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = Paths.get("file.yaml"), WatchResult.Action.ADD)
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = null, WatchResult.Action.REPROCESS)

        val start = TimeSource.Monotonic.markNow()
        targetFile.writeText("initial: 2")
        flow.awaitItem() shouldBe
          WatchResult(folder, relativePath = Paths.get("file.yaml"), WatchResult.Action.REPROCESS)
        val elapsedMs = start.elapsedNow().inWholeMilliseconds
        println("PathWatcher single-file modify latency: ${elapsedMs}ms")
        val osName = System.getProperty("os.name").orEmpty()
        if (osName.lowercase().contains("linux")) {
          elapsedMs shouldBeLessThan 200L
        }
        flow.cancelAndConsumeRemainingEvents() shouldBe listOf()
      }
    }

    it("coalesces file creation followed immediately by write into one reprocess event") {
      val folder = tempdir("tally-create-write-", keepOnFailure = false).toPath()

      turbineScope {
        val flow = folder.watchedEventFlow { true }.testIn(backgroundScope)
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = null, WatchResult.Action.REPROCESS)

        val newFile = folder / "created.yaml"
        newFile.writeText("name: created\n")
        flow.awaitItem() shouldBe
          WatchResult(folder, relativePath = Paths.get("created.yaml"), WatchResult.Action.REPROCESS)
        flow.cancelAndConsumeRemainingEvents() shouldBe listOf()
      }
    }

    it("coalesces rapid back-to-back writes to the same file into one reprocess event") {
      val folder = tempdir("tally-burst-", keepOnFailure = false).toPath()
      val targetFile = (folder / "file.yaml").createFile()

      turbineScope {
        val flow = folder.watchedEventFlow { true }.testIn(backgroundScope)
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = Paths.get("file.yaml"), WatchResult.Action.ADD)
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = null, WatchResult.Action.REPROCESS)

        for (i in 1..5) {
          targetFile.writeText("version: $i\n")
        }
        flow.awaitItem() shouldBe
          WatchResult(folder, relativePath = Paths.get("file.yaml"), WatchResult.Action.REPROCESS)
        flow.cancelAndConsumeRemainingEvents() shouldBe listOf()
      }
    }

    it("cancels pending settle check when modified file is deleted immediately") {
      val folder = tempdir("tally-del-", keepOnFailure = false).toPath()
      val targetFile = (folder / "file.yaml").createFile()

      turbineScope {
        val flow = folder.watchedEventFlow { true }.testIn(backgroundScope)
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = Paths.get("file.yaml"), WatchResult.Action.ADD)
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = null, WatchResult.Action.REPROCESS)

        targetFile.writeText("about to be deleted")
        targetFile.deleteIfExists() shouldBe true
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = Paths.get("file.yaml"), WatchResult.Action.REMOVE)
        flow.cancelAndConsumeRemainingEvents() shouldBe listOf()
      }
    }

    it("waits through transient 0-byte truncation before emitting reprocess") {
      val folder = tempdir("tally-trunc-", keepOnFailure = false).toPath()
      val targetFile = (folder / "file.yaml").createFile()
      targetFile.writeText("initial: 1\n")

      turbineScope {
        val flow = folder
          .watchedEventFlow(
            coalesceDelay = 10.milliseconds,
            settleCheckInterval = 25.milliseconds,
            emptyFileGracePeriod = 300.milliseconds
          ) { true }
          .testIn(backgroundScope)
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = Paths.get("file.yaml"), WatchResult.Action.ADD)
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = null, WatchResult.Action.REPROCESS)

        // Simulate in-place editor save: O_TRUNC to 0 bytes, pause longer than settleCheckInterval, then write content.
        targetFile.writeText("")
        withContext(Dispatchers.IO) { delay(80.milliseconds) }
        targetFile.writeText("updated: 2\n")

        flow.awaitItem() shouldBe
          WatchResult(folder, relativePath = Paths.get("file.yaml"), WatchResult.Action.REPROCESS)
        targetFile.readText() shouldBe "updated: 2\n"
        flow.cancelAndConsumeRemainingEvents() shouldBe listOf()
      }
    }

    it("eventually emits reprocess for a file that stays empty") {
      val folder = tempdir("tally-empty-", keepOnFailure = false).toPath()
      val targetFile = (folder / "file.yaml").createFile()
      targetFile.writeText("initial: 1\n")

      turbineScope {
        val flow = folder
          .watchedEventFlow(
            coalesceDelay = 10.milliseconds,
            settleCheckInterval = 25.milliseconds,
            emptyFileGracePeriod = 125.milliseconds
          ) { true }
          .testIn(backgroundScope)
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = Paths.get("file.yaml"), WatchResult.Action.ADD)
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = null, WatchResult.Action.REPROCESS)

        val start = TimeSource.Monotonic.markNow()
        targetFile.writeText("")
        flow.awaitItem() shouldBe
          WatchResult(folder, relativePath = Paths.get("file.yaml"), WatchResult.Action.REPROCESS)
        val elapsedMs = start.elapsedNow().inWholeMilliseconds
        elapsedMs shouldBeGreaterThanOrEqual 100L
        targetFile.readText() shouldBe ""
        flow.cancelAndConsumeRemainingEvents() shouldBe listOf()
      }
    }
  }

  describe("cross-platform configuration") {
    it("selects OS-appropriate coalesce and settle timings") {
      val linux = defaultWatchTimingForOs("Linux")
      linux.coalesceDelay shouldBe 10.milliseconds
      linux.settleCheckInterval shouldBe 25.milliseconds

      val mac = defaultWatchTimingForOs("Mac OS X")
      mac.coalesceDelay shouldBe 50.milliseconds
      mac.settleCheckInterval shouldBe 50.milliseconds

      val windows = defaultWatchTimingForOs("Windows 11")
      windows.coalesceDelay shouldBe 25.milliseconds
      windows.settleCheckInterval shouldBe 50.milliseconds
    }

    it("ignores underscore-prefixed segments with both POSIX and Windows separators") {
      ignorePathRegex.containsMatchIn("_draft.yaml") shouldBe true
      ignorePathRegex.containsMatchIn("credit_card/_draft.yaml") shouldBe true
      ignorePathRegex.containsMatchIn("credit_card\\_draft.yaml") shouldBe true
      ignorePathRegex.containsMatchIn("_hidden/account.yaml") shouldBe true
      ignorePathRegex.containsMatchIn("_hidden\\account.yaml") shouldBe true

      ignorePathRegex.containsMatchIn("credit_card/Citi_Double.yaml") shouldBe false
      ignorePathRegex.containsMatchIn("credit_card\\Citi_Double.yaml") shouldBe false
    }
  }

  describe("overflow and resource handling") {
    it("rescans on OVERFLOW event with null context without crashing") {
      val folder = tempdir("tally-overflow-", keepOnFailure = false).toPath()
      (folder / "file.yaml").createFile().writeText("name: test\n")

      val overflowEvent = mockk<WatchEvent<Any>>()
      every { overflowEvent.kind() } returns StandardWatchEventKinds.OVERFLOW
      every { overflowEvent.context() } returns null
      every { overflowEvent.count() } returns 1

      val fakeKey = mockk<WatchKey>(relaxed = true)
      every { fakeKey.pollEvents() } returns listOf(overflowEvent)
      every { fakeKey.reset() } returns true

      val takeCount = AtomicInteger(0)
      val fakeWatcher = mockk<WatchService>(relaxed = true)
      every { fakeWatcher.take() } answers {
        if (takeCount.getAndIncrement() == 0) {
          fakeKey
        } else {
          throw ClosedWatchServiceException()
        }
      }

      turbineScope {
        val flow = folder
          .watchedEventFlowInternal(
            coalesceDelay = 0.milliseconds,
            watchServiceFactory = { fakeWatcher },
            registerPath = { _, _ -> fakeKey }
          ) { true }
          .testIn(backgroundScope)

        // Initial scan
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = Paths.get("file.yaml"), WatchResult.Action.ADD)
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = null, WatchResult.Action.REPROCESS)

        // OVERFLOW triggers REMOVE_ALL followed by full rescan
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = null, WatchResult.Action.REMOVE_ALL)
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = Paths.get("file.yaml"), WatchResult.Action.ADD)
        flow.awaitItem() shouldBe WatchResult(folder, relativePath = null, WatchResult.Action.REPROCESS)
        flow.awaitComplete()
      }
    }

    it("does not allocate a WatchService for a non-existent directory") {
      var factoryCalled = false
      val missing = Paths.get("tmp/tally-does-not-exist-987654")
      val emitted = missing
        .watchedEventFlowInternal(
          watchServiceFactory = {
            factoryCalled = true
            mockk(relaxed = true)
          }
        ) { true }
        .toList()
      emitted shouldBe emptyList()
      factoryCalled shouldBe false
    }
  }
})
