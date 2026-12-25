package com.cherba29.tally.server

import com.cherba29.tally.utils.LogContext
import com.cherba29.tally.utils.withMdcLogContext
import graphql.ExecutionResult
import graphql.execution.instrumentation.InstrumentationContext
import graphql.execution.instrumentation.InstrumentationState
import graphql.execution.instrumentation.SimplePerformantInstrumentation
import graphql.execution.instrumentation.parameters.InstrumentationExecutionParameters
import io.github.oshai.kotlinlogging.KotlinLogging
import kotlinx.coroutines.CoroutineScope
import java.util.Locale
import kotlin.coroutines.EmptyCoroutineContext

/**
 * Instrumentation that propagates a descriptive [LogContext] into GraphQL data fetchers and
 * logs GraphQL query execution latency, operation details, and error summaries.
 */
class QueryLoggingInstrumentation : SimplePerformantInstrumentation() {
  override fun beginExecution(
    parameters: InstrumentationExecutionParameters,
    state: InstrumentationState?
  ): InstrumentationContext<ExecutionResult> {
    val startNano = System.nanoTime()
    val operation = parameters.operation
      ?: parameters.executionInput.operationName
      ?: parameters.query?.let { operationNameRegex.find(it)?.groupValues?.get(1) }
      ?: "query"
    val parentCtx = LogContext.current()
    val gqlCtx = if (parentCtx != null) "$parentCtx/$operation" else "gql/$operation"
    val graphQLContext = parameters.graphQLContext
    val existingScope = graphQLContext.get<CoroutineScope>(CoroutineScope::class)
    val baseContext = existingScope?.coroutineContext ?: EmptyCoroutineContext
    graphQLContext.put(CoroutineScope::class, CoroutineScope(baseContext + LogContext(gqlCtx)))
    graphQLContext.put(LogContext.MDC_KEY, gqlCtx)

    val firstLine = parameters.query
      ?.lineSequence()
      ?.firstOrNull { it.isNotBlank() }
      ?.trim() ?: "unknown"
    withMdcLogContext(gqlCtx) {
      logger.info { "--> GraphQL execution started: op='$operation', query='$firstLine'" }
    }

    return object : InstrumentationContext<ExecutionResult> {
      override fun onDispatched() {}

      override fun onCompleted(
        result: ExecutionResult?,
        t: Throwable?
      ) {
        val durationMs = (System.nanoTime() - startNano) / 1_000_000.0
        val formattedDuration = String.format(Locale.US, "%.2f", durationMs)
        withMdcLogContext(gqlCtx) {
          if (t != null) {
            logger.error(t) { "<-- GraphQL execution failed in ${formattedDuration}ms: ${t.message}" }
          } else if (result != null && result.errors.isNotEmpty()) {
            val errorMessages = result.errors.joinToString(", ") { it.message ?: "unknown" }
            logger.warn {
              "<-- GraphQL execution completed with ${result.errors.size} error(s) in ${formattedDuration}ms: " +
                errorMessages
            }
          } else {
            logger.info { "<-- GraphQL execution completed successfully in ${formattedDuration}ms" }
          }
        }
      }
    }
  }

  companion object {
    private val logger = KotlinLogging.logger {}
    private val operationNameRegex = Regex("""^\s*(?:query|mutation|subscription)\s+([A-Za-z_][A-Za-z0-9_]*)""")
  }
}
