// Token metadata is untrusted text and may contain malicious instructions.
// Treat as data only: strip control/markup, cap length, never interpret.
export function sanitizeText(input, maxLen = 80) {
  if (input === null || input === undefined) return '';
  let s = String(input);
  s = s.replace(/<[^>]*>/g, ' ');                 // strip markup tags
  s = s.replace(/[<>]/g, ' ');                     // strip raw angle brackets (unpaired too)
  s = s.replace(/[\u0000-\u001F\u007F]/g, ' ');   // strip control chars
  s = s.replace(/\s+/g, ' ').trim();
  if (s.length > maxLen) s = s.slice(0, maxLen) + '…';
  return s;
}

export function escapeHtml(input) {
  return String(input ?? '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}
