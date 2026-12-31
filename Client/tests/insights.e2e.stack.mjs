// A throwaway database, server and web page for insights.e2e.mjs. Every setting
// is made up here; the server runs in an empty folder so no .env file is read.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const CLIENT = fileURLToPath(new URL("..", import.meta.url));
const SERVER = path.join(CLIENT, "../Server");
const { MongoClient, ObjectId } = createRequire(path.join(SERVER, "package.json"))("mongodb");
const SHELL = path.join(os.homedir(), "Library/Caches/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-mac-arm64/chrome-headless-shell");

// Made up: signs the Telegram launch data and the sign-in tokens of the tests.
export const ACCESS_SECRET = "e2e-made-up-access";
const BOT_TOKEN = "123456:TEST-made-up-token";
const TELEGRAM = {
  TELEGRAM_BOT_TOKEN: BOT_TOKEN, TELEGRAM_TOKEN_SECRET: "e2e-made-up-telegram", TELEGRAM_WEBHOOK_SECRET: "e2e-made-up-webhook",
  TELEGRAM_BOT_USERNAME: "PayssoTestBot", TELEGRAM_APP_NAME: "app",
};

const freePort = () =>
  new Promise((resolve) => {
    const server = net.createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

async function waitFor(url, what) {
  for (let i = 0; i < 150; i += 1) {
    if (await fetch(url).then((r) => r.ok, () => false)) return;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`${what} did not start`);
}

function start(command, args, options) {
  const child = spawn(command, args, { ...options, stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  const keep = (data) => {
    log = `${log}${data}`.slice(-4000);
  };
  child.stdout.on("data", keep);
  child.stderr.on("data", keep);
  return { child, log: () => log };
}

const stopChild = ({ child }) =>
  new Promise((resolve) => {
    if (child.exitCode !== null) return resolve();
    const hard = setTimeout(() => child.kill("SIGKILL"), 5000);
    child.once("exit", () => {
      clearTimeout(hard);
      resolve();
    });
    child.kill("SIGTERM");
  });

async function seed(db) {
  const adminId = new ObjectId();
  const eventId = new ObjectId();
  const start = new Date(Date.now() + 30 * 86400000);
  await db.collection("adminprofiles").insertOne({ _id: adminId, userId: new ObjectId(), firstName: "Test", lastName: "Organizer", phone: "000", email: "o@example.test", organizationName: "Test Org",
    paymentMethods: [{ provider: "Telebirr", accountNumber: "0900000000", receiverName: "Sample Organizer" }] });
  await db.collection("events").insertOne({
    _id: eventId, type: "concert", adminId, name: "Zed Test Night", desc: "A made-up event.", status: "published",
    deletedAt: null, showAvailability: false, pictures: [], createdAt: new Date(), updatedAt: new Date(),
    dates: { start: { localDate: start.toISOString().slice(0, 10), localTime: "19:00:00", dateTime: start }, timezone: "Africa/Addis_Ababa", status: { code: "onsale" } },
    links: { venues: { name: "Test Hall", city: "Addis Ababa" } },
  });
  await db.collection("tickets").insertOne({ eventId, name: "Regular", price: 100, totalQuantity: 50, availableQuantity: 50, isActive: true });
  return String(eventId);
}

function startServer(temp, port, mongo, web, built) {
  const env = {
    PATH: process.env.PATH, HOME: temp, NODE_ENV: "development", PORT: String(port), NEW_MONGO: mongo, LOCAL_MONGO: mongo,
    ACCESS_TOKEN_SECRET: ACCESS_SECRET, REFRESH_TOKEN_SECRET: "e2e-made-up-refresh", API_KEY: "e2e-made-up",
    CLIENT_URL: web, CORS_EXTRA_ORIGINS: `${web},${built}`, LOG_DIR: path.join(temp, "logs"), MAIL_LOG_FILE: path.join(temp, "mail.log"),
    GOOGLE_CLIENT_ID: "e2e", GOOGLE_CLIENT_SECRET: "e2e", GOOGLE_CALLBACK_URL: "http://127.0.0.1/unused",
    ...TELEGRAM,
  };
  return start(process.execPath, [path.join(SERVER, "app.js")], { cwd: temp, env });
}

const VITE = path.join(CLIENT, "node_modules/vite/bin/vite.js");

// The built website, where a missing file behaves as it does live.
async function serveBuilt(temp, port, api, running) {
  const env = { ...process.env, VITE_API_URL: "", API_PROXY_TARGET: api };
  const out = path.join(temp, "site");
  const build = start(process.execPath, [VITE, "build", "--outDir", out, "--emptyOutDir"], { cwd: CLIENT, env });
  const code = await new Promise((resolve) => build.child.once("exit", resolve));
  if (code !== 0) throw new Error(`build failed\n${build.log()}`);
  running.push(start(process.execPath, [VITE, "preview", "--outDir", out, "--port", String(port), "--strictPort", "--host", "127.0.0.1"], { cwd: CLIENT, env }));
  const site = `http://127.0.0.1:${port}`;
  await waitFor(site, "built site");
  return site;
}

export async function startStack() {
  const temp = mkdtempSync(path.join(os.tmpdir(), "insights-e2e-"));
  const [dbPort, apiPort, webPort, builtPort] = [await freePort(), await freePort(), await freePort(), await freePort()];
  const mongo = `mongodb://127.0.0.1:${dbPort}/insights_e2e`;
  const web = `http://127.0.0.1:${webPort}`;
  const running = [];
  let client;
  let browser;
  const stop = async () => {
    await browser?.close().catch(() => {});
    await client?.close().catch(() => {});
    for (const one of [...running].reverse()) await stopChild(one);
    rmSync(temp, { recursive: true, force: true });
  };
  try {
    running.push(start("mongod", ["--dbpath", temp, "--port", String(dbPort), "--bind_ip", "127.0.0.1", "--nounixsocket"]));
    client = await new MongoClient(mongo, { serverSelectionTimeoutMS: 20000 }).connect();
    const db = client.db();
    const eventId = await seed(db);
    const server = startServer(temp, apiPort, mongo, web, `http://127.0.0.1:${builtPort}`);
    running.push(server);
    await waitFor(`http://127.0.0.1:${apiPort}/api/ready`, "server").catch((error) => {
      throw new Error(`${error.message}\n${server.log()}`);
    });
    // Empty VITE_API_URL: requests go through the proxy, never to a live site.
    running.push(start(process.execPath, [path.join(CLIENT, "node_modules/vite/bin/vite.js"), "--port", String(webPort), "--strictPort", "--host", "127.0.0.1"], {
      cwd: CLIENT, env: { ...process.env, VITE_API_URL: "", API_PROXY_TARGET: `http://127.0.0.1:${apiPort}`, TELEGRAM_DEV_BOT_TOKEN: BOT_TOKEN },
    }));
    await waitFor(web, "vite");
    browser = await chromium.launch({ executablePath: SHELL });
    const api = `http://127.0.0.1:${apiPort}`;
    return { web, db, eventId, browser, stop, builtSite: () => serveBuilt(temp, builtPort, api, running) };
  } catch (error) {
    await stop();
    throw error;
  }
}
