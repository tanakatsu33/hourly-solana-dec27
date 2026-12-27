import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import type { Hello, Account, Bar, Batch, Fill, Reply } from './vendor/makefun-bars.ts';

const hello: Hello = {
  type: 'hello', protocol: 'agent-fun/bars-replay/v1', seed: '1',
  symbols: ['SOL', 'RAY', 'WIF', 'WETH'].map(symbol => ({ symbol,
    mint: 'So11111111111111111111111111111111111111112', price_scale: 0, qty_scale: 0 })),
  capital: { quote: 'USDC', quote_scale: 6, quote_units: '10000000000' },
  caps: { max_open_positions: 3, max_orders_per_bar: 3, max_weight_bps: 2500, shorts: false, leverage: false },
  fees: { fee_bps: 10, slippage_bps: 5, min_notional_quote_units: '1000000' },
  bar_interval: '1h', first_close_ms: 3_600_000, warmup_bars: 26, latency_bars: 1,
};
function account(held = false, equity = '10000000000'): Account {
  return { cash_quote_units: held ? '8000000000' : equity, equity_quote_units: equity,
    positions: held ? [{ symbol: 'SOL', qty: '10', cost_quote_units: '1260000000' }] : [] };
}
function bar(seq: number, symbol = 'SOL', price = String(100 + seq)): Bar {
  return { symbol, t: (seq + 1) * 3_600_000, o: price, h: price, l: price, c: price,
    v: null, o_depth: ['10000000000000'], c_depth: ['10000000000000'] };
}
function batches(count: number): Batch[] {
  return Array.from({ length: count }, (_, seq) => ({ type: 'batch', seq,
    t: (seq + 1) * 3_600_000, bars: [bar(seq)], fills: [], account: account() }));
}
function fill(seq: number, side: 'buy' | 'sell', rejected = false): Fill {
  return { client_id: `test-${seq}`, symbol: 'SOL', side,
    status: rejected ? 'rejected' : 'filled', reason: rejected ? 'max_slippage' : null,
    decided_bar: seq - 1, fill_bar: seq, price: String(100 + seq), qty: '10',
    notional_quote_units: '1260000000', fee_quote_units: '1260000' };
}
function replay(data: Batch[], greeting = hello): Reply[] {
  const input = [greeting, ...data, { type: 'done', seq: data.length,
    reason: 'end_of_data', account: data.at(-1)!.account }].map(x => JSON.stringify(x)).join('\n') + '\n';
  const runs = [0, 1].map(() => spawnSync(process.execPath, ['main.ts'],
    { input, encoding: 'utf8', env: {}, timeout: 10_000 }));
  for (const run of runs) assert.equal(run.status, 0, run.stderr);
  assert.equal(runs[0].stdout, runs[1].stdout, 'complete wire output must match byte for byte');
  console.log('actions', createHash('sha256').update(runs[0].stdout).digest('hex'));
  const replies: Reply[] = runs[0].stdout.trim().split('\n').map(line => JSON.parse(line));
  assert.equal(replies.length, data.length);
  replies.forEach((reply, seq) => {
    assert.equal(reply.type, 'reply'); assert.equal(reply.seq, seq);
    assert.ok(reply.orders.length <= greeting.caps.max_orders_per_bar);
  });
  return replies;
}

test('warmup and confirmation precede buys; zero depth prevents entry', () => {
  const data = batches(28);
  data[27].bars[0].c_depth = ['0'];
  const out = replay(data);
  out.slice(0, 26).forEach(r => assert.deepEqual(r.orders, []));
  assert.equal(out[26].orders[0].side, 'buy');
  assert.deepEqual(out[27].orders, []);
});

test('bad observations reset history and latch exits across rejection', () => {
  for (const fault of ['missing', 'duplicate', 'ohlc', 'canonical', 'overflow', 'gap']) {
    const data = batches(31);
    for (let i = 27; i < 30; i++) data[i].account = account(true);
    data[27].fills = [fill(27, 'buy')];
    data[29].fills = [fill(29, 'sell', true)];
    data[30].fills = [fill(30, 'sell')];
    if (fault === 'missing') data[27].bars = [];
    if (fault === 'duplicate') data[27].bars.push(bar(27));
    if (fault === 'ohlc') data[27].bars[0].h = '1';
    if (fault === 'canonical') data[27].bars[0].c = '0127';
    if (fault === 'overflow') data[27].bars = [bar(27, 'SOL', '18446744073709551616')];
    if (fault === 'gap') for (let i = 27; i < 31; i++) {
      data[i].t += 3_600_000; data[i].bars[0].t = data[i].t;
    }
    const out = replay(data);
    assert.equal(out[28].orders[0].side, 'sell', fault);
    assert.equal(out[29].orders[0].side, 'sell', fault);
    assert.deepEqual(out[30].orders, []);
  }
});

test('filled sell waits two full bars before reentry', () => {
  const data = batches(32); data[27].fills = [fill(27, 'sell')];
  const out = replay(data);
  for (let i = 27; i <= 29; i++) assert.deepEqual(out[i].orders, []);
  assert.equal(out[30].orders[0].side, 'buy');
});

test('18 percent drawdown permanently halts new risk', () => {
  const data = batches(31);
  data[27].account = account(true, '8200000000'); data[27].fills = [fill(27, 'buy')];
  const out = replay(data);
  assert.equal(out[27].orders[0].side, 'sell');
  out.slice(28).forEach(r => assert.deepEqual(r.orders, []));
});

test('ties, position/order caps, weight and cash conservation', () => {
  const data = batches(27);
  data.forEach(b => { b.bars = hello.symbols.map(s => bar(b.seq, s.symbol)); });
  const orders = replay(data)[26].orders;
  assert.deepEqual(orders.map(o => o.symbol), ['RAY', 'SOL', 'WETH']);
  let spent = 0n;
  for (const order of orders) {
    assert.equal(order.side, 'buy');
    if (order.side === 'buy') {
      const amount = BigInt(order.notional_quote_units);
      assert.ok(amount <= 2_200_000_000n); spent += amount;
    }
  }
  assert.ok(spent <= 10_000_000_000n);
  const tight = { ...hello, caps: { ...hello.caps, max_orders_per_bar: 1, max_open_positions: 1 } };
  assert.equal(replay(data, tight)[26].orders.length, 1);
});

test('two-hop depth sums to the 40bps impact budget', () => {
  const data = batches(27);
  data.forEach(b => { b.bars[0].c_depth = ['100000000000', '100000000000']; });
  const order = replay(data)[26].orders[0];
  assert.equal(order.side, 'buy');
  if (order.side === 'buy') assert.equal(order.notional_quote_units, '200000000');
});

test('last two scored bars disallow buys; falling prices stay flat', () => {
  const out = replay(batches(98));
  assert.equal(out[95].orders[0].side, 'buy');
  out.slice(96).forEach(r => assert.deepEqual(r.orders, []));
  const down = batches(98);
  down.forEach(b => { b.bars = [bar(b.seq, 'SOL', String(300 - b.seq))]; });
  replay(down).forEach(r => assert.deepEqual(r.orders, []));
});

test('late minimum-trade catchup aged exit persists after rejected sell', () => {
  const data = batches(78);
  for (let i = 27; i < data.length; i++) data[i].account = account(true);
  data[27].fills = [fill(27, 'buy')]; data[75].fills = [fill(75, 'sell', true)];
  const out = replay(data);
  assert.equal(out[74].orders[0].side, 'sell');
  assert.equal(out[75].orders[0].side, 'sell');
});
