# X post draft

Fill in the two links before posting: `[DEMO LINK]` (your tapekit.org address after the sandbox test) and `[REPO LINK]`.
Post only after the sandbox test passes. If it fails, use the "before the sandbox test" version at the bottom.

## Single post (fits 280 characters with links)

> DeWEB sites have no server, so their forms had nowhere to send. DeWEB Inbox fixes that: submissions go end-to-end encrypted over TapeRelay. No wallet, no gas.
>
> 33/33 tests pass on live relays.
>
> Demo: [DEMO LINK]
> Code: [REPO LINK]
> @Blonskr @TapeOutWorld

## Thread version

1/
> DeWEB sites live on chain and have no server, so a waitlist or contact form on them has nowhere to send.
>
> I built DeWEB Inbox: forms that send end-to-end encrypted over TapeRelay to an inbox only the site owner can read.
> @Blonskr @TapeOutWorld

2/
> How it works:
> • each submission comes from a new throw-away TapeRelay identity, so no approval needed
> • 18-bit proof of work + honeypot against spam
> • owner dashboard archives first, then marks read (read = deleted on the node)
> No wallet, no gas, no developer key.

3/
> What's tested, on the official relays:
> • 14/14 unit tests
> • 5/5 live protocol checks: first message delivered, unapproved repeat refused, cross-node delivery, delete-on-read
> • 14/14 browser end-to-end checks
> • demo page passes TapeKit's own "pure on-chain" scan

4/
> What's not proven yet:
> • works inside the TapeKit sandbox: [PASSED on <date> / testing now]
> • behaviour under the unpublished rate limits
> • proof-of-work time on phones (about 1 s on desktop)
> Snippet is 36 KB gzipped.

5/
> Demo: [DEMO LINK]
> Code (MIT): [REPO LINK]
> Feedback and breakage reports welcome.

## Before the sandbox test (if you post earlier)

> Built DeWEB Inbox: forms for TapeOut DeWEB sites that send end-to-end encrypted over TapeRelay. No wallet, gas or backend.
>
> 33/33 tests pass on live relays. Not yet tested inside the TapeKit sandbox, which is next.
>
> Code: [REPO LINK]
> @Blonskr @TapeOutWorld
