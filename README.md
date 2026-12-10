# Token Launch Radar

[![Make.fun bounty](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![Rank](https://make.fun/badge/token-radar-01/Adler-Wood/makefun-token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard)
[![Reward](https://make.fun/badge/token-radar-01/Adler-Wood/makefun-token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01)

An offline radar for the sealed November 14, 2026 DefiLlama snapshot. The candidate board ranks protocols for which the snapshot records no token. The recorded-token view shows the snapshot's token identifiers and reported market caps. Each candidate detail presents its observed inputs, comparable token ratios, valuation adjustments, stress range, and a read-only research plan.

## Run

Use Node.js 22.18 or later. No packages or network access are needed to build. Download and unpack the [official starter kit](https://make.fun/c/token-radar-01/kit) separately, then point the generator at its sealed `input/snapshot.json`.

```sh
node main.ts --input /path/to/token-radar-01-kit/input/snapshot.json --output out
```

Open `out/dashboard/index.html` directly in a browser. Keep `out/data.js` one level above the page. `out/board.json` contains the ranked candidates in machine-readable form. `out/screenshots/` contains the three browser captures, and `out/dossier.json` is built with Make.fun's vendored helper.

The competition grader invokes `node /bot/main.ts`, mounts the sealed snapshot at `/input/snapshot.json`, and supplies a writable `/output`. To regenerate the data and page before making new captures, run the same local command with `--preview` and a separate output directory.

## Read the estimates

Implied values are conditional circulating market-cap scenarios in USD. They do not imply a launch probability, an airdrop allocation, token supply or a return to a user. The stress endpoints vary comparable ratios and TVL assumptions. The snapshot contains no current campaign terms and cannot confirm the absence of a token. The plans document how to research possible eligibility for zero spend, without signing or connecting a wallet.

The original snapshot and official kit stay outside the source tree. The MIT license is in `LICENSE`.
