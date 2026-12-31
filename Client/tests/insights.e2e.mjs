// Tries visit counting in a real browser, on this machine only.
// Run: node tests/insights.e2e.mjs
// Starts its own throwaway database, server and Vite, and stops them again.
import assert from "node:assert/strict";
import { startStack } from "./insights.e2e.stack.mjs";

const SECRETS = ["zzsecretmail@example.test", "Zz-Secret-Pass-91", "Zzsecret Personname", "Zz-Secret-Confirm-92"];
const AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const results = [];
let stack;

async function check(name, work) {
  try {
    const note = await work();
    results.push(`PASS ${name}${note ? ` (${note})` : ""}`);
  } catch (error) {
    results.push(`FAIL ${name}: ${error.message.split("\n")[0]}`);
    process.exitCode = 1;
  }
}

async function until(test, what, ms = 16000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const value = await test();
    if (value) return value;
    await sleep(400);
  }
  throw new Error(`timed out waiting for ${what}`);
}

// ask: as if the admin panel said "Ask before counting".
async function visitor({ fail, ask } = {}) {
  const context = await stack.browser.newContext({ viewport: { width: 1280, height: 800 }, userAgent: AGENT });
  const sent = [];
  const errors = [];
  // Nothing may leave this machine.
  await context.route((url) => !["127.0.0.1", "localhost"].includes(url.hostname), (route) => route.abort());
  if (fail) {
    await context.route("**/api/insights/**", (route) => (fail === "500" ? route.fulfill({ status: 500, body: "no" }) : route.abort()));
  }
  if (ask) {
    await context.route("**/api/config", async (route) => {
      const response = await route.fetch();
      const config = await response.json();
      await route.fulfill({ response, json: { ...config, insights: { ...config.insights, ask: true } } });
    });
  }
  context.on("request", (r) => sent.push({ url: r.url(), body: r.postData() ?? "" }));
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  const counting = () => sent.filter((r) => r.url.includes("/api/insights/"));
  return { context, page, sent, errors, counting };
}

// What leaving the tab does: the tracker sends what it has.
const hide = (page) =>
  page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
    delete document.visibilityState;
  });

const go = (page, path) =>
  page.evaluate((to) => {
    window.history.pushState({}, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, path);

const notice = (page) => page.locator(".insights-notice");
const dump = async (db) => {
  const names = (await db.listCollections().toArray()).map((c) => c.name).filter((n) => n.startsWith("insight"));
  const all = await Promise.all(names.map((n) => db.collection(n).find().toArray()));
  return Object.fromEntries(names.map((n, i) => [n, all[i]]));
};

async function counted() {
  const v = await visitor();
  const { page } = v;
  await page.goto(stack.web);
  await page.getByText("Zed Test Night").filter({ visible: true }).first().waitFor();
  await sleep(2500);
  assert.equal(await notice(page).count(), 0, "a banner is shown");
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  await page.mouse.click(1100, 410);
  await sleep(1300);
  for (let i = 0; i < 3; i += 1) await page.mouse.click(1200, 210);
  await go(page, `/events/${stack.eventId}`);
  await page.getByText("Zed Test Night").filter({ visible: true }).first().waitFor();
  await sleep(2500);
  return { ...v, width };
}

async function typeSecrets({ page }) {
  await go(page, "/login");
  await page.locator('input[name="email"]:visible').first().fill(SECRETS[0]);
  await page.locator('input[name="password"]:visible').first().fill(SECRETS[1]);
  await page.locator('input[name="password"]:visible').first().blur();
  await sleep(1200);
  await page.locator('[data-track="log-in"]:visible').first().click();
  await sleep(1500);
  await go(page, "/sign_up");
  await page.locator('[data-track^="signup-role-"]:visible').first().click();
  const fields = { fullname: SECRETS[2], email: SECRETS[0], password: SECRETS[1], confirmPassword: SECRETS[3] };
  for (const [name, value] of Object.entries(fields)) await page.locator(`input[name="${name}"]:visible`).first().fill(value);
  await sleep(800);
  await go(page, "/");
}

const hasSecret = (text) => SECRETS.find((s) => text.includes(s) || text.includes(encodeURIComponent(s)));

async function mainVisit() {
  const v = await counted();
  await check("secrets typed in login and sign up", async () => {
    await typeSecrets(v);
    await sleep(500);
    await hide(v.page);
    await until(async () => (await dump(stack.db)).insightvisits?.[0]?.steps?.signin_try, "the sign-in step");
    await sleep(500);
    const leaked = v.counting().find((r) => hasSecret(r.url + r.body));
    assert.ok(!leaked, "a counting request holds a typed value");
    // The log-in request itself carries the password by design.
    const other = v.sent.find((r) => !/\/api\/auth\/login/.test(r.url) && hasSecret(r.url + r.body));
    assert.ok(!other, `typed value in ${other?.url}`);
    assert.ok(!hasSecret(JSON.stringify(await dump(stack.db))), "typed value in the database");
    return `${v.counting().length} counting requests checked`;
  });

  await check("clicks arrive in the right cells", async () => {
    await hide(v.page);
    const maps = await until(async () => {
      const found = (await dump(stack.db)).insightmaps?.filter((m) => m.kind === "click" && m.page === "/");
      return found?.length ? found : null;
    }, "click cells");
    const cells = Object.assign({}, ...maps.map((m) => m.cells));
    const at = (x, y) => `${Math.floor((x / v.width) * 40)}_${Math.floor(y / 20)}`;
    assert.ok(cells[at(1100, 410)] >= 1, `no ${at(1100, 410)} in ${Object.keys(cells)}`);
    assert.ok(cells[at(1200, 210)] >= 3, `no three clicks in ${at(1200, 210)}`);
    const rage = (await dump(stack.db)).insightmaps.filter((m) => m.kind === "rage");
    assert.ok(rage.length, "no rage click");
    return `${at(1100, 410)}, ${at(1200, 210)} x3, rage`;
  });

  await check("steps, once each, and fields", async () => {
    const data = await dump(stack.db);
    const [visit] = data.insightvisits;
    for (const step of ["event_view", "signin_view", "signin_try", "signin_fail", "signup_view"]) {
      assert.ok(visit.steps[step], `missing ${step}: ${Object.keys(visit.steps)}`);
    }
    const counts = JSON.stringify(data.insightcounts);
    assert.ok(counts.includes("password"), "no field rows");
    const views = visit.timeline.filter((t) => JSON.stringify(t).includes("event_view")).length;
    assert.equal(views, 1, `event_view ${views} times`);
    assert.equal(data.insightvisits.length, 1, "more than one visit");
    return `steps ${Object.keys(visit.steps).join(" ")}`;
  });

  await check("turning it off sends nothing more and deletes", async () => {
    await go(v.page, "/termsAndConditions");
    await v.page.getByRole("button", { name: "Turn off" }).click();
    await until(async () => v.counting().some((r) => r.url.endsWith("/forget")), "the forget request");
    const after = v.counting().length;
    await v.page.mouse.click(300, 300);
    await go(v.page, "/");
    await sleep(500);
    await hide(v.page);
    await v.page.reload();
    await sleep(2000);
    await hide(v.page);
    assert.equal(v.counting().length, after, "something was sent after");
    await until(async () => !(await dump(stack.db)).insightvisits?.length, "the visit to be deleted");
    assert.equal(await notice(v.page).count(), 0);
  });
  assert.deepEqual(v.errors, [], `page errors: ${v.errors}`);
  await v.context.close();
}

async function refusing() {
  await check('"No thanks" on the notice', async () => {
    const v = await visitor({ ask: true });
    await v.page.goto(stack.web);
    await notice(v.page).getByRole("button", { name: "No thanks" }).click({ timeout: 30000 });
    await sleep(800);
    const after = v.counting().length;
    await v.page.mouse.click(400, 400);
    await go(v.page, `/events/${stack.eventId}`);
    await sleep(1500);
    await hide(v.page);
    await sleep(500);
    assert.equal(v.counting().length, after);
    assert.ok(!v.counting().some((r) => r.url.endsWith("/collect")), "something was collected");
    await v.context.close();
  });
}

async function broken(fail) {
  await check(`collector ${fail === "500" ? "answering 500" : "blocked"} leaves the site working`, async () => {
    const v = await visitor({ fail });
    await v.page.goto(stack.web);
    await v.page.getByText("Zed Test Night").filter({ visible: true }).first().waitFor({ timeout: 30000 });
    await sleep(2500);
    await v.page.mouse.click(400, 400);
    await hide(v.page);
    await go(v.page, `/events/${stack.eventId}`);
    await v.page.getByText("Zed Test Night").filter({ visible: true }).first().waitFor();
    await sleep(1000);
    await hide(v.page);
    await sleep(500);
    assert.ok(v.counting().length, "nothing was even tried");
    assert.deepEqual(v.errors, []);
    await v.context.close();
  });
}

async function silent(name, open) {
  await check(name, async () => {
    const v = await visitor();
    const frame = await open(v.page);
    await frame.getByText("Zed Test Night").filter({ visible: true }).first().waitFor({ timeout: 30000 });
    await sleep(2000);
    await frame.locator("body").click({ position: { x: 5, y: 300 } });
    await v.page.goto("about:blank");
    await sleep(500);
    assert.equal(v.counting().length, 0, "counting requests were made");
    await v.context.close();
  });
}

const VISITOR_KEY = "paysso-insights-visitor";
const storedVisits = async (visitorId) => (await stack.db.collection("insightvisits").find(visitorId ? { visitorId } : {}).toArray()).length;
const collects = (v) => v.counting().filter((r) => r.url.endsWith("/collect"));

async function blockedFile() {
  await check("a blocked counting file never reloads the page or loses typing", async () => {
    const site = await stack.builtSite();
    const v = await visitor();
    let blocked = 0;
    await v.context.route(/\/assets\/visit-notes[^/]*\.(js|css)$/, async (route) => {
      blocked += 1;
      await sleep(3000);
      await route.abort();
    });
    await v.page.goto(`${site}/login`);
    await v.page.evaluate(() => { window.sameDocument = true; });
    const email = v.page.locator('input[name="email"]:visible').first();
    await email.fill("typed@example.test");
    await until(async () => blocked > 0, "the file to be asked for");
    await sleep(5000);
    assert.ok(await v.page.evaluate(() => window.sameDocument), "the page reloaded");
    assert.equal(await email.inputValue(), "typed@example.test");
    assert.equal(collects(v).length, 0);
    await v.context.close();
  });
}

async function lateBatch() {
  await check('a batch arriving after "No thanks" is not stored', async () => {
    const v = await visitor();
    await v.page.goto(stack.web);
    await v.page.getByText("Zed Test Night").filter({ visible: true }).first().waitFor({ timeout: 30000 });
    await sleep(2500);
    await hide(v.page);
    const batch = await until(async () => collects(v)[0]?.body, "a batch");
    const { visitorId } = JSON.parse(batch);
    await until(() => storedVisits(visitorId), "the visit");
    await go(v.page, "/termsAndConditions");
    await v.page.getByRole("button", { name: "Turn off" }).click();
    await until(async () => !(await storedVisits(visitorId)), "the visit to be deleted");
    const headers = { "content-type": "text/plain", "user-agent": AGENT };
    const late = await fetch(`${stack.web}/api/insights/collect`, { method: "POST", headers, body: batch });
    assert.equal(late.status, 204);
    await sleep(12000);
    assert.equal(await storedVisits(visitorId), 0, "it was stored again");
    await v.context.close();
  });
}

async function forgetWithoutTracker() {
  await check("forget is sent before the rest has loaded, and again after a failure", async () => {
    const site = stack.web;
    const visitorId = "33333333-3333-4333-8333-333333333333";
    await stack.db.collection("insightvisits").insertOne({ visitId: "old", visitorId, startedAt: new Date() });
    const v = await visitor();
    let failing = true;
    await v.context.route("**/visit-notes.js*", (route) => route.abort());
    await v.context.route("**/api/insights/forget", (route) => (failing ? route.fulfill({ status: 500 }) : route.continue()));
    await v.page.goto(`${site}/termsAndConditions`);
    await v.page.evaluate(([key, id]) => localStorage.setItem(key, id), [VISITOR_KEY, visitorId]);
    await v.page.getByRole("button", { name: "Turn off" }).click({ timeout: 30000 });
    await until(async () => v.counting().some((r) => r.url.endsWith("/forget")), "the first try");
    await sleep(500);
    assert.equal(await storedVisits(visitorId), 1);
    failing = false;
    await v.page.reload();
    await until(async () => !(await storedVisits(visitorId)), "the visit to be deleted");
    await v.context.close();
  });
}

async function secondTab() {
  await check("a second tab follows the answer given in the first", async () => {
    const v = await visitor({ ask: true });
    const other = await v.context.newPage();
    await v.page.goto(stack.web);
    await other.goto(stack.web);
    await notice(other).waitFor({ timeout: 30000 });
    await notice(v.page).getByRole("button", { name: "OK" }).click({ timeout: 30000 });
    await notice(other).waitFor({ state: "detached", timeout: 5000 }).catch(() => notice(other).waitFor({ state: "hidden" }));
    await sleep(800);
    await hide(other);
    await until(async () => collects(v).length, "counting in the second tab");
    await go(v.page, "/termsAndConditions");
    await v.page.getByRole("button", { name: "Turn off" }).click();
    await sleep(800);
    const after = collects(v).length;
    await other.mouse.click(400, 400);
    await go(other, `/events/${stack.eventId}`);
    await sleep(1500);
    await hide(other);
    await sleep(500);
    assert.equal(collects(v).length, after, "the second tab went on sending");
    await v.context.close();
  });
}

async function askFirst() {
  await check('"ask first" sends nothing before OK', async () => {
    await stack.db.collection("platformsettings").updateOne({ key: "platform" }, { $set: { insights: { ask: true } } }, { upsert: true });
    // The server reuses settings for 30 seconds.
    await sleep(31000);
    const v = await visitor();
    await v.page.goto(stack.web);
    await notice(v.page).waitFor({ timeout: 30000 });
    await v.page.mouse.click(400, 400);
    await go(v.page, `/events/${stack.eventId}`);
    await sleep(2000);
    await hide(v.page);
    await sleep(500);
    assert.equal(v.counting().length, 0, "something was sent before OK");
    // A ticket's code is never covered.
    await v.page.evaluate(() => document.body.insertAdjacentHTML("beforeend", '<p data-entry-code id="code">CODE</p>'));
    await notice(v.page).waitFor({ state: "hidden", timeout: 5000 });
    await v.page.evaluate(() => document.getElementById("code").remove());
    await notice(v.page).waitFor({ timeout: 5000 });
    await notice(v.page).getByRole("button", { name: "OK" }).click();
    await sleep(800);
    await hide(v.page);
    await until(async () => collects(v).length, "a batch after OK");
    assert.equal(JSON.parse(collects(v)[0].body).page, "/events/:eventId");
    await v.context.close();
  });
}

try {
  stack = await startStack();
  await mainVisit();
  await refusing();
  await broken("500");
  await broken("blocked");
  await silent("?insights=off starts nothing", async (page) => {
    await page.goto(`${stack.web}/?insights=off`);
    return page;
  });
  await silent("inside a frame starts nothing", async (page) => {
    await page.route(`${stack.web}/__frame`, (route) =>
      route.fulfill({ contentType: "text/html", body: '<iframe src="/" style="width:1200px;height:700px"></iframe>' }));
    await page.goto(`${stack.web}/__frame`);
    return page.frameLocator("iframe");
  });
  await blockedFile();
  await lateBatch();
  await forgetWithoutTracker();
  await secondTab();
  await askFirst();
} catch (error) {
  results.push(`FAIL setup: ${error.stack}`);
  process.exitCode = 1;
} finally {
  await stack?.stop();
  process.stdout.write(`${results.join("\n")}\n`);
}
