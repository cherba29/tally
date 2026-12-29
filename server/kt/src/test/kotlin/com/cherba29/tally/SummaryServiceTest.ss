╔═ closed accounts excluded ═╗
- statements:
  - __type: GqlStatement
    name: subcategory
    month: Mar2026
    isClosed: false
    isCovered: true
    isProjectedCovered: true
    hasProjectedTransfer: false
    startBalance:
      __type: GqlBalance
      amount: 200
      date: 2026-03-01
      type: CONFIRMED
    endBalance:
      __type: GqlBalance
      amount: 250
      date: 2026-04-01
      type: CONFIRMED
    change: 50
    percentChange: 25.0
    unaccounted: 50
  total:
    __type: GqlSummaryStatement
    name: internal
    month: Mar2026
    addSub: 0
    income: 0
    change: 50
    inFlows: 0
    outFlows: 0
    percentChange: 25.0
    annualizedPercentChange: 0.0
    totalPayments: 0
    totalTransfers: 0
    unaccounted: 50
    endBalance:
      __type: GqlBalance
      amount: 250
      date: 2026-04-01
      type: CONFIRMED
    startBalance:
      __type: GqlBalance
      amount: 200
      date: 2026-03-01
      type: CONFIRMED
  flows:
    nodes: []
    links: []

╔═ multiple months ═╗
- statements:
  - __type: GqlStatement
    name: test-account1
    month: Mar2026
    isClosed: false
    isCovered: true
    isProjectedCovered: true
    hasProjectedTransfer: false
    startBalance:
      __type: GqlBalance
      amount: 100
      date: 2026-03-01
      type: CONFIRMED
    endBalance:
      __type: GqlBalance
      amount: 0
      date: 2026-05-01
      type: PROJECTED
    inFlows: 75
    outFlows: -50
    income: 75
    totalPayments: -50
    change: -100
    addSub: 25
    percentChange: -100.0
    unaccounted: -125
  total:
    __type: GqlSummaryStatement
    name: internal
    month: Mar2026
    addSub: 25
    income: 75
    change: -100
    inFlows: 75
    outFlows: -50
    percentChange: -100.0
    annualizedPercentChange: 0.0
    totalPayments: -50
    totalTransfers: 0
    unaccounted: -125
    endBalance:
      __type: GqlBalance
      amount: 0
      date: 2026-05-01
      type: PROJECTED
    startBalance:
      __type: GqlBalance
      amount: 100
      date: 2026-03-01
      type: CONFIRMED
  flows:
    nodes:
    - id: src:john/external/test-account2
      label: test-account2
      accountPath: john/external/test-account2
      stage: SOURCE
      isExternal: true
      isSynthetic: false
      isGrouped: false
    - id: mid:john/internal/test-account1
      label: test-account1
      accountPath: john/internal/test-account1
      stage: ACCOUNT
      isExternal: false
      isSynthetic: false
      isGrouped: false
    - id: dst:john/external/test-account2
      label: test-account2
      accountPath: john/external/test-account2
      stage: TARGET
      isExternal: true
      isSynthetic: false
      isGrouped: false
    - id: dst:__retained__
      label: Retained
      accountPath: ""
      stage: TARGET
      isExternal: false
      isSynthetic: true
      isGrouped: false
    links:
    - source: src:john/external/test-account2
      target: mid:john/internal/test-account1
      amount: 75
      transactionCount: 1
    - source: mid:john/internal/test-account1
      target: dst:john/external/test-account2
      amount: 50
      transactionCount: 1
    - source: mid:john/internal/test-account1
      target: dst:__retained__
      amount: 25
      transactionCount: 0

╔═ multiple months null start month ═╗
- statements:
  - __type: GqlStatement
    name: test-account1
    month: Mar2026
    isClosed: false
    isCovered: true
    isProjectedCovered: true
    hasProjectedTransfer: false
    startBalance:
      __type: GqlBalance
      amount: 100
      date: 2026-03-01
      type: CONFIRMED
    endBalance:
      __type: GqlBalance
      amount: 150
      date: 2026-04-01
      type: CONFIRMED
    outFlows: -50
    totalPayments: -50
    change: 50
    addSub: -50
    percentChange: 50.0
    unaccounted: 100
  total:
    __type: GqlSummaryStatement
    name: internal
    month: Mar2026
    addSub: -50
    income: 0
    change: 50
    inFlows: 0
    outFlows: -50
    percentChange: 50.0
    annualizedPercentChange: 0.0
    totalPayments: -50
    totalTransfers: 0
    unaccounted: 100
    endBalance:
      __type: GqlBalance
      amount: 150
      date: 2026-04-01
      type: CONFIRMED
    startBalance:
      __type: GqlBalance
      amount: 100
      date: 2026-03-01
      type: CONFIRMED
  flows:
    nodes:
    - id: src:__drawdown__
      label: Drawdown
      accountPath: ""
      stage: SOURCE
      isExternal: false
      isSynthetic: true
      isGrouped: false
    - id: mid:john/internal/test-account1
      label: test-account1
      accountPath: john/internal/test-account1
      stage: ACCOUNT
      isExternal: false
      isSynthetic: false
      isGrouped: false
    - id: dst:john/external/test-account2
      label: test-account2
      accountPath: john/external/test-account2
      stage: TARGET
      isExternal: true
      isSynthetic: false
      isGrouped: false
    links:
    - source: src:__drawdown__
      target: mid:john/internal/test-account1
      amount: 50
      transactionCount: 0
    - source: mid:john/internal/test-account1
      target: dst:john/external/test-account2
      amount: 50
      transactionCount: 1

╔═ single ═╗
- statements:
  - __type: GqlStatement
    name: test-account1
    month: Mar2026
    isClosed: false
    isCovered: true
    isProjectedCovered: true
    hasProjectedTransfer: false
    startBalance:
      __type: GqlBalance
      amount: 100
      date: 2026-03-01
      type: CONFIRMED
    endBalance:
      __type: GqlBalance
      amount: 0
      date: 2026-04-01
      type: PROJECTED
    change: -100
    percentChange: -100.0
    unaccounted: -100
  total:
    __type: GqlSummaryStatement
    name: internal
    month: Mar2026
    addSub: 0
    income: 0
    change: -100
    inFlows: 0
    outFlows: 0
    percentChange: -100.0
    annualizedPercentChange: 0.0
    totalPayments: 0
    totalTransfers: 0
    unaccounted: -100
    endBalance:
      __type: GqlBalance
      amount: 0
      date: 2026-04-01
      type: PROJECTED
    startBalance:
      __type: GqlBalance
      amount: 100
      date: 2026-03-01
      type: CONFIRMED
  flows:
    nodes: []
    links: []

╔═ single with multiple transaction statement ═╗
- statements:
  - __type: GqlStatement
    name: test-account1
    month: Mar2026
    isClosed: false
    isCovered: true
    isProjectedCovered: true
    hasProjectedTransfer: false
    startBalance:
      __type: GqlBalance
      amount: 100
      date: 2026-03-01
      type: CONFIRMED
    endBalance:
      __type: GqlBalance
      amount: 0
      date: 2026-04-01
      type: PROJECTED
    outFlows: -50
    totalPayments: -50
    change: -100
    addSub: -50
    percentChange: -100.0
    unaccounted: -50
  total:
    __type: GqlSummaryStatement
    name: internal
    month: Mar2026
    addSub: -50
    income: 0
    change: -100
    inFlows: 0
    outFlows: -50
    percentChange: -100.0
    annualizedPercentChange: 0.0
    totalPayments: -50
    totalTransfers: 0
    unaccounted: -50
    endBalance:
      __type: GqlBalance
      amount: 0
      date: 2026-04-01
      type: PROJECTED
    startBalance:
      __type: GqlBalance
      amount: 100
      date: 2026-03-01
      type: CONFIRMED
  flows:
    nodes:
    - id: src:__drawdown__
      label: Drawdown
      accountPath: ""
      stage: SOURCE
      isExternal: false
      isSynthetic: true
      isGrouped: false
    - id: mid:john/internal/test-account1
      label: test-account1
      accountPath: john/internal/test-account1
      stage: ACCOUNT
      isExternal: false
      isSynthetic: false
      isGrouped: false
    - id: dst:john/external/test-account2
      label: test-account2
      accountPath: john/external/test-account2
      stage: TARGET
      isExternal: true
      isSynthetic: false
      isGrouped: false
    links:
    - source: src:__drawdown__
      target: mid:john/internal/test-account1
      amount: 50
      transactionCount: 0
    - source: mid:john/internal/test-account1
      target: dst:john/external/test-account2
      amount: 50
      transactionCount: 1

╔═ transfers summary multiple months ═╗
- months:
  - Mar2026
  - Feb2026
  data:
  - internalTransfers: 10
    externalTransfers: 20
    totalMonthTransfers: 30
    totalInternalTransfers: 110
    totalInternalTransfersPrct: 84.6
    totalInternalTransfersAnnualPrct: 642.35
    weightedInternalAge: 1.91
    totalExternalTransfers: 20
    totalExternalTransfersPrct: 15.4
    totalExternalTransfersAnnualPrct: 161.3
    weightedExternalAge: 1.0
    totalTransfers: 130
    totalAnnualPrct: 2229.81
    weightedAge: 1.77
    unaccounted: 0
  - internalTransfers: 100
    externalTransfers: 0
    totalMonthTransfers: 100
    totalInternalTransfers: 100
    totalInternalTransfersPrct: 100.0
    totalInternalTransfersAnnualPrct: 0.0
    weightedInternalAge: 1.0
    totalExternalTransfers: 0
    totalExternalTransfersPrct: 0.0
    totalExternalTransfersAnnualPrct: 0.0
    weightedExternalAge: 0.0
    totalTransfers: 100
    totalAnnualPrct: 0.0
    weightedAge: 1.0
    unaccounted: 0

╔═ with single transaction statement/for account ═╗
- months:
  - Mar2026
  data:
  - internalTransfers: -50
    externalTransfers: 0
    totalMonthTransfers: -50
    totalInternalTransfers: -50
    totalInternalTransfersPrct: 100.0
    totalInternalTransfersAnnualPrct: 0.0
    weightedInternalAge: 0.0
    totalExternalTransfers: 0
    totalExternalTransfersPrct: -0.0
    totalExternalTransfersAnnualPrct: 0.0
    weightedExternalAge: 0.0
    totalTransfers: -50
    totalAnnualPrct: 0.0
    weightedAge: -0.0
    unaccounted: 100

╔═ with single transaction statement/for summary ═╗
- months:
  - Mar2026
  data:
  - internalTransfers: 0
    externalTransfers: 0
    totalMonthTransfers: 0
    totalInternalTransfers: 0
    totalInternalTransfersPrct: 0.0
    totalInternalTransfersAnnualPrct: 0.0
    weightedInternalAge: 0.0
    totalExternalTransfers: 0
    totalExternalTransfersPrct: 0.0
    totalExternalTransfersAnnualPrct: 0.0
    weightedExternalAge: 0.0
    totalTransfers: 0
    totalAnnualPrct: 0.0
    weightedAge: 0.0
    unaccounted: 300

╔═ with transaction statement ═╗
- statements:
  - __type: GqlStatement
    name: test-account1
    month: Mar2026
    isClosed: false
    isCovered: true
    isProjectedCovered: true
    hasProjectedTransfer: false
    startBalance:
      __type: GqlBalance
      amount: 100
      date: 2026-03-01
      type: CONFIRMED
    endBalance:
      __type: GqlBalance
      amount: 0
      date: 2026-04-01
      type: PROJECTED
    outFlows: -50
    totalTransfers: -50
    change: -100
    addSub: -50
    percentChange: -100.0
    unaccounted: -50
  - __type: GqlStatement
    name: test-account2
    month: Mar2026
    isClosed: false
    isCovered: true
    isProjectedCovered: true
    hasProjectedTransfer: false
    startBalance:
      __type: GqlBalance
      amount: 200
      date: 2026-03-01
      type: CONFIRMED
    endBalance:
      __type: GqlBalance
      amount: 0
      date: 2026-04-01
      type: PROJECTED
    inFlows: 50
    totalTransfers: 50
    change: -200
    addSub: 50
    percentChange: -100.0
    unaccounted: -250
  total:
    __type: GqlSummaryStatement
    name: internal
    month: Mar2026
    addSub: 0
    income: 0
    change: -300
    inFlows: 50
    outFlows: -50
    percentChange: -100.0
    annualizedPercentChange: 0.0
    totalPayments: 0
    totalTransfers: 0
    unaccounted: -300
    endBalance:
      __type: GqlBalance
      amount: 0
      date: 2026-04-01
      type: PROJECTED
    startBalance:
      __type: GqlBalance
      amount: 300
      date: 2026-03-01
      type: CONFIRMED
  flows:
    nodes:
    - id: src:john/internal/test-account1
      label: test-account1
      accountPath: john/internal/test-account1
      stage: SOURCE
      isExternal: false
      isSynthetic: false
      isGrouped: false
    - id: src:__drawdown__
      label: Drawdown
      accountPath: ""
      stage: SOURCE
      isExternal: false
      isSynthetic: true
      isGrouped: false
    - id: mid:john/internal/test-account1
      label: test-account1
      accountPath: john/internal/test-account1
      stage: ACCOUNT
      isExternal: false
      isSynthetic: false
      isGrouped: false
    - id: mid:john/internal/test-account2
      label: test-account2
      accountPath: john/internal/test-account2
      stage: ACCOUNT
      isExternal: false
      isSynthetic: false
      isGrouped: false
    - id: dst:john/internal/test-account2
      label: test-account2
      accountPath: john/internal/test-account2
      stage: TARGET
      isExternal: false
      isSynthetic: false
      isGrouped: false
    - id: dst:__retained__
      label: Retained
      accountPath: ""
      stage: TARGET
      isExternal: false
      isSynthetic: true
      isGrouped: false
    links:
    - source: src:__drawdown__
      target: mid:john/internal/test-account1
      amount: 50
      transactionCount: 0
    - source: src:john/internal/test-account1
      target: mid:john/internal/test-account2
      amount: 50
      transactionCount: 1
    - source: mid:john/internal/test-account1
      target: dst:john/internal/test-account2
      amount: 50
      transactionCount: 1
    - source: mid:john/internal/test-account2
      target: dst:__retained__
      amount: 50
      transactionCount: 0

╔═ [end of file] ═╗
