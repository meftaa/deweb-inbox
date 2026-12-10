// Visitor snippet. Turns every <form data-deweb-inbox="key:0x…@node:4246"> on the
// page into a form that sends its fields, end-to-end encrypted, to that inbox.
// Bundled into one inline script (no CDN, no external files), see build.mjs.
import { buildPayload, encodePayload, solvePow, PayloadError } from './payload.js';
import { sendEphemeral, deliveryStatus, explain } from './relay.js';

const HONEYPOT = '_hp';          // hidden field; people never fill it, bots usually do
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function say(form, text, kind) {
  let el = form.querySelector('[data-deweb-status]');
  if (!el) { el = document.createElement('p'); el.setAttribute('data-deweb-status', ''); form.append(el); }
  el.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  el.dataset.kind = kind;
  el.textContent = text;
}

/** Wait briefly for the sender's node to report delivery. Honest about each outcome. */
async function confirm(sent, ms = 9000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const s = await deliveryStatus(sent.server, sent.id);
      if (s.status === 'delivered') return 'delivered';
      if (s.status === 'failed') return `failed:${s.error || 'unknown'}`;
    } catch { /* status not available yet */ }
    await sleep(1500);
  }
  return 'pending';
}

async function onSubmit(ev) {
  ev.preventDefault();
  const form = ev.currentTarget;
  const to = form.dataset.dewebInbox;
  const button = form.querySelector('[type=submit]');
  const data = new FormData(form);
  const honeypot = String(data.get(HONEYPOT) || '');
  const fields = {};
  for (const [k, v] of data) if (k !== HONEYPOT && typeof v === 'string') fields[k] = v;
  let text;
  try {
    const payload = buildPayload({ form: form.dataset.form || form.getAttribute('name') || 'form', fields, page: location.origin + location.pathname });
    encodePayload(payload);                                   // size check before spending time on the proof of work
    say(form, 'Securing your message…', 'busy');
    if (button) button.disabled = true;
    await sleep(20);                                          // let the status paint before the CPU work
    text = encodePayload({ ...payload, pow: solvePow(to, payload) }, { honeypot });
  } catch (e) {
    if (button) button.disabled = false;
    return say(form, e instanceof PayloadError ? e.message : 'Something is wrong with this form.', 'error');
  }
  try {
    say(form, 'Sending…', 'busy');
    const sent = await sendEphemeral({ to, text });
    const outcome = await confirm(sent);
    if (outcome === 'delivered') { form.reset(); say(form, form.dataset.success || 'Sent. Thank you!', 'ok'); }
    else if (outcome === 'pending') { form.reset(); say(form, 'Sent. The relay accepted your message and is delivering it.', 'ok'); }
    else say(form, `Your message could not be delivered (${outcome.slice(7)}). Please try again later.`, 'error');
  } catch (e) {
    say(form, explain(e), 'error');
  } finally {
    if (button) button.disabled = false;
  }
}

function init() {
  for (const form of document.querySelectorAll('form[data-deweb-inbox]')) {
    if (form.dataset.dewebReady) continue;
    form.dataset.dewebReady = '1';
    if (!form.querySelector(`[name="${HONEYPOT}"]`)) {
      const trap = document.createElement('div');
      trap.setAttribute('aria-hidden', 'true');
      trap.style.cssText = 'position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden';
      trap.innerHTML = `<label>Leave this empty<input name="${HONEYPOT}" tabindex="-1" autocomplete="off"></label>`;
      form.append(trap);
    }
    form.addEventListener('submit', onSubmit);
  }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
