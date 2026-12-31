// Pictures for events and organizer sign-up: images only, limited in size and
// number, stored under a name of our own choosing.
import fs from "node:fs";
import path from "node:path";
import multer from "multer";
import { nanoid } from "nanoid";

export const MAX_FILES = 10;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

// No SVG: it can carry scripts, and uploads are served from our own address.
const TYPES = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "image/avif": ".avif",
  "image/heic": ".heic",
  "image/heif": ".heif",
};

const MESSAGES = {
  LIMIT_FILE_SIZE: "Each picture must be under 10 MB",
  LIMIT_FILE_COUNT: "Add up to 10 pictures",
  LIMIT_UNEXPECTED_FILE: "Add up to 10 pictures",
  NOT_AN_IMAGE: "Only pictures can be uploaded (JPG, PNG, WebP, GIF, AVIF or HEIC)",
  LIMIT_FIELD_VALUE: "That text is too long",
};

fs.mkdirSync(path.join(process.cwd(), "uploads"), { recursive: true });

const receiver = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, "uploads/"),
    filename: (_req, file, cb) => cb(null, `${nanoid()}${TYPES[file.mimetype]}`),
  }),
  limits: { fileSize: MAX_FILE_BYTES, files: MAX_FILES },
  fileFilter: (_req, file, cb) => {
    if (TYPES[file.mimetype]) return cb(null, true);
    return cb(Object.assign(new Error(MESSAGES.NOT_AN_IMAGE), { code: "NOT_AN_IMAGE" }));
  },
});

// Multer removes what it had already saved when it refuses a request.
const answering = (receive) => (req, res, next) =>
  receive(req, res, (error) => {
    if (!error) return next();
    const refused = error instanceof multer.MulterError || error.code === "NOT_AN_IMAGE";
    if (!refused) return next(error);
    const message = MESSAGES[error.code] ?? "That upload could not be read";
    return res.status(400).json({ success: false, message });
  });

export const upload = {
  single: (field) => answering(receiver.single(field)),
  array: (field, maxCount) => answering(receiver.array(field, maxCount)),
};
