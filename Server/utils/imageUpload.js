// A picture upload that only takes pictures, up to 5 MB, under a random name.
import fs from "node:fs";
import path from "node:path";
import multer from "multer";
import { nanoid } from "nanoid";

const TYPES = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" };
fs.mkdirSync(path.join(process.cwd(), "uploads"), { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, "uploads/"),
    filename: (_req, file, cb) => cb(null, `${nanoid()}${TYPES[file.mimetype]}`),
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) =>
    TYPES[file.mimetype] ? cb(null, true) : cb(new Error("Use a JPG, PNG or WebP picture")),
});

export const singleImage = (field) => {
  const receive = upload.single(field);
  return (req, res, next) =>
    receive(req, res, (error) => {
      if (!error) return next();
      const message = error.code === "LIMIT_FILE_SIZE" ? "The picture must be under 5 MB" : error.message;
      return res.status(400).json({ success: false, message });
    });
};
