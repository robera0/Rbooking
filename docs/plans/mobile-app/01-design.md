# Paysso mobile app: decisions and design

Date: 2026-12-25. The owner left the stack and design to us. See `design.png`.

## Stack
One app for iPhone and Android: Capacitor 8 around a phone-first React app. Reason: the Telegram app's buying, receipt,
event form and scan code is already tested, and stays one copy. Not a wrapper of paysso.et: the screens ship inside the app.
Build with Node 22 (`/opt/homebrew/opt/node@22/bin`). iOS uses Swift packages, no CocoaPods.

## Folders
- `Client/app.html`, `Client/app/` app screens and styles. `Client/vite.app.config.js` builds them to `Mobile/www`.
  The website build must not contain them.
- `Mobile/` native projects: `package.json`, `capacitor.config.json`, `ios/`, `android/`, `www/` (built, git-ignored).
- Organizer screens and libs are imported from `Client/telegram`. The app build resolves its `tg.js` to `app/platform.js` and
  `api.js` to `app/api.js` (same exports). No copies. A Telegram-only word on a shared screen becomes a small prop or helper.

## Identity
- App id `et.paysso.app`, name Paysso. Web origin inside the app: `https://app.paysso.et` (Android) and
  `capacitor://app.paysso.et` (iOS), via `server.hostname`. Those two exact origins are allowed by CORS; localhost is not.

## Server: `/api/app`
- `POST /login` {email, password, slot: "buyer"|"organizer"} -> {success, token, me}. Same limiter, checks and wording as
  website login. Buyer slot: role user. Organizer slot: role admin. super_admin and other roles are refused.
- `POST /register` {fullname, email, password} -> as login. `POST /register-organizer` {organizationName, phone, firstName,
  lastName, email, password}. Payment account is added later in the app, as in Telegram; approval rules are unchanged.
- `GET /me`, `PATCH /me` (language, phone), `POST /logout` (this token only), `DELETE /me` {password}.
- `GET|PATCH /organizer`, `PUT /organizer/payment`: same services as Telegram's.
- Token: `app_` + 32 random bytes (base64url). Only its SHA-256 is stored, in `AppSession`
  {tokenHash unique, userId, slot, createdAt, lastUsedAt, expiresAt (TTL index)}. 90 days, extended by use at most once a day.
  At most 10 per user and slot. No new `.env` setting.
- `authenticateTokenMiddleware`: a bearer starting `app_` goes to `authenticateApp`, other bearers to Telegram as today. A bad
  bearer fails, never falls back to a cookie. Suspended accounts are refused on every request.
- Allow-list like `telegramScope.js`; anything unlisted is 403. An app token must never reach super admin routes.
- Password reset or change, suspension and account deletion remove the user's app sessions.
- The token is never logged.

## Deleting an account (Apple requires it)
- Needs the password. Buyer: name, email, phone and password are replaced so nobody can sign in, sessions and refresh tokens
  removed, wishlist and visit records removed. Orders stay for the organizer's accounts, with the buyer's contact details
  removed. Refused with a plain sentence while a paid ticket for a coming event exists, unless `confirmTickets: true`.
- Organizer: refused while they have a coming event with sold tickets. Otherwise as above, and their coming events are unpublished.

## Screens
Buyer tabs: Events, Tickets, Account. Browsing needs no account; Buy opens sign in / create account, then continues.
- Events: logo and search; a 7-day strip (white block = chosen day, dot = has events, days without events are dim); posters of the
  chosen day in a sideways rail (4:5, 262 px wide); then "Coming up" as a listing with the day number on the left. Starts on the first day with events.
- Event: whole poster (never words over it), title, date | place, ticket rows with - n +, bar with total left and button right.
- Pay: amount and account number large with copy, then receipt. Same logic as `telegram/buyer/Pay.jsx`.
- Ticket: white paper ticket with poster, notches, dashed line, QR on white. Screen brightness and awake where possible.
- Tickets: paper tickets overlapping like a wallet, then Past events as a listing.
- Paid tickets are saved on the phone and open with no internet, with a line saying when they were saved. Removed at sign-out.
- Account: name, language, time format, organizer sign in / create, visit counting, terms, delete account, sign out.
Organizer tabs: Events, Scan, Account. Sales screen as in `design.png`; the rest are the shared screens in the app's style.

## Look
- #121417 page, #1C1F22 bars, #26292D lines and quiet buttons, #F4F4F5 paper, #9CA3AF second text, #5EC750 success.
- #FF7A00 only for the one main action, selected tab icon, dots and sales bars.
- Onest shipped inside the app (no request to Google). Amharic: system font. Sizes 13.5 to 33; weights 400, 600, 700.
- Rows with thin lines, not cards in cards. Posters corners 10, buttons 14, ticket 14. Touch areas at least 44 px.
- No gradients on text, glass, glow, emoji, uppercase spaced labels, or icon in a tinted square. No filler sentences.
- Screens slide in and out 250 ms, swipe from the left edge or Android back goes back; none of it with reduced motion.
- Safe areas, 320 px width, large system text, long Amharic names and events without a poster must all work.

## Native parts
Camera scan, haptics, share sheet, in-app browser, status bar, splash, keyboard, network, Android back button.
Token in Keychain / Keystore, never localStorage.

## Not in the first version
- Google sign-in: Apple then also demands Sign in with Apple, which needs the paid Apple account. People who joined with Google set a password with "Forgot password".
- Push messages: need the Apple account and a Firebase project.
- Links from paysso.et opening the app: needs the Apple team id. Clubs.
