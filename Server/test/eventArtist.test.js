// The "Artist / host" box is on the form for every type of event.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startTestMongo } from "./helpers/testMongo.js";
import { Event } from "../models/events.model.js";
import EventService from "../service/event.service.js";

let mongo;
before(async () => { mongo = await startTestMongo(); });
after(() => mongo.stop());

const base = { status: "published", adminId: new mongoose.Types.ObjectId(), name: "Night", links: { venues: { name: "Hall" } } };

for (const type of ["generic", "concert", "festival"]) {
  test(`${type}: the artist is kept when made and when edited`, async () => {
    const made = await EventService.create({ ...base, type, artist: { name: "Aster", supporting: ["Opener"] } });
    const stored = await Event.findById(made._id).lean();
    assert.equal(stored.artist?.name, "Aster");
    assert.deepEqual(stored.artist?.supporting, ["Opener"]);
    await EventService.findByIdAndUpdate(made._id, { type, artist: { name: "Teddy" } });
    assert.equal((await Event.findById(made._id).lean()).artist?.name, "Teddy");
  });
}

test("odd values from an old edit page do not stop the save or wipe the artist", async () => {
  const made = await EventService.create({ ...base, type: "festival", artist: { name: "Aster" }, durationDays: 2 });
  const saved = await EventService.findByIdAndUpdate(made._id, { name: "New name", familyFriendly: "", durationDays: "undefined", artist: "", category: "" });
  assert.equal(saved.name, "New name");
  assert.equal(saved.artist.name, "Aster");
  assert.equal(saved.durationDays, 2);
});
