// Saves of one event from Telegram or the phone app run one after another, so the publishing
// rules cannot be slipped past by a second request changing the tickets in
// between. Per server process, and per person: a stranger's requests, which are
// refused later, must not hold up the owner's.
const queues = new Map();
// A save that never answers must not block the event for good.
const MAX_WAIT_MS = 60_000;

const isGone = (res) => Boolean(res.destroyed || res.closed);

const whenFinished = (res) =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, MAX_WAIT_MS);
    timer.unref();
    res.once("close", () => {
      clearTimeout(timer);
      resolve();
    });
  });

export function oneTelegramSaveAtATime(req, res, next) {
  if (!req.user?.telegram && !req.user?.app) return next();
  // The sender has hung up: "close" will not come again, so it must not queue.
  if (isGone(res)) return undefined;
  const key = `${req.user.id}:${req.params.eventId}`;
  const previous = queues.get(key) ?? Promise.resolve();
  const finished = whenFinished(res);
  const tail = previous.then(() => finished);
  queues.set(key, tail);
  tail.then(() => queues.get(key) === tail && queues.delete(key));
  // Someone who hung up while waiting is skipped, or it would run beside the next one.
  previous.then(() => !isGone(res) && next());
  return undefined;
}
