import {assert, assertShadowDomEqual, html, fixture, expect, oneEvent} from '../test-utils';
import {type CellClickEventData, SummaryTable} from './summary-table';
import {type GqlTableRow} from '../gql_types';

describe('SummaryTable component', () => {
  it('is defined', () => {
    const el = document.createElement('summary-table');
    assert.instanceOf(el, SummaryTable);
  });

  it('renders with default property values', async () => {
    const onCellClick = (e: CustomEvent) => {
      console.log(e);
    };
    const months: string[] = [];
    const rows: GqlTableRow[] = [];

    const element = await fixture<SummaryTable>(
      html`<summary-table
        .months=${months}
        .rows=${rows}
        @cellclick=${onCellClick}
      ></summary-table>`
    );

    // Drill into the Shadow DOM to verify content.
    expect(element.shadowRoot).not.to.be.null;
    assertShadowDomEqual(
      element,
      `<table>
        <thead>
          <tr><th>Account</th></tr>
          <tr><th></th></tr>
        </thead>
        <tbody>
        </tbody>
      </table>`
    );
  });

  it('renders over multiple months', async () => {
    const onCellClick = (e: CustomEvent) => {
      console.log(e);
    };
    const months: string[] = ['Aug2026', 'Jul2026'];
    const rows: GqlTableRow[] = [];

    const element = await fixture<SummaryTable>(
      html`<summary-table
        .months=${months}
        .rows=${rows}
        @cellclick=${onCellClick}
      ></summary-table>`
    );

    // Drill into the Shadow DOM to verify content.
    expect(element.shadowRoot).not.to.be.null;
    assertShadowDomEqual(
      element,
      `<table>
        <thead>
          <tr>
            <th>Account</th>
            <th colspan="4">Aug2026</th>
            <th colspan="4">Jul2026</th>
          </tr>
          <tr>
            <th></th>
            <th>+/-</th>
            <th>$Bal</th>
            <th>Chg%</th>
            <th>?</th>
            <th>+/-</th>
            <th>$Bal</th>
            <th>Chg%</th>
            <th>?</th>
          </tr>
        </thead>
        <tbody>
        </tbody>
      </table>`
    );
  });

  it('renders over multiple months and rows', async () => {
    const months: string[] = ['Aug2026', 'Jul2026'];
    const rows: GqlTableRow[] = [
      {
        account: {
          __typename: undefined,
          address: '',
          closedOn: undefined,
          description: '',
          external: false,
          name: 'internal/test-account1',
          number: undefined,
          openedOn: undefined,
          owners: [],
          password: '',
          path: [],
          phone: '',
          summary: false,
          url: '',
          userName: '',
        },
        cells: [
          {
            addSub: 0,
            annualizedPercentChange: 0,
            balanced: false,
            hasProjectedTransfer: false,
            isClosed: false,
            isCovered: false,
            isProjected: false,
            isProjectedCovered: false,
            month: 'Aug2026',
            percentChange: 0,
          },
          {
            addSub: 0,
            annualizedPercentChange: 0,
            balanced: false,
            hasProjectedTransfer: false,
            isClosed: false,
            isCovered: false,
            isProjected: false,
            isProjectedCovered: false,
            month: 'Jul2026',
            percentChange: 0,
          },
        ],
        id: 'internal',
        indent: 0,
        isInactive: false,
        isNormal: true,
        isSpace: false,
        isTotal: true,
        title: 'internal',
      },
      {
        account: {
          __typename: undefined,
          address: '',
          closedOn: undefined,
          description: '',
          external: false,
          name: 'test-account1',
          number: undefined,
          openedOn: undefined,
          owners: [],
          password: '',
          path: ['internal'],
          phone: '',
          summary: false,
          url: '',
          userName: '',
        },
        cells: [
          {
            addSub: 0,
            annualizedPercentChange: 0,
            balanced: false,
            hasProjectedTransfer: false,
            isClosed: false,
            isCovered: false,
            isProjected: false,
            isProjectedCovered: false,
            month: 'Aug2026',
            percentChange: 0,
          },
          {
            addSub: 0,
            annualizedPercentChange: 0,
            balanced: false,
            hasProjectedTransfer: false,
            isClosed: false,
            isCovered: false,
            isProjected: false,
            isProjectedCovered: false,
            month: 'Jul2026',
            percentChange: 0,
          },
        ],
        id: 'internal/test-account1',
        indent: 0,
        isInactive: false,
        isNormal: true,
        isSpace: false,
        isTotal: false,
        title: 'test-account1',
      },
    ];
    let cellClickedData: CellClickEventData | null = null;
    const onCellClick = (e: CustomEvent<CellClickEventData>) => {
      cellClickedData = e.detail;
    };

    const element = await fixture<SummaryTable>(
      html`<summary-table
        .months=${months}
        .rows=${rows}
        @cellclick=${onCellClick}
      ></summary-table>`
    );

    // Drill into the Shadow DOM to verify content.
    expect(element.shadowRoot).not.to.be.null;
    assertShadowDomEqual(
      element,
      `<table>
        <thead>
          <tr>
            <th>Account</th>
            <th colspan="4">Aug2026</th>
            <th colspan="4">Jul2026</th>
          </tr>
          <tr>
            <th></th>
            <th>+/-</th>
            <th>$Bal</th>
            <th>Chg%</th>
            <th>?</th>
            <th>+/-</th>
            <th>$Bal</th>
            <th>Chg%</th>
            <th>?</th>
          </tr>
        </thead>
        <tbody>
          <tr class="total-row" id="row-0">
            <td><expand-button></expand-button><b>internal</b></td>
            <td class="add_sub" title="Net transactions for Aug2026 — click to view transfers summary">0.00</td>
            <td class="balance balance-unset summary-balance" title="Ending balance is not set&#10;Click to view summary">—</td>
            <td class="change">0</td>
            <td class="month-end unaccounted" title="Unaccounted amount unavailable (missing start or end balance)">—</td>
            <td class="add_sub" title="Net transactions for Jul2026 — click to view transfers summary">0.00</td>
            <td class="balance balance-unset summary-balance" title="Ending balance is not set&#10;Click to view summary">—</td>
            <td class="change">0</td>
            <td class="month-end unaccounted" title="Unaccounted amount unavailable (missing start or end balance)">—</td>
          </tr>
          <tr class="normal-row" id="row-1">
            <td id="test-account1">test-account1</td>
            <td class="add_sub" title="Net transactions for Aug2026 — click to view transfers summary">0.00</td>
            <td class="balance balance-unset coverage-uncovered" title="Ending balance is not set&#10;Does not cover negative balance with a payment in the next month&#10;Click to view statement">—</td>
            <td class="change">0</td>
            <td class="month-end unaccounted" title="Unaccounted amount unavailable (missing start or end balance)">—</td>
            <td class="add_sub" title="Net transactions for Jul2026 — click to view transfers summary">0.00</td>
            <td class="balance balance-unset coverage-uncovered" title="Ending balance is not set&#10;Does not cover negative balance with a payment in the next month&#10;Click to view statement">—</td>
            <td class="change">0</td>
            <td class="month-end unaccounted" title="Unaccounted amount unavailable (missing start or end balance)">—</td>
          </tr>
        </tbody>
      </table>`
    );
    const balanceCell = element.shadowRoot!.querySelector('td.balance') as HTMLElement;
    setTimeout(() => {
      balanceCell.click();
    });
    const {detail} = await oneEvent(element, 'cellclick');
    expect(cellClickedData!.rowId).to.equal('internal');
    expect(detail.rowId).to.equal('internal');
    expect(detail.month.toString()).to.equal('Aug2026');
    expect(detail.isSummary).to.be.true;
  });

  it('handles space/closed/projected/covered/url/inactive rows, click events, clipboard copy, and nested row folding', async () => {
    const months = ['Aug2026', 'Jul2026'];
    const baseAccount = (name: string, url = '') => ({
      address: '',
      closedOn: undefined,
      description: '',
      external: false,
      name,
      number: undefined,
      openedOn: undefined,
      owners: [],
      password: '',
      path: ['internal'],
      phone: '',
      summary: false,
      url,
      userName: '',
    });

    const rows: GqlTableRow[] = [
      {
        id: 'root',
        title: 'root',
        indent: 0,
        isSpace: false,
        isTotal: true,
        isNormal: false,
        isInactive: false,
        account: null,
        cells: [
          {
            month: 'Aug2026',
            isClosed: true,
            addSub: 0,
            balance: 0,
            isProjected: false,
            isCovered: true,
            isProjectedCovered: true,
            hasProjectedTransfer: false,
            percentChange: 0,
            annualizedPercentChange: 0,
            unaccounted: 0,
            balanced: true,
          },
          {
            month: 'Jul2026',
            isClosed: false,
            addSub: 10000,
            balance: 50000,
            isProjected: true,
            isCovered: true,
            isProjectedCovered: true,
            hasProjectedTransfer: false,
            percentChange: 10,
            annualizedPercentChange: 0,
            unaccounted: 250,
            balanced: false,
          },
        ],
      },
      {
        id: 'root/sub',
        title: 'sub',
        indent: 1,
        isSpace: false,
        isTotal: true,
        isNormal: false,
        isInactive: false,
        account: null,
        cells: [
          {
            month: 'Aug2026',
            isClosed: false,
            addSub: 5000,
            balance: 50000,
            isProjected: false,
            isCovered: true,
            isProjectedCovered: true,
            hasProjectedTransfer: false,
            percentChange: 5,
            annualizedPercentChange: 0,
            unaccounted: 0,
            balanced: true,
          },
          {
            month: 'Jul2026',
            isClosed: false,
            addSub: 5000,
            balance: 45000,
            isProjected: false,
            isCovered: true,
            isProjectedCovered: true,
            hasProjectedTransfer: false,
            percentChange: 0,
            annualizedPercentChange: 0,
            unaccounted: 0,
            balanced: true,
          },
        ],
      },
      {
        id: 'root/sub/checking',
        title: 'checking',
        indent: 2,
        isSpace: false,
        isTotal: false,
        isNormal: true,
        isInactive: false,
        account: baseAccount('checking', 'https://example.com/checking'),
        cells: [
          {
            month: 'Aug2026',
            isClosed: false,
            addSub: 1500,
            balance: -67000,
            isProjected: true,
            isCovered: false,
            isProjectedCovered: true,
            hasProjectedTransfer: true,
            percentChange: undefined as unknown as number,
            annualizedPercentChange: 0,
            unaccounted: 0,
            balanced: true,
          },
          {
            month: 'Jul2026',
            isClosed: true,
            addSub: 0,
            balance: 0,
            isProjected: false,
            isCovered: true,
            isProjectedCovered: true,
            hasProjectedTransfer: false,
            percentChange: 0,
            annualizedPercentChange: 0,
            unaccounted: 0,
            balanced: true,
          },
        ],
      },
      {
        id: 'root/sub/covered',
        title: 'covered',
        indent: 2,
        isSpace: false,
        isTotal: false,
        isNormal: true,
        isInactive: true,
        account: baseAccount('covered'),
        cells: [
          {
            month: 'Aug2026',
            isClosed: false,
            addSub: 0,
            balance: 10000,
            isProjected: false,
            isCovered: true,
            isProjectedCovered: true,
            hasProjectedTransfer: false,
            percentChange: 1.5,
            annualizedPercentChange: 0,
            unaccounted: 0,
            balanced: true,
          },
          {
            month: 'Jul2026',
            isClosed: false,
            addSub: 0,
            balance: 10000,
            isProjected: false,
            isCovered: true,
            isProjectedCovered: true,
            hasProjectedTransfer: false,
            percentChange: 0,
            annualizedPercentChange: 0,
            unaccounted: 0,
            balanced: true,
          },
        ],
      },
      {
        id: 'space-row',
        title: 'Section',
        indent: 0,
        isSpace: true,
        isTotal: false,
        isNormal: false,
        isInactive: false,
        account: null,
        cells: [],
      },
      {
        id: 'empty-row',
        title: 'Ignored',
        indent: 0,
        isSpace: false,
        isTotal: false,
        isNormal: false,
        isInactive: false,
        account: null,
        cells: [],
      },
    ];

    const element = await fixture<SummaryTable>(
      html`<summary-table .months=${months} .rows=${rows}></summary-table>`
    );

    const row0 = element.shadowRoot!.getElementById('row-0')!;
    const row1 = element.shadowRoot!.getElementById('row-1')!;
    const row2 = element.shadowRoot!.getElementById('row-2')!;
    const row3 = element.shadowRoot!.getElementById('row-3')!;
    const row4 = element.shadowRoot!.getElementById('row-4')!;

    // Space row, closed cells, link, projected/covered styles, infinity change, hidden inactive row
    expect(row0.querySelector('td.closed')).to.not.equal(null);
    expect(row2.querySelector('a')!.getAttribute('href')).to.equal('https://example.com/checking');
    expect(row2.querySelector('td.closed')).to.not.equal(null);
    const row2Balance = row2.querySelector('td.balance') as HTMLElement;
    expect(row2Balance.classList.contains('projected')).to.equal(true);
    expect(row2Balance.classList.contains('has-pending-tx')).to.equal(true);
    expect(row2Balance.classList.contains('coverage-projected')).to.equal(true);
    expect(row2Balance.textContent).to.include('◷');
    expect(row2Balance.getAttribute('title')).to.include('Balance is not confirmed (projected)');
    expect(row2Balance.getAttribute('title')).to.include('Has pending (projected) transactions');
    expect(row2Balance.getAttribute('title')).to.include('Covered only by a projected payment');
    expect(row2.querySelector('td.change')!.textContent!.trim()).to.equal('∞');
    expect(row3.hasAttribute('hidden')).to.equal(true);
    const row3Balance = row3.querySelector('td.balance') as HTMLElement;
    expect(row3Balance.classList.contains('coverage-uncovered')).to.equal(false);
    expect(row3Balance.classList.contains('coverage-projected')).to.equal(false);
    expect(row3Balance.getAttribute('title')).to.include('Balance is confirmed');
    expect(row4.querySelector('td.account_type')!.textContent).to.equal('Section');
    expect(element.shadowRoot!.getElementById('row-5')).to.equal(null);

    // Click add_sub on total row and normal row
    const totalAddSub = row0.querySelector('td.add_sub') as HTMLElement;
    setTimeout(() => totalAddSub.click());
    const totalAddSubEvent = await oneEvent(element, 'addSubCellClick');
    expect(totalAddSubEvent.detail.rowId).to.equal('root');
    expect(totalAddSubEvent.detail.month.toString()).to.equal('Jul2026');
    expect(totalAddSubEvent.detail.isSummary).to.equal(true);

    const normalAddSub = row2.querySelector('td.add_sub') as HTMLElement;
    setTimeout(() => normalAddSub.click());
    const normalAddSubEvent = await oneEvent(element, 'addSubCellClick');
    expect(normalAddSubEvent.detail.rowId).to.equal('root/sub/checking');
    expect(normalAddSubEvent.detail.isSummary).to.equal(false);

    // Click balance cell on normal row
    setTimeout(() => row2Balance.click());
    const normalBalEvent = await oneEvent(element, 'cellclick');
    expect(normalBalEvent.detail.rowId).to.equal('root/sub/checking');
    expect(normalBalEvent.detail.month.toString()).to.equal('Aug2026');
    expect(normalBalEvent.detail.isSummary).to.equal(false);

    // Click title cell on normal row
    const titleCell = element.shadowRoot!.getElementById('checking')!;
    setTimeout(() => titleCell.click());
    const titleEvent = await oneEvent(element, 'cellclick');
    expect(titleEvent.detail.rowId).to.equal('root/sub/checking');
    expect(titleEvent.detail.account?.name).to.equal('checking');
    expect(titleEvent.detail.month).to.equal(undefined);

    // Click unaccounted/accounted cells to copy to clipboard
    const copied: string[] = [];
    const origClipboardDesc = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: (text: string) => {
          copied.push(text);
          return Promise.resolve();
        },
      },
      configurable: true,
    });
    try {
      (row0.querySelector('td.unaccounted') as HTMLElement).click();
      (row2.querySelector('td.accounted') as HTMLElement).click();
      expect(copied).to.deep.equal(['2.50', '0.00']);

      element.copyToClipBoard(null);
      element.copyToClipBoard(undefined);
      expect(copied).to.deep.equal(['2.50', '0.00']);
    } finally {
      if (origClipboardDesc) {
        Object.defineProperty(navigator, 'clipboard', origClipboardDesc);
      }
    }

    // Nested row folding via expand-button toggle events
    const row0Btn = row0.querySelector('expand-button')!;
    const row1Btn = row1.querySelector('expand-button')!;

    row0Btn.dispatchEvent(new CustomEvent('toggle', {detail: {expanded: false}}));
    await element.updateComplete;
    expect(row1.hidden).to.equal(true);
    expect(row2.hidden).to.equal(true);

    row0Btn.dispatchEvent(new CustomEvent('toggle', {detail: {expanded: true}}));
    await element.updateComplete;
    expect(row1.hidden).to.equal(false);
    expect(row2.hidden).to.equal(false);

    // Collapse child (row1), then collapse & re-expand parent (row0) -> grandchild stays hidden
    row1Btn.dispatchEvent(new CustomEvent('toggle', {detail: {expanded: false}}));
    await element.updateComplete;
    expect(row2.hidden).to.equal(true);
    row0Btn.dispatchEvent(new CustomEvent('toggle', {detail: {expanded: false}}));
    await element.updateComplete;
    expect(row1.hidden).to.equal(true);
    expect(row2.hidden).to.equal(true);
    row0Btn.dispatchEvent(new CustomEvent('toggle', {detail: {expanded: true}}));
    await element.updateComplete;
    expect(row1.hidden).to.equal(false);
    expect(row2.hidden).to.equal(true);

    // Live reload with fresh rows preserves collapsed state of row1
    element.rows = rows.map((r) => ({...r}));
    await element.updateComplete;
    expect(element.shadowRoot!.getElementById('row-1')!.hidden).to.equal(false);
    expect(element.shadowRoot!.getElementById('row-2')!.hidden).to.equal(true);

    // Expanding row1 reveals row2 (and inactive child row3 when explicitly expanded)
    row1Btn.dispatchEvent(new CustomEvent('toggle', {detail: {expanded: true}}));
    await element.updateComplete;
    expect(element.shadowRoot!.getElementById('row-2')!.hidden).to.equal(false);
    expect(element.shadowRoot!.getElementById('row-3')!.hidden).to.equal(false);
  });

  it('starts inactive summary groups collapsed and expands them on toggle', async () => {
    const months = ['Aug2026'];
    const rows: GqlTableRow[] = [
      {
        id: 'external/inactive',
        title: 'inactive',
        indent: 0,
        isSpace: false,
        isTotal: true,
        isNormal: false,
        isInactive: true,
        account: null,
        cells: [],
      },
      {
        id: 'external/inactive/old-acct',
        title: 'old-acct',
        indent: 1,
        isSpace: false,
        isTotal: false,
        isNormal: true,
        isInactive: true,
        account: {
          address: '',
          closedOn: undefined,
          description: '',
          external: true,
          name: 'old-acct',
          number: undefined,
          openedOn: undefined,
          owners: [],
          password: '',
          path: ['external', 'inactive'],
          phone: '',
          summary: false,
          url: '',
          userName: '',
        },
        cells: [],
      },
    ];

    const element = await fixture<SummaryTable>(
      html`<summary-table .months=${months} .rows=${rows}></summary-table>`
    );

    const groupRow = element.shadowRoot!.getElementById('row-0')!;
    const childRow = element.shadowRoot!.getElementById('row-1')!;
    const btn = groupRow.querySelector('expand-button')!;
    expect(btn.expanded).to.equal(false);
    expect(childRow.hidden).to.equal(true);

    btn.dispatchEvent(new CustomEvent('toggle', {detail: {expanded: true}}));
    await element.updateComplete;
    expect(btn.expanded).to.equal(true);
    expect(childRow.hidden).to.equal(false);

    // Sticky header and first column styles
    const thead = element.shadowRoot!.querySelector('thead')!;
    const firstHeader = element.shadowRoot!.querySelector('thead th:first-child')!;
    const totalFirstCell = groupRow.querySelector('td:first-child')!;
    const normalFirstCell = childRow.querySelector('td:first-child')!;
    expect(getComputedStyle(thead).position).to.equal('sticky');
    expect(getComputedStyle(thead).top).to.equal('0px');
    expect(getComputedStyle(firstHeader).position).to.equal('sticky');
    expect(getComputedStyle(firstHeader).left).to.equal('0px');
    expect(getComputedStyle(totalFirstCell).position).to.equal('sticky');
    expect(getComputedStyle(totalFirstCell).left).to.equal('0px');
    expect(getComputedStyle(totalFirstCell).backgroundColor).to.equal('rgb(254, 249, 231)');
    expect(getComputedStyle(normalFirstCell).position).to.equal('sticky');
    expect(getComputedStyle(normalFirstCell).backgroundColor).to.equal('rgb(255, 255, 255)');
  });

  it('handles optional indent/cells and total-row rowId fallbacks on click', async () => {
    const months = ['Aug2026'];
    const makeCell = () => ({
      month: 'Aug2026',
      isClosed: false,
      addSub: 100,
      balance: 200,
      isProjected: false,
      isCovered: true,
      isProjectedCovered: true,
      hasProjectedTransfer: false,
      percentChange: 0,
      annualizedPercentChange: 0,
      unaccounted: 0,
      balanced: true,
    });
    const baseAccount = (name: string) => ({
      address: '',
      closedOn: undefined,
      description: '',
      external: false,
      name,
      number: undefined,
      openedOn: undefined,
      owners: [],
      password: '',
      path: [],
      phone: '',
      summary: false,
      url: '',
      userName: '',
    });

    const rows = [
      {
        id: undefined,
        title: 'fallback-title',
        indent: undefined,
        isSpace: false,
        isTotal: true,
        isNormal: false,
        isInactive: false,
        account: baseAccount('acct-fallback'),
        cells: [makeCell()],
      },
      {
        id: undefined,
        title: 'title-only',
        indent: 0,
        isSpace: false,
        isTotal: true,
        isNormal: false,
        isInactive: false,
        account: null,
        cells: [makeCell()],
      },
      {
        id: 'total-no-cells',
        title: 'total-no-cells',
        indent: undefined,
        isSpace: false,
        isTotal: true,
        isNormal: false,
        isInactive: false,
        account: null,
        cells: undefined,
      },
      {
        id: 'normal-no-cells',
        title: 'normal-no-cells',
        indent: undefined,
        isSpace: false,
        isTotal: false,
        isNormal: true,
        isInactive: false,
        account: baseAccount('normal-no-cells'),
        cells: undefined,
      },
    ] as unknown as GqlTableRow[];

    const element = await fixture<SummaryTable>(
      html`<summary-table .months=${months} .rows=${rows}></summary-table>`
    );

    const row0 = element.shadowRoot!.getElementById('row-0')!;
    const row1 = element.shadowRoot!.getElementById('row-1')!;

    // Row 0 falls back to account.name
    setTimeout(() => (row0.querySelector('td.add_sub') as HTMLElement).click());
    const ev0AddSub = await oneEvent(element, 'addSubCellClick');
    expect(ev0AddSub.detail.rowId).to.equal('acct-fallback');

    setTimeout(() => (row0.querySelector('td.balance') as HTMLElement).click());
    const ev0Bal = await oneEvent(element, 'cellclick');
    expect(ev0Bal.detail.rowId).to.equal('acct-fallback');

    // Row 1 falls back to row.title
    setTimeout(() => (row1.querySelector('td.add_sub') as HTMLElement).click());
    const ev1AddSub = await oneEvent(element, 'addSubCellClick');
    expect(ev1AddSub.detail.rowId).to.equal('title-only');

    setTimeout(() => (row1.querySelector('td.balance') as HTMLElement).click());
    const ev1Bal = await oneEvent(element, 'cellclick');
    expect(ev1Bal.detail.rowId).to.equal('title-only');
  });

  it('renders month completeness next to each month header with color classes and clamping', async () => {
    const months = ['Dec2026', 'Nov2026', 'Oct2026', 'Sep2026', 'Aug2026'];
    const monthCompleteness = [0, 0.2, 87.3, 99.8, 100];

    const element = await fixture<SummaryTable>(
      html`<summary-table
        .months=${months}
        .monthCompleteness=${monthCompleteness}
        .rows=${[]}
      ></summary-table>`
    );

    const badges = Array.from(
      element.shadowRoot!.querySelectorAll<HTMLSpanElement>(
        'thead tr:first-child th .month-completeness'
      )
    );
    expect(badges.map((b) => b.textContent)).to.deep.equal(['0%', '1%', '87%', '99%', '100%']);
    expect(badges.map((b) => b.className)).to.deep.equal([
      'month-completeness low',
      'month-completeness low',
      'month-completeness partial',
      'month-completeness partial',
      'month-completeness complete',
    ]);
    expect(badges[2]!.getAttribute('title')).to.equal('Month completeness: 87.3%');
    expect(badges[4]!.getAttribute('title')).to.equal('Month completeness: 100.0%');
  });

  it('distinguishes confirmed balance with pending transactions, projected balance, coverage, and unaccounted tooltips', async () => {
    const months = ['Oct2026'];
    const mkAcct = (name: string, external = false) => ({
      address: '',
      closedOn: undefined,
      description: '',
      external,
      name,
      number: undefined,
      openedOn: undefined,
      owners: [],
      password: '',
      path: [external ? 'external' : 'internal'],
      phone: '',
      summary: false,
      url: '',
      userName: '',
    });

    const rows: GqlTableRow[] = [
      {
        id: 'internal',
        title: 'internal',
        indent: 0,
        isSpace: false,
        isTotal: true,
        isNormal: false,
        isInactive: false,
        account: null,
        cells: [
          {
            month: 'Oct2026',
            isClosed: false,
            addSub: 0,
            balance: 50000,
            isProjected: true,
            isCovered: false,
            isProjectedCovered: false,
            hasProjectedTransfer: false,
            percentChange: 0,
            annualizedPercentChange: 0,
            unaccounted: -1250,
            balanced: false,
          },
        ],
      },
      {
        id: 'internal/confirmed-pending',
        title: 'confirmed-pending',
        indent: 1,
        isSpace: false,
        isTotal: false,
        isNormal: true,
        isInactive: false,
        account: mkAcct('confirmed-pending'),
        cells: [
          {
            month: 'Oct2026',
            isClosed: false,
            addSub: 1000,
            balance: 25000,
            isProjected: false,
            isCovered: true,
            isProjectedCovered: true,
            hasProjectedTransfer: true,
            percentChange: 4,
            annualizedPercentChange: 0,
            unaccounted: 0,
            balanced: true,
          },
        ],
      },
      {
        id: 'internal/uncovered-projected',
        title: 'uncovered-projected',
        indent: 1,
        isSpace: false,
        isTotal: false,
        isNormal: true,
        isInactive: false,
        account: mkAcct('uncovered-projected'),
        cells: [
          {
            month: 'Oct2026',
            isClosed: false,
            addSub: -5000,
            balance: -5000,
            isProjected: true,
            isCovered: false,
            isProjectedCovered: false,
            hasProjectedTransfer: false,
            percentChange: 0,
            annualizedPercentChange: 0,
            unaccounted: 0,
            balanced: true,
          },
        ],
      },
      {
        id: 'external/payroll',
        title: 'payroll',
        indent: 1,
        isSpace: false,
        isTotal: false,
        isNormal: true,
        isInactive: false,
        account: mkAcct('payroll', true),
        cells: [
          {
            month: 'Oct2026',
            isClosed: false,
            addSub: -260000,
            balance: -2025000,
            isProjected: false,
            isCovered: false,
            isProjectedCovered: false,
            hasProjectedTransfer: false,
            percentChange: 0,
            annualizedPercentChange: 0,
            unaccounted: 0,
            balanced: true,
          },
        ],
      },
    ];

    const element = await fixture<SummaryTable>(
      html`<summary-table .months=${months} .rows=${rows}></summary-table>`
    );

    // Summary row with projected balance and non-zero unaccounted
    const summaryBal = element.shadowRoot!.querySelector('#row-0 td.balance') as HTMLElement;
    const summaryUnacc = element.shadowRoot!.querySelector('#row-0 td.unaccounted') as HTMLElement;
    expect(summaryBal.classList.contains('projected')).to.equal(true);
    expect(summaryBal.getAttribute('title')).to.include(
      'Summary includes unconfirmed (projected) balances'
    );
    expect(summaryUnacc.getAttribute('title')).to.include('Unaccounted discrepancy: -12.50');

    // Confirmed balance with pending transactions: NOT styled as projected balance, shows ◷ marker
    const confirmedPendingBal = element.shadowRoot!.querySelector(
      '#row-1 td.balance'
    ) as HTMLElement;
    const confirmedPendingUnacc = element.shadowRoot!.querySelector(
      '#row-1 td.accounted'
    ) as HTMLElement;
    expect(confirmedPendingBal.classList.contains('projected')).to.equal(false);
    expect(confirmedPendingBal.classList.contains('has-pending-tx')).to.equal(true);
    expect(confirmedPendingBal.textContent).to.include('◷');
    expect(confirmedPendingBal.getAttribute('title')).to.include('Balance is confirmed');
    expect(confirmedPendingBal.getAttribute('title')).to.include(
      'Has pending (projected) transactions'
    );
    expect(confirmedPendingUnacc.getAttribute('title')).to.include(
      'Balanced (unaccounted is 0.00)'
    );

    // Projected balance + uncovered negative balance on internal account
    const uncoveredBal = element.shadowRoot!.querySelector('#row-2 td.balance') as HTMLElement;
    expect(uncoveredBal.classList.contains('projected')).to.equal(true);
    expect(uncoveredBal.classList.contains('coverage-uncovered')).to.equal(true);
    expect(uncoveredBal.getAttribute('title')).to.include('Balance is not confirmed (projected)');
    expect(uncoveredBal.getAttribute('title')).to.include(
      'Does not cover negative balance with a payment in the next month'
    );

    // External account with negative uncovered balance is NOT marked for coverage at all
    const externalBal = element.shadowRoot!.querySelector('#row-3 td.balance') as HTMLElement;
    expect(externalBal.classList.contains('coverage-uncovered')).to.equal(false);
    expect(externalBal.classList.contains('coverage-projected')).to.equal(false);
    expect(externalBal.getAttribute('title')).to.equal(
      'Balance is confirmed\nClick to view statement'
    );
  });
});
