# Product: Paysso in Telegram

## Problem
Buyers: "I saw the event in a Telegram channel. The link opened a website, asked me to log in, and I gave up.
Later I couldn't find my ticket at the door."

Organizers: "I promote my events in Telegram, but to see sales or scan tickets I have to leave it and log in to a website on my phone."

## Success metric
Of people who open an event inside Telegram, the share who end up with a confirmed ticket.
Proposed target: twice the website's rate on phones within 60 days of launch.
We need to record the website's rate first; it is not measured today.

## Announcement — the blog post before the feature
Paysso now works inside Telegram. Tap an event in any channel and buy your ticket without creating a password.
Pay with Telebirr or CBE as usual, and your ticket is waiting in the chat when you reach the door.
Organizers can post an event to their channel with a Buy button, watch sales come in and scan tickets, all from Telegram.
Already have a Paysso account? Connect it once and your tickets and events are there.

## What the first version does
Buyers:
- Browse and search events, or land directly on one from a channel post.
- Enter with their Telegram identity, no password. Share a phone number only when buying.
- Pay by Telebirr or CBE and paste the receipt, as on the website.
- See the ticket QR code, and get chat messages: ticket confirmed, day-before reminder, event postponed or cancelled.

Organizers:
- Connect their existing Paysso organizer account once, by signing in.
- See tickets sold, money and check-ins per event.
- Share an event to a channel or group with a Buy button.
- Scan tickets at the door, with the same rules as today (used, cancelled and passed tickets are refused).
- Get a chat message when a ticket sells, and turn it off.

## Not in the first version
Creating or editing events, clubs, extras, door sale, payment accounts, organizer sign-up, the platform admin panel.
Organizers use the website for these; the mini app links to it.

## Decisions to confirm
1. One bot for both sides. Organizers see an extra "Organizer" switch once connected.
2. An existing buyer keeps old tickets by signing in once to connect. We never match people by phone number alone.
3. Same payment as today: money goes straight to the organizer, not through Telegram.
4. English and Amharic from the first day.

## Screens
All names and numbers in the mockups are made up.
- mockups/1-events.html — buyer: event list
- mockups/2-event.html — buyer: event page and ticket choice
- mockups/3-pay.html — buyer: pay and paste the receipt
- mockups/4-ticket.html — buyer: ticket with QR code
- mockups/5-chat.html — channel post with Buy button, and bot messages
- mockups/6-connect.html — organizer: connect the account
- mockups/7-sales.html — organizer: event sales
- mockups/8-scan.html — organizer: scan result
- mockups/index.html — all screens side by side
