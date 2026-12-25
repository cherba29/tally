package com.cherba29.tally.data.builder

import com.cherba29.tally.core.Month
import com.cherba29.tally.data.Profile
import com.cherba29.tally.statement.Statement
import com.cherba29.tally.statement.SummaryStatement
import com.cherba29.tally.utils.TreeNode
import kotlin.collections.component1
import kotlin.collections.component2
import kotlin.collections.iterator
import kotlin.collections.mutableMapOf

class SummaryMapBuilder {
  // Map of owner -> 'summary name' -> month -> 'summary statement'.
  private val summaryStatements = mutableMapOf<TreeNode<Profile>, MutableMap<Month, MonthSummaryStatementBuilder>>()

  fun addAll(nodeToStatement: Map<TreeNode<Profile>, Map<Month, Statement>>) {
    for ((treeNode, monthStatements) in nodeToStatement) {
      for ((month, statement) in monthStatements) {
        addStatement(treeNode, month, statement)
      }
    }
  }

  // Adds statement to its immediate parent summary statement.
  fun addStatement(
    treeNode: TreeNode<Profile>,
    month: Month,
    statement: Statement
  ) {
    val parent = requireNotNull(treeNode.parent) { "Cannot add summary statement for root node $treeNode" }
    summaryStatements
      .getOrPut(parent) {
        mutableMapOf()
      }.getOrPut(month) {
        MonthSummaryStatementBuilder()
      }.addStatement(treeNode, statement)
  }

  // Make sure totals are computed for parent summary accounts up the path to the root.
  fun build(tree: TreeNode<Profile>): Map<TreeNode<Profile>, Map<Month, SummaryStatement>> {
    val builtSummaries = LinkedHashMap<TreeNode<Profile>, Map<Month, SummaryStatement>>(summaryStatements.size)

    // For each owner bottom up, build up summaries once and propagate to parent.
    for (ownerRoot in tree.children) {
      for (node in ownerRoot.traverseBottomUp()) {
        if (node.children.isEmpty()) continue // These were already processed with addStatement.
        val fullPath = node.path
        // skip this is root node it does not need to be added to anything.
        if (fullPath.size < 2) continue

        val monthlyStatements = summaryStatements[node]
          ?: throw IllegalStateException(
            "$fullPath has no monthly statements. Available ${summaryStatements.keys}"
          ) // Should never happen.

        val nodeBuilt = LinkedHashMap<Month, SummaryStatement>(monthlyStatements.size)
        for ((month, monthlyStatement) in monthlyStatements) {
          val built = try {
            monthlyStatement.build()
          } catch (e: Exception) {
            throw IllegalStateException(
              "Failed to build summary for ${node.pathString} for month $month",
              e
            )
          }
          nodeBuilt[month] = built
          addStatement(node, month, built)
        }
        builtSummaries[node] = nodeBuilt
      }
    }

    // Build remaining top-level summaries (e.g. owner roots) that weren't built in the loop above.
    for ((node, monthToSummaryBuilder) in summaryStatements) {
      if (node !in builtSummaries) {
        builtSummaries[node] = monthToSummaryBuilder.mapValues { (_, builder) -> builder.build() }
      }
    }
    return builtSummaries
  }
}
