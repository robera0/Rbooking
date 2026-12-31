// Sharing an event from the Telegram mini app: a card is asked for, and the
// link in it opens that same event.
// Run: node tests/telegram.share.e2e.mjs   (SHOT=<prefix> also saves a picture)
import assert from "node:assert/strict";
import { startStack } from "./insights.e2e.stack.mjs";

const stack = await startStack();
let failed = 0;
try {
  const context = await stack.browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["clipboard-read", "clipboard-write"] });
  await context.route((url) => url.hostname !== "127.0.0.1", (route) => route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const asked = [];
  await page.route("**/api/telegram/events/*/share", async (route) => {
    asked.push(new URL(route.request().url()).pathname);
    await route.fulfill({ status: 409, json: { success: false, message: "Sample refusal" } });
  });
  // As the shared link opens it: straight on the event, not on the list.
  await page.goto(`${stack.web}/telegram.html?open=e_${stack.eventId}`);
  const button = page.getByRole("button", { name: "Share event" });
  await button.waitFor();
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-share.png` });
  await button.click();
  await page.getByText("Sample refusal").waitFor();
  assert.deepEqual(asked, [`/api/telegram/events/${stack.eventId}/share`]);
  await page.getByRole("button", { name: "Copy link" }).click();
  await page.getByText("Link copied").waitFor();
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-copied.png` });
  const link = await page.evaluate(() => navigator.clipboard.readText());
  assert.equal(link, `https://t.me/PayssoTestBot/app?startapp=e_${stack.eventId}`);
  console.log("PASS the copied link opens the event in the mini app");
  await page.getByRole("button", { name: "Back" }).click();
  await button.waitFor({ state: "detached" });
  console.log("PASS a shared link opens its event, which can be shared again");
} catch (error) {
  failed = 1;
  console.log(`FAIL ${error.message}`);
} finally {
  await stack.stop();
}
process.exit(failed);
