import { runBars, U64_MAX, type Bar, type BarsState, type Bot, type OrderInput } from './vendor/makefun-bars.ts';

// All decisions depend only on hello, completed bars, fills, and the replay account.
interface Series {
  time: number; count: number; fast: number; slow: number; closes: number[];
  momentum: number; confirmed: number; entry: number; peak: number;
  opened: number; exit: boolean; restUntil: number;
}
const min = (a: bigint, b: bigint) => a < b ? a : b;
const MAX_SLIPPAGE_BPS = 300;

function usable(bar: Bar, time: number): boolean {
  if (bar.t !== time) return false;
  const prices = [bar.o, bar.h, bar.l, bar.c];
  if (!prices.every(p => /^(0|[1-9][0-9]{0,19})$/.test(p))) return false;
  const [o, h, l, c] = prices.map(BigInt);
  return l > 0n && h <= U64_MAX && l <= o && o <= h && l <= c && c <= h;
}

function liquidStake(state: BarsState, symbol: string, requested: bigint): bigint {
  const depths = state.depthAt(symbol);
  if (!depths?.length || depths.some(d => d <= 0n)) return 0n;
  const product = depths.reduce((a, d) => a * d, 1n);
  const sum = depths.reduce((a, d) => a + product / d, 0n);
  // Sum of reciprocal pool depths bounds estimated impact to 40 basis points.
  const limit = 40n * product * 10n ** BigInt(state.hello.capital.quote_scale)
    / (10_000n * 1_000_000n * sum);
  return min(requested, limit);
}

export function createMomentumBot(): Bot {
  const series = new Map<string, Series>();
  let filled = 0;
  let high = 0n;
  let halted = false;
  return {
    onHello(state) {
      high = state.equity;
      for (const { symbol } of state.hello.symbols) series.set(symbol, {
        time: -1, count: 0, fast: 0, slow: 0, closes: [], momentum: 0,
        confirmed: 0, entry: 0, peak: 0, opened: -1, exit: false, restUntil: -1,
      });
    },
    onBatch(state, batch) {
      const elapsed = batch.seq - state.warmupBars;
      for (const fill of batch.fills) {
        if (fill.status !== 'filled') continue;
        filled++;
        const x = series.get(fill.symbol);
        if (!x) continue;
        if (fill.side === 'buy') {
          x.entry = x.peak = Number(fill.price);
          x.opened = batch.seq;
          x.exit = false;
        } else if (!state.positions.has(fill.symbol)) {
          x.exit = false;
          x.restUntil = batch.seq + 2;
          x.confirmed = 0;
        }
      }
      const catchup = elapsed >= 48 && filled < 8;
      const interval = { '1h': 3_600_000, '1m': 60_000, '1d': 86_400_000 }[state.hello.bar_interval];
      const fresh = new Map<string, number>();
      const grouped = new Map<string, Bar[]>();
      for (const bar of batch.bars) {
        const group = grouped.get(bar.symbol);
        if (group) group.push(bar);
        else grouped.set(bar.symbol, [bar]);
      }
      for (const [symbol, x] of series) {
        const observations = grouped.get(symbol) ?? [];
        const bar = observations.length === 1 ? observations[0] : undefined;
        const valid = bar !== undefined && usable(bar, batch.t);
        if (!valid || batch.t - x.time !== interval) {
          x.count = 0;
          x.closes = [];
          x.confirmed = 0;
          if (state.positions.has(symbol)) x.exit = true;
        }
        if (!valid) { x.time = -1; continue; }
        const close = Number(bar!.c);
        x.time = batch.t;
        if (x.count === 0) x.fast = x.slow = close;
        else {
          x.fast = (11 * x.fast + 2 * close) / 13;
          x.slow = (25 * x.slow + 2 * close) / 27;
        }
        x.count++;
        x.closes.push(close);
        if (x.closes.length > 7) x.closes.shift();
        x.momentum = x.closes.length === 7 ? close / x.closes[0] - 1 : 0;
        const up = x.count >= 26 && close > x.fast && x.fast > x.slow
          && x.momentum > (catchup ? 0.0005 : 0.003);
        x.confirmed = up ? x.confirmed + 1 : 0;
        fresh.set(symbol, close);
        if (state.positions.has(symbol)) x.peak = Math.max(x.peak, close);
      }
      if (state.warmingUp) return [];
      if (state.equity > high) high = state.equity;
      halted ||= state.equity * 100n <= high * 82n;
      const orders: OrderInput[] = [];
      const { caps, fees } = state.hello;
      for (const [symbol, position] of state.positions) {
        const x = series.get(symbol)!;
        const close = fresh.get(symbol);
        if (halted || (close !== undefined && (close < x.peak * 0.93
          || close < x.entry * 0.94 || close < x.fast))
          || (catchup && batch.seq - x.opened >= 6)) x.exit = true;
        if (x.exit && close !== undefined && orders.length < caps.max_orders_per_bar) {
          orders.push({ side: 'sell', symbol, qty: position.qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
        }
      }
      if (halted || elapsed >= 70) return orders;
      const candidates = [...series].filter(([symbol, x]) => fresh.has(symbol)
        && !state.positions.has(symbol) && batch.seq > x.restUntil && x.confirmed >= (catchup ? 1 : 2));
      candidates.sort(([a, x], [b, y]) => y.momentum - x.momentum || (a < b ? -1 : a > b ? 1 : 0));
      // Pending exits release neither position slots nor cash in this reply.
      let room = Math.min(3, caps.max_open_positions) - state.positions.size;
      let cash = state.cash;
      const weight = BigInt(Math.min(2200, Math.floor(caps.max_weight_bps * 0.88)));
      for (const [symbol] of candidates) {
        if (room <= 0 || orders.length >= caps.max_orders_per_bar) break;
        const target = min(cash, state.equity * weight / 10_000n);
        const amount = liquidStake(state, symbol, min(target, state.weightRoom(symbol) * 88n / 100n));
        if (amount <= 0n || amount < BigInt(fees.min_notional_quote_units)) continue;
        orders.push({ side: 'buy', symbol, notional_quote_units: amount, max_slippage_bps: MAX_SLIPPAGE_BPS });
        cash -= amount;
        room--;
      }
      return orders;
    },
  };
}

await runBars(createMomentumBot());
