// The Telegram app sends an event's photo by itself, after the draft is made,
// and may send it again when the first answer was lost.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startTestMongo } from "./helpers/testMongo.js";
import { app, request, bearer, newOrganizer, savePayment, addDraft, patchEvent, tier } from "./helpers/organizerApp.js";

const { imageUploader } = await import("../liberary/index.js");
const { AdminProfile } = await import("../models/adminProfile.model.js");
const { Event } = await import("../models/events.model.js");

let mongo;
const realUpload = imageUploader.uploadMultipleImage;
before(async () => {
  mongo = await startTestMongo();
  imageUploader.uploadMultipleImage = async () => ["https://pictures.example.test/event.jpg"];
});
after(async () => {
  imageUploader.uploadMultipleImage = realUpload;
  await mongo.stop();
});

test("a photo sent by itself is kept once, changes nothing else, and publishing keeps it", async () => {
  const { organizer } = await newOrganizer(1);
  const auth = bearer(organizer);
  await savePayment(organizer);
  await AdminProfile.updateMany({}, { isVerified: true });
  const eventId = (await addDraft(auth)).body.event._id;
  const before = await Event.findById(eventId).lean();
  const sendPhoto = () =>
    request(app).patch(`/api/auth/admin/events/${eventId}`).set(auth)
      .field("existingPictures", "[]").attach("pictures", Buffer.from("x"), { filename: "photo.jpg", contentType: "image/jpeg" });
  for (const answer of [await sendPhoto(), await sendPhoto()]) {
    assert.equal(answer.status, 200);
    assert.deepEqual(answer.body.event.pictures, ["https://pictures.example.test/event.jpg"]);
  }
  const { name, status, desc, type } = await Event.findById(eventId).lean();
  assert.deepEqual({ name, status, desc, type }, { name: before.name, status: before.status, desc: before.desc, type: before.type });
  const pictures = ["https://pictures.example.test/event.jpg"];
  const done = await patchEvent(auth, eventId, { status: "published", priceRanges: [tier(150)], existingPictures: pictures });
  assert.equal(done.status, 200);
  const saved = await Event.findById(eventId).lean();
  assert.deepEqual([saved.status, saved.pictures], ["published", pictures]);
});
