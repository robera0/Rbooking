// Page speed as the browser measures it, sent once for the first page.

const observe = (signal, type, options, each) => {
  try {
    const observer = new PerformanceObserver((list) => list.getEntries().forEach(each));
    observer.observe({ type, buffered: true, ...options });
    signal.addEventListener("abort", () => observer.disconnect());
  } catch {
    // This browser does not measure it.
  }
};

export function watchVitals({ signal, add }) {
  let values = {};
  let done = false;
  const set = (name, value) => {
    values = { ...values, [name]: value };
  };

  const navigation = performance.getEntriesByType?.("navigation")?.[0];
  if (navigation?.responseStart > 0) set("TTFB", navigation.responseStart);
  observe(signal, "largest-contentful-paint", {}, (entry) => set("LCP", entry.startTime));
  observe(signal, "layout-shift", {}, (entry) => {
    if (!entry.hadRecentInput) set("CLS", (values.CLS ?? 0) + entry.value);
  });
  observe(signal, "event", { durationThreshold: 40 }, (entry) => {
    if (entry.interactionId) set("INP", Math.max(values.INP ?? 0, entry.duration));
  });

  return {
    flush(page) {
      if (done || !page) return;
      done = true;
      const at = Date.now();
      Object.entries(values).forEach(([name, value]) => add({ k: "vital", page, name, value, at }));
    },
  };
}
