import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { startTestMongo } from "./helpers/testMongo.js";
import { withPeople } from "../service/logPeople.service.js";
import { UserModel } from "../models/user.model.js";
import { ProfileModel } from "../models/profile.model.js";
import { UserTicketModel } from "../models/userTicket.model.js";

let mongo;
before(async () => {
  mongo = await startTestMongo();
});
after(() => mongo.stop());
beforeEach(() =>
  Promise.all([UserModel, ProfileModel, UserTicketModel].map((m) => m.collection.deleteMany({}))));

const addUser = async (email, phone) => {
  const { insertedId } = await UserModel.collection.insertOne({ email });
  if (phone) await ProfileModel.collection.insertOne({ userId: insertedId, phone });
  return insertedId;
};

test("a request and a payment check show who it was", async () => {
  const id = await addUser("selam@example.com", "0911223344");
  const [request, check, nobody] = await withPeople([
    { user: { id: String(id) } }, { verifier: { userId: String(id) } }, { text: "x" },
  ]);
  const person = { email: "selam@example.com", phone: "0911223344" };
  assert.deepEqual(request.person, person);
  assert.deepEqual(check.person, person);
  assert.deepEqual(nobody, { text: "x" });
});

test("the phone on the buyer's own order comes first, never another person's", async () => {
  const id = await addUser("selam@example.com", "0911223344");
  const other = await addUser("abel@example.com", "0900000001");
  const { insertedId } = await UserTicketModel.collection.insertOne({ userId: id, phone: "0922000000" });
  const ticket = { userTicketId: String(insertedId) };
  const [mine, theirs] = await withPeople([
    { verifier: { userId: String(id) }, ticket }, { verifier: { userId: String(other) }, ticket },
  ]);
  assert.equal(mine.person.phone, "0922000000");
  assert.equal(theirs.person.phone, "0900000001");
});

test("a Telegram buyer has no made-up email, and a bad id is left alone", async () => {
  const id = await addUser("tg1@telegram.invalid");
  const [telegram, bad] = await withPeople([{ user: { id: String(id) } }, { user: { id: "nope" } }]);
  assert.deepEqual(telegram.person, { email: "", phone: "", telegram: true });
  assert.equal(bad.person, undefined);
});
