// Creates the demo inbox that dist/demo.html sends to, and publishes its key.
// Commits only the ADDRESS (demo/demo-owner.json). The encrypted backup and its
// random passphrase stay on this machine (both gitignored): whoever holds them
// can read, and by marking read delete, every demo submission.
// Usage: node scripts/make-demo-owner.mjs [--force]
import { writeFile, access } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { createIdentity, publishKey } from '../src/relay.js';
import { encryptBackup } from '../src/payload.js';

const force = process.argv.includes('--force');
if (!force) { try { await access('demo/demo-owner.json'); console.log('demo owner already exists (use --force to replace it)'); process.exit(0); } catch {} }
const id = createIdentity('relay1.taperelay.com:4246');
await publishKey(id);
const passphrase = randomBytes(18).toString('base64url');
await writeFile('demo/demo-owner.json', JSON.stringify({ account: id.account, note: 'Address of the demo inbox. Its keys are not in this repository.' }, null, 2) + '\n');
await writeFile('demo/demo-owner.backup.json', await encryptBackup(id, passphrase));
await writeFile('demo/demo-owner.passphrase.txt', passphrase + '\n', { mode: 0o600 });
console.log('demo owner', id.account.replace(/0x(\w{6})\w+(\w{4})@/, '0x$1…$2@'));
console.log('backup:     demo/demo-owner.backup.json      (gitignored, never commit)');
console.log('passphrase: demo/demo-owner.passphrase.txt   (gitignored, never commit)');
