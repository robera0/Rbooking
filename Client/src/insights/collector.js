// Turns what happened (a page, a step, a request, a problem) into items to send.
// Repeats are dropped here, so a redraw or a retry counts once.
import { ISSUE_KINDS, STEPS } from "./names.js";
import { cleanDetails, cleanStack, cleanWhere, scrubText } from "./clean.js";
import { eventIdOfPath, templatePath, viewSteps } from "./pages.js";
import { stepsForApi } from "./apiSteps.js";

const ONCE_PER_ORDER = new Set(["order_made", "receipt_ok"]);
const SAME_PROBLEM = 3;
const ALL_PROBLEMS = 40;

const failedRequest = (e) => e.phase === "end" && (e.status === 0 || (e.status >= 400 && e.status !== 401));

// Errors inside the browser that Instagram or Facebook opens links in, and
// errors of other websites' scripts. Nothing on Paysso causes or can fix them.
const NOT_OURS = /^script error\.?$|java object is gone|iabjs|instantSearchSDKJSBridge/i;
const isNotOurs = ({ kind, text, where, stack }) =>
  kind === "js" && (NOT_OURS.test(String(text).trim()) || /iabjs/i.test(`${where} ${stack}`));

export function createCollector({ add, onLeave = () => {}, whenStaying = (work) => work() }) {
  let screen = { key: "", page: "" };
  let orders = new Set();
  let problems = [];
  let entry = true;

  const step = (name, details, at) => {
    if (!screen.page || !STEPS.includes(name)) return;
    const d = cleanDetails(details);
    if (ONCE_PER_ORDER.has(name) && d.orderId) {
      const key = `${name}:${d.orderId}`;
      if (orders.has(key)) return;
      orders = new Set([...orders, key]);
    }
    add({ k: "step", page: screen.page, name, d, at });
  };

  const open = ({ path, eventId: given, at }) => {
    const eventId = given || eventIdOfPath(path);
    const key = `${String(path).split(/[?#]/)[0]}|${eventId}`;
    if (key === screen.key) return;
    if (screen.page) {
      onLeave(screen.page, at);
      add({ k: "leave", page: screen.page, at });
    }
    // The super admin's own screens are never counted.
    const page = String(path).startsWith("/superadmin") ? "" : templatePath(path);
    screen = { key, page };
    if (!page) return;
    add({ k: "view", page, ...(eventId && { eventId }), ...(entry && { entry: true }), at });
    entry = false;
    viewSteps(page, eventId).forEach(([name, details]) => step(name, details, at));
  };

  const problem = ({ kind, text, where, stack, status, requestId, at }, page = screen.page) => {
    if (isNotOurs({ kind, text, where, stack })) return;
    const clean = scrubText(text);
    if (!page || !clean || !ISSUE_KINDS.includes(kind)) return;
    const key = `${page}|${kind}|${clean}|${where ?? ""}`;
    if (problems.length >= ALL_PROBLEMS || problems.filter((k) => k === key).length >= SAME_PROBLEM) return;
    problems = [...problems, key];
    add({
      k: "issue", page, kind, text: clean, at,
      ...(where && { where: String(where).slice(0, 120) }),
      ...(status && { status }),
      ...(requestId && { requestId }),
      ...(stack && { stack: cleanStack(stack) }),
    });
  };

  const request = (e) => {
    stepsForApi(e, screen.page).forEach(({ name, details }) => step(name, details, e.at));
    if (!failedRequest(e)) return;
    const { page } = screen;
    const report = () => problem({
      kind: "request",
      text: e.message || (e.status ? "Request failed" : "No answer from the server"),
      where: `${e.method} ${cleanWhere(e.path)}`,
      status: e.status,
      requestId: e.requestId,
      at: e.at,
    }, page);
    if (e.status) report();
    else whenStaying(report);
  };

  const handlers = { screen: open, api: request, issue: problem, step: (e) => step(e.name, e.details, e.at) };
  return Object.assign((event) => handlers[event.type]?.(event), { page: () => screen.page });
}
