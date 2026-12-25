package com.cherba29.tally.schema

import com.cherba29.tally.core.MonthName.JAN
import com.cherba29.tally.core.MonthName.NOV
import graphql.GraphQLContext
import graphql.execution.CoercedVariables
import graphql.language.BooleanValue
import graphql.language.IntValue
import graphql.language.StringValue
import graphql.schema.CoercingParseLiteralException
import graphql.schema.CoercingParseValueException
import graphql.schema.CoercingSerializeException
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import kotlinx.datetime.LocalDate
import java.math.BigInteger
import java.util.Locale

class ScalarCoercingTest : DescribeSpec({
  val ctx = GraphQLContext.getDefault()
  val vars = CoercedVariables.emptyVariables()
  val locale = Locale.US

  describe("LongCoercing") {
    it("serializes numeric and string longs as JSON Long numbers") {
      LongCoercing.serialize(50000L, ctx, locale) shouldBe 50000L
      LongCoercing.serialize(-1234, ctx, locale) shouldBe -1234L
      LongCoercing.serialize("9876543210", ctx, locale) shouldBe 9876543210L
      shouldThrow<CoercingSerializeException> {
        LongCoercing.serialize("not-a-long", ctx, locale)
      }
      shouldThrow<CoercingSerializeException> {
        LongCoercing.serialize(true, ctx, locale)
      }
    }

    it("parses numeric and string values") {
      LongCoercing.parseValue(42L, ctx, locale) shouldBe 42L
      LongCoercing.parseValue(42, ctx, locale) shouldBe 42L
      LongCoercing.parseValue("-99", ctx, locale) shouldBe -99L
      shouldThrow<CoercingParseValueException> {
        LongCoercing.parseValue("abc", ctx, locale)
      }
      shouldThrow<CoercingParseValueException> {
        LongCoercing.parseValue(false, ctx, locale)
      }
    }

    it("parses IntValue and StringValue literals and rejects invalid literals") {
      LongCoercing.parseLiteral(IntValue.of(12345), vars, ctx, locale) shouldBe 12345L
      LongCoercing.parseLiteral(StringValue.of("-67890"), vars, ctx, locale) shouldBe -67890L
      shouldThrow<CoercingParseLiteralException> {
        LongCoercing.parseLiteral(IntValue.newIntValue(BigInteger("9999999999999999999999")).build(), vars, ctx, locale)
      }
      shouldThrow<CoercingParseLiteralException> {
        LongCoercing.parseLiteral(StringValue.of("bad"), vars, ctx, locale)
      }
      shouldThrow<CoercingParseLiteralException> {
        LongCoercing.parseLiteral(BooleanValue.of(true), vars, ctx, locale)
      }
    }
  }

  describe("LocalDateCoercing") {
    it("serializes and parses ISO dates") {
      val date = LocalDate(2026, 11, 27)
      LocalDateCoercing.serialize(date, ctx, locale) shouldBe "2026-11-27"
      LocalDateCoercing.parseValue("2026-11-27", ctx, locale) shouldBe date
      LocalDateCoercing.parseLiteral(StringValue.of("2026-11-27"), vars, ctx, locale) shouldBe date
      shouldThrow<CoercingParseValueException> {
        LocalDateCoercing.parseValue("not-a-date", ctx, locale)
      }.message shouldBe "Expected valid LocalDate but was 'not-a-date'"
      shouldThrow<CoercingParseLiteralException> {
        LocalDateCoercing.parseLiteral(StringValue.of("bad"), vars, ctx, locale)
      }
      shouldThrow<CoercingParseLiteralException> {
        LocalDateCoercing.parseLiteral(IntValue.of(20261127), vars, ctx, locale)
      }
    }
  }

  describe("MonthCoercing") {
    it("serializes and parses months") {
      val month = NOV / 2026
      MonthCoercing.serialize(month, ctx, locale) shouldBe "Nov2026"
      MonthCoercing.parseValue("Nov2026", ctx, locale) shouldBe month
      MonthCoercing.parseLiteral(StringValue.of("Jan2025"), vars, ctx, locale) shouldBe JAN / 2025
      shouldThrow<CoercingParseValueException> {
        MonthCoercing.parseValue("Bad2026", ctx, locale)
      }
      shouldThrow<CoercingParseLiteralException> {
        MonthCoercing.parseLiteral(StringValue.of("Bad2026"), vars, ctx, locale)
      }
      shouldThrow<CoercingParseLiteralException> {
        MonthCoercing.parseLiteral(IntValue.of(2026), vars, ctx, locale)
      }
    }
  }
})
