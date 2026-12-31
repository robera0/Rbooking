import test from "node:test";
import assert from "node:assert/strict";
import { emptyForm, formFromEvent, isChanged, newTicket, withDates } from "./eventModel.js";
import { formProblems, needsPayment } from "./eventRules.js";
import { cancelFields, createFields, postponeFields, publishFields, toFormData, updateFields } from "./eventPayload.js";
import { APPROVAL_NEEDED, saveEvent } from "./saveEvent.js";
import { preparePhoto, scaledSize } from "./photo.js";
import { accountProblem } from "./paymentModel.js";

const EVENT = {
  _id: "e1",
  type: "concert",
  name: "Jazz Night",
  desc: "Live",
  status: "published",
  pictures: ["a.jpg", "b.jpg"],
  policies: [{ header: "No smoking" }],
  amenities: { activity: ["Parking"] },
  artist: { name: "Band" },
  links: {
    self: { href: "/events/old-name" },
    attractions: [{ href: "/artists/1" }],
    venues: { name: "Hall", city: "Bole", address: "Road 1", pictures: ["v.jpg"] },
  },
  dates: {
    start: { localDate: "2027-03-01", localTime: "19:00" },
    end: { localDate: "2027-03-01", localTime: "23:00" },
    timezone: "Africa/Addis_Ababa",
    access: { startDateTime: "2027-03-01T15:00:00Z" },
    status: { code: "onsale" },
  },
};
const TICKETS = [
  { _id: "t-reg", name: "Regular", price: 200, totalQuantity: 50, availableQuantity: 40, isActive: true },
  { _id: "t-free", name: "Kids", price: 0, totalQuantity: 5, availableQuantity: 5, isActive: false },
];

test("an edited event loses nothing that the form does not show", () => {
  const form = formFromEvent(EVENT, TICKETS);
  const sent = updateFields(form, EVENT, { existingPictures: EVENT.pictures });
  assert.deepEqual(sent.links, EVENT.links);
  assert.deepEqual(sent.dates.access, EVENT.dates.access);
  assert.equal(sent.dates.start.localTime, "19:00");
  assert.equal(sent.dates.end.localTime, "23:00");
  assert.equal(sent.dates.postponement, undefined);
  assert.deepEqual(sent.existingPictures, ["a.jpg", "b.jpg"]);
  assert.deepEqual(
    sent.priceRanges.map((p) => [p.ticketId, p.type, p.min, p.capacity, p.isActive]),
    [["t-reg", "Regular", 200, 50, true], ["t-free", "Kids", 0, 5, false]],
  );
  for (const field of ["policies", "amenities", "artist", "musicGenre", "type", "status", "invitation", "registrationForm"]) {
    assert.equal(field in sent, false, field);
  }
});

test("a new event is created as a draft, and blank ticket rows are left out", () => {
  const form = { ...emptyForm(), name: " Night Market ", venue: "Hall", startD: "2027-03-01", startT: "19:00" };
  const fields = createFields(form);
  assert.equal(fields.status, "draft");
  assert.equal(fields.links.self.href, "/events/night-market");
  assert.equal(fields.dates.end, undefined);
  assert.deepEqual(updateFields(form, { links: {} }, { existingPictures: [] }).priceRanges, []);
  const body = toFormData(fields);
  assert.equal(body.get("name"), "Night Market");
  assert.equal(JSON.parse(body.get("links")).venues.name, "Hall");
});

test("publish, cancel and postpone always send the pictures back", () => {
  assert.deepEqual(publishFields(EVENT).existingPictures, EVENT.pictures);
  assert.deepEqual(cancelFields(EVENT), { status: "cancelled", existingPictures: EVENT.pictures });
  const sent = postponeFields(EVENT, { startD: "2027-04-01", startT: "19:00", endD: "2027-04-01", endT: "22:00" }, false);
  assert.deepEqual(sent.dates.postponement, { postponed: true, dateTbd: false });
  assert.equal(sent.dates.start.localDate, "2027-04-01");
  assert.deepEqual(sent.existingPictures, EVENT.pictures);
  assert.equal("links" in sent, false);
});

test("the end follows the start by three hours until it is typed", () => {
  const first = withDates(emptyForm(), { startD: "2027-03-01" });
  assert.equal(first.endD, "");
  const timed = withDates(first, { startT: "23:00" });
  assert.deepEqual([timed.endD, timed.endT], ["2027-03-02", "02:00"]);
  const typed = withDates(timed, { endT: "05:00" });
  assert.equal(withDates(typed, { startT: "18:00" }).endT, "05:00");
});

const ready = () => ({
  ...emptyForm(),
  name: "Night",
  venue: "Hall",
  startD: "2027-03-01",
  startT: "19:00",
  endD: "2027-03-01",
  endT: "22:00",
  pictures: ["a.jpg"],
  tickets: [{ ...newTicket(), name: "Regular", price: "100", capacity: "10" }],
});
const fields = (form, options) => formProblems(form, { mode: "publish", payable: true, now: 0, ...options }).map((p) => p.field);

test("form rules, in the order of the fields", () => {
  assert.deepEqual(fields(ready()), []);
  assert.deepEqual(fields(emptyForm()), ["photo", "name", "start", "end", "venue", "ticket"]);
  assert.deepEqual(fields(emptyForm(), { mode: "draft" }), ["name", "start", "venue"]);
  assert.deepEqual(fields({ ...ready(), endT: "18:00" }), ["end"]);
  assert.deepEqual(fields(ready(), { now: Date.parse("2028-01-01") }), ["start"]);
  assert.deepEqual(fields(ready(), { payable: false }), ["payment"]);
  assert.deepEqual(fields(ready(), { payable: false, mode: "draft" }), []);
  assert.deepEqual(fields({ ...ready(), endD: "", endT: "" }, { mode: "live", legacyNoEnd: true }), []);
});

test("ticket rules", () => {
  const form = ready();
  const [ticket] = form.tickets;
  assert.deepEqual(fields({ ...form, tickets: [{ ...ticket, price: "", capacity: "1.5" }] }), [
    `price-${ticket.key}`,
    `capacity-${ticket.key}`,
  ]);
  const free = { ...form, tickets: [{ ...ticket, free: true, price: "" }] };
  assert.deepEqual(fields(free, { payable: false }), []);
  assert.equal(needsPayment(free), false);
  const sold = formProblems({ ...form, tickets: [{ ...ticket, sold: 20 }] }, { mode: "live", payable: true });
  assert.deepEqual(sold[0].values, { count: 20 });
});

test("unsaved changes are noticed", () => {
  const form = formFromEvent(EVENT, TICKETS);
  assert.equal(isChanged(form, { ...form }), false);
  assert.equal(isChanged(form, { ...form, name: "Other" }), true);
  assert.equal(isChanged(form, { ...form, photo: { name: "p.jpg", size: 1 } }), true);
});

// Answers like the server: uploads are added after the pictures sent back.
// `lose` says which requests never arrive.
const server = ({ lose = () => false, code } = {}) => {
  const calls = [];
  const request = async (path, { method, body }) => {
    calls.push({ path, method, body });
    const photo = body.get("pictures");
    if (method === "POST") {
      return { event: { _id: "new", links: JSON.parse(body.get("links")), dates: {}, pictures: photo ? ["up1"] : [] } };
    }
    if (lose(Boolean(photo), calls.length)) throw Object.assign(new Error("offline"), { status: 0 });
    const kept = JSON.parse(body.get("existingPictures"));
    return { code, event: { _id: "new", links: {}, dates: {}, pictures: photo ? [...kept, "up2"] : kept } };
  };
  return { calls, request };
};
const photo = () => new File(["x"], "photo.jpg", { type: "image/jpeg" });

const now = async () => {};
const saving = (request, form, state) => () =>
  saveEvent({ request, form, stored: state.stored, publish: true, onStored: (next) => (state.stored = next), wait: now });
const sent = (calls) => calls.map((c) => `${c.method}${c.body.get("pictures") ? " photo" : ""}`);

test("the event is made without its photo, which follows by itself", async () => {
  const { calls, request } = server();
  const result = await saving(request, { ...ready(), pictures: [], photo: photo() }, { stored: null })();
  assert.deepEqual(sent(calls), ["POST", "PATCH photo", "PATCH"]);
  assert.equal(calls[1].body.get("status"), null);
  assert.equal(calls[2].body.get("status"), "published");
  assert.deepEqual(result.event.pictures, ["up2"]);
});

test("a photo that is lost on the way is sent again", async () => {
  const { calls, request } = server({ lose: (isPhoto, n) => isPhoto && n < 4 });
  const result = await saving(request, { ...ready(), pictures: [], photo: photo() }, { stored: null })();
  assert.deepEqual(sent(calls), ["POST", "PATCH photo", "PATCH photo", "PATCH photo", "PATCH"]);
  assert.deepEqual(result.event.pictures, ["up2"]);
});

test("a photo that never arrives keeps the draft, publishes nothing, and can be sent later", async () => {
  let blocked = true;
  const { calls, request } = server({ lose: (isPhoto) => isPhoto && blocked });
  const state = { stored: null };
  const attempt = saving(request, { ...ready(), pictures: [], photo: photo() }, state);
  await assert.rejects(attempt, /the photo didn’t go through/);
  assert.equal(state.stored.event._id, "new");
  assert.deepEqual(sent(calls), ["POST", "PATCH photo", "PATCH photo", "PATCH photo"]);
  blocked = false;
  await attempt();
  assert.deepEqual(sent(calls).slice(4), ["PATCH photo", "PATCH"]);
});

test("a photo the server refuses is not sent again", async () => {
  const calls = [];
  const request = async (_path, { method }) => {
    calls.push(method);
    if (method === "POST") return { event: { _id: "new", dates: {}, pictures: [] } };
    throw Object.assign(new Error("Only pictures can be uploaded"), { status: 400 });
  };
  await assert.rejects(saving(request, { ...ready(), pictures: [], photo: photo() }, { stored: null }), /Only pictures/);
  assert.deepEqual(calls, ["POST", "PATCH"]);
});

test("a retry after a failed save carries on with the same draft and photo", async () => {
  const { calls, request } = server({ lose: (isPhoto, n) => !isPhoto && n === 3 });
  const attempt = saving(request, { ...ready(), pictures: [], photo: photo() }, { stored: null });
  await assert.rejects(attempt, /offline/);
  await attempt();
  assert.deepEqual(sent(calls), ["POST", "PATCH photo", "PATCH", "PATCH"]);
});

test("a new photo takes the cover's place and keeps the others", async () => {
  const { calls, request } = server({ code: APPROVAL_NEEDED });
  const stored = { event: EVENT, sentPhoto: null };
  const form = { ...formFromEvent(EVENT, TICKETS), photo: photo() };
  const result = await saveEvent({ request, form, stored, publish: false, onStored: () => {} });
  assert.deepEqual(JSON.parse(calls[0].body.get("existingPictures")), ["b.jpg"]);
  assert.deepEqual(result.event.pictures, ["up2", "b.jpg"]);
  assert.equal(result.approvalNeeded, true);
});

test("photos are sized for sending", async () => {
  assert.deepEqual(scaledSize(4000, 3000), { width: 1600, height: 1200 });
  assert.deepEqual(scaledSize(800, 600), { width: 800, height: 600 });
  const small = { type: "image/heic", size: 10 };
  assert.deepEqual(await preparePhoto(small, () => Promise.reject(new Error("cannot"))), { file: small });
  const huge = { type: "image/heic", size: 11 * 1024 * 1024 };
  assert.ok((await preparePhoto(huge, () => Promise.reject(new Error("cannot")))).problem);
  assert.ok((await preparePhoto({ type: "image/svg+xml", size: 1 })).problem);
});

test("payment account checks", () => {
  assert.equal(accountProblem({ provider: "Telebirr", accountNumber: "0911 234 567", receiverName: "Abel" }), null);
  assert.ok(accountProblem({ provider: "CBE", accountNumber: "123", receiverName: "Abel" }).number);
  assert.ok(accountProblem({ provider: "Telebirr", accountNumber: "0911234567", receiverName: "" }).name);
});
