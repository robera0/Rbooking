// Cuts waiting items into batches the server accepts.

export const MAX_ITEMS = 200;
export const MAX_BYTES = 46 * 1024;

/** The list with one more, the oldest leaving when it is full. */
export const keepItem = (items, item) => [...items.slice(1 - MAX_ITEMS), item];

const size = (value) => new TextEncoder().encode(JSON.stringify(value)).length;
const aged = ({ at, ...item }, now) => ({ ...item, t: Math.max(0, Math.round(now - at)) });

function group(items, room) {
  const groups = items.reduce((done, item) => {
    const bytes = size(item) + 1;
    const last = done[done.length - 1];
    const full = !last || last.items.length >= MAX_ITEMS || last.bytes + bytes > room;
    if (full) return [...done, { items: [item], bytes }];
    return [...done.slice(0, -1), { items: [...last.items, item], bytes: last.bytes + bytes }];
  }, []);
  return groups.map((g) => g.items);
}

/** Request bodies ready to send; none when there is nothing to say. */
export function buildBatches(header, items, { now, activeMs }) {
  if (!items.length && activeMs < 1000) return [];
  const timed = items.map((item) => aged(item, now));
  const room = MAX_BYTES - size({ ...header, activeMs, items: [] });
  const groups = timed.length ? group(timed, room) : [[]];
  return groups.map((list, i) => JSON.stringify({ ...header, activeMs: i ? 0 : activeMs, items: list }));
}
