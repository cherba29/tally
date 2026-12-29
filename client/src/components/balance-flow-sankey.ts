import {create} from 'd3';
import {
  sankey,
  sankeyLinkHorizontal,
  type SankeyGraph,
  type SankeyLink,
  type SankeyNode,
} from 'd3-sankey';
import {type GqlFlowGraph, type GqlFlowLink, type GqlFlowNode} from '../gql_types';
import {formatDollars} from './transfers-growth-chart';

export type FlowStage = 'SOURCE' | 'ACCOUNT' | 'TARGET';

export interface SankeyFocusInfo {
  kind: 'summary' | 'node' | 'link';
  title: string;
  subtitle: string;
  amount: number;
  inflow?: number;
  outflow?: number;
  transactionCount?: number;
}

export interface BalanceFlowSankeyOptions {
  /** Called whenever the focused readout summary changes (init, hover, external focus, or reset). */
  onFocusInfo?: (info: SankeyFocusInfo) => void;
  /** Called only on direct pointer hover over an ACCOUNT node/link (`null` on leave or non-account). */
  onHoverAccount?: (accountName: string | null) => void;
}

export interface RenderedSankeyChart {
  svg: SVGSVGElement;
  /** Highlights a middle-column account node and its connected flows, or resets to idle when null. */
  focusAccount: (accountName: string | null) => void;
}

interface SankeyNodeExtra {
  id: string;
  label: string;
  accountPath: string;
  stage: FlowStage;
  isExternal: boolean;
  isSynthetic: boolean;
  isGrouped: boolean;
  /** Actual non-synthetic inflow total in dollars (for ACCOUNT nodes). */
  realInflow: number;
  /** Actual non-synthetic outflow total in dollars (for ACCOUNT nodes). */
  realOutflow: number;
}

interface SankeyLinkExtra {
  amountDollars: number;
  transactionCount: number;
  isSynthetic: boolean;
}

type LayoutNode = SankeyNode<SankeyNodeExtra, SankeyLinkExtra>;
type LayoutLink = SankeyLink<SankeyNodeExtra, SankeyLinkExtra>;

export const SANKEY_COLORS = {
  sourceExternal: '#2da44e',
  sourceInternal: '#54aeff',
  sourceSynthetic: '#d1242f',
  account: '#1f6feb',
  targetExternal: '#e38b29',
  targetInternal: '#54aeff',
  targetSynthetic: '#0e8a70',
} as const;

let nextGradientScopeId = 1;

function normalizeStage(stage: string): FlowStage {
  if (stage === 'SOURCE' || stage === 'ACCOUNT' || stage === 'TARGET') {
    return stage;
  }
  return 'ACCOUNT';
}

export function nodeColor(
  node: Pick<SankeyNodeExtra, 'stage' | 'isExternal' | 'isSynthetic'>
): string {
  if (node.stage === 'SOURCE') {
    if (node.isSynthetic) return SANKEY_COLORS.sourceSynthetic;
    return node.isExternal ? SANKEY_COLORS.sourceExternal : SANKEY_COLORS.sourceInternal;
  }
  if (node.stage === 'TARGET') {
    if (node.isSynthetic) return SANKEY_COLORS.targetSynthetic;
    return node.isExternal ? SANKEY_COLORS.targetExternal : SANKEY_COLORS.targetInternal;
  }
  return SANKEY_COLORS.account;
}

export function formatCompactDollars(dollars: number): string {
  const abs = Math.abs(dollars);
  const sign = dollars < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    return `${sign}$${(abs / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (abs >= 10_000) {
    return `${sign}$${(abs / 1_000).toFixed(1).replace(/\.0$/, '')}k`;
  }
  if (abs >= 1_000) {
    return `${sign}$${Math.round(abs).toLocaleString('en-US')}`;
  }
  return formatDollars(dollars);
}

function truncateLabel(label: string, maxChars = 22): string {
  if (label.length <= maxChars) return label;
  return `${label.slice(0, maxChars - 1)}…`;
}

/**
 * Prepares a validated, cloned graph ready for `d3-sankey` layout, converting
 * amounts from cents to dollars and computing real (non-synthetic) inflow/outflow
 * totals per middle-column account. Returns null if no positive-amount links exist.
 */
export function prepareSankeyGraph(
  flowGraph: GqlFlowGraph | null | undefined
): SankeyGraph<SankeyNodeExtra, SankeyLinkExtra> | null {
  if (!flowGraph || flowGraph.nodes.length === 0 || flowGraph.links.length === 0) {
    return null;
  }

  const nodeMap = new Map<string, GqlFlowNode>();
  for (const n of flowGraph.nodes) {
    nodeMap.set(n.id, n);
  }

  const validLinks: GqlFlowLink[] = flowGraph.links.filter(
    (l) => l.amount > 0 && nodeMap.has(l.source) && nodeMap.has(l.target) && l.source !== l.target
  );
  if (validLinks.length === 0) {
    return null;
  }

  const referencedIds = new Set<string>();
  const realInflowById = new Map<string, number>();
  const realOutflowById = new Map<string, number>();

  for (const link of validLinks) {
    referencedIds.add(link.source);
    referencedIds.add(link.target);
    const srcNode = nodeMap.get(link.source)!;
    const dstNode = nodeMap.get(link.target)!;
    const dollars = link.amount / 100;
    if (!srcNode.isSynthetic && dstNode.stage === 'ACCOUNT') {
      realInflowById.set(dstNode.id, (realInflowById.get(dstNode.id) ?? 0) + dollars);
    }
    if (!dstNode.isSynthetic && srcNode.stage === 'ACCOUNT') {
      realOutflowById.set(srcNode.id, (realOutflowById.get(srcNode.id) ?? 0) + dollars);
    }
  }

  const nodes: LayoutNode[] = flowGraph.nodes
    .filter((n) => referencedIds.has(n.id))
    .map((n) => ({
      id: n.id,
      label: n.label,
      accountPath: n.accountPath,
      stage: normalizeStage(n.stage),
      isExternal: n.isExternal,
      isSynthetic: n.isSynthetic,
      isGrouped: n.isGrouped,
      realInflow: realInflowById.get(n.id) ?? 0,
      realOutflow: realOutflowById.get(n.id) ?? 0,
    }));

  const links: LayoutLink[] = validLinks.map((l) => {
    const src = nodeMap.get(l.source)!;
    const dst = nodeMap.get(l.target)!;
    const amountDollars = l.amount / 100;
    return {
      source: l.source,
      target: l.target,
      value: amountDollars,
      amountDollars,
      transactionCount: l.transactionCount,
      isSynthetic: src.isSynthetic || dst.isSynthetic,
    };
  });

  return {nodes, links};
}

/**
 * Renders a 3-column D3 Sankey diagram (`SOURCE -> ACCOUNT -> TARGET`) and returns
 * the SVG element along with a `focusAccount` handle for external table synchronization.
 */
export function renderBalanceFlowSankey(
  flowGraph: GqlFlowGraph | null | undefined,
  options: BalanceFlowSankeyOptions = {}
): RenderedSankeyChart | null {
  const prepared = prepareSankeyGraph(flowGraph);
  if (!prepared) {
    return null;
  }

  const sourceCount = prepared.nodes.filter((n) => n.stage === 'SOURCE').length;
  const accountCount = prepared.nodes.filter((n) => n.stage === 'ACCOUNT').length;
  const targetCount = prepared.nodes.filter((n) => n.stage === 'TARGET').length;
  const maxColCount = Math.max(sourceCount, accountCount, targetCount);

  const width = 840;
  const marginTop = 24;
  const marginBottom = 10;
  const marginLeft = 8;
  const marginRight = 8;
  const nodePad = maxColCount > 12 ? 8 : 11;
  const height = Math.max(210, Math.min(440, maxColCount * 24 + marginTop + marginBottom + 24));

  const layout = sankey<SankeyNodeExtra, SankeyLinkExtra>()
    .nodeId((d) => d.id)
    .nodeAlign((node) => (node.stage === 'SOURCE' ? 0 : node.stage === 'ACCOUNT' ? 1 : 2))
    .nodeWidth(14)
    .nodePadding(nodePad)
    .nodeSort(null)
    .extent([
      [marginLeft, marginTop],
      [width - marginRight, height - marginBottom],
    ]);

  const {nodes, links} = layout(prepared);

  const totalVolume = nodes
    .filter((n) => n.stage === 'ACCOUNT')
    .reduce((sum, n) => sum + (n.value ?? 0), 0);

  const defaultSummary: SankeyFocusInfo = {
    kind: 'summary',
    title: 'Flow Summary',
    subtitle: `${sourceCount} source${sourceCount === 1 ? '' : 's'} · ${accountCount} account${accountCount === 1 ? '' : 's'} · ${targetCount} destination${targetCount === 1 ? '' : 's'}`,
    amount: totalVolume,
  };

  const scopeId = nextGradientScopeId++;
  const svg = create('svg')
    .attr('class', 'sankey-svg')
    .attr('width', width)
    .attr('height', height)
    .attr('viewBox', [0, 0, width, height])
    .attr('style', 'max-width: 100%; height: auto; display: block; font-family: sans-serif;');

  // Column stage headers
  const headerGroup = svg
    .append('g')
    .attr('class', 'sankey-headers')
    .attr('font-size', 10)
    .attr('font-weight', '600')
    .attr('fill', '#57606a');

  headerGroup
    .append('text')
    .attr('x', marginLeft)
    .attr('y', 14)
    .attr('text-anchor', 'start')
    .text('Sources (Inflows)');

  headerGroup
    .append('text')
    .attr('x', width / 2)
    .attr('y', 14)
    .attr('text-anchor', 'middle')
    .text('Accounts');

  headerGroup
    .append('text')
    .attr('x', width - marginRight)
    .attr('y', 14)
    .attr('text-anchor', 'end')
    .text('Destinations (Outflows)');

  // Ribbon gradient definitions (unique IDs per SVG instance for Shadow DOM safety)
  const defs = svg.append('defs');
  links.forEach((link, idx) => {
    const src = link.source as LayoutNode;
    const dst = link.target as LayoutNode;
    const grad = defs
      .append('linearGradient')
      .attr('id', `sankey-${scopeId}-link-${idx}`)
      .attr('gradientUnits', 'userSpaceOnUse')
      .attr('x1', src.x1 ?? 0)
      .attr('x2', dst.x0 ?? width);

    grad.append('stop').attr('offset', '0%').attr('stop-color', nodeColor(src));
    grad.append('stop').attr('offset', '100%').attr('stop-color', nodeColor(dst));
  });

  const linkPathGen = sankeyLinkHorizontal<SankeyNodeExtra, SankeyLinkExtra>();

  const linkSel = svg
    .append('g')
    .attr('class', 'sankey-links')
    .attr('fill', 'none')
    .selectAll('path')
    .data(links)
    .join('path')
    .attr('class', (d) => `sankey-link${d.isSynthetic ? ' synthetic' : ''}`)
    .attr('d', (d) => linkPathGen(d) ?? '')
    .attr('stroke', (_d, idx) => `url(#sankey-${scopeId}-link-${idx})`)
    .attr('stroke-width', (d) => Math.max(1.5, d.width ?? 1.5))
    .attr('stroke-opacity', 0.38)
    .attr('style', 'cursor: pointer; transition: stroke-opacity 120ms ease;');

  const nodeGroupSel = svg
    .append('g')
    .attr('class', 'sankey-nodes')
    .selectAll('g')
    .data(nodes)
    .join('g')
    .attr('class', (d) => `sankey-node stage-${d.stage.toLowerCase()}`)
    .attr('data-node-id', (d) => d.id)
    .attr('data-account-name', (d) => (d.stage === 'ACCOUNT' ? d.label : ''))
    .attr('style', 'cursor: pointer; transition: opacity 120ms ease;');

  nodeGroupSel
    .append('rect')
    .attr('x', (d) => d.x0 ?? 0)
    .attr('y', (d) => d.y0 ?? 0)
    .attr('width', (d) => Math.max(1, (d.x1 ?? 0) - (d.x0 ?? 0)))
    .attr('height', (d) => Math.max(2, (d.y1 ?? 0) - (d.y0 ?? 0)))
    .attr('rx', 1.5)
    .attr('fill', (d) => nodeColor(d))
    .attr('fill-opacity', (d) => (d.isSynthetic ? 0.78 : 0.92))
    .attr('stroke', (d) => (d.isSynthetic ? nodeColor(d) : '#fff'))
    .attr('stroke-width', (d) => (d.isSynthetic ? 1 : 0.75))
    .attr('stroke-dasharray', (d) => (d.isSynthetic ? '3,2' : null));

  const labelSel = nodeGroupSel
    .append('text')
    .attr('class', 'sankey-label')
    .attr('x', (d) => (d.stage === 'TARGET' ? (d.x0 ?? 0) - 6 : (d.x1 ?? 0) + 6))
    .attr('y', (d) => ((d.y0 ?? 0) + (d.y1 ?? 0)) / 2)
    .attr('dy', '0.35em')
    .attr('text-anchor', (d) => (d.stage === 'TARGET' ? 'end' : 'start'))
    .attr('font-size', 10.5)
    .attr('fill', '#1f2328')
    .attr('stroke', '#fff')
    .attr('stroke-width', 3)
    .attr('stroke-linejoin', 'round')
    .attr('paint-order', 'stroke fill')
    .attr('pointer-events', 'none');

  labelSel
    .append('tspan')
    .attr('font-weight', (d) => (d.stage === 'ACCOUNT' ? '700' : '500'))
    .text((d) => truncateLabel(d.label));

  labelSel
    .append('tspan')
    .attr('dx', 4)
    .attr('font-size', 9.5)
    .attr('fill', '#57606a')
    .text((d) => formatCompactDollars(d.value ?? 0));

  function buildNodeFocusInfo(node: LayoutNode): SankeyFocusInfo {
    const amount = node.value ?? 0;
    if (node.stage === 'ACCOUNT') {
      const net = node.realInflow - node.realOutflow;
      const netText =
        net > 0.005
          ? `Retained ${formatDollars(net)}`
          : net < -0.005
            ? `Drawdown ${formatDollars(-net)}`
            : 'Balanced';
      return {
        kind: 'node',
        title: node.label,
        subtitle: `In ${formatDollars(node.realInflow)} · Out ${formatDollars(node.realOutflow)} · ${netText}`,
        amount,
        inflow: node.realInflow,
        outflow: node.realOutflow,
      };
    }
    const role = node.stage === 'SOURCE' ? 'Source' : 'Destination';
    const qualifier = node.isSynthetic
      ? 'Synthetic balance'
      : node.isGrouped
        ? `${role} group (${node.accountPath || node.label})`
        : node.isExternal
          ? `External ${role.toLowerCase()}`
          : `Internal ${role.toLowerCase()}`;
    return {
      kind: 'node',
      title: node.label,
      subtitle: qualifier,
      amount,
    };
  }

  function buildLinkFocusInfo(link: LayoutLink): SankeyFocusInfo {
    const src = link.source as LayoutNode;
    const dst = link.target as LayoutNode;
    const subtitle = link.isSynthetic
      ? 'Balance difference'
      : `${link.transactionCount} transaction${link.transactionCount === 1 ? '' : 's'}`;
    return {
      kind: 'link',
      title: `${src.label} → ${dst.label}`,
      subtitle,
      amount: link.amountDollars,
      transactionCount: link.transactionCount,
    };
  }

  function applyIdleHighlight() {
    linkSel.attr('stroke-opacity', 0.38);
    nodeGroupSel.attr('opacity', 1);
    options.onFocusInfo?.(defaultSummary);
  }

  function highlightNode(targetNode: LayoutNode) {
    const connectedNodeIds = new Set<string>([targetNode.id]);
    const connectedLinks = new Set<LayoutLink>();
    for (const link of links) {
      const src = link.source as LayoutNode;
      const dst = link.target as LayoutNode;
      if (src.id === targetNode.id || dst.id === targetNode.id) {
        connectedLinks.add(link);
        connectedNodeIds.add(src.id);
        connectedNodeIds.add(dst.id);
      }
    }
    linkSel.attr('stroke-opacity', (l) => (connectedLinks.has(l) ? 0.78 : 0.07));
    nodeGroupSel.attr('opacity', (n) => (connectedNodeIds.has(n.id) ? 1 : 0.25));
    options.onFocusInfo?.(buildNodeFocusInfo(targetNode));
  }

  function highlightLink(targetLink: LayoutLink) {
    const src = targetLink.source as LayoutNode;
    const dst = targetLink.target as LayoutNode;
    linkSel.attr('stroke-opacity', (l) => (l === targetLink ? 0.82 : 0.07));
    nodeGroupSel.attr('opacity', (n) => (n.id === src.id || n.id === dst.id ? 1 : 0.25));
    options.onFocusInfo?.(buildLinkFocusInfo(targetLink));
  }

  nodeGroupSel
    .on('mouseenter', (_event: MouseEvent, node: LayoutNode) => {
      highlightNode(node);
      options.onHoverAccount?.(node.stage === 'ACCOUNT' ? node.label : null);
    })
    .on('mouseleave', () => {
      applyIdleHighlight();
      options.onHoverAccount?.(null);
    });

  linkSel
    .on('mouseenter', (_event: MouseEvent, link: LayoutLink) => {
      highlightLink(link);
      const src = link.source as LayoutNode;
      const dst = link.target as LayoutNode;
      const acct = src.stage === 'ACCOUNT' ? src.label : dst.stage === 'ACCOUNT' ? dst.label : null;
      options.onHoverAccount?.(acct);
    })
    .on('mouseleave', () => {
      applyIdleHighlight();
      options.onHoverAccount?.(null);
    });

  // Lookup map for external focusAccount() calls (supports label or full accountPath)
  const accountNodeByKey = new Map<string, LayoutNode>();
  for (const n of nodes) {
    if (n.stage === 'ACCOUNT') {
      accountNodeByKey.set(n.label, n);
      if (n.accountPath) {
        accountNodeByKey.set(n.accountPath, n);
      }
    }
  }

  applyIdleHighlight();

  return {
    svg: svg.node()!,
    focusAccount(accountName: string | null) {
      if (accountName === null) {
        applyIdleHighlight();
        return;
      }
      const shortName = accountName.split('/').pop() ?? accountName;
      const matched = accountNodeByKey.get(accountName) ?? accountNodeByKey.get(shortName);
      if (matched) {
        highlightNode(matched);
      } else {
        applyIdleHighlight();
      }
    },
  };
}
