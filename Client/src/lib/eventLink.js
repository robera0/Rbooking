// Event links that say what they are:
//   /events/lost-in-langano-by-linkup-hawassa-6b1c0f851ee44857dc44e0b4
// Only the id at the end is used to find the event, so links stay valid after a
// rename, and old links that are just the id keep working.
const OBJECT_ID = /^[a-f0-9]{24}$/i;
const TRAILING_ID = /-([a-f0-9]{24})$/i;

// Latin letters and numbers only: other scripts turn into unreadable %E1%8B…
// codes when a link is pasted into a chat.
const slugify = (text, maxLength) =>
  String(text || "")
    .normalize("NFKD")
    .replace(/[̀-ͯ'’]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "")
    .slice(0, maxLength)
    .replace(/-+$/, "");

export const eventPath = (event, organizerName) => {
  const id = String(event?._id ?? "");
  if (!OBJECT_ID.test(id)) return `/events/${id}`;
  const name = slugify(event.name, 60);
  const organizer = slugify(organizerName, 30);
  const words = name && organizer ? `${name}-by-${organizer}` : name || organizer;
  return `/events/${words ? `${words}-` : ""}${id}`;
};

export const eventIdFromParam = (param) => param?.match(TRAILING_ID)?.[1] ?? param;

/** The organizer's public page: /organizers/linkup-hawassa-<id>. */
export const organizerPath = (organizer) => {
  const words = slugify(organizer?.organizationName, 60);
  return `/organizers/${words ? `${words}-` : ""}${String(organizer?.profileId ?? organizer?._id ?? "")}`;
};
