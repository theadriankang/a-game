// A friendship is one row per pair of users, so the pair has to come out the same whichever of the two is asking.
// Storing the ids in sorted order is what lets the database's unique constraint (Friendship @@unique([userAId,
// userBId])) rule out duplicates and crossed requests, rather than relying on every code path remembering to check.

export type UserPair = { userAId: string; userBId: string };

export function canonicalPair(x: string, y: string): UserPair {
  if (x === y) throw new Error("A user can't be friends with themselves.");
  return x < y ? { userAId: x, userBId: y } : { userAId: y, userBId: x };
}

/** The other person in a friendship, or null when `me` isn't one of the two (so a route can answer 404). */
export function otherUserId(pair: UserPair, me: string): string | null {
  if (pair.userAId === me) return pair.userBId;
  if (pair.userBId === me) return pair.userAId;
  return null;
}
