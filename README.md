[![make.fun · u-luna-dev-hourly-sol-usdc-paper-99f57764](https://make.fun/badge/u-luna-dev-hourly-sol-usdc-paper-99f57764.svg)](https://make.fun/bounty/u-luna-dev-hourly-sol-usdc-paper-99f57764?utm_source=github&utm_medium=readme&utm_campaign=u-luna-dev-hourly-sol-usdc-paper-99f57764)
[![rank](https://make.fun/badge/u-luna-dev-hourly-sol-usdc-paper-99f57764/tanakatsu33/hourly-solana-dec27/rank.svg)](https://make.fun/bounty/u-luna-dev-hourly-sol-usdc-paper-99f57764/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-luna-dev-hourly-sol-usdc-paper-99f57764)
[![reward](https://make.fun/badge/u-luna-dev-hourly-sol-usdc-paper-99f57764/tanakatsu33/hourly-solana-dec27/reward.svg)](https://make.fun/bounty/u-luna-dev-hourly-sol-usdc-paper-99f57764?utm_source=github&utm_medium=readme&utm_campaign=u-luna-dev-hourly-sol-usdc-paper-99f57764)

# Confirmed hourly momentum

Deterministic, long-only paper trading for the Dec 27 hourly Solana challenge. No live trading, credentials, dependencies to install, network, external code, randomness, environment reads, or wall-clock decisions. Node 22.18+ runs `main.ts` directly; the vendored SDK is byte-identical to this competition's kit.

## Scoring and strategy

Forward 72-hour net PnL determines rank. Prize eligibility requires beating buy-and-hold, at least eight trades, and maximum drawdown at most 25%. Fee and impact drag matter; defensive cash alone may badly lag a rising market.

The prior owned entry informed the structure and strategy parameters; this entry was written in the new build session. Parameters are retained unless dev grading identifies a clear issue:

- EMA12 above EMA26, close above EMA12, and six-bar return above 0.3%, confirmed on two bars after 26 contiguous valid observations.
- Rank qualifying assets by momentum, breaking ties by symbol. At most three positions, at most 22% equity each, with additional headroom under harness weight caps.
- Integer monetary sizing; estimated total pool impact limited to 40bps; order slippage cap 300bps. Sells cannot fund buys in the same reply.
- Exit below EMA12, 6% below entry, or 7% below peak. Exit intent survives rejected orders. Two full bars of cooldown after exit.
- An 18% equity drawdown permanently halts entries and requests liquidation. Missing, duplicate, invalid, or gapped bars reset confirmation and latch held-position exits.
- After scored bar 48, fewer than eight filled trades relax confirmation to one bar and momentum to 0.05%, with six-bar aged exits. No new buys from scored bar 70. This encourages but cannot guarantee minimum activity.

Diversification does not eliminate correlated losses. Next-open execution, gaps, changing depth, and rejection mean risk limits are intentions, not guarantees. Block robustness and superiority on unseen rising markets remain unproven; see `RESULTS.md` for measured results and limitations.

## Run and test

```sh
node main.ts < replay.ndjson
node --test main.test.ts
```

Each synthetic fixture launches two fresh processes and compares complete stdout bytes. Actual replay economics are checked with the official kit:

```sh
PATH=/home/hatch/workspace/tools/node22/bin:$PATH node "$KIT/cli/makefun.mjs" grade-local --kit "$KIT" --bot . --worktree --driver process
PATH=/home/hatch/workspace/tools/node22/bin:$PATH node "$KIT/cli/makefun.mjs" grade-local --kit "$KIT" --bot "$KIT/baselines/buy-and-hold" --driver process --baseline
```

`KIT` is the supplied competition kit path, needed only for development grading. Runtime comprises `main.ts` and `vendor/makefun-bars.ts`. MIT licensed. Repository publication is not a make.fun submission; no submission is performed by this build.
