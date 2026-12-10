// Guards the repository: fails if a file that git would commit contains an
// identity backup, a raw identity, or something shaped like a private key.
// Uses .gitignore through `git check-ignore` when git is available.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = join(import.meta.dirname, '..');
const SKIP_DIRS = new Set(['node_modules', '.git', 'test-results']);
async function files(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) out.push(...await files(join(dir, e.name))); }
    else out.push(join(dir, e.name).slice(ROOT.length + 1).replace(/\\/g, '/'));
  }
  return out;
}
function ignored(paths) {
  try {
    const out = execFileSync('git', ['-C', ROOT, 'check-ignore', '--no-index', '--stdin'], { input: paths.join('\n'), encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] });
    return new Set(out.split('\n').filter(Boolean));
  } catch (e) {
    if (e.status === 1) return new Set();                    // nothing ignored
    // No git or not a repository: fall back to the key patterns from .gitignore.
    return new Set(paths.filter((p) => /(^|\/)[^/]*(backup|identity)[^/]*\.json$|passphrase|\.key$|\.pem$|(^|\/)\.env/.test(p)));
  }
}

test('no committable file holds a key, an identity or a backup', async () => {
  const all = await files(ROOT);
  const skip = ignored(all);
  const bad = [];
  for (const p of all.filter((f) => !skip.has(f) && /\.(json|js|mjs|html|md|txt)$/.test(f))) {
    const t = await readFile(join(ROOT, p), 'utf8');
    if (/"format"\s*:\s*"deweb-inbox-backup"/.test(t)) bad.push(`${p}: identity backup`);
    if (/"privateKey"\s*:\s*"(0x)?[0-9a-f]{64}"/i.test(t)) bad.push(`${p}: private key`);
    if (/"secretKey"\s*:\s*"[0-9a-f]{64}"/i.test(t)) bad.push(`${p}: encryption secret key`);
    if (/\btrk1_[A-Za-z0-9_-]{16,}/.test(t)) bad.push(`${p}: TapeRelay developer key`);
  }
  assert.deepEqual(bad, []);
});
