// What people on weak connections run into: lost requests, a photo that will
// not send, coming back from Telebirr, and details the phone fills in itself.
// Run: node tests/weak.connection.e2e.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { ACCESS_SECRET, startStack } from "./insights.e2e.stack.mjs";

const need = createRequire(new URL("../../Server/package.json", import.meta.url));
const jwt = need("jsonwebtoken");
const { ObjectId } = need("mongodb");
const SHOTS = process.env.SHOT;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const stack = await startStack();
const { web, db, eventId } = stack;
const seen = (page, selector) => page.locator(`${selector}:visible`).first();
const shot = (page, name) => (SHOTS ? page.screenshot({ path: `${SHOTS}-${name}.png` }) : null);
let people = 0;

async function open({ signedIn = false } = {}) {
  const context = await stack.browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.route((url) => url.hostname !== "127.0.0.1", (route) => route.abort());
  if (signedIn) {
    const number = (people += 1);
    const id = new ObjectId();
    const email = `buyer${number}@example.test`;
    await db.collection("users").insertOne({ _id: id, email, role: "user", status: "active", isVerified: true, isProfileComplete: true });
    await db.collection("userprofiles").insertOne({ userId: id, username: `buyer${number}`, fullName: "Buyer" });
    const value = jwt.sign({ id: String(id), email, role: "user" }, ACCESS_SECRET, { expiresIn: "1h" });
    await context.addCookies([{ name: "accessToken", value, domain: "127.0.0.1", path: "/" }]);
  }
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const asked = [];
  page.on("request", (r) => r.url().includes("/api/") && asked.push(`${r.method()} ${new URL(r.url()).pathname}`));
  return { context, page, asked };
}

const lose = async (context, glob, times) => {
  let left = times;
  await context.route(glob, (route) => {
    if (left <= 0) return route.fallback();
    left -= 1;
    return route.abort("connectionreset");
  });
  return () => { left = 0; };
};
const reserve = async (page) => {
  await seen(page, "#buyer-phone").fill("0911234567");
  await seen(page, '[data-track="reserve"]').click();
};

const checks = {
  async "a signed-in buyer whose sign-in check was lost still gets to pay"() {
    const { context, page } = await open({ signedIn: true });
    await lose(context, "**/api/auth/user", 1);
    await page.goto(`${web}/events/${eventId}`);
    await reserve(page);
    await page.waitForURL("**/tickets_home/verify/**", { timeout: 15000 });
  },
  async "a visitor who is not signed in is still sent to sign in, without waiting"() {
    const { page } = await open();
    await page.goto(`${web}/events/${eventId}`);
    await seen(page, "#buyer-phone").waitFor();
    await sleep(1500);
    await reserve(page);
    await page.waitForURL("**/login", { timeout: 3000 });
  },
  async "without a connection, tickets say so and open again by pressing Try again"() {
    const { context, page } = await open({ signedIn: true });
    const back = await lose(context, "**/api/auth/user", 99);
    await page.goto(`${web}/tickets_home`);
    await seen(page, '[data-track="try-again"]').waitFor({ timeout: 20000 });
    assert.equal(new URL(page.url()).pathname, "/tickets_home");
    await shot(page, "lost");
    back();
    await seen(page, '[data-track="try-again"]').click();
    await page.locator('[data-track="try-again"]').waitFor({ state: "detached", timeout: 10000 });
    await sleep(1000);
    assert.equal(new URL(page.url()).pathname, "/tickets_home");
  },
  async "coming back from Telebirr does not ask for everything again"() {
    const { page, asked } = await open({ signedIn: true });
    await page.goto(`${web}/events/${eventId}`);
    await reserve(page);
    await page.waitForURL("**/tickets_home/verify/**", { timeout: 15000 });
    await sleep(2500);
    asked.length = 0;
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange", { bubbles: true })));
    await sleep(1500);
    assert.deepEqual(asked.filter((r) => r.startsWith("GET")), []);
  },
  async "sign in uses, and keeps, what the phone filled in"() {
    const { page } = await open();
    let sent;
    await page.route("**/api/auth/login", (route) => {
      sent = route.request().postDataJSON();
      return route.fulfill({ status: 404, contentType: "application/json", body: '{"message":"No Paysso account uses this email."}' });
    });
    await page.goto(`${web}/login`);
    await seen(page, "#loginuse-1").waitFor();
    await page.evaluate(() => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      set.call(document.getElementById("loginuse-1"), "a@example.test");
      set.call(document.getElementById("loginuse-2"), "made-up-pass");
    });
    await seen(page, '[data-track="log-in"]').click();
    await seen(page, '[role="alert"]').waitFor();
    assert.deepEqual(sent, { email: "a@example.test", password: "made-up-pass" });
    assert.equal(await seen(page, "#loginuse-1").inputValue(), "a@example.test");
  },
  async "an organizer signs up although the cover photo will not send"() {
    const { context, page } = await open();
    let photos = 0;
    let signup = "";
    await context.route("**/api/auth/profile", (route) => {
      if (route.request().method() !== "PUT") return route.fallback();
      photos += 1;
      return route.abort("connectionreset");
    });
    // The test database has no transactions, so the new account is made here;
    // Server/test/registerAdmin.test.js tests the real one.
    await context.route("**/api/auth/signup/admin", async (route) => {
      signup = String(route.request().postDataBuffer());
      const id = new ObjectId();
      await db.collection("users").insertOne({ _id: id, email: "new-org@example.test", role: "admin", status: "active", isVerified: true });
      await db.collection("adminprofiles").insertOne({ userId: id, firstName: "Test", lastName: "Organizer", phone: "+251911234567", email: "new-org@example.test", organizationName: "New Org", paymentMethods: [] });
      const value = jwt.sign({ id: String(id), role: "admin" }, ACCESS_SECRET, { expiresIn: "1h" });
      await context.addCookies([{ name: "accessToken", value, domain: "127.0.0.1", path: "/" }]);
      return route.fulfill({ status: 201, contentType: "application/json", body: '{"success":true}' });
    });
    await page.goto(`${web}/admin/register`);
    await page.locator('input[name="email"]').waitFor();
    const type = { firstName: "Test", lastName: "Organizer", email: "new-org@example.test", phone: "0911234567", password: "Made-up-1", confirmPassword: "Made-up-1", organizationName: "New Org", city: "Adama", region: "Oromia", streetAddress: "Kebele 04" };
    for (const [name, value] of Object.entries(type)) await page.locator(`input[name="${name}"]`).fill(value);
    await page.locator('select[name="country"]').selectOption({ index: 1 });
    await page.getByText("Select business type").click();
    await page.getByRole("button", { name: "Event Organizer" }).first().click();
    await page.locator('input[type="file"]').setInputFiles("public/P_logo.png");
    await page.locator('img[alt="Cover preview"]').waitFor();
    await page.locator("#registra-14").fill("0911234567");
    await page.locator("#registra-15").fill("Test");
    await page.getByRole("button", { name: "Add", exact: true }).last().click();
    for (const box of await page.locator('input[type="checkbox"]').all()) await box.check({ force: true });
    await shot(page, "form");
    await page.locator('button[type="submit"]').click();
    await page.waitForURL("**/admin/home", { timeout: 15000 });
    assert.ok(signup.includes("new-org@example.test") && signup.includes("Telebirr"));
    assert.ok(!signup.includes("coverPage"), "the sign-up carries no photo");
    await page.getByText("cover photo did not arrive").waitFor({ timeout: 20000 });
    assert.equal(photos, 3);
    await shot(page, "signedup");
  },
};

let failed = 0;
await Promise.all(Object.entries(checks).map(async ([name, check]) => {
  try {
    await check();
    process.stdout.write(`PASS ${name}\n`);
  } catch (error) {
    failed += 1;
    process.stdout.write(`FAIL ${name}\n${error.message.slice(0, 900)}\n`);
  }
}));
await stack.stop();
process.exit(failed ? 1 : 0);
