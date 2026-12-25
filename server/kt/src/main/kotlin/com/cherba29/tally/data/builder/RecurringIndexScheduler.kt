package com.cherba29.tally.data.builder

import com.cherba29.tally.data.TransfersFingerprint
import com.cherba29.tally.recurring.RecurringTransactionDetector
import com.cherba29.tally.recurring.RecurringTransactionIndex
import com.cherba29.tally.recurring.TransferCandidate
import com.cherba29.tally.utils.LogContext
import io.github.oshai.kotlinlogging.KotlinLogging
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlin.time.Duration
import kotlin.time.TimeSource
import kotlin.time.measureTimedValue

internal object RecurringIndexScheduler {
  private val logger = KotlinLogging.logger {}

  data class Result(
    val deferred: Deferred<RecurringTransactionIndex>,
    val logDetail: String,
    val elapsed: Duration
  )

  fun schedule(
    candidatesProvider: () -> List<TransferCandidate>,
    fingerprint: TransfersFingerprint,
    recurringContext: BudgetBuilder.RecurringBuildContext?,
    timeSource: TimeSource
  ): Result {
    val prevDeferred = recurringContext?.previousDeferred
    return if (recurringContext?.previousFingerprint == fingerprint &&
      prevDeferred != null &&
      !prevDeferred.isCancelled
    ) {
      Result(prevDeferred, "reused recurring index (transfers unchanged)", Duration.ZERO)
    } else if (recurringContext?.asyncScope != null) {
      if (prevDeferred != null && prevDeferred.isActive) {
        prevDeferred.cancel()
      }
      val deferred = recurringContext.asyncScope.async(Dispatchers.Default + LogContext("recurring-detect")) {
        val (index, bgElapsed) = timeSource.measureTimedValue {
          RecurringTransactionDetector().detect(candidatesProvider())
        }
        logger.info { "Computed ${index.groups.size} recurring groups asynchronously in $bgElapsed" }
        index
      }
      Result(deferred, "scheduled recurring detection asynchronously", Duration.ZERO)
    } else {
      val (index, syncElapsed) = timeSource.measureTimedValue {
        RecurringTransactionDetector().detect(candidatesProvider())
      }
      Result(
        CompletableDeferred(index),
        "${index.groups.size} recurring groups in $syncElapsed",
        syncElapsed
      )
    }
  }
}
