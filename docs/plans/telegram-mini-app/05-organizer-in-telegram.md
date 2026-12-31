# Phase 2: no sign-up for anyone, and organizers run events from Telegram

Requested by the owner 2026-12-23. Replaces these phase 1 decisions: "creating or editing events is website only" and
"organizers must connect an existing account". Earlier advance approval covers this plan.

## Product
- Nobody signs up. Telegram already says who the person is.
- Buyers: already true. The owner does NOT want extra wording about it: leave the buyer screens' text as it is.
- Organizers: Account > "Organize events" asks for an organizer name and phone, once. Then they are on their events page.
- Create an event: type, name, photo, start/end, venue, description, tickets. Save draft or publish.
- Edit an event, publish a draft, postpone, cancel.
- Payment accounts (Telebirr, CBE). Asked for only when tickets cost money.
- Import an existing Paysso organizer account by signing in, as today.
- Still website only: extras, referral codes, door sale, clubs, invitations, registration-form builder, music, amenities.

## Accounts
- An organizer made in Telegram is a normal User (role admin) + AdminProfile, SEPARATE from the person's buyer user.
  Email `tg-org-<telegramId>@telegram.invalid`, unusable password. Unverified, like every new organizer on the website.
- `TelegramAccount.ownOrganizerId` remembers it. `organizerUserId` stays "the organizer in use".
- Importing sets organizerUserId to the imported account. ownOrganizerId is kept. Nothing is moved or merged: moving events
  would change which payment account a waiting buyer's receipt is checked against.
- Disconnecting an imported account goes back to ownOrganizerId, or to none. The account made in Telegram cannot be disconnected.
- Sale messages go to people whose organizerUserId OR ownOrganizerId is the event's organizer (once per person).

## Endpoints
New, under /api/telegram:
- POST /organizer (buyer token): { organizationName, phone } -> same answer as /session. Repeat or racing calls give ONE organizer.
  If ownOrganizerId exists it is just switched to.
- GET /organizer, PATCH /organizer (organizer token): name, phone, madeInTelegram, cbeEnabled, payment accounts.
- PUT /organizer/payment (organizer token): only when the organizer was made in Telegram (else 403, "change it on paysso.et"),
  because several people such as door staff can be connected to an imported account. Same validation, audit and cache clearing
  as PUT /api/auth/admin/settings: extract the shared part into a service, both use it.
Existing, added to the Telegram list for the organizer slot: POST /api/auth/admin/addEvents, PATCH /api/auth/admin/events/:id.
PATCH /organizer for name/phone: also only for madeInTelegram.

## Rules
- Paid tickets cannot be published from Telegram without an account a buyer can pay into (hasPayableAccount). Server and page.
- An event published from Telegram needs at least one active ticket. Server and page.
- Uploads: images only, 10 files, 10 MB each. Applies to the shared `upload` (website too) with a clear 400 message.
- PATCH replaces whole fields: always send existingPictures; send back existing links/dates fields that are not on the form;
  send every ticket with its ticketId; never send fields the app does not show (policies, amenities, artist...).
- Save order: POST a draft, then PATCH with tickets (priceRanges) and status. A retry reuses the draft id; two taps make one event.

## Slices
A. Organizer accounts (server + screen)   B. Create, save draft, publish   C. Edit, postpone, cancel
D. Payment accounts   E. "Sold out" style, keep the event list on screen while it refreshes

## Approval before the first paid event (owner decision, 2026-12-23)
- An organizer MADE IN TELEGRAM needs Paysso's approval (AdminProfile.isVerified) before a paid event can be on sale.
  Free events need none. Imported paysso.et organizers and the website are unaffected.
- "Publish" on a paid event while unapproved: the event stays a saved draft, `AdminProfile.approvalRequestedAt` is set once,
  and the page says Paysso will check the account and send a message here. The events page shows "Waiting for approval".
- Also refused while unapproved: making a ticket paid on an event already published, by any route except the super admin's.
- Approval uses the super admin's existing verify action. Approving sends a bot message: approved, open your draft and publish.
  Refusing sends the reason given. Nothing is published automatically.
- Payment accounts may be added before approval. Changing them AFTER approval keeps the approval but is audited.
- The admin panel shows organizers waiting for approval, oldest first, with the event waiting and a badge count.
