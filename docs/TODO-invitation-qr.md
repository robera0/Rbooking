# Invitation QR — reminder / pending work

## Current state
- Organizer page: `Client/admin/InvitationQr.jsx` (route `events/:eventId/invitation_qr`).
- Generation endpoint: `POST /api/auth/admin/events/:eventId/invitation` → `createInvitation()`
  in `Server/controllers/events.controller.js` (QR generated around lines 252–263).
- QR payload (must stay in sync with the scanner):
  `JSON.stringify({ userTicketId: invitation._id, token: invitation.ticketId })`
  (`QRCode.toDataURL`, 600×600, margin 2).
- Check-in: `GateScanner.jsx` scans that JSON, `PATCH /api/auth/tickets/qr` →
  `scanTicket()` → `checkInInvitation(token, scannerUserId)` (`Server/service/invitation.service.js`).
  The scanner uses `token` (invitation `ticketId`); `userTicketId` is only format validation.
- Poster / logo composition is client-side (`qrWithLogoOrOriginal` in `Client/src/lib/qrLogo.js`,
  layout in `invitationLayout.js`, stored in localStorage).

## Known gap / what is still needed
1. `Server/models/invitation.model.js` has **no `qrCode` field**, so the generated QR is only
   returned in the creation response and is not persisted. Root-level scratch files
   (`invitation-schema-with-qr.js`, `invitation-ready-to-insert*.js`) propose
   `qrCode: { type: String, default: null }` — not yet wired into the live model.
2. Generate/store the QR when invitations are created (or add a regeneration endpoint), keeping
   the payload format above unchanged so existing passes still scan.
3. Consider a GET endpoint to list invitations for an event so an organizer can re-download
   passes after a page reload (today they only live in browser state / manual DB inserts).
4. Add tests in `Server/test/invitation.test.js` asserting `qrCode` is generated and saved;
   currently no test covers it.
