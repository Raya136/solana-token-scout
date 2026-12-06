import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';

const run = (args) => execFileSync('node', args, { encoding: 'utf8', timeout: 30000 });

test('smoke: every README replay command runs (default en)', () => {
  assert.match(run(['src/cli.js', 'scan', '--replay']), /Solana pool scan/);
  assert.match(run(['src/cli.js', 'scan', '--replay', '--top', '2']), /showing top 2 of/);
  assert.match(run(['src/cli.js', 'brief', '--replay']), /Solana pool scan/);
  assert.match(run(['src/cli.js', 'report', '--replay']), /Due-diligence report/);
  assert.match(run(['src/cli.js', 'explain', '--replay']), /Move evidence timeline/);
  assert.match(run(['src/cli.js', 'pair', '--replay']), /liquidity retention/);
});

test('smoke: --lang id still available', () => {
  assert.match(run(['src/cli.js', 'scan', '--replay', '--lang', 'id']), /Scan pool Solana/);
  assert.match(run(['src/cli.js', 'pair', '--replay', '--lang', 'id']), /retensi likuiditas/);
});

test('pair output has no empty-trades facts', () => {
  const out = run(['src/cli.js', 'pair', '--replay']);
  assert.ok(!out.includes('0 beli vs 0 jual'));
  assert.ok(!out.includes('0 buys vs 0 sells'));
  assert.match(out, /not archived for this pair/);
});

test('smoke: replay server answers /api/scan, /api/explain, /api/pair; bad pool params rejected', async () => {
  const srv = spawn('node', ['src/server.js', '--replay'], { env: { ...process.env, PORT: '5199' } });
  try {
    await new Promise(r => setTimeout(r, 1200));
    const scan = await (await fetch('http://127.0.0.1:5199/api/scan')).json();
    assert.equal(scan.metrics.total, 40);
    assert.ok(scan.pools.length > 0);
    const ex = await (await fetch('http://127.0.0.1:5199/api/explain')).json();
    assert.ok(ex.evidence);
    const pair = await (await fetch('http://127.0.0.1:5199/api/pair')).json();
    assert.ok(pair.evidence);
    for (const bad of ['../etc', 'abc?x=1', 'abc#x', 'short']) {
      const r = await fetch(`http://127.0.0.1:5199/api/report?pool=${encodeURIComponent(bad)}`);
      assert.equal(r.status, 400, `pool=${bad} must be rejected`);
    }
  } finally { srv.kill(); }
});

test('pair note localized: en has no Indonesian fixture words', async () => {
  const { spawn } = await import('node:child_process');
  const srv = spawn('node', ['src/server.js', '--replay'], { env: { ...process.env, PORT: '5199' } });
  try {
    await new Promise(r => setTimeout(r, 800));
    const en = await (await fetch('http://127.0.0.1:5199/api/pair?lang=en')).json();
    assert.ok(!/pengamatan|Bukan data|tersimpan/.test(en.note), en.note);
    const id = await (await fetch('http://127.0.0.1:5199/api/pair?lang=id')).json();
    assert.match(id.note, /pengamatan/);
    // rounded display values: no number with more than 2 decimals in fact display text
    for (const f of en.facts) assert.ok(!/\d+\.\d{3,}/.test(f.display), f.display);
  } finally { srv.kill(); }
});
