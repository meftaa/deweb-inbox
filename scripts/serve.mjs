// Tiny static server for dist/ (local testing only).  node scripts/serve.mjs [port]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const root = join(import.meta.dirname, '..', 'dist');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json' };
export function serve(port = 8787) {
  return new Promise((ok) => {
    const s = createServer(async (req, res) => {
      const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '') || 'dashboard.html';
      if (path.includes('..')) { res.writeHead(400).end(); return; }
      try { const body = await readFile(join(root, path)); res.writeHead(200, { 'content-type': types[extname(path)] || 'application/octet-stream' }).end(body); }
      catch { res.writeHead(404).end('not found'); }
    }).listen(port, '127.0.0.1', () => ok(s));
  });
}
if (process.argv[1] === import.meta.filename) { const p = Number(process.argv[2]) || 8787; await serve(p); console.log(`http://127.0.0.1:${p}/dashboard.html`); }
