// Proves dist/demo.html is one self-contained file:
//  1. TapeKit's own "pure on-chain" scanner finds no off-chain references.
//  2. Opened straight from disk (file://, no server), it loads nothing else,
//     and submitting a form talks only to TapeRelay nodes.
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { scanSite } from '@taperelay/client/vendor/tapekit-kernel/purity.js';
import { chromium } from 'playwright-core';
import { createIdentity, publishKey, pullInbox, markRead } from '../src/relay.js';

let ok = true;
const say = (pass, name, detail = '') => { ok &&= pass; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };
const html = await readFile('dist/demo.html');
const scan = scanSite(new Map([['index.html', { bytes: html, contentType: 'text/html' }]]));
say(scan.pure, 'TapeKit purity scan: no off-chain src/href/url()/@import', scan.pure ? `${(html.length / 1024).toFixed(1)} KB, 1 file` : JSON.stringify(scan.external.slice(0, 3)));

const owner = createIdentity('relay1.taperelay.com:4246');
await publishKey(owner);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
const page = await browser.newPage();
const requests = [];
page.on('request', (r) => requests.push(r.url()));
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(pathToFileURL('dist/demo.html').href + '#to=' + encodeURIComponent(owner.account));
await page.waitForLoadState('networkidle');
const onLoad = requests.filter((u) => !u.startsWith('file:'));
say(onLoad.length === 0, 'opened from disk: loads nothing besides itself', onLoad.length ? onLoad.join(', ') : `${requests.length} request (the file)`);

await page.fill('form[data-form="waitlist"] [name=email]', 'single-file@example.com');
await page.click('form[data-form="waitlist"] button');
await page.waitForFunction(() => /list|Sent|could not|reach/i.test(document.querySelector('form[data-form="waitlist"] [data-deweb-status]')?.textContent || ''), null, { timeout: 45000 });
const status = await page.textContent('form[data-form="waitlist"] [data-deweb-status]');
const hosts = [...new Set(requests.filter((u) => !u.startsWith('file:')).map((u) => new URL(u).host))];
say(hosts.length > 0 && hosts.every((h) => /^relay\d\.taperelay\.com(:\d+)?$/.test(h)), 'submitting talks only to TapeRelay nodes', hosts.join(', '));
say(/list|Sent/.test(status), 'submission sent from the file:// page', status);
let got = false;
for (let i = 0; i < 8 && !got; i++) { await new Promise((r) => setTimeout(r, 2500)); const p = await pullInbox(owner); got = p.items.some((x) => x.text.includes('single-file@example.com')); if (got) await markRead(owner, p.items.map((x) => x.id)); }
say(got, 'owner received it');
say(errors.length === 0, 'no page errors', errors.join(' | '));
await browser.close();
process.exit(ok ? 0 : 1);
