package com.cherba29.tally.data.builder

import com.cherba29.tally.NotFoundException
import com.cherba29.tally.core.Account
import com.cherba29.tally.core.Month
import com.cherba29.tally.core.rangeTo
import com.cherba29.tally.core.reduceTo
import com.cherba29.tally.data.Budget
import com.cherba29.tally.data.Profile
import com.cherba29.tally.statement.TransactionStatement
import com.cherba29.tally.utils.TreeNode

enum class FlowStage {
  SOURCE,
  ACCOUNT,
  TARGET
}

data class FlowNode(
  val id: String,
  val label: String,
  val accountPath: String,
  val stage: FlowStage,
  val isExternal: Boolean,
  val isSynthetic: Boolean = false,
  val isGrouped: Boolean = false
)

data class FlowLink(
  val source: String,
  val target: String,
  val amount: Long,
  val transactionCount: Int
)

data class FlowGraph(
  val nodes: List<FlowNode>,
  val links: List<FlowLink>
)

/**
 * Builds a strict 3-column boundary [FlowGraph] (`SOURCE -> ACCOUNT -> TARGET`) for the accounts
 * under [summaryNode] over `[startMonth, endMonth]`:
 *
 * - Middle column (`ACCOUNT`): direct non-closed children of [summaryNode] (or [summaryNode] itself
 *   if it is a leaf), matching the rows of the summary statement table.
 * - Left column (`SOURCE`): counterparties from which funds flowed into each middle account, plus a
 *   synthetic `Drawdown` node whenever an account's outflows exceed its inflows.
 * - Right column (`TARGET`): counterparties into which funds flowed from each middle account, plus a
 *   synthetic `Retained` node whenever an account's inflows exceed its outflows.
 *
 * Counterparties use their individual account name when a side has at most [maxSideNodes] distinct
 * accounts; otherwise multi-account parent paths are progressively collapsed into their parent path
 * group representative (smallest total flow first), with a final `Other` tail bucket if needed.
 */
class AccountFlowBuilder(
  private val budget: Budget,
  private val summaryNode: TreeNode<Profile>,
  private val startMonth: Month? = null,
  private val endMonth: Month,
  private val maxSideNodes: Int = DEFAULT_MAX_SIDE_NODES
) {
  init {
    require(maxSideNodes >= 2) { "maxSideNodes must be at least 2, got $maxSideNodes" }
  }

  private data class LinkAccumulator(
    var amount: Long = 0L,
    var count: Int = 0
  )

  private data class SideEntry(
    val id: String,
    val label: String,
    val pathSegments: List<String>,
    val isExternal: Boolean,
    val isGrouped: Boolean,
    val linksByAccount: MutableMap<String, LinkAccumulator>
  ) {
    val totalAmount: Long get() = linksByAccount.values.sumOf { it.amount }
    val accountPath: String get() = pathSegments.joinToString("/")
  }

  fun build(): FlowGraph {
    val effectiveMonths = budget.months.reduceTo(startMonth..endMonth) ?: return EMPTY_GRAPH
    val middleNodes: List<TreeNode<Profile>> = when (summaryNode) {
      is TreeNode.Leaf -> listOf(summaryNode)
      is TreeNode.Root,
      is TreeNode.Branch -> summaryNode.children
    }
    if (middleNodes.isEmpty()) return EMPTY_GRAPH

    val activeMiddleNodes = LinkedHashMap<String, TreeNode<Profile>>()
    val sourceEntries = LinkedHashMap<String, SideEntry>()
    val targetEntries = LinkedHashMap<String, SideEntry>()
    val accountInTotals = LinkedHashMap<String, Long>()
    val accountOutTotals = LinkedHashMap<String, Long>()

    for (midNode in middleNodes) {
      val midLeaves = midNode.traverseLeaves()
      val midLeafSet = midLeaves.toSet()
      val midId = accountNodeId(midNode.pathString)
      var midInTotal = 0L
      var midOutTotal = 0L

      for (month in effectiveMonths) {
        if (budget.isClosed(midNode, month)) continue
        for (leaf in midLeaves) {
          if (budget.isClosed(leaf, month)) continue
          val stmt = budget.nodeToStatement[leaf]?.get(month) as? TransactionStatement ?: continue
          for (tx in stmt.transactions) {
            val amount = tx.balance.amount
            if (amount == 0L) continue
            val counterparty = tx.targetTreeNode
            // Skip self-transfers staying within the same middle node.
            if (counterparty in midLeafSet) continue

            if (amount > 0L) {
              midInTotal += amount
              recordSideFlow(sourceEntries, SOURCE_PREFIX, counterparty, midId, amount)
            } else {
              val magnitude = -amount
              midOutTotal += magnitude
              recordSideFlow(targetEntries, TARGET_PREFIX, counterparty, midId, magnitude)
            }
          }
        }
      }

      if (midInTotal > 0L || midOutTotal > 0L) {
        activeMiddleNodes[midId] = midNode
        accountInTotals[midId] = midInTotal
        accountOutTotals[midId] = midOutTotal
      }
    }

    if (activeMiddleNodes.isEmpty()) return EMPTY_GRAPH

    val compactedSources = compactSideEntries(sourceEntries.values.toList(), SOURCE_PREFIX)
    val compactedTargets = compactSideEntries(targetEntries.values.toList(), TARGET_PREFIX)

    val links = mutableListOf<FlowLink>()
    val nodes = mutableListOf<FlowNode>()

    val sortedSources = compactedSources.sortedWith(
      compareByDescending<SideEntry> { it.totalAmount }.thenBy { it.accountPath }
    )
    for (src in sortedSources) {
      nodes.add(
        FlowNode(
          id = src.id,
          label = src.label,
          accountPath = src.accountPath,
          stage = FlowStage.SOURCE,
          isExternal = src.isExternal,
          isSynthetic = false,
          isGrouped = src.isGrouped
        )
      )
      for ((midId, acc) in src.linksByAccount) {
        links.add(FlowLink(source = src.id, target = midId, amount = acc.amount, transactionCount = acc.count))
      }
    }

    // Synthetic Drawdown (left) when an account's outflows exceed its inflows.
    var hasDrawdown = false
    for (midId in activeMiddleNodes.keys) {
      val net = (accountInTotals[midId] ?: 0L) - (accountOutTotals[midId] ?: 0L)
      if (net < 0L) {
        hasDrawdown = true
        links.add(
          FlowLink(
            source = DRAWDOWN_NODE_ID,
            target = midId,
            amount = -net,
            transactionCount = 0
          )
        )
      }
    }
    if (hasDrawdown) {
      nodes.add(
        FlowNode(
          id = DRAWDOWN_NODE_ID,
          label = DRAWDOWN_LABEL,
          accountPath = "",
          stage = FlowStage.SOURCE,
          isExternal = false,
          isSynthetic = true,
          isGrouped = false
        )
      )
    }

    // Middle column accounts sorted by flow volume descending.
    val sortedMiddleIds = activeMiddleNodes.keys.sortedWith(
      compareByDescending<String> { id ->
        maxOf(accountInTotals[id] ?: 0L, accountOutTotals[id] ?: 0L)
      }.thenBy { activeMiddleNodes.getValue(it).pathString }
    )
    for (midId in sortedMiddleIds) {
      val midNode = activeMiddleNodes.getValue(midId)
      nodes.add(
        FlowNode(
          id = midId,
          label = midNode.name,
          accountPath = midNode.pathString,
          stage = FlowStage.ACCOUNT,
          isExternal = midNode.data.isExternal,
          isSynthetic = false,
          isGrouped = false
        )
      )
    }

    val sortedTargets = compactedTargets.sortedWith(
      compareByDescending<SideEntry> { it.totalAmount }.thenBy { it.accountPath }
    )
    for (dst in sortedTargets) {
      nodes.add(
        FlowNode(
          id = dst.id,
          label = dst.label,
          accountPath = dst.accountPath,
          stage = FlowStage.TARGET,
          isExternal = dst.isExternal,
          isSynthetic = false,
          isGrouped = dst.isGrouped
        )
      )
      for ((midId, acc) in dst.linksByAccount) {
        links.add(FlowLink(source = midId, target = dst.id, amount = acc.amount, transactionCount = acc.count))
      }
    }

    // Synthetic Retained (right) when an account's inflows exceed its outflows.
    var hasRetained = false
    for (midId in activeMiddleNodes.keys) {
      val net = (accountInTotals[midId] ?: 0L) - (accountOutTotals[midId] ?: 0L)
      if (net > 0L) {
        hasRetained = true
        links.add(
          FlowLink(
            source = midId,
            target = RETAINED_NODE_ID,
            amount = net,
            transactionCount = 0
          )
        )
      }
    }
    if (hasRetained) {
      nodes.add(
        FlowNode(
          id = RETAINED_NODE_ID,
          label = RETAINED_LABEL,
          accountPath = "",
          stage = FlowStage.TARGET,
          isExternal = false,
          isSynthetic = true,
          isGrouped = false
        )
      )
    }

    val stageOrder = nodes.associate { it.id to it.stage.ordinal }
    val sortedLinks = links.sortedWith(
      compareBy<FlowLink> { stageOrder[it.source] ?: 0 }
        .thenByDescending { it.amount }
        .thenBy { it.source }
        .thenBy { it.target }
    )

    return FlowGraph(nodes = nodes, links = sortedLinks)
  }

  private fun recordSideFlow(
    entries: MutableMap<String, SideEntry>,
    prefix: String,
    counterparty: TreeNode<Profile>,
    midId: String,
    amount: Long
  ) {
    val path = counterparty.path
    val id = "$prefix:${counterparty.pathString}"
    val entry = entries.getOrPut(id) {
      SideEntry(
        id = id,
        label = counterparty.name,
        pathSegments = path,
        isExternal = counterparty.data.isExternal,
        isGrouped = false,
        linksByAccount = LinkedHashMap()
      )
    }
    val acc = entry.linksByAccount.getOrPut(midId) { LinkAccumulator() }
    acc.amount += amount
    acc.count += 1
  }

  /**
   * Keeps individual account names when `entries.size <= maxSideNodes`. Otherwise progressively
   * collapses multi-account parent paths (deepest level first, smallest total volume first) into
   * their parent path group representative, falling back to an `Other` tail bucket if still over
   * [maxSideNodes].
   */
  private fun compactSideEntries(
    entries: List<SideEntry>,
    prefix: String
  ): List<SideEntry> {
    if (entries.size <= maxSideNodes) return entries

    val current = entries.toMutableList()

    // Progressively collapse multi-member parent groups from deepest path upward (keeping at least
    // depth 2: [owner, category] so we never collapse unrelated accounts into the owner root).
    while (current.size > maxSideNodes) {
      val maxDepth = current.maxOfOrNull { it.pathSegments.size } ?: 0
      if (maxDepth <= 2) break

      // Find candidate parent groups (size >= 2) at the deepest collapsible level.
      var collapsedAny = false
      for (depth in maxDepth downTo 3) {
        val byParent = LinkedHashMap<List<String>, MutableList<SideEntry>>()
        for (entry in current) {
          if (entry.pathSegments.size == depth) {
            val parent = entry.pathSegments.dropLast(1)
            byParent.getOrPut(parent) { mutableListOf() }.add(entry)
          }
        }
        val multiGroups = byParent.entries
          .filter { it.value.size >= 2 }
          .sortedWith(
            compareBy<Map.Entry<List<String>, MutableList<SideEntry>>> { group ->
              group.value.sumOf { it.totalAmount }
            }.thenBy { it.key.joinToString("/") }
          )

        if (multiGroups.isEmpty()) continue

        for ((parentPath, members) in multiGroups) {
          if (current.size <= maxSideNodes) break
          current.removeAll(members.toSet())
          current.add(mergeIntoGroup(parentPath, members, prefix))
          collapsedAny = true
        }
        if (collapsedAny) break
      }

      if (!collapsedAny) break
    }

    if (current.size <= maxSideNodes) return current

    // Final fallback when distinct top-level/flat accounts still exceed maxSideNodes:
    // keep the largest (maxSideNodes - 1) entries and merge the remaining tail into "Other (N)".
    val sorted = current.sortedWith(
      compareByDescending<SideEntry> { it.totalAmount }.thenBy { it.accountPath }
    )
    val kept = sorted.take(maxSideNodes - 1).toMutableList()
    val tail = sorted.drop(maxSideNodes - 1)
    val mergedLinks = LinkedHashMap<String, LinkAccumulator>()
    for (entry in tail) {
      for ((midId, acc) in entry.linksByAccount) {
        val targetAcc = mergedLinks.getOrPut(midId) { LinkAccumulator() }
        targetAcc.amount += acc.amount
        targetAcc.count += acc.count
      }
    }
    kept.add(
      SideEntry(
        id = "$prefix:$OTHER_ID_SUFFIX",
        label = "Other (${tail.size})",
        pathSegments = emptyList(),
        isExternal = tail.all { it.isExternal },
        isGrouped = true,
        linksByAccount = mergedLinks
      )
    )
    return kept
  }

  private fun mergeIntoGroup(
    parentPath: List<String>,
    members: List<SideEntry>,
    prefix: String
  ): SideEntry {
    val mergedLinks = LinkedHashMap<String, LinkAccumulator>()
    for (member in members) {
      for ((midId, acc) in member.linksByAccount) {
        val targetAcc = mergedLinks.getOrPut(midId) { LinkAccumulator() }
        targetAcc.amount += acc.amount
        targetAcc.count += acc.count
      }
    }
    return SideEntry(
      id = "$prefix:${parentPath.joinToString("/")}",
      label = formatGroupLabel(parentPath),
      pathSegments = parentPath,
      isExternal = members.all { it.isExternal },
      isGrouped = true,
      linksByAccount = mergedLinks
    )
  }

  companion object {
    const val DEFAULT_MAX_SIDE_NODES = 16
    const val SOURCE_PREFIX = "src"
    const val ACCOUNT_PREFIX = "mid"
    const val TARGET_PREFIX = "dst"
    const val DRAWDOWN_NODE_ID = "$SOURCE_PREFIX:__drawdown__"
    const val RETAINED_NODE_ID = "$TARGET_PREFIX:__retained__"
    const val DRAWDOWN_LABEL = "Drawdown"
    const val RETAINED_LABEL = "Retained"
    private const val OTHER_ID_SUFFIX = "__other__"
    private val EMPTY_GRAPH = FlowGraph(emptyList(), emptyList())

    internal fun accountNodeId(pathString: String): String = "$ACCOUNT_PREFIX:$pathString"

    internal fun formatGroupLabel(groupPath: List<String>): String {
      if (groupPath.size <= 1) return groupPath.firstOrNull().orEmpty()
      val withoutOwner = groupPath.drop(1)
      return if (withoutOwner.size >= 2 && withoutOwner.first() == Account.EXTERNAL_NAME) {
        withoutOwner.drop(1).joinToString("/")
      } else {
        withoutOwner.joinToString("/")
      }
    }
  }
}

fun Budget.accountFlows(
  summaryNode: TreeNode<Profile>,
  startMonth: Month? = null,
  endMonth: Month,
  maxSideNodes: Int = AccountFlowBuilder.DEFAULT_MAX_SIDE_NODES
): FlowGraph = AccountFlowBuilder(this, summaryNode, startMonth, endMonth, maxSideNodes).build()

fun Budget.accountFlows(
  accountPath: String,
  startMonth: Month? = null,
  endMonth: Month,
  maxSideNodes: Int = AccountFlowBuilder.DEFAULT_MAX_SIDE_NODES
): FlowGraph {
  val treePath = accountPath.split("/").filter { it.isNotEmpty() }
  val summaryNode = tree[treePath]
    ?: throw NotFoundException("Summary '$accountPath' not found.")
  return accountFlows(summaryNode, startMonth, endMonth, maxSideNodes)
}
