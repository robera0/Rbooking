import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export { isEventPassed8Hours } from "./eventEnded.js";

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}
