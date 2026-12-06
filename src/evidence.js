// "Why did it move?" — an evidence timeline, NOT invented causes.
// Output: timeline facts from OHLCV + trades + liquidity, hypotheses labeled
// as hypotheses, and an explicit "penyebab tidak dapat dipastikan dari data
// ini" when the data cannot support a cause. No news claims (no news source
// is called by this agent).
import { S } from './i18n.js';
export function buildEvidence({ pool, ohlcv, trades, callIds, registry, lang = 'id' }) {
  const s = S(lang);
  const a = pool.attributes;
  const F = (value, unit, jsonPath, rounding = 2, label = '', callId = callIds.pool) =>
    registry.add({ value, unit, label, callId, jsonPath, rounding });

  // Price-change windows are only shown when the pool is at least that old;
  // younger pools get one "change since launch" fact instead of identical
  // numbers repeated across windows.
  const createdMs = a.pool_created_at ? Date.parse(a.pool_created_at) : NaN;
  const observedMs = callIds.observedAt ? Date.parse(callIds.observedAt) : NaN;
  const ageSec = (!Number.isNaN(createdMs) && !Number.isNaN(observedMs)) ? (observedMs - createdMs) / 1000 : null;
  const windows = [['m5', 300, s.chg5m], ['h1', 3600, s.chg1h], ['h6', 21600, s.chg6h], ['h24', 86400, s.chg24h]];
  const facts = {};
  let sinceLaunchShown = false;
  for (const [key, sec, label] of windows) {
    if (ageSec !== null && ageSec < sec) {
      if (!sinceLaunchShown) {
        facts.sinceLaunch = F(a.price_change_percentage?.[key], '%', `data.attributes.price_change_percentage.${key}`, 2, s.sinceLaunch);
        sinceLaunchShown = true;
      }
      continue;
    }
    facts[key] = F(a.price_change_percentage?.[key], '%', `data.attributes.price_change_percentage.${key}`, 2, label);
  }
  facts.volumeH1 = F(a.volume_usd?.h1, 'USD', 'data.attributes.volume_usd.h1', 2, s.volumeH1);
  facts.volumeH24 = F(a.volume_usd?.h24, 'USD', 'data.attributes.volume_usd.h24', 2, s.volume24h);
  facts.liquidity = F(a.reserve_in_usd, 'USD', 'data.attributes.reserve_in_usd', 2, s.liquidity);

  const timeline = [];
  const rows = [...(ohlcv?.data?.attributes?.ohlcv_list || [])].sort((x, y) => x[0] - y[0]); // API order varies; sort by timestamp
  if (rows.length >= 2) {
    const first = rows[0], last = rows[rows.length - 1];
    const movePct = first[4] ? ((last[4] - first[4]) / first[4]) * 100 : null;
    const moveFact = registry.add({ value: movePct, unit: '%', label: s.ohlcvMove, callId: callIds.ohlcv, jsonPath: 'derived:ohlcv_list[last].close/ohlcv_list[0].close', rounding: 2 });
    timeline.push({ at: new Date(first[0] * 1000).toISOString(), event: `${s.priceWindowStart}: ${registry.text(registry.add({ value: first[4], unit: 'USD', label: s.closeStart, callId: callIds.ohlcv, jsonPath: 'data.attributes.ohlcv_list[0][4]', rounding: 10 }))}` });
    timeline.push({ at: new Date(last[0] * 1000).toISOString(), event: `${s.priceWindowEnd}: ${registry.text(registry.add({ value: last[4], unit: 'USD', label: s.closeEnd, callId: callIds.ohlcv, jsonPath: `data.attributes.ohlcv_list[${rows.length - 1}][4]`, rounding: 10 }))} (${s.moveWord} ${registry.text(moveFact)})` });
    // Volume spike: last candle volume vs average of previous candles
    if (rows.length >= 3) {
      const prev = rows.slice(0, -1).map(r => r[5]);
      const avg = prev.reduce((s, v) => s + v, 0) / prev.length;
      const ratio = avg > 0 ? last[5] / avg : null;
      const rf = registry.add({ value: ratio, unit: 'x', label: s.lastCandleVol, callId: callIds.ohlcv, jsonPath: 'derived:ohlcv_list volume ratio', rounding: 2 });
      timeline.push({ at: new Date(last[0] * 1000).toISOString(), event: s.lastCandleEvent(registry.text(rf)) });
    }
  } else {
    if ((trades?.data || []).length > 0) timeline.push({ at: null, event: s.ohlcvShort });
  }

  const tradeRows = trades?.data || [];
  let buys = 0, sells = 0, buyVol = 0, sellVol = 0, hasVol = false;
  for (const t of tradeRows) {
    const v = Number(t.attributes.volume_in_usd ?? 0);
    if (t.attributes.volume_in_usd !== undefined) hasVol = true;
    if (t.attributes.kind === 'buy') { buys++; buyVol += v; }
    else if (t.attributes.kind === 'sell') { sells++; sellVol += v; }
  }
  if (tradeRows.length > 0) {
    const buyFact = registry.add({ value: buys, unit: '', label: s.buysSample, callId: callIds.trades, jsonPath: 'derived:count(kind=buy)', rounding: 0 });
    const sellFact = registry.add({ value: sells, unit: '', label: s.sellsSample, callId: callIds.trades, jsonPath: 'derived:count(kind=sell)', rounding: 0 });
    timeline.push({ at: null, event: s.tradePattern(registry.text(buyFact), registry.text(sellFact)) });
  } else {
    timeline.push({ at: null, event: s.notArchived });
  }
  if (hasVol) {
    // Consistency check: per-side sample volume vs pool total volume (h24).
    // Trades endpoint returns a bounded sample, so a mismatch means the
    // sample is truncated and per-side numbers must not be shown as totals.
    const totalVol = Number(a.volume_usd?.h24 ?? NaN);
    const sampleVol = buyVol + sellVol;
    const truncated = !Number.isNaN(totalVol) && totalVol > 0 && Math.abs(sampleVol - totalVol) / totalVol > 0.05;
    if (truncated) {
      timeline.push({ at: null, event: s.truncated });
    } else {
      const bv = registry.add({ value: buyVol, unit: 'USD', label: s.buyVolSample, callId: callIds.trades, jsonPath: 'derived:sum(volume_in_usd where kind=buy)', rounding: 2 });
      const sv = registry.add({ value: sellVol, unit: 'USD', label: s.sellVolSample, callId: callIds.trades, jsonPath: 'derived:sum(volume_in_usd where kind=sell)', rounding: 2 });
      const net = registry.add({ value: buyVol - sellVol, unit: 'USD', label: s.netFlow, callId: callIds.trades, jsonPath: 'derived:sum(buy)-sum(sell)', rounding: 2 });
      timeline.push({ at: null, event: s.perSide(registry.text(bv), registry.text(sv), registry.text(net)) });
    }
  }
  // Pool age at observation time
  const created = a.pool_created_at ? Date.parse(a.pool_created_at) : NaN;
  const observed = callIds.observedAt ? Date.parse(callIds.observedAt) : NaN;
  if (!Number.isNaN(created) && !Number.isNaN(observed)) {
    const age = registry.add({ value: Math.round((observed - created) / 1000), unit: s.seconds, label: s.poolAge, callId: callIds.pool, jsonPath: 'derived:observedAt-pool_created_at', rounding: 0 });
    timeline.push({ at: null, event: `${s.poolAge}: ${registry.text(age)}` });
  }
  // Liquidity change between two own observations (each traced to its own call).
  // Changes under the noise threshold are labeled as fluctuation, not findings.
  const NOISE_PCT = 5;
  if (callIds.prevLiquidity) {
    const cur = Number(a.reserve_in_usd), prev = callIds.prevLiquidity.value;
    if (!Number.isNaN(cur) && prev) {
      const pct = ((cur - prev) / prev) * 100;
      const chg = registry.add({ value: pct, unit: '%', label: s.liqChange, callId: callIds.pool, jsonPath: `derived:(reserve_in_usd@${callIds.pool}-reserve_in_usd@${callIds.prevLiquidity.callId})/prev`, rounding: 2 });
      const suffix = Math.abs(pct) < NOISE_PCT ? s.fluctuation : '';
      timeline.push({ at: null, event: `${s.liqChange}: ${registry.text(chg)}${suffix}` });
      const ret = registry.add({ value: (cur / prev) * 100, unit: '%', label: s.retention, callId: callIds.pool, jsonPath: `derived:reserve_in_usd@${callIds.pool}/reserve_in_usd@${callIds.prevLiquidity.callId}*100`, rounding: 2 });
      timeline.push({ at: null, event: s.retentionEvent(registry.text(ret)) });
    }
  }
  // No recorded trades in the last hour: say so instead of a bare 0.00%
  const volH1 = Number(a.volume_usd?.h1 ?? NaN);
  if (volH1 === 0) timeline.push({ at: null, event: s.noTradesH1 });
  const liqVal = Number(a.reserve_in_usd);
  if (!Number.isNaN(liqVal) && liqVal < 100) timeline.push({ at: null, event: s.lowLiqNote });

  const hypotheses = [];
  const h1 = Number(a.price_change_percentage?.h1);
  if (!Number.isNaN(h1) && h1 >= 20 && buys > sells) hypotheses.push(s.hypBuy);
  if (!Number.isNaN(h1) && h1 <= -20 && sells > buys) hypotheses.push(s.hypSell);
  if (!Number.isNaN(h1) && Math.abs(h1) >= 20 && ((h1 > 0 && sells > buys) || (h1 < 0 && buys > sells))) hypotheses.push(s.hypOpp);

  return {
    facts, timeline, hypotheses,
    conclusion: s.conclusion,
  };
}

// Direction words are chosen by the renderer from the fact's sign — never
// hardcoded in templates. The claim validator fails output whose direction
// words disagree with the facts.
export function directionWord(value, lang = 'id') {
  const s = S(lang);
  if (value === null || value === undefined || Number.isNaN(Number(value))) return s.dirUnknown;
  return Number(value) > 0 ? s.dirUp : Number(value) < 0 ? s.dirDown : s.dirFlat;
}
const DIR_WORDS = { naik: 1, turun: -1, lonjakan: 1, penurunan: -1, up: 1, down: -1, rise: 1, fall: -1 };
export function validateClaims(text, facts) {
  const errors = [];
  const byLabel = new Map(facts.map(f => [f.label, f]));
  for (const m of text.matchAll(/((?:perubahan harga \d+ (?:menit|jam))|(?:\d+[mh] price change))[^.\n]*?(naik|turun|lonjakan|penurunan|up|down|rise|fall)/g)) {
    const f = byLabel.get(m[1]);
    if (!f || f.value === null || f.value === undefined) continue;
    const want = DIR_WORDS[m[2]];
    const actual = Math.sign(Number(f.value));
    if (want !== actual) errors.push(`klaim arah "${m[2]}" tidak cocok dengan fakta ${f.id} (${f.value})`);
  }
  return { ok: errors.length === 0, errors };
}

export function renderEvidence(ev, registry, lang = 'id') {
  const lines = [S(lang).timelineTitle];
  for (const [k, f] of Object.entries(ev.facts)) lines.push(`- ${f.label || k}: ${registry.text(f)}`);
  for (const t of ev.timeline) lines.push(`- ${t.at ? `[${t.at}] ` : ''}${t.event}`);
  for (const h of ev.hypotheses) lines.push(`- ${h}`);
  lines.push(ev.conclusion);
  return lines.join('\n');
}
