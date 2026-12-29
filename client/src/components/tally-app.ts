import {LitElement, css, html, nothing, type PropertyValues} from 'lit';
import {customElement, state} from 'lit/decorators.js';
import {keyed} from 'lit/directives/keyed.js';
import {styleMap, type StyleInfo} from 'lit/directives/style-map.js';
import {BackendClient} from '../api';
import {LiveUpdatesController} from '../controllers/live-updates-controller';
import {PopupController} from '../controllers/popup-controller';
import {type GqlTableRow} from '../gql_types';
import {Month} from '../month';
import {type PopupAnchor} from '../popup-position';
import {
  type HeadingPopupData,
  type PopupData,
  type PopupMonthData,
  type PopupMonthSummaryData,
  type PopupTransferSummaryData,
  type RecurringHighlightKey,
  type SecondaryPopupData,
} from '../utils';

import './account-tooltip';
import './balance-tooltip';
import './recurring-tooltip';
import './summary-table';

import type {MonthRangeChange} from './balance-summary-tooltip';
import {type RecurringClickEventData} from './balance-tooltip';
import {type CellClickEventData} from './summary-table';
import {defaultMonthRange, renderOwnerTabs, renderToolbar} from './tally-toolbar';
import type {TransfersSummaryMonthRangeChange} from './transfers-summary-tooltip';

type ActivePopupRequest =
  | {type: 'summary'; accountName: string; startMonth: Month | undefined; endMonth: Month}
  | {
      type: 'transfers-summary';
      accountPath: string;
      startMonth: Month | undefined;
      endMonth: Month;
    }
  | {type: 'statement'; accountName: string; month: Month}
  | {type: 'account'; rowId: string};

type ActiveSecondaryPopupRequest = {
  groupId: string;
  accountPath: string;
  highlightKey?: RecurringHighlightKey;
};

@customElement('tally-app')
export class TallyApp extends LitElement {
  static override styles = css`
    :host {
      --tally-surface: #f6f8fa;
      --tally-surface-hover: #eaeef2;
      --tally-border: #d0d7de;
      --tally-border-strong: #8c959f;
      --tally-text: #1f2328;
      --tally-muted: #57606a;
      --tally-accent: #1f6feb;
      --tally-popup-bg: #fffef0;
      display: block;
      font-family: Arial, Helvetica, sans-serif;
    }
    .toolbar {
      position: sticky;
      top: 0;
      z-index: 20;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      padding: 6px 8px;
      background-color: var(--tally-surface);
      border-bottom: 1px solid var(--tally-border);
      font-size: 12px;
    }
    .control-group {
      display: inline-flex;
      align-items: center;
      gap: 2px;
    }
    .group-label {
      color: var(--tally-muted);
      font-weight: 600;
      margin-right: 3px;
    }
    .month-label {
      font-family: monospace;
      font-weight: 700;
      padding: 0 4px;
      min-width: 56px;
      text-align: center;
    }
    .toolbar button {
      padding: 2px 6px;
      font-size: 11px;
      border: 1px solid #c5ccd3;
      border-radius: 3px;
      background-color: #fff;
      cursor: pointer;
    }
    .toolbar button:hover {
      background-color: var(--tally-surface-hover);
    }
    .live-status {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      margin-left: auto;
      padding: 2px 8px;
      border-radius: 999px;
      border: 1px solid var(--tally-border);
      background-color: #fff;
      font-size: 11px;
      color: var(--tally-muted);
      white-space: nowrap;
    }
    .status-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      flex-shrink: 0;
    }
    .live-status.connected .status-dot {
      background-color: #1a7f37;
    }
    .live-status.reconnecting .status-dot {
      background-color: #bf8700;
    }
    .live-status.disconnected .status-dot {
      background-color: #cf222e;
    }
    .last-reload {
      font-family: monospace;
      color: #6e7781;
    }
    .owner-tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      padding: 6px 8px 0;
      border-bottom: 1px solid var(--tally-border);
      background-color: #fff;
    }
    .owner-tab {
      padding: 4px 10px;
      font-size: 12px;
      border: 1px solid var(--tally-border);
      border-bottom: none;
      border-radius: 4px 4px 0 0;
      background-color: var(--tally-surface);
      color: var(--tally-muted);
      cursor: pointer;
    }
    .owner-tab:hover {
      background-color: var(--tally-surface-hover);
    }
    .owner-tab.active {
      background-color: #fff;
      color: var(--tally-text);
      font-weight: 700;
      border-color: var(--tally-border-strong);
      margin-bottom: -1px;
      padding-bottom: 5px;
    }
    .error-banner {
      padding: 6px 8px;
      color: #b42318;
      background-color: #fef3f2;
      border-bottom: 1px solid #fecdca;
      font-size: 14px;
    }
    .error-banner pre {
      margin: 0;
      white-space: pre-wrap;
    }
    .toolTip,
    .secondary-toolTip {
      position: fixed;
      z-index: 30;
      padding: 6px;
      border: 1px solid var(--tally-accent);
      background-color: var(--tally-popup-bg);
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.22);
      max-width: calc(100vw - 16px);
      max-height: calc(100vh - 16px);
      overflow: auto;
      box-sizing: border-box;
      font:
        10px/12px Arial,
        Helvetica,
        sans-serif;
    }
    .secondary-toolTip {
      z-index: 35;
    }
    .toast {
      position: fixed;
      right: 16px;
      bottom: 16px;
      z-index: 40;
      padding: 6px 12px;
      border-radius: 4px;
      background-color: var(--tally-text);
      color: #fff;
      font-size: 12px;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
      pointer-events: none;
    }
    .tabcontent {
      border-top: none;
      padding: 4px 8px 8px;
      overflow: auto;
      max-height: calc(100vh - 76px);
    }
  `;

  backendClient = new BackendClient();
  private tableRequestId = 0;
  private tableAbortController?: AbortController;
  private activePopup: ActivePopupRequest | undefined = undefined;
  private popupRequestId = 0;
  private lastCellClickEvent?: MouseEvent;
  private activeSecondaryPopup: ActiveSecondaryPopupRequest | undefined = undefined;
  private secondaryPopupRequestId = 0;
  private lastRecurringClickEvent?: MouseEvent;
  private toastTimeout?: ReturnType<typeof setTimeout>;

  private readonly primaryPopupController = new PopupController(this, {
    selector: '.toolTip',
    isOpen: () => this.popupData !== undefined,
  });

  private readonly secondaryPopupController = new PopupController(this, {
    selector: '.secondary-toolTip',
    positionOptions: {preferSide: true},
    isOpen: () => this.secondaryPopupData !== undefined,
  });

  private readonly liveUpdates = new LiveUpdatesController(this, {
    getClient: () => this.backendClient,
    onReload: () => this.reloadTable(),
  });

  // Rendered reactive state.
  @state() private startMonth: Month = defaultMonthRange().startMonth;
  @state() private endMonth: Month = defaultMonthRange().endMonth;
  @state() private errorMessage: string = '';
  @state() private toastMessage: string = '';
  @state() private months: string[] = [];
  @state() private monthCompleteness: number[] = [];
  @state() private rows: GqlTableRow[] = [];
  @state() private hasLoadedTable = false;
  @state() private popupData: PopupData | undefined = undefined;
  @state() private secondaryPopupData: SecondaryPopupData | undefined = undefined;
  @state() private currentOwner: string | undefined = undefined;
  @state() private owners: string[] = [];
  @state() private lastReloadAt: Date | undefined = undefined;

  private readonly handleKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    if (this.secondaryPopupData || this.activeSecondaryPopup) {
      this.closeSecondaryPopup();
    } else if (this.popupData || this.activePopup) {
      this.closePopup();
    }
  };

  private readonly handleDocumentClick = (e: MouseEvent) => {
    if (
      !this.popupData &&
      !this.activePopup &&
      !this.secondaryPopupData &&
      !this.activeSecondaryPopup
    ) {
      return;
    }
    if (e === this.lastCellClickEvent || e === this.lastRecurringClickEvent) {
      return;
    }
    const path = e.composedPath();
    const keepOpenEls = this.shadowRoot?.querySelectorAll(
      '.toolTip, .secondary-toolTip, header.toolbar, nav.owner-tabs'
    );
    if (keepOpenEls && Array.from(keepOpenEls).some((el) => path.includes(el))) {
      return;
    }
    this.closePopup();
  };

  override connectedCallback() {
    super.connectedCallback();
    const range = defaultMonthRange();
    this.startMonth = range.startMonth;
    this.endMonth = range.endMonth;
    this.reloadTable();
    window.addEventListener('keydown', this.handleKeyDown);
    document.addEventListener('click', this.handleDocumentClick);
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.tableAbortController?.abort();
    this.tableAbortController = undefined;
    window.removeEventListener('keydown', this.handleKeyDown);
    document.removeEventListener('click', this.handleDocumentClick);
    if (this.toastTimeout) {
      clearTimeout(this.toastTimeout);
      this.toastTimeout = undefined;
    }
  }

  override firstUpdated() {
    this.primaryPopupController.observe();
    this.secondaryPopupController.observe();
  }

  override updated(changedProperties: PropertyValues) {
    if (changedProperties.has('popupData') && this.popupData) {
      void this.primaryPopupController.positionAfterChildRender();
    }
    if (changedProperties.has('secondaryPopupData') && this.secondaryPopupData) {
      void this.secondaryPopupController.positionAfterChildRender();
    }
  }

  private capturePopupAnchor(detail: CellClickEventData): PopupAnchor {
    const rect =
      detail.anchorRect && (detail.anchorRect.width > 0 || detail.anchorRect.height > 0)
        ? detail.anchorRect
        : (
            (detail.mouseEvent.target as HTMLElement | null)?.closest?.('td') ??
            (detail.mouseEvent.target as HTMLElement | null)
          )?.getBoundingClientRect?.();
    if (rect && (rect.width > 0 || rect.height > 0)) {
      return {
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
      };
    }
    const x = detail.mouseEvent.clientX || detail.mouseEvent.pageX;
    const y = detail.mouseEvent.clientY || detail.mouseEvent.pageY;
    return {left: x, right: x, top: y, bottom: y};
  }

  private showToast(message: string) {
    this.toastMessage = message;
    if (this.toastTimeout) {
      clearTimeout(this.toastTimeout);
    }
    this.toastTimeout = setTimeout(() => {
      this.toastMessage = '';
      this.toastTimeout = undefined;
    }, 2000);
  }

  private onCopied(e: CustomEvent<{text: string}>) {
    this.showToast(`Copied ${e.detail.text} to clipboard`);
  }

  override render() {
    const popupStyle: StyleInfo = {
      display: this.popupData ? null : 'none',
    };
    const secondaryPopupStyle: StyleInfo = {
      display: this.secondaryPopupData ? null : 'none',
    };

    return html`
      ${renderToolbar({
        startMonth: this.startMonth,
        endMonth: this.endMonth,
        connectionState: this.liveUpdates.connectionState,
        lastReloadAt: this.lastReloadAt,
        onUpdateRange: (s, e) => this.updateRange(s, e),
        onResetRange: () => this.resetRange(),
        onReloadTable: () => this.reloadTable(),
      })}
      ${
        this.errorMessage
          ? html`<div class="error-banner"><pre>${this.errorMessage}</pre></div>`
          : nothing
      }
      <div
        class="toolTip"
        style=${styleMap(popupStyle)}
        @copied=${this.onCopied}
        @recurring-click=${this.onRecurringClick}
      >
        ${this.tooltipFragment()}
      </div>
      <div
        class="secondary-toolTip"
        style=${styleMap(secondaryPopupStyle)}
        @copied=${this.onCopied}
      >
        ${
          this.secondaryPopupData
            ? html`<recurring-tooltip
                .group=${this.secondaryPopupData.group}
                .highlightKey=${this.secondaryPopupData.highlightKey}
                @close=${this.closeSecondaryPopup}
              ></recurring-tooltip>`
            : nothing
        }
      </div>
      ${
        this.toastMessage
          ? html`<div class="toast" role="status" aria-live="polite">${this.toastMessage}</div>`
          : nothing
      }
      ${renderOwnerTabs(this.owners, this.currentOwner, (owner) => this.tabClick(owner))}
      ${
        this.hasLoadedTable
          ? html`<div class="tabcontent">
              ${keyed(
                this.currentOwner ?? '',
                html`<summary-table
                  style="font-size: 80%;"
                  .months=${this.months}
                  .monthCompleteness=${this.monthCompleteness}
                  .rows=${this.rows}
                  @addSubCellClick=${this.onAddSubCellClick}
                  @cellclick=${this.onCellClick}
                  @copied=${this.onCopied}
                ></summary-table>`
              )}
            </div>`
          : nothing
      }
    `;
  }

  updateRange(startDelta: number, endDelta: number) {
    this.startMonth = this.startMonth.next(startDelta);
    this.endMonth = this.endMonth.next(endDelta);
    this.reloadTable();
  }

  resetRange() {
    const range = defaultMonthRange();
    this.startMonth = range.startMonth;
    this.endMonth = range.endMonth;
    this.reloadTable();
  }

  tabClick(owner: string) {
    if (this.currentOwner !== owner) {
      this.closePopup();
    }
    this.currentOwner = owner;
    this.reloadTable();
  }

  tooltipFragment() {
    if (!this.popupData) {
      return nothing;
    }
    switch (this.popupData.kind) {
      case 'summary':
        return html`<balance-summary-tooltip
          .accountName=${this.popupData.accountName}
          .startMonth=${this.popupData.startMonth}
          .endMonth=${this.popupData.endMonth}
          .statementEntries=${this.popupData.statements || []}
          .summary=${this.popupData.summary}
          .flows=${this.popupData.flows}
          @close=${this.closePopup}
          @month-range-change=${this.popupMonthRangeChange}
        ></balance-summary-tooltip>`;
      case 'account':
        return html`<account-tooltip
          .account=${this.popupData.account}
          @close=${this.closePopup}
        ></account-tooltip>`;
      case 'statement':
        return html`<balance-tooltip
          .accountName=${this.popupData.accountName}
          .month=${this.popupData.month}
          .stmt=${this.popupData.stmt}
          @close=${this.closePopup}
        ></balance-tooltip>`;
      case 'transfers-summary':
        return html`<transfers-summary-tooltip
          .accountPath=${this.popupData.accountPath}
          .months=${this.popupData.months}
          .monthlyData=${this.popupData.monthlyData}
          @close=${this.closePopup}
          @month-range-change=${this.popupTransfersSummaryMonthRangeChange}
        ></transfers-summary-tooltip>`;
    }
  }

  private closePopup() {
    this.popupRequestId++;
    this.primaryPopupController.invalidate();
    this.activePopup = undefined;
    this.popupData = undefined;
    this.closeSecondaryPopup();
  }

  private closeSecondaryPopup() {
    this.secondaryPopupRequestId++;
    this.secondaryPopupController.invalidate();
    this.activeSecondaryPopup = undefined;
    this.secondaryPopupData = undefined;
  }

  private onRecurringClick(e: CustomEvent<RecurringClickEventData>) {
    const detail = e.detail;
    this.lastRecurringClickEvent = detail.mouseEvent;
    const primaryTipRect = this.shadowRoot
      ?.querySelector<HTMLElement>('.toolTip')
      ?.getBoundingClientRect();
    const badgeRect = detail.anchorRect;
    if (primaryTipRect && primaryTipRect.width > 0 && primaryTipRect.height > 0) {
      this.secondaryPopupController.setAnchor({
        left: primaryTipRect.left,
        right: primaryTipRect.right,
        top: badgeRect.height > 0 ? badgeRect.top : primaryTipRect.top,
        bottom: badgeRect.height > 0 ? badgeRect.bottom : primaryTipRect.bottom,
      });
    } else if (badgeRect && (badgeRect.width > 0 || badgeRect.height > 0)) {
      this.secondaryPopupController.setAnchor({
        left: badgeRect.left,
        right: badgeRect.right,
        top: badgeRect.top,
        bottom: badgeRect.bottom,
      });
    } else {
      const x = detail.mouseEvent.clientX || detail.mouseEvent.pageX;
      const y = detail.mouseEvent.clientY || detail.mouseEvent.pageY;
      this.secondaryPopupController.setAnchor({left: x, right: x, top: y, bottom: y});
    }

    const highlightKey: RecurringHighlightKey = {
      date: detail.selectedDate,
      amount: detail.selectedAmount,
      description: detail.selectedDescription,
    };
    this.activeSecondaryPopup = {
      groupId: detail.groupId,
      accountPath: detail.accountPath,
      highlightKey,
    };
    this.reloadSecondaryPopup(detail.groupId, detail.accountPath, highlightKey);
  }

  private reloadSecondaryPopup(
    groupId: string,
    accountPath: string,
    highlightKey?: RecurringHighlightKey
  ) {
    const requestId = ++this.secondaryPopupRequestId;
    this.backendClient
      .loadRecurringTransactions(groupId, accountPath)
      .then((result) => {
        if (requestId !== this.secondaryPopupRequestId) return;
        const group = result.data?.recurringTransactions;
        if (result.error || !group) {
          this.activeSecondaryPopup = undefined;
          this.secondaryPopupData = undefined;
          if (result.error) {
            this.showToast(`Failed to load recurring details: ${result.error.message}`);
          }
        } else {
          this.secondaryPopupData = {
            group,
            highlightKey,
          };
        }
      })
      .catch((error: unknown) => {
        if (requestId !== this.secondaryPopupRequestId) return;
        this.activeSecondaryPopup = undefined;
        this.secondaryPopupData = undefined;
        const msg = error instanceof Error ? error.message : String(error);
        this.showToast(`Failed to load recurring details: ${msg}`);
      });
  }

  private popupMonthRangeChange(e: CustomEvent<MonthRangeChange>) {
    this.activePopup = {
      type: 'summary',
      accountName: e.detail.accountName,
      startMonth: e.detail.startMonth,
      endMonth: e.detail.endMonth,
    };
    this.reloadPopupSummaryStatement(e.detail.accountName, e.detail.startMonth, e.detail.endMonth);
  }

  private popupTransfersSummaryMonthRangeChange(e: CustomEvent<TransfersSummaryMonthRangeChange>) {
    this.activePopup = {
      type: 'transfers-summary',
      accountPath: e.detail.accountPath,
      startMonth: e.detail.startMonth,
      endMonth: e.detail.endMonth,
    };
    this.reloadPopupTransfersSummary(e.detail.accountPath, e.detail.startMonth, e.detail.endMonth);
  }

  private onAddSubCellClick(e: CustomEvent<CellClickEventData>) {
    this.lastCellClickEvent = e.detail.mouseEvent;
    this.closeSecondaryPopup();
    this.primaryPopupController.setAnchor(this.capturePopupAnchor(e.detail));
    this.activePopup = {
      type: 'transfers-summary',
      accountPath: e.detail.rowId,
      startMonth: this.startMonth,
      endMonth: e.detail.month!,
    };
    this.reloadPopupTransfersSummary(e.detail.rowId, this.startMonth, e.detail.month!);
  }

  private onCellClick(e: CustomEvent<CellClickEventData>) {
    this.lastCellClickEvent = e.detail.mouseEvent;
    this.closeSecondaryPopup();
    this.primaryPopupController.setAnchor(this.capturePopupAnchor(e.detail));
    if (e.detail.isSummary) {
      const accountName = e.detail.rowId ?? '';
      this.activePopup = {
        type: 'summary',
        accountName,
        startMonth: e.detail.month,
        endMonth: e.detail.month!,
      };
      this.reloadPopupSummaryStatement(accountName, e.detail.month, e.detail.month!);
    } else if (e.detail.month) {
      const accountName = e.detail.rowId ?? '';
      this.activePopup = {
        type: 'statement',
        accountName,
        month: e.detail.month,
      };
      this.reloadPopupStatement(accountName, e.detail.month);
    } else {
      this.popupRequestId++;
      this.activePopup = {
        type: 'account',
        rowId: e.detail.rowId,
      };
      const popupData: HeadingPopupData = {
        kind: 'account',
        account: e.detail.account!,
      };
      this.popupData = popupData;
    }
  }

  private reloadPopupStatement(accountName: string, month: Month) {
    const requestId = ++this.popupRequestId;
    this.backendClient
      .loadStatement(accountName, month.toString())
      .then((result) => {
        if (requestId !== this.popupRequestId) return;
        const statement = result.data?.statement;
        if (result.error || !statement) {
          this.activePopup = undefined;
          this.popupData = undefined;
          if (result.error) {
            this.showToast(`Failed to load statement: ${result.error.message}`);
          }
        } else {
          const popupData: PopupMonthData = {
            kind: 'statement',
            accountName,
            month,
            stmt: statement,
          };
          this.popupData = popupData;
        }
      })
      .catch((error: unknown) => {
        if (requestId !== this.popupRequestId) return;
        this.activePopup = undefined;
        this.popupData = undefined;
        const msg = error instanceof Error ? error.message : String(error);
        this.showToast(`Failed to load statement: ${msg}`);
      });
  }

  private reloadPopupSummaryStatement(
    accountName: string,
    startMonth: Month | undefined,
    endMonth: Month
  ) {
    const requestId = ++this.popupRequestId;
    void import('./balance-summary-tooltip');
    this.backendClient
      .loadSummaryData(accountName, startMonth?.toString(), endMonth.toString())
      .then((result) => {
        if (requestId !== this.popupRequestId) return;
        const summary = result.data?.summary;
        if (result.error || !summary) {
          this.activePopup = undefined;
          this.popupData = undefined;
          if (result.error) {
            this.showToast(`Failed to load summary: ${result.error.message}`);
          }
        } else {
          const popupData: PopupMonthSummaryData = {
            kind: 'summary',
            accountName,
            startMonth,
            endMonth,
            summary: summary.total ?? undefined,
            statements: (summary.statements || []).map((stmt) => ({
              name: stmt?.name ?? '',
              stmt: stmt!,
            })),
            flows: summary.flows ?? undefined,
          };
          this.popupData = popupData;
        }
      })
      .catch((error: unknown) => {
        if (requestId !== this.popupRequestId) return;
        this.activePopup = undefined;
        this.popupData = undefined;
        const msg = error instanceof Error ? error.message : String(error);
        this.showToast(`Failed to load summary: ${msg}`);
      });
  }

  private reloadPopupTransfersSummary(
    accountPath: string,
    startMonth: Month | undefined,
    endMonth: Month
  ) {
    const requestId = ++this.popupRequestId;
    void import('./transfers-summary-tooltip');
    this.backendClient
      .loadTransferSummaryData(accountPath, startMonth?.toString(), endMonth.toString())
      .then((result) => {
        if (requestId !== this.popupRequestId) return;
        const transfersSummary = result.data?.transfersSummary;
        if (result.error || !transfersSummary) {
          this.activePopup = undefined;
          this.popupData = undefined;
          if (result.error) {
            this.showToast(`Failed to load transfers summary: ${result.error.message}`);
          }
        } else {
          const popupData: PopupTransferSummaryData = {
            kind: 'transfers-summary',
            accountPath,
            months: transfersSummary.months,
            monthlyData: transfersSummary.data,
          };
          this.popupData = popupData;
        }
      })
      .catch((error: unknown) => {
        if (requestId !== this.popupRequestId) return;
        this.activePopup = undefined;
        this.popupData = undefined;
        const msg = error instanceof Error ? error.message : String(error);
        this.showToast(`Failed to load transfers summary: ${msg}`);
      });
  }

  private refreshActivePopup(rows: GqlTableRow[]) {
    if (!this.activePopup) {
      this.popupData = undefined;
      this.closeSecondaryPopup();
      return;
    }
    switch (this.activePopup.type) {
      case 'summary':
        this.reloadPopupSummaryStatement(
          this.activePopup.accountName,
          this.activePopup.startMonth,
          this.activePopup.endMonth
        );
        break;
      case 'transfers-summary':
        this.reloadPopupTransfersSummary(
          this.activePopup.accountPath,
          this.activePopup.startMonth,
          this.activePopup.endMonth
        );
        break;
      case 'statement':
        this.reloadPopupStatement(this.activePopup.accountName, this.activePopup.month);
        break;
      case 'account': {
        this.popupRequestId++;
        const {rowId} = this.activePopup;
        const row = rows.find((r) => r.id === rowId);
        if (row?.account) {
          this.popupData = {kind: 'account', account: row.account};
        } else {
          this.activePopup = undefined;
          this.popupData = undefined;
        }
        break;
      }
    }
    if (this.activeSecondaryPopup) {
      this.reloadSecondaryPopup(
        this.activeSecondaryPopup.groupId,
        this.activeSecondaryPopup.accountPath,
        this.activeSecondaryPopup.highlightKey
      );
    }
  }

  private reloadTable() {
    const requestId = ++this.tableRequestId;
    this.tableAbortController?.abort();
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
    this.tableAbortController = controller;
    this.backendClient
      .loadTable(
        this.currentOwner ?? '',
        this.startMonth.toString(),
        this.endMonth.toString(),
        controller?.signal
      )
      .then((result) => {
        if (requestId !== this.tableRequestId) return;
        if (result.error) {
          this.errorMessage = result.error.message;
          this.popupData = undefined;
          this.secondaryPopupData = undefined;
        } else {
          this.errorMessage = '';
          const table = result.data?.table;
          this.currentOwner = table?.currentOwner ?? undefined;
          this.owners = (table?.owners ?? []).filter((owner): owner is string => Boolean(owner));
          this.months = table?.months?.map((value) => value.toString()) ?? [];
          this.monthCompleteness = table?.monthCompleteness ?? [];
          const freshRows = (table?.rows ?? []).filter((r): r is GqlTableRow => r != null);
          this.rows = freshRows;
          this.hasLoadedTable = true;
          this.lastReloadAt = new Date();
          this.refreshActivePopup(freshRows);
        }
      })
      .catch((error: unknown) => {
        if (requestId !== this.tableRequestId) return;
        if (error instanceof DOMException && error.name === 'AbortError') return;
        this.errorMessage = error instanceof Error ? error.message : String(error);
        this.popupData = undefined;
        this.secondaryPopupData = undefined;
      });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'tally-app': TallyApp;
  }
}
