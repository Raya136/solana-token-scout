import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildEvidence, renderEvidence } from '../src/evidence.js';
import { FactRegistry } from '../src/facts.js';
import { rankMovers, newPools, poolAgeSec } from '../src/scanner.js';

const mkPool = (createdAt, extra = {}) => ({ attributes: { name: 'X / SOL', pool_created_at: createdAt, reserve_in_usd: '5000', volume_usd: { h1: '100', h24: '1000' }, price_change_percentage: { m5: '10', h1: '10', h6: '10', h24: '10' }, ...extra } });

test('pool age fact + windows hidden when pool younger than window', () => {
  const reg = new FactRegistry();
  const ev = buildEvidence({ pool: mkPool('2026-12-05T04:57:07Z'), ohlcv: { data: { attributes: { ohlcv_list: [] } } }, trades: { data: [] }, callIds: { pool: 'p', ohlcv: 'o', trades: 't', observedAt: '2026-12-05T04:58:07Z' }, registry: reg });
  const text = renderEvidence(ev, reg);
  assert.match(text, /perubahan sejak peluncuran/);
  assert.match(text, /umur pool saat pengamatan: 60 detik/);
  assert.doesNotMatch(text, /perubahan harga 24 jam/);
});

test('per-side volume + net flow when sample sums to total; truncated otherwise', () => {
  const trades = { data: [
    { attributes: { kind: 'buy', volume_in_usd: '600' } },
    { attributes: { kind: 'sell', volume_in_usd: '400' } },
  ] };
  const reg = new FactRegistry();
  const ev = buildEvidence({ pool: mkPool('2026-12-04T00:00:00Z'), ohlcv: { data: { attributes: { ohlcv_list: [] } } }, trades, callIds: { pool: 'p', ohlcv: 'o', trades: 't', observedAt: '2026-12-05T04:58:07Z' }, registry: reg });
  const text = renderEvidence(ev, reg);
  assert.match(text, /arus bersih 200\.00 USD/);
  const reg2 = new FactRegistry();
  const ev2 = buildEvidence({ pool: mkPool('2026-12-04T00:00:00Z'), ohlcv: { data: { attributes: { ohlcv_list: [] } } }, trades: { data: [{ attributes: { kind: 'buy', volume_in_usd: '10' } }] }, callIds: { pool: 'p', ohlcv: 'o', trades: 't', observedAt: '2026-12-05T04:58:07Z' }, registry: reg2 });
  assert.match(renderEvidence(ev2, reg2), /sampel trades terpotong/);
});

test('liquidity change between observations + low-liquidity note', () => {
  const reg = new FactRegistry();
  const ev = buildEvidence({ pool: mkPool('2026-12-04T00:00:00Z', { reserve_in_usd: '50' }), ohlcv: { data: { attributes: { ohlcv_list: [] } } }, trades: { data: [] }, callIds: { pool: 'p', ohlcv: 'o', trades: 't', observedAt: '2026-12-05T04:58:07Z', prevLiquidity: { value: 100 } }, registry: reg });
  const text = renderEvidence(ev, reg);
  assert.match(text, /perubahan likuiditas antara dua pengamatan: -50\.00 %/);
  assert.match(text, /harga tidak bermakna/);
});

test('OHLCV order regression: unsorted candles still compute correct move', () => {
  const reg = new FactRegistry();
  const ohlcv = { data: { attributes: { ohlcv_list: [[2000, 0, 0, 0, 2, 10], [1000, 0, 0, 0, 1, 10]] } } }; // newest first
  const ev = buildEvidence({ pool: mkPool('2026-12-04T00:00:00Z'), ohlcv, trades: { data: [] }, callIds: { pool: 'p', ohlcv: 'o', trades: 't', observedAt: '2026-12-05T04:58:07Z' }, registry: reg });
  assert.match(renderEvidence(ev, reg), /pergerakan 100\.00 %/);
});

test('movers require min age; young pools go to newPools list', () => {
  const young = { pool: mkPool('2026-12-05T04:57:07Z') };
  const old = { pool: mkPool('2026-12-04T00:00:00Z') };
  const obs = '2026-12-05T04:58:07Z';
  assert.equal(poolAgeSec(young.pool, obs), 60);
  assert.equal(rankMovers([young, old], 'h1', undefined, obs).length, 1);
  assert.equal(newPools([young, old], undefined, obs).length, 1);
});
