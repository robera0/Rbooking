// On a restart, finish the requests already being handled before stopping.
const FORCE_AFTER_MS = 10_000;

export function shutdownOnSignal(server, closers, { exit = process.exit } = {}) {
  let stopping = false;
  const stop = (signal) => {
    if (stopping) return;
    stopping = true;
    console.log(`${signal} received, shutting down`);
    setTimeout(() => exit(1), FORCE_AFTER_MS).unref();
    server.close(async () => {
      await Promise.allSettled(closers.map((close) => close()));
      exit(0);
    });
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
}
