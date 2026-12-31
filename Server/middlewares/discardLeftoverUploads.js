// Uploaded pictures wait on the disk until they are sent to the picture host.
// Whatever is still there when the request ends, by an error or a lost
// connection, is removed. Goes right after the upload middleware.
import fs from "node:fs";
import { logEvent } from "../utils/logger.js";

const remove = ({ path }) =>
  fs.unlink(path, (error) => {
    if (error && error.code !== "ENOENT") logEvent("warn", "upload.not_removed", { code: error.code });
  });

export function discardLeftoverUploads(req, res, next) {
  const clear = () => (req.files ?? []).forEach(remove);
  if (res.destroyed || res.closed) return clear();
  res.once("close", clear);
  return next();
}
