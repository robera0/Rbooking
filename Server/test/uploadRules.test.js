import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { startTestMongo } from "./helpers/testMongo.js";
import { app, request, webCookie, draftBody, oid } from "./helpers/organizerApp.js";

const { Event } = await import("../models/events.model.js");

let mongo;
before(async () => {
  mongo = await startTestMongo();
});
after(async () => mongo.stop());

const files = () => new Set(readdirSync("uploads"));
const added = (before_) => [...files()].filter((name) => !before_.has(name));
const settle = () => new Promise((resolve) => setTimeout(resolve, 200));

const post = (attachments) => {
  const call = request(app).post("/api/auth/admin/addEvents").set(webCookie(oid()));
  Object.entries(draftBody()).forEach(([name, value]) => call.field(name, value));
  attachments.forEach(([buffer, filename, contentType]) => call.attach("pictures", buffer, { filename, contentType }));
  return call;
};
const picture = (name = "a.jpg", type = "image/jpeg", bytes = 100) => [Buffer.alloc(bytes, 1), name, type];

const refusedCleanly = async (attachments, message) => {
  const start = files();
  const answer = await post(attachments);
  await settle();
  assert.equal(answer.status, 400);
  assert.match(answer.body.message, message);
  assert.deepEqual(added(start), []);
};

test("pictures are accepted and their temporary files removed", async () => {
  const start = files();
  const answer = await post([picture(), picture("../../evil name.php", "image/png")]);
  await settle();
  assert.equal(answer.status, 200);
  assert.equal(answer.body.event.pictures.length, 2);
  assert.deepEqual(added(start), []);
});

test("SVG and other files are refused, with nothing left behind", async () => {
  await refusedCleanly([picture(), picture("a.svg", "image/svg+xml")], /Only pictures/);
  await refusedCleanly([picture("a.html", "text/html")], /Only pictures/);
});

test("a picture over 10 MB and an eleventh picture are refused", async () => {
  await refusedCleanly([picture(), picture("big.jpg", "image/jpeg", 10 * 1024 * 1024 + 1)], /under 10 MB/);
  await refusedCleanly(Array.from({ length: 11 }, () => picture()), /up to 10/);
});

test("a refused event leaves no file either", async () => {
  const start = files();
  const call = request(app).post("/api/auth/admin/addEvents").set(webCookie(oid())).field("type", "nothing");
  const answer = await call.attach("pictures", Buffer.alloc(10), { filename: "a.jpg", contentType: "image/jpeg" });
  await settle();
  assert.equal(answer.status, 400);
  assert.deepEqual(added(start), []);
  assert.ok(Event);
});

test("the stored name is made by the server", async () => {
  const { upload } = await import("../utils/eventUpload.js");
  const express = (await import("express")).default;
  const probe = express();
  let stored;
  probe.post("/", upload.single("cover"), (req, res) => {
    stored = req.file.filename;
    res.end();
  });
  await request(probe).post("/").attach("cover", Buffer.alloc(4), { filename: "../../../x.html", contentType: "image/png" });
  assert.match(stored, /^[A-Za-z0-9_-]{21}\.png$/);
  (await import("node:fs")).unlinkSync(`uploads/${stored}`);
});
