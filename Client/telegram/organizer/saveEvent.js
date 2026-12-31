// Saving the form: a new event is made as a draft, then sent its photo, then
// given its tickets and status. A retry carries on with the same draft.
import { createFields, publishFields, cancelFields, postponeFields, toFormData, updateFields } from "./eventPayload.js";

export const APPROVAL_NEEDED = "APPROVAL_NEEDED";

export const patchEvent = (request, eventId, fields, photo) =>
  request(`/api/auth/admin/events/${eventId}`, { method: "PATCH", body: toFormData(fields, photo), as: "organizer" });

const PHOTO_TRIES = 3;
const PHOTO_LOST = "Your details are saved, but the photo didn’t go through. Press the button again to send it.";
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function createDraft(request, form) {
  const { event } = await request("/api/auth/admin/addEvents", {
    method: "POST",
    body: toFormData(createFields(form)),
    as: "organizer",
  });
  return { event, sentPhoto: null };
}

// Alone, and tried again: a photo that will not send must not lose the event.
// Each try names the pictures to keep, so a repeat never adds the photo twice.
async function sendPhoto(request, eventId, existingPictures, photo, wait) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return (await patchEvent(request, eventId, { existingPictures }, photo)).event;
    } catch (error) {
      // An answer below 500 is meant for the person: asking again changes nothing.
      if (error.status && error.status < 500) throw error;
      if (attempt === PHOTO_TRIES) throw new Error(PHOTO_LOST, { cause: error });
      await wait(1500 * attempt);
    }
  }
}

async function withPhoto(request, event, photo, wait) {
  // A new photo takes the cover's place; any other pictures stay.
  const others = (event.pictures ?? []).slice(1);
  const saved = await sendPhoto(request, event._id, others, photo, wait);
  if (!others.length) return saved;
  // New uploads are added last, so move it to the front.
  const cover = saved.pictures.at(-1);
  return (await patchEvent(request, event._id, { existingPictures: [cover, ...others] })).event;
}

/**
 * `stored` is null for a new event, else { event, sentPhoto }. `onStored` is
 * told what the server now holds, so the next try starts from there.
 */
export async function saveEvent({ request, form, stored, publish, onStored, wait = pause }) {
  let current = stored ?? (await createDraft(request, form));
  onStored(current);
  if (form.photo && form.photo !== current.sentPhoto) {
    current = { event: await withPhoto(request, current.event, form.photo, wait), sentPhoto: form.photo };
    onStored(current);
  }
  const { event } = current;
  const answer = await patchEvent(request, event._id, updateFields(form, event, { publish, existingPictures: event.pictures ?? [] }));
  onStored({ event: answer.event, sentPhoto: form.photo });
  return { event: answer.event, approvalNeeded: answer.code === APPROVAL_NEEDED };
}

export async function publishEvent(request, event) {
  const answer = await patchEvent(request, event._id, publishFields(event));
  return { event: answer.event, approvalNeeded: answer.code === APPROVAL_NEEDED };
}

export const cancelEvent = async (request, event) =>
  (await patchEvent(request, event._id, cancelFields(event))).event;

export const postponeEvent = async (request, event, parts, dateTbd) =>
  (await patchEvent(request, event._id, postponeFields(event, parts, dateTbd))).event;
