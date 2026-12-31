# Architecture: Paysso in Telegram

## Fit
- **Backend** (`Server`): one new route group, `/api/telegram`. Every ticket, payment, seat and scan rule stays where it is.
  The mini app calls the endpoints the website calls, so the two can never disagree.
- **Website** (`Client`): a second, small page built from the same project (`telegram.html`, served at `paysso.et/telegram.html`).
  It reuses `src/lib` (checkout, phone, dates, postponed, registration form) and the Amharic dictionaries, but none of the website's pages.
  The origin is already allowed by the API, and `.htaccess` already serves real files before the website fallback.
- **Admin panel**: one new setting (payment mode) and Telegram failures in the existing logs.
- No Redis. The message queue is a MongoDB collection worked by the existing once-a-minute job.

## Sign-in
1. Telegram opens the page with signed launch data (`initData`).
2. The page posts it to `/api/telegram/session`. The server checks the signature with the bot token and refuses data older than 1 hour.
3. The server finds or creates the buyer, and returns a 12-hour token kept in memory only. No cookies: they can be blocked in Telegram's web version.
4. When the token ends, the app asks the person to reopen it.

Security rules:
- Telegram tokens are signed with their **own secret**. With the shared one, a Telegram token could be exchanged at
  `/api/auth/google/exchange` for a full website session.
- They only work on a fixed list of routes. An organizer's Telegram token cannot change payment accounts, prices or events.
- `authenticateTokenMiddleware` still checks suspended and banned accounts on every request.
- `initData` is added to the log filter (today's filter would write it to the logs), and webhook bodies are not logged.
- The webhook is accepted only with Telegram's secret header.
- Connecting an account uses the same limiter as website login.

## Accounts
- One Telegram person has two separate slots: a **buyer** account and, once connected, an **organizer** account.
- A new buyer gets a normal user. Email is required and unique in the database, so they get `tg-<id>@telegram.invalid`.
  `.invalid` can never receive mail; `sendEmail` skips it and screens show "Telegram" instead.
- Connecting an existing buyer account moves orders already made in Telegram onto it, then retires the temporary user.
- An organizer account may be connected by several Telegram people (partners, door staff); each can be disconnected.
- People who joined with Google have no password. They use "Forgot password" to set one, then connect.
- Never linked by phone number: Paysso phone numbers are unverified.

## Endpoints
New:
- `POST /api/telegram/session` — launch data in, token out (`as`: buyer or organizer)
- `GET /api/telegram/me` — name, language, phone, connected accounts, message settings
- `PATCH /api/telegram/me` — language, sale messages on/off
- `POST /api/telegram/connect` — email and password, connects a buyer or organizer account
- `DELETE /api/telegram/connect/:slot` — disconnect
- `POST /api/telegram/events/:eventId/share` — organizer only, prepares the channel post
- `POST /api/telegram/checkout-link` — only for the "pay on website" mode
- `POST /api/telegram/webhook` — messages from Telegram (start, shared phone, blocked bot)

Reused unchanged: `GET /api/events`, `/api/events/:id`, `/api/config`, `POST /api/auth/ticket/:id/purchase`,
`POST /api/auth/ticket/:id/verify`, `GET /api/auth/tickets_home[/:id[/seats]]`, `PATCH /api/auth/tickets/qr`,
`GET /api/auth/admin/events`, and the sales endpoints behind the organizer's event sales page.

## Data
- `TelegramAccount`: telegramId (unique), userId, organizerUserId, name, language, phone, canMessage, notifySales.
  Read by telegramId on every sign-in; by userId / organizerUserId when sending messages (both indexed).
- `TelegramMessage` (outbox): telegramId, kind, dedupeKey (unique), payload, sendAfter, status, attempts.
  Read by status + sendAfter each minute. Deleted automatically after 30 days.
- No change to existing collections, so no migration on production.

## Flow: buying from a channel
Buy button → `t.me/<bot>/<app>?startapp=e_<eventId>` → session → event page → purchase (seats held) → pay → verify receipt
→ order paid → message queued → ticket shown → bot sends "confirmed".

## Messages
| Message | Sent when |
|---|---|
| Ticket confirmed | order becomes paid: receipt check, free ticket, or approved by hand |
| Reminder | 24 hours before the start; skipped if bought later than that or the date is not set |
| Postponed | the saved date changes to postponed, or to another new date |
| Cancelled | in `cancelEventSales`, next to the email |
| Ticket sold | to connected organizers with sale messages on |

At most 25 a second. Waits when Telegram says to slow down, retries 5 times, and stops for people who blocked the bot.
A failed message never fails a purchase.

## Payment: the part that depends on Telegram's answer
One admin setting, `telegramPayment`:
- `in_app` — pay and paste the receipt inside Telegram (as in the mockups).
- `website` — seats are held in Telegram, then the buyer is signed in on paysso.et to pay. The ticket still appears in Telegram.
- `off` — paid events link to the website; free tickets still work.

Answer "direct transfer is fine": `in_app`. "Not allowed inside the app": `website`, if they accept that.
"Tickets must use Stars": stop and re-decide with the owner. Stars would not pay the organizer in Birr.

## External
- Telegram Bot API. Env vars: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `TELEGRAM_TOKEN_SECRET`,
  `TELEGRAM_BOT_USERNAME`, `TELEGRAM_APP_NAME`. With no bot token the feature is off and the server starts normally.
- BotFather setup by the owner: create bot, create the mini app, turn on inline mode (needed for channel posts).
- cPanel may put an idle Node app to sleep, which would delay reminders. A monitor calling `/api/ready` every 5 minutes keeps it awake.
