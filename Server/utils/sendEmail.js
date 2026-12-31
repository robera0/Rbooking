import { mailTransportOptions } from "./mailSettings.js";
import { mailLog, mailSettingsSummary, plainEmail } from "./mailLog.js";

let transporter;

// Created on first use so a missing mail setting cannot stop the server from
// starting; only sending a reset email fails (and that is logged).
const getTransporter = async () => {
  if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
    throw new Error("EMAIL_USER and EMAIL_PASS are not configured on the server");
  }
  if (!transporter) {
    // Loaded here, not at the top, so a server without the package still starts.
    const { default: nodemailer } = await import("nodemailer");
    transporter = nodemailer.createTransport(mailTransportOptions());
  }
  return transporter;
};

export const sendEmail = async ({ to, subject, html }) => {
  // Telegram buyers have a placeholder address that can never receive mail.
  if (/\.invalid$/i.test(String(to ?? "").trim())) return;
  // Local development without mail settings: print the email instead.
  if (
    process.env.NODE_ENV !== "production" &&
    (!process.env.EMAIL_USER || !process.env.EMAIL_PASS)
  ) {
    console.log(`[dev email] to ${to} | ${subject}\n${html}`);
    mailLog("NOT_SENT printed to console only: no mail settings and NODE_ENV is not production", mailSettingsSummary());
    return;
  }
  mailLog("SENDING", { email: plainEmail(to), ...mailSettingsSummary() });
  try {
    const mail = await getTransporter();
    const info = await mail.sendMail({
      from: `"Paysso" <${process.env.EMAIL_USER}>`,
      to,
      subject,
      html,
    });
    mailLog("ACCEPTED_BY_MAIL_SERVER", {
      email: plainEmail(to),
      response: info.response,
      rejected: info.rejected?.length || 0,
      messageId: info.messageId,
    });
  } catch (error) {
    mailLog("FAILED", {
      email: plainEmail(to),
      code: error.code,
      responseCode: error.responseCode,
      command: error.command,
      message: error.message,
    });
    throw error;
  }
};

export const sendPasswordResetEmail = ({ to, url }) =>
  sendEmail({
    to,
    subject: "Reset your Paysso password",
    html: `
      <h2>Reset your password</h2>
      <p>Click the button below to choose a new password:</p>
      <p>
        <a href="${url}" style="background:#FF7A00;color:#000;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:bold">
          Reset password
        </a>
      </p>
      <p>The link expires in 15 minutes and works once. If you didn't request this, you can ignore this email.</p>
    `,
  });
