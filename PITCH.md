# DeWEB Inbox: Builder Camp pitch

**Problem.** DeWEB sites have no server, so a waitlist, feedback or contact form on them has nowhere to send submissions. Projects either drop the form or add an off-chain service that sees the data.

**Solution.** DeWEB Inbox is a form backend with no backend. The visitor's browser seals each submission with end-to-end encryption and sends it over TapeRelay to an inbox only the owner's browser can read. No wallet, gas, developer key or fees. The owner pastes one inline snippet (36 KB gzipped) and gets a dashboard with spam filtering, CSV export and encrypted key backup.

**Proven** on the official TapeRelay nodes:
- 14/14 unit tests.
- 5/5 live protocol checks: first message delivered, unapproved repeat refused, cross-node delivery, delete-on-read.
- 14/14 end-to-end checks in a real browser.
- `demo.html` is one file that TapeKit's own scanner rates "pure on-chain".

**Not yet proven.**
- Running inside the TapeKit sandbox: the gateway's source permits these requests, but no live test has been done.
- Behaviour under the unpublished rate limits.
- Proof-of-work time on phones; it's about 1 s on desktop.

**Ask:** help with the sandbox test, and guidance on TapeRelay limits.
