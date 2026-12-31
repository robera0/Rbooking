// The phone app in a real browser, against a server and database made for the
// test on this machine. Run: node tests/app.e2e.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { PASSWORD, paidOrder, startStack, until } from "./app.e2e.stack.mjs";
import { openApp, shown, text, button, tab, calls, kept, hardwareBack, fill, swipeBack } from "./app.e2e.page.mjs";

const { ObjectId } = createRequire(fileURLToPath(new URL("../../Server/package.json", import.meta.url)))("mongodb");
const PHONE = "0911234567";
const BUYER = "app-buyer@example.test";

// As if the choice was changed in another tab. null: not answered.
const answerNotice = (page, value) =>
  page.evaluate((newValue) => {
    const key = "paysso-insights-choice";
    if (newValue) localStorage.setItem(key, newValue);
    else localStorage.removeItem(key);
    window.dispatchEvent(new StorageEvent("storage", { key, newValue }));
  }, value);

async function browse(page) {
  await text(page, "Tomorrow").waitFor();
  await until(async () => (await calls(page)).includes("SplashScreen.hide"), "the splash to go");
  assert.equal(await shown(page, ".tabs button").count(), 3);
  const days = shown(page, ".days button");
  assert.equal(await days.count(), 7);
  assert.equal(await days.first().isDisabled(), true, "a day with nothing cannot be chosen");
  // Pick a later day with events.
  await shown(page, ".days button:not([disabled])").nth(1).click();
  await button(page, /Hilm Open Air Cinema/).first().waitFor();
  assert.ok(!(await shown(page, "h1.title").innerText()).includes("Tomorrow"));
  await shown(page, ".days button:not([disabled])").first().click();

  await button(page, "Search").click();
  await fill(page, { "input[type=search]": "rooftop" });
  await button(page, /Rooftop Music/).last().click();
  await button(page, "Buy tickets").waitFor();
  await hardwareBack(page);
  await shown(page, "input[type=search]").waitFor();
  await hardwareBack(page);
  await text(page, "Coming up").waitFor();
  await hardwareBack(page);
  await until(async () => (await calls(page)).includes("App.exitApp"), "back at the root leaves the app");
}

async function buyWithSignUp(stack, page) {
  await button(page, /taste\.a/).click();
  await button(page, "One more").click();
  await button(page, "Buy tickets").click();
  await button(page, "Create account").click();
  await fill(page, { "#auth-fullname": "Abel Buyer", "#auth-email": BUYER, "#auth-password": PASSWORD });
  await shown(page, "button[type=submit]").click();
  // Back at the same choice.
  await button(page, "Buy tickets").waitFor();
  assert.equal(await shown(page, ".step strong").innerText(), "2");
  await fill(page, { "#phone": PHONE });
  await button(page, "Buy tickets").click();
  await text(page, "1,000 Birr").waitFor();
}

async function pay(stack, page) {
  let accept = false;
  await page.route("**/api/auth/ticket/*/verify", async (route) => {
    if (!accept) {
      return route.fulfill({ status: 400, json: { success: false, message: "We could not check this receipt." } });
    }
    const id = new URL(route.request().url()).pathname.split("/").at(-2);
    await stack.db.collection("usertickets").updateOne({ _id: new ObjectId(id) }, { $set: { status: "paid", isVerified: true }, $unset: { expiresAt: "" } });
    return route.fulfill({ json: { success: true, message: "ok" } });
  });
  await fill(page, { "#receipt": "MADEUP0001" });
  await button(page, "Check my payment").click();
  await text(page, "We could not check this receipt.").waitFor();
  accept = true;
  // The server's ticket list is cached; the accepted payment clears it here.
  await button(page, "Check my payment").click();
  await shown(page, 'img[alt="Entry QR code"]').waitFor();
  await text(page, "Lets in 2 people").waitFor();
  // Not answered: no banner over the ticket.
  await answerNotice(page, null);
  await page.waitForTimeout(1500);
  assert.equal(await shown(page, ".insights-notice").count(), 0, "a banner is shown");
  await answerNotice(page, "ok");
  await button(page, "Ticket 2").waitFor();
  await until(async () => (await calls(page)).includes("KeepAwake.keepAwake"), "the screen kept on");
}

async function offlineAndOut(page) {
  await until(async () => (await kept(page))["paysso-tickets"]?.includes('"seats":{"'), "tickets saved with seat codes");
  const stored = await kept(page);
  for (const [key, value] of Object.entries(stored)) {
    assert.ok(key.startsWith("fake-keychain:") || !value.includes("app_"), `a token is kept in ${key}`);
  }
  await page.route("**/api/**", (route) => route.abort());
  await page.reload();
  await tab(page, "tickets");
  await button(page, /taste\.a/).click();
  await shown(page, 'img[alt="Entry QR code"]').waitFor();
  await text(page, /No internet\. Saved on this phone/).waitFor();
  await swipeBack(page);
  await text(page, "Your tickets").waitFor();
  await page.unroute("**/api/**");
  await page.reload();
  await tab(page, "account");
  await button(page, "Sign out").click();
  await button(page, "Sign in").waitFor();
  const after = await kept(page);
  assert.equal(after["paysso-tickets"], undefined);
  assert.equal(after["fake-keychain:capacitor-storage_paysso-session"], undefined);
  await tab(page, "tickets");
  await text(page, "Sign in to see your tickets").waitFor();
}

async function amharicEndedAndDelete(stack, page) {
  await tab(page, "account");
  await button(page, "አማርኛ").click();
  await tab(page, "tickets");
  await text(page, "ትኬቶችዎ").waitFor();
  await tab(page, "account");
  await button(page, "English").click();

  await button(page, "Sign in").click();
  await fill(page, { "#auth-email": BUYER, "#auth-password": PASSWORD });
  await shown(page, "button[type=submit]").click();
  await button(page, "Sign out").waitFor();
  // The server ends the session: signed out, and nothing saved stays.
  await stack.db.collection("appsessions").deleteMany({ userId: (await stack.db.collection("users").findOne({ email: BUYER }))._id });
  await tab(page, "tickets");
  await text(page, "Your session has ended. Please sign in again.").waitFor();
  assert.equal((await kept(page))["paysso-tickets"], undefined);

  await button(page, "Sign in").click();
  await fill(page, { "#auth-email": BUYER, "#auth-password": PASSWORD });
  await shown(page, "button[type=submit]").click();
  await tab(page, "account");
  await button(page, "Delete account").last().click();
  await fill(page, { "#delete-password": "not-the-password" });
  await button(page, "Delete account").last().click();
  await text(page, "Wrong password").waitFor();
  await fill(page, { "#delete-password": PASSWORD });
  await button(page, "Delete account").last().click();
  await text(page, /You still have a ticket for a coming event/).waitFor();
  await button(page, "Delete anyway").click();
  await button(page, "Sign in").waitFor();
  assert.equal((await kept(page))["paysso-tickets"], undefined);
  assert.equal(await stack.db.collection("users").countDocuments({ email: BUYER }), 0);
}

async function buyer(stack) {
  const { page, errors, context } = await openApp(stack);
  await browse(page);
  await buyWithSignUp(stack, page);
  await pay(stack, page);
  await offlineAndOut(page);
  await amharicEndedAndDelete(stack, page);
  assert.deepEqual(errors, []);
  await context.close();
}

async function createOrganizer(stack, page) {
  await tab(page, "account");
  await button(page, "Create organizer account").click();
  await fill(page, {
    "#auth-organizationName": "New Nights", "#auth-firstName": "Hana", "#auth-lastName": "Bekele", "#auth-phone": "0911333444",
    "#auth-email": "new-host@example.test", "#auth-password": PASSWORD,
  });
  await shown(page, "button[type=submit]").click();
  await text(page, "Your events").waitFor();
  await tab(page, "account");
  await button(page, "Organizer details").click();
  await fill(page, { '[id$="-number"]': "0911333444", '[id$="-name"]': "Hana" });
  await button(page, "Save payment accounts").click();
  await button(page, "Saved").waitFor();
  await hardwareBack(page);
  await tab(page, "orgEvents");
}

async function createEvent(stack, page) {
  await button(page, "Create event").click();
  await fill(page, { "#f-name": "Made Up Night" });
  // Unsaved work holds the person here.
  page.once("dialog", (dialog) => dialog.dismiss());
  await hardwareBack(page);
  assert.equal(await shown(page, "#f-name").inputValue(), "Made Up Night");
  await page.locator('input[type="file"]').setInputFiles({ name: "p.jpg", mimeType: "image/jpeg", buffer: stack.posters["rooftop.jpg"] });
  await shown(page, ".photo img").waitFor();
  const date = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  await shown(page, "#f-start").fill(date);
  await shown(page, "#f-start-time").selectOption("19:00");
  await fill(page, { "#f-venue": "Test Hall", "#f-city": "Addis Ababa", '[id^="f-name-"]': "Regular", '[id^="f-price-"]': "200", '[id^="f-capacity-"]': "50" });
  await button(page, "Publish").click();
  await text(page, "Birr from 0 tickets").waitFor();
  return String((await stack.db.collection("events").findOne({ name: "Made Up Night" }))._id);
}

async function sellAndScan(stack, page, eventId) {
  await stack.apiCall("/api/app/register", { fullname: "Door Guest", email: "guest@example.test", password: PASSWORD });
  const order = await paidOrder(stack, { email: "guest@example.test", eventId, quantity: 2 });
  await hardwareBack(page);
  await button(page, /Made Up Night/).click();
  await text(page, "400").waitFor();
  await text(page, "Birr from 2 tickets").waitFor();
  await button(page, "Share").click();
  await until(async () => (await calls(page)).includes("Share.share"), "the share sheet");
  await button(page, "Scan tickets").click();
  await page.evaluate((code) => (window.__phone.scan = code), order.code);
  await button(page, "Scan a ticket").click();
  await text(page, "Let them in").waitFor();
  // With no working reader, the camera in the page takes over.
  await page.evaluate(() => (window.__phone.scanBroken = true));
  await button(page, "Scan next ticket").click();
  await button(page, "Close camera").click();
}

async function organizer(stack) {
  const { page, errors, context } = await openApp(stack);
  await createOrganizer(stack, page);
  const eventId = await createEvent(stack, page);
  await sellAndScan(stack, page, eventId);
  // Sold tickets for a coming event: the account stays.
  await tab(page, "account");
  await button(page, "Delete account").last().click();
  await fill(page, { "#delete-password": PASSWORD });
  await button(page, "Delete account").last().click();
  await text(page, /You have sold tickets/).waitFor();
  await hardwareBack(page);
  await button(page, "Sign out").click();
  await text(page, "Sign in").waitFor();
  assert.deepEqual(errors, []);
  await context.close();
}

// In a plain browser a sign-in lives in memory only.
async function plainBrowser(stack) {
  const { page, errors, context } = await openApp(stack, { phone: false, viewport: { width: 320, height: 640 } });
  await tab(page, "account");
  await button(page, "Create account").click();
  await fill(page, { "#auth-fullname": "Web Person", "#auth-email": "plain@example.test", "#auth-password": PASSWORD });
  await shown(page, "button[type=submit]").click();
  await button(page, "Sign out").waitFor();
  // What was counted is sent as the page is put away.
  const counted = page.waitForResponse("**/api/insights/collect");
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await counted;
  assert.ok(!JSON.stringify(await kept(page)).includes("app_"), "no token in localStorage");
  await page.reload();
  await tab(page, "account");
  await button(page, "Sign in").waitFor();
  assert.deepEqual(errors, []);
  await context.close();
}

async function run(stack, name, journey) {
  try {
    await journey(stack);
    process.stdout.write(`PASS ${name}\n`);
  } catch (error) {
    process.exitCode = 1;
    process.stdout.write(`FAIL ${name}: ${error.message.split("\n").slice(0, 20).join("\n")}\n${error.stack.split("\n").find((l) => l.includes("app.e2e.mjs")) ?? ""}\n`);
    const pages = stack.browser.contexts().flatMap((c) => c.pages());
    if (process.env.SHOT) await Promise.all(pages.map((page, i) => page.screenshot({ path: `${process.env.SHOT}-${name}-${i}.png` })));
  }
}

const stack = await startStack();
try {
  await Promise.all([
    run(stack, "buyer", buyer),
    run(stack, "organizer", organizer),
    run(stack, "plain-browser", plainBrowser),
  ]);
  if (!process.exitCode) {
    const visit = await until(() => stack.db.collection("insightvisits").findOne({ surface: "app" }), "a counted app visit").catch(() => null);
    process.stdout.write(visit ? "PASS app visits are counted\n" : "FAIL no app visit was counted\n");
    if (!visit) process.exitCode = 1;
  }
} finally {
  await stack.stop();
}
