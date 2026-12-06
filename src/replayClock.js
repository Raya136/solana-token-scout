// Replay observation time comes from the recording, never the system clock,
// so replay output is identical no matter when it is run.
import { readFileSync } from 'node:fs';
export function replayObservedAt() {
  const meta = JSON.parse(readFileSync(new URL('../fixtures/meta.json', import.meta.url), 'utf8'));
  return meta.recordedAt;
}
