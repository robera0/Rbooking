import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.jsx";
import "leaflet/dist/leaflet.css";
import { captureRefFromUrl } from "./lib/referral";
import { startVersionWatch } from "./lib/versionCheck";
import { reloadOnMissingPageFile } from "./lib/chunkReload";
import { router } from "./router";
import { startInsights } from "./insights/start";

// A link like ...?ref=ABEL25 is remembered so checkout can attribute the sale.
captureRefFromUrl(window.location.search, window.localStorage);

// After a deploy, an old cached copy of the site reloads itself (no hard refresh).
startVersionWatch();
reloadOnMissingPageFile(window);

// Counts visits and clicks; loads after first paint (see src/insights).
startInsights({ surface: "web", router, base: import.meta.env.VITE_API_URL || "" });

// The event page is where most visitors go next, so fetch it once the home
// page has settled (unless the phone asks to save data).
window.addEventListener("load", () => {
  if (navigator.connection?.saveData) return;
  setTimeout(() => import("../user/EventInfo").catch(() => {}), 4000);
});

// Fire-and-forget warm-up ping for the backend, which can take a few
// seconds to spin up an idle process back up (Passenger on cPanel does
// this too, not just Render's free tier). Firing this as early as
// possible (before React even mounts) gives it a head start while the
// user is still looking at the page, so by the time they submit
// login/OAuth it's already warm instead of the delay happening - and
// looking like nothing happened - during that request itself. Must be an
// absolute URL: the backend lives on its own subdomain (api.paysso.et),
// not the same origin as this app.
fetch(`${import.meta.env.VITE_API_URL || ""}/api/health`).catch(() => {});

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
