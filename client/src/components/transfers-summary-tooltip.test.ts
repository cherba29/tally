import {assert, assertShadowDomEqual, html, fixture, expect, oneEvent} from '../test-utils';
import {type GqlMonthTransferSummary} from '../gql_types';
import {Month} from '../month';
import {TransfersSummaryTooltip} from './transfers-summary-tooltip';

function makeMonthData(overrides: Partial<GqlMonthTransferSummary> = {}): GqlMonthTransferSummary {
  return {
    externalTransfers: 0,
    internalTransfers: 0,
    totalExternalTransfers: 0,
    totalInternalTransfers: 0,
    weightedInternalAge: 0,
    weightedExternalAge: 0,
    totalExternalTransfersAnnualPrct: 0,
    totalExternalTransfersPrct: 0,
    totalInternalTransfersAnnualPrct: 0,
    totalInternalTransfersPrct: 0,
    totalMonthTransfers: 0,
    totalTransfers: 0,
    totalAnnualPrct: 0,
    weightedAge: 0,
    unaccounted: 0,
    ...overrides,
  };
}

describe('TransferSummaryTooltip component', () => {
  it('is defined', () => {
    const el = document.createElement('transfers-summary-tooltip');
    assert.instanceOf(el, TransfersSummaryTooltip);
  });

  it('renders with default property values', async () => {
    const closePopup = () => {};
    const accountPath = 'john/internal/test-account1';
    const months: string[] = ['Jul2026', 'Jun2026'];
    const monthlyData: GqlMonthTransferSummary[] = [
      {
        externalTransfers: 100,
        internalTransfers: 50,
        totalExternalTransfers: 200,
        totalInternalTransfers: 300,
        weightedInternalAge: 2.7,
        weightedExternalAge: 1.7,
        totalExternalTransfersAnnualPrct: 0,
        totalExternalTransfersPrct: 0,
        totalInternalTransfersAnnualPrct: 0,
        totalInternalTransfersPrct: 0,
        totalMonthTransfers: 11,
        totalTransfers: 500,
        totalAnnualPrct: 1.2,
        weightedAge: 2.2,
        unaccounted: 15,
      },
      {
        externalTransfers: 101,
        internalTransfers: 51,
        totalExternalTransfers: 100,
        totalInternalTransfers: 250,
        weightedInternalAge: 2.8,
        weightedExternalAge: 1.8,
        totalExternalTransfersAnnualPrct: 20,
        totalExternalTransfersPrct: 0.1,
        totalInternalTransfersAnnualPrct: 0,
        totalInternalTransfersPrct: 0,
        totalMonthTransfers: 152,
        totalTransfers: 350,
        totalAnnualPrct: 1.4,
        weightedAge: 2.4,
        unaccounted: 10,
      },
    ];

    const monthRangeChange = () => {};

    const element = await fixture<TransfersSummaryTooltip>(
      html`<transfers-summary-tooltip
        .accountPath=${accountPath}
        .months=${months}
        .monthlyData=${monthlyData}
        @month-range-change=${monthRangeChange}
        @close=${closePopup}
      ></transfers-summary-tooltip>`
    );

    expect(element.shadowRoot).not.to.be.null;
    assertShadowDomEqual(
      element,
      `<div class="header">
        <button aria-label="Close" class="close-btn" title="Close transfers summary" type="button">×</button>
        <span class="title">john/internal/test-account1</span>
      </div>
      <div class="controls-bar">
        <period-buttons></period-buttons>
        <div aria-label="Chart scale mode" class="scale-toggle" role="group">
          <button aria-pressed="true" class="active" data-mode="absolute" type="button">Absolute ($)</button>
          <button aria-pressed="false" data-mode="relative" type="button">Relative (%)</button>
        </div>
      </div>
      <div class="chart-panel">
        <div class="chart-readout">
          <div class="readout-metrics">
            <span class="readout-month">Jul2026</span>
            <span class="readout-item">
              <span aria-hidden="true" class="swatch-line"></span>
              <span class="readout-total">Total: +$1.50</span>
            </span>
            <span class="readout-item">
              <span aria-hidden="true" class="swatch-box swatch-internal"></span>
              <span class="readout-internal">Internal: +$0.50</span>
            </span>
            <span class="readout-item">
              <span aria-hidden="true" class="swatch-box swatch-external"></span>
              <span class="readout-external">External: +$1.00</span>
            </span>
          </div>
          <span class="readout-baseline">Baseline Jun2026 = $0 ($3.50)</span>
        </div>
        <div class="index-chart"></div>
      </div>
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th style="min-width:20px"></th>
              <th style="min-width:40px">Month</th>
              <th style="min-width:50px">Internal</th>
              <th style="min-width:50px">External</th>
              <th style="min-width:50px">Total</th>
              <th style="min-width:60px">Tot Internal</th>
              <th style="min-width:40px">Internal %</th>
              <th style="min-width:40px">Internal Annl %</th>
              <th style="min-width:40px">Wgt Int Age</th>
              <th style="min-width:60px">Tot External</th>
              <th style="min-width:40px">External %</th>
              <th style="min-width:40px">External Annl %</th>
              <th style="min-width:40px">Wgt Ext Age</th>
              <th style="min-width:60px">Total</th>
              <th style="min-width:40px">Tot Annl %</th>
              <th style="min-width:40px">Wgt Age</th>
              <th style="min-width:60px">Unaccounted</th>
             </tr>
          </thead>
          <tbody>
            <tr class="highlight" data-month="Jul2026">
              <td align="middle">1</td>
              <td>Jul2026</td>
              <td align="right">0.50</td>
              <td align="right">1.00</td>
              <td align="right">0.11</td>
              <td align="right">3.00</td>
              <td align="right">0</td>
              <td align="right">0</td>
              <td align="right">2.7</td>
              <td align="right">2.00</td>
              <td align="right">0</td>
              <td align="right">0</td>
              <td align="right">1.7</td>
              <td align="right">5.00</td>
              <td align="right">1.2</td>
              <td align="right">2.2</td>
              <td align="right">0.15</td>
            </tr>
            <tr class="highlight" data-month="Jun2026">
              <td align="middle">2</td>
              <td>Jun2026</td>
              <td align="right">0.51</td>
              <td align="right">1.01</td>
              <td align="right">1.52</td>
              <td align="right">2.50</td>
              <td align="right">0</td>
              <td align="right">0</td>
              <td align="right">2.8</td>
              <td align="right">1.00</td>
              <td align="right">0.1</td>
              <td align="right">20</td>
              <td align="right">1.8</td>
              <td align="right">3.50</td>
              <td align="right">1.4</td>
              <td align="right">2.4</td>
              <td align="right">0.10</td>
            </tr>
          </tbody>
        </table>
      </div>`
    );
    const svg = element.shadowRoot!.querySelector('.index-chart svg');
    expect(svg).to.exist;
    expect(svg!.getAttribute('data-chart-mode')).to.equal('absolute');
    expect(svg!.querySelector('path.area-internal')).to.exist;
    expect(svg!.querySelector('path.area-external')).to.exist;
    expect(svg!.querySelector('path.line-total')).to.exist;

    const buttons = element.shadowRoot!.querySelector('period-buttons');
    expect(buttons).to.exist;
    await buttons!.updateComplete;
    const button = buttons!.shadowRoot!.querySelector('[key="MONTH_9"]') as HTMLElement;
    expect(button).to.exist;
    setTimeout(() => {
      button.click();
    });
    const {detail} = await oneEvent(element, 'month-range-change');
    // 9 months back from Jul2026 is Nov2025.
    expect(detail.startMonth.toString()).to.equal('Nov2025');
    expect(detail.endMonth.toString()).to.equal('Jul2026');

    const closeBtn = element.shadowRoot!.querySelector<HTMLButtonElement>('button.close-btn')!;
    setTimeout(() => closeBtn.click());
    const closeEvent = await oneEvent(element, 'close');
    expect(closeEvent.type).to.equal('close');
  });

  it('toggles between Absolute ($) and Relative (%) modes', async () => {
    const months = ['Jul2026', 'Jun2026', 'May2026'];
    const monthlyData: GqlMonthTransferSummary[] = [
      makeMonthData({
        totalInternalTransfers: 1_200_000,
        totalExternalTransfers: 150_000,
        totalTransfers: 1_350_000,
      }),
      makeMonthData({
        totalInternalTransfers: 1_100_000,
        totalExternalTransfers: -50_000,
        totalTransfers: 1_050_000,
      }),
      makeMonthData({
        totalInternalTransfers: 1_000_000,
        totalExternalTransfers: 0,
        totalTransfers: 1_000_000,
      }),
    ];

    const element = await fixture<TransfersSummaryTooltip>(
      html`<transfers-summary-tooltip
        .accountPath=${'john/investing/brokerage'}
        .months=${months}
        .monthlyData=${monthlyData}
      ></transfers-summary-tooltip>`
    );

    const root = element.shadowRoot!;
    expect(root.querySelector('.readout-total')!.textContent).to.equal('Total: +$3,500.00');
    expect(root.querySelector('.readout-internal')!.textContent).to.equal('Internal: +$2,000.00');
    expect(root.querySelector('.readout-external')!.textContent).to.equal('External: +$1,500.00');

    const relBtn = root.querySelector<HTMLButtonElement>('button[data-mode="relative"]')!;
    relBtn.click();
    await element.updateComplete;

    expect(relBtn.getAttribute('aria-pressed')).to.equal('true');
    expect(root.querySelector('.index-chart svg')!.getAttribute('data-chart-mode')).to.equal(
      'relative'
    );
    expect(root.querySelector('.readout-total')!.textContent).to.equal('Total: 135.0% (+35.0%)');
    expect(root.querySelector('.readout-internal')!.textContent).to.equal('Internal: +20.0%');
    expect(root.querySelector('.readout-external')!.textContent).to.equal('External: +15.0%');
    expect(root.querySelector('.readout-baseline')!.textContent).to.equal(
      'Start May2026 = 100% ($10,000.00)'
    );

    const absBtn = root.querySelector<HTMLButtonElement>('button[data-mode="absolute"]')!;
    absBtn.click();
    await element.updateComplete;
    expect(absBtn.getAttribute('aria-pressed')).to.equal('true');
    expect(root.querySelector('.index-chart svg')!.getAttribute('data-chart-mode')).to.equal(
      'absolute'
    );
    expect(root.querySelector('.readout-total')!.textContent).to.equal('Total: +$3,500.00');
  });

  it('synchronizes chart hover with table row highlight and table row hover with chart crosshair', async () => {
    const accountPath = 'john/internal/test-account1';
    const months: string[] = ['Jul2026', 'Jun2026', 'May2026'];
    const monthlyData: GqlMonthTransferSummary[] = [
      makeMonthData({
        totalInternalTransfers: 200_000,
        totalExternalTransfers: 100_000,
        totalTransfers: 300_000,
      }),
      makeMonthData({
        totalInternalTransfers: 150_000,
        totalExternalTransfers: 50_000,
        totalTransfers: 200_000,
      }),
      makeMonthData({
        totalInternalTransfers: 100_000,
        totalExternalTransfers: 0,
        totalTransfers: 100_000,
      }),
    ];

    const element = await fixture<TransfersSummaryTooltip>(
      html`<transfers-summary-tooltip
        .accountPath=${accountPath}
        .months=${months}
        .monthlyData=${monthlyData}
      ></transfers-summary-tooltip>`
    );

    const root = element.shadowRoot!;
    const svg = root.querySelector('.index-chart svg') as SVGSVGElement;
    expect(svg).to.exist;
    const rule = svg.querySelector('line.rule-line')!;
    expect(rule).to.exist;

    const mayRow = root.querySelector<HTMLTableRowElement>('tbody tr[data-month="May2026"]')!;
    const junRow = root.querySelector<HTMLTableRowElement>('tbody tr[data-month="Jun2026"]')!;
    const tbody = root.querySelector('tbody')!;
    expect(mayRow.classList.contains('synced-highlight')).to.equal(false);

    // 1. Chart hover highlights the matching table row and updates readout
    const initialTransform = rule.getAttribute('transform');
    const rect = svg.getBoundingClientRect();
    svg.dispatchEvent(
      new MouseEvent('mousemove', {clientX: rect.left + 10, clientY: rect.top + 50, bubbles: true})
    );
    expect(rule.getAttribute('transform')).not.to.equal(initialTransform);
    expect(root.querySelector('.readout-month')!.textContent).to.equal('May2026');
    expect(root.querySelector('.readout-total')!.textContent).to.equal('Total: $0.00');
    expect(mayRow.classList.contains('synced-highlight')).to.equal(true);
    expect(junRow.classList.contains('synced-highlight')).to.equal(false);

    // Leaving chart resets readout and clears synced row highlight
    svg.dispatchEvent(new MouseEvent('mouseleave', {bubbles: true}));
    expect(root.querySelector('.readout-month')!.textContent).to.equal('Jul2026');
    expect(root.querySelector('.readout-total')!.textContent).to.equal('Total: +$2,000.00');
    expect(mayRow.classList.contains('synced-highlight')).to.equal(false);

    // 2. Hovering a table row moves chart crosshair, vertical focus dots, and readout to that month
    const totalDot = svg.querySelector('circle.focus-dot-total')!;
    const initialDotX = totalDot.getAttribute('cx');
    junRow.dispatchEvent(new MouseEvent('mouseenter', {bubbles: false}));
    expect(root.querySelector('.readout-month')!.textContent).to.equal('Jun2026');
    expect(root.querySelector('.readout-total')!.textContent).to.equal('Total: +$1,000.00');
    expect(root.querySelector('.readout-internal')!.textContent).to.equal('Internal: +$500.00');
    expect(root.querySelector('.readout-external')!.textContent).to.equal('External: +$500.00');
    expect(totalDot.getAttribute('cx')).not.to.equal(initialDotX);

    // Leaving tbody resets chart back to latest month (Jul2026)
    tbody.dispatchEvent(new MouseEvent('mouseleave', {bubbles: false}));
    expect(root.querySelector('.readout-month')!.textContent).to.equal('Jul2026');
    expect(totalDot.getAttribute('cx')).to.equal(initialDotX);
  });

  it('scrolls the table container when more than 36 rows are rendered and keeps synced row in view', async () => {
    const latest = Month.fromString('Dec2026');
    const months: string[] = [];
    const monthlyData: GqlMonthTransferSummary[] = [];
    for (let i = 0; i < 60; i++) {
      months.push(latest.previous(i).toString());
      const remaining = 60 - i;
      monthlyData.push(
        makeMonthData({
          totalInternalTransfers: remaining * 10_000,
          totalExternalTransfers: remaining * 2_000,
          totalTransfers: remaining * 12_000,
        })
      );
    }

    const element = await fixture<TransfersSummaryTooltip>(
      html`<transfers-summary-tooltip
        .accountPath=${'john/investing/long-history'}
        .months=${months}
        .monthlyData=${monthlyData}
      ></transfers-summary-tooltip>`
    );

    const root = element.shadowRoot!;
    const scrollBox = root.querySelector<HTMLElement>('.table-scroll')!;
    expect(scrollBox).to.exist;
    expect(scrollBox.scrollHeight).to.be.greaterThan(scrollBox.clientHeight);
    expect(scrollBox.scrollTop).to.equal(0);

    // Hovering near the left edge of the chart targets the earliest month (row 60),
    // which is below the visible 36-row window and should scroll the table container down.
    const svg = root.querySelector<SVGSVGElement>('.index-chart svg')!;
    const rect = svg.getBoundingClientRect();
    svg.dispatchEvent(
      new MouseEvent('mousemove', {clientX: rect.left + 10, clientY: rect.top + 50, bubbles: true})
    );
    expect(scrollBox.scrollTop).to.be.greaterThan(0);

    // Hovering near the right edge targets the latest month (row 1) and scrolls back up.
    svg.dispatchEvent(
      new MouseEvent('mousemove', {clientX: rect.right - 10, clientY: rect.top + 50, bubbles: true})
    );
    expect(scrollBox.scrollTop).to.equal(0);
  });

  it('hides chart panel when only one month is present', async () => {
    const element = await fixture<TransfersSummaryTooltip>(
      html`<transfers-summary-tooltip
        .accountPath=${'john/internal/test-account1'}
        .months=${['Jul2026']}
        .monthlyData=${[makeMonthData({totalInternalTransfers: 100, totalTransfers: 100})]}
      ></transfers-summary-tooltip>`
    );

    expect(element.shadowRoot!.querySelector('.chart-panel')).to.equal(null);
    expect(element.shadowRoot!.querySelector('table')).to.exist;
  });

  it('renders empty without throwing when months array is empty', async () => {
    const element = await fixture<TransfersSummaryTooltip>(
      html`<transfers-summary-tooltip
        .accountPath=${'john/internal/test-account1'}
        .months=${[]}
        .monthlyData=${[]}
      ></transfers-summary-tooltip>`
    );

    expect(element.shadowRoot!.querySelector('table')).to.equal(null);
    expect(element.shadowRoot!.querySelector('period-buttons')).to.equal(null);
  });
});
