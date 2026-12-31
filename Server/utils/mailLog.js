// A small log of what happened to each password email, so a delivery problem
// can be read from one file: logs/mail.log in the backend folder.
// Never write passwords, reset links or tokens here.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "logs", "mail.log");
const MAX_BYTES = 1024 * 1024;

export const maskEmail = (email) => {
  const [name = "", domain = ""] = String(email ?? "").trim().toLowerCase().split("@");
  return domain ? `${name.slice(0, 2)}***@${domain}` : "(not an email)";
};

/** The full address, for the super admin. Anything else typed there is left out. */
export const plainEmail = (email) => {
  const text = String(email ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text) ? text : "(not an email)";
};

/** The mail settings in use, with secrets reported only as present or missing. */
export const mailSettingsSummary = (env = process.env) => ({
  server: env.SMTP_HOST?.trim() || "gmail (SMTP_HOST not set)",
  port: env.SMTP_HOST ? Number(env.SMTP_PORT) || 465 : undefined,
  user: env.EMAIL_USER || "MISSING",
  password: env.EMAIL_PASS ? "set" : "MISSING",
  clientUrl: env.CLIENT_URL || "MISSING",
  nodeEnv: env.NODE_ENV || "MISSING",
});

export function mailLog(event, details = {}, file = process.env.MAIL_LOG_FILE || DEFAULT_FILE) {
  const line = `${new Date().toISOString()} ${event} ${JSON.stringify(details)}\n`;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (fs.existsSync(file) && fs.statSync(file).size > MAX_BYTES) {
      fs.renameSync(file, `${file}.old`);
    }
    fs.appendFileSync(file, line);
  } catch (error) {
    console.error("Could not write the mail log:", error.message);
  }
}
