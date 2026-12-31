# Slices: Paysso in Telegram

Build started 2026-12-23 without an answer from @BotSupport, by the owner's decision. Before public launch, check again for an answer and choose the payment mode.

1. **Tracer bullet:** the bot opens the page, the server recognises the person, and the page says hello by name. Feature is off without a bot token.
2. **Browse:** real event list and event page, opened directly from a link, English and Amharic.
3. **Free tickets:** choose, answer the event's form if it has one, get the ticket and its QR code.
4. **Paid tickets:** Telebirr and CBE in the mode Telegram allows, plus the shared phone number.
5. **Messages:** confirmed, cancelled, postponed, day-before reminder.
6. **Connect an account:** buyer (old tickets appear) and organizer.
7. **Organizer sales:** events, totals, sale messages on/off.
8. **Scan at the door.**
9. **Share to a channel** with a Buy button.
10. **Release check:** security review, real phones, admin setting, conversion measurement on website and mini app, deploy notes.

First public release could be slices 1 to 5 plus 10; organizers follow with 6 to 9.

## Before slice 1, from the owner
- Telegram's answer about payments.
- A bot and mini app made in @BotFather. The token goes in the server's environment settings, never in chat or git.
- An HTTPS address to test on (a test subdomain), since Telegram does not open plain local addresses on phones.
- The current uncommitted backend work committed first, so this work starts from a clean point.
