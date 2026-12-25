package com.cherba29.tally.cli.cmds

import com.cherba29.tally.core.MonthName.APR
import com.cherba29.tally.core.MonthName.MAY
import com.github.ajalt.clikt.core.context
import com.github.ajalt.clikt.core.parse
import com.github.ajalt.clikt.testing.test
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.engine.spec.tempdir
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import kotlin.io.path.createFile
import kotlin.io.path.div
import kotlin.io.path.writeText

class TransactionsTest : DescribeSpec({
  describe("parameter validation") {
    it("needs tally path") {
      val command = Transactions()
      val result = command.test(listOf("test-account", "--start-month=Apr2026", "--end-month=May2026"))
      result.stderr shouldContain "missing option --tally-path"
      result.stdout shouldBe ""
      result.statusCode shouldBe 1
    }

    it("uses env var for tally path") {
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

      val envvars = mapOf("TALLY_PATH" to tallyPath.toString())
      val command = Transactions().context {
        readEnvvar = { envvars[it] }
      }
      command.parse(listOf("test-account", "--start-month=Apr2026", "--end-month=May2026"))
      command.tallyPath shouldBe tallyPath
      command.account shouldBe "test-account"
      command.startMonth shouldBe APR / 2026
      command.endMonth shouldBe MAY / 2026
    }
  }

  describe("runs") {
    it("successfully") {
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

      val command = Transactions()

      val result = command.test(
        listOf("test-account", "--start-month=Apr2026", "--end-month=May2026", "--tally-path=$tallyPath")
      )
      result.stderr shouldBe ""
      result.stdout shouldBe "Date,Amount,From,To,Description\n"
      result.statusCode shouldBe 0
    }

    it("lists transactions without crashing when count is smaller than limit and respects limit") {
      val tallyPath = tempdir("tally-", keepOnFailure = false).toPath()
      (tallyPath / "acct1.yaml").createFile().writeText(
        """
        name: checking
        owner: [someone]
        path: [internal]
        opened_on: Mar2019
        balances:
          - { grp: Mar2019, date: 2019-03-01, camt: 100.00 }
          - { grp: Apr2019, date: 2019-04-01, camt: 70.00 }
        transfers_to:
          groceries:
            - { grp: Mar2019, date: 2019-03-05, camt: 10.00, desc: "Apples" }
            - { grp: Mar2019, date: 2019-03-10, camt: 20.00, desc: "Bread" }
        """.trimIndent()
      )
      (tallyPath / "acct2.yaml").createFile().writeText(
        """
        name: groceries
        owner: [someone]
        path: [external]
        opened_on: Mar2019
        """.trimIndent()
      )

      val fullResult = Transactions().test(
        listOf("checking", "--start-month=Mar2019", "--end-month=Mar2019", "--tally-path=$tallyPath")
      )
      fullResult.stderr shouldBe ""
      fullResult.statusCode shouldBe 0
      fullResult.stdout shouldBe
        "Date,Amount,From,To,Description\n" +
        "2019-03-05,  -10.00, checking            ,groceries,Apples\n" +
        "2019-03-10,  -20.00, checking            ,groceries,Bread\n"

      val limitedResult = Transactions().test(
        listOf("checking", "--start-month=Mar2019", "--end-month=Mar2019", "--limit=1", "--tally-path=$tallyPath")
      )
      limitedResult.stderr shouldBe ""
      limitedResult.statusCode shouldBe 0
      limitedResult.stdout shouldBe
        "Date,Amount,From,To,Description\n" +
        "2019-03-05,  -10.00, checking            ,groceries,Apples\n"
    }
  }
})
