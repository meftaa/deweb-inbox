// Pure logic shared by the visitor snippet, the owner dashboard and the tests.
// No network, no DOM, no storage. Every function here is unit-tested.
import { sha256 } from '@noble/hashes/sha2.js';

export const PAYLOAD_VERSION = 1;
export const PAYLOAD_TYPE = 'deweb-inbox';
// The client library seals messages into at most 4,096 characters after
// encryption, which is about 2,870 bytes of original text. We stop at 2,800
// to leave margin; makeSelfNotice still has the final word.
export const MAX_PAYLOAD_BYTES = 2800;
export const DEFAULT_POW_BITS = 18;           // ~262k hashes on average: about 0.3 s in Node, 1 s or so in a phone browser
export const LIMITS = { formName: 64, fieldName: 40, fieldValue: 2000, fields: 20, page: 300 };

export class PayloadError extends Error {
  constructor(code, message, extra = {}) { super(message); this.code = code; Object.assign(this, extra); }
}

const enc = new TextEncoder();
export const byteLength = (s) => enc.encode(s).length;
const toHex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

/** Normalise and validate what a form collected. Throws PayloadError on bad input. */
export function buildPayload({ form, fields, page = '', ts = Math.floor(Date.now() / 1000) }) {
  if (typeof form !== 'string' || !form.trim()) throw new PayloadError('bad-form', 'Form name is required.');
  form = form.trim().slice(0, LIMITS.formName);
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) throw new PayloadError('bad-fields', 'Fields must be an object.');
  const entries = Object.entries(fields).filter(([, v]) => v != null && String(v).trim() !== '');
  if (!entries.length) throw new PayloadError('empty', 'Please fill in the form before sending.');
  if (entries.length > LIMITS.fields) throw new PayloadError('too-many-fields', `At most ${LIMITS.fields} fields.`);
  const clean = {};
  for (const [k, v] of entries) {
    const key = String(k).trim().slice(0, LIMITS.fieldName);
    if (!key) continue;
    const value = String(v).replace(/\r\n?/g, '\n').trim();
    if (value.length > LIMITS.fieldValue) throw new PayloadError('field-too-long', `"${key}" is too long (max ${LIMITS.fieldValue} characters).`, { field: key });
    clean[key] = value;
  }
  if (!Number.isSafeInteger(ts) || ts < 0) throw new PayloadError('bad-time', 'Timestamp must be Unix seconds.');
  return { v: PAYLOAD_VERSION, type: PAYLOAD_TYPE, form, fields: clean, page: String(page).slice(0, LIMITS.page), ts };
}

/** Canonical text of a payload without its proof of work: the thing the proof covers. */
export function canonical(p) {
  const fields = {};
  for (const k of Object.keys(p.fields).sort()) fields[k] = p.fields[k];
  return JSON.stringify({ v: p.v, type: p.type, form: p.form, fields, page: p.page, ts: p.ts });
}

function leadingZeroBits(bytes) {
  let n = 0;
  for (const b of bytes) { if (b === 0) { n += 8; continue; } n += Math.clz32(b) - 24; break; }
  return n;
}
const powDigest = (to, text, nonce) => sha256(enc.encode(`${to}\n${text}\n${nonce}`));

/** Find a nonce so sha256(recipient, payload, nonce) starts with `bits` zero bits. Binds the work to this inbox and this content. */
export function solvePow(to, payload, bits = DEFAULT_POW_BITS, { maxTries = 1 << 26 } = {}) {
  const text = canonical(payload);
  for (let nonce = 0; nonce < maxTries; nonce++) {
    if (leadingZeroBits(powDigest(to, text, nonce)) >= bits) return { bits, nonce };
  }
  throw new PayloadError('pow-failed', 'Could not finish the anti-spam check.');
}
export function checkPow(to, payload) {
  const pow = payload?.pow;
  if (!pow || !Number.isSafeInteger(pow.nonce) || !Number.isSafeInteger(pow.bits)) return 0;
  return leadingZeroBits(powDigest(to, canonical(payload), pow.nonce)) >= pow.bits ? pow.bits : 0;
}

/** Payload -> message text. Throws PayloadError('too-large') with the overflow in bytes. */
export function encodePayload(payload, { honeypot = '' } = {}) {
  const out = { ...payload };
  if (honeypot) out.hp = String(honeypot).slice(0, 200);
  const text = JSON.stringify(out);
  const size = byteLength(text);
  if (size > MAX_PAYLOAD_BYTES) {
    throw new PayloadError('too-large', `Your message is ${size - MAX_PAYLOAD_BYTES} bytes too long. Please shorten it.`, { size, max: MAX_PAYLOAD_BYTES, over: size - MAX_PAYLOAD_BYTES });
  }
  return text;
}

/** Message text -> { ok, payload } or { ok:false, reason }. Never throws: input comes from strangers. */
export function decodePayload(text) {
  if (typeof text !== 'string') return { ok: false, reason: 'not-text' };
  if (byteLength(text) > 4096) return { ok: false, reason: 'too-large' };
  let p;
  try { p = JSON.parse(text); } catch { return { ok: false, reason: 'not-json' }; }
  if (!p || typeof p !== 'object' || Array.isArray(p)) return { ok: false, reason: 'not-object' };
  if (p.type !== PAYLOAD_TYPE) return { ok: false, reason: 'not-deweb-inbox' };
  if (p.v !== PAYLOAD_VERSION) return { ok: false, reason: 'unknown-version' };
  if (typeof p.form !== 'string' || !p.fields || typeof p.fields !== 'object' || Array.isArray(p.fields)) return { ok: false, reason: 'bad-shape' };
  if (!Number.isSafeInteger(p.ts)) return { ok: false, reason: 'bad-time' };
  for (const v of Object.values(p.fields)) if (typeof v !== 'string') return { ok: false, reason: 'bad-field' };
  return { ok: true, payload: { v: p.v, type: p.type, form: p.form, fields: p.fields, page: typeof p.page === 'string' ? p.page : '', ts: p.ts, ...(p.hp ? { hp: String(p.hp) } : {}), ...(p.pow ? { pow: p.pow } : {}) } };
}

/** Stable fingerprint of a submission's content, for duplicate detection. */
export function fingerprint(p) {
  const norm = Object.keys(p.fields).sort().map((k) => `${k.toLowerCase()}=${p.fields[k].toLowerCase().replace(/\s+/g, ' ').trim()}`).join('&');
  return toHex(sha256(enc.encode(`${p.form.toLowerCase()}|${norm}`))).slice(0, 32);
}

/**
 * Spam verdict for one submission, given what is already archived.
 * Reasons: honeypot (a hidden field was filled: bots fill everything), no-pow / weak-pow,
 * duplicate (same content within 24 h), links (more than 3 URLs), time (claimed time far off).
 */
export function classify(sub, archive = [], { to, minBits = DEFAULT_POW_BITS, now = Math.floor(Date.now() / 1000) } = {}) {
  const reasons = [];
  const p = sub.payload;
  if (p.hp) reasons.push('honeypot');
  const bits = to ? checkPow(to, p) : 0;
  if (to && bits < minBits) reasons.push(p.pow ? 'weak-pow' : 'no-pow');
  const fp = fingerprint(p);
  if (archive.some((a) => a.fingerprint === fp && a.id !== sub.id && Math.abs((a.receivedAt || 0) - (sub.receivedAt || now)) < 86400)) reasons.push('duplicate');
  const links = Object.values(p.fields).join(' ').match(/https?:\/\/|www\./gi) || [];
  if (links.length > 3) reasons.push('links');
  if (p.ts > now + 600 || p.ts < now - 31 * 86400) reasons.push('time');
  return { spam: reasons.length > 0, reasons, fingerprint: fp };
}

const CSV_RISKY = /^[=+\-@\t\r]/;   // spreadsheet formula injection
function csvCell(v) {
  let s = v == null ? '' : String(v);
  if (CSV_RISKY.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
/** Submissions -> CSV (RFC 4180, CRLF), one column per field name seen. */
export function toCSV(subs) {
  const fieldNames = [...new Set(subs.flatMap((s) => Object.keys(s.payload.fields)))].sort();
  const head = ['received_at', 'form', 'status', 'spam_reasons', 'page', ...fieldNames];
  const rows = subs.map((s) => [
    new Date((s.receivedAt || s.payload.ts) * 1000).toISOString(), s.payload.form, s.spam ? 'spam' : 'ok',
    (s.reasons || []).join(' '), s.payload.page, ...fieldNames.map((f) => s.payload.fields[f] ?? ''),
  ]);
  return [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
export const toJSON = (subs) => JSON.stringify(subs.map((s) => ({
  id: s.id, receivedAt: s.receivedAt, spam: !!s.spam, reasons: s.reasons || [], form: s.payload.form, page: s.payload.page, sentAt: s.payload.ts, fields: s.payload.fields,
})), null, 2);

// ---- Identity backup: passphrase-encrypted (PBKDF2-SHA256 600k + AES-GCM) via Web Crypto ----
const b64 = (u8) => btoa(String.fromCharCode(...u8));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function backupKey(passphrase, salt, iterations) {
  const base = await crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function encryptBackup(identity, passphrase, { iterations = 600000 } = {}) {
  if (typeof passphrase !== 'string' || passphrase.length < 10) throw new PayloadError('weak-passphrase', 'Use a passphrase of at least 10 characters.');
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await backupKey(passphrase, salt, iterations);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(identity))));
  return JSON.stringify({ format: 'deweb-inbox-backup', v: 1, account: identity.account, kdf: { name: 'PBKDF2-SHA256', iterations, salt: b64(salt) }, iv: b64(iv), data: b64(ct) }, null, 2);
}
export async function decryptBackup(text, passphrase) {
  let f;
  try { f = JSON.parse(text); } catch { throw new PayloadError('bad-backup', 'This is not a DeWEB Inbox backup file.'); }
  if (f?.format !== 'deweb-inbox-backup' || f.v !== 1) throw new PayloadError('bad-backup', 'This is not a DeWEB Inbox backup file.');
  const key = await backupKey(passphrase, unb64(f.kdf.salt), f.kdf.iterations);
  let plain;
  try { plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(f.iv) }, key, unb64(f.data)); }
  catch { throw new PayloadError('wrong-passphrase', 'Wrong passphrase, or the file is damaged.'); }
  return JSON.parse(new TextDecoder().decode(plain));
}
