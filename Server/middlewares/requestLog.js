// One log line for every API request: who, what, the answer and how long it
// took. The id is also sent back in the X-Request-Id header.
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { logEvent, logContext } from "../utils/logger.js";

// Tracker batches are many and carry visitor ids, so they are not logged.
const SKIP = /^\/(api\/health|api\/insights\/|assets\/|uploads\/)/i;
// Telegram sends what people typed and their phone numbers here.
const NO_BODY = /^\/api\/telegram\/webhook\/?$/i;

// Who the cookie claims to be, for requests that failed before the user was
// checked. Not proof of identity, so it is labelled as unverified.
const claimedUser = (req) => {
  const token = req.cookies?.accessToken || req.cookies?.refreshToken;
  const claim = token ? jwt.decode(token) : null;
  return claim?.id ? { id: claim.id, role: claim.role, unverified: true } : undefined;
};

// Reading the request body loses the request id; this picks it up again.
export const resumeLogContext = (req, _res, next) =>
  req.requestId ? logContext.run({ requestId: req.requestId }, next) : next();

export function requestLog(req, res, next) {
  const [pathname] = req.originalUrl.split("?");
  if (req.method === "OPTIONS" || SKIP.test(pathname)) return next();

  const requestId = crypto.randomBytes(6).toString("hex");
  const started = process.hrtime.bigint();
  res.set("X-Request-Id", requestId);
  req.requestId = requestId;

  let message;
  const json = res.json.bind(res);
  res.json = (body) => {
    if (res.statusCode >= 400) message = body?.message || body?.error;
    return json(body);
  };

  let done = false;
  const write = () => {
    if (done) return;
    done = true;
    const status = res.statusCode;
    // Reading the log should not fill it.
    if (status < 400 && pathname === "/api/auth/super_admin/logs") return;
    const level = status >= 500 ? "error" : status >= 400 ? "warn" : "info";
    logContext.run({ requestId }, () =>
      logEvent(level, "request", {
        method: req.method,
        path: pathname,
        route: req.route ? `${req.baseUrl}${req.route.path}` : undefined,
        status,
        ms: Math.round(Number(process.hrtime.bigint() - started) / 1e6),
        ...(!res.writableFinished && { aborted: true }),
        user: req.actor ? { id: req.actor.id, role: req.actor.role } : req.user ? { id: req.user.id, role: req.user.role } : claimedUser(req),
        session: { access: Boolean(req.cookies?.accessToken), refresh: Boolean(req.cookies?.refreshToken) },
        ip: req.ip,
        origin: req.headers.origin,
        agent: req.headers["user-agent"],
        ...(Object.keys(req.query || {}).length && { query: req.query }),
        ...(req.method !== "GET" && !NO_BODY.test(pathname) && req.body && Object.keys(req.body).length && { body: req.body }),
        message,
        ref: res.locals?.activityRef,
      }),
    );
  };
  res.on("finish", write);
  res.on("close", write);

  logContext.run({ requestId }, next);
}
