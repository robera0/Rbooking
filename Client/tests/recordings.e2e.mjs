// Records made-up people with PostHog's real script and reads what it would
// send. Only the public script is fetched; everything sent stays here.
// Run: node tests/recordings.e2e.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { ACCESS_SECRET, startStack } from "./insights.e2e.stack.mjs";

const need = createRequire(fileURLToPath(new URL("../../Server/package.json", import.meta.url)));
const jwt = need("jsonwebtoken");
const { ObjectId } = need("mongodb");
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36";
const HOST = "https://eu.i.posthog.com";
const QR = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const SECRETS = ["Zzbuyer", "Zzsurname", "zzbuyer", "998877", "ZZORDER", "zzowner", "Zzowner", "Zz-Pass-77", "Sample Organizer", "0900000000", QR.slice(0, 40)];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const stack = await startStack();
const { web, db, eventId } = stack;

const signedIn = async (context, id, email, role) => {
  const value = jwt.sign({ id: String(id), email, role }, ACCESS_SECRET, { expiresIn: "1h" });
  await context.addCookies([{ name: "accessToken", value, domain: "127.0.0.1", path: "/" }]);
};

async function seed() {
  const recordings = { on: true, key: "phc_madeupmadeupmadeupmadeup", host: HOST };
  await db.collection("platformsettings").updateOne({ key: "platform" }, { $set: { insights: { recordings } } }, { upsert: true });
  const buyer = new ObjectId();
  const ticket = new ObjectId();
  const active = { status: "active", isVerified: true, isProfileComplete: true };
  await db.collection("users").insertOne({ _id: buyer, email: "zzbuyer@example.test", role: "user", ...active });
  await db.collection("userprofiles").insertOne({ userId: buyer, username: "zzbuyer", fullName: "Zzbuyer Zzsurname", phone: "+251911998877" });
  const organizer = await db.collection("adminprofiles").findOne({});
  await db.collection("adminprofiles").updateOne({ _id: organizer._id }, { $set: { firstName: "Zzowner", verificationStatus: "approved", status: "approved" } });
  await db.collection("users").insertOne({ _id: organizer.userId, email: "zzowner@example.test", role: "admin", ...active });
  const type = await db.collection("tickets").findOne({});
  await db.collection("usertickets").insertOne({
    _id: ticket, userId: buyer, ticketId: type._id, eventId: new ObjectId(eventId), adminId: organizer._id, ticketType: "Regular", orderNo: "ZZORDER-1", isVerified: true,
    quantity: 1, totalAmount: 100, status: "paid", qrCode: `data:image/png;base64,${QR}`, phone: "+251911998877", createdAt: new Date(), updatedAt: new Date(),
  });
  // The server keeps its settings for half a minute.
  for (let i = 0; !(await fetch(`${web}/api/config`).then((r) => r.json())).insights.recordings; i += 1) {
    assert.ok(i < 80, "recordings never switched on");
    await sleep(500);
  }
  return { buyer, ticket, organizer: organizer.userId };
}

const unzip = (bytes) => (bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes);
// PostHog also packs the big parts inside.
const unpack = (value) => {
  if (typeof value === "string") return value.startsWith("\x1f\x8b") ? unpack(JSON.parse(gunzipSync(Buffer.from(value, "latin1")))) : value;
  if (Array.isArray(value)) return value.map(unpack);
  return value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, unpack(v)])) : value;
};

const json = (route, body) => route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
const CONFIG = { supportedCompression: ["gzip-js"], sessionRecording: { endpoint: "/s/", recorderVersion: "v2", consoleLogRecordingEnabled: false, networkPayloadCapture: null }, hasFeatureFlags: false };

async function open() {
  const context = await stack.browser.newContext({ viewport: { width: 1280, height: 900 }, userAgent: MAC });
  // PostHog drops what automated browsers send; here that is what is being read.
  await context.addInitScript(() => {
    Object.defineProperty(navigator, "userAgentData", { get: () => undefined });
    Object.defineProperty(navigator, "webdriver", { get: () => false });
  });
  const sent = [];
  await context.route((url) => url.hostname !== "127.0.0.1", (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === "eu-assets.i.posthog.com" && url.pathname.startsWith("/static/")) return route.continue();
    if (!url.hostname.endsWith("posthog.com")) return route.abort();
    if (url.pathname.endsWith("/config.js")) return route.fulfill({ status: 404, body: "" });
    const body = route.request().postDataBuffer();
    if (body) sent.push({ url: url.href, text: unzip(body).toString() });
    return json(route, url.pathname.includes("/config") || url.pathname.startsWith("/flags") ? CONFIG : { status: 1 });
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return { context, page, sent, errors };
}

const go = (page, path) =>
  page.evaluate((to) => {
    window.history.pushState({}, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, path);

const eventsOf = (sent) =>
  sent.flatMap(({ text }) => {
    try {
      const body = JSON.parse(text);
      return (Array.isArray(body) ? body : body.batch ?? [body]).flatMap((e) => unpack(e.properties?.$snapshot_data ?? []));
    } catch {
      return [];
    }
  });

function textsIn(value, found = []) {
  if (Array.isArray(value)) value.forEach((one) => textsIn(one, found));
  else if (value && typeof value === "object") {
    if (typeof value.textContent === "string" && !value.isStyle) found.push(value.textContent.trim());
    Object.values(value).forEach((one) => textsIn(one, found));
  }
  return found.filter(Boolean);
}

// PostHog sends in batches, so events are sorted by their own time.
const recorded = async (v) => {
  // Nothing is sent for someone who never moves.
  await sleep(1500);
  await v.page.mouse.move(300, 300);
  await v.page.mouse.wheel(0, 200);
  for (let i = 0; i < 40 && !eventsOf(v.sent).some((e) => e.type === 2); i += 1) {
    await sleep(500);
    await v.page.mouse.move(300 + i, 300);
  }
  return eventsOf(v.sent);
};
const SEND_MS = 4500;

async function visit(v, paths) {
  const looks = [];
  for (const path of paths) {
    const from = Date.now();
    await go(v.page, path);
    await sleep(3600);
    if (process.env.SHOT) await v.page.screenshot({ path: `${process.env.SHOT}/rec${path.replace(/\W+/g, "-").slice(0, 40)}.png` });
    const screen = await v.page.evaluate(() => document.body.innerText);
    looks.push({ path, from, to: Date.now(), secretOnScreen: SECRETS.some((s) => screen.includes(s)) });
  }
  await sleep(SEND_MS);
  const events = await recorded(v);
  return Object.fromEntries(looks.map(({ path, from, to, secretOnScreen }) =>
    [path, { texts: textsIn(events.filter((e) => e.timestamp >= from && e.timestamp < to)), secretOnScreen }]));
}

const leaksIn = (sent) => {
  const all = sent.map((s) => `${s.url}\n${s.text}`).join("\n") + JSON.stringify(eventsOf(sent));
  return SECRETS.filter((secret) => all.includes(secret)).map((secret) => `${secret}: …${all.slice(Math.max(0, all.indexOf(secret) - 160), all.indexOf(secret) + 40)}…`);
};

const summary = (shown) =>
  Object.entries(shown).map(([path, { texts, secretOnScreen }]) => {
    const kept = [...new Set(texts.filter((t) => /\p{L}/u.test(t)))];
    return `  ${path.replace(/[a-f0-9]{24}/g, ":id")} | personal details on screen: ${secretOnScreen ? "yes" : "no"} | ${texts.length} texts, ${kept.length} readable: ${kept.slice(0, 14).join(" / ").slice(0, 330)}`;
  }).join("\n");

const checks = {
  async "a visitor is recorded without being asked, but not on login"() {
    const v = await open();
    await v.page.goto(`${web}/events/${eventId}`);
    await v.page.getByText("Zed Test Night").filter({ visible: true }).first().waitFor();
    await recorded(v);
    assert.equal(await v.page.locator(".insights-notice").count(), 0, "a question is shown");
    const events = eventsOf(v.sent);
    assert.ok(events.some((e) => e.type === 2), `no full picture; requests: ${v.sent.map((s) => s.url.split("?")[0])}`);
    assert.ok(textsIn(events).some((t) => t.includes("Zed Test Night")), "the event name is not readable");
    await go(v.page, "/login");
    await sleep(1500);
    const typing = Date.now();
    await v.page.locator('input[name="email"]:visible').first().fill("zzbuyer@example.test");
    await v.page.locator('input[name="password"]:visible').first().fill("Zz-Pass-77");
    await sleep(SEND_MS);
    assert.equal(eventsOf(v.sent).filter((e) => e.timestamp >= typing).length, 0, "the login page was recorded");
    assert.deepEqual(leaksIn(v.sent), []);
    assert.deepEqual(v.errors, []);
    await v.context.close();
  },
  async "a buyer's ticket and account pages"(people) {
    const v = await open();
    await signedIn(v.context, people.buyer, "zzbuyer@example.test", "user");
    await v.page.goto(`${web}/events/${eventId}`);
    await recorded(v);
    const shown = await visit(v, ["/tickets_home", `/tickets_home/${people.ticket}`, `/tickets_home/${eventId}/${people.ticket}`, "/account", "/account/setting"]);
    process.stdout.write(`${summary(shown)}\n`);
    assert.deepEqual(leaksIn(v.sent), []);
    assert.ok(Object.values(shown).some((s) => s.secretOnScreen), "the test never showed a personal detail");
    assert.ok(Object.values(shown).every((s) => s.texts.some((t) => /\p{L}/u.test(t))), "a page has no readable word");
    await v.context.close();
  },
  async "an organizer's pages, also when opened directly"(people) {
    const v = await open();
    await signedIn(v.context, people.organizer, "zzowner@example.test", "admin");
    await v.page.goto(`${web}/admin/home`);
    await recorded(v);
    const shown = await visit(v, ["/admin/orders", "/admin/events", `/admin/events/${eventId}/sales`, "/admin/payment-settings", "/admin/profile", "/admin/door-sale"]);
    process.stdout.write(`${summary(shown)}\n`);
    assert.deepEqual(leaksIn(v.sent), []);
    assert.ok(Object.values(shown).some((s) => s.secretOnScreen), "the test never showed a personal detail");
    await v.context.close();
  },
  async "someone who turned counting off is not recorded"() {
    const v = await open();
    await v.context.addInitScript(() => localStorage.setItem("paysso-insights-choice", "no"));
    await v.page.goto(web);
    await sleep(5000);
    assert.equal(v.sent.length, 0);
    await v.context.close();
  },
};

try {
  const people = await seed();
  await Promise.all(Object.entries(checks).map(([name, check]) =>
    check(people).then(
      () => process.stdout.write(`PASS ${name}\n`),
      (error) => {
        process.exitCode = 1;
        process.stdout.write(`FAIL ${name}: ${error.message.slice(0, 1800)}\n`);
      },
    )));
} finally {
  await stack.stop();
}
