// Who is signed in: one person may be a buyer and an organizer at once, each
// with its own token. Pure rules; nothing here touches the phone.
export const SITE = "https://paysso.et";
export const SLOTS = ["buyer", "organizer"];

export const emptySession = () => ({ buyer: null, organizer: null, mode: "buyer", paymentMode: "in_app", siteUrl: SITE });

export const signedIn = (session, slot, { token, me, paymentMode, siteUrl }) => ({
  ...session,
  [slot]: { token, me },
  paymentMode: paymentMode ?? session.paymentMode,
  siteUrl: siteUrl ?? session.siteUrl,
});

export const signedOut = (session, slot) => ({
  ...session,
  [slot]: null,
  mode: slot === "organizer" ? "buyer" : session.mode,
});

export const inMode = (session, mode) => ({ ...session, mode: mode === "organizer" && session.organizer ? "organizer" : "buyer" });

export const tokensOf = (session) => ({ token: session.buyer?.token, organizerToken: session.organizer?.token });

const readSlot = (value) => (typeof value?.token === "string" && value.me ? { token: value.token, me: value.me } : null);

export function parseSession(text) {
  try {
    const saved = JSON.parse(text) ?? {};
    const base = {
      ...emptySession(),
      buyer: readSlot(saved.buyer),
      organizer: readSlot(saved.organizer),
      paymentMode: saved.paymentMode ?? "in_app",
      siteUrl: saved.siteUrl ?? SITE,
    };
    return inMode(base, saved.mode);
  } catch {
    return emptySession();
  }
}

const KEY = "paysso-session";

/** `backend`: get/set/remove of one string (secure storage on a phone). */
export const createSessionStorage = (backend) => ({
  load: async () => parseSession(await backend.get(KEY).catch(() => null)),
  save: (session) =>
    session.buyer || session.organizer ? backend.set(KEY, JSON.stringify(session)) : backend.remove(KEY),
});
