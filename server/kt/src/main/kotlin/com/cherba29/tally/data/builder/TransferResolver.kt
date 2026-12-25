package com.cherba29.tally.data.builder

import com.cherba29.tally.core.Balance
import com.cherba29.tally.core.Month
import com.cherba29.tally.core.Transaction
import com.cherba29.tally.data.BudgetLoadingException
import com.cherba29.tally.data.Profile
import com.cherba29.tally.data.TransfersFingerprint
import com.cherba29.tally.recurring.TransferCandidate
import com.cherba29.tally.utils.TreeNode
import java.nio.file.Path
import kotlin.math.abs

internal data class ResolvedTransfer(
  val fromAccountNode: TreeNode.Leaf<Profile>,
  val toAccountNode: TreeNode.Leaf<Profile>,
  val month: Month,
  val balance: Balance,
  val description: String?,
  val sourceFileKey: String? = null
)

internal fun validateAccountBalances(
  accountPath: List<String>,
  accountBalances: Map<Month, Balance>,
  sourceFile: Path
) {
  for ((month, balance) in accountBalances) {
    val balanceMonth = Month.fromDate(balance.date)
    val balanceMonthDiff = abs(balanceMonth - month)
    if (balanceMonthDiff > 2) {
      val accountName = accountPath.last()
      val fileContext = ", while processing $sourceFile"
      throw BudgetLoadingException(
        "For $accountName account $balance and month $month are $balanceMonthDiff months apart (2 max)$fileContext",
        fileName = sourceFile.toString()
      )
    }
  }
}

internal fun resolveTransferRecord(
  record: BudgetBuilder.TransferRecord,
  treeRoot: TreeNode<Profile>,
  accountNameToPaths: Map<String, List<List<String>>>,
  cachedNameToTreenodeMap: MutableMap<String, TreeNode.Leaf<Profile>>,
  fallbackSourceFile: Path?,
  pathToLeaf: Map<List<String>, TreeNode.Leaf<Profile>>? = null
): ResolvedTransfer {
  val (toAccountName, fromAccountPath, month, balance, description, _, sourceFile1, lineNumber) = record
  val balanceMonth = Month.fromDate(balance.date)
  val balanceMonthDiff = abs(balanceMonth - month)
  val sourceFile = sourceFile1 ?: fallbackSourceFile
  val fileContext = sourceFile?.let {
    val lineInfo = lineNumber?.let { line -> ":$line" } ?: ""
    ", while processing $it$lineInfo"
  } ?: ""

  if (balanceMonthDiff > 2 && sourceFile != null) {
    val fromAccountName = fromAccountPath.last()
    throw BudgetLoadingException(
      "For account '$fromAccountName' transfer to '$toAccountName' " +
        "for $month date ${balance.date} ($balanceMonth) are too far apart$fileContext",
      fileName = sourceFile.toString(),
      lineNumber = lineNumber
    )
  }

  val toAccountNode = cachedNameToTreenodeMap.getOrPut(toAccountName) {
    val toAccounts = accountNameToPaths[toAccountName].orEmpty()
    if (toAccounts.isEmpty()) {
      throw BudgetLoadingException(
        "Unknown to account $toAccountName in " +
          "${fromAccountPath.joinToString("/")}, " +
          "known accounts\n${treeRoot.toPrettyString()}$fileContext",
        fileName = sourceFile?.toString(),
        lineNumber = lineNumber
      )
    } else if (toAccounts.size > 1) {
      throw BudgetLoadingException(
        "Ambiguous transfer from ${fromAccountPath.joinToString("/")} to " +
          "$toAccountName, found multiple candidate accounts " +
          toAccounts.joinToString { it.joinToString("/") } + fileContext,
        fileName = sourceFile?.toString(),
        lineNumber = lineNumber
      )
    }

    val toPath = toAccounts.first()
    pathToLeaf?.get(toPath)
      ?: treeRoot[toPath] as? TreeNode.Leaf
      ?: throw IllegalStateException("Unknown account path ${toPath.joinToString("/")}")
  }

  val fromAccountNode = pathToLeaf?.get(fromAccountPath)
    ?: treeRoot[fromAccountPath] as? TreeNode.Leaf
    ?: throw BudgetLoadingException(
      "Unknown account ${fromAccountPath.joinToString("/")}$fileContext",
      fileName = sourceFile?.toString(),
      lineNumber = lineNumber
    )

  val fromAccount = fromAccountNode.data.account
    ?: throw IllegalStateException("Node ${fromAccountNode.pathString} has no matching account entry")
  if (fromAccount.isClosed(month)) {
    throw BudgetLoadingException(
      "Account ${fromAccountNode.pathString} " +
        "has transfer during closed month $month to ${toAccountNode.pathString}$fileContext",
      fileName = sourceFile?.toString(),
      lineNumber = lineNumber
    )
  }

  val toAccount = toAccountNode.data.account
    ?: throw IllegalStateException("Node ${toAccountNode.pathString} has no matching account entry")
  if (toAccount.isClosed(month)) {
    throw BudgetLoadingException(
      "Account ${toAccountNode.pathString} " +
        "has transfer during closed month $month from ${fromAccountNode.pathString}$fileContext",
      fileName = sourceFile?.toString(),
      lineNumber = lineNumber
    )
  }

  return ResolvedTransfer(
    fromAccountNode = fromAccountNode,
    toAccountNode = toAccountNode,
    month = month,
    balance = balance,
    description = description,
    sourceFileKey = sourceFile1?.toString()
  )
}

internal fun canonicalTransferType(
  fromNode: TreeNode.Leaf<Profile>,
  toNode: TreeNode.Leaf<Profile>,
  amount: Long
): Transaction.Type {
  val fromIsExternal = fromNode.data.isExternal
  val toIsExternal = toNode.data.isExternal
  return when {
    !fromIsExternal && !toIsExternal && fromNode.top.name == toNode.top.name ->
      Transaction.Type.TRANSFER
    fromIsExternal && !toIsExternal ->
      if (amount >= 0) Transaction.Type.INCOME else Transaction.Type.EXPENSE
    else ->
      if (amount >= 0) Transaction.Type.EXPENSE else Transaction.Type.INCOME
  }
}

internal fun buildTransferCandidates(resolvedTransfers: List<ResolvedTransfer>): List<TransferCandidate> =
  buildTransferCandidatesFromLists(listOf(resolvedTransfers))

internal fun buildTransferCandidatesFromLists(transferLists: List<List<ResolvedTransfer>>): List<TransferCandidate> {
  val totalSize = transferLists.sumOf { it.size }
  val result = ArrayList<TransferCandidate>(totalSize)
  var idx = 0
  for (transfers in transferLists) {
    for (transfer in transfers) {
      val fromNode = transfer.fromAccountNode
      val toNode = transfer.toAccountNode
      result.add(
        TransferCandidate(
          transferIndex = idx++,
          owner = fromNode.top.name,
          fromAccountPath = fromNode.pathString,
          fromAccountName = fromNode.name,
          toAccountPath = toNode.pathString,
          toAccountName = toNode.name,
          month = transfer.month,
          balance = transfer.balance,
          description = transfer.description,
          type = canonicalTransferType(fromNode, toNode, transfer.balance.amount)
        )
      )
    }
  }
  return result
}

internal fun computeResolvedTransfersFingerprint(transfers: List<ResolvedTransfer>): TransfersFingerprint {
  var sumHash = 0L
  var xorHash = 0L
  for (transfer in transfers) {
    val fromNode = transfer.fromAccountNode
    val toNode = transfer.toAccountNode
    val canonicalType = canonicalTransferType(fromNode, toNode, transfer.balance.amount)
    var h = 1125899906842597L
    h = h * 31L + fromNode.top.name.hashCode()
    h = h * 31L + fromNode.pathString.hashCode()
    h = h * 31L + toNode.pathString.hashCode()
    h = h * 31L + transfer.month.hashCode()
    h = h * 31L + transfer.balance.amount
    h = h * 31L + transfer.balance.date.toEpochDays()
    h = h * 31L + transfer.balance.type.ordinal
    h = h * 31L + (transfer.description?.hashCode() ?: 0)
    h = h * 31L + canonicalType.ordinal
    val mixed = splitMix64(h)
    sumHash += mixed
    xorHash = xorHash xor mixed
  }
  return TransfersFingerprint(transfers.size, sumHash, xorHash)
}

private fun splitMix64(seed: Long): Long {
  var z = seed + -7046029254386353131L
  z = (z xor (z ushr 30)) * -4658895280553007687L
  z = (z xor (z ushr 27)) * -7723592293110705685L
  return z xor (z ushr 31)
}
