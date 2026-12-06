import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { BudgetGuard } from '../src/soak.js';
import { directionWord, validateClaims, buildEvidence } from '../src/evidence.js';
import { FactRegistry } from '../src/facts.js';

test('budget guard: max(estimate, measured) with 20% margin; project hard stop', () => {
  const g = new BudgetGuard({ dailyLimit: 8000, projectLimit: 100000, margin: 1.2 });
  assert.equal(g.check({ estimateToday: 100, measuredDeltaToday: 50, projectSpentTotal: 500 }).ok, true);
  assert.equal(g.check({ estimateToday: 7000, measuredDeltaToday: 100, projectSpentTotal: 500 }).ok, false); // 7000*1.2 > 8000
  assert.equal(g.check({ estimateToday: 0, measuredDeltaToday: 0, projectSpentTotal: 100000 }).ok, false); // hard stop
  assert.equal(g.shouldSlowdown({ estimateHour: 100, measuredHour: 130 }), true);
  assert.equal(g.shouldSlowdown({ estimateHour: 100, measuredHour: 120 }), false);
});

test('regression (b): hypothesis direction matches sign; opposite case labeled', () => {
  const mk = (h1, buys, sells) => {
    const reg = new FactRegistry();
    const pool = { attributes: { name: 'X / SOL', reserve_in_usd: '1000', volume_usd: { h1: '10', h24: '10' }, price_change_percentage: { m5: '0', h1: String(h1), h6: '0', h24: '0' } } };
    const trades = { data: [...Array(buys)].map(() => ({ attributes: { kind: 'buy' } })).concat([...Array(sells)].map(() => ({ attributes: { kind: 'sell' } }))) };
    return buildEvidence({ pool, ohlcv: { data: { attributes: { ohlcv_list: [] } } }, trades, callIds: { pool: 'p', ohlcv: 'o', trades: 't' }, registry: reg }).hypotheses.join(' ');
  };
  assert.match(mk(50, 5, 1), /tekanan beli.*kenaikan/);
  assert.match(mk(-50, 1, 5), /tekanan jual.*penurunan/);
  assert.match(mk(-50, 5, 1), /berlawanan arah/);
  assert.match(mk(50, 1, 5), /berlawanan arah/);
});

test('regression (a): .env loader present in cli/server/soak', () => {
  for (const f of ['src/cli.js', 'src/server.js', 'src/soak.js']) {
    const src = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    assert.match(src, /COINGECKO_API_KEY|\.env/, f);
  }
});

test('direction word from sign; claim validator fails mismatched direction', () => {
  assert.equal(directionWord(5), 'naik');
  assert.equal(directionWord(-5), 'turun');
  assert.equal(directionWord(0), 'tetap');
  assert.equal(directionWord(null), 'tidak diketahui arahnya');
  const facts = [{ id: 'f1', label: 'perubahan harga 1 jam', value: -25 }];
  assert.equal(validateClaims('perubahan harga 1 jam: naik', facts).ok, false);
  assert.equal(validateClaims('perubahan harga 1 jam: turun', facts).ok, true);
});
