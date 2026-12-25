package com.cherba29.tally.utils

import io.github.oshai.kotlinlogging.KotlinLogging
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.channels.SendChannel
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.channelFlow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.runInterruptible
import kotlinx.coroutines.withContext
import java.io.IOException
import java.nio.file.ClosedWatchServiceException
import java.nio.file.FileSystems
import java.nio.file.Path
import java.nio.file.StandardWatchEventKinds
import java.nio.file.WatchKey
import java.nio.file.WatchService
import java.util.concurrent.ConcurrentHashMap
import kotlin.io.path.PathWalkOption
import kotlin.io.path.div
import kotlin.io.path.isDirectory
import kotlin.io.path.pathString
import kotlin.io.path.relativeTo
import kotlin.io.path.walk
import kotlin.time.Duration

data class WatchResult(
  val rootPath: Path,
  val relativePath: Path?,
  val action: Action
) {
  enum class Action {
    /**
     * Add this item to the list to be processed.
     */
    ADD,

    /**
     * Remove this item from the list and reprocess.
     */
    REMOVE,

    /**
     * Remove all items from the list, and wait for new ones to be added.
     */
    REMOVE_ALL,

    /**
     * Reprocess all added items in the list.
     */
    REPROCESS
  }
}

fun Path.scan(filePathFilter: (Path) -> Boolean) =
  sequence {
    val watchedPath = try {
      this@scan.toRealPath() // walk below does not work for relative paths.
    } catch (_: IOException) {
      return@sequence // Return empty sequence if path does not exist.
    }
    for (filePath in watchedPath.walk()) {
      val relativeFilePath = filePath.relativeTo(watchedPath)
      if (ignorePathRegex.containsMatchIn(relativeFilePath.pathString)) {
        continue
      }
      if (filePathFilter(relativeFilePath)) {
        yield(WatchResult(this@scan, relativeFilePath, WatchResult.Action.ADD))
      }
    }
    yield(WatchResult(this@scan, null, WatchResult.Action.REPROCESS))
  }

/**
 * Watches for changes in this path and emits WatchResults.
 * Paths starting with '_' are skipped and ignored.
 *
 * @param coalesceDelay Brief delay after a filesystem event wakes the watcher so OS multi-part
 *   flush bursts are drained together from the same [WatchKey]. Defaults are tuned per OS.
 * @param settleCheckInterval Interval between size/mtime stability checks for created or modified
 *   files. Defaults are tuned per OS.
 * @param maxSettleWait Total maximum duration to wait for a file to finish writing.
 * @param emptyFileGracePeriod Minimum duration a 0-byte file must remain unchanged before settling,
 *   avoiding premature reloads when an editor truncates a file in-place (`O_TRUNC`) before writing.
 */
fun Path.watchedEventFlow(
  coalesceDelay: Duration = defaultWatchTimingForOs().coalesceDelay,
  settleCheckInterval: Duration = defaultWatchTimingForOs().settleCheckInterval,
  maxSettleWait: Duration = DEFAULT_MAX_SETTLE_WAIT,
  emptyFileGracePeriod: Duration = DEFAULT_EMPTY_FILE_GRACE_PERIOD,
  filePathFilter: (Path) -> Boolean
): Flow<WatchResult> =
  watchedEventFlowInternal(
    coalesceDelay = coalesceDelay,
    settleCheckInterval = settleCheckInterval,
    maxSettleWait = maxSettleWait,
    emptyFileGracePeriod = emptyFileGracePeriod,
    watchServiceFactory = { FileSystems.getDefault().newWatchService() },
    filePathFilter = filePathFilter
  )

internal fun Path.watchedEventFlowInternal(
  coalesceDelay: Duration = defaultWatchTimingForOs().coalesceDelay,
  settleCheckInterval: Duration = defaultWatchTimingForOs().settleCheckInterval,
  maxSettleWait: Duration = DEFAULT_MAX_SETTLE_WAIT,
  emptyFileGracePeriod: Duration = DEFAULT_EMPTY_FILE_GRACE_PERIOD,
  watchServiceFactory: () -> WatchService = { FileSystems.getDefault().newWatchService() },
  registerPath: (Path, WatchService) -> WatchKey = { dir, ws -> dir.register(ws, *eventsToWatch) },
  filePathFilter: (Path) -> Boolean
): Flow<WatchResult> {
  val watchedPath = try {
    this.toRealPath() // walk below does not work for relative paths.
  } catch (_: IOException) {
    return flowOf() // Return empty flow if path does not exist.
  }
  val rootPath = this
  return channelFlow {
    withContext(LogContext("path-watcher")) {
      val session = PathWatchSession(
        rootPath = rootPath,
        watchedPath = watchedPath,
        watcher = watchServiceFactory(),
        registerPath = registerPath,
        filePathFilter = filePathFilter,
        coalesceDelay = coalesceDelay,
        settleCheckInterval = settleCheckInterval,
        maxSettleWait = maxSettleWait,
        emptyFileGracePeriod = emptyFileGracePeriod,
        channel = channel
      )
      try {
        session.run()
      } finally {
        session.close()
      }
    }
  }
}

private class PathWatchSession(
  private val rootPath: Path,
  private val watchedPath: Path,
  private val watcher: WatchService,
  private val registerPath: (Path, WatchService) -> WatchKey,
  private val filePathFilter: (Path) -> Boolean,
  private val coalesceDelay: Duration,
  private val settleCheckInterval: Duration,
  private val maxSettleWait: Duration,
  private val emptyFileGracePeriod: Duration,
  private val channel: SendChannel<WatchResult>
) {
  private val watchKeyToFolderMap = mutableMapOf<WatchKey, Path>()
  private val watchedFolders = mutableSetOf<Path>()
  private val activeChecks = ConcurrentHashMap<Path, Job>()
  private val watcherScope = CoroutineScope(Dispatchers.IO + SupervisorJob() + LogContext("path-settle"))
  private val watchedFiles = ConcurrentHashMap.newKeySet<Path>()

  suspend fun run() {
    logger.info { "Registering all paths under $watchedPath" }
    registerDirectoryTree(watchedPath, logEachDirectory = true)
    val rootKey = watchKeyToFolderMap.entries.firstOrNull { it.value == Path.of("") }?.key

    emitFullScan()

    while (currentCoroutineContext().isActive) {
      val key: WatchKey = try {
        runInterruptible(Dispatchers.IO) {
          logger.info { "Waiting for changes to $watchedPath" }
          watcher.take()
        }
      } catch (_: ClosedWatchServiceException) {
        break
      }
      val updatedFolderPath = watchKeyToFolderMap[key]
      // Brief delay to let OS queue multipart flush events into the same pollEvents() batch.
      if (coalesceDelay.isPositive()) {
        delay(coalesceDelay)
      }
      if (updatedFolderPath != null) {
        processKeyEvents(key, updatedFolderPath)
      } else {
        logger.warn { "Could not find registered key for $key" }
      }
      if (!key.reset()) {
        watchKeyToFolderMap.remove(key)
        if (key == rootKey || updatedFolderPath == Path.of("")) {
          break
        }
      }
    }
  }

  private suspend fun processKeyEvents(
    key: WatchKey,
    updatedFolderPath: Path
  ) {
    for (event in key.pollEvents()) {
      if (event.kind() == StandardWatchEventKinds.OVERFLOW) {
        handleOverflow()
        continue
      }
      val contextPath = event.context() as? Path ?: continue
      val filePath = updatedFolderPath / contextPath // Relative to watched root path.
      if (ignorePathRegex.containsMatchIn(filePath.pathString)) {
        continue
      }
      val isWatchedFolder = filePath in watchedFolders || watchedFolders.any { it.startsWith(filePath) }
      logger.info { "$ANSI_YELLOW$filePath$ANSI_RESET for event ${event.kind()} count=${event.count()}" }
      when (event.kind()) {
        StandardWatchEventKinds.ENTRY_CREATE -> handleEntryCreate(filePath)
        StandardWatchEventKinds.ENTRY_DELETE -> handleEntryDelete(filePath, isWatchedFolder)
        StandardWatchEventKinds.ENTRY_MODIFY -> {
          if (filePathFilter(filePath)) {
            scheduleFileSettle(watchedPath / filePath, filePath)
          }
        }
        else -> logger.warn { "Ignoring unknown watch event ${event.kind()} for $filePath" }
      }
    }
  }

  private suspend fun registerDirectoryTree(
    directory: Path,
    logEachDirectory: Boolean
  ) {
    directory
      .walk(PathWalkOption.INCLUDE_DIRECTORIES)
      .filter { it.isDirectory() && !ignorePathRegex.containsMatchIn(it.pathString) }
      .forEach { dir ->
        if (logEachDirectory) {
          logger.info { "Registering $dir" }
        }
        val relative = watchedPath.relativize(dir)
        val dirKey = withContext(Dispatchers.IO) {
          registerPath(dir, watcher)
        }
        watchKeyToFolderMap[dirKey] = relative
        watchedFolders.add(relative)
      }
  }

  private suspend fun emitFullScan() {
    rootPath.scan(filePathFilter).forEach { result ->
      if (result.relativePath != null) {
        watchedFiles.add(result.relativePath)
      }
      channel.send(result)
    }
  }

  private suspend fun handleOverflow() {
    // Queue overflowed; rescan everything so no changes are missed.
    logger.warn { "Filesystem event overflow at $rootPath, rescanning..." }
    channel.send(WatchResult(rootPath, null, WatchResult.Action.REMOVE_ALL))
    watchedFiles.clear()
    emitFullScan()
  }

  private suspend fun handleEntryCreate(filePath: Path) {
    val fullPath = watchedPath / filePath
    if (fullPath.isDirectory()) {
      logger.info { "Registering new directory $fullPath" }
      registerDirectoryTree(fullPath, logEachDirectory = false)
      // Newly added directory may already contain files; scan and emit them.
      fullPath.scan(filePathFilter).forEach {
        if (it.relativePath != null) {
          val relativeFile = filePath / it.relativePath
          watchedFiles.add(relativeFile)
          channel.send(WatchResult(rootPath, relativeFile, WatchResult.Action.ADD))
        } else {
          channel.send(WatchResult(rootPath, null, WatchResult.Action.REPROCESS))
        }
      }
    } else if (filePathFilter(filePath)) {
      // Settle newly created files too so Windows/macOS writers release locks and finish
      // flushing, and create + immediate modify events coalesce into one REPROCESS.
      scheduleFileSettle(fullPath, filePath)
    }
  }

  private suspend fun handleEntryDelete(
    filePath: Path,
    isWatchedFolder: Boolean
  ) {
    val fullPath = watchedPath / filePath
    if (isWatchedFolder) {
      logger.info { "Handling directory delete for $ANSI_YELLOW$fullPath$ANSI_RESET" }
      val keysToCancel = watchKeyToFolderMap.filter {
        it.value == filePath || it.value.startsWith(filePath)
      }
      for ((k, _) in keysToCancel) {
        k.cancel()
        watchKeyToFolderMap.remove(k)
      }
      watchedFolders.removeIf { it == filePath || it.startsWith(filePath) }

      val checksToCancel = activeChecks.filter { it.key.startsWith(fullPath) }
      for ((p, job) in checksToCancel) {
        job.cancel()
        activeChecks.remove(p, job)
      }

      val filesToRemove = watchedFiles.filter { it.startsWith(filePath) }
      for (file in filesToRemove) {
        watchedFiles.remove(file)
        channel.send(WatchResult(rootPath, file, WatchResult.Action.REMOVE))
      }
    } else if (filePathFilter(filePath)) {
      activeChecks.remove(fullPath)?.cancel()
      watchedFiles.remove(filePath)
      channel.send(WatchResult(rootPath, filePath, WatchResult.Action.REMOVE))
    }
  }

  private fun scheduleFileSettle(
    fullPath: Path,
    filePath: Path
  ) {
    val file = fullPath.toFile()
    if (!file.exists() || !file.isFile) return
    // Cancel any in-flight settle check for this file and restart the timer (Debounce/Settle).
    activeChecks[fullPath]?.cancel()

    val checkJob = watcherScope.launch(start = CoroutineStart.LAZY) {
      val selfJob = coroutineContext[Job]
      try {
        if (waitForFileToSettle(file, settleCheckInterval, maxSettleWait, emptyFileGracePeriod)) {
          watchedFiles.add(filePath)
          channel.send(WatchResult(rootPath, filePath, WatchResult.Action.REPROCESS))
        }
      } finally {
        if (selfJob != null) {
          activeChecks.remove(fullPath, selfJob)
        }
      }
    }
    activeChecks[fullPath] = checkJob
    checkJob.start()
  }

  suspend fun close() {
    withContext(NonCancellable + Dispatchers.IO + LogContext("path-watcher")) {
      logger.info { "Closing watcher for path '$rootPath'" }
      activeChecks.values.forEach { it.cancel() }
      activeChecks.clear()
      watcherScope.cancel()
      watcher.close()
    }
  }
}

private val eventsToWatch = arrayOf(
  StandardWatchEventKinds.ENTRY_CREATE,
  StandardWatchEventKinds.ENTRY_DELETE,
  StandardWatchEventKinds.ENTRY_MODIFY,
  StandardWatchEventKinds.OVERFLOW
)
internal val ignorePathRegex = Regex("(^_)|([/\\\\]_)")
private const val ANSI_RESET = "\u001B[0m"
private const val ANSI_YELLOW = "\u001B[33m"
private val logger = KotlinLogging.logger {}
