// Sends queued Telegram messages the moment they are queued. The timer in
// app.js wakes it too, for retries and for messages meant for later.
import { sendDueMessages } from "./telegramOutbox.service.js";
import { logEvent } from "../utils/logger.js";

export function createSender({ send = sendDueMessages, ready = () => true, clock = Date.now } = {}) {
  let running = false;
  let again = false;
  let pausedUntil = 0;

  /** Never throws. While a run is going, asks it for one more round. */
  const wake = async () => {
    again = true;
    if (running) return;
    running = true;
    try {
      while (again && ready() && clock() >= pausedUntil) {
        again = false;
        const { pauseMs = 0 } = await send(new Date(clock()));
        pausedUntil = clock() + pauseMs;
      }
    } catch (error) {
      logEvent("error", "telegram.sender", { reason: error.message });
    } finally {
      running = false;
    }
  };
  return { wake };
}
