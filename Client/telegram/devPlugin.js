// Lets a normal browser open the mini app while developing: the dev server
// signs launch data with a made-up bot token, and the API checks it like any
// other. `apply: "serve"` keeps all of this out of a build, and the API has no
// development sign-in of its own.
import crypto from "node:crypto";

const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

export function signLaunchData(fields, botToken) {
  const check = Object.keys(fields)
    .sort()
    .map((key) => `${key}=${fields[key]}`)
    .join("\n");
  const secret = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
  const hash = crypto.createHmac("sha256", secret).update(check).digest("hex");
  return new URLSearchParams({ ...fields, hash }).toString();
}

const launchFields = (query) => {
  const id = Number(query.get("user")) || 1000001;
  const start = query.get("startapp");
  return {
    auth_date: String(Math.floor(Date.now() / 1000)),
    user: JSON.stringify({ id, first_name: "Test", last_name: "Buyer", language_code: query.get("lang") || "en" }),
    ...(start && { start_param: start }),
  };
};

export default function telegramDevSignIn(botToken = process.env.TELEGRAM_DEV_BOT_TOKEN) {
  return {
    name: "telegram-dev-sign-in",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__telegram-dev/init-data", (req, res) => {
        if (!botToken || !LOOPBACK.has(req.socket.remoteAddress)) {
          res.statusCode = 404;
          return res.end();
        }
        const query = new URL(req.url, "http://localhost").searchParams;
        res.setHeader("Content-Type", "application/json");
        res.setHeader("Cache-Control", "no-store");
        res.end(JSON.stringify({ initData: signLaunchData(launchFields(query), botToken) }));
      });
    },
  };
}
