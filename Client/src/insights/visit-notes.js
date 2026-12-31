// The part loaded after first paint: settings, the visitor's answer, counting.
import { connect, switchOff, switchOn } from "./track.js";
import { CHOICE_EVENT, getChoice, setChoice } from "./choice.js";
import { browserSaysNo, decide } from "./consentRules.js";
import { readRef } from "../lib/referral.js";
import { readSource } from "./source.js";
import { browserStore, deviceFrom } from "./visit.js";
import { startSession } from "./session.js";
import { createRecorder } from "./recordings.js";
import { createNotice } from "./notice-bar.jsx";

const storageOf = () => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

async function readSettings(base) {
  const response = await fetch(`${base}/api/config`);
  return response.ok ? (await response.json()).insights : null;
}

function sessionSettings({ surface, base, token }, store, recordingUrl) {
  const connection = navigator.connection?.effectiveType ?? "";
  return {
    url: `${base}/api/insights/collect`,
    store,
    allowed: () => getChoice() !== "no",
    source: readSource({
      search: window.location.search,
      referrer: document.referrer,
      ownHost: window.location.hostname,
      ref: readRef(storageOf()),
      surface,
    }),
    header: {
      v: 1,
      surface,
      device: deviceFrom({ agent: navigator.userAgent, width: window.innerWidth, language: navigator.language, connection }),
    },
    // Telegram cannot send its token as a header here.
    extras: () => ({
      ...(token?.() && { auth: `Bearer ${token()}` }),
      ...(recordingUrl() && { recordingUrl: recordingUrl() }),
    }),
  };
}

function createController(options, config) {
  const store = browserStore();
  const notice = createNotice((value) => setChoice(value));
  const recorder = config.recordings ? createRecorder(config.recordings, { surface: options.surface }) : null;
  let session = null;
  // Kept while "ask" waits for an answer, so the first page can be counted.
  let screen = null;

  const record = () => {
    // "Turn off" stops the session, and with it the recording.
    if (session && recorder) recorder.update(session.page());
    else recorder?.stop();
  };
  const handle = (event) => {
    if (event.type === "screen") screen = event;
    session?.handle(event);
    if (event.type === "screen") record();
  };
  const begin = () => {
    session = startSession(sessionSettings(options, store, () => recorder?.url()));
    if (screen) session.handle({ ...screen, at: Date.now() });
  };
  const end = () => {
    session?.stop();
    session = null;
  };

  const apply = () => {
    const choice = getChoice();
    const state = decide({ on: config.on, ask: config.ask, choice, refused: browserSaysNo(navigator) });
    if (state.collect && !session) begin();
    if (!state.collect) end();
    record();
    notice.show(state.notice);
  };

  apply();
  connect(handle);
  // Forgetting on the server is start.js's work; it runs even without this part.
  onChoice({ apply, handle, withdraw: () => {
    end();
    recorder?.stop();
  } });
}

// A changed answer, from the notice or a settings page.
function onChoice({ apply, handle, withdraw }) {
  window.addEventListener(CHOICE_EVENT, ({ detail }) => {
    if (detail.which === "counting" && detail.value === "no") withdraw();
    if (detail.which === "counting" && detail.value === "ok") {
      switchOn();
      connect(handle);
    }
    apply();
  });
}

export async function run(options) {
  try {
    const config = await readSettings(options.base);
    if (!config?.on) return switchOff();
    createController(options, config);
  } catch {
    switchOff();
  }
}
