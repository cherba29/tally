import './expand-button';

import {LitElement, css, html, nothing, type PropertyValues} from 'lit';
import {customElement, property, state} from 'lit/decorators.js';
import {currency} from '../format';
import {type GqlAccount, type GqlTableRow, type GqlTableCell} from '../gql_types';
import {classMap, type ClassInfo} from 'lit/directives/class-map.js';
import {Month} from '../month';

export type CellClickEventData = {
  mouseEvent: MouseEvent;
  anchorRect?: DOMRect;
  rowId: string;
  account?: GqlAccount | null;
  month?: Month;
  isSummary?: boolean;
};

@customElement('summary-table')
export class SummaryTable extends LitElement {
  static override styles = css`
    body {
      font-size: 80%;
    }
    .account_type {
      font-weight: bold;
    }
    .change {
      font-family: 'Courier New', 'Lucida Console';
      font-size: 75%;
      color: #57606a;
    }
    .balance {
      font-family: 'Courier New', 'Lucida Console';
      color: #1f2328;
      cursor: pointer;
      white-space: nowrap;
      padding: 1px 4px;
    }
    .balance.summary-balance {
      font-weight: 700;
      font-size: 75%;
    }
    .balance.balance-unset {
      background-color: #f6f8fa;
      color: #8c959f;
    }
    .balance.has-pending-tx {
      background-color: #fffbeb;
    }
    .balance.projected {
      background-color: #e8f3ff;
      box-shadow: inset 2px 0 0 #54aeff;
    }
    .balance.coverage-projected {
      color: #9a6700;
      font-weight: 600;
      box-shadow: inset 2px 0 0 #dfb348;
    }
    .balance.projected.coverage-projected {
      background-color: #e8f3ff;
      color: #9a6700;
      font-weight: 600;
      box-shadow: inset 2px 0 0 #dfb348;
    }
    .balance.coverage-uncovered {
      color: #b33a3a;
      font-weight: 600;
      box-shadow: inset 2px 0 0 #e58a8a;
    }
    .balance.projected.coverage-uncovered {
      background-color: #e8f3ff;
      color: #b33a3a;
      font-weight: 600;
      box-shadow: inset 2px 0 0 #e58a8a;
    }
    .pending-tx-marker {
      display: inline-block;
      margin-right: 2px;
      font-size: 85%;
      font-weight: 700;
      color: #9a6700;
      vertical-align: baseline;
    }
    .unaccounted {
      font-family: 'Courier New', 'Lucida Console';
      font-size: 66%;
      color: #cf222e;
      background-color: #fff0ee;
      font-weight: 600;
      cursor: pointer;
    }
    .accounted {
      font-family: 'Courier New', 'Lucida Console';
      font-size: 66%;
      color: #1a7f37;
      cursor: pointer;
    }
    .add_sub {
      font-family: 'Courier New', 'Lucida Console';
      font-size: 66%;
      color: #24292f;
      cursor: pointer;
    }
    .closed {
      background-color: #eef1f4;
      background-image: repeating-linear-gradient(
        -45deg,
        #f3f5f7,
        #f3f5f7 4px,
        #e8ecf0 4px,
        #e8ecf0 8px
      );
    }
    .month-end {
      border-right: 2px solid #8c959f;
    }
    table {
      border: 2px solid #c5ccd3;
      border-collapse: separate;
      border-spacing: 0;
    }
    thead {
      position: sticky;
      top: 0;
      z-index: 2;
    }
    table td {
      border-left: 1px solid #d8dee4;
      border-top: 1px solid #d8dee4;
      padding: 1px 3px;
      vertical-align: middle;
    }
    tbody tr.total-row td {
      background-color: #fef9e7;
    }
    tbody tr.total-row td.balance.balance-unset {
      background-color: #f6f8fa;
    }
    tbody tr.total-row td.balance.projected {
      background-color: #e8f3ff;
    }
    tbody tr.total-row td.unaccounted {
      background-color: #fff0ee;
    }
    tbody tr.total-row td.closed {
      background-color: #eef1f4;
    }
    tbody tr.normal-row:hover td:not(.closed) {
      filter: brightness(0.97);
    }
    tbody td:first-child {
      position: sticky;
      left: 0;
      z-index: 1;
      background-color: #fff;
      border-left: none;
      border-right: 2px solid #c5ccd3;
      white-space: nowrap;
    }
    tbody tr.total-row td:first-child {
      background-color: #fef9e7;
    }
    table td.balance,
    td.unaccounted,
    td.add_sub,
    td.accounted,
    td.change {
      text-align: right;
    }
    table th {
      background-color: #f6f8fa;
      border-left: 1px solid #c3c3c3;
      border-bottom: 1px solid #c3c3c3;
      font-family: 'Times New Roman', Times, serif;
      font-size: 75%;
      padding: 2px;
      vertical-align: middle;
    }
    thead th:first-child {
      position: sticky;
      left: 0;
      z-index: 3;
      border-left: none;
      border-right: 2px solid #c3c3c3;
    }
    .month-completeness {
      font-size: 78%;
      font-weight: 600;
      margin-left: 3px;
      font-family: Arial, Helvetica, sans-serif;
    }
    .month-completeness.complete {
      color: #1a7f37;
    }
    .month-completeness.partial {
      color: #9a6700;
    }
    .month-completeness.low {
      color: #cf222e;
    }
  `;

  @property({attribute: false}) months: Array<Month | string> = [];
  @property({attribute: false}) monthCompleteness: number[] = [];
  @property({attribute: false}) rows: GqlTableRow[] = [];

  @state() private collapsedIds: Set<string> = new Set();
  @state() private expandedIds: Set<string> = new Set();
  private seenTotalIds: Set<string> = new Set();

  override willUpdate(changedProperties: PropertyValues<this>) {
    if (changedProperties.has('rows')) {
      let updatedCollapsed: Set<string> | undefined;
      this.rows.forEach((r, rowIdx) => {
        if (!r.isTotal) return;
        const key = this.getRowKey(r, rowIdx);
        if (!this.seenTotalIds.has(key)) {
          this.seenTotalIds.add(key);
          if (r.isInactive) {
            updatedCollapsed ??= new Set(this.collapsedIds);
            updatedCollapsed.add(key);
          }
        }
      });
      if (updatedCollapsed) {
        this.collapsedIds = updatedCollapsed;
      }
    }
  }

  private getRowKey(r: GqlTableRow, rowIdx: number): string {
    return r.id ?? r.account?.name ?? r.title ?? String(rowIdx);
  }

  onCellClick(
    mouseEvent: MouseEvent,
    rowId: string,
    month: string,
    isSummary: boolean
  ) {
    const anchorRect = (mouseEvent.currentTarget as HTMLElement | null)?.getBoundingClientRect();
    const options: CustomEventInit<CellClickEventData> = {
      detail: {
        mouseEvent,
        anchorRect,
        rowId: rowId,
        month: Month.fromString(month),
        isSummary,
      },
      bubbles: true,
      composed: true,
    };
    this.dispatchEvent(new CustomEvent('cellclick', options));
  }

  onAddSubCellClick(
    mouseEvent: MouseEvent,
    rowId: string,
    month: string,
    isSummary: boolean
  ) {
    const anchorRect = (mouseEvent.currentTarget as HTMLElement | null)?.getBoundingClientRect();
    const options: CustomEventInit<CellClickEventData> = {
      detail: {
        mouseEvent,
        anchorRect,
        rowId: rowId,
        month: Month.fromString(month),
        isSummary,
      },
      bubbles: true,
      composed: true,
    };
    this.dispatchEvent(new CustomEvent('addSubCellClick', options));
  }

  onTitleCellClick(e: MouseEvent, rowId: string, account: GqlAccount | undefined | null) {
    const anchorRect = (e.currentTarget as HTMLElement | null)?.getBoundingClientRect();
    const options: CustomEventInit<CellClickEventData> = {
      detail: {
        mouseEvent: e,
        anchorRect,
        rowId: rowId,
        account,
      },
      bubbles: true,
      composed: true,
    };
    this.dispatchEvent(new CustomEvent('cellclick', options));
  }

  copyToClipBoard(amount: number | null | undefined) {
    if (amount != null || amount != undefined) {
      const text = (amount / 100.0).toFixed(2);
      navigator.clipboard.writeText(text);
      this.dispatchEvent(
        new CustomEvent('copied', {
          detail: {text},
          bubbles: true,
          composed: true,
        })
      );
    }
  }

  private toggleRow(rowKey: string, expanded: boolean) {
    const nextCollapsed = new Set(this.collapsedIds);
    const nextExpanded = new Set(this.expandedIds);
    if (expanded) {
      nextCollapsed.delete(rowKey);
      nextExpanded.add(rowKey);
    } else {
      nextCollapsed.add(rowKey);
      nextExpanded.delete(rowKey);
    }
    this.collapsedIds = nextCollapsed;
    this.expandedIds = nextExpanded;
  }

  private formatMonthCompleteness(pct: number): string {
    if (pct >= 100) return '100%';
    if (pct <= 0) return '0%';
    const rounded = Math.min(99, Math.max(1, Math.round(pct)));
    return `${rounded}%`;
  }

  private completenessClass(pct: number): string {
    if (pct >= 100) return 'complete';
    if (pct >= 75) return 'partial';
    return 'low';
  }

  private balanceCellClasses(
    c: GqlTableCell,
    isSummary: boolean,
    isExternal: boolean = false
  ): ClassInfo {
    const isUnset = c.balance === null || c.balance === undefined;
    const isBalProjected = !isUnset && Boolean(c.isProjected);
    const showCoverage = !isSummary && !isExternal;
    return {
      balance: true,
      'summary-balance': isSummary,
      'balance-unset': isUnset,
      projected: isBalProjected,
      'has-pending-tx': !isSummary && Boolean(c.hasProjectedTransfer),
      'coverage-projected': showCoverage && !c.isCovered && Boolean(c.isProjectedCovered),
      'coverage-uncovered': showCoverage && !c.isCovered && !c.isProjectedCovered,
    };
  }

  private balanceTooltip(
    c: GqlTableCell,
    isSummary: boolean,
    isExternal: boolean = false
  ): string {
    const lines: string[] = [];
    const isUnset = c.balance === null || c.balance === undefined;
    const isBalProjected = !isUnset && Boolean(c.isProjected);

    if (isUnset) {
      lines.push('Ending balance is not set');
    } else if (isSummary) {
      lines.push(
        isBalProjected
          ? 'Summary includes unconfirmed (projected) balances'
          : 'Summary ending balances are confirmed'
      );
    } else {
      lines.push(
        isBalProjected ? 'Balance is not confirmed (projected)' : 'Balance is confirmed'
      );
    }

    if (!isSummary && c.hasProjectedTransfer) {
      lines.push('Has pending (projected) transactions');
    }

    if (!isSummary && !isExternal && !c.isCovered) {
      lines.push(
        c.isProjectedCovered
          ? 'Covered only by a projected payment in the next month'
          : 'Does not cover negative balance with a payment in the next month'
      );
    }

    lines.push(isSummary ? 'Click to view summary' : 'Click to view statement');
    return lines.join('\n');
  }

  private unaccountedTooltip(c: GqlTableCell): string {
    if (c.unaccounted === null || c.unaccounted === undefined) {
      return 'Unaccounted amount unavailable (missing start or end balance)';
    }
    if (c.balanced) {
      return 'Balanced (unaccounted is 0.00) — click to copy';
    }
    const formatted = (Number(c.unaccounted) / 100.0).toFixed(2);
    return `Unaccounted discrepancy: ${formatted} (transactions do not add up to ending balance) — click to copy`;
  }

  private addSubTooltip(c: GqlTableCell): string {
    const monthSuffix = c.month ? ` for ${c.month}` : '';
    return `Net transactions${monthSuffix} — click to view transfers summary`;
  }

  override render() {
    const unaccountedClass = (c: GqlTableCell): ClassInfo => ({
      accounted: c.balanced ?? false,
      unaccounted: !c.balanced,
      'month-end': true,
    });

    const ancestorStack: Array<{indent: number; key: string; collapsed: boolean}> = [];

    return html`
      <table>
        <thead>
          <tr>
            <th>Account</th>
            ${this.months.map((m, idx) => {
              const pct = this.monthCompleteness[idx];
              return html`<th colspan="4">
                ${m}${pct !== undefined && pct !== null
                  ? html` <span
                      class="month-completeness ${this.completenessClass(pct)}"
                      title="Month completeness: ${pct.toFixed(1)}%"
                      >${this.formatMonthCompleteness(pct)}</span
                    >`
                  : nothing}
              </th>`;
            })}
          </tr>
          <tr>
            <th></th>
            ${this.months.map(
              () =>
                html`<th>+/-</th>
                  <th>$Bal</th>
                  <th>Chg%</th>
                  <th>?</th>`
            )}
          </tr>
        </thead>
        <tbody>
          ${this.rows.map((r, rowIdx) => {
            const indent = r.indent ?? 0;
            const rowKey = this.getRowKey(r, rowIdx);
            while (
              ancestorStack.length > 0 &&
              ancestorStack[ancestorStack.length - 1]!.indent >= indent
            ) {
              ancestorStack.pop();
            }
            const parent = ancestorStack[ancestorStack.length - 1];
            const ancestorCollapsed = ancestorStack.some((a) => a.collapsed);

            if (r.isSpace) {
              return html`<tr id="row-${rowIdx}" ?hidden=${ancestorCollapsed}>
                <td class="account_type">${r.title}</td>
                ${this.months.map(
                  () => html`<td colspan="4" class="month-end"></td>`
                )}
              </tr>`;
            } else if (r.isTotal) {
              const isExpanded = !this.collapsedIds.has(rowKey);
              ancestorStack.push({indent, key: rowKey, collapsed: !isExpanded});
              return html`<tr id="row-${rowIdx}" class="total-row" ?hidden=${ancestorCollapsed}>
                <td>
                  <expand-button
                    .expanded="${isExpanded}"
                    @toggle="${(e: CustomEvent) => this.toggleRow(rowKey, e.detail.expanded)}"
                  ></expand-button>
                  ${Array(indent)
                    .fill(0)
                    .map((_) => html`&nbsp;`)}<b>${r.title}</b>
                </td>
                ${(r.cells ?? []).map((c: GqlTableCell) => {
                  if (!c || c.isClosed) {
                    return html`<td
                      colspan="4"
                      class="closed month-end"
                      title=${c?.month ? `Account is closed in ${c.month}` : 'Account is closed'}
                    ></td>`;
                  }
                  return html`
                    <td
                      @click="${(e: MouseEvent) =>
                        this.onAddSubCellClick(e, r.id ?? r.account?.name ?? r.title, c.month, true)}"
                      class="add_sub"
                      title="${this.addSubTooltip(c)}"
                    >
                      ${currency(c.addSub)}
                    </td>
                    <td
                      @click="${(e: MouseEvent) =>
                        this.onCellClick(e, r.id ?? r.account?.name ?? r.title, c.month, true)}"
                      class="${classMap(this.balanceCellClasses(c, true))}"
                      title="${this.balanceTooltip(c, true)}"
                    >
                      ${currency(c.balance)}
                    </td>
                    <td class="change">${c.percentChange}</td>
                    <td
                      class="${classMap(unaccountedClass(c))}"
                      title="${this.unaccountedTooltip(c)}"
                      @click="${() => this.copyToClipBoard(c.unaccounted)}"
                    >
                      ${currency(c.unaccounted)}
                    </td>
                  `;
                })}
              </tr>`;
            } else if (r.isNormal) {
              const account = r.account!;
              const hiddenByInactive = r.isInactive && !(parent && this.expandedIds.has(parent.key));
              const isHidden = ancestorCollapsed || hiddenByInactive;
              return html`<tr id="row-${rowIdx}" class="normal-row" ?hidden=${isHidden}>
                <td
                  id="${account.name}"
                  @click="${(e: MouseEvent) => this.onTitleCellClick(e, r.id, r.account)}"
                >
                  ${Array(indent)
                    .fill(0)
                    .map((_) => html`&nbsp;`)}
                  ${account.url
                    ? html`<a href="${account.url}" target="_blank">${account.name}</a>`
                    : account.name}
                </td>
                ${(r.cells ?? []).map((c) => {
                  if (!c || c.isClosed) {
                    return html`<td
                      colspan="4"
                      class="closed month-end"
                      title=${c?.month ? `Account is closed in ${c.month}` : 'Account is closed'}
                    ></td>`;
                  }
                  return html`<td
                      @click="${(e: MouseEvent) => this.onAddSubCellClick(e, r.id ?? r.title, c.month, false)}"
                      class="add_sub"
                      title="${this.addSubTooltip(c)}"
                    >
                      ${currency(c.addSub)}
                    </td>
                    <td
                      @click="${(e: MouseEvent) => this.onCellClick(e, r.id ?? r.title, c.month, false)}"
                      class="${classMap(this.balanceCellClasses(c, false, Boolean(account.external)))}"
                      title="${this.balanceTooltip(c, false, Boolean(account.external))}"
                    >
                      ${c.hasProjectedTransfer
                        ? html`<span class="pending-tx-marker" aria-hidden="true">&#x25F7;</span>`
                        : nothing}${currency(c.balance)}
                    </td>
                    <td class="change">${c.percentChange ?? html`&#8734;`}</td>
                    <td
                      class="${classMap(unaccountedClass(c))}"
                      title="${this.unaccountedTooltip(c)}"
                      @click="${() => this.copyToClipBoard(c.unaccounted)}"
                    >
                      ${currency(c.unaccounted)}
                    </td>`;
                })}
              </tr>`;
            } else {
              return nothing;
            }
          })}
        </tbody>
      </table>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'summary-table': SummaryTable;
  }
}
