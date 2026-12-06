import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { replayObservedAt } from '../src/replayClock.js';
import { poolAgeSec, scanPools, rankMovers } from '../src/scanner.js';

test('replay clock ignores system time (fake clock)', () => {
  const realNow = Date.now;
  Date.now = () => Date.parse('2030-01-01T00:00:00Z');
  try { assert.equal(replayObservedAt(), '2026-12-05T04:38:00Z'); }
  finally { Date.now = realNow; }
});

test('Hanami age at recording time is seconds, not hours', () => {
  const pool = JSON.parse(readFileSync(new URL('../fixtures/pool.json', import.meta.url), 'utf8')).data;
  assert.equal(poolAgeSec(pool, replayObservedAt()), 13);
});

test('movers at recording time exclude pools younger than min age', () => {
  const fx = n => JSON.parse(readFileSync(new URL(`../fixtures/${n}`, import.meta.url), 'utf8')).data;
  const { accepted } = scanPools([...fx('new_pools.json'), ...fx('trending_pools.json')]);
  const atRecord = rankMovers(accepted, 'h1', undefined, replayObservedAt());
  const names = atRecord.map(m => m.pool.attributes.name);
  assert.ok(!names.some(n => n.startsWith('ADIN')), 'ADIN too young at capture, must be excluded');
  assert.ok(atRecord.length > 0);
});
