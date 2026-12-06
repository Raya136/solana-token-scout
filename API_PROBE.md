# API_PROBE — real call results (Stage 0)

Probe date: 2026-12-05 (WIB). Stage 0 budget: max 15 calls. Used: 10 (including 2 initial calls before the Stage 0 brief: /ping and the first new_pools).
The key is not shown in this document.

## Base URL + header PROVEN to work
- Base: `https://pro-api.coingecko.com/api/v3`, header `x-cg-pro-api-key` -> HTTP 200 on all probes.
- `/ping` -> `{"gecko_says":"(V3) To the Moon!"}`.
- Demo plan (api.coingecko.com + x-cg-demo-api-key) NOT tested — irrelevant, our key is Analyst/Pro.

## /key result (credits & rate limit)
- plan: "Other" (hackathon Analyst access)
- rate_limit_request_per_minute: 500
- monthly_call_credit: 500,000; current_total_monthly_calls at probe time: 2 -> remaining 499,998
- Conclusion: the plan quota is far above the project budget; the project budget is the binding one.

## Endpoints actually reachable (HTTP 200) + real fields

### GET /onchain/networks/solana/new_pools?page=1 -> 20 pools
attributes: address, name, pool_created_at, base_token_price_usd, base_token_price_native_currency, base_token_price_quote_token, quote_token_price_usd, quote_token_price_native_currency, quote_token_price_base_token, fdv_usd, market_cap_usd (can be null), reserve_in_usd, price_change_percentage {m5,m15,m30,h1,h6,h24}, transactions {m5..h24: buys,sells,buyers,sellers,unique_traders}, volume_usd {m5..h24}
relationships: base_token, quote_token, dex (id format "solana_<address>")

### GET /onchain/networks/solana/trending_pools?page=1 -> 20 pools
Identical structure to new_pools.

### GET /onchain/networks/solana/pools/{address} -> 200
Same attributes as above PLUS: launchpad_details, locked_liquidity_percentage, pool_fee_percentage, pool_name.

### GET /onchain/networks/solana/tokens/{address} -> 200
attributes: address, name, symbol, decimals, image_url, coingecko_coin_id, price_usd, fdv_usd, market_cap_usd, total_reserve_in_usd, total_supply, normalized_total_supply, volume_usd, launchpad_details.

### GET /onchain/networks/solana/pools/{pool}/ohlcv/hour?aggregate=1&limit=24 -> 200
attributes.ohlcv_list: array of [timestamp, open, high, low, close, volume]. Very new pools have only 1 row.

### GET /onchain/networks/solana/pools/{pool}/trades -> 200
attributes: block_number, block_timestamp, kind (buy/sell), from_token_address/amount, to_token_address/amount, price_from_in_usd, price_to_in_usd, price_from_in_currency_token, price_to_in_currency_token, volume_in_usd, tx_hash, tx_from_address, is_anomalous.

### GET /coins/top_gainers_losers?vs_currency=usd&duration=24h&top_coins=1000 -> 200
top_gainers: 30, top_losers: 30. Fields per item: id, name, symbol, image, market_cap_rank, usd, usd_24h_change, usd_24h_vol.
-> Probed only; the runtime does not call this endpoint (movers come from Solana pool price-change fields).

## Fields that do NOT exist / notes
- market_cap_usd can be null on new pools (use fdv_usd as a fallback, labeled as-is).
- No ready-made "community report" field or risk flag in the probed responses — risk indicators must be computed from existing fields (reserve_in_usd, volume_usd, fdv_usd, pool_created_at, transactions, locked_liquidity_percentage).
- tokens/{address}/info and /pools, megafilter, token_price: NOT probed (budget). Status: unknown; verify in Stage 1 if needed.
- CoinGecko's new_pools cache (~30s) was not measured ourselves — taken from documentation; our polling is never faster than 60 seconds.

## Real example values (first new_pools pool at probe time)
"Hanami / SOL", pool_created_at 2026-12-05T04:37:47Z, fdv_usd 1605.257213, volume_usd.h24 3.3905671395, transactions.h24 buys=1 sells=0. Base token: 8ZKQKUSwbsUA18G5yLJHFn2KVXMKR3Xna1Yj5iTBpump.
