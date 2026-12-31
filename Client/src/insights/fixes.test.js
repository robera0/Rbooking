import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createTicker } from "./consentRules.js";
import { queueForget, sendForgets, settleForget } from "./forget-me.js";
import { forgetIds, loadVisit, memoryStore, readVisitorId } from "./visit.js";
import { keepItem, MAX_ITEMS } from "./outbox.js";
import { requestInfo } from "./apiInfo.js";
import { axiosDone, axiosFailed, axiosGaveUp, axiosStart, willRefresh } from "./apiHooks.js";
import { connect } from "./track.js";
import { CHOICE_EVENT, getChoice, watchOtherTabs } from "./choice.js";

const ID = "6b1c0f851ee44857dc44e0b4";
const fakeStorage = () => {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
};
const answers = (...statuses) => {
  let sent = [];
  const send = async (url, options) => {
    sent = [...sent, JSON.parse(options.body).visitorId];
    const status = statuses[sent.length - 1];
    if (!status) throw new Error("offline");
    return { status };
  };
  return { send, sent: () => sent };
};

test("forget is remembered until the server says 204", async () => {
  const store = memoryStore(fakeStorage());
  const { visitorId } = loadVisit(store, 0, {});
  const server = answers(429, 0, 204);
  await settleForget("", store, true, server.send);
  assert.equal(readVisitorId(store), "", "the id is dropped at once");
  await settleForget("", store, false, server.send);
  await settleForget("", store, false, server.send);
  await settleForget("", store, false, server.send);
  assert.deepEqual(server.sent(), [visitorId, visitorId, visitorId]);
});

test("forget sends nothing without an id or without a No", async () => {
  const store = memoryStore(fakeStorage());
  const server = answers(204);
  await settleForget("", store, true, server.send);
  loadVisit(store, 0, {});
  await settleForget("", store, false, server.send);
  assert.deepEqual(server.sent(), []);
});

test("agreeing again gives a new id, also in a tab that did not ask to forget", async () => {
  const storage = fakeStorage();
  const [first, second] = [memoryStore(storage), memoryStore(storage)];
  const before = loadVisit(first, 0, {}).visitorId;
  loadVisit(second, 0, {});
  queueForget(first);
  forgetIds(first);
  await sendForgets("", first, answers(204).send);
  assert.notEqual(loadVisit(second, 1, {}).visitorId, before);
});

test("waiting items have a hard maximum", () => {
  const full = Array.from({ length: MAX_ITEMS }, (_, i) => i);
  const next = keepItem(full, "new");
  assert.deepEqual([next.length, next[0], next.at(-1)], [MAX_ITEMS, 1, "new"]);
});

test("saving keeps its event id when axios passes an object", () => {
  assert.equal(requestInfo("post", "/api/auth/wishlist/add", { eventId: ID }).eventId, ID);
  assert.equal(requestInfo("post", "/api/auth/wishlist/add", JSON.stringify({ eventId: ID })).eventId, ID);
  assert.equal(requestInfo("post", "/api/auth/wishlist/add", { eventId: [ID] }).eventId, "");
});

test("a 401 that will be retried is not counted; the final answer is", () => {
  let events = [];
  connect((event) => { events = [...events, event]; });
  const config = axiosStart({ method: "post", url: `/api/auth/ticket/${ID}/verify` });
  const unauthorized = { config, response: { status: 401, data: {} } };
  assert.equal(willRefresh(unauthorized), true);
  axiosFailed(unauthorized).catch(() => {});
  assert.deepEqual(events.map((e) => e.phase), ["start"]);
  config._retry = true;
  axiosDone({ config, status: 200, data: {}, headers: {} });
  assert.deepEqual(events.map((e) => [e.phase, e.status]), [["start", undefined], ["end", 200]]);
  // The new token could not be had: the 401 stands.
  events = [];
  const other = axiosStart({ method: "post", url: `/api/auth/ticket/${ID}/verify` });
  axiosFailed({ config: other, response: { status: 401, data: {} } }).catch(() => {});
  axiosGaveUp({ config: other, response: { status: 401, data: {} } });
  assert.deepEqual(events.map((e) => e.status), [undefined, 401]);
  assert.equal(willRefresh({ config: { url: "/api/auth/login" }, response: { status: 401 } }), false);
});

test("an answer given in another tab arrives here", () => {
  const win = new EventTarget();
  const heard = [];
  win.addEventListener(CHOICE_EVENT, (e) => heard.push(e.detail));
  watchOtherTabs(win);
  const change = (key, newValue) => win.dispatchEvent(Object.assign(new Event("storage"), { key, newValue }));
  change("something-else", "x");
  change("paysso-insights-choice", "no");
  assert.deepEqual(heard, [{ which: "counting", value: "no" }]);
  assert.equal(getChoice(), "no");
});

test("the notice timer runs only while something is shown", (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  let runs = 0;
  const tick = createTicker(() => { runs += 1; }, 500);
  t.mock.timers.tick(2000);
  tick(true);
  tick(true);
  t.mock.timers.tick(1000);
  tick(false);
  t.mock.timers.tick(5000);
  assert.equal(runs, 2);
});

test("browser files hold nothing Safari 15 cannot run", () => {
  const folder = new URL("./", import.meta.url);
  const files = readdirSync(folder).filter((f) => /\.jsx?$/.test(f) && !f.endsWith(".test.js")).map((f) => new URL(f, folder));
  for (const file of [...files, new URL("../lib/chunkReload.js", folder)]) {
    const source = readFileSync(file, "utf8");
    assert.doesNotMatch(source, /\(\?<[=!]|\.at\(-|Object\.hasOwn/, file.pathname);
  }
});
