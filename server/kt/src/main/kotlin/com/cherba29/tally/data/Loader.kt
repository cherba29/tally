package com.cherba29.tally.data

import com.cherba29.tally.utils.LastSetFlowState
import com.cherba29.tally.utils.LogContext
import com.cherba29.tally.utils.WatchResult
import com.cherba29.tally.utils.scan
import com.cherba29.tally.utils.watchedEventFlow
import com.cherba29.tally.utils.withLogContext
import com.fasterxml.jackson.core.JsonProcessingException
import io.github.oshai.kotlinlogging.KotlinLogging
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.map
import java.io.IOException
import java.lang.AutoCloseable
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.attribute.BasicFileAttributes
import java.nio.file.attribute.FileTime
import kotlin.io.path.extension
import kotlin.time.Duration
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.TimeSource
import kotlin.time.measureTime

sealed interface LoadResult {
  data class Success(val budget: Budget) : LoadResult

  data class Failure(val error: Throwable) : LoadResult
}

interface BudgetProvider {
  val updates: Flow<LoadResult>

  suspend fun budget(): Budget
}

class Loader(
  pathUpdates: Flow<WatchResult>,
  watchScope: CoroutineScope = CoroutineScope(Dispatchers.IO + SupervisorJob() + LogContext("budget-loader")),
  private val timeSource: TimeSource = TimeSource.Monotonic,
  processedBudget: ProcessedBudget? = null,
  private val transientErrorRetryDelays: List<Duration> = DEFAULT_TRANSIENT_ERROR_RETRY_DELAYS
) : BudgetProvider, AutoCloseable {
  private val loaderScope: CoroutineScope = CoroutineScope(
    watchScope.coroutineContext + SupervisorJob(watchScope.coroutineContext[Job]) + LogContext("budget-loader")
  )
  private val budgetState: ProcessedBudget = processedBudget ?: ProcessedBudget(timeSource, loaderScope)

  val loadedOn: Duration? get() = budgetState.loadedOn
  private val _updates =
    MutableSharedFlow<LoadResult>(replay = 0, extraBufferCapacity = 64, onBufferOverflow = BufferOverflow.DROP_OLDEST)
  override val updates: Flow<LoadResult> = _updates.asSharedFlow()

  private val state = LastSetFlowState<LoadResult>(
    pathUpdates.map { result ->
      withLogContext("budget-loader") {
        process(budgetState, result) { rootPath, relativePath ->
          addFileWithRetry(budgetState, rootPath, relativePath, transientErrorRetryDelays)
        }
      }?.also {
        _updates.tryEmit(it)
      }
    },
    loaderScope
  )

  override suspend fun budget(): Budget =
    when (val result = state.last()) {
      is LoadResult.Success -> result.budget
      is LoadResult.Failure -> throw result.error
    }

  override fun close() {
    state.close()
    loaderScope.cancel()
  }

  companion object {
    private val logger = KotlinLogging.logger {}
    private val filePathFilter: (Path) -> Boolean = { it.extension == "yaml" }
    internal val DEFAULT_TRANSIENT_ERROR_RETRY_DELAYS = listOf(50.milliseconds, 100.milliseconds, 200.milliseconds)
    private const val MAX_IMMEDIATE_TORN_READ_RETRIES = 3

    private data class FileSnapshot(
      val exists: Boolean,
      val size: Long,
      val lastModified: FileTime?
    )

    private fun fileSnapshot(path: Path): FileSnapshot =
      try {
        val attrs = Files.readAttributes(path, BasicFileAttributes::class.java)
        FileSnapshot(
          exists = true,
          size = attrs.size(),
          lastModified = attrs.lastModifiedTime()
        )
      } catch (_: IOException) {
        FileSnapshot(exists = false, size = -1L, lastModified = null)
      }

    internal fun isTransientReadOrParseError(error: Throwable): Boolean {
      var current: Throwable? = error
      var depth = 0
      while (current != null && depth < 10) {
        if (current is IOException || current is JsonProcessingException) {
          return true
        }
        current = current.cause
        depth++
      }
      return false
    }

    private suspend fun addFileWithRetry(
      processedBudget: ProcessedBudget,
      rootPath: Path,
      relativePath: Path,
      retryDelays: List<Duration>
    ) {
      val fullPath = rootPath.resolve(relativePath)
      var delayIndex = 0
      var tornReadRetries = 0
      while (true) {
        val before = fileSnapshot(fullPath)
        try {
          processedBudget.addFile(rootPath, relativePath)
          return
        } catch (e: CancellationException) {
          throw e
        } catch (e: Throwable) {
          val after = fileSnapshot(fullPath)
          val fileChangedDuringRead = before != after
          val retryable = fileChangedDuringRead || isTransientReadOrParseError(e)
          if (!retryable) {
            throw e
          }
          if (fileChangedDuringRead && tornReadRetries < MAX_IMMEDIATE_TORN_READ_RETRIES) {
            tornReadRetries++
            logger.warn {
              "File $relativePath changed during read/parse (attempt $tornReadRetries); retrying immediately"
            }
            continue
          }
          if (delayIndex >= retryDelays.size) {
            throw e
          }
          val wait = retryDelays[delayIndex++]
          logger.warn {
            "Transient load error for $relativePath (${e.message}); retrying in ${wait.inWholeMilliseconds}ms"
          }
          delay(wait)
        }
      }
    }

    fun loadFrom(
      path: Path,
      timeSource: TimeSource = TimeSource.Monotonic
    ): Budget {
      val fileResults = path.scan(filePathFilter)
      val processedBudget = ProcessedBudget(timeSource)
      var lastResult: LoadResult? = null
      for (fileResult in fileResults) {
        val result = process(processedBudget, fileResult) { rootPath, relativePath ->
          processedBudget.addFile(rootPath, relativePath)
        }
        if (result != null) {
          lastResult = result
        }
      }
      return when (lastResult) {
        is LoadResult.Success -> lastResult.budget
        is LoadResult.Failure -> throw lastResult.error
        null -> processedBudget.dataPayload
      }
    }

    fun watchPath(path: Path) = Loader(path.watchedEventFlow(filePathFilter = filePathFilter))

    private inline fun process(
      processedBudget: ProcessedBudget,
      watchResult: WatchResult,
      addFile: (Path, Path) -> Unit
    ): LoadResult? {
      when (watchResult.action) {
        WatchResult.Action.REPROCESS -> {
          if (watchResult.relativePath != null) {
            try {
              addFile(watchResult.rootPath, watchResult.relativePath)
            } catch (e: CancellationException) {
              throw e
            } catch (e: Exception) {
              logger.error { "Failed to reload ${watchResult.relativePath}. $e" }
              return LoadResult.Failure(e.toBudgetLoadingException(watchResult.relativePath))
            }
          }
          val reprocessTime = processedBudget.timeSource.measureTime {
            try {
              processedBudget.reProcess()
            } catch (e: CancellationException) {
              throw e
            } catch (e: Exception) {
              logger.error(e) { "Failed to reprocess $watchResult." }
              return LoadResult.Failure(e.toBudgetLoadingException(watchResult.relativePath))
            }
          }
          logger.info { "Rebuilt budget in ${reprocessTime.inWholeMilliseconds}ms" }
          return LoadResult.Success(processedBudget.dataPayload)
        }

        WatchResult.Action.ADD -> {
          try {
            addFile(
              watchResult.rootPath,
              watchResult.relativePath
                ?: throw IllegalStateException("Adding null file to ${watchResult.rootPath}")
            )
          } catch (e: CancellationException) {
            throw e
          } catch (e: Exception) {
            logger.error { "Failed to reload ${watchResult.relativePath}. $e" }
            return LoadResult.Failure(e.toBudgetLoadingException(watchResult.relativePath))
          }
          return null
        }

        WatchResult.Action.REMOVE -> {
          val reprocessTime = processedBudget.timeSource.measureTime {
            try {
              processedBudget.removeFile(
                watchResult.relativePath
                  ?: throw IllegalStateException("Removing null file from ${watchResult.rootPath}")
              )
              processedBudget.reProcess()
            } catch (e: CancellationException) {
              throw e
            } catch (e: Exception) {
              logger.error { "Failed to remove file ${watchResult.relativePath}. $e" }
              return LoadResult.Failure(e.toBudgetLoadingException(watchResult.relativePath))
            }
          }
          logger.info { "Rebuilt budget in ${reprocessTime.inWholeMilliseconds}ms" }
          return LoadResult.Success(processedBudget.dataPayload)
        }

        WatchResult.Action.REMOVE_ALL -> {
          try {
            processedBudget.removeAll()
          } catch (e: CancellationException) {
            throw e
          } catch (e: Exception) {
            logger.error { "Failed to remove all for ${watchResult.rootPath}. $e" }
            return LoadResult.Failure(e.toBudgetLoadingException())
          }
          return null
        }
      }
    }
  }
}
