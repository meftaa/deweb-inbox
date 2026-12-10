# DeWEB Inbox

**Problem:** sites hosted on TapeOut DeWEB have no server, so a waitlist, feedback or contact form on them has nowhere to send submissions.
**For:** anyone publishing a DeWEB site who wants form submissions without a backend, a wallet, a developer key or any fees.
**Try it:** live demo at https://meftaa.github.io/deweb-inbox/ ([dashboard](https://meftaa.github.io/deweb-inbox/dashboard.html) · [demo forms](https://meftaa.github.io/deweb-inbox/demo.html)), or locally: `npm install && npm run build && npm run serve`.

Each submission is end-to-end encrypted in the visitor's browser and sent over [TapeRelay](https://www.taperelay.com) to an inbox that only the site owner's browser can read. Status: **working prototype on the TapeRelay Alpha network. Not yet tested inside the TapeKit sandbox (UNVERIFIED).**

| Owner dashboard | Demo forms |
|---|---|
| ![Owner dashboard: inbox address, form snippet, three received submissions](docs/screenshots/dashboard.png) | ![Demo page: waitlist, feedback and contact forms after sending](docs/screenshots/form.png) |

<!-- GIF of the full flow (submit -> dashboard) goes here: docs/screenshots/flow.gif -->

Screenshots are real: `npm run screenshots` creates a fresh inbox, sends three submissions through the live relays, and captures both pages.

## Install and run

Needs Node.js 22.12 or newer.

```bash
npm install
npm run build        # dist/dashboard.html, dist/demo.html, dist/snippet.js
npm test             # unit tests + repository secret guard (offline)
npm run e2e          # live protocol test on the official TapeRelay nodes
npm run serve        # http://127.0.0.1:8787/dashboard.html and /demo.html
```

Optional, needs a Chromium for `playwright-core` (set `CHROMIUM=/path/to/chrome` if Playwright's own is not installed):

```bash
npm run test:browser       # full flow in a real browser against the live nodes
npm run check:single-file  # proves dist/demo.html loads nothing but itself
npm run bench              # proof-of-work timing
npm run screenshots        # regenerates docs/screenshots/
```

`npm run e2e`, `test:browser` and `check:single-file` create throw-away identities on the official nodes and send a few small messages. They cost nothing and need no wallet.

## Use it on your site

1. Open `dist/dashboard.html` (any static host, or `npm run serve`). Pick a node and click **Create inbox**.
2. **Download a backup** with a passphrase. Keep the file and the passphrase in different places.
3. Choose Contact, Waitlist or Feedback, **Copy snippet**, and paste it into your page.
4. Publish your page to DeWEB. [TAPEKIT-TEST.md](TAPEKIT-TEST.md) walks through HashPort step by step, with costs and a test checklist.
5. Keep the dashboard open in **one tab on one device**. It checks every 30 seconds.

Your own fields work too: any `<form data-deweb-inbox="ADDRESS" data-form="name">` with named inputs. Include the script once per page. `data-success="…"` sets the thank-you text.

## How it works

```
 Visitor's browser (DeWEB page)                   TapeRelay                     Owner's browser (dashboard)
 1. fill form, build {v,type,form,fields,page,ts}
 2. size check (≤ 2,800 bytes)
 3. proof of work (18 bits)
 4. new throw-away identity  ──────────────►  GET owner's public key
 5. seal to that key, sign, submit  ───────►  sender node ──deliver──►  owner node
 6. poll delivery status  ◄────────────────   delivered / failed                │
    "Sent" only when the node accepted                         7. pull inbox ◄──┘
                                                               8. verify, decrypt, classify spam
                                                               9. save to browser storage
                                                              10. then mark read (= deleted on node)
```

Why each step is built this way: [DECISIONS.md](DECISIONS.md).

## The demo inbox

`dist/demo.html` sends to the address in `demo/demo-owner.json`. **Only that address is in the repository.** Its keys (`demo/demo-owner.backup.json`, encrypted, plus `demo/demo-owner.passphrase.txt`) stay on the maintainer's machine and are gitignored.

A demo identity's keys don't belong in a public repo, even encrypted: whoever restores them can read every demo submission, and mark-read deletes them on the node, so anyone could wipe the demo inbox too. Visitors who try the demo may type real emails. An earlier local version encrypted the demo backup with a published passphrase, which made the key public in effect. That identity was retired and replaced before anything was published.

To run your own demo: `node scripts/make-demo-owner.mjs --force`, `npm run build`, then restore the backup in the dashboard with the passphrase from the local file. Or simply open `demo.html#to=<your inbox address>`, which is what the dashboard's **Try it on the demo page** button does.

## Spam handling

Creating identities is free, so the network doesn't stop fake submissions by itself. The dashboard files a submission under **Spam** (kept, never auto-deleted; **Not spam** moves it back) when:

| Rule | Why |
|---|---|
| `honeypot` | A hidden field people never see was filled. The visitor still sees "Sent", so bots learn nothing |
| `no-pow` / `weak-pow` | Missing or invalid proof of work. The work covers the inbox address and the content |
| `duplicate` | Same form and values (case and spacing ignored) within 24 h |
| `links` | More than 3 links |
| `time` | Claimed send time more than 10 min ahead or 31 days old |
| `not-a-form` / `unverifiable` | Not a DeWEB Inbox payload, or the signature fails |

Proof of work raises the cost of a flood; it does not stop a determined attacker. Numbers in [DECISIONS.md](DECISIONS.md).

## Bundle size (measured)

The visitor script is **95.9 KB raw, 36.4 KB gzipped**, inline in the page: @noble/curves 40.3 KB, @noble/hashes 18.5 KB, @taperelay/client modules 17.9 KB, @noble/ciphers 12.9 KB, own code 5.0 KB, constants 1.3 KB. `dist/demo.html` with three forms is 99.5 KB. Stored on chain, this has a storage cost; check it before publishing.

## Limits and risks

- **Alpha network.** TapeRelay is in its test period; behaviour, limits and prices may change.
- **The inbox is not storage.** Node copies last at most 30 days and are deleted once read. The dashboard's archive is the only copy: export CSV/JSON regularly.
- **Losing the keys loses the inbox.** Without a backup, cleared browser data or a lost device means the inbox and its unread messages are gone.
- **One reader.** Two open dashboards split messages between them. A second tab in the same browser is blocked; other devices are not detected.
- **About 5 MB of browser storage**, roughly 1,500 submissions. If saving fails, nothing is marked read.
- **Node operators see metadata**: sender (throw-away), recipient, time and size, not content.
- **2,800 bytes per submission**, no attachments.

## Not proven yet

- **UNVERIFIED: running inside the TapeKit sandbox.** Not yet tested inside the TapeKit sandbox. Gateway source allows it (CSP `connect-src https:`), live relay tests pass. Community testing welcome: [TAPEKIT-TEST.md](TAPEKIT-TEST.md) has the steps and a checklist.
- **UNVERIFIED: rate limits and pending-list size.** These are unpublished. Tests sent only a few messages. Every throw-away sender sits in the owner's pending list until it rotates out.
- **UNVERIFIED: proof-of-work time on phones.** Measured only in Node and desktop Chromium.
- **UNVERIFIED: the 2,800-byte limit for user identities.** It's our margin under the library's 4 KiB sealed limit (~2,870 bytes of text). The library refuses anything larger, so nothing oversized is ever sent.
- **UNVERIFIED: storage gate.** Nodes with under 20 GiB free refuse user messages. The visitor would see an honest error, but this was not triggered.

## Files

| Path | What |
|---|---|
| `src/payload.js` | Pure logic: payload, size limit, proof of work, spam rules, CSV/JSON, encrypted backup |
| `src/relay.js` | The only code that talks to TapeRelay (`@taperelay/client` §10 functions) |
| `src/visitor-form.js` | The snippet behind `<form data-deweb-inbox>` |
| `src/dashboard.js`, `pages/` | Dashboard and demo page templates |
| `build.mjs` | Bundles into self-contained `dist/*.html` |
| `test/` | Unit tests and the secret guard |
| `scripts/` | Live test, browser test, single-file check, benchmark, demo inbox, static server |
| `DECISIONS.md` · `TAPEKIT-TEST.md` · `PITCH.md` | Design decisions · publish + sandbox test guide · Builder Camp pitch |
| `docs/` | Screenshots, X post draft, GitHub repo settings |

MIT licensed. Uses `@taperelay/client` 0.1.0-test.132 (MIT).
