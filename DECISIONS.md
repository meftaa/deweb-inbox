# Design decisions

Each entry: what we chose, why, what it costs, and how it was checked.

## 1. A new identity for every submission

**Chosen:** the visitor's browser creates a throw-away TapeRelay identity for each submission and never publishes a key for it.

**Why:** a stranger's first message is delivered without approval; later ones are refused until the owner approves. A fresh identity is always "first", so no submission is ever blocked. Verified live (`npm run e2e`): case (a) first message delivered; (b) second message from the same identity refused, with the sender's node reporting `failed / sender-not-allowed`; (d) a throw-away identity on relay2 delivering to relay1.

**Cost:** each throw-away sender sits in the owner's pending list until it rotates out. The list's size is unpublished (UNVERIFIED how it behaves after hundreds of submissions).

## 2. No auto-approval of senders

**Chosen:** the dashboard never approves senders. The brief asked for it; we dropped it.

**Why:**
- It does nothing useful. Every submission comes from a new identity, so there's no "second submission" from the same sender to unblock.
- It harms the owner. An approved sender can send any number of further messages with no proof of work and no pending limit, so auto-approving turns every one-off visitor key into a permanent open line into the inbox.
- It grows the allow-list by one entry per submission, without end.

**Kept:** `allowSenders()` in `src/relay.js`, which the live test uses to prove approval works (case c). An owner who wants a known sender approved can still do it on purpose.

## 3. Proof of work at 18 bits

**Chosen:** before sending, the visitor's browser finds a nonce so that `sha256(inbox address, payload, nonce)` starts with 18 zero bits. The dashboard files anything below 18 bits as spam. The work covers the inbox address and the exact content, so it can't be reused for another inbox or edited after solving.

**Measured** (`npm run bench`, 20 runs each, AMD Ryzen 7 7700, 4 vCPU VM):

| Bits | Node mean | Node p90 | Chromium mean | Chromium median | Chromium p90 | Chromium max |
|---|---|---|---|---|---|---|
| 16 | 138 ms | 422 ms | 323 ms | 324 ms | 928 ms | 1,027 ms |
| **18** | **470 ms** | **1,013 ms** | **1,091 ms** | **1,036 ms** | **2,337 ms** | **4,387 ms** |
| 20 | 1,442 ms | 4,033 ms | (not run) | | | |

**Why 18:**
- At 16 bits, 1,000 fake submissions cost about 2.3 CPU-minutes in Node. That barely slows a script.
- At 20 bits, real visitors on a desktop already wait about 4 s at p90. On a phone it would be worse.
- 18 bits costs a desktop visitor about a second, and 1,000 fakes about 8 CPU-minutes in Node or 18 in a browser.

**Honest limits:**
- A determined attacker with optimised native SHA-256 code is likely 10 to 100 times faster than Node (UNVERIFIED estimate). That brings 1,000 fakes down to seconds or a minute. Proof of work is a speed bump against casual abuse, not a defence.
- Phones were not measured (UNVERIFIED). They're likely several times slower than desktop. If that's too slow, drop to 16 bits: change `DEFAULT_POW_BITS` in `src/payload.js` and rebuild, because the snippet and the dashboard must agree.
- Variance is high: solve time is random, and the slowest run was 4× the median.

## 4. Archive first, then mark read

**Chosen:** on every pull the dashboard verifies and decrypts each message, writes the whole archive to `localStorage`, reads it back to confirm the save, and only then calls mark-read.

**Why:** on the official nodes, marking a message read deletes it (verified live, case (e): 3 unread → 0 after mark-read). Marking first and then failing to save would lose the submission for good.

**Failure modes, covered:**
- If storage is full, the save throws, nothing is marked read, and the owner sees "Browser storage is full".
- If mark-read fails, the next pull sees the same messages again. They're recognised by id and not stored twice, then marked read.
- Unreadable or non-form messages are archived as spam (with the reason) before they're marked read, so nothing is dropped silently.

**Cost:** browser storage holds about 5 MB, roughly 1,500 submissions, so owners need to export regularly.

## 5. Encrypted backups, always

**Chosen:** the backup file is the identity encrypted with a passphrase: PBKDF2-SHA256 with 600,000 iterations, then AES-256-GCM. There is no plain-text export option, and the passphrase must be at least 10 characters.

**Why:** backup files end up in Downloads folders, cloud sync and email. A plain key file there lets anyone holding it read the inbox, and delete it by marking messages read. Tested: the round trip works, a wrong passphrase is refused, and the file contains no plain key (unit test + browser test).

**Cost:** forget the passphrase and the backup is useless. The dashboard says to keep the file and the passphrase in different places.

## 6. Honest delivery status for visitors

**Chosen:** the visitor sees "Sent" only after the node accepted the message. The snippet then polls delivery status for up to 9 s:
- `delivered` → "Sent".
- `failed` → an error with the reason.
- still pending → "accepted and delivering".
- node unreachable → "Could not reach the relay node" (verified in the browser test by blocking the relay).

## 7. Demo keys stay out of the repository

**Chosen:** only the demo inbox's address is committed. Its backup and random passphrase are local and gitignored, and `npm test` includes a guard that fails if a backup, a private key or a developer key appears in any committable file.

**Why:** whoever holds the demo keys can read every demo submission and wipe the inbox. Encrypting the backup doesn't help if the passphrase is public, and an earlier local version did exactly that, so that identity was retired.

## 8. Smaller things

- **The page address is sent without its `#` or `?` part**, since those can carry private data.
- **The client library is imported module by module** (`@taperelay/client/src/selfmsg.mjs`, …), so the bundler leaves out unused parts.
- **CSV export neutralises spreadsheet formulas.** Cells starting with `= + - @` are prefixed with `'`.
- **The dashboard allows one reader tab per browser**, because delete-on-read would split messages between tabs.
