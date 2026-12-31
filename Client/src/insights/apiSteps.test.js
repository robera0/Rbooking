import test from "node:test";
import assert from "node:assert/strict";
import { refusalReason, stepsForApi } from "./apiSteps.js";
import { requestInfo, responseInfo } from "./apiInfo.js";

const ID = "6b1c0f851ee44857dc44e0b4";
const names = (list) => list.map((s) => s.name);

test("the server's sentences become short reason codes", () => {
  const cases = [
    ["Invalid amount. Expected 500, but receipt shows 300", "wrong_amount"],
    ["Invalid receiver name on receipt", "wrong_receiver"],
    ["This payment was not sent to the organizer's CBE account", "wrong_receiver"],
    ["This receipt has already been used.", "already_used"],
    ["Could not verify this CBE receipt. Check the link and try again.", "not_found"],
    ["This payment was made before this order. Contact the organizer if you believe it is right.", "too_old"],
    ["We could not check this receipt. Telebirr may be slow. Wait a minute and try again.", "service_slow"],
    ["CBE is still checking this receipt. Try again in a minute.", "service_slow"],
    ["This order expired. Please book the ticket again.", "expired"],
    ["Something new 0911234567", "other"],
  ];
  for (const [message, code] of cases) assert.equal(refusalReason(message, 400), code, message);
  assert.equal(refusalReason("", 0), "service_slow");
});

test("buying steps come from the requests", () => {
  const buy = requestInfo("post", `/api/auth/ticket/${ID}/purchase`, { phone: "0911234567" });
  assert.deepEqual(names(stepsForApi({ ...buy, phase: "start" }, "/events/:eventId")), ["order_start"]);
  const made = responseInfo({ userTicket: { _id: ID } }, 201);
  assert.deepEqual(stepsForApi({ ...buy, ...made, phase: "end" }, "/events/:eventId"), [{ name: "order_made", details: { orderId: ID } }]);

  const check = requestInfo("POST", `/api/auth/ticket/${ID}/verify`);
  assert.deepEqual(names(stepsForApi({ ...check, phase: "start" }, "tg:/pay")), ["receipt_send"]);
  const refused = responseInfo({ message: "Invalid amount. Expected 5" }, 400);
  assert.deepEqual(stepsForApi({ ...check, ...refused, phase: "end" }, "tg:/pay"), [{ name: "receipt_refused", details: { reason: "wrong_amount" } }]);
});

test("sign in, sign up, save and scan", () => {
  const login = requestInfo("post", "/api/auth/login", { password: "secret" });
  assert.deepEqual(stepsForApi({ ...login, phase: "start" }, "/login"), [{ name: "signin_try", details: { method: "password" } }]);
  assert.deepEqual(stepsForApi({ ...login, phase: "end", status: 400, message: "Invalid email or password" }, "/login"), [{ name: "signin_fail", details: { reason: "wrong_details" } }]);
  const signup = requestInfo("post", "/api/auth/signup/user");
  assert.deepEqual(names(stepsForApi({ ...signup, phase: "end", status: 201 }, "/sign_up")), ["signup_ok"]);
  const save = requestInfo("post", "/api/auth/wishlist/add", JSON.stringify({ eventId: ID }));
  assert.deepEqual(stepsForApi({ ...save, phase: "end", status: 200 }, "/"), [{ name: "save", details: { eventId: ID } }]);
  const scan = requestInfo("patch", "/api/auth/tickets/qr");
  assert.deepEqual(names(stepsForApi({ ...scan, phase: "end", status: 200 }, "tg:/scan")), ["org_scan"]);
});

test("publishing counts only on the create-event screens", () => {
  const body = new FormData();
  body.append("status", "published");
  const publish = requestInfo("patch", `/api/auth/admin/events/${ID}`, body);
  assert.deepEqual(names(stepsForApi({ ...publish, phase: "end", status: 200 }, "/admin/events/add")), ["org_published"]);
  assert.deepEqual(stepsForApi({ ...publish, phase: "end", status: 200 }, "/admin/events/:eventId"), []);
  assert.deepEqual(stepsForApi({ ...publish, phase: "start" }, "tg:/eventForm"), [{ name: "org_create_step", details: { step: "publish" } }]);
});

test("nothing typed is carried from a request", () => {
  const info = requestInfo("post", "/api/auth/login?x=1", JSON.stringify({ email: "a@b.com", password: "hunter2" }));
  assert.ok(!JSON.stringify(info).includes("hunter2"));
  assert.equal(info.path, "/api/auth/login");
  assert.equal(responseInfo({}, 500, { "x-request-id": "abcdef012345" }).requestId, "abcdef012345");
  assert.equal(responseInfo({}, 500, { "x-request-id": "nope" }).requestId, "");
});
