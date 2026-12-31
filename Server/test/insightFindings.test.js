import { test } from "node:test";
import assert from "node:assert/strict";
import { findings } from "../service/insightFindings.service.js";

const stage = (step, visits) => ({ step, visits });
const data = (extra = {}) => ({
  visits: 500, funnel: { buying: [], split: [] }, pages: [], elements: [], fields: [], issues: [],
  searches: [], channels: [], visitGrid: [], orderGrid: [], events: [], ...extra,
});
const titles = (input) => findings(input).map((f) => f.title).join(" | ");

test("too little data says so and nothing else", () => {
  const out = findings(data({ visits: 29, channels: [{ name: "tiktok", visits: 29, paidOrders: 0 }] }));
  assert.equal(out.length, 1);
  assert.match(out[0].title, /Not enough data/);
});

test("quiet data gives no findings", () => {
  assert.deepEqual(findings(data()), []);
});

test("each rule speaks, worst first, with a link", () => {
  const out = findings(data({
    funnel: {
      buying: [stage("event_view", 200), stage("order_start", 40)],
      split: [
        { device: "phone", buying: [stage("event_view", 100), stage("receipt_ok", 5)] },
        { device: "computer", buying: [stage("event_view", 100), stage("receipt_ok", 30)] },
      ],
    },
    pages: [{ page: "/event", visits: 100, exits: 70, clicks: 200, dead: 10, rage: 2, lcpMs: 5200, lcpSamples: 40 }],
    elements: [{ page: "/event", label: "Buy", trouble: 9 }],
    fields: [{ page: "/sign_up", name: "phone", stoppedHere: 25 }, { page: "/sign_up", name: "email", stoppedHere: 8 }],
    issues: [{ id: "1", text: "Cannot read x", page: "/", visitors: 12 }],
    searches: [{ term: "teddy", times: 40, noResults: 20 }],
    channels: [
      { name: "tiktok", visits: 80, paidOrders: 0, conversion: 0 },
      { name: "telegram", visits: 100, paidOrders: 20, conversion: 20 },
    ],
    visitGrid: [],
    orderGrid: [[...Array(18).fill(0), 40, 0, 0, 0, 0, 0]],
    events: [{ eventId: "a", name: "Jazz", visits: 90, views: 100, paidOrders: 0 }],
  }));
  const text = out.map((f) => f.title).join(" | ");
  for (const word of [/start(ing)? an order|order/i, /phone/i, /leave/i, /Buy/, /phone/, /slow/i, /Cannot read x/, /teddy/, /TikTok/, /Telegram/, /18:00/, /Jazz/]) {
    assert.match(text, word);
  }
  const order = ["bad", "warn", "info", "good"];
  assert.deepEqual(out.map((f) => order.indexOf(f.level)), out.map((f) => order.indexOf(f.level)).sort((a, b) => a - b));
  assert.ok(out.every((f) => f.why && f.link.startsWith("/insights")));
});

test("small samples stay silent", () => {
  assert.equal(titles(data({
    pages: [{ page: "/event", visits: 10, exits: 10, clicks: 20, dead: 10, rage: 0, lcpMs: 9000, lcpSamples: 5 }],
    events: [{ eventId: "a", name: "Jazz", visits: 5, paidOrders: 0 }],
  })), "");
});

test("pages and channels are named in plain words", () => {
  const out = findings(data({
    pages: [{ page: "/events/:eventId", visits: 100, exits: 70, clicks: 200, dead: 10, rage: 2, lcpMs: 5200, lcpSamples: 40 }],
    elements: [{ page: "/events/:eventId", label: "Buy", trouble: 9 }],
    channels: [{ name: "other", visits: 80, paidOrders: 0, conversion: 0 }],
  }));
  const text = out.map((f) => `${f.title} ${f.why}`).join(" | ");
  assert.match(text, /the event page/);
  assert.match(text, /Other websites brings/);
  assert.doesNotMatch(text, /:eventId|\bother brings/);
});

test("a posting hour needs enough in that one hour", () => {
  const spread = Array.from({ length: 7 }, () => Array(24).fill(1));
  spread[1][22] = 4;
  assert.equal(titles(data({ orderGrid: spread, visitGrid: spread })), "");
  const visits = spread.map((hours, day) => hours.map((n, hour) => (day === 4 && hour === 19 ? 12 : n)));
  assert.match(titles(data({ orderGrid: spread, visitGrid: visits })), /Friday 19:00/);
});
