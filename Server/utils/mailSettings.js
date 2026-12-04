// Which mail server to send through. With SMTP_HOST set (for example the
// cPanel mailbox server) that is used; without it, Gmail as before.
export function mailTransportOptions(env = process.env) {
  const auth = { user: env.EMAIL_USER, pass: env.EMAIL_PASS };
  const host = env.SMTP_HOST?.trim();
  if (!host) return { service: "gmail", auth };

  const port = Number(env.SMTP_PORT) || 465;
  return {
    host,
    port,
    // 465 is encrypted from the start; other ports must upgrade to TLS.
    secure: port === 465,
    ...(port !== 465 && { requireTLS: true }),
    auth,
    // Fail with a logged error instead of leaving the request waiting.
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000,
  };
}
