import { assessPool, poolLabel } from './scanner.js';
import { sanitizeText } from './sanitize.js';
import { S } from './i18n.js';

// Due-diligence report per pool. Every number becomes a fact with a source.
// Null data -> status "tidak bisa dinilai". Indicators only, not buy/sell signals.
export function buildReport({ pool, callId, registry, cfg, lang = 'id' }) {
  const s = S(lang);
  const a = pool.attributes;
  const assess = assessPool(pool, cfg, lang);
  const F = (value, unit, jsonPath, rounding = 2, label = '') =>
    registry.add({ value, unit, label, callId, jsonPath, rounding });
  // Config floors appear in rejection reasons; register them as sourced facts.
  const cfgUsed = cfg || { minLiquidityUsd: 1000, minVolume24hUsd: 100 };
  registry.add({ value: cfgUsed.minLiquidityUsd, unit: 'USD', label: s.liqFloor, callId: 'config', jsonPath: 'config.minLiquidityUsd', rounding: 0 });
  registry.add({ value: cfgUsed.minVolume24hUsd, unit: 'USD', label: s.volFloor, callId: 'config', jsonPath: 'config.minVolume24hUsd', rounding: 0 });
  const facts = {
    liquidity: F(a.reserve_in_usd, 'USD', 'data.attributes.reserve_in_usd', 2, s.liquidity),
    fdv: F(a.fdv_usd, 'USD', 'data.attributes.fdv_usd', 2, 'FDV'),
    marketCap: F(a.market_cap_usd, 'USD', 'data.attributes.market_cap_usd', 2, s.marketCap),
    volume24h: F(a.volume_usd?.h24, 'USD', 'data.attributes.volume_usd.h24', 2, s.volume24h),
    priceUsd: F(a.base_token_price_usd, 'USD', 'data.attributes.base_token_price_usd', 10, s.tokenPrice),
    changeH1: F(a.price_change_percentage?.h1, '%', 'data.attributes.price_change_percentage.h1', 2, s.changeH1),
    changeH24: F(a.price_change_percentage?.h24, '%', 'data.attributes.price_change_percentage.h24', 2, s.changeH24),
    buys24h: F(a.transactions?.h24?.buys, '', 'data.attributes.transactions.h24.buys', 0, s.buys24h),
    sells24h: F(a.transactions?.h24?.sells, '', 'data.attributes.transactions.h24.sells', 0, s.sells24h),
    lockedLiq: F(a.locked_liquidity_percentage, '%', 'data.attributes.locked_liquidity_percentage', 2, s.lockedLiq),
  };
  const indicators = [];
  const liq = Number(a.reserve_in_usd), vol = Number(a.volume_usd?.h24), fdv = Number(a.fdv_usd);
  if (!Number.isNaN(liq) && !Number.isNaN(vol) && liq > 0) {
    indicators.push({ name: s.volLiqRatio, fact: registry.add({ value: vol / liq, unit: 'x', callId, jsonPath: 'derived:volume_usd.h24/reserve_in_usd', rounding: 2 }) });
  }
  if (!Number.isNaN(liq) && !Number.isNaN(fdv) && liq > 0) {
    indicators.push({ name: s.fdvLiqRatio, fact: registry.add({ value: fdv / liq, unit: 'x', callId, jsonPath: 'derived:fdv_usd/reserve_in_usd', rounding: 2 }) });
  }
  return {
    pool: poolLabel(pool),
    address: sanitizeText(a.address, 60),
    createdAt: a.pool_created_at || null,
    status: assess.assessable ? s.assessable : s.notAssessable,
    rejectReasons: assess.reasons,
    facts, indicators,
    disclaimer: s.disclaimer,
  };
}

export function renderReport(report, registry, lang = 'id') {
  const s = S(lang);
  const lines = [
    `${s.reportTitle}: ${report.pool}`,
    `${s.status}: ${report.status}${report.rejectReasons.length ? ` (${report.rejectReasons.join('; ')})` : ''}`,
    `${s.poolCreated}: ${report.createdAt ?? s.unknown}`,
  ];
  for (const [k, f] of Object.entries(report.facts)) lines.push(`- ${f.label || k}: ${registry.text(f)}`);
  for (const i of report.indicators) lines.push(`- ${i.name}: ${registry.text(i.fact)}`);
  lines.push(report.disclaimer);
  return lines.join('\n');
}
