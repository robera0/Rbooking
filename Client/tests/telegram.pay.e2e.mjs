// Paying inside Telegram and the phone app's shared rules: the same steps as
// the website, and the right bank named to the receipt check.
// Run: node tests/telegram.pay.e2e.mjs   (SHOT=<prefix> also saves pictures)
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { startStack } from "./insights.e2e.stack.mjs";

const { ObjectId } = createRequire(new URL("../../Server/package.json", import.meta.url))("mongodb");
const stack = await startStack();
const TELEBIRR = { provider: "Telebirr", accountNumber: "0900000000", receiverName: "Sample Organizer" };
const CBE = { provider: "CBE", accountNumber: "1000000000001", receiverName: "Sample Organizer" };

async function addEvent(name, paymentMethods) {
  const base = await stack.db.collection("events").findOne({ _id: new ObjectId(stack.eventId) });
  const organizer = await stack.db.collection("adminprofiles").findOne({ _id: base.adminId });
  const [adminId, eventId, userId] = [new ObjectId(), new ObjectId(), new ObjectId()];
  await stack.db.collection("adminprofiles").insertOne({ ...organizer, _id: adminId, userId, email: `${eventId}@example.test`, paymentMethods });
  await stack.db.collection("events").insertOne({ ...base, _id: eventId, adminId, name });
  await stack.db.collection("tickets").insertOne({ eventId, name: "Regular", price: 1250, totalQuantity: 50, availableQuantity: 50, isActive: true });
}

async function toPayScreen(eventName, language) {
  const context = await stack.browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["clipboard-read", "clipboard-write"] });
  await context.route((url) => url.hostname !== "127.0.0.1", (route) => route.abort());
  await context.route("**/api/payment-banks", async (route) => {
    // Slow on purpose: a quick person must not beat the bank details.
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.fulfill({ json: { success: true, cbe: true } });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const sent = [];
  await page.route("**/api/auth/ticket/*/verify", async (route) => {
    sent.push(route.request().postDataJSON());
    const id = new URL(route.request().url()).pathname.split("/").at(-2);
    await stack.db.collection("usertickets").updateOne({ _id: new ObjectId(id) }, { $set: { status: "paid" }, $unset: { expiresAt: "" } });
    await route.fulfill({ json: { success: true } });
  });
  await page.goto(`${stack.web}/telegram.html`);
  await page.getByText(eventName).filter({ visible: true }).first().click();
  await page.locator('input[type="tel"]:visible').fill("0911234567");
  await page.locator('[data-track="reserve"]:visible').click();
  await page.locator("#receipt").waitFor();
  return { page, sent, language };
}
const shot = (page, name) => (process.env.SHOT ? page.screenshot({ path: `${process.env.SHOT}-${name}.png`, fullPage: true }) : null);

const checks = {
  async "the amount and the account can be copied, and Telebirr is explained"() {
    const { page, sent } = await toPayScreen("Both Banks Night");
    await shot(page, "telebirr");
    await page.getByRole("button", { name: "Copy amount" }).click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "1250");
    await page.getByRole("button", { name: "Copy number" }).click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "0900000000");
    await page.getByText("Telebirr sends you an SMS after you pay.").waitFor();
    await page.getByRole("button", { name: "CBE", exact: true }).click();
    await page.getByText("Open your CBE transfer receipt").waitFor();
    await shot(page, "cbe");
    await page.locator("#receipt").fill("FT26361ABCDE");
    await page.locator('[data-track="verify-receipt"]').click();
    await page.locator('img[alt="Entry QR code"]:visible, .pass:visible').first().waitFor();
    assert.deepEqual(sent, [{ receiptUrl: "FT26361ABCDE", bank: "cbe" }]);
    assert.equal(page.url().startsWith(`${stack.web}/telegram.html`), true, "stays in Telegram");
  },
  async "an organizer with only CBE: the receipt is checked as CBE"() {
    const { page, sent } = await toPayScreen("Only Cbe Night");
    await page.locator("#receipt").fill("FT26361ABCDE");
    await page.keyboard.press("Enter");
    await page.getByText("CBE account").waitFor();
    assert.deepEqual(sent, [], "nothing is sent before the bank is known");
    await page.locator("#receipt").press("Enter");
    await page.locator('img[alt="Entry QR code"]:visible, .pass:visible').first().waitFor();
    assert.deepEqual(sent, [{ receiptUrl: "FT26361ABCDE", bank: "cbe" }]);
  },
};

let failed = 0;
try {
  await addEvent("Both Banks Night", [TELEBIRR, CBE]);
  await addEvent("Only Cbe Night", [CBE]);
  // One after the other: both use the same test Telegram person.
  for (const [name, check] of Object.entries(checks)) {
    try {
      await check();
      process.stdout.write(`PASS ${name}\n`);
    } catch (error) {
      failed += 1;
      process.stdout.write(`FAIL ${name}\n${error.message.slice(0, 700)}\n`);
      const page = stack.browser.contexts().at(-1)?.pages().at(-1);
      if (page) await shot(page, "failed");
    }
  }
} finally {
  await stack.stop();
}
process.exit(failed ? 1 : 0);
