package com.cherba29.tally.utils

import ch.qos.logback.classic.pattern.ClassicConverter
import ch.qos.logback.classic.spi.ILoggingEvent
import kotlinx.coroutines.ThreadContextElement
import kotlinx.coroutines.withContext
import org.slf4j.MDC
import kotlin.coroutines.AbstractCoroutineContextElement
import kotlin.coroutines.CoroutineContext

/**
 * Coroutine context element that propagates a descriptive logical context name into SLF4J MDC
 * across thread hops and suspensions, allowing Logback to log meaningful names (e.g.
 * `[path-watcher]`, `[budget-loader]`, `[http-4/table]`) instead of `[DefaultDispatcher-worker-N]`.
 */
class LogContext(
  val name: String
) : AbstractCoroutineContextElement(Key),
  ThreadContextElement<String?> {
  override fun updateThreadContext(context: CoroutineContext): String? {
    val previous = MDC.get(MDC_KEY)
    MDC.put(MDC_KEY, name)
    return previous
  }

  override fun restoreThreadContext(
    context: CoroutineContext,
    oldState: String?
  ) {
    if (oldState == null) {
      MDC.remove(MDC_KEY)
    } else {
      MDC.put(MDC_KEY, oldState)
    }
  }

  override fun toString(): String = "LogContext($name)"

  companion object Key : CoroutineContext.Key<LogContext> {
    const val MDC_KEY = "ctx"

    fun current(): String? = MDC.get(MDC_KEY)
  }
}

/**
 * Runs [block] with [LogContext] installed on the coroutine context.
 */
suspend inline fun <T> withLogContext(
  name: String,
  crossinline block: suspend () -> T
): T = withContext(LogContext(name)) { block() }

/**
 * Runs synchronous [block] with [LogContext.MDC_KEY] temporarily set to [name] in SLF4J MDC,
 * restoring the previous value on exit. Useful for non-suspending callbacks invoked on
 * arbitrary worker threads (such as GraphQL instrumentation/exception hooks).
 */
inline fun <T> withMdcLogContext(
  name: String,
  block: () -> T
): T {
  val previous = MDC.get(LogContext.MDC_KEY)
  MDC.put(LogContext.MDC_KEY, name)
  return try {
    block()
  } finally {
    if (previous == null) {
      MDC.remove(LogContext.MDC_KEY)
    } else {
      MDC.put(LogContext.MDC_KEY, previous)
    }
  }
}

/**
 * Logback pattern converter (`%ctx`) that outputs the active [LogContext] from MDC when present,
 * falling back to the JVM thread name otherwise.
 */
class LogContextConverter : ClassicConverter() {
  override fun convert(event: ILoggingEvent): String =
    event.mdcPropertyMap[LogContext.MDC_KEY]?.takeIf { it.isNotBlank() } ?: event.threadName
}
