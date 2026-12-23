import {html, render, type TemplateResult} from 'lit';
import {afterEach, assert, expect} from 'vitest';

export {assert, expect, html};

const fixtureWrappers = new Set<HTMLElement>();

export function fixtureCleanup(): void {
  for (const wrapper of fixtureWrappers) {
    wrapper.remove();
  }
  fixtureWrappers.clear();
}

afterEach(() => {
  fixtureCleanup();
});

async function elementUpdated(el: Element): Promise<void> {
  if ('updateComplete' in el && el.updateComplete instanceof Promise) {
    let hasUpdate = true;
    while (hasUpdate) {
      hasUpdate = !(await (el.updateComplete as Promise<boolean>));
    }
  }
}

export async function fixture<T extends Element>(
  template: TemplateResult
): Promise<T> {
  const wrapper = document.createElement('div');
  document.body.appendChild(wrapper);
  fixtureWrappers.add(wrapper);
  render(template, wrapper);
  const el = wrapper.firstElementChild as T;
  if (!el) {
    throw new Error('fixture() template did not render an element');
  }
  await elementUpdated(el);
  return el;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function oneEvent<T = any>(
  eventTarget: EventTarget,
  eventName: string
): Promise<CustomEvent<T>> {
  return new Promise((resolve) => {
    eventTarget.addEventListener(
      eventName,
      (ev) => resolve(ev as CustomEvent<T>),
      {once: true}
    );
  });
}

const VOID_ELEMENTS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

function normalizeStyle(style: string): string {
  return style
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((decl) => {
      const idx = decl.indexOf(':');
      if (idx === -1) return decl;
      return `${decl.slice(0, idx).trim()}:${decl.slice(idx + 1).trim()}`;
    })
    .sort()
    .join(';');
}

function escapeAttrValue(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

function serializeAttributes(el: Element): string {
  const attrs = Array.from(el.attributes)
    .map((attr) => {
      const name = attr.name.toLowerCase();
      let value = attr.value;
      if (name === 'class') {
        value = value.trim().split(/\s+/).filter(Boolean).sort().join(' ');
      } else if (name === 'style') {
        value = normalizeStyle(value);
      }
      return {name, value};
    })
    .filter(({name, value}) => !(name === 'class' && value === ''))
    .sort((a, b) => a.name.localeCompare(b.name));

  if (attrs.length === 0) return '';
  return (
    ' ' +
    attrs
      .map(({name, value}) =>
        value === '' ? name : `${name}="${escapeAttrValue(value)}"`
      )
      .join(' ')
  );
}

const IGNORED_ELEMENTS = new Set(['script', 'style', 'svg']);

function serializeChildNodes(parent: ParentNode, indent: number): string[] {
  const lines: string[] = [];
  const pad = '  '.repeat(indent);

  // Merge adjacent text nodes (Lit inserts comment markers between text chunks).
  const nodes = Array.from(parent.childNodes).filter(
    (node) => node.nodeType !== Node.COMMENT_NODE
  );

  let textBuf = '';
  const flushText = () => {
    const normalized = textBuf.replace(/\s+/g, ' ').trim();
    textBuf = '';
    if (normalized) {
      lines.push(`${pad}${normalized}`);
    }
  };

  for (const node of nodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      textBuf += node.textContent ?? '';
      continue;
    }
    flushText();
    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as Element;
      const tag = el.tagName.toLowerCase();
      if (IGNORED_ELEMENTS.has(tag)) continue;
      const attrs = serializeAttributes(el);
      if (VOID_ELEMENTS.has(tag)) {
        lines.push(`${pad}<${tag}${attrs}>`);
        continue;
      }
      const childLines = serializeChildNodes(el, indent + 1);
      if (childLines.length === 0) {
        lines.push(`${pad}<${tag}${attrs}></${tag}>`);
      } else {
        lines.push(`${pad}<${tag}${attrs}>`);
        lines.push(...childLines);
        lines.push(`${pad}</${tag}>`);
      }
    }
  }
  flushText();
  return lines;
}

export function assertShadowDomEqual(
  element: Element,
  expectedHtml: string
): void {
  assert.isNotNull(element.shadowRoot, 'Expected element to have a shadowRoot');
  const template = document.createElement('template');
  template.innerHTML = expectedHtml;
  const actual = serializeChildNodes(element.shadowRoot!, 0).join('\n');
  const expected = serializeChildNodes(template.content, 0).join('\n');
  expect(actual).to.equal(expected);
}
