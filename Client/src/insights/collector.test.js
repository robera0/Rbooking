import test from "node:test";
import assert from "node:assert/strict";
import { createCollector } from "./collector.js";

const ID = "6b1c0f851ee44857dc44e0b4";

const setup = () => {
  let items = [];
  const left = [];
  const collect = createCollector({ add: (item) => { items = [...items, item]; }, onLeave: (page) => left.push(page) });
  const steps = () => items.filter((i) => i.k === "step").map((i) => i.name);
  return { collect, items: () => items, steps, left };
};

test("a page is viewed once however often it is reported", () => {
  const { collect, items, steps, left } = setup();
  collect({ type: "screen", path: `/events/x-${ID}`, at: 1 });
  collect({ type: "screen", path: `/events/x-${ID}`, at: 2 });
  assert.deepEqual(steps(), ["event_view"]);
  assert.equal(items().filter((i) => i.k === "view").length, 1);
  assert.deepEqual(items()[0], { k: "view", page: "/events/:eventId", eventId: ID, entry: true, at: 1 });
  collect({ type: "screen", path: "/", at: 3 });
  assert.deepEqual(left, ["/events/:eventId"]);
  assert.ok(items().some((i) => i.k === "leave" && i.page === "/events/:eventId"));
});

test("an order is made and paid once per order id", () => {
  const { collect, steps } = setup();
  collect({ type: "screen", path: "/", at: 0 });
  const made = { type: "api", phase: "end", method: "POST", path: `/api/auth/ticket/${ID}/purchase`, status: 201, orderId: ID, at: 1 };
  collect(made);
  collect(made);
  const paid = { type: "api", phase: "end", method: "POST", path: `/api/auth/ticket/${ID}/verify`, status: 200, at: 2 };
  collect(paid);
  collect(paid);
  assert.deepEqual(steps(), ["order_made", "receipt_ok"]);
});

test("failed requests become problems, sign-out answers do not", () => {
  const { collect, items } = setup();
  collect({ type: "screen", path: "/", at: 0 });
  const failed = { type: "api", phase: "end", method: "GET", path: `/api/events/${ID}`, status: 500, requestId: "abcdef012345", at: 1 };
  collect(failed);
  collect({ ...failed, status: 401 });
  const issues = items().filter((i) => i.k === "issue");
  assert.equal(issues.length, 1);
  assert.equal(issues[0].where, "GET /api/events/:id");
  assert.equal(issues[0].requestId, "abcdef012345");
});

test("unknown steps and private admin pages are left out", () => {
  const { collect, items, steps } = setup();
  collect({ type: "screen", path: "/superadmin/users", at: 0 });
  collect({ type: "step", name: "share", details: { how: "copy" }, at: 1 });
  assert.equal(items().length, 0);
  collect({ type: "screen", path: "/", at: 2 });
  collect({ type: "step", name: "hack", details: {}, at: 3 });
  assert.deepEqual(steps(), []);
});

test("errors of the in-app browser and of other websites are left out", () => {
  const { collect, items } = setup();
  collect({ type: "screen", path: "/", at: 0 });
  collect({ type: "issue", kind: "js", text: "Error invoking postMessage: Java object is gone", at: 1 });
  collect({ type: "issue", kind: "js", text: "Script error.", at: 1 });
  collect({ type: "issue", kind: "js", text: "x is undefined", where: "iabjs://script:1", at: 1 });
  collect({ type: "issue", kind: "js", text: "x is undefined", where: "/assets/a.js:1", at: 1 });
  assert.equal(items().filter((i) => i.k === "issue").length, 1);
});

test("no answer is only a problem when the person stayed, on the page it happened", () => {
  let waiting = [];
  let items = [];
  const collect = createCollector({ add: (item) => { items = [...items, item]; }, whenStaying: (work) => { waiting = [...waiting, work]; } });
  collect({ type: "screen", path: "/login", at: 0 });
  collect({ type: "api", phase: "end", method: "GET", path: "/api/events", status: 0, at: 1 });
  assert.equal(items.filter((i) => i.k === "issue").length, 0);
  collect({ type: "screen", path: "/", at: 2 });
  waiting.forEach((work) => work());
  assert.deepEqual(items.filter((i) => i.k === "issue").map((i) => i.page), ["/login"]);
});

test("the names in a refused receipt are not counted", () => {
  const { collect, items } = setup();
  collect({ type: "screen", path: "/", at: 0 });
  collect({ type: "api", phase: "end", method: "POST", path: `/api/auth/ticket/${ID}/verify`, status: 400, message: 'This receipt shows the money went to "Abebe Kebede", but this organizer\'s account name is "Sara".', at: 1 });
  assert.ok(!/Abebe|Sara/.test(JSON.stringify(items())));
  assert.ok(items().some((i) => i.name === "receipt_refused" && i.d.reason === "wrong_receiver"));
});
