# Solana Token Scout

A grounded research agent for new Solana tokens and pools, built for the **Long Tail hackathon (Track B: AI Agents)** by CoinGecko API × Superteam.

It scans new and trending Solana pools, ranks movers by measured price change, produces a short due-diligence report per pool, and answers "why did it move?" with an evidence timeline. **Every figure in the reports and evidence timelines is traceable to a CoinGecko API call** (raw values in the web scan table come straight from the response and are not validated as facts) — reports are built from structured facts `{value, unit, source: {callId, jsonPath}}`, and a validator rejects any output containing a number without a fact source. Causes are never invented: hypotheses are labeled, and when the data cannot support a cause the agent says so.

This project was built with the help of AI tools, and was reviewed and is owned by the entry owner.

## Run it (no key needed — replay mode)

```bash
npm test                      # run the test suite (fixtures only, no key needed)
node src/cli.js scan --replay
# Output language: --lang en|id (default en), e.g. node src/cli.js scan --replay --lang id
node src/cli.js report --replay
node src/cli.js explain --replay
node src/cli.js pair --replay    # RUNNER two-observation replay (liquidity change + retention)
node src/server.js --replay   # web demo at http://localhost:5173
```

Replay mode uses recorded, key-cleaned API responses in `fixtures/`, so judges can run everything without credentials.

## Run it live

```bash
cp .env.example .env          # put your CoinGecko Pro/Analyst key in .env (never commit it)
node src/cli.js scan
node src/cli.js report <pool_address>
node src/cli.js explain <pool_address>
node src/server.js            # key stays server-side; never sent to the browser
```

Node 22+, zero npm dependencies (built-in fetch, node:test, node:http).

## How Coingecko API is used

Base `https://pro-api.coingecko.com/api/v3`, header `x-cg-pro-api-key`. Endpoints (all verified with real calls; see API_PROBE.md):

- `GET /onchain/networks/solana/new_pools` — new pool discovery (20/page)
- `GET /onchain/networks/solana/trending_pools` — trending pools
- `GET /onchain/networks/solana/pools/{address}` — pool detail (liquidity, FDV, locked liquidity, tx counts)
- `GET /onchain/networks/solana/pools/{pool}/ohlcv/{timeframe}` — price/volume timeline for evidence
- `GET /onchain/networks/solana/pools/{pool}/trades` — buy/sell pattern
- `GET /onchain/networks/solana/tokens/{address}` — probed during development; not called by the runtime
- `GET /coins/top_gainers_losers` — probed during development; not called by the runtime (cross-chain, no chain field)
- `GET /key` — credit/rate-limit accounting (planning estimate 3 credits per API call; the /key counter updates with a delay, so per-endpoint cost cannot be measured precisely; /key itself is free)

Every request is traced (callId, endpoint, params without key, status, SHA-256 of response) and shown in the "Show the API" panel. The client caches per TTL (≥60s for new pools), dedupes in-flight requests, backs off on 429 honoring Retry-After, and enforces a per-run credit budget.

[Powered by CoinGecko API](https://www.coingecko.com/en/api) — attribution shown in the web demo footer and CLI trace. Replay fixtures are recorded responses from 5 Dec 2026 11:38 WIB, minimized to the fields the agent uses; they are demo data, not live data. One fixture (`fixtures/replay_1216_runner_lacy.json`) is a reconstruction from printed CLI values at ~12:16 WIB — the raw response was not archived, so the Show the API panel shows no response/hash for it.

## How Solana is used

All onchain data is Solana network data (`networks/solana`): new pools, trending pools, pool reserves (liquidity), OHLCV, and trades from Solana DEXs via CoinGecko's onchain endpoints. The agent is read-only — no wallet signing, no transactions.

## Definitions (explicit)

- **Movers** = pools ranked by `price_change_percentage` in Solana pool data, after a liquidity floor ($1,000, configurable) and a volume floor. `trending_pools` is "trending", not "movers".
- Pools below floors or with null fields get status **"tidak bisa dinilai"** (cannot be assessed) with reasons; scan output reports the rejected percentage per reason.
- Risk indicators (volume/liquidity, FDV/liquidity, pool age, buy/sell counts, locked liquidity) are data indicators only.

## Architecture

`src/client.js` (trace/cache/limiter) → `src/facts.js` (structured facts) → `src/scanner.js`, `src/report.js`, `src/evidence.js` (analysis) → `src/validate.js` (number validator) → `src/cli.js` / `src/server.js` (interfaces). Token metadata is treated as untrusted text (sanitized + HTML-escaped). Deterministic mode is the primary mode; no LLM is required.

## Limitations

- Live mode (with an API key) was re-verified end-to-end on 6 Dec 2026 (scan, report, explain, and the web API endpoints).

- Very new pools have thin data (1 OHLCV candle, tiny liquidity) — the agent reports "data belum cukup" instead of guessing.
- `market_cap_usd` can be null; shown as unknown, never as zero.
- Causes of price moves cannot be proven from market data alone; the agent presents measured evidence and labeled hypotheses.
- No news source is called; the agent makes no news-based claims.
- The replay demo is built from recorded responses, including one real observation pair (two saved responses for the same pools); it is not live data.
- Continuous ("24/7") operation is not claimed: the soak runner exists but has not been live-tested yet and no measured uptime figure is available.
- The number validator only checks that every number in the output matches a registered fact value (presence check); it does not verify that the fact itself was read from the correct API field — that mapping is covered by tests and the trace panel.

## Screenshots

Terminal renders of real CLI output (replay mode, recorded responses):

![Scan (replay)](screenshots/01-scan-replay.png)
![Why did it move? with fact IDs](screenshots/02-explain-runner.png)
![Due-diligence report — cannot assess](screenshots/03-report.png)
![Due-diligence report — assessable](screenshots/04-report-dinilai.png)


## Disclaimer

Not financial advice. No buy/sell signals. Data indicators only.

MIT License. Built during the Long Tail hackathon (Dec 1–15, 2026).
