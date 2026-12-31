// Phone photos are large, so they are made smaller before they are sent.
const LONGEST = 1600;
const QUALITY = 0.85;
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

export function scaledSize(width, height, longest = LONGEST) {
  const scale = Math.min(1, longest / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

export async function redraw(file, { longest = LONGEST, quality = QUALITY } = {}) {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const { width, height } = scaledSize(bitmap.width, bitmap.height, longest);
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const context = canvas.getContext("2d");
  // JPEG has no transparency.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
  if (!blob) throw new Error("The picture could not be converted");
  return new File([blob], "photo.jpg", { type: "image/jpeg" });
}

/** { file } to send, or { problem } to show. */
export async function preparePhoto(file, shrink = (picked) => redraw(picked)) {
  if (!file.type.startsWith("image/") || file.type === "image/svg+xml") return { problem: "Choose a photo" };
  // A browser that cannot read the format sends the original.
  const ready = await shrink(file).catch(() => file);
  return ready.size > MAX_PHOTO_BYTES ? { problem: "That photo is too large. Choose a smaller one." } : { file: ready };
}
