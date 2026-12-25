import {LitElement, css, html, nothing, type PropertyValues, type TemplateResult} from 'lit';
import {customElement, property, state} from 'lit/decorators.js';
import {type StatementEntry} from '../utils';
import {dateFormat, currency} from '../format';
import {classMap} from 'lit/directives/class-map.js';
import {type GqlSummaryStatement} from '../gql_types';
import {Month} from '../month';
import {
  sortSummaryEntries,
  updateSummarySortOrder,
  type SummarySortColumn,
  type SummarySortCriterion,
} from '../summary-sort';

import './period-buttons';
import {balanceProjectedClass, renderSortableHeader, renderTooltipHeader} from './tooltip-helpers';
import {tooltipSharedStyles} from './tooltip-styles';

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

  private sortedEntries: StatementEntry[] = [];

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

  protected override willUpdate(changedProperties: PropertyValues) {
    if (changedProperties.has('statementEntries') || changedProperties.has('sortOrder')) {
      this.sortedEntries = sortSummaryEntries(this.statementEntries, this.sortOrder);
    }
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

  override render() {
    const sortedEntries = this.sortedEntries;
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
      </div>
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
        <tbody>
          ${sortedEntries.map(
            (e, index) =>
              html`<tr class="highlight">
                <td>${index + 1} ${e.name.split('/').pop()}</td>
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
              </tr>`
          )}
          <tr class="total-row">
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
