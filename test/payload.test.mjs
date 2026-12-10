import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPayload, encodePayload, decodePayload, canonical, solvePow, checkPow, classify, fingerprint,
  toCSV, toJSON, encryptBackup, decryptBackup, MAX_PAYLOAD_BYTES, PayloadError, byteLength,
} from '../src/payload.js';

const TO = 'key:0x1111111111111111111111111111111111111111@relay1.taperelay.com:4246';
const base = () => buildPayload({ form: 'contact', fields: { name: 'Ana', email: 'ana@example.com', message: 'Hello' }, page: 'https://4246.0.tape/', ts: 1_800_000_000 });

test('build: trims, drops empty fields, keeps strings', () => {
  const p = buildPayload({ form: '  waitlist ', fields: { email: ' a@b.co ', empty: '  ', n: 5 }, ts: 1 });
  assert.deepEqual(p, { v: 1, type: 'deweb-inbox', form: 'waitlist', fields: { email: 'a@b.co', n: '5' }, page: '', ts: 1 });
});
test('build: rejects empty form and empty fields', () => {
  assert.throws(() => buildPayload({ form: '', fields: { a: 'b' } }), { code: 'bad-form' });
  assert.throws(() => buildPayload({ form: 'x', fields: { a: '' } }), { code: 'empty' });
});
test('build: rejects an over-long field with its name', () => {
  assert.throws(() => buildPayload({ form: 'x', fields: { message: 'a'.repeat(2001) } }), (e) => e.code === 'field-too-long' && e.field === 'message');
});
test('encode/decode round trip, including the proof of work and Unicode', () => {
  const p = buildPayload({ form: 'feedback', fields: { name: 'মেফতা 你好', message: 'line1\nline2 "quoted"' }, ts: 5 });
  const withPow = { ...p, pow: solvePow(TO, p, 8) };
  const d = decodePayload(encodePayload(withPow));
  assert.equal(d.ok, true);
  assert.deepEqual(d.payload, withPow);
});
test('size limit: exactly at the limit passes, one byte over fails with the overflow', () => {
  const p = base();
  const fixed = byteLength(JSON.stringify({ ...p, fields: { ...p.fields, message: '' } }));
  const atLimit = { ...p, fields: { ...p.fields, message: 'x'.repeat(MAX_PAYLOAD_BYTES - fixed) } };
  assert.equal(byteLength(encodePayload(atLimit)), MAX_PAYLOAD_BYTES);
  const over = { ...p, fields: { ...p.fields, message: 'x'.repeat(MAX_PAYLOAD_BYTES - fixed + 1) } };
  assert.throws(() => encodePayload(over), (e) => e instanceof PayloadError && e.code === 'too-large' && e.over === 1);
});
test('size limit counts bytes, not characters (multi-byte text)', () => {
  const p = base();
  const big = { ...p, fields: { message: '你'.repeat(1000) } };   // 3,000 bytes, 1,000 characters
  assert.throws(() => encodePayload(big), { code: 'too-large' });
});
test('decode rejects junk without throwing', () => {
  for (const [input, reason] of [[null, 'not-text'], ['nope', 'not-json'], ['[]', 'not-object'], ['{"type":"other"}', 'not-deweb-inbox'],
    ['{"type":"deweb-inbox","v":2}', 'unknown-version'], ['{"type":"deweb-inbox","v":1,"form":"x","fields":{"a":1},"ts":1}', 'bad-field']]) {
    assert.equal(decodePayload(input).reason, reason, String(input));
  }
});
test('proof of work: valid for its recipient and content only', () => {
  const p = base();
  const pow = solvePow(TO, p, 10);
  assert.equal(checkPow(TO, { ...p, pow }), 10);
  assert.equal(checkPow(TO.replace('1111', '2222'), { ...p, pow }), 0, 'other inbox');
  assert.equal(checkPow(TO, { ...p, fields: { ...p.fields, message: 'changed' }, pow }), 0, 'changed content');
  assert.equal(canonical({ ...p, pow }), canonical(p), 'pow not part of what it covers');
});
test('classify: clean submission passes', () => {
  const p = base();
  const sub = { id: 'a', receivedAt: p.ts, payload: { ...p, pow: solvePow(TO, p, 12) } };
  assert.deepEqual(classify(sub, [], { to: TO, minBits: 12, now: p.ts }).reasons, []);
});
test('classify: honeypot, missing pow, links, time, duplicate', () => {
  const p = base();
  const now = p.ts;
  assert.ok(classify({ id: 'a', payload: { ...p, hp: 'x' } }, [], { now }).reasons.includes('honeypot'));
  assert.ok(classify({ id: 'a', payload: p }, [], { to: TO, now }).reasons.includes('no-pow'));
  const spammy = { ...p, fields: { message: 'http://a http://b www.c https://d' } };
  assert.ok(classify({ id: 'a', payload: spammy }, [], { now }).reasons.includes('links'));
  assert.ok(classify({ id: 'a', payload: { ...p, ts: now + 3600 } }, [], { now }).reasons.includes('time'));
  const first = { id: 'a', receivedAt: now, fingerprint: fingerprint(p), payload: p };
  const again = { id: 'b', receivedAt: now + 60, payload: { ...p, fields: { ...p.fields, message: '  HELLO ' } } };
  assert.ok(classify(again, [first], { now }).reasons.includes('duplicate'), 'case and spacing ignored');
  assert.ok(!classify({ ...again, receivedAt: now + 90000 }, [first], { now }).reasons.includes('duplicate'), 'after 24 h it is not a duplicate');
});
test('CSV: header union, quoting, newlines, formula injection guarded', () => {
  const p = base();
  const subs = [
    { id: '1', receivedAt: 1_800_000_000, payload: { ...p, fields: { email: 'a@b.co', message: 'Hi, "you"\nthere' } } },
    { id: '2', receivedAt: 1_800_000_060, spam: true, reasons: ['honeypot'], payload: { ...p, form: 'waitlist', fields: { email: '=HYPERLINK("x")' } } },
  ];
  const csv = toCSV(subs);
  const lines = csv.split('\r\n');
  assert.equal(lines[0], 'received_at,form,status,spam_reasons,page,email,message');
  assert.ok(csv.includes('"Hi, ""you""\nthere"'));
  assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`), 'formula neutralised');
  assert.ok(lines[2].startsWith('2027-01-15T08:01:00.000Z,waitlist,spam,honeypot,'));
  assert.ok(csv.endsWith('\r\n'));
});
test('JSON export keeps fields and verdicts', () => {
  const p = base();
  const out = JSON.parse(toJSON([{ id: '1', receivedAt: 2, spam: false, payload: p }]));
  assert.deepEqual(out[0], { id: '1', receivedAt: 2, spam: false, reasons: [], form: 'contact', page: p.page, sentAt: p.ts, fields: p.fields });
});
test('backup: round trip, wrong passphrase refused, weak passphrase refused', async () => {
  const identity = { account: TO, privateKey: '0x' + 'ab'.repeat(32), enc: { secretKey: 'cd'.repeat(32), publicKey: 'ef'.repeat(32) } };
  const file = await encryptBackup(identity, 'correct horse battery', { iterations: 1000 });
  assert.ok(!file.includes('abab'), 'private key not in plain text');
  assert.deepEqual(await decryptBackup(file, 'correct horse battery'), identity);
  await assert.rejects(decryptBackup(file, 'wrong horse battery'), { code: 'wrong-passphrase' });
  await assert.rejects(encryptBackup(identity, 'short'), { code: 'weak-passphrase' });
  await assert.rejects(decryptBackup('{}', 'x'), { code: 'bad-backup' });
});
