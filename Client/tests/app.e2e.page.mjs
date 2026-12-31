// The app opened as on a phone, and what a test does to it.
import { fakePhone } from "./app.e2e.phone.mjs";

// A phone's own name for itself; a test browser's would be taken for a robot.
const AGENT = "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36";

export async function openApp(stack, { phone = true, viewport = { width: 393, height: 852 } } = {}) {
  const context = await stack.browser.newContext({ viewport, hasTouch: true, userAgent: AGENT, permissions: ["clipboard-read", "clipboard-write"] });
  // Nothing outside this machine is reached.
  await context.route((url) => url.hostname !== "127.0.0.1", (route) => route.abort());
  await context.route("**/uploads/**", (route) => {
    const body = stack.picture(route.request().url().split("/").at(-1));
    return body ? route.fulfill({ body, contentType: "image/jpeg" }) : route.abort();
  });
  if (phone) await context.addInitScript(fakePhone);
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(stack.web);
  page.on("response", async (r) => {
    if (r.status() >= 500) errors.push(`${r.status()} ${r.url()} ${await r.text().catch(() => "")}`);
  });
  return { context, page, errors };
}

export const shown = (page, selector) => page.locator(selector).filter({ visible: true });
export const text = (page, value) => page.getByText(value).filter({ visible: true }).first();
export const button = (page, name) => page.getByRole("button", { name, exact: typeof name === "string" });
export const tab = (page, name) => shown(page, `[data-track="tab-${name}"]`).click();
export const calls = (page) => page.evaluate(() => window.__phone.calls.map((c) => c.call));
export const kept = (page) => page.evaluate(() => ({ ...localStorage }));
export const hardwareBack = (page) => page.evaluate(() => window.__phone.emit("App.backButton"));
export const fill = async (page, fields) => {
  for (const [selector, value] of Object.entries(fields)) await shown(page, selector).fill(value);
};

export async function swipeBack(page) {
  const touch = await page.context().newCDPSession(page);
  const send = (type, x) => touch.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y: 500 }] });
  await send("touchStart", 8);
  for (const x of [60, 150, 260, 330]) await send("touchMove", x);
  await send("touchEnd");
}
