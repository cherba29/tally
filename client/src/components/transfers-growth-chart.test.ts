import {expect} from '../test-utils';
import {type GqlMonthTransferSummary} from '../gql_types';
import {
  buildDivergingBands,
  formatAxisDollar,
  formatAxisPercent,
  formatDollars,
  formatIndexPercent,
  formatSignedDollars,
  formatSignedPercent,
  prepareGrowthSeries,
  renderDivergingGrowthChart,
  type GrowthDataPoint,
} from './transfers-growth-chart';

function makeSummary(
  totalInternalTransfers: number,
  totalExternalTransfers: number,
  totalTransfers = totalInternalTransfers + totalExternalTransfers
): GqlMonthTransferSummary {
  return {
    internalTransfers: 0,
    externalTransfers: 0,
    totalMonthTransfers: 0,
    totalInternalTransfers,
    totalInternalTransfersPrct: 0,
    totalInternalTransfersAnnualPrct: 0,
    weightedInternalAge: 0,
    totalExternalTransfers,
    totalExternalTransfersPrct: 0,
    totalExternalTransfersAnnualPrct: 0,
    weightedExternalAge: 0,
    totalTransfers,
    totalAnnualPrct: 0,
    weightedAge: 0,
    unaccounted: 0,
  };
}

describe('transfers-growth-chart', () => {
  describe('format helpers', () => {
    it('formats signed and unsigned dollars', () => {
      expect(formatSignedDollars(0)).to.equal('$0.00');
      expect(formatSignedDollars(12345.6)).to.equal('+$12,345.60');
      expect(formatSignedDollars(-42.5)).to.equal('-$42.50');
      expect(formatDollars(0)).to.equal('$0.00');
      expect(formatDollars(1000)).to.equal('$1,000.00');
      expect(formatDollars(-250.25)).to.equal('-$250.25');
    });

    it('formats signed and indexed percentages', () => {
      expect(formatSignedPercent(0)).to.equal('0.0%');
      expect(formatSignedPercent(12.34)).to.equal('+12.3%');
      expect(formatSignedPercent(-5.67)).to.equal('-5.7%');
      expect(formatIndexPercent(100)).to.equal('100.0%');
      expect(formatIndexPercent(135.46)).to.equal('135.5%');
    });

    it('formats axis ticks compactly', () => {
      expect(formatAxisDollar(0)).to.equal('$0');
      expect(formatAxisDollar(2.5)).to.equal('+$2.50');
      expect(formatAxisDollar(-75)).to.equal('-$75');
      expect(formatAxisDollar(1500)).to.equal('+$1.5k');
      expect(formatAxisDollar(-2000)).to.equal('-$2k');
      expect(formatAxisDollar(2_500_000)).to.equal('+$2.5M');
      expect(formatAxisPercent(0)).to.equal('0%');
      expect(formatAxisPercent(100)).to.equal('100%');
      expect(formatAxisPercent(112.5)).to.equal('112.5%');
    });
  });

  describe('prepareGrowthSeries', () => {
    it('returns null when fewer than two valid months exist', () => {
      expect(prepareGrowthSeries([], [])).to.equal(null);
      expect(prepareGrowthSeries(['Jul2026'], [makeSummary(1000, 500)])).to.equal(null);
      expect(
        prepareGrowthSeries(
          ['InvalidMonth', 'Jul2026'],
          [makeSummary(1000, 0), makeSummary(2000, 0)]
        )
      ).to.equal(null);
    });

    it('sorts chronologically, re-baselines absolute to 0, and pins relative to 100%', () => {
      // Input arrives in reverse chronological order (latest first), values in cents.
      const months = ['Mar2026', 'Feb2026', 'Jan2026'];
      const data = [
        makeSummary(1_200_000, 150_000), // Mar: $12,000 int + $1,500 ext = $13,500
        makeSummary(1_100_000, -50_000), // Feb: $11,000 int - $500 ext = $10,500
        makeSummary(1_000_000, 0), // Jan (base): $10,000 int + $0 ext = $10,000
      ];

      const series = prepareGrowthSeries(months, data)!;
      expect(series).not.to.equal(null);
      expect(series.baseMonthLabel).to.equal('Jan2026');
      expect(series.baseTotal).to.equal(10000);
      expect(series.canComputeRelative).to.equal(true);
      expect(series.points.map((p) => p.monthLabel)).to.deep.equal([
        'Jan2026',
        'Feb2026',
        'Mar2026',
      ]);

      // Start month: absolute = 0, relative = 100%
      const p0 = series.points[0]!;
      expect(p0.deltaInternal).to.equal(0);
      expect(p0.deltaExternal).to.equal(0);
      expect(p0.deltaTotal).to.equal(0);
      expect(p0.internalPct).to.equal(0);
      expect(p0.externalPct).to.equal(0);
      expect(p0.totalPct).to.equal(100);

      // Middle month: +$1,000 internal (+10%), -$500 external (-5%), total +$500 (105%)
      const p1 = series.points[1]!;
      expect(p1.deltaInternal).to.equal(1000);
      expect(p1.deltaExternal).to.equal(-500);
      expect(p1.deltaTotal).to.equal(500);
      expect(p1.internalPct).to.be.closeTo(10, 1e-6);
      expect(p1.externalPct).to.be.closeTo(-5, 1e-6);
      expect(p1.totalPct).to.be.closeTo(105, 1e-6);

      // Last month: +$2,000 internal (+20%), +$1,500 external (+15%), total +$3,500 (135%)
      const p2 = series.points[2]!;
      expect(p2.deltaInternal).to.equal(2000);
      expect(p2.deltaExternal).to.equal(1500);
      expect(p2.deltaTotal).to.equal(3500);
      expect(p2.internalPct).to.be.closeTo(20, 1e-6);
      expect(p2.externalPct).to.be.closeTo(15, 1e-6);
      expect(p2.totalPct).to.be.closeTo(135, 1e-6);
    });

    it('preserves transfer sign direction when starting total is negative', () => {
      const series = prepareGrowthSeries(
        ['Feb2026', 'Jan2026'],
        [makeSummary(-800_000, -100_000), makeSummary(-1_000_000, 0)]
      )!;
      expect(series.canComputeRelative).to.equal(true);
      expect(series.baseTotal).to.equal(-10000);
      const p1 = series.points[1]!;
      // +$2,000 internal paydown -> +20%; -$1,000 external fee -> -10%; net +10% -> 110%
      expect(p1.internalPct).to.be.closeTo(20, 1e-6);
      expect(p1.externalPct).to.be.closeTo(-10, 1e-6);
      expect(p1.totalPct).to.be.closeTo(110, 1e-6);
    });

    it('flags canComputeRelative as false when starting total is zero', () => {
      const series = prepareGrowthSeries(
        ['Feb2026', 'Jan2026'],
        [makeSummary(50_000, 10_000), makeSummary(0, 0)]
      )!;
      expect(series.canComputeRelative).to.equal(false);
      expect(series.points[1]!.totalPct).to.equal(null);
      expect(series.points[1]!.deltaTotal).to.equal(600);
    });
  });

  describe('buildDivergingBands', () => {
    it('stacks same-sign bands and diverges opposing-sign bands cleanly across zero crossings', () => {
      const d0 = new Date(Date.UTC(2026, 0, 1));
      const d1 = new Date(Date.UTC(2026, 1, 1));
      const d2 = new Date(Date.UTC(2026, 2, 1));
      const d3 = new Date(Date.UTC(2026, 3, 1));

      const {internal, externalSegments} = buildDivergingBands(
        [
          {date: d0, internal: 0, external: 0},
          {date: d1, internal: 100, external: -50},
          {date: d2, internal: 150, external: 50},
          {date: d3, internal: -40, external: -20},
        ],
        100
      );

      // Should have interpolated zero crossings so bands never overlap.
      expect(internal.length).to.be.greaterThan(4);
      // External goes 0 -> -50 -> +50 -> -20 => 3 distinct same-sign segments (-, +, -).
      expect(externalSegments.length).to.equal(3);

      // Verify negative segment sits below baseline (100), positive stacks above internal.
      const negSeg1 = externalSegments[0]!;
      expect(negSeg1.every((pt) => pt.y1 <= 100 + 1e-6 && pt.y0 <= pt.y1)).to.equal(true);
      const posSeg = externalSegments[1]!;
      expect(posSeg.every((pt) => pt.y0 >= 100 - 1e-6 && pt.y1 >= pt.y0)).to.equal(true);
      const negSeg2 = externalSegments[2]!;
      expect(negSeg2.every((pt) => pt.y1 <= 100 + 1e-6 && pt.y0 <= pt.y1)).to.equal(true);
    });
  });

  describe('renderDivergingGrowthChart', () => {
    it('renders diverging areas, baseline rule, total line, hover focus, and external focusMonth', () => {
      const series = prepareGrowthSeries(
        ['Mar2026', 'Feb2026', 'Jan2026'],
        [
          makeSummary(1_200_000, 150_000),
          makeSummary(1_100_000, -50_000),
          makeSummary(1_000_000, 0),
        ]
      )!;

      const focused: GrowthDataPoint[] = [];
      const hoveredMonths: Array<string | null> = [];
      const rendered = renderDivergingGrowthChart(series, 'absolute', {
        onFocusPoint: (pt) => focused.push(pt),
        onHoverMonth: (m) => hoveredMonths.push(m),
      })!;

      expect(rendered).not.to.equal(null);
      const {svg, focusMonth} = rendered;
      expect(svg.getAttribute('data-chart-mode')).to.equal('absolute');
      expect(svg.querySelector('path.area-internal')).to.exist;
      expect(svg.querySelectorAll('path.area-external').length).to.equal(2);
      expect(svg.querySelector('line.baseline-rule')).to.exist;
      expect(svg.querySelector('path.line-total')).to.exist;
      expect(svg.querySelector('line.rule-line')).to.exist;
      expect(svg.querySelector('circle.focus-dot-internal')).to.exist;
      expect(svg.querySelector('circle.focus-dot-external')).to.exist;
      expect(svg.querySelector('circle.focus-dot-total')).to.exist;

      // Defaults focus to latest month without firing hover month
      expect(focused.length).to.equal(1);
      expect(focused[0]!.monthLabel).to.equal('Mar2026');
      expect(hoveredMonths).to.deep.equal([]);

      // Mousemove updates focus and emits hovered month; mouseleave resets and emits null
      svg.dispatchEvent(new MouseEvent('mousemove', {clientX: 70, clientY: 100, bubbles: true}));
      expect(focused.length).to.equal(2);
      expect(hoveredMonths.length).to.equal(1);
      svg.dispatchEvent(new MouseEvent('mouseleave', {bubbles: true}));
      expect(focused[focused.length - 1]!.monthLabel).to.equal('Mar2026');
      expect(hoveredMonths[hoveredMonths.length - 1]).to.equal(null);

      // External focusMonth syncs chart crosshair & dots without triggering onHoverMonth
      const hoverCountBefore = hoveredMonths.length;
      focusMonth('Feb2026');
      expect(focused[focused.length - 1]!.monthLabel).to.equal('Feb2026');
      expect(svg.querySelector('line.rule-line')!.getAttribute('stroke-width')).to.equal('1.5');
      expect(hoveredMonths.length).to.equal(hoverCountBefore);

      // Unknown month is safely ignored; null resets to latest month
      focusMonth('Dec1999');
      expect(focused[focused.length - 1]!.monthLabel).to.equal('Feb2026');
      focusMonth(null);
      expect(focused[focused.length - 1]!.monthLabel).to.equal('Mar2026');
      expect(svg.querySelector('line.rule-line')!.getAttribute('stroke-width')).to.equal('1');
    });

    it('renders relative mode pinned to 100% and handles zero-start empty state', () => {
      const series = prepareGrowthSeries(
        ['Mar2026', 'Jan2026'],
        [makeSummary(1_200_000, 100_000), makeSummary(1_000_000, 0)]
      )!;
      const {svg} = renderDivergingGrowthChart(series, 'relative')!;
      expect(svg.getAttribute('data-chart-mode')).to.equal('relative');
      expect(svg.querySelector('.y-axis')!.textContent).to.include('100%');

      const zeroStartSeries = prepareGrowthSeries(
        ['Feb2026', 'Jan2026'],
        [makeSummary(100_000, 50_000), makeSummary(0, 0)]
      )!;
      const emptyRendered = renderDivergingGrowthChart(zeroStartSeries, 'relative')!;
      expect(emptyRendered.svg.querySelector('.empty-state-message')!.textContent).to.include(
        '$0.00'
      );
      expect(() => emptyRendered.focusMonth('Feb2026')).not.to.throw();
    });

    it('renders flat series without NaN coordinates', () => {
      const flatSeries = prepareGrowthSeries(
        ['Feb2026', 'Jan2026'],
        [makeSummary(500_000, 100_000), makeSummary(500_000, 100_000)]
      )!;
      const absSvg = renderDivergingGrowthChart(flatSeries, 'absolute')!.svg;
      expect(absSvg.querySelector('path.line-total')!.getAttribute('d')).not.to.include('NaN');
      const relSvg = renderDivergingGrowthChart(flatSeries, 'relative')!.svg;
      expect(relSvg.querySelector('path.line-total')!.getAttribute('d')).not.to.include('NaN');
    });
  });
});
