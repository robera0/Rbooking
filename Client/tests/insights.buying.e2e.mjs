// Buys a ticket on the website and in the Telegram app, in a real browser on
// this machine only, and checks that every buying step is counted once.
// Run: node tests/insights.buying.e2e.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { ACCESS_SECRET, startStack } from "./insights.e2e.stack.mjs";

const need = createRequire(fileURLToPath(new URL("../../Server/package.json", import.meta.url)));
const jwt = need("jsonwebtoken");
const { ObjectId } = need("mongodb");
const PHONE = "0911234567";
const RECEIPT = "ZZQ7K2M9XP";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const WANTED = ["event_view", "order_start", "order_made", "pay_view", "pay_copy", "receipt_send", "receipt_refused", "receipt_ok", "ticket_view"];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(test, what, ms = 25000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const value = await test();
    if (value) return value;
    await sleep(300);
  }
  throw new Error(`timed out waiting for ${what}`);
}

async function open(stack, { phone = false } = {}) {
  const context = await stack.browser.newContext({
    viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 900 }, userAgent: phone ? IPHONE : MAC, permissions: ["clipboard-write"],
  });
  await context.route((url) => url.hostname !== "127.0.0.1", (route) => route.abort());
  const bodies = [];
  context.on("request", (r) => r.url().includes("/api/insights/") && bodies.push(r.postData() ?? ""));
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return { context, page, bodies, errors };
}

// The first receipt is really refused by the server. The second is a made-up
// "accepted": the order is marked paid here, as the payment check would do.
async function acceptNext(stack, page) {
  await page.route("**/api/auth/ticket/*/verify", async (route) => {
    const id = new URL(route.request().url()).pathname.split("/").at(-2);
    await stack.db.collection("usertickets").updateOne({ _id: new ObjectId(id) }, { $set: { status: "paid" }, $unset: { expiresAt: "" } });
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, message: "ok" }) });
  });
}

async function payTwice(stack, page) {
  await page.locator('[data-track="copy-payment"]:visible').first().click();
  const receipt = page.locator('input[name="receipt"]:visible');
  const send = page.locator('[data-track="verify-receipt"]:visible');
  await receipt.fill(RECEIPT);
  await send.click();
  await page.locator('[role="alert"]:visible').first().waitFor({ timeout: 40000 });
  await acceptNext(stack, page);
  await until(() => send.isEnabled(), "the receipt button");
  await send.click();
  await sleep(4000);
}

async function verdict(stack, seen, surface) {
  // Hiding the page sends what is waiting.
  await seen.page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const visit = await until(async () => {
    const found = await stack.db.collection("insightvisits").findOne({ surface, "steps.receipt_ok": { $exists: true } });
    return found?.orders?.length ? found : null;
  }, `the ${surface} visit with its order`);
  const counts = await stack.db.collection("insightcounts").find({ surface, kind: "step" }).toArray();
  const times = Object.fromEntries(WANTED.map((name) => [name, counts.filter((c) => c.key === name).reduce((n, c) => n + c.n, 0)]));
  const expected = { ...Object.fromEntries(WANTED.map((name) => [name, 1])), receipt_send: 2 };
  assert.deepEqual(times, expected);
  assert.ok(visit.userId, "the visit knows the signed-in person");
  const stored = JSON.stringify([visit, counts, seen.bodies]);
  for (const secret of [PHONE, PHONE.slice(1), RECEIPT]) assert.ok(!stored.includes(secret), `private value kept: ${secret}`);
  assert.deepEqual(seen.errors, []);
  return counts.filter((c) => c.key.includes(":")).map((c) => c.key).join(", ");
}

async function website(stack) {
  const userId = new ObjectId();
  await stack.db.collection("users").insertOne({ _id: userId, fullname: "Web Buyer", email: "web-buyer@example.test", role: "user", status: "active", isVerified: true });
  const seen = await open(stack);
  const token = jwt.sign({ id: String(userId), email: "web-buyer@example.test", role: "user" }, ACCESS_SECRET, { expiresIn: "1h" });
  await seen.context.addCookies([{ name: "accessToken", value: token, domain: "127.0.0.1", path: "/" }]);
  await seen.page.goto(`${stack.web}/events/${stack.eventId}`);
  await seen.page.locator('input[name="buyer-phone"]:visible').fill(PHONE);
  await seen.page.locator('[data-track="reserve"]:visible').click();
  await payTwice(stack, seen.page);
  // The website confirms first; the ticket itself is one more press.
  await seen.page.getByText("View Ticket").filter({ visible: true }).first().click();
  await sleep(2000);
  return { seen, surface: "web" };
}

async function telegram(stack) {
  const seen = await open(stack, { phone: true });
  await seen.page.goto(`${stack.web}/telegram.html`);
  await seen.page.getByText("Zed Test Night").filter({ visible: true }).first().click();
  const phone = seen.page.locator('input[type="tel"]:visible');
  await phone.waitFor();
  await phone.fill(PHONE);
  await seen.page.locator('[data-track="reserve"]:visible').click();
  await payTwice(stack, seen.page);
  return { seen, surface: "telegram" };
}

const stack = await startStack();
try {
  for (const [name, buy] of [["website", website], ["Telegram app", telegram]]) {
    let seen;
    try {
      const done = await buy(stack);
      seen = done.seen;
      process.stdout.write(`PASS buying on the ${name} (${await verdict(stack, seen, done.surface)})\n`);
    } catch (error) {
      process.exitCode = 1;
      process.stdout.write(`FAIL buying on the ${name}: ${error.message.split("\n").slice(0, 25).join("\n")}\n`);
      const pages = stack.browser.contexts().flatMap((c) => c.pages());
      if (process.env.SHOT && pages.length) await pages.at(-1).screenshot({ path: `${process.env.SHOT}-${name.split(" ")[0]}.png` });
    }
  }
} finally {
  await stack.stop();
}
