package com.cherba29.tally.utils

import ch.qos.logback.classic.spi.ILoggingEvent
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.withContext

class LogContextTest : DescribeSpec({
  describe("LogContext") {
    it("propagates context across dispatchers and restores previous MDC value") {
      LogContext.current() shouldBe null

      withLogContext("outer-ctx") {
        LogContext.current() shouldBe "outer-ctx"

        val innerValue = withContext(Dispatchers.IO) {
          LogContext.current()
        }
        innerValue shouldBe "outer-ctx"

        val nestedValue = async(Dispatchers.Default + LogContext("nested-ctx")) {
          LogContext.current()
        }.await()
        nestedValue shouldBe "nested-ctx"

        LogContext.current() shouldBe "outer-ctx"
      }

      LogContext.current() shouldBe null
    }

    it("restores MDC cleanly on synchronous withMdcLogContext including exceptions") {
      LogContext.current() shouldBe null

      withMdcLogContext("outer") {
        LogContext.current() shouldBe "outer"
        runCatching {
          withMdcLogContext("inner") {
            LogContext.current() shouldBe "inner"
            error("boom")
          }
        }
        LogContext.current() shouldBe "outer"
      }

      LogContext.current() shouldBe null
    }
  }

  describe("LogContextConverter") {
    val converter = LogContextConverter()

    it("returns MDC ctx when present") {
      val event = mockk<ILoggingEvent> {
        every { mdcPropertyMap } returns mapOf(LogContext.MDC_KEY to "budget-loader")
        every { threadName } returns "DefaultDispatcher-worker-12"
      }
      converter.convert(event) shouldBe "budget-loader"
    }

    it("falls back to thread name when MDC ctx is missing or blank") {
      val missing = mockk<ILoggingEvent> {
        every { mdcPropertyMap } returns emptyMap()
        every { threadName } returns "main"
      }
      val blank = mockk<ILoggingEvent> {
        every { mdcPropertyMap } returns mapOf(LogContext.MDC_KEY to "   ")
        every { threadName } returns "main"
      }
      converter.convert(missing) shouldBe "main"
      converter.convert(blank) shouldBe "main"
    }
  }
})
