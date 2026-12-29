╔═ SDL route test ═╗
"Schema for Tally data"
schema @contact(description : "Report issues on github.", name : "Tally", url : "https://github.com/cherba29/tally"){
  query: Query
  subscription: Subscription
}

"Provides contact information of the owner responsible for this subgraph schema."
directive @contact(description: String!, name: String!, url: String!) on SCHEMA

"Marks the field, argument, input field or enum value as deprecated"
directive @deprecated(
    "The reason for the deprecation"
    reason: String = "No longer supported"
  ) on FIELD_DEFINITION | ARGUMENT_DEFINITION | ENUM_VALUE | INPUT_FIELD_DEFINITION

"Directs the executor to include this field or fragment only when the `if` argument is true"
directive @include(
    "Included when true."
    if: Boolean!
  ) on FIELD | FRAGMENT_SPREAD | INLINE_FRAGMENT

"Indicates an Input Object is a OneOf Input Object."
directive @oneOf on INPUT_OBJECT

"Directs the executor to skip this field or fragment when the `if` argument is true."
directive @skip(
    "Skipped when true."
    if: Boolean!
  ) on FIELD | FRAGMENT_SPREAD | INLINE_FRAGMENT

"Exposes a URL that specifies the behaviour of this scalar."
directive @specifiedBy(
    "The URL that specifies the behaviour of this scalar."
    url: String!
  ) on SCALAR

type GqlAccount {
  address: String!
  "Month when account was closed. If not set means account is still open."
  closedOn: GqlMonth
  "Long description for the account."
  description: String!
  external: Boolean!
  "Account id/name."
  name: String!
  "Account number. Can be null or unknown for external or proxy accounts."
  number: String
  "Month when account was open. Can be unknown."
  openedOn: GqlMonth
  "List of owner ids for this account."
  owners: [String!]!
  password: String!
  "Replacement for type, so that accounts are grouped."
  path: [String!]!
  phone: String!
  "Day of the month when usually statement for this account close."
  statementCloseDay: String
  summary: Boolean!
  url: String!
  userName: String!
}

type GqlBalance {
  amount: Long!
  date: Date!
  desc: String!
  type: String!
}

"3-column boundary flow graph showing inflows, summary accounts, and outflows."
type GqlFlowGraph {
  links: [GqlFlowLink!]!
  nodes: [GqlFlowNode!]!
}

"Directed flow link between two nodes in the account flow graph."
type GqlFlowLink {
  amount: Long!
  source: String!
  target: String!
  transactionCount: Int!
}

"Node in the 3-column account flow graph (SOURCE -> ACCOUNT -> TARGET)."
type GqlFlowNode {
  accountPath: String!
  id: String!
  isExternal: Boolean!
  isGrouped: Boolean!
  isSynthetic: Boolean!
  label: String!
  "Flow column stage: SOURCE, ACCOUNT, or TARGET."
  stage: String!
}

"Sum of transfers for given month for given account or summary."
type GqlMonthTransferSummary {
  "Sum of transfers from external accounts for this month."
  externalTransfers: Long!
  "Sum of transfers from internal accounts for this month."
  internalTransfers: Long!
  "Total annualized rate of return."
  totalAnnualPrct: Float!
  "Sum of all previous and current transfers from external accounts for this month."
  totalExternalTransfers: Long!
  "Total external transfer as annualized rate of internal transfers."
  totalExternalTransfersAnnualPrct: Float!
  "Total external transfer as percentage of all transfers."
  totalExternalTransfersPrct: Float!
  "Sum of all previous and current transfers from internal accounts for this month."
  totalInternalTransfers: Long!
  "Total internal transfer as annualized rate of external transfers."
  totalInternalTransfersAnnualPrct: Float!
  "Total internal transfer as percentage of all transfers."
  totalInternalTransfersPrct: Float!
  "Sum of internal and external transfers."
  totalMonthTransfers: Long!
  "Running total of all transfers including previous months."
  totalTransfers: Long!
  "Difference between recorded balance and running totalTransfers."
  unaccounted: Long!
  "Weighted age of the deposited amounts."
  weightedAge: Float!
  "Weighted age of external gains."
  weightedExternalAge: Float!
  "Weighted age of internal deposits."
  weightedInternalAge: Float!
}

"Detected group of similar recurring transactions with summary statistics."
type GqlRecurringGroup {
  averageAmount: Long!
  cadence: String!
  id: String!
  isFixedAmount: Boolean!
  label: String!
  maxAmount: Long!
  minAmount: Long!
  occurrenceCount: Int!
  totalAmount: Long!
  transactions: [GqlRecurringTransaction!]!
  typicalDayOfMonth: Int
}

"Single occurrence within a detected recurring transaction series."
type GqlRecurringTransaction {
  balance: GqlBalance!
  counterpartyAccountName: String!
  description: String!
  fromAccountName: String!
  fromAccountPath: String!
  isCurrentAccount: Boolean!
  isExpense: Boolean!
  isIncome: Boolean!
  month: GqlMonth!
  toAccountName: String!
  toAccountPath: String!
}

type GqlStatement {
  addSub: Long!
  annualizedPercentChange: Float!
  change: Long!
  endBalance: GqlBalance
  hasProjectedTransfer: Boolean!
  inFlows: Long!
  income: Long!
  isClosed: Boolean!
  isCovered: Boolean!
  isProjectedCovered: Boolean!
  month: GqlMonth!
  name: String!
  outFlows: Long!
  percentChange: Float!
  startBalance: GqlBalance
  totalPayments: Long!
  totalTransfers: Long!
  transactions: [GqlTransaction!]!
  unaccounted: Long!
}

type GqlSummaryData {
  flows: GqlFlowGraph!
  statements: [GqlStatement!]!
  total: GqlSummaryStatement!
}

type GqlSummaryStatement {
  addSub: Long!
  annualizedPercentChange: Float!
  change: Long!
  endBalance: GqlBalance
  inFlows: Long!
  income: Long!
  month: GqlMonth!
  name: String!
  outFlows: Long!
  percentChange: Float!
  startBalance: GqlBalance
  totalPayments: Long!
  totalTransfers: Long!
  unaccounted: Long!
}

type GqlTable {
  currentOwner: String!
  "Completeness percentage (0.0 to 100.0) for each month in months."
  monthCompleteness: [Float!]!
  months: [GqlMonth!]!
  owners: [String!]!
  rows: [GqlTableRow!]!
}

type GqlTableCell {
  addSub: Long!
  annualizedPercentChange: Float!
  balance: Long
  balanced: Boolean!
  hasProjectedTransfer: Boolean!
  isClosed: Boolean!
  isCovered: Boolean!
  isProjected: Boolean!
  isProjectedCovered: Boolean!
  month: GqlMonth!
  percentChange: Float!
  unaccounted: Long
}

type GqlTableRow {
  "Summary rows don't have an account."
  account: GqlAccount
  cells: [GqlTableCell!]!
  id: String!
  indent: Int!
  "Summary rows of inactive accounts is also inactive."
  isInactive: Boolean!
  isNormal: Boolean!
  isSpace: Boolean!
  isTotal: Boolean!
  title: String!
}

type GqlTransaction {
  balance: GqlBalance!
  balanceFromStart: Long!
  description: String!
  isExpense: Boolean!
  isIncome: Boolean!
  recurringCadence: String
  recurringCount: Int
  recurringGroupId: String
  toAccountName: String!
}

"Return payload for transfersSummary query."
type GqlTransfersSummary {
  "For each of the months internal/external summary of transfers."
  data: [GqlMonthTransferSummary!]!
  "List of months this summary covers, sorted descending order."
  months: [GqlMonth!]!
}

type Query {
  "Returns details and all occurrences for a recurring transaction group."
  recurringTransactions(accountPath: String, groupId: String!): GqlRecurringGroup!
  "Returns a monthly statement for given account."
  statement(accountPath: String!, month: GqlMonth!): GqlStatement!
  "Generates delta summary table between two months."
  summary(accountPath: String!, endMonth: GqlMonth!, startMonth: GqlMonth): GqlSummaryData!
  "Generates full tally table in given month range."
  table(endMonth: GqlMonth!, owner: String, startMonth: GqlMonth!): GqlTable!
  "Generates sum of internal/external transfers for each month."
  transfersSummary(accountPath: String!, endMonth: GqlMonth!, startMonth: GqlMonth): GqlTransfersSummary!
}

type Subscription {
  "Subscribes to notifications when budget data is reloaded."
  tableUpdates: Boolean!
}

"Date representation in YYYY-MM-DD format."
scalar Date

"Month representation in XxxYYYY format."
scalar GqlMonth

"Long 64-bit integer."
scalar Long
╔═ [end of file] ═╗
