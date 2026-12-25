package com.cherba29.tally.cli.cmds

import com.cherba29.tally.core.Month
import com.github.ajalt.clikt.core.CliktCommand
import com.github.ajalt.clikt.core.CliktError
import com.github.ajalt.clikt.core.Context
import com.github.ajalt.clikt.parameters.options.option
import com.github.ajalt.clikt.parameters.options.required
import com.github.ajalt.clikt.parameters.types.path
import com.jsoizo.kotlincsv.csvReader
import com.jsoizo.kotlincsv.reader.read
import com.jsoizo.kotlincsv.reader.withHeader
import kotlinx.datetime.LocalDate
import kotlinx.datetime.format.char
import kotlinx.datetime.number
import java.math.BigDecimal
import java.nio.file.Path
import java.util.Locale
import kotlin.text.replace

class CsvToTransfers : CliktCommand("csv-to-transfers") {
  override fun help(context: Context) = "Convert give csv file to list of transfers"

  val csvPath: Path by option("--csv-file", help = "Path to the csv file with transactions")
    .path(mustExist = true, canBeDir = false, mustBeReadable = true)
    .required()

  override fun run() {
    echo("Converting csv '$csvPath' to transfers")
    val cleanedCsv = csvPath.toFile().useLines { lines ->
      lines.joinToString("\n") { fixUnquotedAmounts(it) }
    }
    val data = csvReader {
      skipEmptyLine = true
    }.read(cleanedCsv.byteInputStream()) { rows ->
      val records = rows.withHeader()
      val data = mutableMapOf<String, MutableList<String>>()
      for (record in records) {
        for ((header, value) in record) {
          data.getOrPut(header) { mutableListOf() }.add(value)
        }
        echo(record)
      }
      data
    }
    val csvMetadata = getCsvSource(data.keys)
      ?: throw CliktError("Unknown type of csv with fields ${data.keys}")

    val dates = data[csvMetadata.dateField]?.map { LocalDate.parse(it, dateFormat) }
      ?: throw CliktError("Cant find Date field '${csvMetadata.dateField}'")
    val month = dates.max().run { Month(year, month.number - 1) }

    echo("Detected source: ${csvMetadata.name}")
    echo("Detected month: $month")

    val descriptions = data[csvMetadata.descriptionField]
      ?: throw IllegalArgumentException("Cant find description field ${csvMetadata.descriptionField}")
    require(descriptions.size == dates.size)
    val debits = data[csvMetadata.debitField]
      ?: throw IllegalArgumentException("Cant find 'Debit' field")
    require(debits.size == dates.size)

    val credits = data[csvMetadata.creditField]
      ?: throw IllegalArgumentException("Cant find 'Credit' field")
    require(credits.size == dates.size)

    val amountFactor = if (csvMetadata.negated) BigDecimal.valueOf(-1L) else BigDecimal.ONE
    val amountFormat = csvMetadata.amountFormat

    for ((i, date) in dates.withIndex()) {
      val description = descriptions[i]
      val rawAmount = debits[i].asAmount()
        ?: credits[i].asAmount()
        ?: throw IllegalArgumentException(
          "'Credit' or 'Debit' field is not set on row $i for date $date" +
            " debit='${debits[i]}' credit='${credits[i]}'"
        )
      val amount = rawAmount.multiply(amountFactor)

      if (amount < BigDecimal.ZERO && description.contains("payment", ignoreCase = true)) {
        continue
      }
      val formattedAmount = String.format(Locale.US, amountFormat, amount)
      echo("    - { grp: $month, date: $date, camt: $formattedAmount, desc: \"$description\" }")
    }
  }

  companion object {
    private val unquotedAmountRegex = Regex(
      """(?<=^|,)\s*([+-]?\s*\$?\s*[+-]?\s*\d{1,3}(?:,\d{3})+(?:\.\d+)?)\s*(?=,|$)"""
    )

    fun fixUnquotedAmounts(line: String): String {
      if (!line.contains(',')) return line
      val sb = StringBuilder()
      var inQuotes = false
      var segmentStart = 0
      var i = 0
      while (i < line.length) {
        val c = line[i]
        if (c == '"') {
          if (inQuotes) {
            if (i + 1 < line.length && line[i + 1] == '"') {
              i += 2
              continue
            }
            sb.append(line.substring(segmentStart, i + 1))
            inQuotes = false
            segmentStart = i + 1
          } else {
            val unquotedSegment = line.substring(segmentStart, i)
            sb.append(unquotedSegment.replace(unquotedAmountRegex) { "\"${it.value.trim()}\"" })
            inQuotes = true
            segmentStart = i
          }
        }
        i++
      }
      if (segmentStart < line.length) {
        val remaining = line.substring(segmentStart)
        if (inQuotes) {
          sb.append(remaining)
        } else {
          sb.append(remaining.replace(unquotedAmountRegex) { "\"${it.value.trim()}\"" })
        }
      }
      return sb.toString()
    }

    private val currencyCleanRegex = Regex("[$,\\s]+")

    fun String.asAmount(): BigDecimal? = this.replace(currencyCleanRegex, "").toBigDecimalOrNull()

    data class CsvMetadata(
      val name: String,
      val fields: Set<String>,
      val dateField: String,
      val descriptionField: String,
      val debitField: String,
      val creditField: String,
      val negated: Boolean,
      val amountFormat: String
    )

    private val creditCardFields = listOf(
      CsvMetadata(
        name = "costco",
        setOf("Status", "Date", "Description", "Debit", "Credit", "Member Name"),
        dateField = "Date",
        descriptionField = "Description",
        debitField = "Debit",
        creditField = "Credit",
        negated = false,
        amountFormat = "%7.2f"
      ),
      CsvMetadata(
        name = "citi-double",
        setOf("Status", "Date", "Description", "Debit", "Credit"),
        dateField = "Date",
        descriptionField = "Description",
        debitField = "Debit",
        creditField = "Credit",
        negated = false,
        amountFormat = "%7.2f"
      ),
      CsvMetadata(
        name = "chase_amazon",
        setOf("Transaction Date", "Post Date", "Description", "Category", "Type", "Amount", "Memo"),
        dateField = "Transaction Date",
        descriptionField = "Description",
        debitField = "Amount",
        creditField = "Amount",
        negated = true,
        amountFormat = "%7.2f"
      )
    )

    fun getCsvSource(header: Set<String>): CsvMetadata? {
      for (metadata in creditCardFields) {
        if (metadata.fields == header) return metadata
      }
      return null
    }

    val dateFormat = LocalDate.Format {
      monthNumber()
      char('/')
      day()
      char('/')
      year()
    }
  }
}
