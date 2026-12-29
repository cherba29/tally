import {expect} from 'vitest';
import {BackendClient, type ConnectionState} from './api';

class MockWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;

  static instances: MockWebSocket[] = [];

  readonly url: string;
  readonly protocol: string;
  readyState: number = MockWebSocket.CONNECTING;
  sent: string[] = [];
  closeCalls = 0;

  onopen: ((ev: Event) => void) | null = null;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onclose: ((ev: CloseEvent) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;

  constructor(url: string, protocol: string) {
    this.url = url;
    this.protocol = protocol;
    MockWebSocket.instances.push(this);
  }

  send(data: string) {
    this.sent.push(data);
  }

  close() {
    this.closeCalls++;
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.(new CloseEvent('close'));
  }

  emitOpen() {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.(new Event('open'));
  }

  emitMessage(payload: unknown) {
    this.onmessage?.(new MessageEvent('message', {data: JSON.stringify(payload)}));
  }

  emitRawMessage(raw: string) {
    this.onmessage?.(new MessageEvent('message', {data: raw}));
  }

  emitError() {
    this.onerror?.(new Event('error'));
  }
}

describe('BackendClient GraphQL queries', () => {
  const originalFetch = globalThis.fetch;
  let capturedRequests: Array<{
    url: string;
    body: {operationName: string; variables: Record<string, unknown>};
  }>;
  let nextResponseData: Record<string, unknown>;

  beforeEach(() => {
    capturedRequests = [];
    nextResponseData = {};
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const body = JSON.parse(String(init?.body ?? '{}'));
      capturedRequests.push({url, body});
      return new Response(JSON.stringify({data: nextResponseData}), {
        status: 200,
        headers: {'content-type': 'application/json'},
      });
    }) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('loadTable sends table query with expected variables', async () => {
    nextResponseData = {
      table: {currentOwner: 'alex', owners: ['alex'], months: ['Nov2026'], rows: []},
    };
    const client = new BackendClient();
    const result = await client.loadTable('alex', 'Jul2026', 'Nov2026');

    expect(capturedRequests).to.have.lengthOf(1);
    expect(capturedRequests[0]!.url).to.match(/\/graphql$/);
    expect(capturedRequests[0]!.body.operationName).to.equal('table');
    expect(capturedRequests[0]!.body.variables).to.deep.equal({
      owner: 'alex',
      startMonth: 'Jul2026',
      endMonth: 'Nov2026',
    });
    expect(result.data?.table?.currentOwner).to.equal('alex');
  });

  it('loadSummaryData sends summary query with expected variables and parses flows', async () => {
    nextResponseData = {
      summary: {
        statements: [],
        total: null,
        flows: {
          nodes: [
            {
              id: 'src:alex/external/payroll',
              label: 'payroll',
              accountPath: 'alex/external/payroll',
              stage: 'SOURCE',
              isExternal: true,
              isSynthetic: false,
              isGrouped: false,
            },
          ],
          links: [
            {
              source: 'src:alex/external/payroll',
              target: 'mid:alex/internal/checking',
              amount: 100000,
              transactionCount: 1,
            },
          ],
        },
      },
    };
    const client = new BackendClient();
    const result = await client.loadSummaryData('alex/internal', 'Jul2026', 'Nov2026');

    expect(capturedRequests).to.have.lengthOf(1);
    expect(capturedRequests[0]!.body.operationName).to.equal('summary');
    expect(capturedRequests[0]!.body.variables).to.deep.equal({
      accountPath: 'alex/internal',
      startMonth: 'Jul2026',
      endMonth: 'Nov2026',
    });
    expect(result.data?.summary?.statements).to.deep.equal([]);
    expect(result.data?.summary?.flows?.nodes).to.have.lengthOf(1);
    expect(result.data?.summary?.flows?.links[0]?.amount).to.equal(100000);
  });

  it('loadTransferSummaryData sends transfersSummary query with expected variables', async () => {
    nextResponseData = {transfersSummary: {months: ['Nov2026'], data: []}};
    const client = new BackendClient();
    const result = await client.loadTransferSummaryData('alex/internal', undefined, 'Nov2026');

    expect(capturedRequests).to.have.lengthOf(1);
    expect(capturedRequests[0]!.body.operationName).to.equal('transfersSummary');
    expect(capturedRequests[0]!.body.variables).to.deep.equal({
      accountPath: 'alex/internal',
      startMonth: null,
      endMonth: 'Nov2026',
    });
    expect(result.data?.transfersSummary?.months).to.deep.equal(['Nov2026']);
  });

  it('loadStatement sends statement query with expected variables', async () => {
    nextResponseData = {
      statement: {
        name: 'checking',
        month: 'Nov2026',
        inFlows: 0,
        outFlows: 0,
        income: 0,
        totalPayments: 0,
        totalTransfers: 0,
        isClosed: false,
        isCovered: true,
        isProjectedCovered: true,
        hasProjectedTransfer: false,
        change: 0,
        addSub: 0,
        percentChange: 0,
        annualizedPercentChange: 0,
        unaccounted: 0,
        startBalance: null,
        endBalance: null,
        transactions: [],
      },
    };
    const client = new BackendClient();
    const result = await client.loadStatement('alex/internal/checking', 'Nov2026');

    expect(capturedRequests).to.have.lengthOf(1);
    expect(capturedRequests[0]!.body.operationName).to.equal('statement');
    expect(capturedRequests[0]!.body.variables).to.deep.equal({
      accountPath: 'alex/internal/checking',
      month: 'Nov2026',
    });
    expect(result.data?.statement?.name).to.equal('checking');
  });

  it('loadRecurringTransactions sends recurringTransactions query with expected variables', async () => {
    nextResponseData = {
      recurringTransactions: {
        id: 'grp-1',
        label: 'Fiber internet',
        cadence: 'MONTHLY',
        occurrenceCount: 5,
        averageAmount: 7500,
        minAmount: 7500,
        maxAmount: 7500,
        totalAmount: 37500,
        isFixedAmount: true,
        typicalDayOfMonth: 18,
        transactions: [],
      },
    };
    const client = new BackendClient();
    const res1 = await client.loadRecurringTransactions('grp-1', 'alex/internal/checking');
    expect(capturedRequests[0]!.body.operationName).to.equal('recurringTransactions');
    expect(capturedRequests[0]!.body.variables).to.deep.equal({
      groupId: 'grp-1',
      accountPath: 'alex/internal/checking',
    });
    expect(res1.data?.recurringTransactions?.label).to.equal('Fiber internet');

    await client.loadRecurringTransactions('grp-1');
    expect(capturedRequests[1]!.body.variables).to.deep.equal({
      groupId: 'grp-1',
      accountPath: null,
    });
  });

  it('returns error object when GraphQL response contains errors', async () => {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          data: null,
          errors: [{message: 'YAML error'}, {}],
        }),
        {status: 200, headers: {'content-type': 'application/json'}}
      )) as typeof fetch;

    const client = new BackendClient();
    const result = await client.loadTable('alex', 'Jul2026', 'Nov2026');
    expect(result.error?.message).to.equal('YAML error\nGraphQL error');
  });

  it('throws descriptive Error on non-OK HTTP responses (JSON errors and non-JSON body)', async () => {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({errors: [{message: 'Bad query'}, {}]}), {
        status: 400,
        statusText: 'Bad Request',
        headers: {'content-type': 'application/json'},
      })) as typeof fetch;

    const client = new BackendClient();
    let err1: Error | undefined;
    try {
      await client.loadSummaryData('alex/internal', undefined, 'Nov2026');
    } catch (e) {
      err1 = e as Error;
    }
    expect(err1?.message).to.equal('Bad query\nGraphQL error');

    globalThis.fetch = (async () =>
      new Response('Internal error', {
        status: 500,
        statusText: 'Internal Server Error',
      })) as typeof fetch;

    let err2: Error | undefined;
    try {
      await client.loadStatement('alex/internal/checking', 'Nov2026');
    } catch (e) {
      err2 = e as Error;
    }
    expect(err2?.message).to.equal('GraphQL request failed (500 Internal Server Error)');
  });
});

describe('BackendClient.subscribeToUpdates', () => {
  const originalWebSocket = globalThis.WebSocket;

  beforeEach(() => {
    MockWebSocket.instances = [];
    (globalThis as unknown as {WebSocket: typeof MockWebSocket}).WebSocket = MockWebSocket;
  });

  afterEach(() => {
    globalThis.WebSocket = originalWebSocket;
  });

  it('sends complete before closing on unsubscribe', () => {
    const client = new BackendClient();
    let reloadCount = 0;
    const unsubscribe = client.subscribeToUpdates(() => {
      reloadCount++;
    });

    expect(MockWebSocket.instances).to.have.lengthOf(1);
    const ws = MockWebSocket.instances[0]!;
    expect(ws.protocol).to.equal('graphql-transport-ws');
    const expectedProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    expect(ws.url).to.equal(`${expectedProtocol}//${window.location.host}/subscriptions`);

    ws.emitOpen();
    expect(ws.sent.map((m) => JSON.parse(m))).to.deep.equal([{type: 'connection_init'}]);

    ws.emitMessage({type: 'connection_ack'});
    expect(ws.sent.map((m) => JSON.parse(m))).to.deep.equal([
      {type: 'connection_init'},
      {id: '1', type: 'subscribe', payload: {query: 'subscription { tableUpdates }'}},
    ]);

    ws.emitMessage({id: '1', type: 'next', payload: {data: {tableUpdates: true}}});
    expect(reloadCount).to.equal(1);

    unsubscribe();
    expect(ws.sent.map((m) => JSON.parse(m))).to.deep.equal([
      {type: 'connection_init'},
      {id: '1', type: 'subscribe', payload: {query: 'subscription { tableUpdates }'}},
      {id: '1', type: 'complete'},
    ]);
    expect(ws.closeCalls).to.equal(1);
  });

  it('sends complete once and closes on pagehide/beforeunload', () => {
    const client = new BackendClient();
    const unsubscribe = client.subscribeToUpdates(() => {});

    const ws = MockWebSocket.instances[0]!;
    ws.emitOpen();
    ws.emitMessage({type: 'connection_ack'});

    window.dispatchEvent(new Event('pagehide'));
    window.dispatchEvent(new Event('beforeunload'));

    const completeMessages = ws.sent.map((m) => JSON.parse(m)).filter((m) => m.type === 'complete');
    expect(completeMessages).to.deep.equal([{id: '1', type: 'complete'}]);
    expect(ws.closeCalls).to.equal(1);

    unsubscribe();
    expect(ws.closeCalls).to.equal(1);
  });

  it('does not send complete for an already-errored operation', () => {
    const client = new BackendClient();
    let reloadCount = 0;
    const unsubscribe = client.subscribeToUpdates(() => {
      reloadCount++;
    });

    const ws = MockWebSocket.instances[0]!;
    ws.emitOpen();
    ws.emitMessage({type: 'connection_ack'});
    ws.emitMessage({id: '1', type: 'error', payload: [{message: 'YAML error'}]});
    expect(reloadCount).to.equal(1);

    unsubscribe();
    const completeMessages = ws.sent.map((m) => JSON.parse(m)).filter((m) => m.type === 'complete');
    expect(completeMessages).to.have.lengthOf(0);
    expect(ws.closeCalls).to.equal(1);
  });

  it('returns a no-op unsubscribe and reports disconnected when WebSocket is unavailable', () => {
    (globalThis as unknown as {WebSocket: unknown}).WebSocket = undefined;
    const client = new BackendClient();
    const states: ConnectionState[] = [];
    const unsubscribe = client.subscribeToUpdates(
      () => {},
      (state) => states.push(state)
    );
    expect(() => unsubscribe()).to.not.throw();
    expect(MockWebSocket.instances).to.have.lengthOf(0);
    expect(states).to.deep.equal(['disconnected']);
  });

  it('handles server complete, malformed JSON, send errors on complete, and late onopen after close', () => {
    const client = new BackendClient();
    const unsubscribe = client.subscribeToUpdates(() => {});
    const ws = MockWebSocket.instances[0]!;
    ws.emitOpen();
    ws.emitMessage({type: 'connection_ack'});

    // Server sends complete for active subscription
    ws.emitMessage({id: '1', type: 'complete'});
    // Malformed JSON is caught without throwing
    ws.emitRawMessage('not-valid-json');
    // onerror handler does not throw
    ws.emitError();

    unsubscribe();
    const completeMessages = ws.sent.map((m) => JSON.parse(m)).filter((m) => m.type === 'complete');
    expect(completeMessages).to.have.lengthOf(0);

    // sendComplete catches errors from ws.send
    const unsubscribe2 = client.subscribeToUpdates(() => {});
    const ws2 = MockWebSocket.instances[1]!;
    ws2.emitOpen();
    ws2.emitMessage({type: 'connection_ack'});
    ws2.send = () => {
      throw new Error('closing');
    };
    expect(() => unsubscribe2()).to.not.throw();
    expect(ws2.closeCalls).to.equal(1);

    // Late onopen after unsubscribe closes socket without sending connection_init
    const unsubscribe3 = client.subscribeToUpdates(() => {});
    const ws3 = MockWebSocket.instances[2]!;
    unsubscribe3();
    ws3.emitOpen();
    expect(ws3.sent).to.have.lengthOf(0);
    expect(ws3.closeCalls).to.equal(2);
  });

  it('resubscribes after error, reconnects on unexpected close, cancels reconnect on unsubscribe, and retries constructor errors', () => {
    const timers = new Map<number, {cb: () => void; delay: number}>();
    let nextId = 1;
    const origSetTimeout = globalThis.setTimeout;
    const origClearTimeout = globalThis.clearTimeout;
    globalThis.setTimeout = ((cb: () => void, delay = 0) => {
      const id = nextId++;
      timers.set(id, {cb, delay});
      return id as unknown as ReturnType<typeof setTimeout>;
    }) as typeof setTimeout;
    globalThis.clearTimeout = ((id: ReturnType<typeof setTimeout>) => {
      timers.delete(id as unknown as number);
    }) as typeof clearTimeout;

    try {
      const client = new BackendClient();
      let reloads = 0;
      const states: ConnectionState[] = [];
      const unsubscribe = client.subscribeToUpdates(
        () => {
          reloads++;
        },
        (state) => states.push(state)
      );

      const ws1 = MockWebSocket.instances[0]!;
      ws1.emitOpen();
      ws1.emitMessage({type: 'connection_ack'});
      expect(states).to.deep.equal(['connected']);

      // Error triggers reload and schedules 1000ms resubscribe
      ws1.emitMessage({id: '1', type: 'error', payload: [{message: 'err'}]});
      expect(reloads).to.equal(1);
      expect(timers.size).to.equal(1);
      const resubEntry = Array.from(timers.entries())[0]!;
      expect(resubEntry[1].delay).to.equal(1000);
      timers.delete(resubEntry[0]);
      resubEntry[1].cb();

      expect(ws1.sent.map((m) => JSON.parse(m)).pop()).to.deep.equal({
        id: '2',
        type: 'subscribe',
        payload: {query: 'subscription { tableUpdates }'},
      });

      // Unexpected close schedules 3000ms reconnect and reports reconnecting
      ws1.readyState = MockWebSocket.CLOSED;
      ws1.onclose?.(new CloseEvent('close'));
      expect(states).to.deep.equal(['connected', 'reconnecting']);
      expect(timers.size).to.equal(1);
      const reconnEntry = Array.from(timers.entries())[0]!;
      expect(reconnEntry[1].delay).to.equal(3000);
      timers.delete(reconnEntry[0]);
      reconnEntry[1].cb();
      expect(MockWebSocket.instances).to.have.lengthOf(2);

      // Reconnecting socket completes handshake -> back to connected
      const ws2 = MockWebSocket.instances[1]!;
      ws2.emitOpen();
      ws2.emitMessage({type: 'connection_ack'});
      expect(states).to.deep.equal(['connected', 'reconnecting', 'connected']);

      // Unexpected close followed by unsubscribe clears pending reconnect timeout and reports disconnected once
      ws2.readyState = MockWebSocket.CLOSED;
      ws2.onclose?.(new CloseEvent('close'));
      expect(states).to.deep.equal(['connected', 'reconnecting', 'connected', 'reconnecting']);
      expect(timers.size).to.equal(1);
      unsubscribe();
      unsubscribe();
      expect(timers.size).to.equal(0);
      expect(states).to.deep.equal([
        'connected',
        'reconnecting',
        'connected',
        'reconnecting',
        'disconnected',
      ]);

      // WebSocket constructor throwing schedules 3000ms reconnect and reports reconnecting
      class ThrowingWebSocket {
        static readonly OPEN = 1;
        static readonly CONNECTING = 0;
        constructor() {
          throw new Error('ws init failed');
        }
      }
      (globalThis as unknown as {WebSocket: typeof ThrowingWebSocket}).WebSocket =
        ThrowingWebSocket;
      const throwingStates: ConnectionState[] = [];
      const unsubscribeThrowing = client.subscribeToUpdates(
        () => {},
        (state) => throwingStates.push(state)
      );
      expect(throwingStates).to.deep.equal(['reconnecting']);
      expect(timers.size).to.equal(1);
      expect(Array.from(timers.values())[0]!.delay).to.equal(3000);
      unsubscribeThrowing();
      expect(throwingStates).to.deep.equal(['reconnecting', 'disconnected']);
      expect(timers.size).to.equal(0);
    } finally {
      globalThis.setTimeout = origSetTimeout;
      globalThis.clearTimeout = origClearTimeout;
    }
  });

  it('responds to ping with pong, reloads on reconnect, backs off exponentially, and recovers from bfcache', () => {
    const timers = new Map<number, {cb: () => void; delay: number}>();
    let nextId = 1;
    const origSetTimeout = globalThis.setTimeout;
    const origClearTimeout = globalThis.clearTimeout;
    globalThis.setTimeout = ((cb: () => void, delay = 0) => {
      const id = nextId++;
      timers.set(id, {cb, delay});
      return id as unknown as ReturnType<typeof setTimeout>;
    }) as typeof setTimeout;
    globalThis.clearTimeout = ((id: ReturnType<typeof setTimeout>) => {
      timers.delete(id as unknown as number);
    }) as typeof clearTimeout;

    const fireOnlyTimer = () => {
      expect(timers.size).to.equal(1);
      const [id, entry] = Array.from(timers.entries())[0]!;
      timers.delete(id);
      entry.cb();
      return entry.delay;
    };

    try {
      const client = new BackendClient();
      let reloads = 0;
      const unsubscribe = client.subscribeToUpdates(() => {
        reloads++;
      });

      const ws1 = MockWebSocket.instances[0]!;
      ws1.emitOpen();
      ws1.emitMessage({type: 'connection_ack'});
      expect(reloads).to.equal(0);

      // Server ping -> client replies with pong
      ws1.emitMessage({type: 'ping'});
      expect(ws1.sent.map((m) => JSON.parse(m)).pop()).to.deep.equal({type: 'pong'});

      // Consecutive subscription errors back off: 1000ms -> 2000ms
      ws1.emitMessage({id: '1', type: 'error', payload: [{message: 'err1'}]});
      expect(fireOnlyTimer()).to.equal(1000);
      ws1.emitMessage({id: '2', type: 'error', payload: [{message: 'err2'}]});
      expect(fireOnlyTimer()).to.equal(2000);

      // Successful 'next' resets resubscribe backoff back to 1000ms
      ws1.emitMessage({id: '3', type: 'next', payload: {data: {tableUpdates: true}}});
      ws1.emitMessage({id: '3', type: 'error', payload: [{message: 'err3'}]});
      expect(fireOnlyTimer()).to.equal(1000);

      // Consecutive unexpected closes back off: 3000ms -> 6000ms
      ws1.readyState = MockWebSocket.CLOSED;
      ws1.onclose?.(new CloseEvent('close'));
      expect(fireOnlyTimer()).to.equal(3000);

      const ws2 = MockWebSocket.instances[1]!;
      ws2.readyState = MockWebSocket.CLOSED;
      ws2.onclose?.(new CloseEvent('close'));
      expect(fireOnlyTimer()).to.equal(6000);

      // Reconnecting socket completes handshake -> triggers reload and resets reconnect backoff
      const reloadsBeforeReconnect = reloads;
      const ws3 = MockWebSocket.instances[2]!;
      ws3.emitOpen();
      ws3.emitMessage({type: 'connection_ack'});
      expect(reloads).to.equal(reloadsBeforeReconnect + 1);

      // bfcache: pagehide suspends without scheduling reconnect; persisted pageshow reconnects
      window.dispatchEvent(new Event('pagehide'));
      expect(timers.size).to.equal(0);
      const pageShow = new PageTransitionEvent('pageshow', {persisted: true});
      window.dispatchEvent(pageShow);
      expect(MockWebSocket.instances).to.have.lengthOf(4);
      const ws4 = MockWebSocket.instances[3]!;
      ws4.emitOpen();
      ws4.emitMessage({type: 'connection_ack'});
      expect(reloads).to.equal(reloadsBeforeReconnect + 2);

      unsubscribe();
    } finally {
      globalThis.setTimeout = origSetTimeout;
      globalThis.clearTimeout = origClearTimeout;
    }
  });
});
