import test from "node:test";
import assert from "node:assert/strict";
import { eventIdOfPath, isPrivatePage, neverRecord, templatePath, viewSteps } from "./pages.js";
import * as server from "../../../Server/utils/insightNames.js";

const ID = "6b1c0f851ee44857dc44e0b4";

test("real paths become the same templates as on the server, with no query", () => {
  const paths = [
    "/", "/events/lost-in-langano-" + ID, `/events/${ID}/tickets/${ID}`, `/tickets_home/verify/${ID}`,
    `/tickets_home/${ID}`, "/club/rsvp/ticket", `/club/rsvp/${ID}`, "/admin/events/add",
    "/login?next=/x", "/sign_up/", "/nothing/here", "/events/short", "tg:/event",
  ];
  for (const path of paths) assert.equal(templatePath(path), server.templatePath(path), path);
});

test("the event id comes from the end of an event link only", () => {
  assert.equal(eventIdOfPath(`/events/name-${ID}`), ID);
  assert.equal(eventIdOfPath(`/events/${ID}/tickets/${"a".repeat(24)}`), ID);
  assert.equal(eventIdOfPath(`/tickets_home/${ID}`), "");
});

test("pages with personal things are private, those with passwords never recorded", () => {
  for (const page of ["/admin/orders", "/account", "/tickets_home/:ticketId", "tg:/sales", "tg:/scan", "/club/rsvp/ticket"]) {
    assert.ok(isPrivatePage(page), page);
    assert.ok(!neverRecord(page), page);
  }
  for (const page of ["/login", "/sign_up", "/reset-password", "/google-auth", "/admin/login", "/admin/register", "/other"]) {
    assert.ok(neverRecord(page), page);
  }
  assert.ok(!isPrivatePage("/"));
  assert.ok(!neverRecord("/events/:eventId"));
});

test("opening a page gives its passive step", () => {
  assert.deepEqual(viewSteps("/events/:eventId", ID), [["event_view", { eventId: ID }]]);
  assert.deepEqual(viewSteps("tg:/event", ID), [["event_view", { eventId: ID }]]);
  assert.deepEqual(viewSteps("/tickets_home/verify/:userTicketId"), [["pay_view", {}]]);
  assert.deepEqual(viewSteps("tg:/ticket"), [["ticket_view", {}]]);
  assert.deepEqual(viewSteps("/login"), [["signin_view", {}]]);
  assert.deepEqual(viewSteps("/sign_up"), [["signup_view", {}]]);
  assert.deepEqual(viewSteps("/admin/events/add"), [["org_create_start", {}]]);
  assert.deepEqual(viewSteps("tg:/eventForm", ""), [["org_create_start", {}]]);
  assert.deepEqual(viewSteps("tg:/eventForm", ID), []);
  assert.deepEqual(viewSteps("/"), []);
});
