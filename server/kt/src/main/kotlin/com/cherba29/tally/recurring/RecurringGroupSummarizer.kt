package com.cherba29.tally.recurring

import kotlinx.datetime.LocalDate
import kotlinx.datetime.daysUntil
import java.security.MessageDigest
import kotlin.math.abs
import kotlin.math.min
import kotlin.math.roundToLong

internal data class RawRecurringGroup(
  val baseIdKey: String,
  val owner: String,
  val label: String,
  val cadence: RecurringCadence,
  val typicalDayOfMonth: Int?,
  val averageAmount: Long,
  val minAmount: Long,
  val maxAmount: Long,
  val totalAmount: Long,
  val isFixedAmount: Boolean,
  val occurrences: List<RecurringOccurrence>
)

/**
 * Infers cadence, representative labels, aggregate statistics, and deterministic IDs
 * for clustered recurring transaction groups.
 */
internal object RecurringGroupSummarizer {
  private const val HASH_HEX_LENGTH = 12
  private const val MAX_TYPICAL_DAY_SPREAD = 5
  private val HEX_CHARS = "0123456789abcdef".toCharArray()

  fun buildRawGroupIfRecurring(
    members: List<NormalizedCandidate>,
    config: RecurringDetectionConfig
  ): RawRecurringGroup? {
    if (members.size < config.minOccurrences) return null

    val distinctDates = members.map { it.candidate.balance.date }.distinct().sorted()
    if (distinctDates.size < 2) return null

    val spanDays = distinctDates.first().daysUntil(distinctDates.last())
    if (spanDays < config.minSpanDays) return null

    val cadence = inferCadence(distinctDates)
    val typicalDayOfMonth = inferTypicalDayOfMonth(distinctDates, cadence)

    val magnitudes = members.map { abs(it.candidate.balance.amount) }
    val minAmount = magnitudes.min()
    val maxAmount = magnitudes.max()
    val totalAmount = magnitudes.sum()
    val averageAmount = (totalAmount.toDouble() / magnitudes.size.toDouble()).roundToLong()
    val isFixedAmount = minAmount == maxAmount

    val sortedOccurrences = members
      .map { nc ->
        val c = nc.candidate
        RecurringOccurrence(
          fromAccountPath = c.fromAccountPath,
          fromAccountName = c.fromAccountName,
          toAccountPath = c.toAccountPath,
          toAccountName = c.toAccountName,
          month = c.month,
          balance = c.balance,
          description = c.description.orEmpty(),
          type = c.type
        )
      }.sortedWith(
        compareByDescending<RecurringOccurrence> { it.balance.date }
          .thenByDescending { it.month }
          .thenBy { it.fromAccountPath }
          .thenBy { it.toAccountPath }
          .thenBy { it.description }
          .thenByDescending { abs(it.balance.amount) }
      )

    val primaryPair = members
      .groupingBy { it.candidate.fromAccountPath to it.candidate.toAccountPath }
      .eachCount()
      .entries
      .minWith(
        compareByDescending<Map.Entry<Pair<String, String>, Int>> { it.value }
          .thenBy { it.key.first }
          .thenBy { it.key.second }
      ).key

    val primaryFromName = members
      .first { it.candidate.fromAccountPath == primaryPair.first }
      .candidate.fromAccountName
    val primaryToName = members
      .first { it.candidate.toAccountPath == primaryPair.second }
      .candidate.toAccountName

    val canonicalNormalized = members
      .groupingBy { it.normalized.normalizedText }
      .eachCount()
      .entries
      .minWith(
        compareByDescending<Map.Entry<String, Int>> { it.value }
          .thenBy { it.key }
      ).key

    val label = pickRepresentativeLabel(members, primaryFromName, primaryToName)
    val owner = members.first().candidate.owner
    val type = members.first().candidate.type
    val baseIdKey = "$owner|${type.name}|${primaryPair.first}|${primaryPair.second}|$canonicalNormalized"

    return RawRecurringGroup(
      baseIdKey = baseIdKey,
      owner = owner,
      label = label,
      cadence = cadence,
      typicalDayOfMonth = typicalDayOfMonth,
      averageAmount = averageAmount,
      minAmount = minAmount,
      maxAmount = maxAmount,
      totalAmount = totalAmount,
      isFixedAmount = isFixedAmount,
      occurrences = sortedOccurrences
    )
  }

  fun assignStableIds(rawGroups: List<RawRecurringGroup>): List<RecurringGroup> {
    val sorted = rawGroups.sortedWith(
      compareBy<RawRecurringGroup>(
        { it.baseIdKey },
        { it.averageAmount },
        { it.typicalDayOfMonth ?: 0 },
        { it.label }
      )
    )

    val usedIds = HashSet<String>()
    return sorted.map { raw ->
      val baseId = shortSha256Hex(raw.baseIdKey)
      var candidateId = baseId
      var suffix = 2
      while (!usedIds.add(candidateId)) {
        candidateId = "$baseId-$suffix"
        suffix++
      }
      RecurringGroup(
        id = candidateId,
        label = raw.label,
        cadence = raw.cadence,
        typicalDayOfMonth = raw.typicalDayOfMonth,
        averageAmount = raw.averageAmount,
        minAmount = raw.minAmount,
        maxAmount = raw.maxAmount,
        totalAmount = raw.totalAmount,
        isFixedAmount = raw.isFixedAmount,
        occurrences = raw.occurrences
      )
    }
  }

  fun inferCadence(sortedDistinctDates: List<LocalDate>): RecurringCadence {
    if (sortedDistinctDates.size < 2) return RecurringCadence.IRREGULAR
    val gaps = (0 until sortedDistinctDates.size - 1)
      .map { i -> sortedDistinctDates[i].daysUntil(sortedDistinctDates[i + 1]) }
      .sorted()
    val medianGap = gaps[gaps.size / 2]
    return when (medianGap) {
      in 5..9 -> RecurringCadence.WEEKLY
      in 12..17 -> RecurringCadence.BIWEEKLY
      in 25..36 -> RecurringCadence.MONTHLY
      in 80..100 -> RecurringCadence.QUARTERLY
      in 345..385 -> RecurringCadence.YEARLY
      else -> RecurringCadence.IRREGULAR
    }
  }

  fun inferTypicalDayOfMonth(
    sortedDistinctDates: List<LocalDate>,
    cadence: RecurringCadence
  ): Int? {
    if (cadence != RecurringCadence.MONTHLY &&
      cadence != RecurringCadence.QUARTERLY &&
      cadence != RecurringCadence.YEARLY
    ) {
      return null
    }
    val days = sortedDistinctDates.map { it.day }.sorted()
    val medianDay = days[days.size / 2]
    val maxCircularDeviation = days.maxOf { day ->
      val raw = abs(day - medianDay)
      min(raw, 30 - raw)
    }
    return if (maxCircularDeviation <= MAX_TYPICAL_DAY_SPREAD) medianDay else null
  }

  private fun pickRepresentativeLabel(
    members: List<NormalizedCandidate>,
    primaryFromName: String,
    primaryToName: String
  ): String {
    class LabelStats(var count: Int, var maxDate: LocalDate)

    val byCleaned = HashMap<String, LabelStats>()
    for (nc in members) {
      val cleaned = DescriptionNormalizer.stripStatusSuffix(nc.candidate.description)
      if (cleaned.isEmpty()) continue
      val date = nc.candidate.balance.date
      val existing = byCleaned[cleaned]
      if (existing == null) {
        byCleaned[cleaned] = LabelStats(1, date)
      } else {
        existing.count++
        if (date > existing.maxDate) {
          existing.maxDate = date
        }
      }
    }

    val bestCleaned = byCleaned.entries
      .minWithOrNull(
        compareByDescending<Map.Entry<String, LabelStats>> { it.value.count }
          .thenByDescending { it.value.maxDate }
          .thenBy { it.key }
      )?.key

    return bestCleaned ?: "$primaryFromName -> $primaryToName"
  }

  private fun shortSha256Hex(input: String): String {
    val digest = MessageDigest.getInstance("SHA-256").digest(input.toByteArray(Charsets.UTF_8))
    val hex = StringBuilder(HASH_HEX_LENGTH)
    for (i in 0 until HASH_HEX_LENGTH / 2) {
      val b = digest[i].toInt() and 0xFF
      hex.append(HEX_CHARS[b ushr 4])
      hex.append(HEX_CHARS[b and 0x0F])
    }
    return hex.toString()
  }
}
