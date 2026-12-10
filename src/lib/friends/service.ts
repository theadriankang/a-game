// The database- and NUSMods-facing side of the friends features. The decisions themselves (who is free when, what could
// be taken together) live in the pure modules next to this one; this file just loads what they need and hands back
// plain JSON for the API routes.
//
// Everything here takes the signed-in user's id and a friendship id the caller has already proved they're on, so a
// route can't be talked into reading anyone who isn't an accepted friend.

import { prisma } from "@/lib/prisma";
import { getDegreeStructureForProgramme } from "@/lib/degree-requirements/registry";
import { currentTerm, withDerivedStatus } from "@/lib/plan-status";
import { getModuleInfo, NUSMODS_ACAD_YEAR, type ModuleInfo } from "@/lib/nusmods";
import { resolveTimetable, type ResolvedTimetable } from "@/lib/timetable-resolve";
import { otherUserId } from "./pair";
import { commonFreeWindows, type FreeWindow } from "./free-time";
import { codesNeedingInfo, computeSharedModules, type SharedModules, type SharedPerson } from "./shared-modules";
import {
  absTermIndex,
  acadYearString,
  currentAbsTerm,
  parseTermId,
  pickDefaultTerm,
  termId,
  toAbsTerm,
  type AbsTerm,
} from "./terms";

/** Most requests one person can have waiting at once - a guard against using requests to pester people. */
export const MAX_PENDING_OUTGOING = 20;

export type FriendSummary = { friendshipId: string; name: string; email: string; since: string };

/** What the Friends page shows: current friends, requests to answer, and requests waiting on someone else. */
export async function listFriendships(userId: string) {
  const rows = await prisma.friendship.findMany({
    where: { OR: [{ userAId: userId }, { userBId: userId }] },
    include: {
      userA: { select: { name: true, email: true } },
      userB: { select: { name: true, email: true } },
    },
    orderBy: { updatedAt: "desc" },
  });

  const friends: FriendSummary[] = [];
  const incoming: FriendSummary[] = [];
  const outgoing: FriendSummary[] = [];
  for (const row of rows) {
    const other = row.userAId === userId ? row.userB : row.userA;
    const summary: FriendSummary = {
      friendshipId: row.id,
      name: other.name ?? other.email,
      email: other.email,
      since: row.updatedAt.toISOString(),
    };
    if (row.status === "ACCEPTED") friends.push(summary);
    else if (row.requestedById === userId) outgoing.push(summary);
    else incoming.push(summary);
  }
  friends.sort((a, b) => a.name.localeCompare(b.name));
  return { friends, incoming, outgoing };
}

/**
 * The other person in an *accepted* friendship that `userId` is part of - or null for anything else (no such
 * friendship, not theirs, still a request), which routes answer as a plain 404 so they don't reveal which it was.
 */
export async function getAcceptedFriend(friendshipId: string, userId: string) {
  const friendship = await prisma.friendship.findUnique({ where: { id: friendshipId } });
  if (!friendship || friendship.status !== "ACCEPTED") return null;
  const friendId = otherUserId(friendship, userId);
  if (!friendId) return null;
  const friend = await prisma.user.findUnique({ where: { id: friendId }, select: { id: true, name: true, email: true } });
  return friend ? { friendshipId: friendship.id, friendId: friend.id, name: friend.name ?? friend.email } : null;
}

// --- modules ---

type PersonRow = { matriculationYear: number | null; programme: string | null; mathBackground: string | null };

async function loadPerson(userId: string, user: PersonRow): Promise<SharedPerson | null> {
  if (user.matriculationYear == null) return null;
  const stored = await prisma.plannerEntry.findMany({ where: { userId } });
  const term = currentTerm(user.matriculationYear);
  return {
    matriculationYear: user.matriculationYear,
    mathBackground: user.mathBackground,
    structure: getDegreeStructureForProgramme(user.programme),
    term,
    // The plan's Done / In progress / Planned follows the date (and any tag picked by hand), not what's stored.
    entries: withDerivedStatus(stored, term).map((e) => ({
      id: e.id,
      moduleCode: e.moduleCode,
      label: e.label,
      mc: e.mc,
      academicYear: e.academicYear,
      semester: e.semester,
      status: e.status,
      requirementTag: e.requirementTag,
    })),
  };
}

const PERSON_SELECT = { matriculationYear: true, programme: true, mathBackground: true } as const;

export type MissingYear = { ok: false; reason: "missing-matriculation-year"; who: "you" | "friend" };

/**
 * Both plans are laid out by "Year N, Sem S", which means different real semesters for people who started in
 * different years, so we can only compare once both have said when they started.
 */
export async function loadSharedModules(
  userId: string,
  friendId: string
): Promise<{ ok: true; modules: SharedModules } | MissingYear> {
  const [meRow, friendRow] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: PERSON_SELECT }),
    prisma.user.findUnique({ where: { id: friendId }, select: PERSON_SELECT }),
  ]);
  if (!meRow || !friendRow) return { ok: false, reason: "missing-matriculation-year", who: "friend" };
  const [me, friend] = await Promise.all([loadPerson(userId, meRow), loadPerson(friendId, friendRow)]);
  if (!me) return { ok: false, reason: "missing-matriculation-year", who: "you" };
  if (!friend) return { ok: false, reason: "missing-matriculation-year", who: "friend" };

  // Best-effort, like the planner: a module NUSMods can't give us is treated as having no prerequisites to check.
  const infoByCode: Record<string, ModuleInfo | undefined> = Object.fromEntries(
    await Promise.all(
      codesNeedingInfo(me, friend).map(async (code) => {
        try {
          return [code, await getModuleInfo(NUSMODS_ACAD_YEAR, code)] as const;
        } catch {
          return [code, undefined] as const;
        }
      })
    )
  );

  return { ok: true, modules: computeSharedModules(me, friend, infoByCode) };
}

// --- free time ---

export type TermOption = { ay: number; semester: number; mine: boolean; theirs: boolean };

export type FreeTimeResult =
  | MissingYear
  | {
      ok: true;
      /** Every real term either of you has saved a timetable for, oldest first. */
      terms: TermOption[];
      selected: AbsTerm | null;
      /** Null when there's nothing to compare yet: one of you hasn't saved a timetable for `selected`, or a saved link
       *  couldn't be read. See `terms` for who's missing. */
      free: FreeWindow[] | null;
      /** Modules NUSMods couldn't give lessons for. Their classes are missing, so `free` may be too generous. */
      problems: string[];
    };

async function savedByTerm(userId: string, matriculationYear: number): Promise<Map<string, string>> {
  const saved = await prisma.savedTimetable.findMany({ where: { userId } });
  return new Map(saved.map((s) => [termId(toAbsTerm(matriculationYear, s.academicYear, s.semester)), s.shareUrl]));
}

async function resolveSaved(shareUrl: string, term: AbsTerm, whose: string): Promise<{ resolved?: ResolvedTimetable; problems: string[] }> {
  try {
    const resolved = await resolveTimetable(shareUrl, acadYearString(term.ay));
    return { resolved, problems: resolved.problems.map((p) => `${whose}: ${p}`) };
  } catch {
    return { problems: [`${whose}: the saved timetable link couldn't be read.`] };
  }
}

export async function loadFreeTime(
  userId: string,
  friendId: string,
  friendName: string,
  requestedTerm: string | null
): Promise<FreeTimeResult> {
  const [meRow, friendRow] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { matriculationYear: true } }),
    prisma.user.findUnique({ where: { id: friendId }, select: { matriculationYear: true } }),
  ]);
  if (meRow?.matriculationYear == null) return { ok: false, reason: "missing-matriculation-year", who: "you" };
  if (friendRow?.matriculationYear == null) return { ok: false, reason: "missing-matriculation-year", who: "friend" };

  const [mine, theirs] = await Promise.all([
    savedByTerm(userId, meRow.matriculationYear),
    savedByTerm(friendId, friendRow.matriculationYear),
  ]);

  const ids = new Set([...mine.keys(), ...theirs.keys()]);
  const terms: TermOption[] = [...ids]
    .map((id) => ({ term: parseTermId(id)!, id }))
    .sort((a, b) => absTermIndex(a.term) - absTermIndex(b.term))
    .map(({ term, id }) => ({ ...term, mine: mine.has(id), theirs: theirs.has(id) }));

  const bothHave = terms.filter((t) => t.mine && t.theirs);
  const selected = parseTermId(requestedTerm) ?? pickDefaultTerm(bothHave, currentAbsTerm().term);
  if (!selected) return { ok: true, terms, selected: null, free: null, problems: [] };

  const myUrl = mine.get(termId(selected));
  const theirUrl = theirs.get(termId(selected));
  if (!myUrl || !theirUrl) return { ok: true, terms, selected, free: null, problems: [] };

  const [a, b] = await Promise.all([resolveSaved(myUrl, selected, "You"), resolveSaved(theirUrl, selected, friendName)]);
  const problems = [...a.problems, ...b.problems];
  if (!a.resolved || !b.resolved) return { ok: true, terms, selected, free: null, problems };

  return { ok: true, terms, selected, free: commonFreeWindows([a.resolved.lessons, b.resolved.lessons]), problems };
}
