# GitHub repository settings

## Description (About box, under 350 characters)

> Form backend for TapeOut DeWEB sites with no server: visitors' submissions are end-to-end encrypted and sent over TapeRelay to an inbox only the owner's browser can read. No wallet, gas or developer key. Alpha.

## Website

`https://meftaa.github.io/deweb-inbox/` (GitHub Pages demo). Replace it with the DeWEB address once the sandbox test passes.

## Topics

`deweb` `tapeout` `taperelay` `form-backend` `end-to-end-encryption` `serverless` `bnb-chain` `decentralized-web` `web3` `static-site`

## Set it with the GitHub CLI (after creating the repo)

```bash
gh repo edit --description "Form backend for TapeOut DeWEB sites with no server: visitors' submissions are end-to-end encrypted and sent over TapeRelay to an inbox only the owner's browser can read. No wallet, gas or developer key. Alpha." \
  --add-topic deweb --add-topic tapeout --add-topic taperelay --add-topic form-backend \
  --add-topic end-to-end-encryption --add-topic serverless --add-topic bnb-chain \
  --add-topic decentralized-web --add-topic web3 --add-topic static-site
```

## Before the first push: checklist

- [ ] `npm test` passes. It includes the guard that fails if a key or backup is in a committable file.
- [ ] `git status` doesn't list anything under `demo/` except `demo-owner.json`.
- [ ] `git ls-files | grep -iE "backup|passphrase|identity|\.env|\.key|\.pem"` prints nothing.
- [ ] The README screenshots show only throw-away inboxes. They do: `npm run screenshots` creates a fresh one each time.
