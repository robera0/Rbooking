// How many visits reach each step, and why some are turned away.
import { InsightVisit } from "../models/insightVisit.model.js";
import { InsightCount } from "../models/insightCount.model.js";
import { dayMatch, percent, visitMatch } from "./insightQuery.js";

// Pressing a ticket type is not a buying step: the first one is already chosen,
// so most buyers never press it and it would look like a loss.
export const FUNNELS = {
  buying: ["event_view", "order_start", "order_made", "pay_view", "receipt_send", "receipt_ok"],
  signin: ["signin_view", "signin_try", "signin_ok"],
  signup: ["signup_view", "signup_try", "signup_ok"],
  organizer: ["org_create_start", "org_create_step", "org_published"],
};
const ALL = Object.values(FUNNELS).flat();

// Someone who carries on in a new visit can make a step larger than the one
// before; it is shown as 100 and flagged "more".
const toFunnel = (steps, totals) =>
  steps.map((step, i) => {
    const visits = totals[step] ?? 0;
    const more = i > 0 && visits > (totals[steps[i - 1]] ?? 0);
    const ofPrevious = i ? percent(visits, totals[steps[i - 1]]) : 100;
    return {
      step,
      visits,
      percentOfPrevious: more ? 100 : ofPrevious,
      more,
      percentOfFirst: i ? percent(visits, totals[steps[0]]) : 100,
    };
  });

const addUp = (rows) => Object.fromEntries(ALL.map((step) => [step, rows.reduce((sum, r) => sum + r[step], 0)]));

const reached = (step) => ({ $sum: { $cond: [{ $gt: [`$steps.${step}`, null] }, 1, 0] } });

// Counter keys look like "receipt_refused:WRONG_AMOUNT".
async function details(filters, step) {
  const rows = await InsightCount.aggregate([
    { $match: dayMatch(filters, { kind: "step", key: { $regex: `^${step}:` } }) },
    { $group: { _id: "$key", times: { $sum: "$n" } } },
    { $sort: { times: -1, _id: 1 } },
  ]);
  return rows.map((row) => ({ name: row._id.slice(step.length + 1), times: row.times }));
}

export async function funnel(filters) {
  const [rows, refused, signinFails, signupFails, organizerSteps] = await Promise.all([
    InsightVisit.aggregate([
      { $match: visitMatch(filters) },
      {
        $group: {
          _id: { surface: "$surface", device: "$device.type" },
          ...Object.fromEntries(ALL.map((step) => [step, reached(step)])),
        },
      },
      { $sort: { "_id.surface": 1, "_id.device": 1 } },
    ]),
    details(filters, "receipt_refused"),
    details(filters, "signin_fail"),
    details(filters, "signup_fail"),
    details(filters, "org_create_step"),
  ]);
  const totals = addUp(rows);
  return {
    ...Object.fromEntries(Object.entries(FUNNELS).map(([name, steps]) => [name, toFunnel(steps, totals)])),
    split: rows.map((row) => ({ surface: row._id.surface, device: row._id.device, buying: toFunnel(FUNNELS.buying, row) })),
    refused,
    signinFails,
    signupFails,
    organizerSteps,
  };
}
