import {LitElement, css, html, nothing} from 'lit';
import {classMap, type ClassInfo} from 'lit/directives/class-map.js';
import {styleMap} from 'lit/directives/style-map.js';
import {customElement, property} from 'lit/decorators.js';

import {currency, dateFormat, formatCadence, formatOrdinalDay} from '../format';
import {type GqlRecurringGroup, type GqlRecurringTransaction} from '../gql_types';
import {type RecurringHighlightKey} from '../utils';
import {
  balanceProjectedClass,
  copyAmountToClipboard,
  renderTooltipHeader,
  transactionCode,
  transactionColorStyle,
} from './tooltip-helpers';
import {tooltipSharedStyles} from './tooltip-styles';

@customElement('recurring-tooltip')
export class RecurringTooltip extends LitElement {
  static override styles = [
    tooltipSharedStyles,
    css`
      .summary-bar {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        padding: 3px 5px;
        margin-bottom: 4px;
        background-color: #f6f8fa;
        border: 1px solid #d0d7de;
        border-radius: 3px;
        color: #24292f;
        font-size: 10px;
      }
      .summary-item b {
        color: #1f2328;
      }
      table {
        table-layout: auto;
        width: auto;
        min-width: 390px;
        max-width: 470px;
      }
      th {
        text-align: left;
      }
      tr.current-occurrence {
        background-color: #fff3b0;
        font-weight: 700;
      }
      tr.current-occurrence td:first-child {
        border-left: 3px solid #0969da;
      }
      .other-account-tag {
        display: inline-block;
        margin-left: 4px;
        padding: 0 4px;
        border-radius: 3px;
        background-color: #eaeef2;
        border: 1px solid #c5ccd3;
        color: #57606a;
        font-size: 85%;
        font-weight: 400;
      }
      .projected,
      .confirmed {
        cursor: pointer;
      }
    `,
  ];

  @property({attribute: false})
  group: GqlRecurringGroup | undefined = undefined;

  @property({attribute: false})
  highlightKey: RecurringHighlightKey | undefined = undefined;

  onCloseButton() {
    this.dispatchEvent(new CustomEvent('close'));
  }

  copyToClipBoard(amount: number | null | undefined) {
    copyAmountToClipboard(this, amount);
  }

  private isHighlighted(t: GqlRecurringTransaction): boolean {
    if (!this.highlightKey) return false;
    return (
      dateFormat(t.balance?.date) === this.highlightKey.date &&
      (t.balance?.amount ?? 0) === this.highlightKey.amount &&
      (t.description ?? '') === this.highlightKey.description
    );
  }

  override render() {
    if (!this.group) {
      return nothing;
    }

    const cadenceLabel = formatCadence(this.group.cadence);

    return html`
      ${renderTooltipHeader(
        this.group.label,
        'Close recurring transactions',
        () => this.onCloseButton(),
        html`<span class="cadence-pill meta-pill"
          >${cadenceLabel} &middot; ${this.group.occurrenceCount}</span
        >`
      )}
      <div class="summary-bar">
        ${
          this.group.isFixedAmount
            ? html`<span class="summary-item"
                ><b>Fixed:</b> ${currency(this.group.averageAmount)}</span
              >`
            : html`<span class="summary-item">
                <b>Avg:</b> ${currency(this.group.averageAmount)} (${currency(this.group.minAmount)}
                &ndash; ${currency(this.group.maxAmount)})
              </span>`
        }
        <span class="summary-item"><b>Total:</b> ${currency(this.group.totalAmount)}</span>
        ${
          this.group.typicalDayOfMonth != null
            ? html`<span class="summary-item"
                ><b>Typical:</b> ~${formatOrdinalDay(this.group.typicalDayOfMonth)}</span
              >`
            : nothing
        }
      </div>
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Account / Description</th>
            <th>Type</th>
            <th style="text-align:right">Amount</th>
            <th>Date</th>
            <th>Month</th>
          </tr>
        </thead>
        <tbody>
          ${this.group.transactions.map((t, index) => {
            const rowClasses: ClassInfo = {
              highlight: true,
              'current-occurrence': this.isHighlighted(t),
            };
            return html`<tr class=${classMap(rowClasses)}>
              <td>${index + 1}</td>
              <td>
                ${t.counterpartyAccountName}
                <span style="font-size:85%">${t.description}</span>
                ${
                  !t.isCurrentAccount
                    ? html`<span class="other-account-tag"
                        >${t.fromAccountName} &#x2192; ${t.toAccountName}</span
                      >`
                    : nothing
                }
              </td>
              <td align="middle" style=${styleMap(transactionColorStyle(t))}>
                ${transactionCode(t)}
              </td>
              <td
                class=${classMap(balanceProjectedClass(t.balance))}
                title="Click to copy amount"
                @click="${() => this.copyToClipBoard(t.balance?.amount)}"
              >
                ${currency(t.balance?.amount)}
              </td>
              <td align="middle">${dateFormat(t.balance?.date)}</td>
              <td align="middle">${String(t.month)}</td>
            </tr>`;
          })}
        </tbody>
      </table>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'recurring-tooltip': RecurringTooltip;
  }
}
