package com.cherba29.tally.testing

import com.cherba29.tally.core.Balance
import com.cherba29.tally.core.Transaction
import com.cherba29.tally.schema.GqlAccount
import com.cherba29.tally.schema.GqlBalance
import com.cherba29.tally.schema.GqlFlowGraph
import com.cherba29.tally.schema.GqlFlowLink
import com.cherba29.tally.schema.GqlFlowNode
import com.cherba29.tally.schema.GqlMonthTransferSummary
import com.cherba29.tally.schema.GqlStatement
import com.cherba29.tally.schema.GqlSummaryData
import com.cherba29.tally.schema.GqlSummaryStatement
import com.cherba29.tally.schema.GqlTable
import com.cherba29.tally.schema.GqlTableCell
import com.cherba29.tally.schema.GqlTableRow
import com.cherba29.tally.schema.GqlTransaction
import com.cherba29.tally.schema.GqlTransfersSummary
import com.cherba29.tally.statement.Statement
import com.cherba29.tally.statement.TransactionStatement
import com.fasterxml.jackson.databind.node.ObjectNode
import kotlin.math.absoluteValue

fun Statement.toObjectNode(
  root: ObjectNode,
  isClosed: Boolean
) {
  root.put("__type", "Statement")
  root.put("months", monthRange.toString())
  root.put("isClosed", isClosed)
  startBalance?.toObjectNode(root.putObject("startBalance"))
  endBalance?.toObjectNode(root.putObject("endBalance"))
  if (inFlows != 0L) {
    root.put("inFlows", inFlows)
  }
  if (outFlows != 0L) {
    root.put("outFlows", outFlows)
  }
  if (totalTransfers != 0L) {
    root.put("totalTransfers", totalTransfers)
  }
  if (totalPayments != 0L) {
    root.put("totalPayments", totalPayments)
  }
  if (income != 0L) {
    root.put("income", income)
  }
}

fun GqlStatement.toObjectNode(root: ObjectNode) {
  root.put("__type", "GqlStatement")
  root.put("name", name)
  root.put("month", month.toString())
  root.put("isClosed", isClosed)
  root.put("isCovered", isCovered)
  root.put("isProjectedCovered", isProjectedCovered)
  root.put("hasProjectedTransfer", hasProjectedTransfer)
  startBalance?.toObjectNode(root.putObject("startBalance"))
  endBalance?.toObjectNode(root.putObject("endBalance"))
  if (inFlows != 0L) {
    root.put("inFlows", inFlows)
  }
  if (outFlows != 0L) {
    root.put("outFlows", outFlows)
  }
  if (income != 0L) {
    root.put("income", income)
  }
  if (totalPayments != 0L) {
    root.put("totalPayments", totalPayments)
  }
  if (totalTransfers != 0L) {
    root.put("totalTransfers", totalTransfers)
  }
  if (change != 0L) {
    root.put("change", change)
  }
  if (addSub != 0L) {
    root.put("addSub", addSub)
  }
  if (percentChange.absoluteValue > 0.00001f) {
    root.put("percentChange", percentChange)
  }
  if (annualizedPercentChange.absoluteValue > 0.00001f) {
    root.put("annualizedPercentChange", annualizedPercentChange)
  }
  if (unaccounted != 0L) {
    root.put("unaccounted", unaccounted)
  }
  if (transactions.isNotEmpty()) {
    val transactionsNode = root.putArray("transactions")
    transactions.forEach { it.toObjectNode(transactionsNode.addObject()) }
  }
}

fun Balance.toObjectNode(root: ObjectNode) {
  root.put("__type", this.javaClass.simpleName)
  root.put("amount", amount)
  root.put("date", date.toString())
  root.put("type", type.toString())
  if (description.isNotEmpty()) {
    root.put("desc", description)
  }
}

fun GqlBalance.toObjectNode(root: ObjectNode) {
  root.put("__type", this.javaClass.simpleName)
  root.put("amount", amount)
  root.put("date", date.toString())
  root.put("type", type)
  if (desc.isNotEmpty()) {
    root.put("desc", desc)
  }
}

fun Transaction.toObjectNode(root: ObjectNode) {
  root.put("__type", this.javaClass.simpleName)
  val pathNode = root.putArray("path")
  targetTreeNode.path.forEach { pathNode.add(it) }

  balance.toObjectNode(root.putObject("balance"))
  if (description != null) {
    root.put("description", description)
  }
  root.put("type", type.toString())
}

fun GqlTransaction.toObjectNode(root: ObjectNode) {
  root.put("__type", this.javaClass.simpleName)
  root.put("toAccountName", toAccountName)
  root.put("isIncome", isIncome)
  root.put("isExpense", isExpense)
  balance.toObjectNode(root.putObject("balance"))
  root.put("balanceFromStart", balanceFromStart)
  root.put("description", description)
}

fun TransactionStatement.toObjectNode(
  root: ObjectNode,
  isClosed: Boolean
) {
  root.put("__type", this.javaClass.simpleName)
  (this as Statement).toObjectNode(root.putObject("__base"), isClosed)
  root.put("coversPrevious", coversPrevious)
  root.put("coversProjectedPrevious", coversProjectedPrevious)
  root.put("hasProjectedTransfer", hasProjectedTransfer)
  root.put("isCovered", isCovered)
  root.put("isProjectedCovered", isProjectedCovered)
  if (transactions.isNotEmpty()) {
    val transactionsNode = root.putArray("transactions")
    transactions.forEach { it.toObjectNode(transactionsNode.addObject()) }
  }
  if (balanceFromStart.isNotEmpty()) {
    val balanceFromStartNode = root.putArray("balanceFromStart")
    balanceFromStart.forEach { balanceFromStartNode.add(it) }
  }
}

fun GqlSummaryStatement.toObjectNode(root: ObjectNode) {
  root.put("__type", this.javaClass.simpleName)
  root.put("name", name)
  root.put("month", month.toString())
  root.put("addSub", addSub)
  root.put("income", income)
  root.put("change", change)
  root.put("inFlows", inFlows)
  root.put("outFlows", outFlows)
  root.put("percentChange", percentChange)
  root.put("annualizedPercentChange", annualizedPercentChange)
  root.put("totalPayments", totalPayments)
  root.put("totalTransfers", totalTransfers)
  root.put("unaccounted", unaccounted)
  endBalance?.toObjectNode(root.putObject("endBalance"))
  startBalance?.toObjectNode(root.putObject("startBalance"))
}

fun GqlTable.toObjectNode(root: ObjectNode) {
  root.put("__type", this.javaClass.simpleName)
  root.put("currentOwner", currentOwner)
  if (owners.isNotEmpty()) {
    val ownersNode = root.putArray("owners")
    owners.forEach { ownersNode.add(it) }
  }
  if (months.isNotEmpty()) {
    val monthsNode = root.putArray("months")
    months.forEach { monthsNode.add(it.toString()) }
  }
  if (monthCompleteness.isNotEmpty()) {
    val completenessNode = root.putArray("monthCompleteness")
    monthCompleteness.forEach { completenessNode.add(it) }
  }
  if (rows.isNotEmpty()) {
    val rowsNode = root.putArray("rows")
    rows.forEach { it.toObjectNode(rowsNode.addObject()) }
  }
}

fun GqlTableRow.toObjectNode(root: ObjectNode) {
  root.put("__type", this.javaClass.simpleName)
  root.put("id", id)
  root.put("title", title)
  account?.toObjectNode(root.putObject("account"))
  root.put("indent", indent)
  root.put("isSpace", isSpace)
  root.put("isTotal", isTotal)
  root.put("isNormal", isNormal)
  if (cells.isNotEmpty()) {
    val cellsNode = root.putArray("cells")
    cells.forEach { it.toObjectNode(cellsNode.addObject()) }
  }
}

fun GqlAccount.toObjectNode(root: ObjectNode) {
  root.put("__type", this.javaClass.simpleName)
  root.put("name", name)
  if (description.isNotEmpty()) {
    root.put("description", description)
  }
  if (path.isNotEmpty()) {
    val pathNode = root.putArray("path")
    path.forEach { pathNode.add(it) }
  }
  root.put("external", external)
  root.put("summary", summary)
  if (number != null) {
    root.put("number", number)
  }
  if (openedOn != null) {
    root.put("openedOn", openedOn.toString())
  }
  if (closedOn != null) {
    root.put("closedOn", closedOn.toString())
  }
  if (owners.isNotEmpty()) {
    val ownersNode = root.putArray("owners")
    owners.forEach { ownersNode.add(it) }
  }
  if (url.isNotEmpty()) {
    root.put("url", url)
  }
  if (address.isNotEmpty()) {
    root.put("address", address)
  }
  if (userName.isNotEmpty()) {
    root.put("userName", userName)
  }
  if (password.isNotEmpty()) {
    root.put("password", password)
  }
  if (phone.isNotEmpty()) {
    root.put("phone", phone)
  }
}

fun GqlTableCell.toObjectNode(root: ObjectNode) {
  root.put("__type", this.javaClass.simpleName)
  root.put("month", month.toString())
  root.put("isClosed", isClosed)
  root.put("addSub", addSub)
  if (balance != null) {
    root.put("balance", balance)
  }
  root.put("isProjected", isProjected)
  root.put("isCovered", isCovered)
  root.put("isProjectedCovered", isProjectedCovered)
  root.put("hasProjectedTransfer", hasProjectedTransfer)
  root.put("percentChange", percentChange)
  root.put("annualizedPercentChange", annualizedPercentChange)
  if (unaccounted != null) {
    root.put("unaccounted", unaccounted)
  }
  root.put("balanced", balanced)
}

fun GqlFlowNode.toObjectNode(root: ObjectNode) {
  root.put("id", id)
  root.put("label", label)
  root.put("accountPath", accountPath)
  root.put("stage", stage)
  root.put("isExternal", isExternal)
  root.put("isSynthetic", isSynthetic)
  root.put("isGrouped", isGrouped)
}

fun GqlFlowLink.toObjectNode(root: ObjectNode) {
  root.put("source", source)
  root.put("target", target)
  root.put("amount", amount)
  root.put("transactionCount", transactionCount)
}

fun GqlFlowGraph.toObjectNode(root: ObjectNode) {
  val nodesArray = root.putArray("nodes")
  nodes.forEach { it.toObjectNode(nodesArray.addObject()) }
  val linksArray = root.putArray("links")
  links.forEach { it.toObjectNode(linksArray.addObject()) }
}

fun GqlSummaryData.toObjectNode(root: ObjectNode) {
  val statementsNode = root.putArray("statements")
  statements.forEach { it.toObjectNode(statementsNode.addObject()) }
  total.toObjectNode(root.putObject("total"))
  flows.toObjectNode(root.putObject("flows"))
}

fun GqlMonthTransferSummary.toObjectNode(root: ObjectNode) {
  root.put("internalTransfers", internalTransfers)
  root.put("externalTransfers", externalTransfers)
  root.put("totalMonthTransfers", totalMonthTransfers)
  root.put("totalInternalTransfers", totalInternalTransfers)
  root.put("totalInternalTransfersPrct", totalInternalTransfersPrct)
  root.put("totalInternalTransfersAnnualPrct", totalInternalTransfersAnnualPrct)
  root.put("weightedInternalAge", weightedInternalAge)
  root.put("totalExternalTransfers", totalExternalTransfers)
  root.put("totalExternalTransfersPrct", totalExternalTransfersPrct)
  root.put("totalExternalTransfersAnnualPrct", totalExternalTransfersAnnualPrct)
  root.put("weightedExternalAge", weightedExternalAge)
  root.put("totalTransfers", totalTransfers)
  root.put("totalAnnualPrct", totalAnnualPrct)
  root.put("weightedAge", weightedAge)
  root.put("unaccounted", unaccounted)
}

fun GqlTransfersSummary.toObjectNode(root: ObjectNode) {
  val monthsNode = root.putArray("months")
  months.forEach { monthsNode.add(it.toString()) }
  val dataNode = root.putArray("data")
  data.forEach { it.toObjectNode(dataNode.addObject()) }
}
