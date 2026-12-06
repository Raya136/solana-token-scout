// Local web demo: Node http built-in, no framework. The API key stays on the
// server (proxy) and is never sent to the browser. Replay mode (--replay)
// serves recorded fixtures so judges can run it without any key.
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
if (existsSync(new URL('../.env', import.meta.url))) {
  for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}
import { CoinGeckoClient } from './client.js';
import { FactRegistry } from './facts.js';
import { scanPools, rankMovers, poolLabel } from './scanner.js';
import { buildReport } from './report.js';
import { buildEvidence } from './evidence.js';
import { replayObservedAt } from './replayClock.js';
import { escapeHtml } from './sanitize.js';
import { S } from './i18n.js';

const replay = process.argv.includes('--replay');
const port = Number(process.env.PORT || 5173);
const fx = name => JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));
const client = replay ? null : new CoinGeckoClient({ budget: 200 });

async function get(path, fixture) {
  if (replay) return { data: fx(fixture), call: { callId: `replay-${fixture}`, endpoint: path, status: 200, responseHash: 'replay', summary: 'recorded' } };
  return client.get(path);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(readFileSync(new URL('../public/index.html', import.meta.url), 'utf8'));
    } else if (url.pathname === '/api/scan') {
      const reg = new FactRegistry(url.searchParams.get('lang') === 'id' ? 'id' : 'en');
      const np = await get('/onchain/networks/solana/new_pools?page=1', 'new_pools.json');
      const tp = await get('/onchain/networks/solana/trending_pools?page=1', 'trending_pools.json');
      const lang = url.searchParams.get('lang') === 'id' ? 'id' : 'en';
      const { accepted, metrics } = scanPools([...np.data.data, ...tp.data.data], undefined, lang);
      const movers = rankMovers(accepted, 'h1', undefined, replay ? replayObservedAt() : undefined).slice(0, 10).map(m => ({
        pool: escapeHtml(poolLabel(m.pool)), address: m.pool.attributes.address,
        changeH1: m.change, liquidity: m.liq, volume24h: m.vol24,
      }));
      const pools = accepted.map(x => ({ pool: escapeHtml(poolLabel(x.pool)), address: x.pool.attributes.address, liquidity: x.liq, volume24h: x.vol24 }));
      json(res, { metrics, movers, pools, trace: traceOf([np, tp]), facts: reg.all() });
    } else if (url.pathname === '/api/pair') {
      const lang = url.searchParams.get('lang') === 'id' ? 'id' : 'en';
      const reg = new FactRegistry(lang);
      const pair = fx('replay_pair_runner_lacy.json');
      const pool = { attributes: pair.obs2.runner.attributes };
      const ev = buildEvidence({ pool, ohlcv: { data: { attributes: { ohlcv_list: [] } } }, trades: { data: [] },
        callIds: { pool: 'replay-pair-obs2', ohlcv: 'replay-pair', trades: 'replay-pair', observedAt: pair.obs2.at,
          prevLiquidity: { value: Number(pair.obs1.runner.attributes.reserve_in_usd), callId: 'replay-pair-obs1' } }, registry: reg, lang });
      json(res, { evidence: ev, facts: reg.all().map(f => ({ ...f, display: reg.text(f) })), trace: [{ callId: 'replay-pair-obs2', endpoint: 'recorded response', status: 200, hash: null, summary: 'recorded response, hash not available' }, { callId: 'replay-pair-obs1', endpoint: 'recorded response', status: 200, hash: null, summary: 'recorded response, hash not available' }], note: S(lang).pairNote });
    } else if (url.pathname === '/api/report' || url.pathname === '/api/explain') {
      const lang = url.searchParams.get('lang') === 'id' ? 'id' : 'en';
      const reg = new FactRegistry(lang);
      const addr = url.searchParams.get('pool') || '';
      if (addr && !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr)) { res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'invalid pool address' })); return; }
      const poolRes = replay ? { data: { data: (addr ? [...fx('new_pools.json').data, ...fx('trending_pools.json').data].find(p => p.attributes.address === addr) : null) || fx('pool.json').data }, call: { callId: 'replay-pool', endpoint: 'replay', status: 200, responseHash: 'replay', summary: 'recorded' } }
        : await client.get(`/onchain/networks/solana/pools/${addr}`);
      const pool = poolRes.data.data;
      if (url.pathname === '/api/report') {
        const rep = buildReport({ pool, callId: poolRes.call.callId, registry: reg, lang });
        json(res, { report: rep, facts: reg.all().map(f => ({ ...f, display: reg.text(f) })), trace: traceOf([poolRes]) });
      } else {
        const ohlcv = await get(`/onchain/networks/solana/pools/${pool.attributes.address}/ohlcv/hour?aggregate=1&limit=24`, 'ohlcv.json');
        const trades = await get(`/onchain/networks/solana/pools/${pool.attributes.address}/trades`, 'trades.json');
        const ev = buildEvidence({ pool, ohlcv: ohlcv.data, trades: trades.data, callIds: { pool: poolRes.call.callId, ohlcv: ohlcv.call.callId, trades: trades.call.callId, observedAt: replay ? replayObservedAt() : new Date().toISOString() }, registry: reg, lang });
        json(res, { evidence: ev, facts: reg.all().map(f => ({ ...f, display: reg.text(f) })), trace: traceOf([poolRes, ohlcv, trades]) });
      }
    } else { res.writeHead(404); res.end('not found'); }
  } catch (e) {
    res.writeHead(500, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: e.message }));
  }
});

function traceOf(results) {
  return results.map(r => ({ callId: r.call.callId, endpoint: r.call.endpoint, status: r.call.status, hash: r.call.responseHash, summary: r.call.summary }));
}
function json(res, obj) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); }

server.listen(port, '127.0.0.1', () => console.log(`Token Scout demo at http://127.0.0.1:${port} (mode ${replay ? 'replay' : 'live'})`));
