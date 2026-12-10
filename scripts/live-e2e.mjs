// Live end-to-end test against the official TapeRelay nodes.
// Creates fresh throw-away identities every run. Never prints private keys.
// Usage: node scripts/live-e2e.mjs
import { createIdentity, publishKey, sendFrom, sendEphemeral, pullInbox, markRead, allowSenders, pendingSenders, deliveryStatus } from '../src/relay.js';
import { buildPayload, encodePayload, decodePayload, solvePow, checkPow } from '../src/payload.js';

const OWNER_NODE = 'relay1.taperelay.com:4246';
const OTHER_NODE = 'relay2.taperelay.com:4246';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const short = (a) => a.replace(/^key:0x(\w{6})\w+(\w{4})@/, 'key:0x$1…$2@');
const results = [];
function report(name, pass, detail) {
  results.push(pass);
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}
/** Poll the inbox until `want(texts)` is true or the time runs out. Returns the last pull. */
async function waitInbox(owner, want, ms = 30000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    last = await pullInbox(owner);
    if (want(last.items.map((i) => i.text))) return { ok: true, ...last };
    await sleep(2500);
  }
  return { ok: false, ...last };
}

const t0 = Date.now();
const owner = createIdentity(OWNER_NODE);
await publishKey(owner);
console.log(`owner inbox  ${short(owner.account)}  (key published)`);
const sender = createIdentity(OWNER_NODE);
console.log(`kept sender  ${short(sender.account)}  (never publishes a key)\n`);

// (a) first anonymous message from a stranger is delivered
const m1 = await sendFrom(sender, owner.account, 'case-a first message');
const a = await waitInbox(owner, (t) => t.includes('case-a first message'));
report('(a) first anonymous message delivered', a.ok, a.ok ? 'arrived in owner inbox' : 'not in inbox after 30 s');

const pend = await pendingSenders(owner).catch((e) => ({ error: e.message }));
const pendList = JSON.stringify(pend);
console.log(`      pending list contains the sender: ${pendList.includes(sender.account)}`);

// (b) second message before approval is refused (silently, from the sender's side)
const m2 = await sendFrom(sender, owner.account, 'case-b second message');
const b = await waitInbox(owner, (t) => t.includes('case-b second message'), 20000);
let st2 = null;
try { st2 = await deliveryStatus(m2.server, m2.id); } catch (e) { st2 = { status: `unknown (${e.code || e.message})` }; }
report('(b) second message before approval refused', !b.ok, `not delivered after 20 s; sender node status: ${st2?.status}${st2?.error ? ' / ' + st2.error : ''}`);

// (c) after approval, delivered
await allowSenders(owner, [sender.account]);
const m3 = await sendFrom(sender, owner.account, 'case-c after approval');
const c = await waitInbox(owner, (t) => t.includes('case-c after approval'));
report('(c) after approval, message delivered', c.ok);

// (d) ephemeral identity on another node, real form payload with proof of work
const payload = buildPayload({ form: 'contact', fields: { name: 'E2E test', email: 'e2e@example.com', message: 'cross-node ' + Date.now() }, page: 'live-e2e' });
const withPow = { ...payload, pow: solvePow(owner.account, payload) };
const sent = await sendEphemeral({ to: owner.account, text: encodePayload(withPow), host: OTHER_NODE });
console.log(`      ephemeral sender ${short(sent.from)}`);
const d = await waitInbox(owner, (t) => t.some((x) => decodePayload(x).ok && decodePayload(x).payload.fields.message === payload.fields.message));
const got = d.items?.map((i) => decodePayload(i.text)).find((x) => x.ok && x.payload.fields.message === payload.fields.message);
report('(d) ephemeral cross-node form submission delivered and decoded', !!got && checkPow(owner.account, got.payload) >= 18, got ? `relay2 -> relay1, proof of work ${checkPow(owner.account, got.payload)} bits valid` : 'not received');

// (e) mark read deletes: the inbox is not storage
const before = await pullInbox(owner);
await markRead(owner, before.items.map((i) => i.id));
await sleep(1500);
const after = await pullInbox(owner);
report('(e) messages gone after mark-read (delete on read)', after.items.length === 0, `${before.items.length} unread -> ${after.items.length}`);
if (before.bad.length) console.log(`      note: ${before.bad.length} items failed verification: ${before.bad.map((x) => x.reason).join(', ')}`);

const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} passed in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
process.exit(pass === results.length ? 0 : 1);
