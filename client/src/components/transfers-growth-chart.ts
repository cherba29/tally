import {
  area,
  axisBottom,
  axisLeft,
  bisector,
  create,
  extent,
  line,
  pointer,
  scaleLinear,
  scaleUtc,
  utcDay,
  type NumberValue,
} from 'd3';
import {type GqlMonthTransferSummary} from '../gql_types';
import {Month} from '../month';

export type ChartScaleMode = 'absolute' | 'relative';

export interface GrowthDataPoint {
  date: Date;
  monthLabel: string;
  /** Cumulative amounts from account inception, in dollars. */
  rawInternal: number;
  rawExternal: number;
  rawTotal: number;
  /** Re-baselined to 0 at the start of the timeframe, in dollars. */
  deltaInternal: number;
  deltaExternal: number;
  deltaTotal: number;
  /** Contribution in percentage points relative to |baseTotal| (0 at start). */
  internalPct: number | null;
  externalPct: number | null;
  /** Signed percentage-point change of total relative to |baseTotal| (0 at start). */
  deltaTotalPct: number | null;
  /** Total indexed to 100% at start of timeframe (100 + deltaTotalPct). */
  totalPct: number | null;
}

export interface PreparedGrowthSeries {
  points: GrowthDataPoint[];
  baseMonthLabel: string;
  baseInternal: number;
  baseExternal: number;
  baseTotal: number;
  canComputeRelative: boolean;
}

interface BandPoint {
  date: Date;
  y0: number;
  y1: number;
}

interface PlotPoint {
  date: Date;
  internal: number;
  external: number;
}

export const CHART_COLORS = {
  internalFill: '#2f81f7',
  internalStroke: '#1f6feb',
  externalFill: '#e38b29',
  externalStroke: '#c26d13',
  totalStroke: '#1f2328',
  baselineStroke: '#57606a',
  gridStroke: '#d0d7de',
} as const;

function stripTrailingZeros(value: string): string {
  return value.replace(/\.0+$/, '').replace(/(\.\d*[1-9])0+$/, '$1');
}

export function formatSignedDollars(value: number): string {
  const abs = Math.abs(value);
  const formatted = abs.toFixed(2).replace(/(\d)(?=(\d\d\d)+(?!\d))/g, '$1,');
  if (abs < 0.005) {
    return '$0.00';
  }
  return `${value > 0 ? '+' : '-'}$${formatted}`;
}

export function formatDollars(value: number): string {
  const abs = Math.abs(value);
  const formatted = abs.toFixed(2).replace(/(\d)(?=(\d\d\d)+(?!\d))/g, '$1,');
  if (abs < 0.005) {
    return '$0.00';
  }
  return `${value < 0 ? '-' : ''}$${formatted}`;
}

export function formatSignedPercent(value: number): string {
  if (Math.abs(value) < 0.05) {
    return '0.0%';
  }
  return `${value > 0 ? '+' : '-'}${Math.abs(value).toFixed(1)}%`;
}

export function formatIndexPercent(value: number): string {
  return `${value.toFixed(1)}%`;
}

export function formatAxisDollar(value: number): string {
  const abs = Math.abs(value);
  if (abs < 1e-6) {
    return '$0';
  }
  const sign = value > 0 ? '+' : '-';
  if (abs >= 1_000_000) {
    return `${sign}$${stripTrailingZeros((abs / 1_000_000).toFixed(1))}M`;
  }
  if (abs >= 1_000) {
    return `${sign}$${stripTrailingZeros((abs / 1_000).toFixed(1))}k`;
  }
  if (abs >= 10 || Math.abs(abs - Math.round(abs)) < 1e-6) {
    return `${sign}$${stripTrailingZeros(abs.toFixed(1))}`;
  }
  return `${sign}$${abs.toFixed(2)}`;
}

export function formatAxisPercent(value: number): string {
  const rounded = Math.abs(value) < 1e-6 ? 0 : value;
  return `${stripTrailingZeros(rounded.toFixed(1))}%`;
}

/**
 * Extracts chronologically sorted, timeframe-re-baselined growth points from
 * raw GraphQL monthly transfer summaries (which are in cents and reverse-sorted).
 */
export function prepareGrowthSeries(
  months: string[],
  monthlyData: GqlMonthTransferSummary[]
): PreparedGrowthSeries | null {
  if (!months || !monthlyData || months.length < 2 || monthlyData.length < 2) {
    return null;
  }

  const rawPoints: Array<{
    date: Date;
    monthLabel: string;
    rawInternal: number;
    rawExternal: number;
    rawTotal: number;
  }> = [];

  const count = Math.min(months.length, monthlyData.length);
  for (let i = 0; i < count; i++) {
    const monthStr = months[i]!;
    const data = monthlyData[i]!;
    try {
      const m = Month.fromString(monthStr);
      const date = new Date(Date.UTC(m.year, m.month, 1));
      const internalCents = data.totalInternalTransfers ?? 0;
      const externalCents = data.totalExternalTransfers ?? 0;
      const totalCents = data.totalTransfers ?? internalCents + externalCents;
      rawPoints.push({
        date,
        monthLabel: monthStr,
        rawInternal: internalCents / 100,
        rawExternal: externalCents / 100,
        rawTotal: totalCents / 100,
      });
    } catch {
      // Skip invalid month strings.
    }
  }

  if (rawPoints.length < 2) {
    return null;
  }

  rawPoints.sort((a, b) => a.date.getTime() - b.date.getTime());

  const first = rawPoints[0]!;
  const baseInternal = first.rawInternal;
  const baseExternal = first.rawExternal;
  const baseTotal = first.rawTotal;
  const denom = Math.abs(baseTotal);
  const canComputeRelative = denom > 1e-6;

  const points: GrowthDataPoint[] = rawPoints.map((p) => {
    const deltaInternal = p.rawInternal - baseInternal;
    const deltaExternal = p.rawExternal - baseExternal;
    const deltaTotal = p.rawTotal - baseTotal;
    if (!canComputeRelative) {
      return {
        ...p,
        deltaInternal,
        deltaExternal,
        deltaTotal,
        internalPct: null,
        externalPct: null,
        deltaTotalPct: null,
        totalPct: null,
      };
    }
    const internalPct = (deltaInternal / denom) * 100;
    const externalPct = (deltaExternal / denom) * 100;
    const deltaTotalPct = (deltaTotal / denom) * 100;
    return {
      ...p,
      deltaInternal,
      deltaExternal,
      deltaTotal,
      internalPct,
      externalPct,
      deltaTotalPct,
      totalPct: 100 + deltaTotalPct,
    };
  });

  return {
    points,
    baseMonthLabel: first.monthLabel,
    baseInternal,
    baseExternal,
    baseTotal,
    canComputeRelative,
  };
}

/**
 * Inserts interpolated zero-crossing points whenever `internal` or `external`
 * changes sign between consecutive months so stacked bands never cut diagonally
 * across each other.
 */
function densifyAtZeroCrossings(points: PlotPoint[]): PlotPoint[] {
  if (points.length < 2) {
    return points;
  }
  const out: PlotPoint[] = [points[0]!];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const fractions: number[] = [];

    if ((a.internal < 0 && b.internal > 0) || (a.internal > 0 && b.internal < 0)) {
      fractions.push(-a.internal / (b.internal - a.internal));
    }
    if ((a.external < 0 && b.external > 0) || (a.external > 0 && b.external < 0)) {
      fractions.push(-a.external / (b.external - a.external));
    }

    fractions.sort((f1, f2) => f1 - f2);
    const t0 = a.date.getTime();
    const dt = b.date.getTime() - t0;

    for (const f of fractions) {
      if (f <= 1e-6 || f >= 1 - 1e-6) {
        continue;
      }
      const prev = out[out.length - 1]!;
      const time = Math.round(t0 + dt * f);
      if (time === prev.date.getTime()) {
        continue;
      }
      const interpInternal = a.internal + (b.internal - a.internal) * f;
      const interpExternal = a.external + (b.external - a.external) * f;
      out.push({
        date: new Date(time),
        internal: Math.abs(interpInternal) < 1e-9 ? 0 : interpInternal,
        external: Math.abs(interpExternal) < 1e-9 ? 0 : interpExternal,
      });
    }

    out.push(b);
  }
  return out;
}

/**
 * Builds non-overlapping diverging stacked area band segments around `baseline`:
 * - Internal always anchors to `baseline` (`[baseline, baseline + internal]`).
 * - External stacks on top of Internal when sharing the same sign, or anchors
 *   to the opposite side of `baseline` when signs oppose.
 * Splitting `external` into contiguous non-negative / non-positive segments
 * prevents diagonal crossover glitches when `external` flips sign.
 */
export function buildDivergingBands(
  points: PlotPoint[],
  baseline: number
): {internal: BandPoint[]; externalSegments: BandPoint[][]} {
  const dense = densifyAtZeroCrossings(points);

  const internal: BandPoint[] = dense.map((p) => ({
    date: p.date,
    y0: Math.min(baseline, baseline + p.internal),
    y1: Math.max(baseline, baseline + p.internal),
  }));

  const externalSegments: BandPoint[][] = [];
  let currentSign: 1 | -1 | 0 = 0;
  let currentSeg: BandPoint[] = [];

  const externalBandForSign = (p: PlotPoint, sign: 1 | -1): BandPoint => {
    if (sign > 0) {
      const start = p.internal > 0 ? baseline + p.internal : baseline;
      return {date: p.date, y0: start, y1: start + Math.max(0, p.external)};
    }
    const start = p.internal < 0 ? baseline + p.internal : baseline;
    return {date: p.date, y0: start + Math.min(0, p.external), y1: start};
  };

  for (let i = 0; i < dense.length; i++) {
    const p = dense[i]!;
    const sign: 1 | -1 | 0 = p.external > 0 ? 1 : p.external < 0 ? -1 : 0;

    if (sign === 0) {
      if (currentSign !== 0 && currentSeg.length > 0) {
        currentSeg.push(externalBandForSign(p, currentSign));
        externalSegments.push(currentSeg);
        currentSeg = [];
        currentSign = 0;
      }
      continue;
    }

    if (currentSign !== sign) {
      if (currentSeg.length > 0) {
        externalSegments.push(currentSeg);
      }
      currentSeg = [];
      currentSign = sign;
      // Anchor smoothly to the immediately preceding zero-crossing point if any.
      if (i > 0 && dense[i - 1]!.external === 0) {
        currentSeg.push(externalBandForSign(dense[i - 1]!, sign));
      }
    }
    currentSeg.push(externalBandForSign(p, sign));
  }

  if (currentSeg.length > 0) {
    externalSegments.push(currentSeg);
  }

  return {internal, externalSegments};
}

export interface DivergingGrowthChartOptions {
  /** Called whenever the focused data point changes (init, hover, external focus, or reset). */
  onFocusPoint?: (point: GrowthDataPoint) => void;
  /** Called only on direct pointer hover over the chart (`null` on mouseleave). */
  onHoverMonth?: (monthLabel: string | null) => void;
}

export interface RenderedGrowthChart {
  svg: SVGSVGElement;
  /** Synchronizes the chart crosshair & readout with a month (e.g. from hovering a table row), or resets to default when null. */
  focusMonth: (monthLabel: string | null) => void;
}

/**
 * Renders the Diverging Stacked Area + Total Overlay Line chart and returns
 * its SVGElement along with a `focusMonth` handle for external synchronization.
 * Returns null if fewer than 2 valid data points exist.
 */
export function renderDivergingGrowthChart(
  series: PreparedGrowthSeries,
  mode: ChartScaleMode,
  options: DivergingGrowthChartOptions = {}
): RenderedGrowthChart | null {
  const {points} = series;
  if (points.length < 2) {
    return null;
  }

  const width = 800;
  const height = 230;
  const marginTop = 14;
  const marginRight = 20;
  const marginBottom = 26;
  const marginLeft = 64;

  const svg = create('svg')
    .attr('width', width)
    .attr('height', height)
    .attr('viewBox', [0, 0, width, height])
    .attr('data-chart-mode', mode)
    .attr(
      'style',
      'max-width: 100%; height: auto; -webkit-tap-highlight-color: transparent; cursor: crosshair; display: block;'
    );

  if (mode === 'relative' && !series.canComputeRelative) {
    svg
      .append('text')
      .attr('class', 'empty-state-message')
      .attr('x', width / 2)
      .attr('y', height / 2)
      .attr('text-anchor', 'middle')
      .attr('font-family', 'sans-serif')
      .attr('font-size', 12)
      .attr('fill', '#57606a')
      .text(
        `Relative (%) view requires a non-zero starting total (${series.baseMonthLabel} starts at $0.00).`
      );
    return {
      svg: svg.node()!,
      focusMonth: () => {},
    };
  }

  const isRelative = mode === 'relative';
  const baseline = isRelative ? 100 : 0;

  const plotPoints: PlotPoint[] = points.map((p) => ({
    date: p.date,
    internal: isRelative ? p.internalPct! : p.deltaInternal,
    external: isRelative ? p.externalPct! : p.deltaExternal,
  }));

  const totalLinePoints = points.map((p) => ({
    date: p.date,
    value: isRelative ? p.totalPct! : p.deltaTotal,
  }));

  const {internal: internalBand, externalSegments} = buildDivergingBands(plotPoints, baseline);

  // Compute y-domain across baseline, stacked bands, and total overlay line.
  let yMin = baseline;
  let yMax = baseline;
  for (const b of internalBand) {
    if (b.y0 < yMin) yMin = b.y0;
    if (b.y1 > yMax) yMax = b.y1;
  }
  for (const seg of externalSegments) {
    for (const b of seg) {
      if (b.y0 < yMin) yMin = b.y0;
      if (b.y1 > yMax) yMax = b.y1;
    }
  }
  for (const t of totalLinePoints) {
    if (t.value < yMin) yMin = t.value;
    if (t.value > yMax) yMax = t.value;
  }

  if (Math.abs(yMax - yMin) < 1e-6) {
    const pad = isRelative ? 5 : 100;
    yMin = baseline - pad;
    yMax = baseline + pad;
  } else {
    const span = yMax - yMin;
    yMin -= span * 0.08;
    yMax += span * 0.08;
  }

  const x = scaleUtc()
    .domain(extent(points, (d) => d.date) as [Date, Date])
    .range([marginLeft, width - marginRight])
    .clamp(true);

  const y = scaleLinear()
    .domain([yMin, yMax])
    .nice(5)
    .rangeRound([height - marginBottom, marginTop]);

  // Horizontal grid lines & left axis
  svg
    .append('g')
    .attr('class', 'y-axis')
    .attr('transform', `translate(${marginLeft},0)`)
    .call(
      axisLeft(y)
        .ticks(6)
        .tickFormat((d: NumberValue) =>
          isRelative ? formatAxisPercent(Number(d)) : formatAxisDollar(Number(d))
        )
    )
    .call((g) => g.select('.domain').remove())
    .call((g) =>
      g
        .selectAll('.tick line')
        .clone()
        .attr('stroke', CHART_COLORS.gridStroke)
        .attr('stroke-opacity', 0.65)
        .attr('x2', width - marginLeft - marginRight)
    );

  // Bottom time axis
  svg
    .append('g')
    .attr('class', 'x-axis')
    .attr('transform', `translate(0,${height - marginBottom})`)
    .call(axisBottom(x).ticks(Math.min(points.length, 10)).tickSizeOuter(0))
    .call((g) => g.select('.domain').attr('stroke', CHART_COLORS.gridStroke));

  const areaGen = area<BandPoint>()
    .x((d) => x(d.date))
    .y0((d) => y(d.y0))
    .y1((d) => y(d.y1));

  // Internal transfers diverging area
  svg
    .append('path')
    .datum(internalBand)
    .attr('class', 'area-internal')
    .attr('fill', CHART_COLORS.internalFill)
    .attr('fill-opacity', 0.4)
    .attr('stroke', CHART_COLORS.internalStroke)
    .attr('stroke-width', 1)
    .attr('stroke-opacity', 0.7)
    .attr('d', areaGen);

  // External transfers diverging area segments
  const externalGroup = svg.append('g').attr('class', 'area-external-group');
  for (const seg of externalSegments) {
    if (seg.length < 2) {
      continue;
    }
    externalGroup
      .append('path')
      .datum(seg)
      .attr('class', 'area-external')
      .attr('fill', CHART_COLORS.externalFill)
      .attr('fill-opacity', 0.42)
      .attr('stroke', CHART_COLORS.externalStroke)
      .attr('stroke-width', 1)
      .attr('stroke-opacity', 0.75)
      .attr('d', areaGen);
  }

  // Prominent baseline reference rule ($0 or 100%)
  svg
    .append('line')
    .attr('class', 'baseline-rule')
    .attr('x1', marginLeft)
    .attr('x2', width - marginRight)
    .attr('y1', y(baseline) + 0.5)
    .attr('y2', y(baseline) + 0.5)
    .attr('stroke', CHART_COLORS.baselineStroke)
    .attr('stroke-width', 1.2)
    .attr('stroke-dasharray', '4,3');

  // Total overlay line
  const totalLine = line<{date: Date; value: number}>()
    .x((d) => x(d.date))
    .y((d) => y(d.value));

  svg
    .append('path')
    .datum(totalLinePoints)
    .attr('class', 'line-total')
    .attr('fill', 'none')
    .attr('stroke', CHART_COLORS.totalStroke)
    .attr('stroke-width', 2.2)
    .attr('stroke-linejoin', 'round')
    .attr('stroke-linecap', 'round')
    .attr('d', totalLine);

  // Interactive hover crosshair & vertical focus markers
  const rule = svg
    .append('line')
    .attr('class', 'rule-line')
    .attr('y1', marginTop)
    .attr('y2', height - marginBottom)
    .attr('stroke', CHART_COLORS.totalStroke)
    .attr('stroke-opacity', 0.35)
    .attr('stroke-width', 1);

  const focusDotInternal = svg
    .append('circle')
    .attr('class', 'focus-dot focus-dot-internal')
    .attr('r', 3)
    .attr('fill', CHART_COLORS.internalStroke)
    .attr('stroke', '#fff')
    .attr('stroke-width', 1.2);

  const focusDotExternal = svg
    .append('circle')
    .attr('class', 'focus-dot focus-dot-external')
    .attr('r', 3)
    .attr('fill', CHART_COLORS.externalStroke)
    .attr('stroke', '#fff')
    .attr('stroke-width', 1.2);

  const focusDotTotal = svg
    .append('circle')
    .attr('class', 'focus-dot focus-dot-total')
    .attr('r', 3.5)
    .attr('fill', CHART_COLORS.totalStroke)
    .attr('stroke', '#fff')
    .attr('stroke-width', 1.5);

  const bisect = bisector<GrowthDataPoint, Date>((d) => d.date).center;
  const monthToIndex = new Map<string, number>();
  points.forEach((p, idx) => {
    monthToIndex.set(p.monthLabel, idx);
  });

  function updateFocus(index: number, active: boolean) {
    const idx = Math.max(0, Math.min(points.length - 1, index));
    const p = points[idx]!;
    const cx = x(p.date);
    const internalVal = isRelative ? p.internalPct! : p.deltaInternal;
    const externalVal = isRelative ? p.externalPct! : p.deltaExternal;
    const totalVal = isRelative ? p.totalPct! : p.deltaTotal;

    const internalEdge = baseline + internalVal;
    let externalEdge: number;
    if (externalVal > 0) {
      externalEdge = (internalVal > 0 ? baseline + internalVal : baseline) + externalVal;
    } else if (externalVal < 0) {
      externalEdge = (internalVal < 0 ? baseline + internalVal : baseline) + externalVal;
    } else {
      externalEdge = baseline;
    }

    rule
      .attr('transform', `translate(${cx + 0.5},0)`)
      .attr('stroke-opacity', active ? 0.75 : 0.35)
      .attr('stroke-width', active ? 1.5 : 1);
    focusDotInternal.attr('cx', cx).attr('cy', y(internalEdge));
    focusDotExternal.attr('cx', cx).attr('cy', y(externalEdge));
    focusDotTotal.attr('cx', cx).attr('cy', y(totalVal));
    options.onFocusPoint?.(p);
  }

  svg.on('mousemove touchmove', function (event: MouseEvent | TouchEvent) {
    const [xm] = pointer(event, this);
    const hoveredDate = utcDay.round(x.invert(xm));
    const idx = bisect(points, hoveredDate);
    updateFocus(idx, true);
    options.onHoverMonth?.(points[idx]!.monthLabel);
    if (event.type === 'touchmove') {
      event.preventDefault();
    }
  });

  svg.on('mouseleave', () => {
    updateFocus(points.length - 1, false);
    options.onHoverMonth?.(null);
  });

  // Default focus to the latest month in the selected timeframe.
  updateFocus(points.length - 1, false);

  return {
    svg: svg.node()!,
    focusMonth(monthLabel: string | null) {
      if (monthLabel === null) {
        updateFocus(points.length - 1, false);
        return;
      }
      const idx = monthToIndex.get(monthLabel);
      if (idx !== undefined) {
        updateFocus(idx, true);
      }
    },
  };
}
