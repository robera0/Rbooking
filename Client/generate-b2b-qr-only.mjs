// Exports the 12 invitation QR codes as standalone PNGs (no poster
// background), reusing the ids/tokens already written to invitations.json.
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import JSZip from "jszip";

const DIR = path.resolve("../scratch/b2b-invitations");
const OUT = path.join(DIR, "qr-only");
await fs.mkdir(OUT, { recursive: true });

const records = JSON.parse(await fs.readFile(path.join(DIR, "invitations.json"), "utf8"));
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

const zip = new JSZip();
for (const [i, record] of records.entries()) {
  const base64 = record.qrCode.replace(/^data:image\/png;base64,/, "");
  const qr = await sharp(Buffer.from(base64, "base64"))
    .composite([{ input: plate }, { input: smallLogo, left: 261, top: 261 }])
    .png()
    .toBuffer();

  const file = `b2b-guest-${String(i + 1).padStart(2, "0")}-qr.png`;
  await fs.writeFile(path.join(OUT, file), qr);
  zip.file(file, qr);
}

await fs.writeFile(path.join(DIR, "b2b-qr-only.zip"), await zip.generateAsync({ type: "nodebuffer" }));
console.log(`Wrote ${records.length} QR-only PNGs to ${OUT}`);
