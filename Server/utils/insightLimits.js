// The most that one sender, or one server process, may cost in a day.
export const INSIGHT_LIMITS = {
  itemsPerBatch: 200,
  issuesPerBatch: 20,
  detailLength: 80,
  newVisitsPerDay: 5000,
  // Many phones share one address in Ethiopia, so this is generous.
  anonymousVisitsPerAddressHour: 300,
  visitBytesPerDay: 60 * 1024 * 1024,
  counterKeysPerDay: 20_000,
  bufferBytes: 30 * 1024 * 1024,
  pagesPerVisit: 40,
  pageHeight: 12_000,
  forgetPerMinute: 120,
  forgetAgainMs: 30_000,
};
