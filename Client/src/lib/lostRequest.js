// A request that got no answer at all: a weak connection, not a "no".
export const isLost = (error) => Boolean(error) && !error.response && error.code !== "ERR_CANCELED" && error.name !== "CanceledError";

const TRIES = 3;

/** For useQuery: ask again only when the answer was lost on the way. */
export const retryLost = (failures, error) => failures < TRIES && isLost(error);
export const retryDelay = (failures) => Math.min(1000 * 2 ** failures, 4000);

/** Who is signed in: { user }, { user: null } when nobody is, or { lost: true } when it could not be asked. */
export async function whoIsSignedIn({ user, error, ask }) {
  if (user) return { user };
  if (error && !isLost(error)) return { user: null };
  const answer = await ask();
  if (answer.data) return { user: answer.data };
  return isLost(answer.error) ? { lost: true } : { user: null };
}
