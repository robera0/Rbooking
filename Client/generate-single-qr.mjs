// Generates one standalone invitation QR with the updated adminId.
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import QRCode from "qrcode";
import sharp from "sharp";

const ADMIN_ID = "6b07129a89bde1238c923c4d";
const EVENT_ID = "6b07136f89bde1238c923c7a";
const GUEST_NAME = "B2B Guest";
const DIR = path.resolve("../scratch/b2b-invitations/single");
await fs.mkdir(DIR, { recursive: true });

const id = crypto.randomBytes(12).toString("hex");
const token = crypto.randomBytes(8).toString("hex");
const payload = JSON.stringify({ userTicketId: id, token });

const plain = await QRCode.toBuffer(payload, {
  width: 600,
  margin: 2,
  color: { dark: "#000000", light: "#ffffffff" },
});
const logo = await fs.readFile(path.resolve("public/P_logo.png"));
const smallLogo = await sharp(logo)
  .resize(78, 78, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .png()
  .toBuffer();
const plate = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600">
    <rect x="238" y="238" width="124" height="124" rx="26" fill="#ffffff"/>
  </svg>`,
);
const qr = await sharp(plain)
  .composite([{ input: plate }, { input: smallLogo, left: 261, top: 261 }])
  .png()
  .toBuffer();

await fs.writeFile(path.join(DIR, "b2b-guest-qr.png"), qr);

const record = {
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
  orderId: crypto.randomBytes(12).toString("hex"),
  qrCode: `data:image/png;base64,${plain.toString("base64")}`,
  qrPayload: { userTicketId: id, token },
};
await fs.writeFile(path.join(DIR, "invitation.json"), `${JSON.stringify(record, null, 2)}\n`);
console.log(JSON.stringify({ ...record, qrCode: "<data url>" }, null, 2));
