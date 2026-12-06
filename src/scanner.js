import { sanitizeText } from './sanitize.js';
import { S } from './i18n.js';

// Explicit definitions:
// - "movers" = pools ranked by price-change fields (price_change_percentage)
//   in Solana onchain pool data, AFTER liquidity + volume floors.
// - "trending" = trending_pools order as returned; NOT called movers.
// - Cross-chain /coins/top_gainers_losers is market context only; it has no
//   chain field, so nothing from it is ever labeled a Solana mover.

export const DEFAULTS = { minLiquidityUsd: 1000, minVolume24hUsd: 100, minAgeSec: 3600 };

export function poolAgeSec(pool, observedAt = new Date().toISOString()) {
  const c = pool.attributes.pool_created_at ? Date.parse(pool.attributes.pool_created_at) : NaN;
  const o = Date.parse(observedAt);
  return (!Number.isNaN(c) && !Number.isNaN(o)) ? (o - c) / 1000 : null;
}

export function assessPool(pool, cfg = DEFAULTS, lang = 'id') {
  const s = S(lang);
  const a = pool.attributes;
  const reasons = [];
  const liq = num(a.reserve_in_usd);
  const vol24 = num(a.volume_usd?.h24);
  if (liq === null) reasons.push(s.liqNull);
  else if (liq < cfg.minLiquidityUsd) reasons.push(s.liqBelow(cfg.minLiquidityUsd));
  if (vol24 === null) reasons.push(s.volNull);
  else if (vol24 < cfg.minVolume24hUsd) reasons.push(s.volBelow(cfg.minVolume24hUsd));
  if (!a.pool_created_at) reasons.push(s.ageUnknown);
  return { assessable: reasons.length === 0, reasons, liq, vol24 };
}

// Rejection metrics are EXCLUSIVE: each rejected pool counts once, under its
// primary reason (priority order below), so demo numbers always add up.
// The full reason list per pool is still kept in the due-diligence report.
const REASON_PRIORITY = ['likuiditas null', 'volume null', 'liquidity null', 'volume null'];
export function primaryReason(reasons) {
  for (const p of REASON_PRIORITY) if (reasons.includes(p)) return p;
  return reasons[0];
}

export function scanPools(pools, cfg = DEFAULTS, lang = 'id') {
  const accepted = [], rejected = [];
  for (const p of pools) {
    const r = assessPool(p, cfg, lang);
    (r.assessable ? accepted : rejected).push({ pool: p, ...r });
  }
  const byReason = {};
  for (const r of rejected) { const pr = primaryReason(r.reasons); byReason[pr] = (byReason[pr] || 0) + 1; }
  return {
    accepted, rejected,
    metrics: {
      total: pools.length,
      accepted: accepted.length,
      rejectedPct: pools.length ? (rejected.length / pools.length) * 100 : 0,
      byReason,
    },
  };
}

// Movers: accepted pools ranked by |price change| over the chosen window.
export function rankMovers(accepted, window = 'h1', cfg = DEFAULTS, observedAt) {
  return [...accepted]
    .filter(x => { const age = poolAgeSec(x.pool, observedAt); return age === null || age >= cfg.minAgeSec; })
    .map(x => ({ ...x, change: num(x.pool.attributes.price_change_percentage?.[window]) }))
    .filter(x => x.change !== null)
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
}

export function newPools(accepted, cfg = DEFAULTS, observedAt) {
  return accepted.filter(x => { const age = poolAgeSec(x.pool, observedAt); return age !== null && age < cfg.minAgeSec; });
}

export function poolLabel(pool) {
  return sanitizeText(pool.attributes.name || pool.attributes.address, 60);
}

function num(v) {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isNaN(n) ? null : n;
}
