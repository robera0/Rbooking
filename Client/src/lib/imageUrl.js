// Posters are stored on Cloudinary at whatever size the organizer uploaded,
// often several MB. Cloudinary can send a smaller copy if the link says so:
// right format for the browser, compressed, never wider than `width`.
const UPLOADED = /^(https?:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(v\d+\/.+)$/;

// Widths in image pixels, about twice the size each spot has on screen.
export const IMAGE_WIDTH = { thumb: 320, card: 800, banner: 1080, full: 1600 };

export const sizedImage = (url, width) => {
  const parts = typeof url === "string" ? url.match(UPLOADED) : null;
  return parts ? `${parts[1]}f_auto,q_auto,c_limit,w_${width}/${parts[2]}` : url;
};
