// Is this account still allowed in? A suspension must take effect on sessions
// that are already signed in, not only at the next sign-in.
import mongoose from "mongoose";

const TTL_MS = 15_000;
const cache = new Map();

export const forgetAccount = (userId) => cache.delete(String(userId));

export async function accountBlocked(userId) {
  if (!mongoose.isValidObjectId(userId) || mongoose.connection.readyState !== 1) return false;
  const key = String(userId);
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.blocked;
  // The raw collection, so soft-deleted accounts are seen too.
  const user = await mongoose.connection
    .collection("users")
    .findOne({ _id: new mongoose.Types.ObjectId(key) }, { projection: { status: 1, deletedAt: 1 } });
  const blocked = Boolean(user && (user.deletedAt || (user.status && user.status !== "active")));
  if (cache.size > 5000) cache.clear();
  cache.set(key, { blocked, until: Date.now() + TTL_MS });
  return blocked;
}

/** Asked of the database now, for changes that must not rest on a cached answer. */
export async function accountIsSuspended(userId) {
  forgetAccount(userId);
  return accountBlocked(userId);
}
