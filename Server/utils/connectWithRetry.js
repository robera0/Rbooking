// Keeps trying to reach the database, waiting longer each time (up to 30s), so
// a short outage at start-up does not leave the server without one for good.
const FIRST_WAIT_MS = 2000;
const MAX_WAIT_MS = 30_000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function connectWithRetry(
  connect,
  { wait = sleep, log = console.error } = {},
) {
  for (let delay = FIRST_WAIT_MS; ; delay = Math.min(delay * 2, MAX_WAIT_MS)) {
    try {
      await connect();
      return;
    } catch (error) {
      log(`Database not reachable, retrying in ${delay / 1000}s: ${error.message}`);
      await wait(delay);
    }
  }
}
