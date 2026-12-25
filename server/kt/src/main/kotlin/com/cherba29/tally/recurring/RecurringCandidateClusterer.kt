package com.cherba29.tally.recurring

internal data class NormalizedCandidate(
  val candidate: TransferCandidate,
  val normalized: NormalizedDescription
)

/**
 * Clusters normalized transfer candidates using exact-template pre-grouping,
 * rare-token (IDF) blocking, and anti-chaining average-linkage similarity.
 */
internal class RecurringCandidateClusterer(
  private val config: RecurringDetectionConfig
) {
  private data class ExactTemplateKey(
    val fromAccountPath: String,
    val toAccountPath: String,
    val normalizedText: String
  )

  private class TemplateBucket(
    val normalized: NormalizedDescription,
    val members: MutableList<NormalizedCandidate>,
    val representative: NormalizedCandidate
  )

  private class TemplateCluster(first: TemplateBucket) {
    val anchor: TemplateBucket = first
    val buckets: MutableList<TemplateBucket> = mutableListOf(first)
  }

  private class MutableCluster(first: NormalizedCandidate) {
    val anchor: NormalizedCandidate = first
    val members: MutableList<NormalizedCandidate> = mutableListOf(first)
  }

  /**
   * Fast two-stage clustering for non-blank descriptions:
   * 1. Pre-groups identical `(fromAccountPath, toAccountPath, normalizedText)` into compact [TemplateBucket]s
   *    in O(N) time (guaranteed to belong to the same cluster when `descWeight + accountWeight >= threshold`).
   * 2. Runs fuzzy anti-chaining clustering across the much smaller set of unique templates using
   *    exact-text indexing + rare-token (IDF) blocking so common bank words (`com`, `us`, `payment`, etc.)
   *    never cause quadratic blowup.
   */
  fun clusterNonBlankByTemplate(items: List<NormalizedCandidate>): List<List<NormalizedCandidate>> {
    val grouped = LinkedHashMap<ExactTemplateKey, MutableList<NormalizedCandidate>>()
    for (item in items) {
      val key = ExactTemplateKey(
        fromAccountPath = item.candidate.fromAccountPath,
        toAccountPath = item.candidate.toAccountPath,
        normalizedText = item.normalized.normalizedText
      )
      grouped.getOrPut(key) { mutableListOf() }.add(item)
    }

    val buckets = grouped.values
      .map { members -> buildTemplateBucket(members) }
      .sortedWith(
        compareBy<TemplateBucket>(
          { it.normalized.normalizedText },
          { it.representative.candidate.fromAccountPath },
          { it.representative.candidate.toAccountPath },
          { it.representative.candidate.balance.date },
          { it.representative.candidate.balance.amount },
          { it.representative.candidate.transferIndex }
        )
      )

    // Compute document frequency of each token across unique templates to prune noisy high-frequency tokens.
    val tokenDocFreq = HashMap<String, Int>()
    for (bucket in buckets) {
      for (token in bucket.normalized.tokenSet) {
        tokenDocFreq[token] = (tokenDocFreq[token] ?: 0) + 1
      }
    }

    val clusters = mutableListOf<TemplateCluster>()
    val exactTextToClusterIndices = HashMap<String, MutableList<Int>>()
    val tokenToClusterIndices = HashMap<String, MutableList<Int>>()
    val anchorMinThreshold = config.similarityThreshold * ANCHOR_SIMILARITY_FACTOR

    for (bucket in buckets) {
      val candidateClusterIndices = LinkedHashSet<Int>()

      // 1. Always consider exact normalized text matches across different accounts (O(1) lookup).
      exactTextToClusterIndices[bucket.normalized.normalizedText]?.let { candidateClusterIndices.addAll(it) }

      // 2. Collect candidate clusters sharing rare/informative tokens.
      val blockingTokens = selectBlockingTokens(bucket.normalized.tokenSet, tokenDocFreq)
      for (token in blockingTokens) {
        tokenToClusterIndices[token]?.let { addCappedPostings(candidateClusterIndices, it) }
      }

      var bestClusterIdx = -1
      var bestScore = 0.0

      for (clusterIdx in candidateClusterIndices) {
        val cluster = clusters[clusterIdx]
        // Fast O(1) account overlap pre-check before touching string similarity.
        if (TransactionSimilarity.accountSimilarity(
            bucket.representative.candidate,
            cluster.anchor.representative.candidate
          ) == 0.0
        ) {
          continue
        }

        val anchorScore = TransactionSimilarity.score(
          bucket.representative.candidate,
          bucket.normalized,
          cluster.anchor.representative.candidate,
          cluster.anchor.normalized,
          config
        )
        if (anchorScore < anchorMinThreshold) continue

        val avgScore = averageTemplateClusterSimilarity(bucket, cluster)
        if (avgScore >= config.similarityThreshold && avgScore > bestScore) {
          bestScore = avgScore
          bestClusterIdx = clusterIdx
        }
      }

      if (bestClusterIdx >= 0) {
        clusters[bestClusterIdx].buckets.add(bucket)
        indexTemplateBucket(bestClusterIdx, bucket, blockingTokens, exactTextToClusterIndices, tokenToClusterIndices)
      } else {
        val newIdx = clusters.size
        clusters.add(TemplateCluster(bucket))
        indexTemplateBucket(newIdx, bucket, blockingTokens, exactTextToClusterIndices, tokenToClusterIndices)
      }
    }

    return clusters.map { cluster ->
      if (cluster.buckets.size == 1) {
        cluster.buckets[0].members
      } else {
        val combined = ArrayList<NormalizedCandidate>(cluster.buckets.sumOf { it.members.size })
        for (b in cluster.buckets) {
          combined.addAll(b.members)
        }
        combined
      }
    }
  }

  fun clusterItemsDirectly(items: List<NormalizedCandidate>): List<List<NormalizedCandidate>> {
    val sorted = items.sortedWith(
      compareBy<NormalizedCandidate>(
        { it.normalized.normalizedText },
        { it.candidate.fromAccountPath },
        { it.candidate.toAccountPath },
        { it.candidate.balance.date },
        { it.candidate.balance.amount },
        { it.candidate.transferIndex }
      )
    )

    val clusters = mutableListOf<MutableCluster>()
    val tokenToClusterIndices = HashMap<String, MutableList<Int>>()
    val blankPairToClusterIndices = HashMap<Pair<String, String>, MutableList<Int>>()
    val anchorMinThreshold = config.similarityThreshold * ANCHOR_SIMILARITY_FACTOR

    for (item in sorted) {
      val candidateClusterIndices = LinkedHashSet<Int>()
      if (item.normalized.isEmpty) {
        val pair = item.candidate.fromAccountPath to item.candidate.toAccountPath
        blankPairToClusterIndices[pair]?.let { addCappedPostings(candidateClusterIndices, it) }
      } else {
        for (token in item.normalized.tokenSet) {
          if (token.length >= MIN_INDEX_TOKEN_LENGTH) {
            tokenToClusterIndices[token]?.let { addCappedPostings(candidateClusterIndices, it) }
          }
        }
        if (candidateClusterIndices.isEmpty()) {
          for (token in item.normalized.tokenSet) {
            tokenToClusterIndices[token]?.let { addCappedPostings(candidateClusterIndices, it) }
          }
        }
      }

      var bestClusterIdx = -1
      var bestScore = 0.0

      for (clusterIdx in candidateClusterIndices) {
        val cluster = clusters[clusterIdx]
        val anchorScore = TransactionSimilarity.score(
          item.candidate,
          item.normalized,
          cluster.anchor.candidate,
          cluster.anchor.normalized,
          config
        )
        if (anchorScore < anchorMinThreshold) continue

        val avgScore = averageClusterSimilarity(item, cluster)
        if (avgScore >= config.similarityThreshold && avgScore > bestScore) {
          bestScore = avgScore
          bestClusterIdx = clusterIdx
        }
      }

      if (bestClusterIdx >= 0) {
        clusters[bestClusterIdx].members.add(item)
        indexClusterItem(bestClusterIdx, item, tokenToClusterIndices, blankPairToClusterIndices)
      } else {
        val newIdx = clusters.size
        clusters.add(MutableCluster(item))
        indexClusterItem(newIdx, item, tokenToClusterIndices, blankPairToClusterIndices)
      }
    }

    return clusters.map { it.members }
  }

  private fun buildTemplateBucket(members: MutableList<NormalizedCandidate>): TemplateBucket {
    if (members.size == 1) {
      return TemplateBucket(members[0].normalized, members, members[0])
    }
    members.sortWith(
      compareBy<NormalizedCandidate>(
        { it.candidate.balance.date },
        { it.candidate.balance.amount },
        { it.candidate.transferIndex }
      )
    )
    // Pick median-amount and median day-of-month member as representative for fuzzy template comparison.
    val n = members.size
    val targetIdx = n / 2
    val amounts = LongArray(n) { members[it].candidate.balance.amount }
    amounts.sort()
    val medianAmount = amounts[targetIdx]

    // Counting sort over day-of-month (1..31) preserves exact stable order in O(n).
    val dayCounts = IntArray(32)
    for (member in members) {
      dayCounts[member.candidate.balance.date.day]++
    }
    var seen = 0
    var medianDay = 1
    for (d in 1..31) {
      seen += dayCounts[d]
      if (seen > targetIdx) {
        medianDay = d
        break
      }
    }
    var remainingInDay = targetIdx - (seen - dayCounts[medianDay])
    var medianDateMember = members[0]
    for (member in members) {
      if (member.candidate.balance.date.day == medianDay) {
        if (remainingInDay == 0) {
          medianDateMember = member
          break
        }
        remainingInDay--
      }
    }
    val repCandidate = medianDateMember.candidate.copy(
      balance = medianDateMember.candidate.balance.copy(amount = medianAmount)
    )
    val representative = NormalizedCandidate(repCandidate, medianDateMember.normalized)
    return TemplateBucket(medianDateMember.normalized, members, representative)
  }

  private fun selectBlockingTokens(
    tokens: Set<String>,
    tokenDocFreq: Map<String, Int>
  ): List<String> {
    if (tokens.isEmpty()) return emptyList()
    val rare = mutableListOf<String>()
    var rarestToken: String? = null
    var rarestFreq = Int.MAX_VALUE

    for (token in tokens) {
      val freq = tokenDocFreq[token] ?: 1
      if (token.length >= MIN_INDEX_TOKEN_LENGTH && freq < rarestFreq) {
        rarestFreq = freq
        rarestToken = token
      }
      if (token.length >= MIN_BLOCKING_TOKEN_LENGTH && freq <= MAX_POSTING_LIST_SIZE) {
        rare.add(token)
      }
    }

    if (rare.isNotEmpty()) return rare
    if (rarestToken != null) return listOf(rarestToken)
    return tokens.toList()
  }

  private fun indexTemplateBucket(
    clusterIdx: Int,
    bucket: TemplateBucket,
    blockingTokens: List<String>,
    exactTextToClusterIndices: MutableMap<String, MutableList<Int>>,
    tokenToClusterIndices: MutableMap<String, MutableList<Int>>
  ) {
    val exactList = exactTextToClusterIndices.getOrPut(bucket.normalized.normalizedText) { mutableListOf() }
    if (exactList.lastOrNull() != clusterIdx) exactList.add(clusterIdx)

    for (token in blockingTokens) {
      val list = tokenToClusterIndices.getOrPut(token) { mutableListOf() }
      if (list.lastOrNull() != clusterIdx) list.add(clusterIdx)
    }
  }

  private fun averageTemplateClusterSimilarity(
    bucket: TemplateBucket,
    cluster: TemplateCluster
  ): Double {
    val buckets = cluster.buckets
    val sample = if (buckets.size <= MAX_TEMPLATE_SAMPLE_SIZE) {
      buckets
    } else {
      val step = buckets.size.toDouble() / MAX_TEMPLATE_SAMPLE_SIZE.toDouble()
      List(MAX_TEMPLATE_SAMPLE_SIZE) { i -> buckets[(i * step).toInt()] }
    }
    var sum = 0.0
    for (member in sample) {
      sum += TransactionSimilarity.score(
        bucket.representative.candidate,
        bucket.normalized,
        member.representative.candidate,
        member.normalized,
        config
      )
    }
    return sum / sample.size.toDouble()
  }

  private fun addCappedPostings(
    target: MutableSet<Int>,
    posting: List<Int>
  ) {
    if (posting.size <= MAX_POSTING_LIST_SIZE) {
      target.addAll(posting)
    } else {
      val start = posting.size - MAX_POSTING_LIST_SIZE
      for (i in start until posting.size) {
        target.add(posting[i])
      }
    }
  }

  private fun indexClusterItem(
    clusterIdx: Int,
    item: NormalizedCandidate,
    tokenToClusterIndices: MutableMap<String, MutableList<Int>>,
    blankPairToClusterIndices: MutableMap<Pair<String, String>, MutableList<Int>>
  ) {
    if (item.normalized.isEmpty) {
      val pair = item.candidate.fromAccountPath to item.candidate.toAccountPath
      val list = blankPairToClusterIndices.getOrPut(pair) { mutableListOf() }
      if (list.lastOrNull() != clusterIdx) list.add(clusterIdx)
    } else {
      for (token in item.normalized.tokenSet) {
        val list = tokenToClusterIndices.getOrPut(token) { mutableListOf() }
        if (list.lastOrNull() != clusterIdx) list.add(clusterIdx)
      }
    }
  }

  private fun averageClusterSimilarity(
    item: NormalizedCandidate,
    cluster: MutableCluster
  ): Double {
    val members = cluster.members
    val sample = if (members.size <= MAX_CLUSTER_SAMPLE_SIZE) {
      members
    } else {
      val step = members.size.toDouble() / MAX_CLUSTER_SAMPLE_SIZE.toDouble()
      List(MAX_CLUSTER_SAMPLE_SIZE) { i -> members[(i * step).toInt()] }
    }
    var sum = 0.0
    for (member in sample) {
      sum += TransactionSimilarity.score(
        item.candidate,
        item.normalized,
        member.candidate,
        member.normalized,
        config
      )
    }
    return sum / sample.size.toDouble()
  }

  companion object {
    private const val MIN_INDEX_TOKEN_LENGTH = 2
    private const val MIN_BLOCKING_TOKEN_LENGTH = 3
    private const val MAX_POSTING_LIST_SIZE = 60
    private const val MAX_TEMPLATE_SAMPLE_SIZE = 6
    private const val MAX_CLUSTER_SAMPLE_SIZE = 12
    private const val ANCHOR_SIMILARITY_FACTOR = 0.85
  }
}
