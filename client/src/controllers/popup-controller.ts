import {type LitElement, type ReactiveController, type ReactiveControllerHost} from 'lit';
import {
  computePopupPosition,
  type PopupAnchor,
  type PopupPositionOptions,
} from '../popup-position';

export interface PopupControllerOptions {
  selector: string;
  positionOptions?: PopupPositionOptions;
  isOpen: () => boolean;
}

/**
 * Reusable Lit ReactiveController managing a floating popup container's
 * anchor, ResizeObserver, window-resize repositioning, and flash-free
 * measurement after child tooltip rendering.
 */
export class PopupController implements ReactiveController {
  private readonly host: ReactiveControllerHost & LitElement;
  private readonly options: PopupControllerOptions;
  private anchor: PopupAnchor = {left: 0, right: 0, top: 0, bottom: 0};
  private positionToken = 0;
  private resizeObserver?: ResizeObserver;

  private readonly onWindowResize = () => {
    if (this.options.isOpen()) {
      this.applyPosition();
    }
  };

  constructor(host: ReactiveControllerHost & LitElement, options: PopupControllerOptions) {
    this.host = host;
    this.options = options;
    host.addController(this);
  }

  hostConnected(): void {
    window.addEventListener('resize', this.onWindowResize);
  }

  hostDisconnected(): void {
    window.removeEventListener('resize', this.onWindowResize);
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
  }

  observe(): void {
    if (typeof ResizeObserver === 'undefined' || this.resizeObserver) {
      return;
    }
    const tipEl = this.getElement();
    if (!tipEl) {
      return;
    }
    this.resizeObserver = new ResizeObserver(() => {
      if (this.options.isOpen()) {
        this.applyPosition();
      }
    });
    this.resizeObserver.observe(tipEl);
  }

  setAnchor(anchor: PopupAnchor): void {
    this.anchor = anchor;
  }

  invalidate(): void {
    this.positionToken++;
  }

  private getElement(): HTMLElement | null {
    return this.host.shadowRoot?.querySelector<HTMLElement>(this.options.selector) ?? null;
  }

  async positionAfterChildRender(): Promise<void> {
    const token = ++this.positionToken;
    const tipEl = this.getElement();
    if (!tipEl) return;

    // Hide briefly while nested Lit tooltip finishes rendering so we measure its real size
    // and never flash an unclamped/misplaced frame.
    tipEl.style.visibility = 'hidden';

    const childTooltip = tipEl.firstElementChild as
      | (LitElement & {updateComplete?: Promise<unknown>})
      | null;
    if (childTooltip?.localName.includes('-') && !customElements.get(childTooltip.localName)) {
      await customElements.whenDefined(childTooltip.localName);
    }
    if (childTooltip?.updateComplete) {
      await childTooltip.updateComplete;
    }
    if (token !== this.positionToken || !this.options.isOpen()) {
      return;
    }
    this.applyPosition();
    tipEl.style.visibility = 'visible';
  }

  applyPosition(): void {
    const tipEl = this.getElement();
    if (!tipEl || !this.options.isOpen()) return;

    // Reset offset before measuring so auto-width tables are not squeezed by a previous right-side position.
    tipEl.style.left = '0px';
    tipEl.style.top = '0px';
    const rect = tipEl.getBoundingClientRect();
    const {left, top} = computePopupPosition(
      this.anchor,
      {width: rect.width, height: rect.height},
      {width: window.innerWidth, height: window.innerHeight},
      this.options.positionOptions
    );

    tipEl.style.left = `${left}px`;
    tipEl.style.top = `${top}px`;
  }
}
