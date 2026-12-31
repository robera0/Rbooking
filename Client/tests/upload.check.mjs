// Runs the packed upload files (unzipped) together, on this machine only.
// paysso.et, api.paysso.et, scanner.paysso.et and usher.paysso.et are answered from here; nothing
// reaches the live sites. Run: node tests/upload.check.mjs <folder with server, site, scan, usher>
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync } from "node:fs";
import { createRequire } from "node:module";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const [root, siteFolder = "site"] = process.argv.slice(2);
const serverCode = fileURLToPath(new URL("../../Server", import.meta.url));
const need = createRequire(path.join(serverCode, "package.json"));
const { MongoClient, ObjectId } = need("mongodb");
const jwt = need("jsonwebtoken");
const SECRET = "made-up-access";
const SHELL = path.join(os.homedir(), "Library/Caches/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-mac-arm64/chrome-headless-shell");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".txt": "text/plain", ".mp4": "video/mp4" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const port = () => new Promise((r) => { const s = net.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
const say = (ok, name, note = "") => { process.stdout.write(`${ok ? "PASS" : "FAIL"} ${name}${note ? ` (${note})` : ""}\n`); if (!ok) process.exitCode = 1; };

const temp = mkdtempSync(path.join(os.tmpdir(), "upload-check-"));
const [dbPort, apiPort] = [await port(), await port()];
const mongoUrl = `mongodb://127.0.0.1:${dbPort}/upload_check`;
const children = [];
const run = (cmd, args, options) => { const c = spawn(cmd, args, { ...options, stdio: ["ignore", "pipe", "pipe"] }); let log = ""; for (const s of [c.stdout, c.stderr]) s.on("data", (d) => { log = `${log}${d}`.slice(-6000); }); children.push(c); return () => log; };
const api = `http://127.0.0.1:${apiPort}`;

const fileFor = (folder, pathname) => { const f = path.join(folder, decodeURIComponent(pathname)); return existsSync(f) && statSync(f).isFile() ? f : path.join(folder, "index.html"); };
const serve = (folder) => (route) => { const f = fileFor(folder, new URL(route.request().url()).pathname); return route.fulfill({ status: 200, contentType: TYPES[path.extname(f)] ?? "application/octet-stream", body: readFileSync(f) }); };
async function toApi(route) {
  const r = route.request(); const u = new URL(r.url());
  const headers = await r.allHeaders(); delete headers.host; delete headers["content-length"]; delete headers.connection;
  const answer = await fetch(`${api}${u.pathname}${u.search}`, { method: r.method(), headers: Object.fromEntries(Object.entries(headers).filter(([k]) => !k.startsWith(":"))), body: ["GET", "HEAD"].includes(r.method()) ? undefined : r.postDataBuffer() ?? undefined, redirect: "manual" });
  const out = Object.fromEntries([...answer.headers].filter(([k]) => !["content-encoding", "content-length", "transfer-encoding"].includes(k)));
  await route.fulfill({ status: answer.status, headers: out, body: Buffer.from(await answer.arrayBuffer()) });
}
async function visitor(browser, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36", ...options });
  await context.route("**/*", (r) => r.abort());
  await context.route("https://paysso.et/**", serve(path.join(root, siteFolder)));
  await context.route("https://scanner.paysso.et/**", serve(path.join(root, "scan")));
  await context.route("https://usher.paysso.et/**", serve(path.join(root, "usher")));
  await context.route("https://api.paysso.et/**", toApi);
  const page = await context.newPage(); const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  return { context, page, errors };
}
let client; let browser;
try {
  run("mongod", ["--dbpath", temp, "--port", String(dbPort), "--bind_ip", "127.0.0.1", "--nounixsocket"]);
  client = await new MongoClient(mongoUrl, { serverSelectionTimeoutMS: 20000 }).connect();
  const db = client.db(); const [adminId, eventId, bossId] = [new ObjectId(), new ObjectId(), new ObjectId()]; const start = new Date(Date.now() + 20 * 86400000);
  await db.collection("adminprofiles").insertOne({ _id: adminId, userId: new ObjectId(), firstName: "T", lastName: "O", phone: "000", email: "o@example.test", organizationName: "Test Org" });
  await db.collection("events").insertOne({ _id: eventId, type: "concert", adminId, name: "Zed Test Night", desc: "Made up.", status: "published", deletedAt: null, pictures: [], createdAt: new Date(), updatedAt: new Date(), dates: { start: { localDate: start.toISOString().slice(0, 10), localTime: "19:00:00", dateTime: start }, status: { code: "onsale" } }, links: { venues: { name: "Test Hall", city: "Addis Ababa" } } });
  await db.collection("tickets").insertOne({ eventId, name: "Regular", price: 100, totalQuantity: 50, availableQuantity: 50, isActive: true });
  await db.collection("users").insertOne({ _id: bossId, fullname: "Boss", email: "boss@example.test", role: "super_admin", status: "active" });
  const code = path.join(root, "server"); if (!existsSync(path.join(code, "node_modules"))) symlinkSync(path.join(serverCode, "node_modules"), path.join(code, "node_modules"));
  const log = run(process.execPath, [path.join(code, "app.js")], { cwd: temp, env: { PATH: process.env.PATH, HOME: temp, NODE_ENV: "production", PORT: String(apiPort), NEW_MONGO: mongoUrl, LOCAL_MONGO: mongoUrl, ACCESS_TOKEN_SECRET: SECRET, REFRESH_TOKEN_SECRET: "made-up-refresh", API_KEY: "made-up", CLIENT_URL: "https://paysso.et", CORS_EXTRA_ORIGINS: "https://scanner.paysso.et", LOG_DIR: path.join(temp, "logs"), MAIL_LOG_FILE: path.join(temp, "mail.log"), GOOGLE_CLIENT_ID: "x", GOOGLE_CLIENT_SECRET: "x", GOOGLE_CALLBACK_URL: "http://127.0.0.1/x" } });
  let up = false; for (let i = 0; i < 100 && !up; i++) { up = await fetch(`${api}/api/ready`).then((r) => r.ok, () => false); if (!up) await sleep(200); }
  say(up, "packed server starts in production mode", up ? "" : log().slice(-800));
  const config = await (await fetch(`${api}/api/config`)).json(); say(config.insights?.on === true, "counting is on by default", JSON.stringify(config.insights));
  const seo = await (await fetch(`${api}/api/seo/page?path=/events/${eventId}`)).json(); say(seo.status === 200 && /Zed Test Night/.test(seo.title), "event has its own title", seo.title);
  const map = await (await fetch(`${api}/api/seo/sitemap.xml`)).text(); say(map.includes(String(eventId)), "site map lists the event");
  browser = await chromium.launch({ executablePath: SHELL });
  const v = await visitor(browser); await v.page.goto("https://paysso.et/?utm_source=instagram&utm_medium=social&utm_campaign=genna-2026");
  await v.page.getByText("Zed Test Night").filter({ visible: true }).first().waitFor({ timeout: 20000 }); say(true, "packed website shows the event");
  await v.page.locator(`a[href*="${eventId}"]:visible`).first().click(); await v.page.waitForURL(/events\//); await sleep(2500); say(/Zed Test Night/.test(await v.page.title()), "browser tab title", await v.page.title());
  // What switching away does: the tracker sends what it has. Leaving at once
  // would cut off this check's stand-in network, not a real browser's.
  await v.page.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }); document.dispatchEvent(new Event("visibilitychange")); });
  let visit; for (let i = 0; i < 40 && !visit; i++) { visit = await db.collection("insightvisits").findOne({ "steps.event_view": { $exists: true } }); if (!visit) await sleep(500); }
  say(visit?.source?.channel === "instagram" && visit?.source?.utmCampaign === "genna-2026", "visit saved with where it came from", JSON.stringify(visit?.source ?? null)); say(v.errors.length === 0, "website has no page errors", v.errors.join("; "));
  const indexes = await db.collection("insightvisits").indexes(); say(indexes.some((i) => i.expireAfterSeconds), "old visits delete themselves");
  const a = await visitor(browser); await a.context.addCookies([{ name: "accessToken", value: jwt.sign({ id: String(bossId), email: "boss@example.test", role: "super_admin" }, SECRET), domain: "api.paysso.et", path: "/", secure: true, sameSite: "None" }]);
  await a.page.goto("https://scanner.paysso.et/#/insights"); await a.page.getByText("Visitors", { exact: true }).first().waitFor({ timeout: 20000 }); say(true, "packed admin panel opens Insights");
  await a.page.goto("https://scanner.paysso.et/#/insights/sources"); await a.page.getByText("genna-2026").first().waitFor({ timeout: 15000 }); say(true, "campaign shows under where people come from"); say(a.errors.length === 0, "admin panel has no page errors", a.errors.join("; "));
  await a.page.goto("https://scanner.paysso.et/#/ushers"); await a.page.getByRole("button", { name: "New account" }).click(); await a.page.getByLabel("Name", { exact: true }).fill("Gate Tester");
  await a.page.getByRole("dialog").getByText("Zed Test Night").click(); await a.page.getByRole("button", { name: "Make account" }).click(); await a.page.getByText("Sign-in for Gate Tester").waitFor({ timeout: 15000 });
  const [website, username, password] = await a.page.locator("dd").allTextContents(); say(website === "https://usher.paysso.et", "admin panel makes a gate staff account");
  // No extra setting on the server: the gate site must be allowed by itself.
  const g = await visitor(browser, { viewport: { width: 390, height: 844 } }); await g.page.goto(website); await g.page.getByLabel("Username").fill(username); await g.page.locator("#password").fill(password); await g.page.getByRole("button", { name: "Sign in" }).click();
  await g.page.getByText("Zed Test Night").click(); await g.page.locator("#typed-code").fill("ORD-none"); await g.page.getByRole("button", { name: "Check", exact: true }).click(); await g.page.getByText("Ticket not found.").waitFor({ timeout: 15000 });
  say(g.errors.length === 0, "packed gate site signs in and checks a ticket", g.errors.join("; "));
} catch (error) { say(false, "check stopped", error.message.split("\n")[0]); } finally {
  await browser?.close().catch(() => {}); await client?.close().catch(() => {});
  for (const c of [...children].reverse()) await new Promise((r) => { if (c.exitCode !== null) return r(); c.once("exit", r); c.kill("SIGTERM"); setTimeout(() => c.kill("SIGKILL"), 6000).unref(); });
  rmSync(temp, { recursive: true, force: true });
}
