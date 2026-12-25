import {expect} from 'vitest';
import {html, LitElement} from 'lit';
import {fixture} from '../test-utils';
import {PopupController} from './popup-controller';

class TestPopupHost extends LitElement {
  isOpen = false;
  showContainer = true;
  childTag = 'div';

  readonly controller = new PopupController(this, {
    selector: '.tip',
    isOpen: () => this.isOpen,
  });

  override render() {
    if (!this.showContainer) return html``;
    return html`<div class="tip" style="position:fixed;width:120px;height:60px;">
      ${
        this.childTag === 'lazy'
          ? html`<test-lazy-popup-child></test-lazy-popup-child>`
          : html`<div class="child">content</div>`
      }
    </div>`;
  }
}

if (!customElements.get('test-popup-host')) {
  customElements.define('test-popup-host', TestPopupHost);
}

describe('PopupController', () => {
  it('positions popup after child render and handles ResizeObserver and window resize', async () => {
    const origResizeObserver = globalThis.ResizeObserver;
    let resizeCallback: ResizeObserverCallback | undefined;
    let disconnectCount = 0;

    class MockResizeObserver {
      constructor(cb: ResizeObserverCallback) {
        resizeCallback = cb;
      }
      observe() {}
      unobserve() {}
      disconnect() {
        disconnectCount++;
      }
    }
    globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;

    try {
      const host = await fixture<TestPopupHost>(html`<test-popup-host></test-popup-host>`);
      host.controller.observe();
      // Calling observe() twice is idempotent
      host.controller.observe();

      host.controller.setAnchor({left: 100, right: 150, top: 80, bottom: 100});
      host.isOpen = true;

      await host.controller.positionAfterChildRender();
      const tipEl = host.shadowRoot!.querySelector<HTMLElement>('.tip')!;
      expect(tipEl.style.visibility).to.equal('visible');
      expect(tipEl.style.left).to.not.equal('');
      expect(tipEl.style.top).to.not.equal('');

      // ResizeObserver and window resize reposition when open, and skip when closed
      tipEl.style.left = '';
      resizeCallback?.([], {} as ResizeObserver);
      expect(tipEl.style.left).to.not.equal('');

      host.isOpen = false;
      tipEl.style.left = '';
      resizeCallback?.([], {} as ResizeObserver);
      window.dispatchEvent(new Event('resize'));
      expect(tipEl.style.left).to.equal('');

      host.remove();
      expect(disconnectCount).to.equal(1);
    } finally {
      globalThis.ResizeObserver = origResizeObserver;
    }
  });

  it('handles missing container, mid-flight invalidation, and lazy custom element registration', async () => {
    const host = await fixture<TestPopupHost>(html`<test-popup-host></test-popup-host>`);
    host.showContainer = false;
    await host.updateComplete;

    // Missing element returns cleanly for observe, applyPosition, and positionAfterChildRender
    host.controller.observe();
    host.controller.applyPosition();
    await host.controller.positionAfterChildRender();

    // Restore container with an initially-unregistered custom element child
    host.showContainer = true;
    host.childTag = 'lazy';
    host.isOpen = true;
    await host.updateComplete;

    const tipEl = host.shadowRoot!.querySelector<HTMLElement>('.tip')!;
    const pendingInvalidated = host.controller.positionAfterChildRender();
    // Invalidate before custom element registers
    host.controller.invalidate();

    const pendingValid = host.controller.positionAfterChildRender();
    if (!customElements.get('test-lazy-popup-child')) {
      customElements.define(
        'test-lazy-popup-child',
        class extends LitElement {
          override render() {
            return html`<span>lazy</span>`;
          }
        }
      );
    }
    await Promise.all([pendingInvalidated, pendingValid]);
    expect(tipEl.style.visibility).to.equal('visible');
  });
});
