// Measures proof-of-work solve time at several difficulties, in Node and
// (if CHROMIUM is set) in headless Chromium running the same bundled code.
import { build } from 'esbuild';
import { buildPayload, solvePow } from '../src/payload.js';
const TO = 'key:0x1111111111111111111111111111111111111111@relay1.taperelay.com:4246';
const RUNS = Number(process.env.RUNS || 20), BITS = (process.env.BITS || "16,18,20").split(",").map(Number);
const stats = (a) => { a.sort((x, y) => x - y); return { mean: a.reduce((s, x) => s + x, 0) / a.length, p50: a[a.length >> 1], p90: a[Math.floor(a.length * 0.9)], max: a[a.length - 1] }; };
const row = (where, bits, s) => console.log(`${where.padEnd(9)} ${String(bits).padStart(2)} bits   mean ${s.mean.toFixed(0).padStart(5)} ms   median ${s.p50.toFixed(0).padStart(5)}   p90 ${s.p90.toFixed(0).padStart(5)}   max ${s.max.toFixed(0).padStart(5)}`);
for (const bits of (process.env.SKIP_NODE ? [] : BITS)) {
  const t = [];
  for (let i = 0; i < RUNS; i++) { const p = buildPayload({ form: 'contact', fields: { email: `u${i}@x.co`, message: 'bench ' + i }, ts: 1_800_000_000 + i }); const s = performance.now(); solvePow(TO, p, bits); t.push(performance.now() - s); }
  row('node', bits, stats(t));
}
if (process.env.CHROMIUM) {
  const { chromium } = await import('playwright-core');
  const code = (await build({ stdin: { contents: "import {buildPayload,solvePow} from './src/payload.js'; window.__pow={buildPayload,solvePow};", resolveDir: '.' }, bundle: true, format: 'iife', write: false, minify: true })).outputFiles[0].text;
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM });
  const page = await b.newPage();
  await page.setContent('<!doctype html><title>bench</title>'); await page.addScriptTag({ content: code });
  for (const bits of BITS) {
    const t = await page.evaluate(([TO, bits, RUNS]) => { const out = []; for (let i = 0; i < RUNS; i++) { const p = window.__pow.buildPayload({ form: 'contact', fields: { email: `u${i}@x.co`, message: 'bench ' + i }, ts: 1800000000 + i }); const s = performance.now(); window.__pow.solvePow(TO, p, bits); out.push(performance.now() - s); } return out; }, [TO, bits, RUNS]);
    row('chromium', bits, stats(t));
  }
  await b.close();
}
