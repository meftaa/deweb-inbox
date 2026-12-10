// Takes the README screenshots with real data: a fresh inbox (not the demo
// one), three real submissions through the live relays, then the dashboard.
// Needs: npm run build, CHROMIUM=<path> if Playwright's browser is not installed.
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';

const server = await serve(8788);
const base = 'http://127.0.0.1:8788';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 });
const dash = await ctx.newPage();
await dash.goto(`${base}/dashboard.html`);
await dash.click('#create');
await dash.waitForFunction(() => document.querySelector('#address')?.textContent.startsWith('key:0x'), null, { timeout: 30000 });
const address = await dash.textContent('#address');

const demo = await ctx.newPage();
await demo.goto(`${base}/demo.html#to=${encodeURIComponent(address)}`);
const send = async (form, fields) => {
  for (const [k, v] of Object.entries(fields)) await demo.fill(`form[data-form="${form}"] [name="${k}"]`, v);
  await demo.click(`form[data-form="${form}"] button`);
  await demo.waitForFunction((f) => /Sent|list|could not/i.test(document.querySelector(`form[data-form="${f}"] [data-deweb-status]`)?.textContent || ''), form, { timeout: 45000 });
};
await send('waitlist', { email: 'maya@example.com' });
await send('contact', { name: 'Rafi Ahmed', email: 'rafi@example.com', message: 'Hi! Is there an API for the circuit data on your site? Happy to help test it.' });
await send('feedback', { name: 'Lena', message: 'Loved the on-chain demo. The form felt instant on desktop.' });
await demo.screenshot({ path: 'docs/screenshots/form.png' });

await dash.bringToFront();
for (let i = 0; i < 12; i++) {
  await dash.click('#pull'); await dash.waitForTimeout(3000);
  if ((await dash.evaluate(() => JSON.parse(localStorage.getItem('dewebInbox.archive') || '[]').length)) >= 3) break;
}
await dash.screenshot({ path: 'docs/screenshots/dashboard.png', fullPage: true });
console.log('saved docs/screenshots/form.png and docs/screenshots/dashboard.png');
await browser.close(); server.close();
