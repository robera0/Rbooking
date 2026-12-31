# Plan: see how people use Paysso, and where they get stuck

Status: PLAN ONLY, 24 Dec 2026. Nothing is built.

## The problem
Today we only record what reaches our server. If someone taps a button that does nothing,
gives up on the payment page or sees a broken screen, we never find out.

## Questions it must answer
1. Of the people who open an event, how many get a ticket, and at which step do the others leave?
2. Where do people tap again and again, or tap something that is not a button?
3. Which errors do people really see, on which page and phone, and did they still buy?
4. Which pages do people leave straight away (bounce rate), and where did they come from?
5. What did this one person do before they asked us for help?
6. Do organizers finish creating an event, and where do they stop?

Success: we can name the step that loses the most buyers, change it, and show that the number improved.

## Recommendation: PostHog, plus an Insights page in our admin panel
| Option | Good | Bad |
|---|---|---|
| **PostHog (EU servers), recommended** | Recordings, click maps, steps, errors in one tool. Free each month: 1M events, 5,000 recordings, 100,000 errors | Data leaves our server. Busy months need limits |
| Microsoft Clarity | Free, no traffic limit, recordings and click maps | Recordings kept about 30 days. Cannot delete one person's data without deleting the whole project |
| Build it all ourselves | Data stays with us | Months of work. Recordings and click maps are hard to do well. Heavy for cPanel |

We do not host PostHog ourselves: it is far too heavy for cPanel.

## What we track
**Buying (website and Telegram app)**
event opened > ticket chosen > order made > payment page seen > account number copied >
receipt sent > receipt accepted or refused (with the reason) > ticket opened.

**Sign in:** page opened, method chosen, worked or failed (reason only, never what was typed).

**Organizers:** started an event, each step finished, published, first sale, first scan.

**Trouble signs, collected automatically**
- Repeated angry taps, and taps on things that do nothing
- Error messages shown, broken screens, slow pages
- The same form sent three times or more
- Going back from the payment page

**Counts:** people on the site now, visitors today / this week / this month, new or returning,
views of each page and event, and how many people pressed each main button.

**Where people click, look and stop (website and Telegram app)**
| What | How we get it | Phone | Computer |
|---|---|---|---|
| Where they click or tap | Click map on top of the real page | yes | yes |
| Where the mouse moves and rests | Mouse movement map | no mouse on a phone | yes |
| How far they scroll | Scroll map: the share of people who reach each part | yes | yes |
| What they look at | Seconds each section stays on screen while the page is open and in use | yes | yes |
| Which field they are in | Field entered, seconds spent, left empty, came back to, last field before leaving | yes | yes |
| Taps that do nothing, angry taps | Collected automatically | yes | yes |

We cannot see people's eyes. Mouse, scroll and time on screen are the closest signs.
For fields we save only the field's name and the time, never what was typed.
Maps are kept apart for phone and computer, because the layouts differ.
Sections are timed by us and sent as one summary when the person leaves the page, not every second.

**General:** pages, time on page, bounce rate, phone type, language, where they came from
(Instagram, a Telegram channel, a referral link), website or Telegram app.

## Privacy rules (built in from day one)
- Never sent: passwords, receipt numbers, phone numbers, emails, names, QR codes, ticket codes.
- In recordings, everything typed is hidden, and so are the ticket, payment and profile pages' private parts.
- Page addresses are cleaned first, because reset links and ticket links contain secrets.
- People are known by our internal user id only. The super admin can open that id in our own panel.
- A short notice on the site and in the Telegram app, a paragraph in the terms, and a way to say no.
- Ethiopia's data protection law (Proclamation 1321/2024) limits sending personal data abroad.
  Explicit consent is one allowed basis. **Ask a local lawyer before recordings go live.**

## Staying inside the free amount
Our log showed roughly 500 to 1,400 loads of the home page's featured list a day in the last five days
(one visitor can cause several). So:
- Record only visits that reach payment or hit trouble, plus a small sample of the rest.
- Named steps are counted one by one. Taps and mouse movement go only into the maps.
- Before step 2, check on PostHog's pricing page whether map data counts towards the free amount.
- Set the spending limit to zero. If we go over, tracking pauses; the website is not affected.

## The Insights page (scanner.paysso.et, super admin only)
1. **Today:** people on the site now, visitors, bounce rate, orders, tickets, errors people saw. Each compared with last week.
2. **Buying steps:** how many people reach each step, website next to Telegram app.
3. **Trouble list:** the worst problems first, by how many people were hit. Each links to recordings.
4. **Pages:** views, bounce rate, time, how far people scroll, the most and least pressed buttons,
   the sections people skip, and a link to the click and mouse maps.
   **Forms:** the field where most people stop, for sign up, buying and creating an event.
5. **On a user or order page:** "What they did", next to the server timeline we already have.

Order and ticket numbers come from our database, not from tracking, so money figures are always exact.

## How it connects
- Website and Telegram app: one small shared file, `track(name, details)`, with a fixed list of allowed
  names and details. Anything not on the list is dropped, so private data cannot slip in by mistake.
- It loads after the page is ready, so pages do not get slower. If it is blocked, nothing breaks.
- Browser errors carry our server's request id, so one click goes from an error to the matching log line.
- Server: reads the summaries with a read-only key kept in `.env`, and keeps them in memory for some minutes.
  No new database tables, no Redis.
- The admin panel itself is not recorded, because it shows other people's details.

## Build order (each step can go live alone)
| Step | What you get |
|---|---|
| 1 | Visitor counts, page visits, button counts and buying steps, website and Telegram app |
| 2 | Click, mouse and scroll maps, time on each section, field focus, angry and dead taps |
| 3 | Errors people see, linked to our log |
| 4 | Insights page in the admin panel |
| 5 | Screen recordings, after the lawyer's answer |
| 6 | Organizer steps, "What they did" on user pages, weekly summary in Telegram |

The notice and the way to say no go live with step 1.

After two full weeks of data we pick the worst step, redesign only that, and compare.

## Tests
- Private data test: fill every form with fake data, and check that none of it is in what gets sent.
- Map test: tap known places on a phone and a computer, and check the map shows them there.
- Focus test: fill a form, and check that times are right and no typed text is sent.
- Each step is sent once, not twice. Saying no sends nothing.
- With PostHog blocked or down, buying a ticket still works.
- Only a super admin can open the Insights page.
- Page speed is measured before and after.

## Needed from the owner
1. Yes to PostHog on EU servers (or choose Clarity).
2. Create the PostHog account. The owner makes it and keeps the password.
3. Yes to the notice, and the lawyer's answer before step 5.

## Least certain
- How many visitors we really have: we only count requests today. Step 1 answers this, and then we set the sample size.
- PostHog's exact limits and how long recordings are kept can change: check its pricing page when signing up.
- Whether PostHog's recordings work smoothly inside Telegram on older phones: test on real phones first.
