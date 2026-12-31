// Which websites may call the API with the visitor's cookies.
const SITES = [
  "https://paysso.netlify.app",
  "https://paysso.et",
  "https://www.paysso.et",
  // Gate staff.
  "https://usher.paysso.et",
  // The phone app's own screens, on Android and on iPhone.
  "https://app.paysso.et",
  "capacitor://app.paysso.et",
];

// Pages being worked on, on the developer's own computer.
const LOCAL_SITES = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:5180",
  "http://127.0.0.1:5180",
  "http://localhost:5190",
  "http://127.0.0.1:5190",
];

// Phones testing on the same network. A whole IP address only: a prefix check
// would also let in a domain such as 192.168.example.com.
const LAN_ORIGIN = /^http:\/\/(192\.168|10\.\d{1,3})\.\d{1,3}\.\d{1,3}(:\d+)?$/;

export const isOriginAllowed = (
  origin,
  extra = process.env.CORS_EXTRA_ORIGINS,
  production = process.env.NODE_ENV === "production",
) => {
  // No origin: mobile apps, curl, same-site requests.
  if (!origin) return true;
  const extras = String(extra || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  if (SITES.includes(origin) || extras.includes(origin)) return true;
  // On the live server anyone on a visitor's Wi-Fi could use such an address.
  return !production && (LOCAL_SITES.includes(origin) || LAN_ORIGIN.test(origin));
};
