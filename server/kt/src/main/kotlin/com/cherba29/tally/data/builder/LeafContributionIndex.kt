package com.cherba29.tally.data.builder

import com.cherba29.tally.core.Month
import com.cherba29.tally.core.Transaction
import com.cherba29.tally.data.Profile
import com.cherba29.tally.utils.TreeNode
import io.github.oshai.kotlinlogging.KotlinLogging

internal typealias LeafMonthTransactions = Map<TreeNode.Leaf<Profile>, Map<Month, List<Transaction>>>

/**
 * Indexes per-file transaction contributions by `(leaf, month, fileKey)` so incremental rebuilds
 * can swap a single file's transactions in or out without re-scanning unaffected files.
 */
internal class LeafContributionIndex {
  private val index =
    mutableMapOf<TreeNode.Leaf<Profile>, MutableMap<Month, MutableMap<String, List<Transaction>>>>()

  fun addFileContributions(
    fileKey: String,
    contributions: LeafMonthTransactions
  ) {
    for ((leaf, byMonth) in contributions) {
      val leafMap = index.getOrPut(leaf) { mutableMapOf() }
      for ((month, txList) in byMonth) {
        leafMap.getOrPut(month) { mutableMapOf() }[fileKey] = txList
      }
    }
  }

  fun removeFileContributions(
    fileKey: String,
    contributions: LeafMonthTransactions
  ) {
    for ((leaf, byMonth) in contributions) {
      val leafMap = index[leaf] ?: continue
      for (month in byMonth.keys) {
        val monthMap = leafMap[month] ?: continue
        monthMap.remove(fileKey)
        if (monthMap.isEmpty()) {
          leafMap.remove(month)
        }
      }
      if (leafMap.isEmpty()) {
        index.remove(leaf)
      }
    }
  }

  fun transactionsByFile(
    leaf: TreeNode.Leaf<Profile>,
    month: Month
  ): Map<String, List<Transaction>>? = index[leaf]?.get(month)

  companion object {
    private val logger = KotlinLogging.logger {}

    fun buildLeafContributions(
      resolvedTransfers: List<ResolvedTransfer>,
      warnCrossOwner: Boolean
    ): LeafMonthTransactions {
      val result = mutableMapOf<TreeNode.Leaf<Profile>, MutableMap<Month, MutableList<Transaction>>>()
      for ((fromNode, toNode, month, balance, description) in resolvedTransfers) {
        if (warnCrossOwner) {
          val fromOwner = fromNode.top.name
          val toOwner = toNode.top.name
          if (fromOwner != toOwner) {
            logger.warn {
              "WARNING: Transaction in $month has " +
                "to account ${toNode.name} from ${fromNode.name} with different owners " +
                "$fromOwner vs $toOwner"
            }
          }
        }
        result
          .getOrPut(fromNode) { mutableMapOf() }
          .getOrPut(month) { mutableListOf() }
          .add(
            Transaction(
              targetTreeNode = toNode,
              balance = -balance,
              description = description,
              type = Transaction.typeOf(fromNode, toNode, -balance.amount)
            )
          )
        result
          .getOrPut(toNode) { mutableMapOf() }
          .getOrPut(month) { mutableListOf() }
          .add(
            Transaction(
              targetTreeNode = fromNode,
              balance = balance,
              description = description,
              type = Transaction.typeOf(toNode, fromNode, balance.amount)
            )
          )
      }
      return result
    }
  }
}
