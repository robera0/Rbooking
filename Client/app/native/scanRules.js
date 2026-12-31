// The reader's own code for "closed by the person".
const CLOSED = "OS-PLUG-BARC-0006";
// It says the same when the camera cannot start, but then at once: nobody
// closes a camera this fast.
const TOO_FAST_MS = 700;

export const closedByPerson = (code, afterMs) => code === CLOSED && afterMs >= TOO_FAST_MS;
