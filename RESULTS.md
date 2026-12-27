# Development results

Competition: `u-luna-dev-hourly-sol-usdc-paper-99f57764`.

Official kit `grade-local`, process driver, Node v22.18.0 at `/home/hatch/workspace/tools/node22/bin/node`. Starting capital: 10,000 USDC. Dataset SHA256: `22c6d785ff35d12f87980f9fa3b73d577fe00598ab0a9bd006f07476233f3262`. Each grade runs the bot twice, requires matching action logs, and reports successful L1 reproduction. No transcript bundle was passed to grading.

| Policy | Net PnL USDC | Trades | Assets | Max DD | Fees USDC | Rejected |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Draft | -301.488406 | 18 | 4 | 3.014884% | 38.709251 | 0 |
| Revised final | -301.488406 | 18 | 4 | 3.014884% | 38.709251 | 0 |
| Kit buy-and-hold | -869.338396 | 7 | 7 | 10.918309% | 19.139808 | 0 |

**Margin over buy-and-hold: +567.849990 USDC.** Absolute profit is negative. The entry meets both dev guardrails (at least eight trades and at most 25% drawdown). The baseline's reported seven trades are below the entrant minimum; it remains the specified economic comparator, graded with `--baseline`.

At twice fees: entry -339.852925 USDC, baseline -887.597637 USDC, margin +547.744712 USDC. These are the kit's cost-sensitivity results, not a separate parameter optimization.

## Review and revision

The draft retains the prior owned entry's parameters, as requested. After the initial grading, reread `main.ts` and applied two changes with `edit`:

1. Group each batch's bars by symbol once, avoiding repeated full-batch scans. Duplicate observations remain invalid.
2. Centralize the 300bps slippage constant shared by buys and sells.

Re-grading confirms identical decisions and metrics. No strategy parameter tuning or dev-window search was performed.

## Determinism and testing

Eight synthetic tests passed twice before revision and twice after revision. Every fixture also launches two fresh bot processes with an empty environment and compares complete stdout byte for byte. Fixture action-hash sequences match across all four suite runs. Tests cover hello/warmup handling, confirmation, zero liquidity, missing/duplicate/invalid/gapped bars, rejected exits, cooldown, permanent drawdown halt, deterministic ranking ties, order/position/cash/weight limits, two-hop impact sizing, the late-entry cutoff, falling prices, and late catch-up exit persistence.

Synthetic account fixtures validate decisions, not execution economics; the official grader handles execution.

| Artifact | SHA256 |
| --- | --- |
| Draft and revised dev actions | `acb31af3d2d0a34c81a08c060adfcaec855acf8bdec2172158489c254f48732f` |
| Buy-and-hold dev actions | `d13f9372fa544440035d8bc0288e0db5b5856e1cb46679b387b1cd826d08be7a` |
| Draft local result | `bf7f8abf70f291d95a74659ff6cf7fd9e2c3723737973cd31b4494c20e0d6460` |
| Revised local result | `b12ed9890c4b32d0a547d317d97c8fab2907ed4ad1b526d6ce010d2a70b2ca54` |
| Buy-and-hold local result | `49c94296b0e9fe0a85d89518ae183a671c258a411da0c24f5f1bf7ef8035cb7d` |

Result hashes describe the snapshots at grading time, before this report and final commit. They include provenance and are not invariant under repository changes. Action hashes are unchanged by the revision. Local generated reports are retained in git-ignored `.local/`, not runtime dependencies.

## Robustness and limitations

- Forward 72-hour results remain unseen. Reduced exposure helps on this falling dev window but may substantially underperform rising buy-and-hold. Meeting dev guardrails does not prove future eligibility or a paid rank.
- Kit individual 90% symbol-bootstrap PnL intervals: entry [-536.346140, -66.630672] USDC; baseline [-1066.349183, -671.011659] USDC. These are not paired margin intervals and establish no significance claim about the margin.
- The kit reports two-hour PnL blocks. No paired block bootstrap, shifted-window test, or leave-one-asset-out experiment was performed. Block robustness remains unverified. Four traded assets are diversification, not proof of robustness; they can be highly correlated.
- 18% equity halt, 6% entry stop, and 7% trailing stop are next-open liquidation requests, not guaranteed drawdown bounds. Gaps, missing observations, and rejected exits can breach 25%.
- Trade count is filled buys/sells as reported by the kit, not guaranteed round trips. A quiet/falling market or liquidity failures can leave fewer than eight trades. Late catch-up may increase fee drag.
- Estimated 40bps impact uses observed close depth, not unknown next-open depth. Float64 indicators can lose precision for large raw prices; monetary budgets use BigInt.
- Docker was unavailable. Process grading is unisolated and records no image digest. Local Node is v22.18.0; the kit says the server grader uses v26.13.1 and its pinned bot image uses Node 22.23.4. These local result hashes are not server hashes.
- Without transcripts, the local report flags `no_transcripts` and `cost_unpriced`, with zero attributed authorship and no prize eligibility. Dry-run discovery found two recorded Pi sessions with in-session prompts and one instruction file; it requests MCP and harness-version declarations. No bundle, transcript check, or make.fun submission was completed. A later submission requires complete authentic transcripts and applicable parent sessions; eligibility is not yet verified.

## Reproduce

Set `KIT` to the supplied competition kit directory:

```sh
PATH=/home/hatch/workspace/tools/node22/bin:$PATH node "$KIT/cli/makefun.mjs" grade-local --kit "$KIT" --bot . --worktree --driver process --json
PATH=/home/hatch/workspace/tools/node22/bin:$PATH node "$KIT/cli/makefun.mjs" grade-local --kit "$KIT" --bot "$KIT/baselines/buy-and-hold" --driver process --baseline --json
/home/hatch/workspace/tools/node22/bin/node --test main.test.ts
```

Runtime uses only `main.ts` and the byte-identical kit SDK at `vendor/makefun-bars.ts`. No secrets, network, environment reads, external code, randomness, or wall clock. The LICENSE was copied from the requested MIT source and its SPDX prefix removed with `edit`, leaving `MIT License` as the first line.

Repository publication only: **no make.fun submission made**.
