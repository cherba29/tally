package com.cherba29.tally.recurring

import com.cherba29.tally.core.Transaction
import kotlinx.datetime.LocalDate

/**
 * Detects groups of recurring transactions from canonical transfer candidates using
 * exact-template pre-grouping, rare-token (IDF) blocking, anti-chaining average-linkage
 * clustering, and cadence inference.
 */
class RecurringTransactionDetector(
  private val config: RecurringDetectionConfig = RecurringDetectionConfig()
) {
  private val clusterer = RecurringCandidateClusterer(config)

  private data class PartitionKey(
    val owner: String,
    val type: Transaction.Type,
    val flowSign: Int
  )

  fun detect(candidates: List<TransferCandidate>): RecurringTransactionIndex {
    if (candidates.size < config.minOccurrences) return RecurringTransactionIndex.EMPTY

    val normalizedCandidates = candidates.map {
      NormalizedCandidate(it, DescriptionNormalizer.normalize(it.description))
    }

    val partitions = normalizedCandidates.groupBy { nc ->
      PartitionKey(
        owner = nc.candidate.owner,
        type = nc.candidate.type,
        flowSign = if (nc.candidate.balance.amount >= 0) 1 else -1
      )
    }

    val rawGroups = mutableListOf<RawRecurringGroup>()
    val sortedPartitionKeys = partitions.keys.sortedWith(
      compareBy<PartitionKey>({ it.owner }, { it.type.name }, { it.flowSign })
    )

    val totalWeight = config.descWeight + config.accountWeight + config.amountWeight + config.timingWeight
    val exactSameAccountAlwaysMerges =
      totalWeight > 0.0 && (config.descWeight + config.accountWeight) / totalWeight >= config.similarityThreshold

    for (key in sortedPartitionKeys) {
      val partitionItems = partitions[key].orEmpty()
      if (partitionItems.size < config.minOccurrences) continue

      val blankItems = mutableListOf<NormalizedCandidate>()
      val nonBlankItems = mutableListOf<NormalizedCandidate>()
      for (item in partitionItems) {
        if (item.normalized.isEmpty) blankItems.add(item) else nonBlankItems.add(item)
      }

      if (nonBlankItems.size >= config.minOccurrences) {
        val memberGroups = if (exactSameAccountAlwaysMerges) {
          clusterer.clusterNonBlankByTemplate(nonBlankItems)
        } else {
          clusterer.clusterItemsDirectly(nonBlankItems)
        }
        for (members in memberGroups) {
          RecurringGroupSummarizer.buildRawGroupIfRecurring(members, config)?.let { rawGroups.add(it) }
        }
      }

      if (blankItems.size >= config.minOccurrences) {
        val byPair = blankItems.groupBy { it.candidate.fromAccountPath to it.candidate.toAccountPath }
        for (pairItems in byPair.values) {
          if (pairItems.size < config.minOccurrences) continue
          for (members in clusterer.clusterItemsDirectly(pairItems)) {
            RecurringGroupSummarizer.buildRawGroupIfRecurring(members, config)?.let { rawGroups.add(it) }
          }
        }
      }
    }

    if (rawGroups.isEmpty()) return RecurringTransactionIndex.EMPTY

    val groups = RecurringGroupSummarizer.assignStableIds(rawGroups)
    return RecurringTransactionIndex.fromGroups(groups)
  }

  companion object {
    internal fun inferCadence(sortedDistinctDates: List<LocalDate>): RecurringCadence =
      RecurringGroupSummarizer.inferCadence(sortedDistinctDates)

    internal fun inferTypicalDayOfMonth(
      sortedDistinctDates: List<LocalDate>,
      cadence: RecurringCadence
    ): Int? = RecurringGroupSummarizer.inferTypicalDayOfMonth(sortedDistinctDates, cadence)
  }
}
