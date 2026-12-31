// The cover photo of a new organizer or club. It is sent after the account is
// made, so a photo that is slow to send can never stop a sign-up.
import { preparePhoto, redraw } from "../../telegram/organizer/photo.js";

const COVER = { longest: 1280, quality: 0.75 };
const TRIES = 3;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const prepareCover = (file) => preparePhoto(file, (picked) => redraw(picked, COVER));

/** True when the photo arrived. send(formData) makes the request. */
export async function sendCover(file, send, wait = pause) {
  for (let attempt = 0; attempt < TRIES; attempt += 1) {
    try {
      const body = new FormData();
      body.append("coverPage", file);
      await send(body);
      return true;
    } catch (error) {
      // An answer means the server refused this photo; asking again changes nothing.
      if (error?.response && error.response.status < 500) return false;
      if (attempt < TRIES - 1) await wait(2000 * (attempt + 1));
    }
  }
  return false;
}
