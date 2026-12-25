package com.cherba29.tally.server

import com.cherba29.tally.NotFoundException
import com.cherba29.tally.data.BudgetLoadingException
import com.cherba29.tally.utils.LogContext
import com.cherba29.tally.utils.withMdcLogContext
import graphql.ErrorType
import graphql.ExceptionWhileDataFetching
import graphql.GraphQLError
import graphql.GraphqlErrorBuilder
import graphql.execution.DataFetcherExceptionHandler
import graphql.execution.DataFetcherExceptionHandlerParameters
import graphql.execution.DataFetcherExceptionHandlerResult
import graphql.execution.ResultPath
import graphql.language.SourceLocation
import io.github.oshai.kotlinlogging.KotlinLogging
import java.lang.reflect.InvocationTargetException
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CompletionException

/**
 * GraphQL exception handler that logs exceptions with full contextual details (path, field, arguments)
 * and preserves specific GraphQLErrors for standard GraphQL error reporting.
 */
class LoggingDataFetcherExceptionHandler : DataFetcherExceptionHandler {
  override fun handleException(
    handlerParameters: DataFetcherExceptionHandlerParameters
  ): CompletableFuture<DataFetcherExceptionHandlerResult> {
    val exception = unwrap(handlerParameters.exception)
    val sourceLocation = handlerParameters.sourceLocation
    val path = handlerParameters.path
    val fieldName = handlerParameters.fieldDefinition?.name ?: "unknown"
    val argumentValues = handlerParameters.argumentValues

    val ctx = handlerParameters.dataFetchingEnvironment
      ?.graphQlContext
      ?.get<String>(LogContext.MDC_KEY) ?: "gql/$fieldName"

    withMdcLogContext(ctx) {
      logger.error(exception) {
        "GraphQL fetch error on field '$fieldName' at path '$path' with arguments $argumentValues " +
          "($sourceLocation): ${exception.message}"
      }
    }

    val error: GraphQLError = when (exception) {
      is BudgetLoadingException -> toGraphQLError(exception, sourceLocation, path)
      is NotFoundException ->
        GraphqlErrorBuilder
          .newError()
          .message(exception.message ?: "Resource not found")
          .location(sourceLocation)
          .path(path)
          .errorType(ErrorType.DataFetchingException)
          .extensions(mapOf("code" to "NOT_FOUND"))
          .build()
      is IllegalArgumentException ->
        GraphqlErrorBuilder
          .newError()
          .message(exception.message ?: "Invalid argument")
          .location(sourceLocation)
          .path(path)
          .errorType(ErrorType.ValidationError)
          .extensions(mapOf("code" to "BAD_USER_INPUT"))
          .build()
      is GraphQLError ->
        GraphqlErrorBuilder
          .newError()
          .message(exception.message ?: "GraphQL Error")
          .location(sourceLocation)
          .path(path)
          .errorType(exception.errorType ?: ErrorType.DataFetchingException)
          .extensions(exception.extensions)
          .build()
      else -> ExceptionWhileDataFetching(path, exception, sourceLocation)
    }

    val result = DataFetcherExceptionHandlerResult.newResult().error(error).build()
    return CompletableFuture.completedFuture(result)
  }

  private fun toGraphQLError(
    exception: BudgetLoadingException,
    location: SourceLocation?,
    path: ResultPath?
  ): GraphQLError =
    GraphqlErrorBuilder
      .newError()
      .message(exception.message ?: "Budget loading error")
      .location(location)
      .path(path)
      .errorType(ErrorType.DataFetchingException)
      .extensions(
        buildMap {
          put("code", "BUDGET_LOADING_ERROR")
          exception.fileName?.let { put("file", it) }
          exception.lineNumber?.let { put("line", it) }
          exception.fieldPath?.let { put("fieldPath", it) }
        }
      ).build()

  private fun unwrap(exception: Throwable): Throwable {
    var current = exception
    while (current is CompletionException || current is InvocationTargetException) {
      current = current.cause ?: break
    }
    return current
  }

  companion object {
    private val logger = KotlinLogging.logger {}
  }
}
