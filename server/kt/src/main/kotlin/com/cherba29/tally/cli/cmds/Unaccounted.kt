package com.cherba29.tally.cli.cmds

import com.cherba29.tally.core.Balance
import com.cherba29.tally.core.Month
import com.cherba29.tally.data.Loader
import com.cherba29.tally.data.Profile
import com.cherba29.tally.statement.TransactionStatement
import com.cherba29.tally.utils.TreeNode
import com.github.ajalt.clikt.core.CliktCommand
import com.github.ajalt.clikt.core.Context
import com.github.ajalt.clikt.parameters.arguments.argument
import com.github.ajalt.clikt.parameters.arguments.optional
import com.github.ajalt.clikt.parameters.options.convert
import com.github.ajalt.clikt.parameters.options.default
import com.github.ajalt.clikt.parameters.options.option
import com.github.ajalt.clikt.parameters.types.boolean
import com.github.ajalt.clikt.parameters.types.int
import java.lang.IllegalStateException
import kotlin.math.abs

class Unaccounted : CliktCommand() {
  override fun help(context: Context) = "List of periods with unaccounted balances."

  val tallyPath by tallyPathOption()

  val account by argument(help = "Account name").optional()
  val startMonth by option(
    "--start-month",
    help = "Inclusive start month, eg Apr2026"
  ).convert { Month.fromString(it) }
  val endMonth by option(
    "--end-month",
    help = "Inclusive end month, eg May2026"
  ).convert { Month.fromString(it) }
  val owner: String? by option(
    "--owner",
    help = "Owner of the account"
  )
  val includeProjected: Boolean by option(
    "--include-projected",
    help = "Include months with projected end balances"
  ).boolean().default(false)
  val limit: Int by option(
    "--limit",
    help = "Number of transactions to list"
  ).int().default(20)

  override fun run() {
    val budget = Loader.loadFrom(tallyPath)

    val unaccountedEntries = mutableListOf<UnaccountedEntry>()
    for ((treeNode, monthTransactionStatements) in budget.nodeToStatement) {
      if (treeNode.children.isNotEmpty()) continue // Only leaf nodes get processed.
      if (owner != null && owner != treeNode.path.first()) {
        continue
      }
      if (account != null && treeNode.name != account) {
        continue
      }
      val accountRecord = treeNode.data.account
        ?: throw IllegalStateException("No matching account for $treeNode")
      val start = startMonth
      val end = endMonth
      for ((month, transactionStatement) in monthTransactionStatements) {
        if (accountRecord.isClosed(month)) {
          continue
        }
        if (start != null && transactionStatement.monthRange.last < start) {
          continue
        }
        if (end != null && end < transactionStatement.monthRange.first) {
          continue
        }
        if (
          transactionStatement.unaccounted != 0L &&
          (includeProjected || transactionStatement.endBalance?.type == Balance.Type.CONFIRMED)
        ) {
          unaccountedEntries += UnaccountedEntry(treeNode, transactionStatement as TransactionStatement)
        }
      }
    }
    unaccountedEntries.sortWith(
      compareByDescending<UnaccountedEntry> { entry ->
        val unaccounted = entry.statement.unaccounted
        if (unaccounted != null) {
          abs(unaccounted) / 100.0
        } else {
          val txCount = entry.statement.transactions.size
          txCount.toDouble()
        }
      }.thenByDescending { it.statement.unaccounted != null }
        .thenByDescending { it.statement.transactions.size }
    )
    for ((treeNode, statement) in unaccountedEntries.take(limit)) {
      val unaccountedValue = if (statement.unaccounted != null && statement.unaccounted != 0L) {
        statement.unaccounted.asAmount().padStart(10)
      } else {
        "---"
      }
      val numTransfers = statement.transactions.size
      echo(
        "${statement.monthRange.first} $unaccountedValue ${treeNode.name} $numTransfers transfers"
      )
    }
  }

  companion object {
    private fun Long.asAmount(): String = "%.2f".format(this / 100.0)

    data class UnaccountedEntry(
      val treeNode: TreeNode<Profile>,
      val statement: TransactionStatement
    )
  }
}
