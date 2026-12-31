// What an email address and a password must look like.
export const MIN_PASSWORD = 8;
export const MAX_PASSWORD = 72; // bcrypt ignores anything longer

const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

export const emailProblem = (email) =>
  typeof email === "string" && email.length <= 254 && EMAIL.test(email.trim()) ? "" : "Enter a valid email address";

export const passwordProblem = (password) =>
  typeof password === "string" && password.length >= MIN_PASSWORD && password.length <= MAX_PASSWORD
    ? ""
    : `Password must be ${MIN_PASSWORD} to ${MAX_PASSWORD} characters`;
