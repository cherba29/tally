import {html, nothing, type TemplateResult} from 'lit';
import {type ConnectionState} from '../api';
import {Month} from '../month';

export const DEFAULT_LOOKBACK_MONTHS = 12;
export const DEFAULT_LOOKAHEAD_MONTHS = 2;

export function defaultMonthRange(now: Date = new Date()): {startMonth: Month; endMonth: Month} {
  const today = Month.fromDate(now);
  return {
    startMonth: today.previous(DEFAULT_LOOKBACK_MONTHS),
    endMonth: today.next(DEFAULT_LOOKAHEAD_MONTHS),
  };
}

function formatReloadTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function connectionStatusLabel(connectionState: ConnectionState): string {
  switch (connectionState) {
    case 'connected':
      return 'Live';
    case 'reconnecting':
      return 'Reconnecting';
    case 'disconnected':
      return 'Disconnected';
  }
}

export interface ToolbarRenderProps {
  startMonth: Month;
  endMonth: Month;
  connectionState: ConnectionState;
  lastReloadAt: Date | undefined;
  onUpdateRange: (startDelta: number, endDelta: number) => void;
  onResetRange: () => void;
  onReloadTable: () => void;
}

export function renderToolbar(props: ToolbarRenderProps): TemplateResult {
  const statusLabel = connectionStatusLabel(props.connectionState);
  const lastReloadTime = props.lastReloadAt ? formatReloadTime(props.lastReloadAt) : undefined;
  const statusTitle = lastReloadTime
    ? `Live reload: ${props.connectionState} (last updated ${lastReloadTime})`
    : `Live reload: ${props.connectionState}`;

  return html`
    <header class="toolbar">
      <span class="control-group" data-group="end">
        <span class="group-label">End:</span>
        <button title="Move end month forward 1 year" @click="${() => props.onUpdateRange(0, 12)}">
          +1y
        </button>
        <button title="Move end month forward 1 month" @click="${() => props.onUpdateRange(0, 1)}">
          +1m
        </button>
        <span class="month-label">${props.endMonth}</span>
        <button title="Move end month back 1 month" @click="${() => props.onUpdateRange(0, -1)}">
          -1m
        </button>
        <button title="Move end month back 1 year" @click="${() => props.onUpdateRange(0, -12)}">
          -1y
        </button>
      </span>
      <span class="control-group" data-group="start">
        <span class="group-label">Start:</span>
        <button
          title="Move start month forward 1 year"
          @click="${() => props.onUpdateRange(12, 0)}"
        >
          +1y
        </button>
        <button
          title="Move start month forward 1 month"
          @click="${() => props.onUpdateRange(1, 0)}"
        >
          +1m
        </button>
        <span class="month-label">${props.startMonth}</span>
        <button title="Move start month back 1 month" @click="${() => props.onUpdateRange(-1, 0)}">
          -1m
        </button>
        <button title="Move start month back 1 year" @click="${() => props.onUpdateRange(-12, 0)}">
          -1y
        </button>
      </span>
      <span class="control-group" data-group="shift">
        <span class="group-label">Shift:</span>
        <button title="Shift window forward 1 year" @click="${() => props.onUpdateRange(12, 12)}">
          +1y
        </button>
        <button title="Shift window forward 1 month" @click="${() => props.onUpdateRange(1, 1)}">
          +1m
        </button>
        <button title="Shift window back 1 month" @click="${() => props.onUpdateRange(-1, -1)}">
          -1m
        </button>
        <button title="Shift window back 1 year" @click="${() => props.onUpdateRange(-12, -12)}">
          -1y
        </button>
      </span>
      <span class="control-group" data-group="actions">
        <button title="Reset range to default window around today" @click="${props.onResetRange}">
          Today
        </button>
        <button title="Reload table data from server" @click="${props.onReloadTable}">
          Reload Table
        </button>
      </span>
      <span
        class="live-status ${props.connectionState}"
        role="status"
        aria-live="polite"
        title="${statusTitle}"
      >
        <span class="status-dot" aria-hidden="true"></span>
        <span class="status-label">${statusLabel}</span>
        ${lastReloadTime ? html`<span class="last-reload">&middot; ${lastReloadTime}</span>` : nothing}
      </span>
    </header>
  `;
}

export function renderOwnerTabs(
  owners: readonly string[],
  currentOwner: string | undefined,
  onSelectOwner: (owner: string) => void
): TemplateResult | typeof nothing {
  if (owners.length === 0) {
    return nothing;
  }
  return html`<nav class="owner-tabs" role="tablist">
    ${owners.map(
      (owner) =>
        html`<button
          role="tab"
          class="owner-tab ${currentOwner === owner ? 'active' : ''}"
          aria-selected="${currentOwner === owner ? 'true' : 'false'}"
          @click=${() => onSelectOwner(owner)}
        >
          ${owner}
        </button>`
    )}
  </nav>`;
}
