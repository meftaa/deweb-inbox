// Bundles the visitor snippet and the dashboard into single self-contained
// HTML files under dist/ (no external scripts: a DeWEB rule). Prints sizes.
import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

await mkdir('dist', { recursive: true });
async function bundle(entry) {
  const r = await build({ entryPoints: [entry], bundle: true, minify: true, format: 'iife', target: 'es2022', write: false, legalComments: 'none', metafile: true });
  return r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
}
const kb = (n) => (n / 1024).toFixed(1) + ' KB';
const sizes = [];
async function page(template, out, scripts) {
  let html = await readFile(template, 'utf8');
  for (const [marker, code] of Object.entries(scripts)) html = html.split(marker).join(code);
  await writeFile(out, html);
  sizes.push([out, Buffer.byteLength(html), gzipSync(html).length]);
}

const snippet = await bundle('src/visitor-form.js');
const dashboardRaw = await bundle('src/dashboard.js');
if (!dashboardRaw.includes('"__SNIPPET_JS__"')) throw new Error('snippet placeholder not found in dashboard bundle');
const dashboard = dashboardRaw.replace('"__SNIPPET_JS__"', () => JSON.stringify(snippet));
sizes.push(['visitor script alone', Buffer.byteLength(snippet), gzipSync(snippet).length]);

const demoOwner = JSON.parse(await readFile('demo/demo-owner.json', 'utf8')).account;
await page('pages/dashboard.html', 'dist/dashboard.html', { '/*DASHBOARD_JS*/': dashboard });
await page('pages/demo.html', 'dist/demo.html', { '/*SNIPPET_JS*/': snippet, 'DEMO_OWNER_ADDRESS': demoOwner });
await writeFile('dist/snippet.js', snippet);
const repo = process.env.REPO_URL || 'https://github.com/OWNER/deweb-inbox';
await page('pages/index.html', 'dist/index.html', { REPO_URL: repo });

console.log('file'.padEnd(28), 'raw'.padStart(10), 'gzip'.padStart(10));
for (const [f, raw, gz] of sizes) console.log(f.padEnd(28), kb(raw).padStart(10), kb(gz).padStart(10));
