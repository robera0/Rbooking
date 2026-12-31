# Design: search engines and link previews (requested by the owner 25 Dec 2026, decisions delegated)
Build AFTER Insights is finished.

## Seen on the live site, 24 Dec 2026
- Every address answers 200 with the same 1.7 kB page, title "Paysso", no description, no preview tags.
- /robots.txt and /sitemap.xml return that page too. Unknown pages and unknown events answer 200, not 404.
- www.paysso.et serves a second copy. http goes to https correctly.

## Approach
The first HTML must already hold the right tags: many link preview readers do not run JavaScript.
The site is static files on cPanel, the API is a separate Node app. So a small PHP file on paysso.et fills index.html.

1. Server: GET /api/seo/page?path=/events/... -> {status, title, description, canonical, image, robots, jsonLd, body}
   One place for all wording, pure builders with tests. Public data only: published, not deleted events. Never private data.
   GET /api/seo/sitemap.xml: home, events list, venues, contact, terms, all public events (lastmod). Cached 10 minutes.
2. Website: seo/page.php reads index.html, asks the API (2 s limit, small file cache of 5 minutes), puts tags in <head>, escapes everything,
   and prints the page with the right status. ANY problem -> plain index.html with 200, so the site can never go down because of this.
   path is sent encoded, https only, fixed host, no redirects followed. Query strings are never forwarded.
3. .htaccess: www -> paysso.et (301); /sitemap.xml and event/public pages -> seo files; everything else as now.
   SAFETY SWITCH: the PHP rules only work when the file seo/on.txt exists. It is not in the zip. Without PHP on the hosting the source would be
   shown instead of the page, so the owner first opens seo/check.php and creates on.txt only when it says OK.
4. robots.txt (static): allow all, block nothing that needs a noindex to be read, link to the sitemap.
   noindex on: login, sign up, password pages, tickets, orders, account, admin, club booking, telegram.html, and any address not known.
5. Event pages: title "Name, date, place | Paysso", description from the event text, canonical = eventPath() without query (ref links keep working),
   og: and twitter: tags with the poster (Cloudinary 1200x630 version), JSON-LD Event (name, startDate, endDate, location, image, description, offers in ETB
   with availability, organizer, eventStatus for cancelled and postponed). Only true facts from the database. Past events stay reachable, marked as ended.
   Home: Organization and WebSite. Breadcrumbs on events. body: a short text version of the page inside #root, replaced when React starts (same facts as the page).
6. In the app: document title and canonical follow navigation (small hook, no new package). One h1 per page, alt text on posters, real <a href> on event cards.
7. Speed: remove unused large files from the upload, picture sizes, width and height on images. Measure before and after.
8. Guide: Google Search Console steps (owner's own account), how to refresh a preview in Telegram and Facebook, what to expect and when.

## Needs checking on the real hosting (cannot be known here): whether PHP runs on paysso.et and whether it may call api.paysso.et.
## Tests
Builders (escaping of names holding quotes, tags, Amharic), statuses, private events never shown, sitemap validity, .htaccess rules, PHP run for real with
API up, slow, down and answering rubbish.
