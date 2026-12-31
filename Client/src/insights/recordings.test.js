import test from "node:test";
import assert from "node:assert/strict";
import { createRecorder } from "./recordings.js";

const settle = () => new Promise((resolve) => setImmediate(resolve));

const setup = async (options = {}, pathname = "/event") => {
  const scripts = [];
  let calls = [];
  globalThis.window = { location: { origin: "https://paysso.et", pathname } };
  globalThis.document = { createElement: () => ({}), head: { appendChild: (s) => scripts.push(s) } };
  const recorder = createRecorder({ key: "phc_x", host: "https://eu.i.posthog.com" }, { loadWords: async () => ["Orders"], ...options });
  const config = () => window.posthog._i[0][1];
  const posthog = {
    startSessionRecording: () => { calls = [...calls, "start"]; },
    stopSessionRecording: () => { calls = [...calls, "stop"]; },
  };
  const arrive = () => config().loaded?.(posthog);
  const open = async (page) => {
    recorder.update(page);
    await settle();
  };
  return { recorder, scripts, config, arrive, open, calls: () => calls };
};
const element = { tagName: "P", closest: () => null };

test("recording never starts by itself, and stops where passwords are typed", async () => {
  const { recorder, config, arrive, open, calls, scripts } = await setup();
  await open("/event");
  assert.equal(config().disable_session_recording, true);
  assert.deepEqual(calls(), []);
  arrive();
  assert.deepEqual(calls(), ["start"]);
  await open("/login");
  await open("/account");
  await open("/admin/orders");
  recorder.stop();
  assert.deepEqual(calls(), ["start", "stop", "start", "stop"]);
  assert.equal(scripts.length, 1);
});

test("stop works before the script has arrived", async () => {
  const { recorder, arrive, open, calls } = await setup();
  await open("/event");
  recorder.stop();
  arrive();
  assert.deepEqual(calls(), []);
});

test("nothing is loaded for someone who only signs in", async () => {
  const { open, scripts } = await setup({}, "/login");
  await open("/login");
  assert.equal(scripts.length, 0);
});

test("private while either the address or the page is private", async () => {
  const { config, open } = await setup();
  await open("/event");
  const { maskTextFn } = config().session_recording;
  assert.equal(maskTextFn("Jazz", element), "Jazz");
  window.location.pathname = "/admin/orders";
  assert.equal(maskTextFn("Jazz", element), "****");
  assert.equal(maskTextFn("Orders", element), "Orders");
  await open("/admin/orders");
  window.location.pathname = "/event"; // "back" pressed, the old page still shown
  assert.equal(maskTextFn("Jazz", element), "****");
  await open("/event");
  assert.equal(maskTextFn("Jazz", element), "Jazz");
});

test("the Telegram and phone apps are always treated as private", async () => {
  const { config, open } = await setup({ surface: "telegram" });
  await open("tg:/events");
  assert.equal(config().session_recording.maskTextFn("Jazz", element), "****");
});

test("without the word list a private page shows no text at all", async () => {
  const { config, open } = await setup({ loadWords: async () => { throw new Error("blocked"); } }, "/admin/orders");
  await open("/admin/orders");
  assert.equal(config().session_recording.maskTextFn("Orders", element), "******");
});

test("addresses lose their search part and private ids", async () => {
  const { config, open } = await setup();
  await open("/event");
  const mask = config().session_recording.maskCapturedNetworkRequestFn;
  assert.equal(mask({ name: "https://paysso.et/event?q=abel#x" }).name, "https://paysso.et/event");
  const id = "0123456789abcdef01234567";
  const { properties } = config().before_send({ properties: { $current_url: `https://paysso.et/tickets_home/${id}?a=1`, $pathname: `/tickets_home/${id}` } });
  assert.deepEqual(properties, { $current_url: "https://paysso.et/tickets_home/:ticketId", $pathname: "/tickets_home/:ticketId" });
});
