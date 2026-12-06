# DIFFERENCES — Solana Token Scout vs Track B Reference Build

Reference build: "24/7 market agent" (slug market-agent), Builder Kit recipe.
Source: https://faint-thicket-5vqq.here.now/recipes/market-agent/index.html + repo https://github.com/cg-growth/content/tree/main/hackathon-kits/long-tail-builder-kit/site/recipes/market-agent

## What the reference does
- An LLM tool-calling agent that reads news, insights, and movers, then explains what they mean for the user's wallet holdings.
- Input: a wallet address (or demo wallet); it fetches holdings, links headlines to holdings via related_coin_ids, and measures price moves since each headline.
- 4 recorded demo questions: "Why is Solana down today?", "What moved my portfolio today?", "What's trending right now?", "Summarise the market for me" (+ free text).
- Endpoints: /news, /insights, /coins/{id}/market_chart(+/range), /global, /coins/top_gainers_losers, /onchain/wallets/{address}/balances, /onchain/wallets/{address}/pnl, /simple/price.
- Live mode: agent loop in the browser, user picks an LLM provider and pastes their own key (localStorage). Preset mode: replays recorded responses without keys.
- Every number in the brief links to an API call ("Show the API" panel).
- Stack: plain HTML/CSS/JS + a dependency-free Node 22 terminal runner.

## What we do (final)
- A discovery + due-diligence agent for NEW Solana pools/tokens and large moves — not a wallet portfolio explainer.
- Input: no wallet needed; starts from new/trending pool lists on the Solana network.
- Output: (1) scan results ranked by transparent scores, (2) a "why did it move" evidence timeline from OHLCV + trades + liquidity changes, (3) per-token due-diligence reports with risk indicators from API fields.
- Deterministic core engine (templates + structured facts + number validator); an LLM is only an optional narration layer behind a provider interface — the judge demo does not depend on an LLM.
- Persistent call trace (callId, response hash) + a validator that fails any output containing a number without a source.

## At least 3 real differences (proven in code)
1. **Different job**: the reference explains news for wallet holdings the user already owns; we discover new pools/tokens nobody owns yet and assess their basic risk. Core endpoints differ: we use /onchain/networks/solana/new_pools, /trending_pools, /pools/{address}, /pools/{pool}/ohlcv/{tf}, /pools/{pool}/trades (tokens/{address} and /coins/top_gainers_losers were probed during development but are not called by the runtime); the reference uses /news, /insights, /onchain/wallets/*.
2. **Different truth mechanism**: the reference relies on LLM tool-calling (numbers from tool calls, shown in a panel). We use structured facts {id, value, unit, source:{callId, jsonPath}} + a renderer that inserts numbers + a validator that rejects unsourced numbers. The LLM is never allowed to type numbers.
3. **Different run mode**: the reference live mode needs the user's LLM key in the browser. Our deterministic mode is the primary mode (runs without an LLM key, no network beyond CoinGecko); LLM mode is optional and not used in the judge demo.
4. **Causal honesty**: our "why did it move" is an evidence timeline with hypothesis labels / "the cause cannot be determined from this data"; the reference answers portfolio questions from news. We never claim a cause from news unless we call a news source (we do not).

## License & attribution
- No kit code was copied. The kit was read only as a reference for endpoints and the "Show the API" standard. Any adopted pattern (e.g. trace panel format) is credited to the Builder Kit in the README.
- Other entrants' projects were not read or copied.

## Traceability matrix (judge criteria -> feature -> demo moment)
| Criterion | Feature | Demo moment |
|---|---|---|
| Usefulness | ranked new-pool scan + due-diligence reports | scan -> click pool -> report |
| Coingecko data at work | traced facts + Show the API panel | panel highlights endpoint + hash + jsonPath |
| Execution | npm test + CLI + local web from README | run from a clean clone, replay mode without a key |
| Solana integration | onchain networks/solana endpoints (new/trending pools, OHLCV, trades) | scan shows live/recorded Solana pools |
| Design & demo | static page + replay mode + 2:30 script | demo without key/LLM |
| Difference 1 (job) | new-pool discovery, not wallet | scan with no wallet input |
| Difference 2 (truth) | structured facts + number validator | validator test fails fabricated numbers |
| Difference 3 (run mode) | deterministic primary, LLM unused | demo runs without an LLM key |
| Difference 4 (causality) | evidence timeline + hypothesis labels | explain: "the cause cannot be determined from this data" |

## Differentiating metric: liquidity retention between observations
From the agent's own snapshot archive, two reserve_in_usd values from two
different calls (each traced to its own callId) are computed into a
"liquidity change between two observations" (%). This metric can only be
built from two stored observations; a soak runner for continuous observation
exists in the code but has not been live-tested, so no continuous-observation
claim is made.
