package com.cherba29.tally.data.yaml

import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import com.cherba29.tally.core.MonthName.JUL
import com.cherba29.tally.core.MonthName.JUN
import com.cherba29.tally.data.BudgetLoadingException
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import kotlinx.datetime.LocalDate
import org.slf4j.LoggerFactory
import java.lang.IllegalArgumentException
import java.nio.file.Paths

class YamlDataParserTest : DescribeSpec({
  val yamlDataParser = YamlDataParser()
  describe("basic") {
    it("empty") {
      val relativeFilePath = Paths.get("path/file.yaml")
      val error = shouldThrow<IllegalArgumentException> {
        yamlDataParser.parseContent("", relativeFilePath)
      }
      error.message shouldContain "No content"
    }

    it("just name") {
      val relativeFilePath = Paths.get("path/file.yaml")
      val data = yamlDataParser.parseContent("name: test-account", relativeFilePath)
      data shouldBe YamlData(name = "test-account")
    }

    it("all top fields") {
      val relativeFilePath = Paths.get("path/file.yaml")
      val data = yamlDataParser.parseContent(
        """
        name: test-account
        desc: "basic test account"
        number: 123
        path: [top, branch, leaf]
        type: "credit"
        opened_on: Jun2026
        closed_on: Jun2027
        owner: [john, bob]
        url: https://test-account.com
        phone: 555-123-4567
        address: 123 main st
        username: john123
        pswd: pwd123
        balances:
        transfers_to:
        """.trimIndent(),
        relativeFilePath
      )
      data shouldBe YamlData(
        name = "test-account",
        desc = "basic test account",
        number = "123",
        path = listOf("top", "branch", "leaf"),
        openedOn = JUN / 2026,
        closedOn = JUN / 2027,
        owner = listOf("john", "bob"),
        url = "https://test-account.com",
        phone = "555-123-4567",
        address = "123 main st",
        username = "john123",
        pswd = "pwd123"
      )
    }

    it("with balances") {
      val relativeFilePath = Paths.get("path/file.yaml")
      val data = yamlDataParser.parseContent(
        """
        name: test-account
        balances:
          - { grp: Jul2026, date: 2026-07-01, camt: 2.00 }
          - { grp: Jun2026, date: 2026-06-01, camt: 1.00 }
        """.trimIndent(),
        relativeFilePath
      )
      data shouldBe YamlData(
        name = "test-account",
        balances = listOf(
          BalanceYamlData(grp = JUL / 2026, date = LocalDate(2026, 7, 1), camt = 2.0),
          BalanceYamlData(grp = JUN / 2026, date = LocalDate(2026, 6, 1), camt = 1.0)
        )
      )
    }

    it("with transfers") {
      val relativeFilePath = Paths.get("path/file.yaml")
      val data = yamlDataParser.parseContent(
        """
        name: test-account
        transfers_to:
          test-account2:
            - { grp: Jun2026, date: 2026-06-20, camt: 500.0, desc: "Refund" }
      """,
        relativeFilePath
      )
      data shouldBe YamlData(
        name = "test-account",
        transfersTo = mapOf(
          "test-account2" to TransferDataWrapper(
            listOf(
              TransferYamlData(
                grp = JUN / 2026,
                date = LocalDate(2026, 6, 20),
                camt = 500.0,
                desc = "Refund"
              )
            )
          )
        )
      )
    }

    it("with empty transfers") {
      val relativeFilePath = Paths.get("path/file.yaml")
      val data = yamlDataParser.parseContent(
        """
        name: test-account
        transfers_to:
          test-account2:
      """,
        relativeFilePath
      )
      data shouldBe YamlData(
        name = "test-account",
        transfersTo = mapOf("test-account2" to null)
      )
    }

    it("with transfers alternative format") {
      val relativeFilePath = Paths.get("path/file.yaml")
      val data = yamlDataParser.parseContent(
        """
        name: test-account
        transfers_to:
          test-account2:
            Jun2026:
              - { date: 2026-06-20, camt: 500.0, desc: "Refund" }
      """,
        relativeFilePath
      )
      data shouldBe YamlData(
        name = "test-account",
        transfersTo = mapOf(
          "test-account2" to TransferDataWrapper(
            listOf(
              TransferYamlData(
                grp = JUN / 2026,
                date = LocalDate(2026, 6, 20),
                camt = 500.0,
                desc = "Refund"
              )
            )
          )
        )
      )
    }

    it("with transfers alternative format empty") {
      val relativeFilePath = Paths.get("path/file.yaml")
      val data = yamlDataParser.parseContent(
        """
        name: test-account
        transfers_to:
          test-account2:
            Jun2026:
      """,
        relativeFilePath
      )
      data shouldBe YamlData(
        name = "test-account",
        transfersTo = mapOf("test-account2" to TransferDataWrapper())
      )
    }

    it("with transfers bad entry") {
      val relativeFilePath = Paths.get("path/file.yaml")
      val error = shouldThrow<IllegalArgumentException> {
        yamlDataParser.parseContent(
          """
        name: test-account
        transfers_to:
          test-account2: xyz
      """,
          relativeFilePath
        )
      }
      error.message shouldContain "Expecting an object or array but got \"xyz\""
    }

    it("fails with misformatted number in transfers") {
      val relativeFilePath = Paths.get("bank/BAC_Checking_8137.yaml")
      val content =
        """
        name: BAC_Checking_8137
        transfers_to:
          External_Refunds:
            - { pamt: "-3 40.00" }
        """.trimIndent()
      val exception = shouldThrow<BudgetLoadingException> {
        yamlDataParser.parseContent(content, relativeFilePath)
      }
      exception.message shouldBe "Cannot deserialize value of type `java.lang.Double` from String \"-3 40.00\": " +
        "not a valid `Double` value at \"transfers_to\"->\"External_Refunds\"->\"pamt\" while processing bank/BAC_Checking_8137.yaml:4"
      exception.fileName shouldBe "bank/BAC_Checking_8137.yaml"
      exception.lineNumber shouldBe 4
      exception.fieldPath shouldBe "\"transfers_to\"->\"External_Refunds\"->\"pamt\""
    }

    it("fails with bad balance month") {
      val relativeFilePath = Paths.get("path/file.yaml")
      val content =
        """
        name: test-account
        owner: [ someone ]
        path: [ external ]
        opened_on: Jan2020
        balances:
        - { grp: Xxx2020, date: 2020-01-01, camt:  0.00 }
        """.trimIndent()
      val exception = shouldThrow<kotlin.IllegalArgumentException> {
        yamlDataParser.parseContent(content, relativeFilePath)
      }
      exception.message shouldContain "Bad month name 'Xxx' for 'Xxx2020', valid names " +
        "[Jan, Feb, Mar, Apr, May, Jun, Jul, Aug, Sep, Oct, Nov, Dec]"
    }

    it("fails with bad balance date") {
      val relativeFilePath = Paths.get("path/file.yaml")
      val content =
        """
        name: test-account
        owner: [ someone ]
        path: [ external ]
        opened_on: Jan2020
        balances:
        - { grp: Jan2020, date: 20200101, camt:  0.00 }
        """.trimIndent()
      val exception = shouldThrow<kotlin.IllegalArgumentException> {
        yamlDataParser.parseContent(content, relativeFilePath)
      }
      exception.message shouldContain "Text '20200101' could not be parsed"
      exception.message shouldContain "while processing path/file.yaml"
    }

    it("does not leak unknown ignored fields across subsequent files") {
      val parser = YamlDataParser()
      val logbackLogger = LoggerFactory.getLogger(YamlDataParser::class.java) as Logger
      val appender = ListAppender<ILoggingEvent>().apply { start() }
      logbackLogger.addAppender(appender)
      try {
        parser.parseContent(
          """
          name: file-one
          bogus_field: 123
          """.trimIndent(),
          Paths.get("file1.yaml")
        )
        parser.parseContent(
          """
          name: file-two
          """.trimIndent(),
          Paths.get("file2.yaml")
        )
        val warnings = appender.list.map { it.formattedMessage }
        warnings.count { it.contains("Unknown ignored fields") } shouldBe 1
        warnings.single { it.contains("Unknown ignored fields") } shouldContain "file1.yaml"
      } finally {
        logbackLogger.detachAppender(appender)
      }
    }
  }
})
