# Sandbox test: publish the demo and check it inside TapeKit

**Goal:** answer one question with evidence. When `demo.html` is served as a DeWEB site through `tapekit.org`, can its form reach `relay1.taperelay.com:4246`?

**Time:** about 30 minutes. **Cost:** about 0.03 BNB in total (details in step 1). **Everything in this guide is done by you, with your wallet.** Nothing was published, paid or signed while preparing it.

Button names below were read from the live HashPort and One-Click Container pages on 2026-12-10, without connecting a wallet. Screens can change. If a button looks different, stop and read before you sign.

---

## What is already known

| Check | Status |
|---|---|
| `dist/demo.html` is one file and loads nothing else (`npm run check:single-file`) | Verified |
| TapeKit's own "pure on-chain" scanner passes it | Verified |
| The gateway's site CSP allows `connect-src … https:`, and its Service Worker lets off-chain requests through and logs them | Read from the gateway's source code, not yet tested live |
| It actually works inside the sandbox | **UNVERIFIED: this test answers it** |

---

## Step 0. Before you start (on your PC)

1. In `Documents\deweb-inbox` run `npm run build`, then `npm run check:single-file`. Every line must say PASS.
2. Make a **new, empty** folder, for example `Documents\deweb-inbox-site`.
3. Copy **only** `Documents\deweb-inbox\dist\demo.html` into it, and rename the copy to **`index.html`**.
4. Check the folder holds exactly one file, `index.html` (about 100 KB).

> ⚠️ **Never upload the `deweb-inbox` project folder or the `demo` folder.** Anything on chain stays public forever, even after you "delete" it. The `demo` folder holds the demo inbox's backup and passphrase.

The page sends to the demo inbox `key:0xffb333238d787f69551715b1d4494acb7d5d2c50@relay1.taperelay.com:4246`. You can read it later (step 5).

---

## Step 1. What you need

- A wallet (MetaMask or similar) on **BNB Smart Chain** (chainId 56).
- About **0.03 BNB** in it:

| Item | Cost | Where it comes from |
|---|---|---|
| Tape-out of a 1-transistor circuit | about 0.0103 BNB | One-Click Container, processor #2 estimate |
| Create the container | 0.012 BNB | Same page; HashPort also states 0.012 BNB |
| Upload `index.html` (~100 KB) | about 0.001–0.003 BNB gas | HashPort's own figure of 0.01–0.03 BNB per MB |
| Margin for gas price changes | about 0.005 BNB | |
| **Total** | **about 0.03 BNB** | The upload's operator balance comes back when you click **Refund balance** |

Prices differ by processor and change over time. The page shows the real total before you sign.

---

## Step 2. Get a circuit with a container

HashPort can only publish under a **circuit container**, so you need one first. The simplest route is the One-Click Container page. It is **community-made** ("Navigator: Tapeout.link"), not the official TapeOut site, and its actions are **irreversible**.

1. Open **https://id.tapeout.link/**
2. **STEP 1 · Choose a processor:** pick one. The estimate above is for **#2**. A well-known processor is easier to recognise later.
3. **STEP 2** shows the ID you will *probably* get, for example `228.2` and `228.2.tape`. **Write it down**, but treat it as an estimate.
4. **STEP 3** shows **Run**, **Tape-out (incl. transistor)**, **Create container** and **Estimated total**. Leave **"Skip the container, stop after tape-out"** **unticked**: you need the container.
5. Click **Connect wallet** and approve the connection.
6. Click **Tape Out & Create Container**, then approve the wallet transaction(s). Read the amount on each prompt: it should match the estimated total.
7. Wait for the **Activity log** to finish. **Write down the final circuit ID and processor** from the log: the `TapedOut` event is the authority. If someone else taped out at the same moment, your ID will be higher than the estimate.

Notes from the page: a taped-out circuit cannot be used for mining, and a tape-out needs just 1 transistor.

**If you already own a TapeOut circuit**, you can instead open a container for it on tapeout.net's circuit containers page (0.012 BNB, per HashPort) and skip the tape-out.

---

## Step 3. Upload with HashPort

1. Open **https://hashport.ai/app**
2. Read the **"Before you start"** box. In short:
   - Bytes on chain stay forever.
   - There's no service fee, only gas.
   - A temporary **operator** wallet signs the many upload transactions for you. It can only write files.
3. **① Connect a wallet and pick a circuit:** click **Connect wallet**, then pick **your circuit from step 2** in the list. Official and certified processors show a ✓. Check the **Container address** appears.
4. **② Drag and drop your frontend:** drop the **`deweb-inbox-site`** folder (just `index.html` inside), or click the box and choose that folder.
   - Leave **"Upload via operator (recommended: the wallet confirms only twice)"** ticked.
   - **"Single-page app"** doesn't matter for one file. Leave it as is.
5. Click **Start upload** and approve the wallet prompts. With the operator, HashPort says the wallet confirms twice. Read each amount. Watch the log until it finishes.
6. **Immediately click "Refund balance"** to get the operator's leftover BNB back. Its key is then deleted.
7. **③ Your DeWEB address** now shows your site's address. Copy it.
8. Skip **④ Bind your own domain**.

---

## If something goes wrong

| Problem | What happens | What to do |
|---|---|---|
| You uploaded the wrong folder, especially `demo` or the whole project | The files stay public on chain **forever**, even if removed from the directory | Treat the demo inbox as compromised: run `node scripts/make-demo-owner.mjs --force`, `npm run build`, and upload the new `index.html` |
| You closed the tab during upload | The operator key is kept in that tab's session storage; reopening may restore it | Reopen hashport.ai/app in the same browser, finish or refund. Fund the operator with only small amounts |
| You forgot **Refund balance** | Leftover BNB stays with the operator wallet | Go back to the page in the same browser and refund. If the session is gone, that small amount may be lost |
| Not enough BNB | The transaction fails; the gas for the failed attempt is still spent | Add BNB and retry |
| Your circuit ID differs from the estimate | Someone else taped out first | Use the ID from the Activity log |
| Wrong circuit picked in HashPort | The site sits under a different container | Upload again under the right one; the first stays on chain |
| The site opens with 404 | No `index.html` at the root | Re-upload with the file named exactly `index.html` |

---

## Step 4. Test it: checklist

Use **desktop Chrome**. Open DevTools first with **F12**, go to the **Network** tab, tick **Preserve log**, and type `taperelay` in the filter.

### 4.1 Open the site

Address: `https://<circuit>-<processor>.tapekit.org/`. For example, circuit 228 on processor 2 is `https://228-2.tapekit.org/`. On X Layer it would be `<circuit>-2-<processor>`.

- [ ] **First visit:** a white page with a spinner and "…" for a moment. The gateway is installing its Service Worker, then it reloads.
- [ ] **Then:** **"Demo forms"** with three cards (Waitlist, Feedback, Contact). The inbox line ends in **`…2c50@relay1.taperelay.com:4246`**.
- [ ] **If you see a tape:// error page instead**, screenshot it: it isn't our code yet.

### 4.2 Submit the Waitlist form

Use a fake email such as `sandbox-test@example.com`.

- [ ] The status under the button changes: "Securing your message…" (about 1 s), then "Sending…", then **"You are on the list."**

Network tab, in this order (`<inbox>` = `key:0xffb333238d787f69551715b1d4494acb7d5d2c50@relay1.taperelay.com:4246`):

| # | Method | URL | Expected status |
|---|---|---|---|
| 1 | GET | `https://relay1.taperelay.com:4246/v1/keys/<inbox>` | **200** |
| 2 | OPTIONS | `https://relay1.taperelay.com:4246/v1/outbox` | **204** (CORS preflight) |
| 3 | POST | `https://relay1.taperelay.com:4246/v1/outbox` | **202** |
| 4 | GET | `https://relay1.taperelay.com:4246/v1/outbox/<64 hex characters>` | **200**, repeated every 1.5 s for a few seconds |

- [ ] Click the page itself (top of the Network list, with the filter cleared) → **Headers** → **Response Headers** → `content-security-policy`. It should contain `connect-src 'self' blob: data: https: wss:`.
- [ ] **Console** tab: no red line containing `Content Security Policy` or `CORS`.

### 4.3 Gateway status page

Open `https://<circuit>-<processor>.tapekit.org/.tape/status` in a new tab. Add `?json` for raw data; the page may be in Chinese.

- [ ] **Files:** your `index.html`.
- [ ] **Off-chain access** (链外访问): `https://relay1.taperelay.com:4246/v1/...` entries.
- [ ] **Blocked** (已拦截): **empty**. If the relay URLs are listed here, the sandbox blocked them.

### 4.4 Dashboard

See step 5.

- [ ] Your test submission appears. If it does, the test **passed**.

### 4.5 Other viewers (optional)

Repeat 4.1–4.2 in the **Tape DeWEB Extension** (ex.tapeout.link) and **DeWEB Desktop**, if you use them. They may enforce different rules.

### If it fails: what it looks like

| What you see | Likely meaning |
|---|---|
| Form says **"Could not reach the relay node…"**; Network status **(blocked:csp)**; Console: `Refused to connect to 'https://relay1…' because it violates the following Content Security Policy directive` | The viewer's CSP blocks the relay |
| Console: `…has been blocked by CORS policy` | The relay refuses this origin. Unexpected: CORS was open in every test so far |
| Form says **"This inbox is not set up yet"** | Request 1 got 404: the demo inbox key is missing. Tell me; I'll check it |
| Form says **"could not be delivered (…)"** | Requests went through but delivery failed; the reason is in brackets |
| Form stuck on **"Sending…"** and no requests appear | Something intercepts `fetch`, such as an extension. Try a clean Chrome profile |

### Screenshots to send me if anything fails

1. The **whole browser window** with the address bar visible.
2. The **Network** tab with the `taperelay` filter and the **Status** column visible.
3. The failed request clicked open: its **Headers** tab, and its **Response** tab if there is one.
4. The **Console** tab, with all red lines expanded.
5. The **form's status text**.
6. The **`/.tape/status`** page.
7. Your **browser and viewer**: normal Chrome, the extension, or desktop. Include the version from `chrome://version`.

A HAR export (Network tab → right-click → **Save all as HAR**) is also useful. It holds no private keys: the visitor's throw-away key never leaves the page, and requests carry only signatures.

---

## Step 5. Read the demo inbox in the dashboard

The demo inbox's keys exist only on your PC:

| What | Where |
|---|---|
| Backup file | `Documents\deweb-inbox\demo\demo-owner.backup.json` |
| Passphrase | `Documents\deweb-inbox\demo\demo-owner.passphrase.txt` (open with Notepad) |

1. Double-click **`Documents\deweb-inbox\dist\dashboard.html`** to open it in Chrome. It works straight from disk; checked. Or run `npm run serve` and open http://127.0.0.1:8787/dashboard.html
2. Under **"Or restore from a backup"**:
   - Choose the backup file.
   - Paste the passphrase into **Backup passphrase**.
   - Click **Restore**.
3. **Your inbox address** should end in **`…2c50@relay1.taperelay.com:4246`**.
4. Click **Check now**. Your sandbox submission should appear under **Inbox**.

Keep in mind:

- **Use one browser, one tab.** Once the dashboard marks messages read, the relay deletes them, and they exist only in that browser. **Export CSV** if you want to keep them.
- **Don't put the backup or passphrase anywhere public**, and don't host a dashboard that holds them.
- **Restoring in a different browser later works**, but messages already read in the first browser won't be there.

---

## Step 6. Report back

| Viewer | 4.1 opens | Key 200 | POST 202 | Status 200 | Dashboard received | Notes |
|---|---|---|---|---|---|---|
| Chrome via tapekit.org | | | | | | |
| Tape DeWEB Extension | | | | | | |
| DeWEB Desktop | | | | | | |

---

## If the sandbox blocks the relay: fallback options

| Option | How | Gains | Costs |
|---|---|---|---|
| **A. Allow-list request** | Propose (TAP or issue) that viewers always allow `relay*.taperelay.com` | No code change; stays on chain | Depends on gateway maintainers |
| **B. Same-origin relay path** | The gateway serves a relay pass-through on the site's own origin, as it does for chain nodes | Works under `connect-src 'self'` | Needs a gateway change; the gateway sees metadata, not content |
| **C. Hand-off page** | On a detected block, open a small page hosted elsewhere (for example GitHub Pages) with the sealed submission in the `#fragment`; it sends it | Works today, no permission needed | Off-chain dependency; popup blockers; visitors trust that page's code |
| **D. Paid on-chain message** | Send as a circuit message on chain | Fully on chain | Wallet and gas for every visitor: breaks the no-wallet goal |
| **E. TapeTape hand-off** | Show the owner's address and a "send in TapeTape" link | No new infrastructure | Visitors need the app |
| **F. `mailto:`** | Contact forms only | Universal | Not encrypted; reveals an email address |

**Recommended if blocked:** ask for A or B, and ship C as a stop-gap. The snippet can detect a CSP block through the browser's `securitypolicyviolation` event and switch to C automatically. That is a small change, not built yet.

**TapeDeck:** UNVERIFIED. I couldn't find documentation for a publishing tool by that name (a processor called "TapeDeck", #1252, exists). This guide uses HashPort.
