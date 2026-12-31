// A throwaway database, server and built phone app for app.e2e.mjs, with a
// stand-in for the phone so its native parts are exercised. Every setting is
// made up here; nothing but 127.0.0.1 is reached.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const CLIENT = fileURLToPath(new URL("..", import.meta.url));
const SERVER = path.join(CLIENT, "../Server");
const need = createRequire(path.join(SERVER, "package.json"));
const { MongoClient, ObjectId } = need("mongodb");
const VITE = path.join(CLIENT, "node_modules/vite/bin/vite.js");
const SHELL = path.join(os.homedir(), "Library/Caches/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-mac-arm64/chrome-headless-shell");
export const PASSWORD = "made-up-password-1";
export const DAY = 86_400_000;

const freePort = () =>
  new Promise((resolve) => {
    const server = net.createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

export async function until(test, what, ms = 20_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const value = await test().catch(() => false);
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`timed out waiting for ${what}`);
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

// A sign-up writes two documents in a transaction, which needs a replica set.
async function startDatabase(temp, port, running) {
  running.push(start("mongod", ["--dbpath", temp, "--port", String(port), "--bind_ip", "127.0.0.1", "--replSet", "rs0", "--nounixsocket"]));
  const url = `mongodb://127.0.0.1:${port}/app_e2e?directConnection=true`;
  const client = await new MongoClient(url, { serverSelectionTimeoutMS: 20_000 }).connect();
  await client.db("admin").command({ replSetInitiate: { _id: "rs0", members: [{ _id: 0, host: `127.0.0.1:${port}` }] } });
  await until(async () => (await client.db("admin").command({ hello: 1 })).isWritablePrimary, "the database");
  return { client, url };
}

function startServer(temp, port, mongo, web) {
  const env = {
    PATH: process.env.PATH, HOME: temp, NODE_ENV: "development", PORT: String(port), NEW_MONGO: mongo, LOCAL_MONGO: mongo,
    ACCESS_TOKEN_SECRET: "e2e-made-up-access", REFRESH_TOKEN_SECRET: "e2e-made-up-refresh", API_KEY: "e2e-made-up",
    CLIENT_URL: web, CORS_EXTRA_ORIGINS: web, LOG_DIR: path.join(temp, "logs"), MAIL_LOG_FILE: path.join(temp, "mail.log"),
    GOOGLE_CLIENT_ID: "e2e", GOOGLE_CLIENT_SECRET: "e2e", GOOGLE_CALLBACK_URL: "http://127.0.0.1/unused",
  };
  const images = new URL("./app.e2e.images.mjs", import.meta.url).href;
  return start(process.execPath, ["--import", images, path.join(SERVER, "app.js")], { cwd: temp, env });
}

async function serveApp(temp, port, api, running) {
  const env = { ...process.env, VITE_API_URL: "", API_PROXY_TARGET: api };
  const out = path.join(temp, "www");
  const config = ["--config", "vite.app.config.js", "--outDir", out];
  const build = start(process.execPath, [VITE, "build", ...config, "--emptyOutDir"], { cwd: CLIENT, env });
  const code = await new Promise((resolve) => build.child.once("exit", resolve));
  if (code !== 0) throw new Error(`build failed\n${build.log()}`);
  running.push(start(process.execPath, [VITE, "preview", ...config, "--port", String(port), "--strictPort", "--host", "127.0.0.1"], { cwd: CLIENT, env }));
  await until(async () => (await fetch(`http://127.0.0.1:${port}`)).ok, "the app");
}

// Made-up posters, drawn here so that no picture is fetched from anywhere.
const POSTERS = [
  { name: "taste", size: [800, 1000], from: "#ff5a1f", to: "#ffd21f", words: ["taste.a"] },
  { name: "rooftop", size: [800, 800], from: "#10243f", to: "#2f8f9d", words: ["ROOF", "TOP", "WEEKEND"] },
  { name: "bole", size: [800, 800], from: "#5b1220", to: "#e2a21b", words: ["Bole", "fest"] },
  { name: "cinema", size: [800, 1200], from: "#efe9df", to: "#d9cfbf", words: ["open", "air"], ink: "#8c2f1b" },
];

async function drawPosters(browser) {
  const page = await browser.newPage();
  const drawn = {};
  for (const poster of POSTERS) {
    const data = await page.evaluate(({ size: [width, height], from, to, words, ink }) => {
      const canvas = Object.assign(document.createElement("canvas"), { width, height });
      const g = canvas.getContext("2d");
      const fill = g.createLinearGradient(0, 0, width, height);
      fill.addColorStop(0, from);
      fill.addColorStop(1, to);
      g.fillStyle = fill;
      g.fillRect(0, 0, width, height);
      g.fillStyle = "rgba(0,0,0,0.18)";
      g.beginPath();
      g.arc(width * 0.8, height * 0.2, width * 0.35, 0, 7);
      g.fill();
      g.fillStyle = ink ?? "#fff";
      g.font = "900 150px sans-serif";
      words.forEach((word, index) => g.fillText(word, 60, height - 90 - (words.length - 1 - index) * 160, width - 120));
      return canvas.toDataURL("image/jpeg", 0.85).split(",")[1];
    }, poster);
    drawn[`${poster.name}.jpg`] = Buffer.from(data, "base64");
  }
  await page.close();
  return drawn;
}

const addisDate = (ms) => new Date(ms + 3 * 3_600_000).toISOString().slice(0, 10);

async function addEvent(db, adminId, { name, venue, days, time = "19:00", poster, tiers, ...more }) {
  const _id = new ObjectId();
  const localDate = addisDate(Date.now() + days * DAY);
  await db.collection("events").insertOne({
    _id, type: "concert", adminId, name, desc: more.desc ?? "Doors open early. Bring your ticket on your phone.", status: "published",
    deletedAt: null, showAvailability: true, pictures: poster ? [`uploads/${poster}.jpg`] : [], createdAt: new Date(), updatedAt: new Date(),
    dates: { start: { localDate, localTime: `${time}:00`, dateTime: new Date(`${localDate}T${time}:00+03:00`) }, timezone: "Africa/Addis_Ababa", status: { code: "onsale" } },
    links: { venues: { name: venue, city: "Addis Ababa" } },
  });
  await db.collection("tickets").insertMany(
    tiers.map(([tier, price, left]) => ({ eventId: _id, name: tier, price, totalQuantity: left, availableQuantity: left, isActive: true })),
  );
  return String(_id);
}

export const LONG_NAME = "Addis Ababa International Rooftop Music, Food and Culture Festival Weekend";

async function seed(db, apiCall) {
  const host = await apiCall("/api/app/register-organizer", {
    organizationName: "Selam Events", phone: "0911000000", firstName: "Selam", lastName: "Tesfaye", email: "host@example.test", password: PASSWORD,
  });
  await apiCall("/api/app/organizer/payment", { paymentMethods: [{ provider: "Telebirr", accountNumber: "0911000000", receiverName: "Selam Tesfaye" }] }, host.token, "PUT");
  const user = await db.collection("users").findOne({ email: "host@example.test" });
  const adminId = (await db.collection("adminprofiles").findOne({ userId: user._id }))._id;
  const events = [
    { name: "ቴስታ | taste.a", venue: "Jackros Apartment", days: 1, time: "16:00", poster: "taste", tiers: [["Regular", 500, 40]] },
    { name: "Sunday market session", venue: "Bole up town", days: 1, time: "18:00", tiers: [["Regular", 300, 80]] },
    { name: LONG_NAME, venue: "Skylight Hotel rooftop, Africa Avenue", days: 4, poster: "rooftop", tiers: [["Early bird", 350, 100], ["Regular", 600, 100]] },
    { name: "Hilm Open Air Cinema", venue: "6 kilo Dako restaurant", days: 4, time: "18:30", poster: "cinema", tiers: [["Regular", 250, 60]] },
    { name: "Morning yoga", venue: "Friendship Park", days: 6, time: "07:00", tiers: [["Free", 0, 30]] },
    { name: "Bole fest", venue: "Nova afterhour", days: 15, time: "14:00", poster: "bole", tiers: [["Regular", 500, 42], ["VIP", 1200, 8]] },
  ];
  const ids = {};
  for (const event of events) ids[event.name] = await addEvent(db, adminId, event);
  return { ids, adminId };
}

/** A paid order made straight in the database, as after a checked receipt. */
export async function paidOrder(stack, { email, eventId, quantity = 1 }) {
  const user = await stack.db.collection("users").findOne({ email });
  const ticket = await stack.db.collection("tickets").findOne({ eventId: new ObjectId(eventId) });
  const _id = new ObjectId();
  const orderNo = `ORD-${String(_id).slice(-10)}`;
  const qrCode = await need("qrcode").toDataURL(JSON.stringify({ userTicketId: _id, token: orderNo }), { width: 600, margin: 2 });
  await stack.db.collection("usertickets").insertOne({
    _id, userId: user._id, ticketId: ticket._id, ticketType: ticket.name, quantity, orderNo, qrCode, status: "paid", isVerified: true,
    totalAmount: ticket.price * quantity, checked: { checkedIn: false }, seatCheckIns: [], createdAt: new Date(), updatedAt: new Date(),
  });
  return { id: String(_id), code: JSON.stringify({ userTicketId: _id, token: orderNo }) };
}

export async function startStack() {
  const temp = mkdtempSync(path.join(os.tmpdir(), "app-e2e-"));
  const [dbPort, apiPort, webPort] = [await freePort(), await freePort(), await freePort()];
  const web = `http://127.0.0.1:${webPort}`;
  const api = `http://127.0.0.1:${apiPort}`;
  const running = [];
  let client;
  let browser;
  const stop = async () => {
    await browser?.close().catch(() => {});
    await client?.close().catch(() => {});
    for (const one of [...running].reverse()) await stopChild(one);
    rmSync(temp, { recursive: true, force: true });
  };
  const apiCall = async (route, body, token, method = "POST") => {
    const response = await fetch(`${api}${route}`, {
      method,
      headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
      body: body && JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(`${route}: ${data.message}`);
    return data;
  };
  try {
    const database = await startDatabase(temp, dbPort, running);
    client = database.client;
    const db = client.db();
    const server = startServer(temp, apiPort, database.url, web);
    running.push(server);
    await until(async () => (await fetch(`${api}/api/ready`)).ok, "the server", 30_000).catch((error) => {
      throw new Error(`${error.message}\n${server.log()}`);
    });
    const [seeded] = await Promise.all([seed(db, apiCall), serveApp(temp, webPort, api, running)]);
    browser = await chromium.launch({ executablePath: SHELL });
    const posters = await drawPosters(browser);
    const picture = (name) => {
      const uploaded = path.join(temp, "uploads", name);
      return posters[name] ?? (existsSync(uploaded) ? readFileSync(uploaded) : null);
    };
    return { web, api, db, browser, stop, apiCall, picture, posters, ...seeded };
  } catch (error) {
    await stop();
    throw error;
  }
}
