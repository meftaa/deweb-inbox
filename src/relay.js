// The only file that talks to TapeRelay. Uses the real @taperelay/client
// functions (section 10 of the developer guide), imported from their own
// modules so a bundler leaves out the parts of the library we never use.
import {
  newSelfIdentity, selfAuth, nodeOf, makeSelfNotice, signSelfNotice, submitSelfNotice,
  openSelfNotice, publishSelfKey, fetchSelfKey, updateSenders, listSenders,
} from '@taperelay/client/src/selfmsg.mjs';
import { generateKeyPair } from '@taperelay/client/src/encrypted.mjs';
import { createClient } from '@taperelay/client/src/client.mjs';
import { hex, fromHex } from '@taperelay/client/src/core.mjs';

export const OFFICIAL_NODES = [1, 2, 3, 4, 5].map((n) => `relay${n}.taperelay.com:4246`);
const now = () => Math.floor(Date.now() / 1000);
const http = (...a) => globalThis.fetch(...a);

/** Friendly text for errors a visitor or owner may see. Keeps the library's code for logs. */
export function explain(err) {
  const code = err?.code || '';
  if (code === 'no-encryption-key') return 'This inbox is not set up yet (its owner has not published a key).';
  if (code === 'submit-failed' || code === 'fetch-failed') return 'The relay node refused the request. Please try again in a minute.';
  if (err?.name === 'TypeError' || /fetch|network|Failed to/i.test(err?.message || '')) return 'Could not reach the relay node. Check your connection and try again.';
  return err?.message || String(err);
}

// ---------------- identities ----------------

/** A brand-new identity on `host`, with its encryption key pair. Serializable (hex). */
export function createIdentity(host) {
  const { privateKey, account } = newSelfIdentity({ host });
  const kp = generateKeyPair();
  return { v: 1, account, host, privateKey: hex(privateKey), enc: { secretKey: hex(kp.secretKey), publicKey: hex(kp.publicKey) }, createdAt: now() };
}
const authOf = (id) => selfAuth(fromHex(id.privateKey), id.host);
const keyPairOf = (id) => ({ secretKey: fromHex(id.enc.secretKey), publicKey: fromHex(id.enc.publicKey) });

/** Owner: publish the encryption key so visitors can seal messages to it. Once, at creation. */
export async function publishKey(id) {
  return publishSelfKey(http, authOf(id), keyPairOf(id).publicKey, { now: now() });
}

// ---------------- sending (visitor) ----------------

/**
 * Send one message from a throw-away identity. A stranger's first message is
 * delivered without approval, so a fresh identity per submission is never
 * blocked by the approval rule. The visitor never publishes a key.
 * Returns { id, from, server }. Throws on refusal; never reports fake success.
 */
export async function sendEphemeral({ to, text, host = null }) {
  const recipient = await fetchSelfKey(http, to);                 // throws no-encryption-key if the inbox is not set up
  const id = createIdentity(host || nodeOf(to));
  const auth = authOf(id);
  const notice = makeSelfNotice({ from: auth.account, to, message: text, recipientKey: recipient.key, ownKey: keyPairOf(id), createdAt: now() });
  const signed = await signSelfNotice(auth, notice);
  const res = await submitSelfNotice(http, auth, signed, { now: now() });
  return { id: res.id, from: auth.account, server: res.server };
}

/** Send a message from a kept identity (used by the live test for the approval cases). */
export async function sendFrom(id, to, text) {
  const auth = authOf(id);
  const recipient = await fetchSelfKey(http, to);
  const notice = makeSelfNotice({ from: auth.account, to, message: text, recipientKey: recipient.key, ownKey: keyPairOf(id), createdAt: now() });
  const signed = await signSelfNotice(auth, notice);
  return submitSelfNotice(http, auth, signed, { now: now() });
}

/** Delivery status of a submitted message, from the sender's node: { status, error? }. */
export async function deliveryStatus(server, messageId) {
  return createClient({ fetch: http }).outboxStatus(server, messageId);
}

// ---------------- receiving (owner) ----------------

/**
 * Pull every unread message, verify and decrypt it. Does NOT mark anything read:
 * the caller archives first, then calls markRead with the ids it saved.
 * Returns { items: [{ id, from, createdAt, text }], bad: [{ id, reason }] }.
 */
export async function pullInbox(id, { maxPages = 20 } = {}) {
  const client = createClient({ fetch: http });
  const auth = authOf(id), kp = keyPairOf(id);
  const items = [], bad = [];
  let cursor;
  for (let page = 0; page < maxPages; page++) {
    const res = await client.inbox(nodeOf(id.account), auth, { cursor, limit: 100 });
    for (const item of res.items || []) {
      if (item.read) continue;
      const o = openSelfNotice(item, kp, { me: id.account });
      if (o.ok) items.push({ id: o.id, from: o.from, createdAt: o.createdAt, text: o.text });
      else bad.push({ id: item.id, reason: o.reason });
    }
    if (!res.next) break;
    cursor = res.next;
  }
  return { items, bad };
}

/** Mark read. On official nodes this deletes the messages, so archive them first. */
export async function markRead(id, ids) {
  if (!ids.length) return;
  const client = createClient({ fetch: http });
  for (let i = 0; i < ids.length; i += 100) await client.markRead(nodeOf(id.account), authOf(id), ids.slice(i, i + 100));
}

export const allowSenders = (id, accounts) => updateSenders(http, authOf(id), { allow: accounts, now: now() });
export const pendingSenders = (id) => listSenders(http, authOf(id), { state: 'pending', now: now() });
