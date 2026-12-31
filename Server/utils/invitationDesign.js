// Server-side whitelist and sanitiser for the invitation poster design saved
// per event. Only the options the invitation editor exposes are kept.

export class InvitationDesignError extends Error {
  constructor(message) {
    super(message);
    this.name = "InvitationDesignError";
    this.status = 400;
    this.code = "INVALID_DESIGN";
  }
}

const PRESET_BGS = [
  { id: "sunset", colors: ["#FF7A00", "#7a1f00"] },
  { id: "midnight", colors: ["#1e1b4b", "#0f172a"] },
  { id: "emerald", colors: ["#059669", "#022c22"] },
  { id: "rose", colors: ["#e11d48", "#4c0519"] },
  { id: "mono", colors: ["#3f3f46", "#09090b"] },
];
const PRESET_IDS = new Set(PRESET_BGS.map((p) => p.id));

const FONTS = new Set([
  "sans-serif",
  "Georgia, serif",
  "'Trebuchet MS', sans-serif",
  "'Courier New', monospace",
  "Impact, 'Arial Black', sans-serif",
]);
const WEIGHTS = new Set([400, 600, 700, 800, 900]);

export const DEFAULT_LAYOUT = {
  overlay: 0.35,
  label: {
    visible: true,
    text: "EVENT",
    x: 50,
    y: 8.1,
    size: 26,
    color: "#ffffff",
    opacity: 0.75,
    weight: 800,
    font: "sans-serif",
    tracking: 0.15,
    maxWidth: 86,
  },
  eventName: {
    visible: true,
    x: 50,
    y: 13.7,
    size: 56,
    color: "#ffffff",
    opacity: 1,
    weight: 800,
    font: "sans-serif",
    tracking: 0,
    maxWidth: 86,
  },
  qr: {
    visible: true,
    x: 50,
    y: 47.4,
    size: 380,
    padding: 30,
    bg: "#ffffff",
    radius: 40,
  },
  caption: {
    visible: true,
    text: "INVITATION PASS",
    x: 50,
    y: 67.4,
    size: 28,
    color: "#ffffff",
    opacity: 0.85,
    weight: 700,
    font: "sans-serif",
    tracking: 0.15,
    maxWidth: 86,
  },
  guest: {
    visible: true,
    x: 50,
    y: 73.3,
    size: 44,
    color: "#ffffff",
    opacity: 1,
    weight: 800,
    font: "sans-serif",
    tracking: 0,
    maxWidth: 86,
  },
};
const DEFAULT_BACKGROUND = { type: "preset", id: PRESET_BGS[0].id };
const TEXT_KEYS = ["label", "caption"];
const TEXT_LAYER_KEYS = ["label", "eventName", "caption", "guest"];
const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

const isObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const num = (value, fallback, min, max) => {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
};

const bool = (value, fallback) =>
  typeof value === "boolean" ? value : fallback;

const color = (value, fallback) =>
  typeof value === "string" && HEX_COLOR.test(value) ? value : fallback;

const font = (value, fallback) =>
  typeof value === "string" && FONTS.has(value) ? value : fallback;

const weight = (value, fallback) =>
  typeof value === "number" && WEIGHTS.has(value) ? value : fallback;

const text = (value, fallback) =>
  typeof value === "string" ? value.slice(0, 120) : fallback;

function normalizeTextLayer(saved, defaults, key) {
  const input = isObject(saved) ? saved : {};
  const layer = {
    visible: bool(input.visible, defaults.visible),
    ...(TEXT_KEYS.includes(key) && {
      text: text(input.text, defaults.text),
    }),
    x: num(input.x, defaults.x, 0, 100),
    y: num(input.y, defaults.y, 0, 100),
    size: num(input.size, defaults.size, 12, 140),
    color: color(input.color, defaults.color),
    opacity: num(input.opacity, defaults.opacity, 0.1, 1),
    weight: weight(input.weight, defaults.weight),
    font: font(input.font, defaults.font),
    tracking: num(input.tracking, defaults.tracking, 0, 0.4),
    maxWidth: num(input.maxWidth, defaults.maxWidth, 20, 100),
  };
  return layer;
}

function normalizeBackground(input, uploadedImageUrl) {
  const bg = isObject(input) ? input : {};

  if (bg.type === "image") {
    const url =
      typeof uploadedImageUrl === "string" && uploadedImageUrl
        ? uploadedImageUrl
        : typeof bg.url === "string" && /^https?:\/\/\S+$/i.test(bg.url)
          ? bg.url.slice(0, 2048)
          : "";
    if (!url) {
      throw new InvitationDesignError(
        "Upload a background image or keep the existing image URL",
      );
    }
    return { type: "image", url };
  }

  return {
    type: "preset",
    id: PRESET_IDS.has(bg.id) ? bg.id : DEFAULT_BACKGROUND.id,
  };
}

// Turns an incoming design into the exact shape stored on the event. Unknown
// keys are dropped, out-of-range numbers are clamped and invalid options fall
// back to the existing defaults.
export function normalizeInvitationDesign(input, { uploadedImageUrl } = {}) {
  if (!isObject(input)) {
    throw new InvitationDesignError("Design must be an object");
  }
  if (input.layout !== undefined && !isObject(input.layout)) {
    throw new InvitationDesignError("Design layout must be an object");
  }

  const savedLayout = isObject(input.layout) ? input.layout : {};
  const layout = {
    overlay: num(savedLayout.overlay, DEFAULT_LAYOUT.overlay, 0, 0.8),
  };

  for (const key of TEXT_LAYER_KEYS) {
    layout[key] = normalizeTextLayer(
      savedLayout[key],
      DEFAULT_LAYOUT[key],
      key,
    );
  }

  const qrInput = isObject(savedLayout.qr) ? savedLayout.qr : {};
  const qrDefaults = DEFAULT_LAYOUT.qr;
  layout.qr = {
    visible: true,
    x: num(qrInput.x, qrDefaults.x, 0, 100),
    y: num(qrInput.y, qrDefaults.y, 0, 100),
    size: num(qrInput.size, qrDefaults.size, 280, 800),
    padding: num(qrInput.padding, qrDefaults.padding, 0, 40),
    bg: color(qrInput.bg, qrDefaults.bg),
    radius: num(qrInput.radius, qrDefaults.radius, 0, 200),
  };

  const background = normalizeBackground(input.background, uploadedImageUrl);

  return { layout, background };
}

export function validateInvitationDesignUpload(input, hasUpload) {
  // Pre-flight validation before sending a file to Cloudinary. A new file can
  // supply its URL after upload; an image without a file still needs its saved
  // or incoming URL to be valid.
  if (hasUpload) {
    const copy =
      isObject(input) && isObject(input.background)
        ? {
            ...input,
            background: { ...input.background, url: "https://upload.pending/" },
          }
        : input;
    return normalizeInvitationDesign(copy);
  }
  return normalizeInvitationDesign(input);
}
