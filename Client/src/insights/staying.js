// A request cut off because the person is leaving the page is not a failure.
// So "no answer" is only counted when the page is still open a moment later.
const WAIT_MS = 3000;
const LEAVING_MS = 20000;

export function watchStaying(signal) {
  let leftAt = -Infinity;
  const leaving = () => {
    leftAt = performance.now();
  };
  window.addEventListener("beforeunload", leaving, { signal });
  window.addEventListener("pagehide", leaving, { signal });
  window.addEventListener("pageshow", () => {
    leftAt = -Infinity;
  }, { signal });

  return (work) => {
    setTimeout(() => {
      const stayed = document.visibilityState === "visible" && performance.now() - leftAt > LEAVING_MS;
      if (!signal.aborted && stayed) work();
    }, WAIT_MS);
  };
}
