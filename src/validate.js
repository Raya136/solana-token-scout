// Number validator: fails output if any number in the final text has no
// matching fact source. Numbers may appear in a fact's declared rounding.
const NUMBER_RE = /-?\d[\d,]*(?:\.\d+)?%?/g;

export function validateNumbers(text, facts) {
  const allowed = new Set();
  for (const f of facts) {
    // Numbers inside fact labels/jsonPaths are field names (e.g. "24 jam"), not data claims.
    for (const m of `${f.label || ''} ${f.source?.jsonPath || ''}`.match(NUMBER_RE) || []) {
      allowed.add(normalize(Number(m.replace(/,/g, '').replace('%', ''))));
    }
    if (f.value === null || f.value === undefined) continue;
    const v = Number(f.value);
    if (Number.isNaN(v)) continue;
    allowed.add(normalize(v));
    if (f.rounding !== null && f.rounding !== undefined) allowed.add(normalize(Number(v.toFixed(f.rounding))));
    allowed.add(normalize(Math.round(v)));
  }
  // ISO timestamps are identifiers, not numeric claims.
  const cleaned = text.replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z?/g, ' ');
  const found = cleaned.match(NUMBER_RE) || [];
  const bad = [];
  for (const raw of found) {
    const v = Number(raw.replace(/,/g, '').replace('%', ''));
    if (!allowed.has(normalize(v))) bad.push(raw);
  }
  return { ok: bad.length === 0, unsourced: bad };
}

function normalize(v) { return String(Math.round(v * 1e10) / 1e10); }

export function assertValid(text, facts) {
  const r = validateNumbers(text, facts);
  if (!r.ok) throw new Error(`validator: numbers without fact source: ${r.unsourced.join(', ')}`);
  return text;
}
