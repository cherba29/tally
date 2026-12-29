import {LitElement, css, html, nothing, type PropertyValues} from 'lit';
import {customElement, property, state} from 'lit/decorators.js';
import {classMap} from 'lit/directives/class-map.js';
import {currency} from '../format';
import {type GqlMonthTransferSummary} from '../gql_types';
import {Month} from '../month';

import './period-buttons';
import {renderTooltipHeader} from './tooltip-helpers';
import {tooltipSharedStyles} from './tooltip-styles';
import {
  formatDollars,
  formatIndexPercent,
  formatSignedDollars,
  formatSignedPercent,
  prepareGrowthSeries,
  renderDivergingGrowthChart,
  type ChartScaleMode,
  type GrowthDataPoint,
  type PreparedGrowthSeries,
  type RenderedGrowthChart,
} from './transfers-growth-chart';

export interface TransfersSummaryMonthRangeChange {
  accountPath: string;
  startMonth: Month | undefined;
  endMonth: Month;
}

@customElement('transfers-summary-tooltip')
export class TransfersSummaryTooltip extends LitElement {
  static override styles = [
    tooltipSharedStyles,
    css`
      .scale-toggle {
        margin-left: auto;
        display: inline-flex;
        align-items: center;
        gap: 2px;
      }
      .scale-toggle button {
        padding: 1px 6px;
        font-size: 10px;
        border: 1px solid #c5ccd3;
        border-radius: 3px;
        background-color: #fff;
        color: #1f2328;
        cursor: pointer;
      }
      .scale-toggle button:hover {
        background-color: #eaeef2;
      }
      .scale-toggle button.active {
        background-color: #1f6feb;
        border-color: #0969da;
        color: #fff;
        font-weight: 700;
        box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.25);
      }
      .scale-toggle button.active:hover {
        background-color: #1a62d6;
      }
      .chart-panel {
        margin: 6px 0;
        background: #fff;
        border: 1px solid #d0d7de;
        border-radius: 3px;
      }
      .chart-readout {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 6px 12px;
        padding: 5px 10px;
        border-bottom: 1px solid #eaeef2;
        background: #f6f8fa;
        font-size: 10.5px;
        font-variant-numeric: tabular-nums;
      }
      .readout-metrics {
        display: inline-flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px 12px;
      }
      .readout-month {
        font-weight: 700;
        min-width: 52px;
      }
      .readout-item {
        display: inline-flex;
        align-items: center;
        gap: 4px;
      }
      .swatch-line {
        display: inline-block;
        width: 11px;
        height: 2.5px;
        background: #1f2328;
        border-radius: 1px;
      }
      .swatch-box {
        display: inline-block;
        width: 9px;
        height: 9px;
        border-radius: 1.5px;
        border: 1px solid;
      }
      .swatch-internal {
        background: rgba(47, 129, 247, 0.55);
        border-color: #1f6feb;
      }
      .swatch-external {
        background: rgba(227, 139, 41, 0.6);
        border-color: #c26d13;
      }
      .readout-baseline {
        font-size: 9.5px;
        color: #57606a;
      }
      .index-chart {
        padding: 2px 0;
      }
      .table-scroll {
        /* Sticky header (~30px) + 36 data rows (~17px each) */
        max-height: calc(30px + 36 * 17px);
        overflow-y: auto;
        overflow-x: auto;
        border: 1px solid #c3c3c3;
      }
      .table-scroll table {
        border-collapse: separate;
        border-spacing: 0;
        width: 100%;
      }
      .table-scroll th,
      .table-scroll td {
        border-left: 1px solid #c3c3c3;
        border-top: none;
        border-bottom: 1px solid #c3c3c3;
      }
      .table-scroll th:first-child,
      .table-scroll td:first-child {
        border-left: none;
      }
      .table-scroll tbody tr:last-child td {
        border-bottom: none;
      }
      .table-scroll thead th {
        position: sticky;
        top: 0;
        z-index: 1;
        background-color: #f0f3f6;
      }
      tr.highlight.synced-highlight {
        background-color: #40c340;
      }
    `,
  ];

  @property({attribute: false})
  accountPath: string = '';

  @property({attribute: false})
  months: string[] = [];

  @property({attribute: false})
  monthlyData: GqlMonthTransferSummary[] = [];

  @state()
  private chartMode: ChartScaleMode = 'absolute';

  private currentSeries: PreparedGrowthSeries | null = null;
  private renderedChart: RenderedGrowthChart | null = null;
  private highlightedRow: HTMLTableRowElement | null = null;

  protected override willUpdate(changedProperties: PropertyValues) {
    if (changedProperties.has('months') || changedProperties.has('monthlyData')) {
      this.currentSeries = prepareGrowthSeries(this.months, this.monthlyData);
    }
  }

  protected override updated(changedProperties: PropertyValues) {
    if (
      changedProperties.has('months') ||
      changedProperties.has('monthlyData') ||
      changedProperties.has('chartMode')
    ) {
      this.renderChart();
    }
  }

  private renderChart() {
    this.highlightTableRow(null);
    const container = this.shadowRoot?.querySelector('.index-chart');
    if (!container) {
      this.renderedChart = null;
      return;
    }
    const series = this.currentSeries;
    if (!series) {
      this.renderedChart = null;
      container.replaceChildren();
      return;
    }
    const rendered = renderDivergingGrowthChart(series, this.chartMode, {
      onFocusPoint: (point) => this.updateReadout(point),
      onHoverMonth: (monthLabel) => this.highlightTableRow(monthLabel),
    });
    this.renderedChart = rendered;
    if (rendered) {
      container.replaceChildren(rendered.svg);
    } else {
      container.replaceChildren();
    }
  }

  private highlightTableRow(monthLabel: string | null) {
    if (this.highlightedRow) {
      this.highlightedRow.classList.remove('synced-highlight');
      this.highlightedRow = null;
    }
    if (!monthLabel || !this.shadowRoot) {
      return;
    }
    const rows = this.shadowRoot.querySelectorAll<HTMLTableRowElement>('tbody tr[data-month]');
    for (const row of rows) {
      if (row.dataset['month'] === monthLabel) {
        row.classList.add('synced-highlight');
        this.highlightedRow = row;
        this.scrollRowIntoView(row);
        break;
      }
    }
  }

  private scrollRowIntoView(row: HTMLTableRowElement) {
    const container = this.shadowRoot?.querySelector<HTMLElement>('.table-scroll');
    if (!container || container.scrollHeight <= container.clientHeight) {
      return;
    }
    const containerRect = container.getBoundingClientRect();
    const rowRect = row.getBoundingClientRect();
    const headerHeight = container.querySelector('thead')?.getBoundingClientRect().height ?? 0;
    const contentTop = containerRect.top + container.clientTop;
    const visibleTop = contentTop + headerHeight;
    const visibleBottom = contentTop + container.clientHeight;
    if (rowRect.top < visibleTop) {
      container.scrollTop -= visibleTop - rowRect.top;
    } else if (rowRect.bottom > visibleBottom) {
      container.scrollTop += rowRect.bottom - visibleBottom;
    }
  }

  private onRowMouseEnter(monthLabel: string) {
    this.renderedChart?.focusMonth(monthLabel);
  }

  private onTableMouseLeave() {
    this.renderedChart?.focusMonth(null);
  }

  private updateReadout(point: GrowthDataPoint) {
    const root = this.shadowRoot;
    if (!root) {
      return;
    }
    const monthEl = root.querySelector('.readout-month');
    const totalEl = root.querySelector('.readout-total');
    const internalEl = root.querySelector('.readout-internal');
    const externalEl = root.querySelector('.readout-external');
    if (!monthEl || !totalEl || !internalEl || !externalEl) {
      return;
    }

    monthEl.textContent = point.monthLabel;
    if (this.chartMode === 'relative' && point.totalPct !== null) {
      totalEl.textContent = `Total: ${formatIndexPercent(point.totalPct)} (${formatSignedPercent(point.deltaTotalPct!)})`;
      internalEl.textContent = `Internal: ${formatSignedPercent(point.internalPct!)}`;
      externalEl.textContent = `External: ${formatSignedPercent(point.externalPct!)}`;
    } else {
      totalEl.textContent = `Total: ${formatSignedDollars(point.deltaTotal)}`;
      internalEl.textContent = `Internal: ${formatSignedDollars(point.deltaInternal)}`;
      externalEl.textContent = `External: ${formatSignedDollars(point.deltaExternal)}`;
    }
  }

  private setChartMode(mode: ChartScaleMode) {
    if (this.chartMode !== mode) {
      this.chartMode = mode;
    }
  }

  onCloseButton() {
    this.dispatchEvent(new CustomEvent('close'));
  }

  switchView(e: CustomEvent) {
    this.dispatchEvent(
      new CustomEvent<TransfersSummaryMonthRangeChange>('month-range-change', {
        detail: {
          accountPath: this.accountPath,
          startMonth: e.detail.startMonth,
          endMonth: e.detail.endMonth,
        },
      })
    );
  }

  private renderChartPanel() {
    const series = this.currentSeries;
    if (!series) {
      return nothing;
    }
    const isRelative = this.chartMode === 'relative';
    const showReadout = !isRelative || series.canComputeRelative;
    const baselineLabel = isRelative
      ? `Start ${series.baseMonthLabel} = 100% (${formatDollars(series.baseTotal)})`
      : `Baseline ${series.baseMonthLabel} = $0 (${formatDollars(series.baseTotal)})`;

    return html`
      <div class="chart-panel">
        ${
          showReadout
            ? html`<div class="chart-readout">
                <div class="readout-metrics">
                  <span class="readout-month"></span>
                  <span class="readout-item">
                    <span class="swatch-line" aria-hidden="true"></span>
                    <span class="readout-total"></span>
                  </span>
                  <span class="readout-item">
                    <span class="swatch-box swatch-internal" aria-hidden="true"></span>
                    <span class="readout-internal"></span>
                  </span>
                  <span class="readout-item">
                    <span class="swatch-box swatch-external" aria-hidden="true"></span>
                    <span class="readout-external"></span>
                  </span>
                </div>
                <span class="readout-baseline">${baselineLabel}</span>
              </div>`
            : nothing
        }
        <div class="index-chart"></div>
      </div>
    `;
  }

  override render() {
    if (!this.months || this.months.length === 0) {
      return nothing;
    }
    const isAbsolute = this.chartMode === 'absolute';
    return html`
      ${renderTooltipHeader(this.accountPath, 'Close transfers summary', () =>
        this.onCloseButton()
      )}
      <div class="controls-bar">
        <period-buttons
          .currentMonth=${Month.fromString(this.months[0]!)}
          @button-click=${this.switchView}
        ></period-buttons>
        <div class="scale-toggle" role="group" aria-label="Chart scale mode">
          <button
            type="button"
            data-mode="absolute"
            class=${classMap({active: isAbsolute})}
            aria-pressed=${isAbsolute ? 'true' : 'false'}
            @click=${() => this.setChartMode('absolute')}
          >
            Absolute ($)
          </button>
          <button
            type="button"
            data-mode="relative"
            class=${classMap({active: !isAbsolute})}
            aria-pressed=${!isAbsolute ? 'true' : 'false'}
            @click=${() => this.setChartMode('relative')}
          >
            Relative (%)
          </button>
        </div>
      </div>
      ${this.renderChartPanel()}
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
          <tbody @mouseleave=${this.onTableMouseLeave}>
            ${this.monthlyData.map((data, index) => {
              const monthLabel = this.months[index] ?? '';
              return html`<tr
                class="highlight"
                data-month=${monthLabel}
                @mouseenter=${() => this.onRowMouseEnter(monthLabel)}
              >
                <td align="middle">${index + 1}</td>
                <td>${monthLabel}</td>
                <td align="right">${currency(data.internalTransfers)}</td>
                <td align="right">${currency(data.externalTransfers)}</td>
                <td align="right">${currency(data.totalMonthTransfers)}</td>
                <td align="right">${currency(data.totalInternalTransfers)}</td>
                <td align="right">${data.totalInternalTransfersPrct}</td>
                <td align="right">${data.totalInternalTransfersAnnualPrct}</td>
                <td align="right">${data.weightedInternalAge}</td>
                <td align="right">${currency(data.totalExternalTransfers)}</td>
                <td align="right">${data.totalExternalTransfersPrct}</td>
                <td align="right">${data.totalExternalTransfersAnnualPrct}</td>
                <td align="right">${data.weightedExternalAge}</td>
                <td align="right">${currency(data.totalTransfers)}</td>
                <td align="right">${data.totalAnnualPrct}</td>
                <td align="right">${data.weightedAge}</td>
                <td align="right">${currency(data.unaccounted)}</td>
              </tr>`;
            })}
          </tbody>
        </table>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'transfers-summary-tooltip': TransfersSummaryTooltip;
  }
}
