export type Maybe<T> = T | null;
export type InputMaybe<T> = Maybe<T>;
export type Exact<T extends { [key: string]: unknown }> = { [K in keyof T]: T[K] };
export type MakeOptional<T, K extends keyof T> = Omit<T, K> & { [SubKey in K]?: Maybe<T[SubKey]> };
export type MakeMaybe<T, K extends keyof T> = Omit<T, K> & { [SubKey in K]: Maybe<T[SubKey]> };
export type MakeEmpty<T extends { [key: string]: unknown }, K extends keyof T> = { [_ in K]?: never };
export type Incremental<T> = T | { [P in keyof T]?: P extends ' $fragmentName' | '__typename' ? T[P] : never };
/** All built-in and custom scalars, mapped to their actual values */
export type Scalars = {
  ID: { input: string; output: string; }
  String: { input: string; output: string; }
  Boolean: { input: boolean; output: boolean; }
  Int: { input: number; output: number; }
  Float: { input: number; output: number; }
  Date: { input: string; output: string; }
  GqlMonth: { input: string; output: string; }
  Long: { input: number; output: number; }
};

export type GqlAccount = {
  __typename?: 'GqlAccount';
  address: Scalars['String']['output'];
  /** Month when account was closed. If not set means account is still open. */
  closedOn?: Maybe<Scalars['GqlMonth']['output']>;
  /** Long description for the account. */
  description: Scalars['String']['output'];
  external: Scalars['Boolean']['output'];
  /** Account id/name. */
  name: Scalars['String']['output'];
  /** Account number. Can be null or unknown for external or proxy accounts. */
  number?: Maybe<Scalars['String']['output']>;
  /** Month when account was open. Can be unknown. */
  openedOn?: Maybe<Scalars['GqlMonth']['output']>;
  /** List of owner ids for this account. */
  owners: Array<Scalars['String']['output']>;
  password: Scalars['String']['output'];
  /** Replacement for type, so that accounts are grouped. */
  path: Array<Scalars['String']['output']>;
  phone: Scalars['String']['output'];
  /** Day of the month when usually statement for this account close. */
  statementCloseDay?: Maybe<Scalars['String']['output']>;
  summary: Scalars['Boolean']['output'];
  url: Scalars['String']['output'];
  userName: Scalars['String']['output'];
};

export type GqlBalance = {
  __typename?: 'GqlBalance';
  amount: Scalars['Long']['output'];
  date: Scalars['Date']['output'];
  desc: Scalars['String']['output'];
  type: Scalars['String']['output'];
};

/** 3-column boundary flow graph showing inflows, summary accounts, and outflows. */
export type GqlFlowGraph = {
  __typename?: 'GqlFlowGraph';
  links: Array<GqlFlowLink>;
  nodes: Array<GqlFlowNode>;
};

/** Directed flow link between two nodes in the account flow graph. */
export type GqlFlowLink = {
  __typename?: 'GqlFlowLink';
  amount: Scalars['Long']['output'];
  source: Scalars['String']['output'];
  target: Scalars['String']['output'];
  transactionCount: Scalars['Int']['output'];
};

/** Node in the 3-column account flow graph (SOURCE -> ACCOUNT -> TARGET). */
export type GqlFlowNode = {
  __typename?: 'GqlFlowNode';
  accountPath: Scalars['String']['output'];
  id: Scalars['String']['output'];
  isExternal: Scalars['Boolean']['output'];
  isGrouped: Scalars['Boolean']['output'];
  isSynthetic: Scalars['Boolean']['output'];
  label: Scalars['String']['output'];
  /** Flow column stage: SOURCE, ACCOUNT, or TARGET. */
  stage: Scalars['String']['output'];
};

/** Sum of transfers for given month for given account or summary. */
export type GqlMonthTransferSummary = {
  __typename?: 'GqlMonthTransferSummary';
  /** Sum of transfers from external accounts for this month. */
  externalTransfers: Scalars['Long']['output'];
  /** Sum of transfers from internal accounts for this month. */
  internalTransfers: Scalars['Long']['output'];
  /** Total annualized rate of return. */
  totalAnnualPrct: Scalars['Float']['output'];
  /** Sum of all previous and current transfers from external accounts for this month. */
  totalExternalTransfers: Scalars['Long']['output'];
  /** Total external transfer as annualized rate of internal transfers. */
  totalExternalTransfersAnnualPrct: Scalars['Float']['output'];
  /** Total external transfer as percentage of all transfers. */
  totalExternalTransfersPrct: Scalars['Float']['output'];
  /** Sum of all previous and current transfers from internal accounts for this month. */
  totalInternalTransfers: Scalars['Long']['output'];
  /** Total internal transfer as annualized rate of external transfers. */
  totalInternalTransfersAnnualPrct: Scalars['Float']['output'];
  /** Total internal transfer as percentage of all transfers. */
  totalInternalTransfersPrct: Scalars['Float']['output'];
  /** Sum of internal and external transfers. */
  totalMonthTransfers: Scalars['Long']['output'];
  /** Running total of all transfers including previous months. */
  totalTransfers: Scalars['Long']['output'];
  /** Difference between recorded balance and running totalTransfers. */
  unaccounted: Scalars['Long']['output'];
  /** Weighted age of the deposited amounts. */
  weightedAge: Scalars['Float']['output'];
  /** Weighted age of external gains. */
  weightedExternalAge: Scalars['Float']['output'];
  /** Weighted age of internal deposits. */
  weightedInternalAge: Scalars['Float']['output'];
};

/** Detected group of similar recurring transactions with summary statistics. */
export type GqlRecurringGroup = {
  __typename?: 'GqlRecurringGroup';
  averageAmount: Scalars['Long']['output'];
  cadence: Scalars['String']['output'];
  id: Scalars['String']['output'];
  isFixedAmount: Scalars['Boolean']['output'];
  label: Scalars['String']['output'];
  maxAmount: Scalars['Long']['output'];
  minAmount: Scalars['Long']['output'];
  occurrenceCount: Scalars['Int']['output'];
  totalAmount: Scalars['Long']['output'];
  transactions: Array<GqlRecurringTransaction>;
  typicalDayOfMonth?: Maybe<Scalars['Int']['output']>;
};

/** Single occurrence within a detected recurring transaction series. */
export type GqlRecurringTransaction = {
  __typename?: 'GqlRecurringTransaction';
  balance: GqlBalance;
  counterpartyAccountName: Scalars['String']['output'];
  description: Scalars['String']['output'];
  fromAccountName: Scalars['String']['output'];
  fromAccountPath: Scalars['String']['output'];
  isCurrentAccount: Scalars['Boolean']['output'];
  isExpense: Scalars['Boolean']['output'];
  isIncome: Scalars['Boolean']['output'];
  month: Scalars['GqlMonth']['output'];
  toAccountName: Scalars['String']['output'];
  toAccountPath: Scalars['String']['output'];
};

export type GqlStatement = {
  __typename?: 'GqlStatement';
  addSub: Scalars['Long']['output'];
  annualizedPercentChange: Scalars['Float']['output'];
  change: Scalars['Long']['output'];
  endBalance?: Maybe<GqlBalance>;
  hasProjectedTransfer: Scalars['Boolean']['output'];
  inFlows: Scalars['Long']['output'];
  income: Scalars['Long']['output'];
  isClosed: Scalars['Boolean']['output'];
  isCovered: Scalars['Boolean']['output'];
  isProjectedCovered: Scalars['Boolean']['output'];
  month: Scalars['GqlMonth']['output'];
  name: Scalars['String']['output'];
  outFlows: Scalars['Long']['output'];
  percentChange: Scalars['Float']['output'];
  startBalance?: Maybe<GqlBalance>;
  totalPayments: Scalars['Long']['output'];
  totalTransfers: Scalars['Long']['output'];
  transactions: Array<GqlTransaction>;
  unaccounted: Scalars['Long']['output'];
};

export type GqlSummaryData = {
  __typename?: 'GqlSummaryData';
  flows: GqlFlowGraph;
  statements: Array<GqlStatement>;
  total: GqlSummaryStatement;
};

export type GqlSummaryStatement = {
  __typename?: 'GqlSummaryStatement';
  addSub: Scalars['Long']['output'];
  annualizedPercentChange: Scalars['Float']['output'];
  change: Scalars['Long']['output'];
  endBalance?: Maybe<GqlBalance>;
  inFlows: Scalars['Long']['output'];
  income: Scalars['Long']['output'];
  month: Scalars['GqlMonth']['output'];
  name: Scalars['String']['output'];
  outFlows: Scalars['Long']['output'];
  percentChange: Scalars['Float']['output'];
  startBalance?: Maybe<GqlBalance>;
  totalPayments: Scalars['Long']['output'];
  totalTransfers: Scalars['Long']['output'];
  unaccounted: Scalars['Long']['output'];
};

export type GqlTable = {
  __typename?: 'GqlTable';
  currentOwner: Scalars['String']['output'];
  /** Completeness percentage (0.0 to 100.0) for each month in months. */
  monthCompleteness?: Array<Scalars['Float']['output']>;
  months: Array<Scalars['GqlMonth']['output']>;
  owners: Array<Scalars['String']['output']>;
  rows: Array<GqlTableRow>;
};

export type GqlTableCell = {
  __typename?: 'GqlTableCell';
  addSub: Scalars['Long']['output'];
  annualizedPercentChange: Scalars['Float']['output'];
  balance?: Maybe<Scalars['Long']['output']>;
  balanced: Scalars['Boolean']['output'];
  hasProjectedTransfer: Scalars['Boolean']['output'];
  isClosed: Scalars['Boolean']['output'];
  isCovered: Scalars['Boolean']['output'];
  isProjected: Scalars['Boolean']['output'];
  isProjectedCovered: Scalars['Boolean']['output'];
  month: Scalars['GqlMonth']['output'];
  percentChange: Scalars['Float']['output'];
  unaccounted?: Maybe<Scalars['Long']['output']>;
};

export type GqlTableRow = {
  __typename?: 'GqlTableRow';
  /** Summary rows don't have an account. */
  account?: Maybe<GqlAccount>;
  cells: Array<GqlTableCell>;
  id: Scalars['String']['output'];
  indent: Scalars['Int']['output'];
  /** Summary rows of inactive accounts is also inactive. */
  isInactive: Scalars['Boolean']['output'];
  isNormal: Scalars['Boolean']['output'];
  isSpace: Scalars['Boolean']['output'];
  isTotal: Scalars['Boolean']['output'];
  title: Scalars['String']['output'];
};

export type GqlTransaction = {
  __typename?: 'GqlTransaction';
  balance: GqlBalance;
  balanceFromStart: Scalars['Long']['output'];
  description: Scalars['String']['output'];
  isExpense: Scalars['Boolean']['output'];
  isIncome: Scalars['Boolean']['output'];
  recurringCadence?: Maybe<Scalars['String']['output']>;
  recurringCount?: Maybe<Scalars['Int']['output']>;
  recurringGroupId?: Maybe<Scalars['String']['output']>;
  toAccountName: Scalars['String']['output'];
};

/** Return payload for transfersSummary query. */
export type GqlTransfersSummary = {
  __typename?: 'GqlTransfersSummary';
  /** For each of the months internal/external summary of transfers. */
  data: Array<GqlMonthTransferSummary>;
  /** List of months this summary covers, sorted descending order. */
  months: Array<Scalars['GqlMonth']['output']>;
};

export type Query = {
  __typename?: 'Query';
  /** Returns details and all occurrences for a recurring transaction group. */
  recurringTransactions: GqlRecurringGroup;
  /** Returns a monthly statement for given account. */
  statement: GqlStatement;
  /** Generates delta summary table between two months. */
  summary: GqlSummaryData;
  /** Generates full tally table in given month range. */
  table: GqlTable;
  /** Generates sum of internal/external transfers for each month. */
  transfersSummary: GqlTransfersSummary;
};


export type QueryRecurringTransactionsArgs = {
  accountPath?: InputMaybe<Scalars['String']['input']>;
  groupId: Scalars['String']['input'];
};


export type QueryStatementArgs = {
  accountPath: Scalars['String']['input'];
  month: Scalars['GqlMonth']['input'];
};


export type QuerySummaryArgs = {
  accountPath: Scalars['String']['input'];
  endMonth: Scalars['GqlMonth']['input'];
  startMonth?: InputMaybe<Scalars['GqlMonth']['input']>;
};


export type QueryTableArgs = {
  endMonth: Scalars['GqlMonth']['input'];
  owner?: InputMaybe<Scalars['String']['input']>;
  startMonth: Scalars['GqlMonth']['input'];
};


export type QueryTransfersSummaryArgs = {
  accountPath: Scalars['String']['input'];
  endMonth: Scalars['GqlMonth']['input'];
  startMonth?: InputMaybe<Scalars['GqlMonth']['input']>;
};
