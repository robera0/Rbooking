// Optional screen recordings with PostHog. Switched on in the admin panel.
// Passwords pages are never recorded; elsewhere hidePrivate.js decides what shows.
import { cleanUrl, createHider } from "./hidePrivate.js";
import { isPrivatePage, neverRecord, templatePath } from "./pages.js";

const URLS = ["$current_url", "$referrer", "$initial_current_url", "$initial_referrer", "$session_entry_url", "$session_entry_referrer"];
const PATHS = ["$pathname", "$initial_pathname", "$session_entry_pathname"];
// Entry codes, and pictures drawn by the page.
const NEVER_SHOWN = "[data-entry-code], img.qr, canvas, video, iframe, .ph-no-capture";

const assetsOf = (host) => host.replace(".i.posthog.com", "-assets.i.posthog.com");

const scrubEvent = (origin) => (event) => {
  if (!event?.properties) return event;
  const { properties } = event;
  const has = (key) => typeof properties[key] === "string";
  const urls = URLS.filter(has).map((key) => [key, cleanUrl(properties[key], origin)]);
  const paths = PATHS.filter(has).map((key) => [key, cleanUrl(`${origin}${properties[key]}`, origin).slice(origin.length)]);
  return { ...event, properties: { ...properties, ...Object.fromEntries([...urls, ...paths]) } };
};

const settings = ({ host, origin, hider, loaded }) => ({
  api_host: host,
  // Started by hand, and only if still wanted when the script has arrived.
  disable_session_recording: true,
  loaded,
  autocapture: false,
  capture_pageview: false,
  capture_pageleave: false,
  capture_performance: false,
  capture_exceptions: false,
  capture_heatmaps: false,
  disable_surveys: true,
  enable_recording_console_log: false,
  person_profiles: "never",
  before_send: scrubEvent(origin),
  session_recording: {
    maskAllInputs: true,
    // Every text and attribute is asked about.
    maskTextSelector: "*",
    maskTextFn: hider.text,
    maskAttributeFn: hider.attribute,
    blockSelector: NEVER_SHOWN,
    captureCanvas: { recordCanvas: false },
    recordHeaders: false,
    recordBody: false,
    // PostHog documents that this also sees the page address in the replay.
    maskCapturedNetworkRequestFn: (request) => ({ ...request, name: cleanUrl(request.name, origin) }),
  },
});

// PostHog's script reads this waiting list when it arrives.
function addScript(key, options) {
  const stub = [];
  stub._i = [[key, settings(options), "posthog"]];
  stub.__SV = 1;
  window.posthog = stub;
  const script = document.createElement("script");
  script.async = true;
  script.crossOrigin = "anonymous";
  script.src = `${assetsOf(options.host)}/static/array.js`;
  document.head.appendChild(script);
}

const ourWords = async () => {
  const [english, amharic] = await Promise.all([import("virtual:interface-words"), import("../i18n/am/index.js")]);
  return [...english.default, ...Object.keys(amharic.default), ...Object.values(amharic.default)];
};

export function createRecorder({ key, host }, { surface = "web", loadWords = ourWords } = {}) {
  const { origin, pathname } = window.location;
  let onScreen = templatePath(pathname);
  let added = false;
  let posthog = null;
  let wanted = false;
  let running = false;
  // The address changes a moment before the page does, so both are asked. The
  // Telegram and phone apps have no address per screen: always strict there.
  const strict = () =>
    surface !== "web" || isPrivatePage(onScreen) || isPrivatePage(templatePath(window.location.pathname));

  const follow = () => {
    if (!posthog || wanted === running) return;
    running = wanted;
    if (wanted) posthog.startSessionRecording?.();
    else posthog.stopSessionRecording?.();
  };
  const loaded = (instance) => {
    posthog = instance;
    follow();
  };
  const add = async () => {
    added = true;
    // Without the word list everything on a private page is hidden.
    const words = await loadWords().catch(() => []);
    addScript(key, { host, origin, loaded, hider: createHider({ words, strict, origin }) });
  };
  return {
    /** Records every page but those with passwords. */
    update(page) {
      onScreen = page || onScreen;
      wanted = Boolean(page) && !neverRecord(page);
      if (wanted && !added) add();
      follow();
    },
    stop() {
      wanted = false;
      follow();
    },
    url: () => (running ? posthog?.get_session_replay_url?.() : undefined),
  };
}
