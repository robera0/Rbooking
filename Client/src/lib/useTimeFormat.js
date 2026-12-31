import { useSyncExternalStore } from "react";
import { getTimeFormat, onTimeFormat } from "./timeFormat.js";

/** The chosen time format; the component draws again when it changes. */
export const useTimeFormat = () => useSyncExternalStore(onTimeFormat, getTimeFormat);
