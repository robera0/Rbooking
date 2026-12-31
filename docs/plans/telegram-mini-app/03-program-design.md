# Program Design: Paysso in Telegram

## Files
Server, new:
- `models/telegramAccount.model.js`, `models/telegramMessage.model.js`
- `utils/telegramInitData.js` — signature and age check, no database
- `utils/telegramScope.js` — which routes a Telegram token may call
- `utils/telegramText.js` — message wording, English and Amharic
- `service/telegramToken.js` — sign and check Telegram tokens with their own secret
- `service/telegramApi.service.js` — the only file that talks to Telegram
- `service/telegramAccount.service.js` — find/create, connect, disconnect, move orders
- `service/telegramOutbox.service.js` — queue and send
- `service/telegramNotify.service.js` — turns "order paid", "postponed" and so on into queued messages
- `service/telegramShare.service.js` — channel post
- `controllers/telegram.controller.js`, `routes/telegram.routes.js`

Server, changed:
- `middlewares/authenticateToken.js` — accept a Telegram bearer token
- `utils/logger.js` — hide `initData`; `middlewares/requestLog.js` — no webhook bodies
- `utils/sendEmail.js` — skip `.invalid` addresses
- `controllers/ticket.controller.js` (free purchase, verify), `service/manualPayment.service.js`,
  `service/eventCancellation.service.js`, `controllers/events.controller.js` (postpone) — one notify call each
- `service/platformLimits.service.js` and its admin screen — `telegramPayment`
- `app.js` — mount routes, limiters, add the outbox to the minute job

Website, new (`Client/telegram/`): `main.jsx`, `App.jsx`, `api.js`, `tg.js` (the only file touching Telegram's script),
`buyer/{EventList,EventPage,Pay,Tickets,TicketView}.jsx`, `organizer/{Connect,Events,Sales,Scan}.jsx`, `Account.jsx`, plus `Client/telegram.html`.
Changed: `vite.config.js` (second page), `src/i18n/am/telegram.js`.

## Types & signatures
```js
// utils/telegramInitData.js
checkInitData(initData: string, botToken: string, now = Date.now(), maxAgeMs = 3_600_000)
  : { ok: true, user: { id, firstName, lastName?, language, canMessage }, startParam?: string }
  | { ok: false, reason: "missing" | "bad_signature" | "expired" }

// service/telegramToken.js
type Slot = "buyer" | "organizer"
signTelegramToken({ userId, role, telegramId, slot }): string          // 12h
readTelegramToken(token): { id, role, telegramId, slot } | null

// utils/telegramScope.js
telegramMayCall(slot: Slot, method: string, path: string): boolean

// service/telegramAccount.service.js
findOrCreateBuyer(tgUser): Promise<TelegramAccount>
connectAccount(telegramId, slot, { email, password }): Promise<TelegramAccount>  // AppError 401, 403, 409
disconnect(telegramId, slot): Promise<void>
moveOrders(fromUserId, toUserId): Promise<number>                      // safe to run twice

// service/telegramApi.service.js
callTelegram(method, body): Promise<{ ok: true, result } | { ok: false, code, retryAfter?, blocked }>

// service/telegramOutbox.service.js
queueMessage({ telegramId, kind, dedupeKey, payload, sendAfter? }): Promise<boolean>  // false = already queued
sendDueMessages(now = new Date(), limit = 500): Promise<{ sent, failed }>

// service/telegramNotify.service.js — none of these ever throw
orderPaid(orderId) ; eventPostponed(event) ; eventCancelled(event, userIds) ; queueReminders(now)
```

## Call stack
- Open: `App` → `tg.initData` → `POST /session` → `checkInitData` → `findOrCreateBuyer` → `signTelegramToken`
- Any request: `authenticateTokenMiddleware` → `readTelegramToken` → `telegramMayCall` → `accountBlocked` → existing controller
- Paid: `verifyTicket` → order saved → `orderPaid` → `queueMessage` ×2 (buyer, organizers) → response
- Minute job: `sweepExpiredOrders` ; `queueReminders` → `sendDueMessages` → `callTelegram`
- Connect buyer: `connectAccount` → check password and account state → `moveOrders` → point slot at real user → retire temporary user

## Test plan
Sign-in
- good launch data is accepted; a changed field, wrong bot token, missing hash or old date is refused
- the same Telegram person twice gives one account, also when two requests arrive together
- a Telegram token is refused by the Google exchange endpoint and as a website cookie
- a website token is refused as a Telegram bearer token
- an organizer token gets 403 on payment settings, event editing and door sale
- a suspended account is refused at once
- `initData` never appears in a written log line

Accounts
- connecting with a wrong password changes nothing; attempts are limited
- connecting a buyer moves their Telegram orders, once, even if run twice
- a buyer account cannot fill the organizer slot, nor the reverse
- no email is attempted to an `.invalid` address
- a shared contact belonging to someone else is ignored

Buying and scanning
- purchase, verify and tickets give the same results as through the website
- an organizer scanning another organizer's ticket is refused; cancelled and passed events are refused
- `website` mode hides the in-app payment step, and the server refuses in-app verify

Messages
- paid by receipt, for free and by hand each queue exactly one confirmation
- verify succeeds when queueing fails
- postponing queues one message per holder; saving again without a date change queues none
- reminder skipped for cancelled events, unset dates and refunded orders
- "slow down" delays; "blocked" stops messages for that person; two workers never send the same message
- a webhook call without the secret header is refused

Website: route reading from `startapp`, message formatting, Amharic keys complete.
By hand on real phones: iPhone, Android, Telegram Desktop and web: open, buy, scan, share.

## Least confident decisions
1. The placeholder email. The clean fix is an optional email, but that changes a unique index on the live database and code in many places.
2. Moving orders when an existing buyer connects. Any new collection that stores a userId must be added to `moveOrders`.
3. Channel posts use Telegram's prepared-message sharing. Check it on real devices early; the fallback is a plain share link.
4. The QR popup may not exist on desktop. Fallback: the camera reader the website uses.
5. Reminders depend on cPanel keeping the server awake.
6. A 12-hour token covers a long door shift, but a lost unlocked phone can scan until it ends. Disconnecting stops it at once,
   so the middleware must check the slot still points to that user.
