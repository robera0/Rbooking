// Generates 12 invitation poster PNGs in the style of the supplied example:
// purple B2B background, QR in a white plate, Paysso logo + wordmark below.
// Also writes the invitation field values (ids, tokens, qrCode data URLs).
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import QRCode from "qrcode";
import sharp from "sharp";
import JSZip from "jszip";

const ADMIN_ID = "6b07129a89bde1238c923c4b";
const EVENT_ID = "6b07136f89bde1238c923c7a";
const GUEST_NAME = "B2B Guest";
const COUNT = 12;
const W = 1080;
const H = 1350;
const OUT = path.resolve("../scratch/b2b-invitations");

await fs.mkdir(OUT, { recursive: true });

const logo = await fs.readFile(path.resolve("public/P_logo.png"));

// Recreated purple B2B artwork (the chat image is not available on disk).
const rings = [];
for (let i = 0; i < 28; i += 1) {
  rings.push(
    `<ellipse cx="540" cy="560" rx="${80 + i * 38}" ry="${55 + i * 29}" ` +
      `fill="none" stroke="#6512bf" stroke-width="${Math.max(1.5, 5 - i * 0.11)}" opacity="0.6"/>`,
  );
}
const background = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <rect width="${W}" height="${H}" fill="#8b2ce8"/>
    <g transform="rotate(-18 540 560)">${rings.join("")}</g>
    <text x="540" y="700" text-anchor="middle" font-family="Arial Black,Impact,sans-serif"
      font-size="330" font-weight="900" fill="#0b0b0b">B2B</text>
    <text x="540" y="935" text-anchor="middle" font-family="Arial Black,Impact,sans-serif"
      font-size="95" font-weight="900" letter-spacing="14" fill="#0b0b0b">B2B</text>
  </svg>`,
);

const smallLogo = await sharp(logo)
  .resize(78, 78, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .png()
  .toBuffer();

const qrLogoPlate = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600">
    <rect x="238" y="238" width="124" height="124" rx="26" fill="#ffffff"/>
  </svg>`,
);

const orderId = crypto.randomBytes(12).toString("hex");
const zip = new JSZip();
const records = [];

for (let i = 1; i <= COUNT; i += 1) {
  const id = crypto.randomBytes(12).toString("hex");
  const token = crypto.randomBytes(8).toString("hex");
  const payload = JSON.stringify({ userTicketId: id, token });

  // Server-compatible QR (the client adds the logo when displaying passes).
  const plain = await QRCode.toBuffer(payload, {
    width: 600,
    margin: 2,
    color: { dark: "#000000", light: "#ffffffff" },
  });
  const withLogo = await sharp(plain)
    .composite([{ input: qrLogoPlate }, { input: smallLogo, left: 261, top: 261 }])
    .png()
    .toBuffer();

  const qr = await sharp(withLogo).resize(400, 400).png().toBuffer();
  const qrPlate = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <rect x="320" y="745" width="440" height="440" rx="48" fill="#ffffff"/>
    </svg>`,
  );
  const guestText = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <text x="540" y="1245" text-anchor="middle" font-family="Arial,sans-serif"
        font-size="40" font-weight="700" fill="#ffffff">${GUEST_NAME}</text>
    </svg>`,
  );
  const wordmark = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <text x="358" y="1315" text-anchor="start" font-family="Arial Black,Arial,sans-serif"
        font-size="44" font-weight="900" letter-spacing="6" fill="#ff7a00">PAYSSO</text>
    </svg>`,
  );
  const logoMark = await sharp(logo).resize(46, 46, { fit: "contain" }).png().toBuffer();

  const poster = await sharp(background)
    .composite([
      { input: qrPlate },
      { input: qr, left: 340, top: 765 },
      { input: logoMark, left: 295, top: 1272 },
      { input: guestText },
      { input: wordmark },
    ])
    .png()
    .toBuffer();

  const file = `b2b-guest-${String(i).padStart(2, "0")}.png`;
  await fs.writeFile(path.join(OUT, file), poster);
  zip.file(file, poster);

  records.push({
    _id: id,
    eventId: EVENT_ID,
    adminId: ADMIN_ID,
    ticketId: token,
    isVerified: true,
    guestName: GUEST_NAME,
    isChecked: false,
    checkedInAt: null,
    scanCount: 0,
    lastScannedAt: null,
    orderId,
    qrCode: `data:image/png;base64,${plain.toString("base64")}`,
    passFile: file,
    qrPayload: { userTicketId: id, token },
  });
}

await fs.writeFile(path.join(OUT, "invitations.json"), `${JSON.stringify(records, null, 2)}\n`);
await fs.writeFile(
  path.join(OUT, "invitations.js"),
  `// Paste these values into your invitation file / MongoDB insert.\n` +
    `export const invitations = ${JSON.stringify(records, null, 2)};\n`,
);
zip.file("invitations.json", JSON.stringify(records, null, 2));
await fs.writeFile(path.join(OUT, "b2b-invitations.zip"), await zip.generateAsync({ type: "nodebuffer" }));

console.log(`Generated ${COUNT} posters in ${OUT}`);
