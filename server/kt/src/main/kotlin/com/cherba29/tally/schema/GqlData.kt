package com.cherba29.tally.schema

import com.cherba29.tally.core.Month
import com.expediagroup.graphql.generator.annotations.GraphQLDescription
import kotlinx.datetime.LocalDate

data class GqlAccount(
  @param:GraphQLDescription("Account id/name.")
  val name: String,
  @param:GraphQLDescription("Long description for the account.")
  val description: String,
  @param:GraphQLDescription("Replacement for type, so that accounts are grouped.")
  val path: List<String>,
  val external: Boolean,
  val summary: Boolean,
  @param:GraphQLDescription("Account number. Can be null or unknown for external or proxy accounts.")
  val number: String?,
  @param:GraphQLDescription("Month when account was open. Can be unknown.")
  val openedOn: Month?,
  @param:GraphQLDescription("Month when account was closed. If not set means account is still open.")
  val closedOn: Month?,
  @param:GraphQLDescription("List of owner ids for this account.")
  val owners: List<String>,
  val url: String,
  val address: String,
  val userName: String,
  val password: String,
  val phone: String,
  @param:GraphQLDescription("Day of the month when usually statement for this account close.")
  val statementCloseDay: String?
)

data class GqlBalance(
  val amount: Long,
  val date: LocalDate,
  val type: String,
  val desc: String
)

data class GqlStatement(
  val name: String,
  val month: Month,
  val isClosed: Boolean,
  val isCovered: Boolean,
  val isProjectedCovered: Boolean,
  val hasProjectedTransfer: Boolean,
  val startBalance: GqlBalance?,
  val endBalance: GqlBalance?,
  val inFlows: Long,
  val outFlows: Long,
  val income: Long,
  val totalPayments: Long,
  val totalTransfers: Long,
  val change: Long,
  val addSub: Long,
  val percentChange: Float,
  val annualizedPercentChange: Float,
  val unaccounted: Long,
  val transactions: List<GqlTransaction>
)

data class GqlSummaryStatement(
  val name: String,
  val month: Month,
  val addSub: Long,
  val income: Long,
  val change: Long,
  val inFlows: Long,
  val outFlows: Long,
  val percentChange: Float,
  val annualizedPercentChange: Float,
  val totalPayments: Long,
  val totalTransfers: Long,
  val unaccounted: Long,
  val endBalance: GqlBalance?,
  val startBalance: GqlBalance?
)

@GraphQLDescription("Node in the 3-column account flow graph (SOURCE -> ACCOUNT -> TARGET).")
data class GqlFlowNode(
  val id: String,
  val label: String,
  val accountPath: String,
  @param:GraphQLDescription("Flow column stage: SOURCE, ACCOUNT, or TARGET.")
  val stage: String,
  val isExternal: Boolean,
  val isSynthetic: Boolean,
  val isGrouped: Boolean
)

@GraphQLDescription("Directed flow link between two nodes in the account flow graph.")
data class GqlFlowLink(
  val source: String,
  val target: String,
  val amount: Long,
  val transactionCount: Int
)

@GraphQLDescription("3-column boundary flow graph showing inflows, summary accounts, and outflows.")
data class GqlFlowGraph(
  val nodes: List<GqlFlowNode>,
  val links: List<GqlFlowLink>
)

data class GqlSummaryData(
  val statements: List<GqlStatement>,
  val total: GqlSummaryStatement,
  val flows: GqlFlowGraph = GqlFlowGraph(emptyList(), emptyList())
)

@GraphQLDescription("Sum of transfers for given month for given account or summary.")
data class GqlMonthTransferSummary(
  @param:GraphQLDescription("Sum of transfers from internal accounts for this month.")
  val internalTransfers: Long,
  @param:GraphQLDescription("Sum of transfers from external accounts for this month.")
  val externalTransfers: Long,
  @param:GraphQLDescription("Sum of internal and external transfers.")
  val totalMonthTransfers: Long,
  @param:GraphQLDescription("Sum of all previous and current transfers from internal accounts for this month.")
  val totalInternalTransfers: Long,
  @param:GraphQLDescription("Total internal transfer as percentage of all transfers.")
  val totalInternalTransfersPrct: Float,
  @param:GraphQLDescription("Total internal transfer as annualized rate of external transfers.")
  val totalInternalTransfersAnnualPrct: Float,
  @param:GraphQLDescription("Weighted age of internal deposits.")
  val weightedInternalAge: Float,
  @param:GraphQLDescription("Sum of all previous and current transfers from external accounts for this month.")
  val totalExternalTransfers: Long,
  @param:GraphQLDescription("Total external transfer as percentage of all transfers.")
  val totalExternalTransfersPrct: Float,
  @param:GraphQLDescription("Total external transfer as annualized rate of internal transfers.")
  val totalExternalTransfersAnnualPrct: Float,
  @param:GraphQLDescription("Weighted age of external gains.")
  val weightedExternalAge: Float,
  @param:GraphQLDescription("Running total of all transfers including previous months.")
  val totalTransfers: Long,
  @param:GraphQLDescription("Total annualized rate of return.")
  val totalAnnualPrct: Float,
  @param:GraphQLDescription("Weighted age of the deposited amounts.")
  val weightedAge: Float,
  @param:GraphQLDescription("Difference between recorded balance and running totalTransfers.")
  val unaccounted: Long
)

@GraphQLDescription("Return payload for transfersSummary query.")
data class GqlTransfersSummary(
  @param:GraphQLDescription("List of months this summary covers, sorted descending order.")
  val months: List<Month>,
  @param:GraphQLDescription("For each of the months internal/external summary of transfers.")
  val data: List<GqlMonthTransferSummary>
)

data class GqlTableCell(
  val month: Month,
  val isClosed: Boolean,
  val addSub: Long,
  val balance: Long?,
  val isProjected: Boolean,
  val isCovered: Boolean,
  val isProjectedCovered: Boolean,
  val hasProjectedTransfer: Boolean,
  val percentChange: Float,
  val annualizedPercentChange: Float,
  val unaccounted: Long?,
  val balanced: Boolean
)

data class GqlTableRow(
  val id: String,
  val title: String,
  @param:GraphQLDescription("Summary rows don't have an account.")
  val account: GqlAccount?,
  val indent: Int,
  val isSpace: Boolean,
  val isTotal: Boolean,
  val isNormal: Boolean,
  @param:GraphQLDescription("Summary rows of inactive accounts is also inactive.")
  val isInactive: Boolean,
  val cells: List<GqlTableCell>
)

data class GqlTable(
  val currentOwner: String,
  val owners: List<String>,
  val months: List<Month>,
  @param:GraphQLDescription("Completeness percentage (0.0 to 100.0) for each month in months.")
  val monthCompleteness: List<Float>,
  val rows: List<GqlTableRow>
)

data class GqlTransaction(
  val toAccountName: String,
  val isIncome: Boolean,
  val isExpense: Boolean,
  val balance: GqlBalance,
  val balanceFromStart: Long,
  val description: String,
  val recurringGroupId: String? = null,
  val recurringCount: Int? = null,
  val recurringCadence: String? = null
)

@GraphQLDescription("Single occurrence within a detected recurring transaction series.")
data class GqlRecurringTransaction(
  val month: Month,
  val fromAccountName: String,
  val fromAccountPath: String,
  val toAccountName: String,
  val toAccountPath: String,
  val counterpartyAccountName: String,
  val isIncome: Boolean,
  val isExpense: Boolean,
  val balance: GqlBalance,
  val description: String,
  val isCurrentAccount: Boolean
)

@GraphQLDescription("Detected group of similar recurring transactions with summary statistics.")
data class GqlRecurringGroup(
  val id: String,
  val label: String,
  val cadence: String,
  val occurrenceCount: Int,
  val averageAmount: Long,
  val minAmount: Long,
  val maxAmount: Long,
  val totalAmount: Long,
  val isFixedAmount: Boolean,
  val typicalDayOfMonth: Int?,
  val transactions: List<GqlRecurringTransaction>
)
