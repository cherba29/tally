import {expect} from '../test-utils';
import {type GqlFlowGraph} from '../gql_types';
import {
  formatCompactDollars,
  nodeColor,
  prepareSankeyGraph,
  renderBalanceFlowSankey,
  SANKEY_COLORS,
  type SankeyFocusInfo,
} from './balance-flow-sankey';

function makeSampleFlowGraph(): GqlFlowGraph {
  return {
    nodes: [
      {
        id: 'src:alex/external/payroll',
        label: 'payroll',
        accountPath: 'alex/external/payroll',
        stage: 'SOURCE',
        isExternal: true,
        isSynthetic: false,
        isGrouped: false,
      },
      {
        id: 'src:alex/internal/checking',
        label: 'checking',
        accountPath: 'alex/internal/checking',
        stage: 'SOURCE',
        isExternal: false,
        isSynthetic: false,
        isGrouped: false,
      },
      {
        id: 'src:__drawdown__',
        label: 'Drawdown',
        accountPath: '',
        stage: 'SOURCE',
        isExternal: false,
        isSynthetic: true,
        isGrouped: false,
      },
      {
        id: 'mid:alex/internal/checking',
        label: 'checking',
        accountPath: 'alex/internal/checking',
        stage: 'ACCOUNT',
        isExternal: false,
        isSynthetic: false,
        isGrouped: false,
      },
      {
        id: 'mid:alex/internal/credit-card',
        label: 'credit-card',
        accountPath: 'alex/internal/credit-card',
        stage: 'ACCOUNT',
        isExternal: false,
        isSynthetic: false,
        isGrouped: false,
      },
      {
        id: 'mid:alex/internal/savings',
        label: 'savings',
        accountPath: 'alex/internal/savings',
        stage: 'ACCOUNT',
        isExternal: false,
        isSynthetic: false,
        isGrouped: false,
      },
      {
        id: 'dst:alex/external/food',
        label: 'food',
        accountPath: 'alex/external/food',
        stage: 'TARGET',
        isExternal: true,
        isSynthetic: false,
        isGrouped: true,
      },
      {
        id: 'dst:alex/internal/credit-card',
        label: 'credit-card',
        accountPath: 'alex/internal/credit-card',
        stage: 'TARGET',
        isExternal: false,
        isSynthetic: false,
        isGrouped: false,
      },
      {
        id: 'dst:__retained__',
        label: 'Retained',
        accountPath: '',
        stage: 'TARGET',
        isExternal: false,
        isSynthetic: true,
        isGrouped: false,
      },
    ],
    links: [
      {
        source: 'src:alex/external/payroll',
        target: 'mid:alex/internal/checking',
        amount: 500_000,
        transactionCount: 2,
      },
      {
        source: 'src:alex/internal/checking',
        target: 'mid:alex/internal/credit-card',
        amount: 100_000,
        transactionCount: 1,
      },
      {
        source: 'src:__drawdown__',
        target: 'mid:alex/internal/savings',
        amount: 50_000,
        transactionCount: 0,
      },
      {
        source: 'mid:alex/internal/checking',
        target: 'dst:alex/internal/credit-card',
        amount: 100_000,
        transactionCount: 1,
      },
      {
        source: 'mid:alex/internal/checking',
        target: 'dst:alex/external/food',
        amount: 150_000,
        transactionCount: 4,
      },
      {
        source: 'mid:alex/internal/checking',
        target: 'dst:__retained__',
        amount: 250_000,
        transactionCount: 0,
      },
      {
        source: 'mid:alex/internal/credit-card',
        target: 'dst:alex/external/food',
        amount: 100_000,
        transactionCount: 3,
      },
      {
        source: 'mid:alex/internal/savings',
        target: 'dst:alex/external/food',
        amount: 50_000,
        transactionCount: 1,
      },
    ],
  };
}

describe('balance-flow-sankey', () => {
  it('formats compact dollar labels and selects semantic stage colors', () => {
    expect(formatCompactDollars(500)).to.equal('$500.00');
    expect(formatCompactDollars(2500)).to.equal('$2,500');
    expect(formatCompactDollars(15_500)).to.equal('$15.5k');
    expect(formatCompactDollars(2_000_000)).to.equal('$2M');
    expect(formatCompactDollars(-12_000)).to.equal('-$12k');

    expect(nodeColor({stage: 'SOURCE', isExternal: true, isSynthetic: false})).to.equal(
      SANKEY_COLORS.sourceExternal
    );
    expect(nodeColor({stage: 'SOURCE', isExternal: false, isSynthetic: false})).to.equal(
      SANKEY_COLORS.sourceInternal
    );
    expect(nodeColor({stage: 'SOURCE', isExternal: false, isSynthetic: true})).to.equal(
      SANKEY_COLORS.sourceSynthetic
    );
    expect(nodeColor({stage: 'ACCOUNT', isExternal: false, isSynthetic: false})).to.equal(
      SANKEY_COLORS.account
    );
    expect(nodeColor({stage: 'TARGET', isExternal: true, isSynthetic: false})).to.equal(
      SANKEY_COLORS.targetExternal
    );
    expect(nodeColor({stage: 'TARGET', isExternal: false, isSynthetic: false})).to.equal(
      SANKEY_COLORS.targetInternal
    );
    expect(nodeColor({stage: 'TARGET', isExternal: false, isSynthetic: true})).to.equal(
      SANKEY_COLORS.targetSynthetic
    );
  });

  it('returns null from prepareSankeyGraph and renderBalanceFlowSankey for empty or invalid graphs', () => {
    expect(prepareSankeyGraph(null)).to.equal(null);
    expect(prepareSankeyGraph({nodes: [], links: []})).to.equal(null);
    expect(
      prepareSankeyGraph({
        nodes: [
          {
            id: 'a',
            label: 'a',
            accountPath: 'a',
            stage: 'ACCOUNT',
            isExternal: false,
            isSynthetic: false,
            isGrouped: false,
          },
        ],
        links: [{source: 'a', target: 'missing', amount: 100, transactionCount: 1}],
      })
    ).to.equal(null);
    expect(renderBalanceFlowSankey({nodes: [], links: []})).to.equal(null);
  });

  it('renders 3-column Sankey SVG with strict column alignment and gradients', () => {
    const graph = makeSampleFlowGraph();
    const focusLog: SankeyFocusInfo[] = [];
    const rendered = renderBalanceFlowSankey(graph, {
      onFocusInfo: (info) => focusLog.push(info),
    })!;

    expect(rendered).not.to.equal(null);
    const {svg} = rendered;
    expect(svg.querySelectorAll('.sankey-node').length).to.equal(9);
    expect(svg.querySelectorAll('.sankey-link').length).to.equal(8);
    expect(svg.querySelectorAll('defs linearGradient').length).to.equal(8);

    // Column alignment: SOURCE x < ACCOUNT x < TARGET x
    const srcX = Number(svg.querySelector('.sankey-node.stage-source rect')!.getAttribute('x'));
    const acctX = Number(svg.querySelector('.sankey-node.stage-account rect')!.getAttribute('x'));
    const dstX = Number(svg.querySelector('.sankey-node.stage-target rect')!.getAttribute('x'));
    expect(srcX).to.be.lessThan(acctX);
    expect(acctX).to.be.lessThan(dstX);

    // Initial summary readout emitted
    expect(focusLog.length).to.equal(1);
    expect(focusLog[0]!.kind).to.equal('summary');
    expect(focusLog[0]!.amount).to.equal(6500);
  });

  it('highlights connected flows on node/link hover and emits onHoverAccount', () => {
    const graph = makeSampleFlowGraph();
    const focusLog: SankeyFocusInfo[] = [];
    const hoveredAccounts: Array<string | null> = [];
    const rendered = renderBalanceFlowSankey(graph, {
      onFocusInfo: (info) => focusLog.push(info),
      onHoverAccount: (acct) => hoveredAccounts.push(acct),
    })!;
    const {svg} = rendered;

    // Hover middle ACCOUNT node (checking)
    const checkingNode = svg.querySelector('.sankey-node[data-account-name="checking"]')!;
    checkingNode.dispatchEvent(new MouseEvent('mouseenter', {bubbles: false}));
    expect(hoveredAccounts[hoveredAccounts.length - 1]).to.equal('checking');
    expect(focusLog[focusLog.length - 1]!.title).to.equal('checking');
    expect(focusLog[focusLog.length - 1]!.subtitle).to.include('Retained $2,500.00');
    // Unrelated savings node should be dimmed
    const savingsNode = svg.querySelector('.sankey-node[data-account-name="savings"]')!;
    expect(savingsNode.getAttribute('opacity')).to.equal('0.25');

    checkingNode.dispatchEvent(new MouseEvent('mouseleave', {bubbles: false}));
    expect(hoveredAccounts[hoveredAccounts.length - 1]).to.equal(null);
    expect(savingsNode.getAttribute('opacity')).to.equal('1');

    // Hover synthetic SOURCE node (Drawdown)
    const drawdownNode = svg.querySelector('.sankey-node[data-node-id="src:__drawdown__"]')!;
    drawdownNode.dispatchEvent(new MouseEvent('mouseenter', {bubbles: false}));
    expect(hoveredAccounts[hoveredAccounts.length - 1]).to.equal(null);
    expect(focusLog[focusLog.length - 1]!.subtitle).to.equal('Synthetic balance');
    drawdownNode.dispatchEvent(new MouseEvent('mouseleave', {bubbles: false}));

    // Hover grouped TARGET node (food)
    const foodNode = svg.querySelector('.sankey-node[data-node-id="dst:alex/external/food"]')!;
    foodNode.dispatchEvent(new MouseEvent('mouseenter', {bubbles: false}));
    expect(focusLog[focusLog.length - 1]!.subtitle).to.include('Destination group');
    foodNode.dispatchEvent(new MouseEvent('mouseleave', {bubbles: false}));

    // Hover a ribbon (payroll -> checking)
    const firstLink = svg.querySelector('.sankey-link')!;
    firstLink.dispatchEvent(new MouseEvent('mouseenter', {bubbles: false}));
    expect(hoveredAccounts[hoveredAccounts.length - 1]).to.equal('checking');
    expect(focusLog[focusLog.length - 1]!.kind).to.equal('link');
    expect(focusLog[focusLog.length - 1]!.title).to.equal('payroll → checking');
    expect(focusLog[focusLog.length - 1]!.subtitle).to.equal('2 transactions');
    firstLink.dispatchEvent(new MouseEvent('mouseleave', {bubbles: false}));
    expect(hoveredAccounts[hoveredAccounts.length - 1]).to.equal(null);
  });

  it('supports external focusAccount without triggering onHoverAccount', () => {
    const graph = makeSampleFlowGraph();
    const focusLog: SankeyFocusInfo[] = [];
    const hoveredAccounts: Array<string | null> = [];
    const {svg, focusAccount} = renderBalanceFlowSankey(graph, {
      onFocusInfo: (info) => focusLog.push(info),
      onHoverAccount: (acct) => hoveredAccounts.push(acct),
    })!;

    // Focus by full path (savings has Drawdown)
    focusAccount('alex/internal/savings');
    expect(hoveredAccounts).to.deep.equal([]);
    expect(focusLog[focusLog.length - 1]!.title).to.equal('savings');
    expect(focusLog[focusLog.length - 1]!.subtitle).to.include('Drawdown $500.00');
    expect(
      svg.querySelector('.sankey-node[data-account-name="checking"]')!.getAttribute('opacity')
    ).to.equal('0.25');

    // Focus balanced account (credit-card: In $1,000, Out $1,000 -> Balanced)
    focusAccount('credit-card');
    expect(focusLog[focusLog.length - 1]!.subtitle).to.include('Balanced');

    // Unknown account resets cleanly to summary; null resets to summary
    focusAccount('nonexistent');
    expect(focusLog[focusLog.length - 1]!.kind).to.equal('summary');
    focusAccount('checking');
    focusAccount(null);
    expect(focusLog[focusLog.length - 1]!.kind).to.equal('summary');
    expect(hoveredAccounts).to.deep.equal([]);
  });
});
