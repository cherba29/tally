package com.cherba29.tally.data

import java.nio.file.Path

/**
 * Exception representing budget loading and validation errors with optional file, line, and field metadata.
 */
class BudgetLoadingException(
  message: String,
  cause: Throwable? = null,
  val fileName: String? = null,
  val lineNumber: Int? = null,
  val fieldPath: String? = null
) : IllegalArgumentException(message, cause)

private val WHILE_PROCESSING_REGEX = Regex("""while processing ([^,\s]+?)(?::(\d+))?(?:,\s*|$)""")
private val AT_FIELD_PATH_REGEX = Regex(""" at ("[^"]+"(?:->"?[^"]+"?)*) while processing""")

fun Throwable.toBudgetLoadingException(defaultFile: Path? = null): BudgetLoadingException {
  if (this is BudgetLoadingException) return this
  val msg = this.message ?: "Budget loading error"
  val match = WHILE_PROCESSING_REGEX.find(msg)
  val file = match?.groups?.get(1)?.value ?: defaultFile?.toString()
  val line = match
    ?.groups
    ?.get(2)
    ?.value
    ?.toIntOrNull()
  val fieldPath = AT_FIELD_PATH_REGEX
    .find(msg)
    ?.groups
    ?.get(1)
    ?.value
  return BudgetLoadingException(
    message = msg,
    cause = this,
    fileName = file,
    lineNumber = line,
    fieldPath = fieldPath
  )
}
