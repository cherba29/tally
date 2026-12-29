import {LitElement, css, html, nothing, type PropertyValues, type TemplateResult} from 'lit';
import {customElement, property, state} from 'lit/decorators.js';
import {classMap} from 'lit/directives/class-map.js';
import {currency, dateFormat} from '../format';
import {type GqlFlowGraph, type GqlSummaryStatement} from '../gql_types';
import {Month} from '../month';
import {
  sortSummaryEntries,
  updateSummarySortOrder,
  type SummarySortColumn,
  type SummarySortCriterion,
} from '../summary-sort';
import {type StatementEntry} from '../utils';

import './period-buttons';
import {
  renderBalanceFlowSankey,
  type RenderedSankeyChart,
  type SankeyFocusInfo,
} from './balance-flow-sankey';
import {balanceProjectedClass, renderSortableHeader, renderTooltipHeader} from './tooltip-helpers';
import {tooltipSharedStyles} from './tooltip-styles';
import {formatDollars} from './transfers-growth-chart';

export interface MonthRangeChange {
  accountName: string;
  startMonth: Month | undefined;
  endMonth: Month;
}

@customElement('balance-summary-tooltip')
export class BalanceSummaryTooltip extends LitElement {
  static override styles = [
    tooltipSharedStyles,
    css`
      .flow-toggle-btn {
        margin-left: auto;
        padding: 1px 6px;
        font-size: 10px;
        border: 1px solid #c5ccd3;
        border-radius: 3px;
        background-color: #fff;
        color: #1f2328;
        cursor: pointer;
      }
      .flow-toggle-btn:hover {
        background-color: #eaeef2;
      }
      .flow-toggle-btn.active {
        background-color: #1f6feb;
        border-color: #0969da;
        color: #fff;
        font-weight: 700;
        box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.25);
      }
      .flow-chart-panel {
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
        gap: 4px 12px;
        padding: 5px 10px;
        border-bottom: 1px solid #eaeef2;
        background: #f6f8fa;
        font-size: 10.5px;
        font-variant-numeric: tabular-nums;
      }
      .readout-info {
        display: inline-flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px 8px;
      }
      .readout-title {
        font-weight: 700;
        color: #1f2328;
      }
      .readout-amount {
        font-weight: 600;
        color: #0969da;
      }
      .readout-subtitle {
        color: #57606a;
      }
      .readout-legend {
        display: inline-flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 3px 8px;
        font-size: 9.5px;
        color: #57606a;
      }
      .legend-item {
        display: inline-flex;
        align-items: center;
        gap: 3px;
      }
      .legend-dot {
        display: inline-block;
        width: 8px;
        height: 8px;
        border-radius: 2px;
      }
      .legend-source {
        background: #2da44e;
      }
      .legend-account {
        background: #1f6feb;
      }
      .legend-target {
        background: #e38b29;
      }
      .legend-retained {
        background: #0e8a70;
      }
      .legend-drawdown {
        background: #d1242f;
      }
      .sankey-chart {
        padding: 4px 2px;
      }
      tr.highlight.synced-highlight {
        background-color: #40c340;
      }
      tr.total-row td {
        background-color: #f6f8fa;
        font-weight: 700;
      }
      tr.total-row td.projected {
        background-color: #ddf;
      }
      tr.total-row td.confirmed {
        background-color: #dd4;
      }
    `,
  ];

  @state()
  private sortOrder: SummarySortCriterion[] = [];

  @state()
  private showFlowChart: boolean = true;

  private sortedEntries: StatementEntry[] = [];
  private renderedSankey: RenderedSankeyChart | null = null;
  private highlightedRow: HTMLTableRowElement | null = null;

  @property({attribute: false})
  accountName: string = '';

  @property({attribute: false})
  startMonth: Month | undefined = undefined;

  @property({attribute: false})
  endMonth!: Month;

  @property({attribute: false})
  statementEntries: StatementEntry[] = [];

  @property({attribute: false})
  summary: GqlSummaryStatement | undefined = undefined;

  @property({attribute: false})
  flows: GqlFlowGraph | undefined = undefined;

  private hasFlowData(): boolean {
    return Boolean(this.flows && this.flows.nodes.length > 0 && this.flows.links.length > 0);
  }

  protected override willUpdate(changedProperties: PropertyValues) {
    if (changedProperties.has('statementEntries') || changedProperties.has('sortOrder')) {
      this.sortedEntries = sortSummaryEntries(this.statementEntries, this.sortOrder);
    }
  }

  protected override updated(changedProperties: PropertyValues) {
    if (changedProperties.has('flows') || changedProperties.has('showFlowChart')) {
      this.renderSankeyChart();
    } else if (changedProperties.has('sortOrder') || changedProperties.has('statementEntries')) {
      this.highlightTableRow(null);
    }
  }

  private renderSankeyChart() {
    this.highlightTableRow(null);
    const container = this.shadowRoot?.querySelector('.sankey-chart');
    if (!container || !this.showFlowChart || !this.hasFlowData()) {
      this.renderedSankey = null;
      container?.replaceChildren();
      return;
    }
    const rendered = renderBalanceFlowSankey(this.flows, {
      onFocusInfo: (info) => this.updateReadout(info),
      onHoverAccount: (accountName) => this.highlightTableRow(accountName),
    });
    this.renderedSankey = rendered;
    if (rendered) {
      container.replaceChildren(rendered.svg);
    } else {
      container.replaceChildren();
    }
  }

  private updateReadout(info: SankeyFocusInfo) {
    const root = this.shadowRoot;
    if (!root) {
      return;
    }
    const titleEl = root.querySelector('.readout-title');
    const amountEl = root.querySelector('.readout-amount');
    const subtitleEl = root.querySelector('.readout-subtitle');
    if (!titleEl || !amountEl || !subtitleEl) {
      return;
    }
    titleEl.textContent = info.title;
    amountEl.textContent = formatDollars(info.amount);
    subtitleEl.textContent = info.subtitle;
  }

  private highlightTableRow(accountName: string | null) {
    if (this.highlightedRow) {
      this.highlightedRow.classList.remove('synced-highlight');
      this.highlightedRow = null;
    }
    if (!accountName || !this.shadowRoot) {
      return;
    }
    const rows = this.shadowRoot.querySelectorAll<HTMLTableRowElement>('tbody tr[data-account]');
    for (const row of rows) {
      if (row.dataset['account'] === accountName) {
        row.classList.add('synced-highlight');
        this.highlightedRow = row;
        break;
      }
    }
  }

  private onRowMouseEnter(accountName: string) {
    this.renderedSankey?.focusAccount(accountName);
  }

  private onTotalRowMouseEnter() {
    this.renderedSankey?.focusAccount(null);
  }

  private onTableMouseLeave() {
    this.renderedSankey?.focusAccount(null);
  }

  private toggleFlowChart() {
    this.showFlowChart = !this.showFlowChart;
  }

  switchView(e: CustomEvent) {
    this.dispatchEvent(
      new CustomEvent<MonthRangeChange>('month-range-change', {
        detail: {
          accountName: this.accountName,
          startMonth: e.detail.startMonth,
          endMonth: e.detail.endMonth,
        },
      })
    );
  }

  onCloseButton() {
    this.dispatchEvent(new CustomEvent('close'));
  }

  private onSortColumnClick(column: SummarySortColumn) {
    this.sortOrder = updateSummarySortOrder(this.sortOrder, column);
  }

  private renderSortableHeader(
    column: SummarySortColumn,
    label: string | TemplateResult,
    plainLabel: string,
    minWidth: string
  ) {
    return renderSortableHeader({
      column,
      label,
      plainLabel,
      sortOrder: this.sortOrder,
      onClick: (col) => this.onSortColumnClick(col),
      minWidth,
    });
  }

  private renderFlowChartPanel() {
    if (!this.hasFlowData() || !this.showFlowChart) {
      return nothing;
    }
    return html`
      <div class="flow-chart-panel">
        <div class="chart-readout">
          <div class="readout-info">
            <span class="readout-title"></span>
            <span class="readout-amount"></span>
            <span class="readout-subtitle"></span>
          </div>
          <div class="readout-legend" aria-hidden="true">
            <span class="legend-item"><span class="legend-dot legend-source"></span>Inflow</span>
            <span class="legend-item"><span class="legend-dot legend-account"></span>Account</span>
            <span class="legend-item"><span class="legend-dot legend-target"></span>Outflow</span>
            <span class="legend-item"
              ><span class="legend-dot legend-retained"></span>Retained</span
            >
            <span class="legend-item"
              ><span class="legend-dot legend-drawdown"></span>Drawdown</span
            >
          </div>
        </div>
        <div class="sankey-chart"></div>
      </div>
    `;
  }

  override render() {
    const sortedEntries = this.sortedEntries;
    const hasFlows = this.hasFlowData();
    const rangePill = html`<span class="meta-pill"
      >${
        this.startMonth
          ? html`${this.startMonth} &ndash; ${this.endMonth}`
          : this.endMonth
            ? html`All &ndash; ${this.endMonth}`
            : html`&ndash;`
      }</span
    >`;
    return html`
      ${renderTooltipHeader(
        this.accountName,
        'Close summary',
        () => this.onCloseButton(),
        rangePill
      )}
      <div class="controls-bar">
        <period-buttons
          .currentMonth=${this.endMonth}
          @button-click=${this.switchView}
        ></period-buttons>
        ${
          hasFlows
            ? html`<button
                type="button"
                class=${classMap({'flow-toggle-btn': true, active: this.showFlowChart})}
                aria-pressed=${this.showFlowChart ? 'true' : 'false'}
                @click=${this.toggleFlowChart}
              >
                Flow Diagram
              </button>`
            : nothing
        }
      </div>
      ${this.renderFlowChartPanel()}
      <table>
        <thead>
          <tr>
            ${this.renderSortableHeader('account', 'Account', 'Account', '170px')}
            ${this.renderSortableHeader('startDate', 'Start Date', 'Start Date', '60px')}
            ${this.renderSortableHeader('startBalance', html`Start<br />Balance`, 'Start Balance', '50px')}
            ${this.renderSortableHeader('endDate', 'End Date', 'End Date', '60px')}
            ${this.renderSortableHeader('endBalance', html`End<br />Balance`, 'End Balance', '50px')}
            ${this.renderSortableHeader('change', 'Change', 'Change', '50px')}
            ${this.renderSortableHeader('percentChange', html`Prct<br />Change`, 'Prct Change', '50px')}
            ${this.renderSortableHeader(
              'annualizedPercentChange',
              html`An Prct<br />Change`,
              'An Prct Change',
              '50px'
            )}
            ${this.renderSortableHeader('inFlows', 'Inflows', 'Inflows', '50px')}
            ${this.renderSortableHeader('outFlows', 'OutFlows', 'OutFlows', '50px')}
            ${this.renderSortableHeader('addSub', 'AddSub', 'AddSub', '50px')}
            ${this.renderSortableHeader('income', 'Income', 'Income', '50px')}
            ${this.renderSortableHeader('expenses', 'Expenses', 'Expenses', '50px')}
            ${this.renderSortableHeader('transfers', 'Transfers', 'Transfers', '50px')}
            ${this.renderSortableHeader('unaccounted', 'Unaccounted', 'Unaccounted', '50px')}
          </tr>
        </thead>
        <tbody @mouseleave=${this.onTableMouseLeave}>
          ${sortedEntries.map((e, index) => {
            const shortName = e.name.split('/').pop() ?? e.name;
            return html`<tr
              class="highlight"
              data-account=${shortName}
              @mouseenter=${() => this.onRowMouseEnter(shortName)}
            >
              <td>${index + 1} ${shortName}</td>
              <td align="middle">${dateFormat(e.stmt.startBalance?.date)}</td>
              <td class=${classMap(balanceProjectedClass(e.stmt.startBalance))}>
                ${currency(e.stmt.startBalance?.amount)}
              </td>
              <td align="middle">${dateFormat(e.stmt.endBalance?.date)}</td>
              <td class=${classMap(balanceProjectedClass(e.stmt.endBalance))}>
                ${currency(e.stmt.endBalance?.amount)}
              </td>
              <td align="right">${currency(e.stmt.change)}</td>
              <td align="right">${e.stmt.percentChange}</td>
              <td align="right">${e.stmt.annualizedPercentChange}</td>
              <td align="right">${currency(e.stmt.inFlows)}</td>
              <td align="right">${currency(e.stmt.outFlows)}</td>
              <td align="right">${currency(e.stmt.addSub)}</td>
              <td align="right">${currency(e.stmt.income)}</td>
              <td align="right">${currency(e.stmt.totalPayments)}</td>
              <td align="right">${currency(e.stmt.totalTransfers)}</td>
              <td align="right">${currency(e.stmt.unaccounted)}</td>
            </tr>`;
          })}
          <tr class="total-row" @mouseenter=${this.onTotalRowMouseEnter}>
            <td><b>Total</b></td>
            <td align="middle">${dateFormat(this.summary?.startBalance?.date)}</td>
            <td class=${classMap(balanceProjectedClass(this.summary?.startBalance))}>
              ${currency(this.summary?.startBalance?.amount)}
            </td>
            <td align="middle">${dateFormat(this.summary?.endBalance?.date)}</td>
            <td class=${classMap(balanceProjectedClass(this.summary?.endBalance))}>
              ${currency(this.summary?.endBalance?.amount)}
            </td>
            <td align="right">${currency(this.summary?.change)}</td>
            <td align="right">${this.summary?.percentChange ?? nothing}</td>
            <td align="right">${this.summary?.annualizedPercentChange ?? nothing}</td>
            <td align="right">${currency(this.summary?.inFlows)}</td>
            <td align="right">${currency(this.summary?.outFlows)}</td>
            <td align="right">${currency(this.summary?.addSub)}</td>
            <td align="right">${currency(this.summary?.income)}</td>
            <td align="right">${currency(this.summary?.totalPayments)}</td>
            <td align="right">${currency(this.summary?.totalTransfers)}</td>
            <td align="right">${currency(this.summary?.unaccounted)}</td>
          </tr>
        </tbody>
      </table>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'balance-summary-tooltip': BalanceSummaryTooltip;
  }
}
