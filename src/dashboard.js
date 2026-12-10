// Owner dashboard: create the inbox identity, pull and archive submissions,
// spam handling, export, backup/restore. All state lives in this browser.
import { decodePayload, classify, toCSV, toJSON, encryptBackup, decryptBackup, PayloadError } from './payload.js';
import { OFFICIAL_NODES, createIdentity, publishKey, pullInbox, markRead, explain } from './relay.js';

const K = { id: 'dewebInbox.identity', archive: 'dewebInbox.archive', lock: 'dewebInbox.lock', backedUp: 'dewebInbox.backedUp' };
const SNIPPET_JS = '__SNIPPET_JS__';   // build.mjs puts the bundled visitor script here
const $ = (s) => document.querySelector(s);
const now = () => Math.floor(Date.now() / 1000);
const tab = Math.random().toString(36).slice(2);
const store = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { localStorage.setItem(k, JSON.stringify(v)); },      // throws on quota: callers handle it
};
let identity = store.get(K.id);
let archive = store.get(K.archive, []);
let busy = false, timer = null;
const view = { q: '', folder: 'inbox', form: '' };

function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v != null) e.setAttribute(k, v);
  for (const c of kids) e.append(c == null ? '' : c);
  return e;
}
function flash(msg, kind = 'ok') {
  const f = $('#flash'); f.textContent = msg; f.dataset.kind = kind; f.hidden = false;
  clearTimeout(flash.t); flash.t = setTimeout(() => (f.hidden = true), kind === 'error' ? 9000 : 4000);
}
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = el('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function copy(text, what) {
  try { await navigator.clipboard.writeText(text); flash(`${what} copied.`); } catch { flash('Copy failed: select the text and copy it by hand.', 'error'); }
}

// ---------- one tab only (delete-on-read means two readers would split messages) ----------
function haveLock() {
  const l = store.get(K.lock);
  if (!l || l.tab === tab || Date.now() - l.t > 15000) { store.set(K.lock, { tab, t: Date.now() }); return true; }
  return false;
}
setInterval(() => { const l = store.get(K.lock); if (l?.tab === tab) store.set(K.lock, { tab, t: Date.now() }); }, 5000);
addEventListener('pagehide', () => { if (store.get(K.lock)?.tab === tab) localStorage.removeItem(K.lock); });

// ---------- setup ----------
async function create() {
  const host = $('#node').value;
  const btn = $('#create'); btn.disabled = true; btn.textContent = 'Creating…';
  try {
    const id = createIdentity(host);
    await publishKey(id);                    // visitors need this key to seal messages to you
    store.set(K.id, id); identity = id;
    flash('Inbox created. Download a backup now: without it, a cleared browser loses this inbox forever.');
    render();
  } catch (e) { flash(`Could not create the inbox: ${explain(e)}`, 'error'); }
  finally { btn.disabled = false; btn.textContent = 'Create inbox'; }
}
async function restore(file, passphrase) {
  try {
    const id = await decryptBackup(await file.text(), passphrase);
    if (!id?.account || !id.privateKey || !id.enc) throw new PayloadError('bad-backup', 'The backup has no identity in it.');
    if (identity && identity.account !== id.account && !$('#restore').dataset.confirm) {
      $('#restore').dataset.confirm = '1'; $('#restore').textContent = 'Replace current inbox?';
      return flash('This browser already holds a different inbox. Back it up first, then click again to replace it.', 'error');
    }
    store.set(K.id, id); identity = id; store.set(K.backedUp, true);
    flash('Inbox restored.'); render(); pull();
  } catch (e) { flash(e.message, 'error'); }
}
async function backup() {
  try {
    const file = await encryptBackup(identity, $('#pass').value);
    download(`deweb-inbox-backup-${identity.account.slice(6, 14)}.json`, file, 'application/json');
    store.set(K.backedUp, true); $('#pass').value = ''; render();
    flash('Backup downloaded. Keep the file and the passphrase in two different safe places.');
  } catch (e) { flash(e.message, 'error'); }
}

// ---------- pull, archive first, then mark read ----------
async function pull() {
  if (!identity || busy) return;
  if (!haveLock()) return setStatus('Another tab of this dashboard is reading the inbox. Close it, or use only one.', 'warn');
  busy = true; setStatus('Checking inbox…', 'busy');
  try {
    const { items, bad } = await pullInbox(identity);
    const known = new Set(archive.map((a) => a.id));
    const fresh = [];
    for (const it of items) {
      if (known.has(it.id)) continue;
      const d = decodePayload(it.text);
      const sub = { id: it.id, from: it.from, receivedAt: now() };
      if (!d.ok) Object.assign(sub, { payload: { form: '(not a form)', fields: { text: String(it.text ?? '').slice(0, 500) }, page: '', ts: it.createdAt }, spam: true, reasons: [`not-a-form:${d.reason}`] });
      else { const c = classify({ ...sub, payload: d.payload }, archive.concat(fresh), { to: identity.account }); Object.assign(sub, { payload: d.payload, ...c }); }
      fresh.push(sub);
    }
    for (const b of bad) if (!known.has(b.id)) fresh.push({ id: b.id, receivedAt: now(), payload: { form: '(unreadable)', fields: {}, page: '', ts: now() }, spam: true, reasons: [`unverifiable:${b.reason}`] });
    if (fresh.length) {
      const next = fresh.concat(archive);
      store.set(K.archive, next);                                        // throws if storage is full: then nothing is marked read
      if (store.get(K.archive, []).length !== next.length) throw new Error('Archive did not save.');
      archive = next;
    }
    await markRead(identity, items.map((i) => i.id).concat(bad.map((b) => b.id)));   // deletes them on the node: only after saving
    setStatus(fresh.length ? `${fresh.length} new · checked ${new Date().toLocaleTimeString()}` : `No new messages · checked ${new Date().toLocaleTimeString()}`, 'ok');
    if (fresh.length) renderList();
  } catch (e) {
    const full = e?.name === 'QuotaExceededError' || /quota/i.test(e?.message || '');
    setStatus(full ? 'Browser storage is full. Export and delete old submissions; nothing was marked read.' : `Could not check the inbox: ${explain(e)}`, 'error');
  } finally { busy = false; }
}
function setStatus(t, kind) { const s = $('#status'); s.textContent = t; s.dataset.kind = kind; }
function autoPull(on) { clearInterval(timer); if (on) timer = setInterval(pull, 30000); }

// ---------- list ----------
function visible() {
  const q = view.q.toLowerCase();
  return archive.filter((s) => (view.folder === 'all' || (view.folder === 'spam') === !!s.spam)
    && (!view.form || s.payload.form === view.form)
    && (!q || JSON.stringify(s.payload.fields).toLowerCase().includes(q) || s.payload.form.toLowerCase().includes(q)));
}
function save() { try { store.set(K.archive, archive); } catch { flash('Could not save: browser storage is full.', 'error'); } }
function renderList() {
  const forms = [...new Set(archive.map((s) => s.payload.form))].sort();
  const fs = $('#formFilter'); const cur = fs.value;
  fs.replaceChildren(el('option', { value: '' }, 'All forms'), ...forms.map((f) => el('option', { value: f }, f))); fs.value = forms.includes(cur) ? cur : '';
  const counts = { inbox: archive.filter((s) => !s.spam).length, spam: archive.filter((s) => s.spam).length, all: archive.length };
  for (const [k, n] of Object.entries(counts)) $(`#f-${k}`).textContent = `${{ inbox: 'Inbox', spam: 'Spam', all: 'All' }[k]} ${n}`;
  const list = $('#list'); const rows = visible();
  if (!rows.length) return list.replaceChildren(el('p', { class: 'empty' }, archive.length ? 'Nothing matches.' : 'No submissions yet. Send one from your form, or from the demo page, then press Check now.'));
  list.replaceChildren(...rows.map((s) => {
    const dl = el('dl');
    for (const [k, v] of Object.entries(s.payload.fields)) dl.append(el('dt', {}, k), el('dd', {}, v));
    const tags = el('div', { class: 'tags' }, el('span', { class: 'tag' }, s.payload.form));
    for (const r of s.reasons || []) tags.append(el('span', { class: 'tag spam' }, r));
    if (s.payload.page) tags.append(el('span', { class: 'tag muted', title: s.payload.page }, s.payload.page.replace(/^https?:\/\//, '').slice(0, 40)));
    const toggle = el('button', { type: 'button', class: 'link', onclick: () => { s.spam = !s.spam; s.reasons = s.spam ? ['marked-by-you'] : []; save(); renderList(); } }, s.spam ? 'Not spam' : 'Mark as spam');
    const del = el('button', { type: 'button', class: 'link danger', onclick: (ev) => {
      if (ev.currentTarget.dataset.armed) { archive = archive.filter((a) => a !== s); save(); renderList(); }
      else { ev.currentTarget.dataset.armed = '1'; ev.currentTarget.textContent = 'Click to delete'; }
    } }, 'Delete');
    return el('article', { class: 'sub' + (s.spam ? ' is-spam' : '') },
      el('header', {}, el('time', { datetime: new Date(s.receivedAt * 1000).toISOString() }, new Date(s.receivedAt * 1000).toLocaleString()), tags),
      dl, el('footer', {}, toggle, del));
  }));
  const bytes = (localStorage.getItem(K.archive) || '').length * 2;
  $('#usage').textContent = `${archive.length} saved · ${bytes < 1048576 ? Math.ceil(bytes / 1024) + ' KB' : (bytes / 1048576).toFixed(1) + ' MB'} of about 5 MB browser storage`;
}

// ---------- page ----------
function snippetFor(kind) {
  const fields = {
    waitlist: '  <label>Email <input name="email" type="email" required></label>\n  <button type="submit">Join the waitlist</button>',
    feedback: '  <label>Name <input name="name"></label>\n  <label>Feedback <textarea name="message" required></textarea></label>\n  <button type="submit">Send feedback</button>',
    contact: '  <label>Name <input name="name" required></label>\n  <label>Email <input name="email" type="email" required></label>\n  <label>Message <textarea name="message" required></textarea></label>\n  <button type="submit">Send</button>',
  }[kind];
  return `<form data-deweb-inbox="${identity.account}" data-form="${kind}">\n${fields}\n</form>\n<script>/* DeWEB Inbox v0.1: once per page, after your forms */\n${SNIPPET_JS}</script>`;
}
function render() {
  $('#setup').hidden = !!identity; $('#owner').hidden = !identity; $('#inbox').hidden = !identity;
  if (!identity) return;
  $('#address').textContent = identity.account;
  $('#snippet').value = snippetFor($('#kind').value);
  $('#backupWarn').hidden = !!store.get(K.backedUp);
  renderList();
}

$('#node').replaceChildren(...OFFICIAL_NODES.map((n) => el('option', { value: n }, n)));
$('#create').onclick = create;
$('#restore').onclick = () => { const f = $('#restoreFile').files[0]; if (!f) return flash('Choose your backup file first.', 'error'); restore(f, $('#restorePass').value); };
$('#backup').onclick = backup;
$('#copyAddr').onclick = () => copy(identity.account, 'Address');
$('#copySnippet').onclick = () => copy($('#snippet').value, 'Snippet');
$('#kind').onchange = () => ($('#snippet').value = snippetFor($('#kind').value));
$('#demoLink').onclick = () => { location.href = `demo.html#to=${encodeURIComponent(identity.account)}`; };
$('#pull').onclick = pull;
$('#auto').onchange = (e) => autoPull(e.target.checked);
$('#q').oninput = (e) => { view.q = e.target.value; renderList(); };
$('#formFilter').onchange = (e) => { view.form = e.target.value; renderList(); };
for (const f of ['inbox', 'spam', 'all']) $(`#f-${f}`).onclick = () => { view.folder = f; document.querySelectorAll('.folders button').forEach((b) => b.setAttribute('aria-pressed', String(b.id === `f-${f}`))); renderList(); };
$('#csv').onclick = () => download(`submissions-${new Date().toISOString().slice(0, 10)}.csv`, toCSV(visible()), 'text/csv');
$('#json').onclick = () => download(`submissions-${new Date().toISOString().slice(0, 10)}.json`, toJSON(visible()), 'application/json');
addEventListener('storage', (e) => { if (e.key === K.archive) { archive = store.get(K.archive, []); renderList(); } });
render();
if (identity) { pull(); autoPull(true); }
