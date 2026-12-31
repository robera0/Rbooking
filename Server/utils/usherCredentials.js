// Usernames and passwords for gate staff. No letters or numbers that look alike,
// because these are read out loud and typed on a phone.
import crypto from "node:crypto";

const LETTERS = "abcdefghjkmnpqrstuvwxyz23456789";
const GROUPS = 3;
const GROUP_LENGTH = 4;
const USERNAME = /^[a-z0-9][a-z0-9._-]{2,29}$/;

const pick = () => LETTERS[crypto.randomInt(LETTERS.length)];

/** For example "kfm4-tq7w-xh2p". */
export const makePassword = () =>
  Array.from({ length: GROUPS }, () => Array.from({ length: GROUP_LENGTH }, pick).join("")).join("-");

/** The username as it is stored, or "" when it cannot be one. */
export function cleanUsername(value) {
  const name = typeof value === "string" ? value.trim().toLowerCase() : "";
  return USERNAME.test(name) ? name : "";
}

/** A username from a person's name: "Abel Tesfaye" gives "abel482". */
export function suggestUsername(name) {
  const first = String(name ?? "").toLowerCase().split(/\s+/)[0].replace(/[^a-z]/g, "").slice(0, 16);
  return `${first || "gate"}${crypto.randomInt(100, 1000)}`;
}
