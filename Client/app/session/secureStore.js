// Keychain or Keystore on a phone. In a plain browser: memory only, so a token
// is never left in localStorage.
import { SecureStorage } from "@aparajita/capacitor-secure-storage";
import { isNative } from "../native/device.js";
import { createSessionStorage } from "./sessionModel.js";

const memory = new Map();

const backend = {
  get: async (key) => (isNative() ? SecureStorage.getItem(key) : (memory.get(key) ?? null)),
  set: async (key, value) => (isNative() ? SecureStorage.setItem(key, value) : void memory.set(key, value)),
  remove: async (key) => (isNative() ? SecureStorage.removeItem(key) : void memory.delete(key)),
};

export const sessionStorage = createSessionStorage(backend);
