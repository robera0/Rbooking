// A new buyer goes through Google sign in and comes back to the same event with
// their choice kept. Also the organizer's page and quick "+" presses. Google is
// played by this file; nothing leaves this machine.
// Run: node tests/buyer.return.e2e.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { ACCESS_SECRET, startStack } from "./insights.e2e.stack.mjs";

const need = createRequire(fileURLToPath(new URL("../../Server/package.json", import.meta.url)));
const jwt = need("jsonwebtoken");
const { ObjectId } = need("mongodb");
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const SHOTS = process.env.SHOT;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const stack = await startStack();
const { web, db, eventId } = stack;
const seen = (page, selector) => page.locator(`${selector}:visible`).first();
const shot = (page, name) => (SHOTS ? page.screenshot({ path: `${SHOTS}-${name}.png` }) : null);

async function open() {
  const context = await stack.browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: IPHONE });
  await context.route((url) => url.hostname !== "127.0.0.1", (route) => route.abort());
  const page = await context.newPage();
  const errors = [];
  const asked = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (r) => r.url().includes("/api/") && asked.push(new URL(r.url()).pathname));
  return { context, page, errors, asked };
}

// Google's own pages, and a brand new account at the end of them.
async function playGoogle({ context, page }) {
  const userId = new ObjectId();
  await db.collection("users").insertOne({ _id: userId, email: "new-buyer@example.test", role: "user", status: "active", isVerified: true, isProfileComplete: false });
  await db.collection("userprofiles").insertOne({ userId, username: "newbuyer", fullName: "New Buyer" });
  await page.route("**/api/auth/google", async (route) => {
    await sleep(1500);
    await route.fulfill({ status: 302, headers: { Location: `${web}/google-auth?isNewUser=true&code=made-up` } });
  });
  await page.route("**/api/auth/google/exchange", async (route) => {
    const value = jwt.sign({ id: String(userId), email: "new-buyer@example.test", role: "user" }, ACCESS_SECRET, { expiresIn: "1h" });
    await context.addCookies([{ name: "accessToken", value, domain: "127.0.0.1", path: "/" }]);
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true }) });
  });
}

const checks = {
  async "a new buyer returns from Google to the same event and choice"() {
    const visitor = await open();
    const { page, errors, asked } = visitor;
    await playGoogle(visitor);
    await page.goto(`${web}/events/${eventId}?ref=ABEL25`);
    await seen(page, '[aria-label="One ticket more"]').click();
    assert.ok(!asked.includes("/api/events") && !asked.includes("/api/featuredEvents"), "no event lists on an event page");
    await seen(page, "#buyer-phone").fill("0911234567");
    await seen(page, '[data-track="reserve"]').click();
    await page.waitForURL("**/login");
    const google = seen(page, '[data-track="google-sign-in"]');
    // The page cannot be asked while it is leaving, so it notes the text itself.
    await google.evaluate((button) => {
      new MutationObserver(() => sessionStorage.setItem("said", button.textContent)).observe(button, { subtree: true, childList: true, characterData: true });
    });
    await google.click({ noWaitAfter: true });
    await page.waitForURL("**/complete-profile", { timeout: 20000 });
    await page.waitForFunction(() => document.querySelector('input[name="fullName"]')?.value === "New Buyer", null, { timeout: 15000 });
    assert.equal(await page.evaluate(() => sessionStorage.getItem("said")), "Opening Google…");
    await shot(page, "profile");
    await seen(page, '[data-track="skip-profile"]').click();
    await page.waitForURL(`**/events/*${eventId}*`);
    await seen(page, "#buyer-phone").waitFor();
    assert.equal(await seen(page, "#buyer-phone").inputValue(), "0911234567");
    assert.equal(await seen(page, '[aria-label="Number of tickets"]').inputValue(), "2");
    await shot(page, "back");
    await seen(page, '[data-track="reserve"]').click();
    await page.waitForURL("**/tickets_home/verify/**", { timeout: 20000 });
    const order = await db.collection("usertickets").findOne({});
    assert.equal(order.quantity, 2);
    assert.deepEqual(errors, []);
    await visitor.context.close();
  },
  async "an empty phone gets a hint, not an error, and quick presses are not angry"() {
    const visitor = await open();
    const { page } = visitor;
    const userId = new ObjectId();
    await db.collection("users").insertOne({ _id: userId, email: "b2@example.test", role: "user", status: "active", isVerified: true, isProfileComplete: true });
    await db.collection("userprofiles").insertOne({ userId, username: "b2", fullName: "Second Buyer" });
    const value = jwt.sign({ id: String(userId), email: "b2@example.test", role: "user" }, ACCESS_SECRET, { expiresIn: "1h" });
    await visitor.context.addCookies([{ name: "accessToken", value, domain: "127.0.0.1", path: "/" }]);
    await page.goto(`${web}/events/${eventId}`);
    const more = seen(page, '[aria-label="One ticket more"]');
    await more.waitFor();
    await sleep(3000);
    for (let i = 0; i < 4; i += 1) await more.click();
    await seen(page, '[data-track="reserve"]').click();
    await page.getByText("One last thing").filter({ visible: true }).waitFor();
    assert.equal(await page.locator('#buyer-phone ~ [role="alert"]').count(), 0);
    await shot(page, "phone");
    await sleep(1500);
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    let clicks = [];
    for (let i = 0; i < 50 && !clicks.length; i += 1) {
      await sleep(500);
      clicks = await db.collection("insightcounts").find({ kind: "button", key: "One ticket more", n: { $gte: 4 } }).toArray();
    }
    const visit = await db.collection("insightvisits").findOne({ userId });
    assert.ok(clicks.reduce((n, c) => n + c.n, 0) >= 4, "the clicks were counted");
    assert.ok(visit, "the visit was saved");
    assert.deepEqual([visit.trouble?.dead ?? 0, visit.trouble?.rage ?? 0], [0, 0]);
    await visitor.context.close();
  },
  async "an unknown email is told so, and the organizer has a page"() {
    const { context, page, errors } = await open();
    await page.goto(`${web}/login`);
    await page.fill('input[name="email"]', "nobody@example.test");
    await page.fill('input[name="password"]', "made-up-word");
    await seen(page, '[data-track="log-in"]').click();
    await page.getByText("No Paysso account uses this email").waitFor();
    await page.goto(`${web}/events/${eventId}`);
    await seen(page, '[data-track="organizer-page"]').click();
    await page.waitForURL("**/organizers/test-org-*");
    await page.getByRole("heading", { name: "Test Org" }).waitFor();
    await page.getByText("Zed Test Night").first().waitFor();
    assert.equal(await page.evaluate(() => window.scrollY), 0);
    await sleep(800);
    assert.equal(await page.title(), "Test Org: events and tickets | Paysso");
    await shot(page, "organizer");
    await page.goto(`${web}/organizers/x-${new ObjectId()}`);
    await page.getByText("This organizer has no public events").waitFor();
    assert.deepEqual(errors, []);
    await context.close();
  },
};

try {
  for (const [name, check] of Object.entries(checks)) {
    await check().then(
      () => process.stdout.write(`PASS ${name}\n`),
      async (error) => {
        process.exitCode = 1;
        process.stdout.write(`FAIL ${name}: ${error.message.split("\n").slice(0, 12).join("\n")}\n`);
        const pages = stack.browser.contexts().flatMap((c) => c.pages());
        if (pages.length) await shot(pages.at(-1), "failed");
      },
    );
  }
} finally {
  await stack.stop();
}
