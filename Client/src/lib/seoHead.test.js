import test from "node:test";
import assert from "node:assert/strict";
import { applyHead, eventHead, isEventRoute, namesItself, organizerHead, routeHead } from "./seoHead.js";

const ID = "6b1c0f851ee44857dc44e0b4";
const event = {
  _id: ID,
  name: "Lost in  Langano",
  status: "published",
  dates: { start: { dateTime: "2027-01-12T16:00:00Z" } },
  links: { venues: { name: "Sabana Beach" } },
};

test("public pages have their own title and canonical, like the server's", () => {
  assert.deepEqual(routeHead("/"), { title: "Events and tickets in Ethiopia | Paysso", canonical: "https://paysso.et/", noindex: false });
  assert.equal(routeHead("/Event/").canonical, "https://paysso.et/event");
  assert.equal(routeHead("/termsandconditions").title, "Terms and conditions | Paysso");
  assert.equal(routeHead("/event_sports").noindex, true);
});

test("private pages are not listed and have no canonical", () => {
  for (const path of ["/login", "/admin/home", "/tickets_home/a", "/club/rsvp", "/account"]) {
    assert.deepEqual(routeHead(path), { title: "Paysso", canonical: "", noindex: true }, path);
  }
});

test("event pages are left to the event itself", () => {
  assert.ok(isEventRoute(`/events/x-${ID}`) && isEventRoute(`/events/${ID}/tickets/abc/`));
  assert.ok(!isEventRoute("/event") && !isEventRoute("/admin/events/add"));
});

test("an event gets the same title and link as the server gives it", () => {
  assert.deepEqual(eventHead(event, "Linkup Hawassa"), {
    title: "Lost in Langano, 12 Jan 2027, Sabana Beach | Paysso",
    canonical: `https://paysso.et/events/lost-in-langano-by-linkup-hawassa-${ID}`,
    noindex: false,
  });
  assert.equal(eventHead({ ...event, status: "draft" }).noindex, true);
  const long = eventHead({ ...event, name: "ረጅም ስም ".repeat(20) });
  assert.ok([...long.title].length <= 65 && long.title.endsWith("| Paysso"));
});

// The few DOM calls applyHead uses.
const fakeDoc = () => {
  let nodes = [];
  const doc = {
    title: "Old",
    head: {
      querySelector: (selector) => nodes.find((n) => n.selector === selector) ?? null,
      appendChild: (node) => {
        nodes = [...nodes, node];
      },
    },
    createElement: () => {
      const attributes = {};
      const node = {
        attributes,
        setAttribute: (name, value) => {
          attributes[name] = value;
          if (name === "rel") node.selector = `link[rel="${value}"]`;
          if (name === "name") node.selector = `meta[name="${value}"]`;
        },
        remove: () => {
          nodes = nodes.filter((n) => n !== node);
        },
      };
      return node;
    },
    find: (selector) => nodes.find((n) => n.selector === selector)?.attributes,
    count: () => nodes.length,
  };
  return doc;
};

test("the head is updated in place, never doubled", () => {
  const doc = fakeDoc();
  applyHead({ title: "A", canonical: "https://paysso.et/", noindex: false }, doc);
  applyHead({ title: "B", canonical: "https://paysso.et/event", noindex: false }, doc);
  assert.equal(doc.title, "B");
  assert.equal(doc.count(), 1);
  assert.equal(doc.find('link[rel="canonical"]').href, "https://paysso.et/event");
  applyHead({ title: "Paysso", canonical: "", noindex: true }, doc);
  assert.equal(doc.find('link[rel="canonical"]'), undefined);
  assert.equal(doc.find('meta[name="robots"]').content, "noindex");
});

test("an organizer's page has the server's title and link", () => {
  assert.deepEqual(organizerHead({ _id: ID, organizationName: "Linkup Hawassa" }), {
    title: "Linkup Hawassa: events and tickets | Paysso", canonical: `https://paysso.et/organizers/linkup-hawassa-${ID}`, noindex: false,
  });
  assert.ok(namesItself(`/organizers/x-${ID}`) && !namesItself("/organizers"));
});
