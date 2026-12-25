package com.cherba29.tally.utils

import io.github.oshai.kotlinlogging.KotlinLogging
import kotlinx.coroutines.delay
import java.io.File
import java.io.RandomAccessFile
import kotlin.time.Duration
import kotlin.time.Duration.Companion.milliseconds

internal data class PathWatchDefaults(
  val coalesceDelay: Duration,
  val settleCheckInterval: Duration,
  val maxSettleWait: Duration = DEFAULT_MAX_SETTLE_WAIT
)

internal fun defaultWatchTimingForOs(osName: String = System.getProperty("os.name").orEmpty()): PathWatchDefaults {
  val normalized = osName.lowercase()
  return when {
    normalized.contains("mac") || normalized.contains("darwin") ->
      PathWatchDefaults(coalesceDelay = 50.milliseconds, settleCheckInterval = 50.milliseconds)
    normalized.contains("win") ->
      PathWatchDefaults(coalesceDelay = 25.milliseconds, settleCheckInterval = 50.milliseconds)
    else ->
      PathWatchDefaults(coalesceDelay = 10.milliseconds, settleCheckInterval = 25.milliseconds)
  }
}

/**
 * Polls [file] until its size and mtime stabilize and it can be opened without sharing violations.
 *
 * Empty (0-byte) files must remain unchanged for at least [emptyFileGracePeriod] before settling,
 * preventing premature reloads when editors truncate in-place (`O_TRUNC`) prior to writing.
 */
internal suspend fun waitForFileToSettle(
  file: File,
  checkInterval: Duration,
  maxWait: Duration,
  emptyFileGracePeriod: Duration
): Boolean {
  val intervalMs = checkInterval.inWholeMilliseconds.coerceAtLeast(1L)
  val maxWaitAttempts = (maxWait.inWholeMilliseconds / intervalMs).coerceAtLeast(1L).toInt()
  val requiredEmptyStableChecks =
    ((emptyFileGracePeriod.inWholeMilliseconds + intervalMs - 1) / intervalMs)
      .coerceAtLeast(1L)
      .coerceAtMost(maxWaitAttempts.toLong())
      .toInt()
  var lastSize = -1L
  var lastModified = -1L
  var currentSize = file.length()
  var currentModified = file.lastModified()
  var consecutiveEmptyStableChecks = 0

  var attempts = 0
  while (attempts < maxWaitAttempts) {
    val stable = currentSize == lastSize && currentModified == lastModified
    if (stable && isFileAccessible(file)) {
      if (currentSize > 0L) {
        return true
      }
      consecutiveEmptyStableChecks++
      if (consecutiveEmptyStableChecks >= requiredEmptyStableChecks) {
        return true
      }
    } else {
      consecutiveEmptyStableChecks = 0
    }
    lastSize = currentSize
    lastModified = currentModified
    delay(checkInterval) // Suspend safely, letting other tasks run.

    if (!file.exists()) return false // File was deleted or moved mid-write.
    currentSize = file.length()
    currentModified = file.lastModified()
    attempts++
  }

  if (currentSize == lastSize && currentModified == lastModified && isFileAccessible(file)) {
    return true
  }
  logger.warn { "File $file did not settle after ${checkInterval * maxWaitAttempts}; skipping reload" }
  return false
}

private fun isFileAccessible(file: File): Boolean =
  try {
    val mode = if (file.canWrite()) "rw" else "r"
    RandomAccessFile(file, mode).use { true }
  } catch (_: Exception) {
    false
  }

internal val DEFAULT_MAX_SETTLE_WAIT = 3_000.milliseconds
internal val DEFAULT_EMPTY_FILE_GRACE_PERIOD = 300.milliseconds

private val logger = KotlinLogging.logger {}
