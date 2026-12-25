package com.cherba29.tally.schema

import graphql.GraphQLContext
import graphql.execution.CoercedVariables
import graphql.language.IntValue
import graphql.language.StringValue
import graphql.language.Value
import graphql.schema.Coercing
import graphql.schema.CoercingParseLiteralException
import graphql.schema.CoercingParseValueException
import graphql.schema.CoercingSerializeException
import java.util.Locale

object LongCoercing : Coercing<Long, Long> {
  override fun parseValue(
    input: Any,
    graphQLContext: GraphQLContext,
    locale: Locale
  ): Long =
    when (input) {
      is Long -> input
      is Int -> input.toLong()
      is Short -> input.toLong()
      is Byte -> input.toLong()
      is String -> input.toLongOrNull()
        ?: throw CoercingParseValueException("Expected valid Long but was '$input'")
      else -> throw CoercingParseValueException("Expected valid Long but was '$input'")
    }

  override fun parseLiteral(
    input: Value<*>,
    variables: CoercedVariables,
    graphQLContext: GraphQLContext,
    locale: Locale
  ): Long =
    when (input) {
      is IntValue -> runCatching { input.value.longValueExact() }.getOrElse {
        throw CoercingParseLiteralException("Expected valid Long literal but was '${input.value}'")
      }
      is StringValue -> input.value.toLongOrNull()
        ?: throw CoercingParseLiteralException("Expected valid Long literal but was '${input.value}'")
      else -> throw CoercingParseLiteralException("Expected valid Long literal but was '$input'")
    }

  override fun serialize(
    dataFetcherResult: Any,
    graphQLContext: GraphQLContext,
    locale: Locale
  ): Long =
    when (dataFetcherResult) {
      is Long -> dataFetcherResult
      is Int -> dataFetcherResult.toLong()
      is Short -> dataFetcherResult.toLong()
      is Byte -> dataFetcherResult.toLong()
      is String -> dataFetcherResult.toLongOrNull()
        ?: throw CoercingSerializeException("Data fetcher result '$dataFetcherResult' cannot be serialized to a Long")
      else -> throw CoercingSerializeException(
        "Data fetcher result '$dataFetcherResult' cannot be serialized to a Long"
      )
    }
}
