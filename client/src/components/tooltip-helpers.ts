import {html, nothing, type TemplateResult} from 'lit';
import {type ClassInfo} from 'lit/directives/class-map.js';
import {type StyleInfo} from 'lit/directives/style-map.js';
import {isProjected} from '../format';
import {type GqlBalance} from '../gql_types';
import {type MultiSortCriterion} from '../sort-utils';

export function copyAmountToClipboard(host: EventTarget, amount: number | null | undefined): void {
  if (amount == null) {
    return;
  }
  const text = (amount / 100.0).toFixed(2);
  void navigator.clipboard?.writeText(text)?.catch(() => {});
  host.dispatchEvent(
    new CustomEvent('copied', {
      detail: {text},
      bubbles: true,
      composed: true,
    })
  );
}

export function renderTooltipHeader(
  title: string,
  closeTitle: string,
  onClose: () => void,
  pill?: TemplateResult | typeof nothing
): TemplateResult {
  return html`
    <div class="header">
      <button
        type="button"
        class="close-btn"
        title="${closeTitle}"
        aria-label="Close"
        @click="${onClose}"
      >
        &times;
      </button>
      <span class="title">${title}</span>
      ${pill ?? nothing}
    </div>
  `;
}

export interface TransactionLike {
  isExpense?: boolean;
  isIncome?: boolean;
  balance?: {amount?: number | null} | null;
}

export function transactionColorStyle(t: TransactionLike | undefined | null): StyleInfo {
  return {
    backgroundColor: t?.isExpense ? '#caa' : t?.isIncome ? '#aca' : null,
  };
}

export function transactionCode(t: TransactionLike | undefined | null): TemplateResult {
  if (t?.isExpense) return html`E &#x2192;`;
  if (t?.isIncome) return html`I &#x2190;`;
  if ((t?.balance?.amount ?? 0) > 0) return html`T &#x2190;`;
  return html`T &#x2192;`;
}

export function balanceProjectedClass(b: GqlBalance | null | undefined): ClassInfo {
  const projected = isProjected(b);
  return {
    projected,
    confirmed: !projected,
  };
}

export interface SortableHeaderOptions<C extends string> {
  column: C;
  label: string | TemplateResult;
  plainLabel: string;
  sortOrder: readonly MultiSortCriterion<C>[];
  onClick: (column: C) => void;
  align?: 'left' | 'right';
  minWidth?: string;
}

export function renderSortableHeader<C extends string>(
  opts: SortableHeaderOptions<C>
): TemplateResult {
  const priorityIdx = opts.sortOrder.findIndex((c) => c.column === opts.column);
  const criterion = priorityIdx >= 0 ? opts.sortOrder[priorityIdx] : undefined;
  const ariaSort =
    priorityIdx === 0 && criterion
      ? criterion.direction === 'asc'
        ? 'ascending'
        : 'descending'
      : 'none';
  const arrow = criterion ? (criterion.direction === 'asc' ? '▲' : '▼') : '';
  const title = criterion
    ? priorityIdx === 0
      ? `Sorted by ${opts.plainLabel} (${criterion.direction === 'asc' ? 'ascending' : 'descending'}) — click to reverse`
      : `Secondary sort #${priorityIdx + 1} (${criterion.direction === 'asc' ? 'ascending' : 'descending'}) — click to sort primarily by ${opts.plainLabel}`
    : `Click to sort by ${opts.plainLabel}`;

  return html`<th
    class="sortable"
    data-sort-col="${opts.column}"
    align=${opts.align ?? nothing}
    style=${opts.minWidth ? `min-width:${opts.minWidth}` : nothing}
    aria-sort="${ariaSort}"
    title="${title}"
    @click=${() => opts.onClick(opts.column)}
  >
    ${opts.label}${
      criterion && priorityIdx === 0
        ? html`<span class="sort-indicator primary">${arrow}</span>`
        : criterion && priorityIdx === 1
          ? html`<span class="sort-indicator secondary"
              >${arrow}<span class="sort-priority">2</span></span
            >`
          : nothing
    }
  </th>`;
}
