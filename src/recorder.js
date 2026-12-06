import { mkdirSync, writeFileSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';

// Snapshot recorder for replay mode: stores cleaned API responses (no key —
// keys only ever live in request headers) with timestamps, and logs
// significant movement moments (|h1 change| >= threshold on accepted pools).
export class Recorder {
  constructor(dir = 'state/snapshots') {
    this.dir = dir;
    mkdirSync(dir, { recursive: true });
    this.momentsFile = join(dir, 'moments.jsonl');
  }
  snapshot(name, data, call) {
    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    const file = join(this.dir, `${ts}_${name}.json`);
    writeFileSync(file, JSON.stringify({ recordedAt: new Date().toISOString(), callId: call.callId, endpoint: call.endpoint, responseHash: call.responseHash, data }, null, 1));
    return file;
  }
  moment(entry) {
    appendFileSync(this.momentsFile, JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n');
  }
}

export function significantMoments(accepted, thresholdPct = 20) {
  return accepted
    .map(x => ({ pool: x.pool.attributes.name, address: x.pool.attributes.address, changeH1: Number(x.pool.attributes.price_change_percentage?.h1) }))
    .filter(m => !Number.isNaN(m.changeH1) && Math.abs(m.changeH1) >= thresholdPct);
}
