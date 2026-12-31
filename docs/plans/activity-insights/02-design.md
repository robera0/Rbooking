# Design: Insights (approved by the owner 24 Dec 2026, decisions delegated)

Change from 01-plan: Paysso collects its own data (own server, own MongoDB). PostHog is optional, for screen
recordings only, off by default. Reasons: works right after an upload with no account, no monthly limit, data is
not sent abroad, and orders can be joined so money is shown per channel.

## Hard rules
1. NEVER store or send: passwords, typed values, receipt numbers/links, phone numbers, emails, names, QR/ticket codes, tokens,
   raw query strings, IP addresses. Client cleans first; the server cleans AGAIN and drops anything not on the allowlist.
2. userId is set by the server from a verified token (cookie accessToken, or the Telegram bearer). Never read from the body.
3. Tracking may never break or slow the site: everything in try/catch, loaded after first paint, sent with sendBeacon
   (fetch keepalive as fallback), silent on failure. Buying must work with the collector blocked or answering 500.
4. No new npm packages. No Redis. Files <= 400 lines, functions < 50 lines, no mutation of inputs, comments short and plain.
5. Super admins and admin panel visits are not counted (role super_admin -> dropped). Bots by user agent are dropped.
6. Time zone for days and hours: Africa/Addis_Ababa (UTC+3, no daylight saving).

## Server (Rbooking/Server)
models/insightVisit.model.js      one document per visit (30 min of quiet ends a visit)
  visitId (unique, uuid), visitorId, surface web|telegram, userId?, role?, startedAt, lastAt, day, hour, isNew,
  entry, exit, pages (count), activeMs, bounced (one page AND < 10 s active AND no step), device{type phone|tablet|computer, os, browser,
  screen (width rounded to 50), language, connection}, source{channel, referrer (host only), utmSource, utmMedium, utmCampaign, ref},
  steps {name: Date of first time}, events [event ids seen, max 30], orders [order ids, max 10],
  trouble {rage, dead, errors, retries}, timeline [{at, kind, page, name, detail}] max 300, recordingUrl?
  Indexes: visitId unique; startedAt; userId+startedAt; orders; TTL on startedAt (180 days).
models/insightCount.model.js      daily counters, kept for good. _id = [day,surface,device,kind,page,key].join("|")
  fields day,surface,device,kind,page,key,n,ms,extra n2. Kinds: view, button, step, section(ms, n=seen), field(ms, n=entered,
  n2=left empty), fieldLast(n), search, searchEmpty, vital (n, ms=sum; keys LCP/INP/CLSx1000/TTFB + n2 = poor), event (views per event id),
  exit, share, filter, language.
models/insightMap.model.js        _id = [day,surface,device,page,kind].join("|"), kind click|dead|rage|move|scroll,
  cells {"x_y": n}: x 0..39 (page width / 40), y = floor(px/20) 0..599. scroll: "0_y" y = tenth of page 0..10. height (max page height seen), n.
models/insightIssue.model.js      fingerprint unique; kind js|request|message|route; text (cleaned, 200), page, where, status, count, visitors
  (approx: unique visits, $addToSet capped 200), first, last, lastRequestId, devices, state open|fixed, fixedAt (reopens if it comes back), stack (cleaned, 1500).
utils/insightClean.js             pure: cleanText (removes emails, 5+ digit runs, long tokens, urls' query), cleanPath, isBot, allowlists.
service/insightCollect.service.js pure-ish parse(batch) -> {visit patch, counts, maps, issues}; caps per batch: 200 items, 48 kB.
service/insightBuffer.service.js  merges in memory and writes with bulkWrite every 10 s or at 500 changes; flush() on shutdown.
  Buffer capped (drop oldest maps first) so memory cannot grow; failure to write is logged once a minute, never thrown.
service/insightReport.service.js (+ insightAudience / insightFindings files as needed)
controllers + routes/insight.routes.js
  POST /api/insights/collect   text/plain JSON (so no preflight). express.text limit 48kb on this route only. Always 204
       (also for bad input, but nothing stored). Rate limit 600/min/IP (many phones share one address in Ethiopia), 40/min/visit.
       Add this path to the request log SKIP. Optional auth: a bad or missing token = anonymous.
  POST /api/insights/forget    {visitorId}: deletes that visitor's visits. 204. rate limited.
  GET  /api/config             also returns insights: {on, ask, recordings:{key, host}|null}
  Super admin (existing router, same guards), all take from,to (YYYY-MM-DD, default last 7 days, max 366 days), surface, device:
  GET /insights/summary    now (visits active in 5 min), visitors, visits, new/returning, views, bounce %, avg active time, orders, paid orders,
                           tickets, revenue (from UserTicket, the true numbers), conversion, issues; each with the previous equal period; series per day.
  GET /insights/funnel     steps with visits reaching each, % of previous, split by surface and device; and for sign-in, sign-up, organizer create.
                           Refused receipts by reason.
  GET /insights/sources    per channel / campaign / referrer / ref code: visits, event views, orders started, paid orders, revenue, conversion, bounce.
  GET /insights/pages      page: views, visitors-ish, bounce as entry, exits, avg active, scroll half %, dead, rage, LCP.
  GET /insights/page?path= maps (merged cells), sections in page order, buttons, fields, height, samplePath (a real public path to show).
  GET /insights/events     per event: views, visits, orders started, paid, revenue, view->paid %, shares, saves.
  GET /insights/searches   terms, times, no-result times.
  GET /insights/audience   device, os, browser, language, connection, new/returning, weekday x hour visit grid and paid order grid, speed by connection.
  GET /insights/issues, PATCH /insights/issues/:id {state}
  GET /insights/visits     newest first, filters: trouble, step reached but not paid, userId, page; paged 25.
  GET /insights/visits/:visitId  with timeline.
  GET /insights/findings   plain sentences made from the numbers by fixed rules, worst first, each {level, title, why, link}. Never below a minimum
                           sample (30 visits) -> says "not enough data yet".
  GET /insights/export?table=  CSV (daily|sources|events|pages|searches), cells starting with = + - @ are escaped.
  GET|PATCH /insights/settings  {on, ask, keepVisits?, recordings:{on,key,host}} in PlatformSetting.insights; audited; host must be
                           https://eu.i.posthog.com or https://us.i.posthog.com; key ^phc_[A-Za-z0-9]{20,80}$.
CORS: expose X-Request-Id so browser errors can carry it.

## Tracker (Rbooking/Client/src/insights/, used by website and telegram)
start.js {surface, api}; track.js: track(name, details) -> no-op until started, queues before (max 50).
names.js allowlist shared shape with the server (server has its own copy; a test compares both files).
Steps: event_view{eventId}, tier_pick, order_start, order_made{orderId}, pay_view, pay_copy, receipt_send, receipt_ok, receipt_refused{reason code},
  ticket_view, signin_view, signin_try{method}, signin_ok, signin_fail{reason code}, signup_view, signup_try, signup_ok, signup_fail,
  org_create_start, org_create_step{step}, org_published, org_scan, share{how}, save, search{term,results}, filter{name}, language{to}, map_open, contact.
pages.js   path -> template ("/events/:eventId"); unknown -> "/other". Telegram: "tg:/event" etc from route name.
clicks.js  click/dead/rage. Dead = nothing changed (no DOM mutation, navigation, scroll, focus, request) within 1 s on an element that looks pressable
           or an image/card. Rage = 3 clicks within 1 s inside 30 px. Label = data-track, else aria-label, else button/link text cleaned (40 chars).
           Inside [data-private] only the tag name is kept.
moves.js   mouse only (pointerType mouse), sample every 250 ms, cell counts only.
sections.js IntersectionObserver >= 50 % (or filling half the screen) while the page is visible and used in the last 30 s; [data-section="name"].
fields.js  name attribute only, ms, left empty yes/no, last field before leaving without submit.
scroll.js, vitals.js (LCP, INP, CLS, TTFB via PerformanceObserver), errors.js (window error, unhandledrejection, route error, failed requests,
  error toasts shown), source.js (utm, referrer -> channel: telegram, instagram, facebook, tiktok, google, x, whatsapp, direct, other; ref code),
  visit.js (ids; storage blocked -> memory), queue.js (send every 15 s, on hidden, at 100 items), consent.jsx, recordings.js.
Consent: ask=false -> small notice, not blocking anything ("We count clicks and visits to make Paysso better. We never see what you type." OK / No thanks).
  ask=true -> nothing is collected until OK. "No thanks" -> stop, delete via /forget, remember. Browser Do Not Track or Global Privacy Control = No.
  Later change: a line on the account/settings page and footer of terms, website and Telegram. English and Amharic (use tx and the i18n files).
  Embedded in a frame, or ?insights=off -> tracker does not start and the notice is not shown.
Recordings: only when settings have a key AND the person pressed OK to a separate line about screen recordings. Inputs and all text on private pages
  masked; login, sign up, pay, ticket and admin pages never recorded.
Add data-section on home, event page, events list, pay page and telegram event page; data-track on the main buttons; data-private on name, ticket and pay blocks.

## Admin (paysso-scanner/src/features/insights/)
/insights with tabs: Overview (findings first, numbers with change, chart), Buying steps, Where people come from, Pages (table -> page detail),
Events, Audience, Problems, Visits, Settings. Nav item "Insights" under Home. Period picker (7/30/90 days, custom), website/Telegram/both, phone/computer.
Page detail: the real page in a sandboxed iframe (`?insights=off`, public pages only, width 390 or 1280, scaled) with a canvas map on top;
switch click / dead / angry / mouse / scroll; next to it sections, buttons, fields. Private or Telegram pages: map on a plain sheet.
User page and order page: "What they did" panel (visits and timeline).
Same components, colours and wording style as the existing panel. Plain words. Empty, loading and error states everywhere. Works at 375 px.

## Tests (write first)
Server: cleaning (every kind of private data), allowlist, forged userId ignored, super admin and bots dropped, caps, buffer merge and flush, TTL index,
funnel/sources/revenue arithmetic with seeded orders, route guards (401/403 for others), CSV escaping, forget, settings validation, config output.
Client: pages, cleaning, source channels, rage/dead rules, queue, consent rules, names file equals server's.
Scanner: numbers/format helpers, heat drawing maths, findings display.
E2E (Playwright, local server + fake database): click known places -> map shows them; fill forms with fake secrets -> none in any request or in the database;
collector blocked -> buying still works; No thanks -> nothing sent.
