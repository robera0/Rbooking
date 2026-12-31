// The shared organizer screens call the Telegram routes. The app's own routes
// are mapped here, in one place.
const MAPPED = [
  [/^\/api\/telegram\/me$/, () => "/api/app/me"],
  [/^\/api\/telegram\/organizer$/, () => "/api/app/organizer"],
  [/^\/api\/telegram\/organizer\/payment$/, () => "/api/app/organizer/payment"],
  [/^\/api\/telegram\/events\/([^/]+)\/share$/, (id) => `/api/app/organizer/events/${id}/share`],
];

export function appPath(path) {
  if (!path.startsWith("/api/telegram/")) return path;
  for (const [pattern, to] of MAPPED) {
    const found = pattern.exec(path);
    if (found) return to(found[1]);
  }
  throw new Error(`No app route for ${path}`);
}
