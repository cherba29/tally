package com.cherba29.tally.utils

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.launchIn
import kotlinx.coroutines.flow.onCompletion
import kotlinx.coroutines.flow.onEach
import java.lang.AutoCloseable

// Eagerly runs given flow in separate coroutine,
// providing access to last non-null state.
// If state is null then accessing it will block until it is set or fail fast if the flow completes empty.
class LastSetFlowState<R : Any>(
  updates: Flow<R?>,
  scope: CoroutineScope = CoroutineScope(Dispatchers.IO + SupervisorJob())
) : AutoCloseable {
  private sealed interface Slot<out R> {
    data class Value<R>(val value: R) : Slot<R>

    data class CompletedEmpty(val cause: Throwable?) : Slot<Nothing>
  }

  private val stateFlow = MutableStateFlow<Slot<R>?>(null)
  private val watcherJob: Job = updates
    .filterNotNull()
    .onEach { stateFlow.value = Slot.Value(it) }
    .onCompletion { cause ->
      if (stateFlow.value == null) {
        stateFlow.value = Slot.CompletedEmpty(cause)
      }
    }.launchIn(scope)

  // Will suspend until first non-null value is emitted, or throw if upstream completes without emitting.
  suspend fun last(): R =
    when (val slot = stateFlow.filterNotNull().first()) {
      is Slot.Value -> slot.value
      is Slot.CompletedEmpty ->
        throw slot.cause
          ?: NoSuchElementException("Flow completed without emitting any value")
    }

  override fun close() = watcherJob.cancel()
}
