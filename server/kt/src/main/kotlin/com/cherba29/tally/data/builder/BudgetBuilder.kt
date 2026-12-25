package com.cherba29.tally.data.builder

import com.cherba29.tally.core.Account
import com.cherba29.tally.core.Account.Companion.EXTERNAL_NAME
import com.cherba29.tally.core.Account.Companion.INACTIVE_NAME
import com.cherba29.tally.core.Balance
import com.cherba29.tally.core.Month
import com.cherba29.tally.core.MonthRange
import com.cherba29.tally.core.plus
import com.cherba29.tally.data.Budget
import com.cherba29.tally.data.Profile
import com.cherba29.tally.data.TransfersFingerprint
import com.cherba29.tally.recurring.RecurringTransactionIndex
import com.cherba29.tally.statement.Statement
import com.cherba29.tally.statement.TransactionStatement
import com.cherba29.tally.utils.TreeNode
import io.github.oshai.kotlinlogging.KotlinLogging
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import java.nio.file.Path
import kotlin.time.TimeSource
import kotlin.time.measureTimedValue

class BudgetBuilder {
  // Account path -> month -> balance map.
  private val balances: MutableMap<List<String>, MutableMap<Month, Balance>> = mutableMapOf()
  private val transferRecordList: MutableList<TransferRecord> = mutableListOf()
  private val accountSourceFiles: MutableMap<List<String>, Path> = mutableMapOf()
  private val timeSource: TimeSource = TimeSource.Monotonic

  private var monthRange: MonthRange? = null

  data class TransferRecord(
    val toAccountName: String, // Full path is unknown at time of record.
    val fromAccountPath: List<String>,
    val month: Month,
    val balance: Balance,
    val description: String?,
    val tags: List<String>,
    val sourceFile: Path? = null,
    val lineNumber: Int? = null
  )

  internal data class BuildSnapshot(
    val budget: Budget,
    val pathToLeaf: Map<List<String>, TreeNode.Leaf<Profile>>,
    val accountNameToPaths: Map<String, List<List<String>>>,
    val leafBalances: Map<TreeNode.Leaf<Profile>, Map<Month, Balance>>,
    val resolvedTransfers: List<ResolvedTransfer>,
    val transfersFingerprint: TransfersFingerprint
  )

  data class RecurringBuildContext(
    val previousFingerprint: TransfersFingerprint? = null,
    val previousDeferred: Deferred<RecurringTransactionIndex>? = null,
    val asyncScope: CoroutineScope? = null
  )

  private val treeNodeBuilder = TreeNode.Builder<Profile>()
  private val pathToAccount = mutableMapOf<List<String>, Account>()
  private val processedPath = mutableSetOf<List<String>>()
  private val accountOwnerPathsCache = HashMap<Account, List<List<String>>>()

  fun addAccount(
    account: Account,
    accountBalances: Map<Month, Balance>,
    sourceFile: Path? = null
  ) {
    for (owner in account.owners) {
      val fullPath = listOf(owner) + account.path + listOf(account.name)
      if (sourceFile != null) {
        accountSourceFiles[fullPath] = sourceFile
      }
      setAccount(fullPath, account)
      for ((month, balance) in accountBalances) {
        setBalance(fullPath, month, balance)
      }
    }
    if (account.isExternal && account.closedOn != null) {
      addVirtualInactiveAccount(account, accountBalances)
    }
  }

  private fun addVirtualInactiveAccount(
    account: Account,
    accountBalances: Map<Month, Balance>
  ) {
    val closedOn = account.closedOn ?: return
    val inactiveAccount = account.cloneInactive()
    val inactiveAccountBalances = mutableMapOf<Month, Balance>()

    val closingBalance = accountBalances[closedOn]
    if (closingBalance != null) {
      inactiveAccountBalances[inactiveAccount.openedOn] = Balance(
        0,
        inactiveAccount.openedOn.toDate(),
        Balance.Type.CONFIRMED
      )
      inactiveAccountBalances[inactiveAccount.openedOn.next()] = closingBalance
    }
    for (owner in inactiveAccount.owners) {
      val fullPath = listOf(owner) + inactiveAccount.path + listOf(inactiveAccount.name)
      setAccount(fullPath, inactiveAccount)
      for ((month, balance) in inactiveAccountBalances) {
        setBalance(fullPath, month, balance)
      }
    }
    // Zero out closed external account as its balance is transferred to virtual inactive.
    val nextMonth = closedOn.next()
    val zeroBalance = Balance(0, nextMonth.toDate(), Balance.Type.CONFIRMED)
    for (owner in account.owners) {
      val fullPath = listOf(owner) + account.path + listOf(account.name)
      setBalance(fullPath, nextMonth, zeroBalance)
    }

    if (closingBalance != null) {
      addAccountTransfer(
        account,
        inactiveAccount.name,
        closedOn,
        closingBalance.copy(date = inactiveAccount.openedOn.toDate()),
        "Moving ending balance to corresponding inactive account"
      )
    }
  }

  fun setAccount(
    fullPath: List<String>,
    account: Account
  ): BudgetBuilder {
    for (i in fullPath.indices) {
      val subPath = fullPath.subList(0, i)
      if (processedPath.add(subPath)) {
        treeNodeBuilder.addPath(
          subPath,
          Profile(
            isExternal = subPath.contains(EXTERNAL_NAME),
            isInactive = subPath.contains(INACTIVE_NAME)
          )
        )
      }
    }
    treeNodeBuilder.addPath(
      fullPath,
      Profile(
        account,
        isExternal = fullPath.contains(EXTERNAL_NAME),
        isInactive = fullPath.contains(INACTIVE_NAME)
      ),
      account.rank
    )

    pathToAccount[fullPath] = account
    monthRange += account.openedOn
    monthRange += account.closedOn
    return this
  }

  fun setBalance(
    accountPath: List<String>,
    month: Month,
    balance: Balance
  ): BudgetBuilder {
    val accountBalances = balances.getOrPut(accountPath) { mutableMapOf() }
    if (accountBalances.put(month, balance) != null) {
      throw IllegalArgumentException(
        "Balance for '${accountPath.joinToString("/")}' '$month' is already set to $balance"
      )
    }
    monthRange += month
    return this
  }

  fun addAccountTransfer(
    fromAccount: Account,
    toAccountName: String,
    month: Month,
    balance: Balance,
    description: String? = null,
    tags: List<String> = listOf(),
    sourceFile: Path? = null,
    lineNumber: Int? = null
  ) {
    val ownerPaths = accountOwnerPathsCache.getOrPut(fromAccount) {
      fromAccount.owners.map { owner ->
        ArrayList<String>(fromAccount.path.size + 2).apply {
          add(owner)
          addAll(fromAccount.path)
          add(fromAccount.name)
        }
      }
    }
    for (fromAccountPath in ownerPaths) {
      addTransfer(
        TransferRecord(toAccountName, fromAccountPath, month, balance, description, tags, sourceFile, lineNumber)
      )
    }
  }

  /**
   * Add a record of transfer from given account to potentially yet unknown account name.
   */
  fun addTransfer(record: TransferRecord) {
    transferRecordList.add(record)
    monthRange += record.month
  }

  private fun buildTransactionStatements(
    treeRoot: TreeNode<Profile>,
    resolvedTransfers: List<ResolvedTransfer>,
    range: MonthRange
  ): Map<TreeNode.Leaf<Profile>, Map<Month, TransactionStatement>> {
    // Backfill external inactive account balances.
    for (accountNode in treeRoot.traverseLeaves()) {
      if (accountNode.data.isInactive) {
        var lastBalance: Balance? = null
        for (month in range) {
          val accountBalances = balances.getOrPut(accountNode.path) { mutableMapOf() }
          val currentBalance = accountBalances[month]
          if (currentBalance == null) {
            if (lastBalance != null) {
              accountBalances[month] = lastBalance.copy(date = month.toDate())
            }
          } else {
            lastBalance = currentBalance
          }
        }
      }
    }
    val leafToBalances = balances.mapKeys {
      treeRoot[it.key] as? TreeNode.Leaf ?: throw IllegalStateException("Could not find path ${it.key}")
    }

    val statementBuilders = mutableMapOf<TreeNode.Leaf<Profile>, MonthTransactionStatementBuilder>()

    statementBuilders.putAll(
      treeRoot.traverseLeaves().associateWith {
        val builder = MonthTransactionStatementBuilder()
        builder.months = range
        builder.monthlyBalances = leafToBalances[it] ?: mapOf()
        builder
      }
    )

    for ((fromAccountNode, toAccountNode, month, balance, description) in resolvedTransfers) {
      val fromOwner = fromAccountNode.top.name
      val toOwner = toAccountNode.top.name
      if (fromOwner != toOwner) {
        logger.warn {
          "WARNING: Transaction in $month has " +
            "to account ${toAccountNode.name} from ${fromAccountNode.name} with different owners " +
            "$fromOwner vs $toOwner"
        }
      }

      (statementBuilders[fromAccountNode] ?: throw IllegalStateException()).addTransfer(
        fromAccountNode,
        toAccountNode,
        month,
        -balance,
        description
      )
      (statementBuilders[toAccountNode] ?: throw IllegalStateException()).addTransfer(
        toAccountNode,
        fromAccountNode,
        month,
        balance,
        description
      )
    }
    return statementBuilders.mapValues {
      try {
        it.value.build()
      } catch (e: Exception) {
        e.addSuppressed(Exception("while processing ${it.key.pathString}"))
        throw e
      }
    }
  }

  fun validate(treeRoot: TreeNode<Profile> = treeNodeBuilder.build()): BudgetBuilder {
    validateBalances()
    resolveTransfers(treeRoot)
    return this
  }

  private fun validateBalances() {
    for ((accountPath, accountBalances) in balances) {
      val sourceFile = accountSourceFiles[accountPath] ?: continue
      validateAccountBalances(accountPath, accountBalances, sourceFile)
    }
  }

  private fun buildAccountNameToPaths(): Map<String, List<List<String>>> = pathToAccount.keys.groupBy { it.last() }

  private fun resolveTransfers(
    treeRoot: TreeNode<Profile>,
    pathToLeaf: Map<List<String>, TreeNode.Leaf<Profile>>? = null,
    accountNameToPaths: Map<String, List<List<String>>> = buildAccountNameToPaths()
  ): List<ResolvedTransfer> {
    val cachedNameToTreenodeMap = mutableMapOf<String, TreeNode.Leaf<Profile>>()
    val resolvedTransfers = ArrayList<ResolvedTransfer>(transferRecordList.size)

    for (record in transferRecordList) {
      val sourceFile = record.sourceFile ?: accountSourceFiles[record.fromAccountPath]
      resolvedTransfers.add(
        resolveTransferRecord(
          record = record,
          treeRoot = treeRoot,
          accountNameToPaths = accountNameToPaths,
          cachedNameToTreenodeMap = cachedNameToTreenodeMap,
          fallbackSourceFile = sourceFile,
          pathToLeaf = pathToLeaf
        )
      )
    }

    return resolvedTransfers
  }

  fun build(recurringContext: RecurringBuildContext? = null): Budget = buildWithSnapshot(recurringContext).budget

  internal fun buildWithSnapshot(recurringContext: RecurringBuildContext? = null): BuildSnapshot {
    val range = monthRange
    if (range == null || range.isEmpty()) {
      throw IllegalArgumentException("Budget must have at least one month.")
    }

    val treeRoot = treeNodeBuilder.build()
    val pathToLeaf = pathToAccount.keys.associateWith { path ->
      treeRoot[path] as? TreeNode.Leaf ?: throw IllegalStateException("Could not find path $path")
    }
    val accountNameToPaths = buildAccountNameToPaths()

    validateBalances()
    val resolvedTransfers = resolveTransfers(treeRoot, pathToLeaf, accountNameToPaths)

    val nodeToStatement = mutableMapOf<TreeNode<Profile>, Map<Month, Statement>>()
    val (numTransactions, elapsedTransactionTime) = timeSource.measureTimedValue {
      val transactionStatements = buildTransactionStatements(treeRoot, resolvedTransfers, range)
      nodeToStatement.putAll(transactionStatements)
      transactionStatements.values.sumOf { it.values.sumOf { stmt -> stmt.transactions.size } }
    }

    val (summaryNameMonthMap, elapsedBuildSummaryStatements) = timeSource.measureTimedValue {
      val summaryMapBuilder = SummaryMapBuilder()
      summaryMapBuilder.addAll(nodeToStatement)
      summaryMapBuilder.build(treeRoot)
    }
    nodeToStatement.putAll(summaryNameMonthMap)

    val fingerprint = computeResolvedTransfersFingerprint(resolvedTransfers)
    val (recurringDeferred, recurringLogDetail, elapsedRecurring) = RecurringIndexScheduler.schedule(
      candidatesProvider = { buildTransferCandidates(resolvedTransfers) },
      fingerprint = fingerprint,
      recurringContext = recurringContext,
      timeSource = timeSource
    )

    logger.info {
      "Build ${pathToLeaf.size} accounts, " +
        "$numTransactions transactions in $elapsedTransactionTime, " +
        "${summaryNameMonthMap.size} summaries in $elapsedBuildSummaryStatements, " +
        "$recurringLogDetail, " +
        "total in ${elapsedTransactionTime + elapsedBuildSummaryStatements + elapsedRecurring}"
    }

    val builtBudget = Budget(
      months = range,
      tree = treeRoot,
      nodeToStatement = nodeToStatement,
      recurringIndexDeferred = recurringDeferred,
      transfersFingerprint = fingerprint
    )

    val leafBalances = pathToLeaf.entries.associate { (path, leaf) ->
      leaf to (balances[path]?.toMap() ?: emptyMap())
    }

    return BuildSnapshot(
      budget = builtBudget,
      pathToLeaf = pathToLeaf,
      accountNameToPaths = accountNameToPaths,
      leafBalances = leafBalances,
      resolvedTransfers = resolvedTransfers,
      transfersFingerprint = fingerprint
    )
  }

  companion object {
    private val logger = KotlinLogging.logger {}
  }
}

fun budget(
  recurringContext: BudgetBuilder.RecurringBuildContext? = null,
  block: BudgetBuilder.() -> Unit
): Budget {
  val builder = BudgetBuilder()
  block(builder)
  return builder.build(recurringContext)
}
