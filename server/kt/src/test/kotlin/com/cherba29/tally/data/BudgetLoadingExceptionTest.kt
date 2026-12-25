package com.cherba29.tally.data

import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import io.kotest.matchers.types.shouldBeSameInstanceAs
import java.nio.file.Path

class BudgetLoadingExceptionTest : DescribeSpec({
  describe("toBudgetLoadingException") {
    it("extracts fileName, lineNumber, and fieldPath from structured error messages") {
      val source = IllegalArgumentException(
        """Invalid value at "balances"->"0" while processing bank/checking.yaml:42, extra detail"""
      )
      val converted = source.toBudgetLoadingException()
      converted.fileName shouldBe "bank/checking.yaml"
      converted.lineNumber shouldBe 42
      converted.fieldPath shouldBe """"balances"->"0""""
      converted.cause shouldBeSameInstanceAs source
    }

    it("falls back to defaultFile and default message when error has no details") {
      val noMessage = RuntimeException()
      val converted = noMessage.toBudgetLoadingException(Path.of("fallback.yaml"))
      converted.message shouldBe "Budget loading error"
      converted.fileName shouldBe "fallback.yaml"
      converted.lineNumber shouldBe null
      converted.fieldPath shouldBe null
    }

    it("returns an existing BudgetLoadingException unchanged") {
      val existing = BudgetLoadingException("already wrapped", fileName = "a.yaml", lineNumber = 7)
      existing.toBudgetLoadingException(Path.of("other.yaml")) shouldBeSameInstanceAs existing
    }
  }
})
