package com.cherba29.tally.data.builder

import com.cherba29.tally.core.Balance
import com.cherba29.tally.core.MonthRange
import com.cherba29.tally.core.plus
import com.cherba29.tally.data.Profile
import com.cherba29.tally.statement.Statement
import com.cherba29.tally.statement.SummaryStatement
import com.cherba29.tally.utils.TreeNode

class MonthSummaryStatementBuilder {
  private val statements = mutableMapOf<TreeNode<Profile>, Statement>()

  fun addStatement(
    treeNode: TreeNode<Profile>,
    statement: Statement
  ) {
    statements[treeNode] = statement
  }

  fun build(): SummaryStatement {
    require(statements.isNotEmpty()) { "summary build failed: no statements have been added" }
    val iter = statements.values.iterator()
    val monthRange: MonthRange = iter.next().monthRange
    while (iter.hasNext()) {
      require(iter.next().monthRange == monthRange) {
        "summary build failed: statements for different months provided"
      }
    }
    var startBalance: Balance? = null
    var endBalance: Balance? = null
    var inFlows: Long = 0
    var outFlows: Long = 0
    var totalTransfers: Long = 0
    var totalPayments: Long = 0
    var income: Long = 0

    for (statement in statements.values) {
      startBalance += statement.startBalance
      endBalance += statement.endBalance
      inFlows += statement.inFlows
      outFlows += statement.outFlows
      totalTransfers += statement.totalTransfers
      totalPayments += statement.totalPayments
      income += statement.income
    }

    return SummaryStatement(
      monthRange,
      startBalance,
      endBalance,
      inFlows,
      outFlows,
      totalTransfers,
      totalPayments,
      income,
      statements.toMap()
    )
  }

  companion object {
    fun builder(block: MonthSummaryStatementBuilder.() -> Unit): SummaryStatement {
      val builder = MonthSummaryStatementBuilder()
      block(builder)
      return builder.build()
    }
  }
}
