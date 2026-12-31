// The cover photo an organizer sends after signing up, or from settings.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import mongoose from "mongoose";
import { startTestReplicaSet } from "./helpers/testReplicaSet.js";

const { AdminProfile } = await import("../models/adminProfile.model.js");
const { updateUser } = await import("../controllers/profile.controller.js");
const { imageUploader } = await import("../liberary/index.js");
const { default: redisClient } = await import("../config/redis.js");

let mongo;
const realUpload = imageUploader.uploadMultipleImage;
before(async () => {
  mongo = await startTestReplicaSet();
  imageUploader.uploadMultipleImage = async () => ["https://pictures.example.test/cover.jpg"];
});
after(async () => {
  imageUploader.uploadMultipleImage = realUpload;
  redisClient.disconnect();
  await mongo.stop();
});

test("a new cover photo is saved, and the rest of the profile is kept", async () => {
  const userId = new mongoose.Types.ObjectId();
  await AdminProfile.create({
    userId, email: "o@example.test", firstName: "Reg", lastName: "Test", phone: "+251911000000",
    organizationName: "Reg Events", businessType: "Event Organizer",
    paymentMethods: [{ provider: "Telebirr", accountNumber: "0911000000", receiverName: "Reg" }],
  });
  let status;
  await new Promise((resolve, reject) => {
    const res = { status(code) { status = code; return this; }, json: resolve };
    updateUser({ user: { id: String(userId), role: "admin" }, body: {}, files: { coverPage: [{ path: "/nowhere/cover.jpg" }] } }, res, reject);
  });
  assert.equal(status, 200);
  const saved = await AdminProfile.findOne({ userId }).lean();
  assert.equal(saved.coverPage, "https://pictures.example.test/cover.jpg");
  assert.equal(saved.organizationName, "Reg Events");
  assert.equal(saved.paymentMethods.length, 1);
});
