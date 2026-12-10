// Full flow in a real headless Chromium against the official relays:
// dashboard creates an inbox -> demo forms submit -> dashboard receives,
// flags spam, exports CSV, backs up and restores; plus failure cases.
// Needs: npm run build; a Chromium for playwright-core (set CHROMIUM=path).
import { chromium } from 'playwright-core';
import { readFile, mkdir } from 'node:fs/promises';
import { serve } from './serve.mjs';

const results = [];
const report = (name, pass, detail = '') => { results.push(pass); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };
const server = await serve(8787);
const base = 'http://127.0.0.1:8787';
await mkdir('test-results', { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM || undefined });
const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1200, height: 900 } });
const errors = [];
ctx.on('page', (p) => p.on('pageerror', (e) => errors.push(e.message)));
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

try {
  // 1. create inbox
  await page.goto(`${base}/dashboard.html`);
  await page.click('#create');
  await page.waitForFunction(() => document.querySelector('#address')?.textContent.startsWith('key:0x'), null, { timeout: 30000 });
  const address = await page.textContent('#address');
  report('dashboard creates an inbox and publishes its key', true, address.replace(/0x(\w{6})\w+(\w{4})@/, '0x$1…$2@'));
  const snippet = await page.inputValue('#snippet');
  report('snippet holds the address and an inline script, no external src', snippet.includes(address) && snippet.includes('<script>') && !/<script[^>]+src=/i.test(snippet), `${(snippet.length / 1024).toFixed(0)} KB`);
  await page.screenshot({ path: 'test-results/dashboard-empty.png', fullPage: true });

  // 2. submit from the demo page (separate tab, like a visitor)
  const demo = await ctx.newPage();
  await demo.goto(`${base}/demo.html#to=${encodeURIComponent(address)}`);
  const form = (name) => demo.locator(`form[data-form="${name}"]`);
  await form('contact').locator('[name=name]').fill('Ana Visitor');
  await form('contact').locator('[name=email]').fill('ana@example.com');
  await form('contact').locator('[name=message]').fill('Hello from the browser test. বাংলা, 中文 ok.');
  await form('contact').locator('button').click();
  const st = form('contact').locator('[data-deweb-status]');
  await demo.waitForFunction((f) => /Sent|could not|Could not/.test(document.querySelector(`form[data-form="${f}"] [data-deweb-status]`)?.textContent || ''), 'contact', { timeout: 45000 });
  const contactMsg = await st.textContent();
  report('contact form: visitor sees honest confirmation', /^Sent/.test(contactMsg), contactMsg);

  await form('waitlist').locator('[name=email]').fill('early@example.com');
  await form('waitlist').locator('button').click();
  await demo.waitForFunction(() => /list|Sent|could not/i.test(document.querySelector('form[data-form="waitlist"] [data-deweb-status]')?.textContent || ''), null, { timeout: 45000 });
  report('waitlist form sent', /list|Sent/.test(await form('waitlist').locator('[data-deweb-status]').textContent()));

  // 3. too-large message is refused in the page, before sending
  await form('feedback').locator('[name=name]').fill('x'.repeat(1500));
  await form('feedback').locator('[name=message]').fill('y'.repeat(1500));
  await form('feedback').locator('button').click();
  const big = await form('feedback').locator('[data-deweb-status]').textContent();
  report('oversized message refused with a clear error', /too long/.test(big), big);

  // 4. honeypot: a bot fills the hidden field
  await form('feedback').locator('[name=name]').fill('Bot');
  await form('feedback').locator('[name=message]').fill('Buy now');
  await demo.evaluate(() => { document.querySelector('form[data-form="feedback"] [name=_hp]').value = 'filled by bot'; });
  await form('feedback').locator('button').click();
  await demo.waitForFunction(() => /^Sent|could not/.test(document.querySelector('form[data-form="feedback"] [data-deweb-status]')?.textContent || ''), null, { timeout: 45000 });
  await demo.screenshot({ path: 'test-results/demo-after-submit.png', fullPage: true });

  // 5. relay unreachable: honest failure, no fake success
  await demo.route(/taperelay\.com/, (r) => r.abort());
  await form('waitlist').locator('[name=email]').fill('offline@example.com');
  await form('waitlist').locator('button').click();
  await demo.waitForFunction(() => /reach|refused|could not/i.test(document.querySelector('form[data-form="waitlist"] [data-deweb-status]')?.textContent || ''), null, { timeout: 45000 });
  const off = await form('waitlist').locator('[data-deweb-status]').textContent();
  report('relay unreachable: visitor told the truth', !/^Sent/.test(off), off);
  await demo.unroute(/taperelay\.com/);

  // 6. dashboard receives, archives, classifies
  await page.bringToFront();
  let received = 0;
  for (let i = 0; i < 12 && received < 3; i++) {
    await page.click('#pull');
    await page.waitForTimeout(3500);
    received = await page.evaluate(() => JSON.parse(localStorage.getItem('dewebInbox.archive') || '[]').length);
  }
  const archive = await page.evaluate(() => JSON.parse(localStorage.getItem('dewebInbox.archive') || '[]'));
  const byForm = Object.fromEntries(archive.map((s) => [s.payload.form, s]));
  report('dashboard received all 3 submissions', archive.length === 3, `${archive.length} archived`);
  report('contact + waitlist in Inbox, with valid proof of work', byForm.contact && !byForm.contact.spam && byForm.waitlist && !byForm.waitlist.spam,
    `contact: ${byForm.contact?.reasons?.join(',') || 'clean'}; waitlist: ${byForm.waitlist?.reasons?.join(',') || 'clean'}`);
  report('honeypot submission filed as spam', byForm.feedback?.spam && byForm.feedback.reasons.includes('honeypot'), byForm.feedback?.reasons?.join(','));
  report('Unicode survived end to end', byForm.contact?.payload.fields.message.includes('বাংলা, 中文'));
  await page.click('#f-all');
  await page.screenshot({ path: 'test-results/dashboard-received.png', fullPage: true });

  // 7. CSV export
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#csv')]);
  const csv = await readFile(await dl.path(), 'utf8');
  report('CSV export downloads all rows', csv.trim().split('\r\n').length === 4 && csv.startsWith('received_at,form,status'), dl.suggestedFilename());

  // 8. backup, wipe, restore
  await page.fill('#pass', 'test passphrase 123');
  const [bk] = await Promise.all([page.waitForEvent('download'), page.click('#backup')]);
  const backupPath = await bk.path();
  const backupText = await readFile(backupPath, 'utf8');
  const priv = await page.evaluate(() => JSON.parse(localStorage.getItem('dewebInbox.identity')).privateKey);
  report('backup file is encrypted (no private key in it)', !backupText.includes(priv) && backupText.includes('"deweb-inbox-backup"'));
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.setInputFiles('#restoreFile', backupPath);
  await page.fill('#restorePass', 'test passphrase 123');
  await page.click('#restore');
  await page.waitForFunction((a) => document.querySelector('#address')?.textContent === a, address, { timeout: 15000 });
  report('restore from backup brings the same inbox back', true);

  report('no uncaught errors in either page', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  report('test run', false, e.message.split('\n')[0]);
} finally {
  await browser.close(); server.close();
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} passed`);
  process.exit(pass === results.length ? 0 : 1);
}
