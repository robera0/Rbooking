import test from "node:test";
import assert from "node:assert/strict";
import { splitEvents } from "./events.js";
import { money, percent, salesSummary } from "./numbers.js";
import { shareRoute } from "./share.js";
import { outcomeFromError, outcomeFromSuccess, readQr } from "./scanAnswers.js";
import { createScanSession } from "./scanSession.js";

const NOW = Date.parse("2027-01-09T18:00:00Z");
const event = (name, start, extra = {}) => ({ _id: name, name, dates: { start: { dateTime: start } }, ...extra });
const names = (list) => list.map((item) => item.name);

test("today and upcoming come first by date, past ones newest first", () => {
  const { current, past } = splitEvents(
    [
      event("later", "2027-02-01T16:00:00Z"),
      event("old", "2026-11-01T16:00:00Z"),
      event("this morning", "2027-01-09T05:00:00Z"),
      event("recent", "2027-01-02T16:00:00Z"),
      event("tbd", "2026-12-01T16:00:00Z", { dates: { dateTbd: true, status: { code: "postponed" } } }),
      event("soon", "2027-01-12T16:00:00Z"),
    ],
    NOW,
  );
  assert.deepEqual(names(current), ["this morning", "soon", "later", "tbd"]);
  assert.deepEqual(names(past), ["recent", "old"]);
});

test("an event that runs past midnight stays current until it ends", () => {
  const long = event("festival", "2027-01-07T10:00:00Z");
  const dates = { ...long.dates, end: { dateTime: "2027-01-10T10:00:00Z" } };
  assert.deepEqual(names(splitEvents([{ ...long, dates }], NOW).current), ["festival"]);
  assert.deepEqual(splitEvents(undefined, NOW), { current: [], past: [] });
});

test("percentages stay between 0 and 100", () => {
  assert.equal(percent(112, 150), 75);
  assert.equal(percent(5, 0), 0);
  assert.equal(percent(9, 5), 100);
  assert.equal(percent(undefined, 5), 0);
});

test("the summary uses only the server's figures", () => {
  const summary = salesSummary({
    totals: { tickets: 142, netRevenue: 92000, refunded: 0 },
    byTicketType: [{ capacity: 150 }, { capacity: 50 }],
  });
  assert.deepEqual(summary, { sold: 142, capacity: 200, money: 92000, refunded: 0, checkedIn: null });
  assert.equal(salesSummary({ totals: { tickets: 1, netRevenue: 0, checkedIn: 0 }, byTicketType: [] }).checkedIn, 0);
});

test("sharing uses the prepared message when Telegram can, else a share link", () => {
  const answer = { preparedId: "abc", link: "https://t.me/b/a?startapp=e_1", text: "Jazz & more" };
  assert.deepEqual(shareRoute(answer, true), { kind: "prepared", id: "abc" });
  const fallback = {
    kind: "link",
    url: "https://t.me/share/url?url=https%3A%2F%2Ft.me%2Fb%2Fa%3Fstartapp%3De_1&text=Jazz%20%26%20more",
  };
  assert.deepEqual(shareRoute(answer, false), fallback);
  assert.deepEqual(shareRoute({ ...answer, preparedId: "" }, true), fallback);
});

test("only a Paysso ticket QR is read", () => {
  assert.deepEqual(readQr('{"userTicketId":"1","token":"ORD-1","x":2}'), { userTicketId: "1", token: "ORD-1" });
  for (const junk of ["", "ORD-1", "null", "5", '{"token":"a"}', "https://paysso.et"]) assert.equal(readQr(junk), null);
});

const SCAN = { buyer: "Sample Guest", ticketName: "Regular", quantity: 1, orderQuantity: 2, orderNo: "A1", amount: 500 };

test("a yes from the server admits, with who and how many", () => {
  const outcome = outcomeFromSuccess({ success: true, message: "Admit 1 person (1 of 2 in)", scan: SCAN });
  assert.equal(outcome.kind, "admit");
  assert.equal(outcome.name, "Sample Guest");
  assert.equal(outcome.count, 1);
  assert.equal(outcome.total, 2);
  const invited = outcomeFromSuccess({ success: true, type: "invitation", invitation: { guestName: "Guest Two" } });
  assert.deepEqual([invited.kind, invited.name, invited.count, invited.invitation], ["admit", "Guest Two", 1, true]);
  // A 200 that is not the server's answer (a captive portal) admits nobody.
  assert.equal(outcomeFromSuccess({}).kind, "unknown");
});

const failure = (status, body = {}) => Object.assign(new Error("generic"), { status, body });

test("only the server's sentence is a refusal", () => {
  const used = outcomeFromError(failure(409, { message: "Ticket already scanned", scan: SCAN, scannedAt: "2027-01-09T16:15:00Z" }));
  assert.equal(used.kind, "refused");
  assert.equal(used.message, "Ticket already scanned");
  assert.equal(used.name, "Sample Guest");
  assert.equal(used.scannedAt, "2027-01-09T16:15:00Z");
  assert.equal(outcomeFromError(failure(403, { message: "This ticket is for another organizer's event" })).kind, "refused");
  for (const unsure of [failure(0), failure(500, { message: "x" }), failure(429, { message: "x" }), failure(401, { message: "x" }), failure(403), new Error("?")]) {
    assert.equal(outcomeFromError(unsure).kind, "unknown");
  }
});

const QR = (token) => JSON.stringify({ userTicketId: "1", token });
const fakeSend = (...answers) => {
  const sent = [];
  const send = (payload) => {
    sent.push(payload.token);
    const answer = answers[Math.min(sent.length, answers.length) - 1];
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
  };
  return { sent, send };
};
const YES = { success: true, scan: SCAN };

test("the same code read twice in a row sends one request and never shows a second yes", async () => {
  const { sent, send } = fakeSend(YES);
  const session = createScanSession(send);
  await Promise.all([session.read(QR("a")), session.read(QR("a"))]);
  await session.read(QR("a"));
  assert.equal(session.getState().result.kind, "admit");
  session.next();
  await session.read(QR("a"));
  assert.deepEqual(sent, ["a"]);
  assert.equal(session.getState().result.kind, "repeat");
  assert.equal(session.getState().result.previous.kind, "admit");
  assert.equal(session.getState().history.length, 1);
  await session.recheck();
  assert.deepEqual(sent, ["a", "a"]);
});

test("another code in between is sent again", async () => {
  const { sent, send } = fakeSend(YES);
  const session = createScanSession(send);
  for (const token of ["a", "b", "a"]) {
    await session.read(QR(token));
    session.next();
  }
  assert.deepEqual(sent, ["a", "b", "a"]);
});

test("a network failure can be retried and says the first try may have counted", async () => {
  const { sent, send } = fakeSend(failure(0), failure(409, { message: "Ticket already scanned" }));
  const session = createScanSession(send);
  await session.read(QR("a"));
  assert.equal(session.getState().result.kind, "unknown");
  session.next();
  await session.read(QR("a"));
  assert.deepEqual(sent, ["a", "a"]);
  assert.equal(session.getState().result.kind, "refused");
  assert.equal(session.getState().result.afterFailure, true);
  assert.equal(session.getState().history.length, 1);
});

test("an answer that never comes is neither yes nor no", async () => {
  const session = createScanSession(() => new Promise(() => {}), { timeoutMs: 5 });
  await session.read(QR("a"));
  assert.equal(session.getState().result.kind, "unknown");
});

test("a foreign QR is refused without a request", async () => {
  const { sent, send } = fakeSend(YES);
  const session = createScanSession(send);
  await session.read("https://example.com");
  assert.equal(session.getState().result.kind, "refused");
  assert.equal(session.getState().result.foreign, true);
  assert.deepEqual(sent, []);
});

test("money taken is a figure even when it is nothing", () => {
  assert.equal(money(0), "0 Birr");
  assert.equal(money(92000), "92,000 Birr");
});
