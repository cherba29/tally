package com.cherba29.tally.data.builder

import com.cherba29.tally.core.Balance
import com.cherba29.tally.core.Month
import com.cherba29.tally.core.Transaction
import com.cherba29.tally.statement.TransactionStatement

class TransactionStatementBuilder {
  var month: Month? = null
  var startBalance: Balance? = null
  var endBalance: Balance? = null
  var isCovered: Boolean = false
  var isProjectedCovered: Boolean = false
  private var inFlows = 0L
  private var outFlows = 0L
  private var totalPayments = 0L
  private var totalTransfers = 0L
  private var income = 0L
  private var hasProjectedTransfer: Boolean = false
  private var coversPrevious: Boolean = false
  private var coversProjectedPrevious: Boolean = false
  private var transactions = mutableListOf<Transaction>()

  fun addTransfer(transfer: Transaction) {
    hasProjectedTransfer = hasProjectedTransfer || transfer.balance.type == Balance.Type.PROJECTED

    val amount = transfer.balance.amount
    if (amount > 0) {
      inFlows += amount
    } else {
      outFlows += amount
    }
    when (transfer.type) {
      Transaction.Type.EXPENSE -> totalPayments += amount
      Transaction.Type.INCOME -> income += amount
      Transaction.Type.UNKNOWN -> {}
      Transaction.Type.TRANSFER -> totalTransfers += amount
    }
    if (!coversPrevious && amount > 0) {
      coversProjectedPrevious = true
      if (transfer.balance.type != Balance.Type.PROJECTED) {
        coversPrevious = true
      }
    }
    transactions.add(transfer)
  }

  fun build(): TransactionStatement {
    val stmtMonth = checkNotNull(month) { "month must be set before building TransactionStatement" }
    transactions.sort()

    val firstTransaction = transactions.firstOrNull()
    val start = startBalance
    if (firstTransaction != null &&
      start != null &&
      firstTransaction.balance.date < start.date
    ) {
      throw IllegalStateException(
        "In transaction statement for $stmtMonth which starts ${start.date} first transaction " +
          "is too early on ${firstTransaction.balance.date} for amount of ${firstTransaction.balance} " +
          "desc '${firstTransaction.description}' to ${firstTransaction.targetTreeNode.pathString} "
      )
    }

    val size = transactions.size
    val reversedTransactions = ArrayList<Transaction>(size)
    val reversedBalanceFromStart = ArrayList<Long?>(size)
    if (size > 0) {
      val forwardBalances = arrayOfNulls<Long>(size)
      var running = start?.amount
      for (i in 0 until size) {
        if (running != null) {
          running += transactions[i].balance.amount
          forwardBalances[i] = running
        }
      }
      for (i in size - 1 downTo 0) {
        reversedTransactions.add(transactions[i])
        reversedBalanceFromStart.add(forwardBalances[i])
      }
    }

    return TransactionStatement(
      stmtMonth..stmtMonth,
      start,
      endBalance,
      inFlows,
      outFlows,
      totalTransfers,
      totalPayments,
      income,
      coversPrevious,
      coversProjectedPrevious,
      hasProjectedTransfer,
      isCovered,
      isProjectedCovered,
      // Transactions are displayed last at the top.
      reversedTransactions,
      reversedBalanceFromStart
    )
  }
}

fun transactionStatement(init: TransactionStatementBuilder.() -> Unit): TransactionStatement {
  val statementBuilder = TransactionStatementBuilder()
  statementBuilder.init()
  return statementBuilder.build()
}
