# Status: Telegram mini app

- Gate 1 — Product: APPROVED 2026-12-23
- Gate 2 — Architecture: APPROVED 2026-12-23 (in advance by the owner; summary shown after writing)
- Gate 3 — Program Design: APPROVED 2026-12-23 (in advance by the owner; summary shown after writing)
- Gate 4 — Slice plan: APPROVED 2026-12-23 (in advance by the owner; summary shown after writing)

## Slices
STARTED 2026-12-23: the owner decided to build without waiting for @BotSupport. Payment mode stays switchable; default `in_app`.
- [x] Slice 1 — tracer bullet: bot opens the page and greets the person
- [x] Slice 2 — browse
- [x] Slice 3 — free tickets
- [x] Slice 4 — paid tickets
- [x] Slice 5 — messages
- [x] Slice 6 — connect an account
- [x] Slice 7 — organizer sales
- [x] Slice 8 — scan
- [x] Slice 9 — share to a channel
- [ ] Slice 10 — release check

## Notes for a fresh session
- Real repo: ~/Developer/Rbooking. The club, cancel/postpone and money work there is uncommitted.
- Research facts to carry into Gate 2:
  - Google sign-in does not work inside in-app browsers, so the mini app needs Telegram's own sign-in.
  - Accounts require a unique email today (Server/models/user.model.js); Telegram does not supply one.
  - Profile phone numbers are typed by hand and unverified: never link a Telegram user to an account by phone alone.
  - Session cookies may be blocked in Telegram's web version (the app runs in a frame there).
  - Telegram's signed launch data must be checked on the server, including its age.
  - Telegram has its own QR scanner popup; platform support is not stated in the docs, so test on real devices.
- Open risk: Telegram requires Stars for digital goods and allows outside providers for physical goods and services.
  Its docs do not mention event tickets, or direct bank/mobile money transfers. Ask @BotSupport before launch.
- If the answer is "tickets must use Stars", the advance approval no longer covers the payment design: go back to Gate 1 with the owner.
- Owner preference: plan in the main session, implement in a Sonnet sub-session.
- Bot created 2026-12-23: name "Paysso", username @PayssoEtBot (@PayssoBot was not available). Description and inline mode are set.
  Token was not read or saved; the owner puts it in the server environment as TELEGRAM_BOT_TOKEN.
- Still to do in BotFather, at slice 1: profile picture, and /newapp (needs the page's HTTPS address and a 640x360 picture).

## Current state (2026-12-23)
Built in the working tree, not committed or deployed.

- [x] 1 Sign-in  - [x] 2 Browse  - [x] 3 Free tickets  - [x] 4 Paid tickets  - [x] 5 Messages
- [x] 6 Connect an account  - [x] 7 Organizer sales  - [x] 8 Scan at the door  - [x] 9 Share to a channel
- [ ] 10 Release check

### Verified
- Tests: server 622 pass, website 195, admin 54. Website and admin builds pass.
- Mini app first download about 81 KB gzip. The dev sign-in is not in the production build.
- In a desktop browser at 375px against a local demo: browse, event link, free ticket with form and seat QRs,
  paid ticket with a faked receipt, connect organizer, event list, sales, a real gate scan, repeated code,
  offline scan, foreign QR, Amharic. Confirmed and sold messages reached a fake Telegram.

- Reviewed by the planning session: sign-in, access list, account connection, payment rule, messages, share.
  Two faults fixed: connecting failed when both accounts had notifications; "From {price} Birr" had no Amharic.
- Used in the browser by that session: paid ticket, connect organizer, sales, share link, scan, second scan refused.

### Not verified
- Anything inside real Telegram: phones, desktop and web clients, the real bot token, webhook, contact sharing,
  QR popup (stubbed here), `shareMessage`, safe areas, theme colours.
- The camera fallback with a real camera. Real Telebirr/CBE receipts. Whether cPanel passes the Authorization header.
- Share and account connect/disconnect are covered by tests; the share link was tried in the browser, the in-Telegram post was not.
- No independent security review yet (slice 10).
- Known gap: if a temporary user (website payment mode) and the real account both hold a club reservation for the
  same club and night, connecting them is refused with a misleading message (unique index in reservation.model.js).

### Differences from the plan
- `telegramPayment` is stored in PlatformSetting (no stored CBE switch existed).
- Manual approval notifies from `superAdminActions.service.js`.
- Scan shows no "61 of 142 checked in" line: the API does not send the count.
- Organizer lists and figures load when opened; they do not refresh on their own.
- Phone number is asked only for paid tickets. Referral codes are not offered in the mini app.
- A temporary user's email still shows in the super admin panel.

### Before deploying
- Set TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, TELEGRAM_TOKEN_SECRET (different from the website's secrets),
  TELEGRAM_BOT_USERNAME, TELEGRAM_APP_NAME in the server environment; register the webhook (setWebhook) by hand.
- Do the security review and real-phone checks of slice 10.
- Backups from before the build: `~/Backups/Rbooking-before-telegram-20261223.tar.gz`,
  `~/Backups/paysso-scanner-before-telegram-20261223.tar.gz`.

### Test site for real Telegram (2026-12-23)
- Kit: `~/Developer/paysso-telegram-test` (outside the repo; holds secrets, never commit). `sh set-token.sh`, then `node start.mjs`.
- Address: Tailscale Funnel on the owner's Mac, online only while the script runs. Own database, made-up events, fake receipts.
- Checked with `--local` only. Tailscale was off, so the public address, webhook and real bot are untested.
- This does not test cPanel (Authorization header) or real receipts.
- Tailscale is on; Funnel awaits the owner's approval. BotFather picture: `telegram-picture.png` in the kit folder. Token and /newapp still to do.

### Server packages (2026-12-23)
- package-lock.json updated within the allowed ranges (mongoose 8.24.15, axios 1.23.0, multer 2.5.0, proxy-addr 2.0.8 and others).
  All 81 test files pass. Old lock: `~/Backups/Rbooking-Server-package-lock-before-20261223.json`.
- Left: the mongodb driver advisories need mongoose 9 (major). The critical one concerns `mongodb+srv://` addresses: check production's.
- `--test-force-exit` can drop the last results, so pass totals vary between runs; judge by failures, or run without it.
- Client packages also have advisories, mostly build tools; not updated.

## Real bot check (2026-12-23)
- The test site runs with the real @PayssoEtBot at https://paysso-test.tail913c1d.ts.net/telegram.html (only while `start.mjs` runs). The Mac was renamed `paysso-test` in Tailscale. The webhook and the "Open Paysso" menu button are set by the script.
- `check-bot.mjs` (what Telegram has on file) and `check-flow.mjs` (sign-in, purchase, connect, scan) in the test kit both pass.
- Slow connections to Telegram from the Mac came from the test kit's own scripts (Node's 250 ms limit). The server is not affected: `config/googleAuth.js` already switches that limit off.
- Still needed: `/newapp` with short name `app`. Until then `t.me/PayssoEtBot/app` links and the buttons in bot messages do not open the app.
- Not yet tested: a real phone, its camera, delivery of bot messages, real receipts.
- First real phone (Android) opened the app and signed in, but the first load took minutes. The server answered in about 12 ms; the wait was the route phone -> Tailscale relay -> home internet (3 to 11 s a file, and no answer for a while after a restart). `telegram.html` now shows "Loading" at once instead of a blank page. Measure the load time again on real hosting before launch.
- Hosted test copy: `sh ~/Developer/paysso-telegram-test/make-zip.sh` builds `paysso-test-cpanel.zip` (no secrets inside) for a separate cPanel Node.js app. Startup file `start.cjs`; settings NEW_MONGO (database name must contain "test"), TELEGRAM_BOT_TOKEN, SITE_ADDRESS, TEST_PASSWORD. `/test-status` shows whether it works. Checked locally from the unpacked zip, not yet on cPanel. The Mac site and the hosted one share the bot: whichever starts last gets it.
- 2026-12-23: the hosted test copy runs at https://tgtest.paysso.et (cPanel app `paysso-test`); the bot points to it and the Mac version is off. Buyer flow passed there. NEW_MONGO first pointed at an old copy of Paysso data (8 older events), not the live database. The demo organizer, buyer, 4 events and one test order were added to that copy; to be moved to an empty database `paysso_telegram_test`.

## Phase 2: organizer in Telegram (2026-12-23)
Built from `05-organizer-in-telegram.md`, in the working tree, not committed or deployed (the hosted test copy does not have it).

- [x] A organizer account without sign-up  - [x] B create, draft, publish  - [x] C edit, postpone, cancel
- [x] D payment accounts  - [x] E "Sold out" style, lists stay on screen while refreshing
- [x] F Paysso approval before the first paid event (server, mini app, admin panel `~/Developer/paysso-scanner`)

### Verified
- Tests: server 659 pass, website and mini app 206, admin panel 56. Client and admin builds pass.
- Local browser, mini app at 375px against a throwaway database: new organizer, field errors, photo shrunk to 1600px,
  adding a Telebirr account from the event form, double tap on Publish (one event), waiting, refused with reason,
  publish again, approved, edit, leave warning, postpone, cancel, dark theme, Amharic.
- Local browser, admin panel: overview alert, waiting list, Telegram label, refuse blocked without a reason, approve.

### Not verified
- Inside real Telegram or on a phone: date and time pickers, photo picking (HEIC), Telegram's confirm and close warning.
- The real picture host (faked), cPanel upload limits, delivery of the approved/refused bot messages.
- "Sold out" row and account import then disconnect were not seen in a browser (the latter is covered by server tests).
- No independent security or code review.

### Differences from the plan
- Refusing a free-to-paid change on an already published event also asks for approval (otherwise it could not be asked).
- AdminProfile also has `approvalEventId`, to show which event is waiting.
- Publishing needs a photo, as on the website.
- One older assertion in `telegramAuth.test.js` said organizers cannot edit events; updated to the new list.

### Known limits
- Revoking approval does not stop paid sales that are already published.
- Telegram saves to one event are serialised within one server process only.
- If the answer to the first create is lost, trying again can leave a second draft.
- Admin organizer table scrolls sideways around 1000px; the State column (with the new labels) starts off screen.

### Phase 2 review by the planning session (2026-12-23)
- Final runs: server 665, mini app and website 206, admin 56, all pass.
- Added in review: paid purchases are refused at checkout while a Telegram-made organizer is not approved (so withdrawing approval
  stops new sales, and no save race can get past it); changes to the organizer's name or phone are audited.
- Fixed in review: details typed while a photo was being prepared were lost; "Publish" is hidden while a paid draft waits for approval.
- The cPanel test package was run on this Mac: organizer journey (`check-organizer.mjs` in the kit) and buyer part all OK.
  The kit stores photos in its own `uploads` folder; production uses Cloudinary.
- The hosted test copy has no admin panel, so approval cannot be given there.
- Still open: independent security review, real phone and Telegram, bot approval message in real Telegram, native Amharic check.

### Design pass (2026-12-23)
- Every mini app page redesigned: `styles.css` rewritten, new `ui/Facts.jsx` and `ui/Item.jsx`, lucide icons, day tiles for events
  without a picture, a ticket-shaped ticket page, switches, grouped actions, "Save draft" beside "Publish".
- No side stripes anywhere (owner's request), also removed from two table rows in `admin/Cards.jsx`.
- "Waiting for approval" now follows one rule (`isWaiting` in `organizer/eventModel.js`) in the list and on the event page.
- Looked at in light, dark, and Amharic at 320px: 22 page states, nothing overflows. Website and mini app tests: 209 pass.

### Paysso theme (2026-12-23, owner's request)
- The mini app no longer takes Telegram's theme colours: always paysso.et's dark background, orange and pill buttons, in light and
  dark Telegram alike. Telegram's own bars are set to the same colours where its version allows.
- Seen in real Telegram Desktop on the hosted copy (previous look): list, event, phone check, tickets, ticket QR, account, Back.
- Fixed: free tickets said "Paid"; the phone error now sits under its box; the kit's zip lacked the camera reader for computers.
- Organizer side checked in real Telegram Desktop on the hosted copy: sign-up, draft, photo upload, publish, two free tickets,
  sales count, cancel, buyer's ticket marked cancelled. Found and fixed: the organizer's page of a cancelled or finished event did not
  say so, and still offered sale messages (`organizer/Sales.jsx`). Not yet uploaded.
- Seen on an iPhone: "Show my tickets" in the bot's chat did nothing, because its t.me/PayssoEtBot/app link needs BotFather's /newapp.
  Buttons in the bot's private messages now open the mini app directly (`openAppButton`, `?open=tickets`). Shared channel posts
  must use the t.me link, so "Share to a channel" still needs /newapp with the short name `app`.
- The hosted test copy has no admin panel: an organizer made in Telegram is approved there with the cPanel setting
  `APPROVE_ORGANIZER_PHONE` and a restart (test kit `hosting/approve.mjs`); the result shows on /test-status.
- Organizer requests (2026-12-23): a failed save scrolls to the first mistake (`focusField` in `ui/Field.jsx`; phones do not scroll
  to a focused date box by themselves), every organizer box has example text, and the Paysso logo goes to the first page, asking
  first when an event is unsaved. Seen in the iPhone simulator (Safari) and in a 375px browser, English and Amharic.
- Bot messages go out as soon as they are queued (`service/telegramSender.service.js`, woken by `onQueued`); before, only once a
  minute. The minute timer stays for reminders and retries. A pause Telegram asks for is kept.

### Going live (2026-12-24)
- `service/telegramSetup.service.js`: at start, the server with `TELEGRAM_API_URL` (its own https address) sets the bot's webhook and
  menu button. Without that setting it leaves the bot alone. A failure is logged as `telegram.connect_failed`.
- Live settings: TELEGRAM_BOT_TOKEN, TELEGRAM_TOKEN_SECRET, TELEGRAM_WEBHOOK_SECRET, TELEGRAM_BOT_USERNAME, TELEGRAM_APP_NAME,
  TELEGRAM_API_URL. CLIENT_URL must be https://paysso.et.
- The website zip now contains `telegram.html`. Zips checked together with page and API on two addresses and a stand-in for Telegram.
- Bot picture set (test kit `set-picture.mjs`). Not done: independent security review, a real payment.

### Time format choice (2026-12-24, owner's request)
- 24-hour or Ethiopian time, for display only: `Client/src/lib/timeFormat.js` (rules, stored per device as `paysso-time`),
  `src/components/TimeFormatSwitch.jsx` (website top bar, organizer form), `telegram/ui/TimeFormat.jsx` (Account, event form).
  Saved values stay "HH:mm", 24 hours. Default 24-hour; AM/PM is no longer shown on event pages.
- Not changed: bot messages (still 7:00 PM), purchase and scan records on the website, the club owner's opening-hours form.

### Security review (2026-12-24)
- Fixed, each with a test in `Server/test/telegramSecurity.test.js`: scan code must be text (was critical, also on the website route);
  a stranger's dropped requests can no longer block an event's saves; a new password ends Telegram access; only the expected role
  gets a Telegram token; an event type sent twice; left-over upload files; save limit (600 per 15 minutes per account).
- Also: receipt links only from ethiotelecom.et (CBE has its own check); local addresses refused by CORS when NODE_ENV is production.
- Open, needs the owner: Telebirr receipts are matched on the receiver's first name and amount, not the number.
- Open, low: connecting and disconnecting lets one account collect more free tickets than the limit.

### Live (2026-12-24)
- Server, website and bot are live; `/newapp` done (`t.me/PayssoEtBot/app`). `CLIENT_URL` must be `https://`, or the server does not connect the bot.
- The Telegram list now shows the cheapest ticket that can still be bought, by the website's own rule (`openTiers` in `src/lib/eventLabels.js`).
- Pasted Google Maps links: `GET /api/events/:eventId/map` reads the event's own link, follows it on Google Maps hosts only (`Server/utils/mapLink.js`, `service/mapPlace.service.js`) and gives the place. `Client/src/lib/eventMap.js` makes the words and the map for the website and Telegram. Needs both zips; without the new server the map uses the written address.
- Christmas decorations (lights, snow, Santa hat) on the website home page and the Telegram event list: `Client/src/components/festive`, `Client/src/lib/festive`. They end by themselves after 2027-01-08 (`season.js`).
