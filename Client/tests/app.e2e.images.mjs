// Loaded into the test server: posters are kept in its temporary folder instead
// of being sent to the picture host.
import { copyFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const need = createRequire(new URL("../../Server/package.json", import.meta.url));
const { v2 } = need("cloudinary");

v2.uploader.upload = async (file, { public_id: id }) => {
  copyFileSync(file, path.join("uploads", `${id}.jpg`));
  return { secure_url: `uploads/${id}.jpg` };
};
