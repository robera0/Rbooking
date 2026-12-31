// The Christmas decorations, kept until after Genna (January 7).
const ENDS = Date.parse("2027-01-09T00:00:00+03:00");
const STARTS = Date.parse("2026-12-20T00:00:00+03:00");

export const isFestive = (now = new Date()) => now.getTime() >= STARTS && now.getTime() < ENDS;
