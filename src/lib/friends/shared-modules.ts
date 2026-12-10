// What two friends could take together. Everything here is pure (no database, no network), so it can be checked
// without either, and the caller supplies NUSMods module data it fetched itself.
//
// Four lists, from the viewer's side:
//   together        - both already have the module planned in the same real semester.
//   canJoinFriend   - a module the friend plans that the viewer doesn't have, in a semester that hasn't started yet.
//   friendCanJoin   - the mirror image: a module the viewer plans that the friend doesn't have.
//   bothStillNeed   - specific compulsory modules neither has planned yet (the "Still to clear" lists intersected).
//
// The two "join" lists say whether the module would fill a degree requirement that person hasn't met yet, and whether
// it fits their plan as it stands (prerequisites, preclusions), so the useful ones can be put first. A friend on a
// programme that isn't modelled bucket-by-bucket (anyone but BComp CS so far, see registry.ts) gets no requirement
// hints - the modules are still listed, just without a "fills" label.

import type { DegreeStructure } from "@/lib/degree-requirements/types";
import { bucketPlannerEntries, findBucketForEntry } from "@/lib/degree-requirements/bucket";
import { computeStillToClear } from "@/lib/degree-requirements/still-to-clear";
import type { ModuleInfo } from "@/lib/nusmods";
import { checkPlan } from "@/lib/prereq-check";
import { termPhase, type CurrentTerm } from "@/lib/plan-status";
import { absTermIndex, toAbsTerm, toRelativeSlot, type AbsTerm } from "./terms";

export type SharedPlanEntry = {
  id: string;
  moduleCode: string | null;
  label: string;
  mc: number;
  academicYear: number;
  semester: number;
  /** The status the plan shows (see withDerivedStatus), not the raw stored one. */
  status: "COMPLETED" | "PLANNED" | "RESERVED";
  requirementTag: string | null;
};

export type SharedPerson = {
  matriculationYear: number;
  mathBackground: string | null;
  structure: DegreeStructure;
  term: CurrentTerm | null;
  entries: SharedPlanEntry[];
};

export type TogetherModule = { moduleCode: string; label: string; term: AbsTerm };

export type JoinSuggestion = {
  moduleCode: string;
  label: string;
  mc: number;
  term: AbsTerm;
  /** Label of the requirement it would count toward (one still short of its MC), or null if it'd just be an elective. */
  fills: string | null;
  /** Why it doesn't fit the plan as it stands, or null if it does. Worded for whoever is reading it. */
  issue: string | null;
};

export type BothNeedModule = { moduleCode: string; bucketLabel: string; offeredSemesters: number[] | null };

export type SharedModules = {
  together: TogetherModule[];
  canJoinFriend: JoinSuggestion[];
  friendCanJoin: JoinSuggestion[];
  bothStillNeed: BothNeedModule[];
};

const upper = (code: string) => code.toUpperCase();

/** Entries that are a real module in a real semester: not a Reserved placeholder, not exempted credit (year 0). */
function placed(entries: SharedPlanEntry[]): (SharedPlanEntry & { moduleCode: string })[] {
  return entries.filter(
    (e): e is SharedPlanEntry & { moduleCode: string } => !!e.moduleCode && e.status !== "RESERVED" && e.academicYear >= 1
  );
}

type Candidate = { entry: SharedPlanEntry & { moduleCode: string }; term: AbsTerm; slot: { academicYear: number; semester: number } };

/**
 * `other`'s modules that `viewer` could still sit in on: not already theirs, and in a semester that hasn't started
 * for them. The one in progress is left out too - nobody can add a module partway through a semester.
 */
function joinCandidates(viewer: SharedPerson, other: SharedPerson): Candidate[] {
  // Exempted credit counts as having the module, so it's checked against every entry, not just placed ones.
  const have = new Set(viewer.entries.filter((e) => e.moduleCode && e.status !== "RESERVED").map((e) => upper(e.moduleCode!)));
  const seen = new Set<string>();
  const out: Candidate[] = [];
  for (const entry of placed(other.entries)) {
    const code = upper(entry.moduleCode);
    if (have.has(code) || seen.has(code)) continue;
    const term = toAbsTerm(other.matriculationYear, entry.academicYear, entry.semester);
    const slot = toRelativeSlot(viewer.matriculationYear, term);
    if (slot.academicYear < 1) continue; // before the viewer started
    if (termPhase(slot.academicYear, slot.semester, viewer.term) !== "future") continue;
    seen.add(code);
    out.push({ entry, term, slot });
  }
  return out;
}

function bothStillNeedCodes(a: SharedPerson, b: SharedPerson) {
  const theirs = new Set(computeStillToClear(b.entries, b.structure).map((i) => i.moduleCode));
  return computeStillToClear(a.entries, a.structure).filter((i) => theirs.has(i.moduleCode));
}

/**
 * The module codes computeSharedModules wants NUSMods data for (to check prerequisites and show which semesters a
 * module runs), so the caller can fetch just those.
 */
export function codesNeedingInfo(me: SharedPerson, friend: SharedPerson): string[] {
  return [
    ...new Set([
      ...joinCandidates(me, friend).map((c) => upper(c.entry.moduleCode)),
      ...joinCandidates(friend, me).map((c) => upper(c.entry.moduleCode)),
      ...bothStillNeedCodes(me, friend).map((i) => i.moduleCode),
    ]),
  ];
}

function suggestJoins(
  viewer: SharedPerson,
  other: SharedPerson,
  infoByCode: Record<string, ModuleInfo | undefined>,
  audience: "viewer" | "other"
): JoinSuggestion[] {
  const progress = bucketPlannerEntries(viewer.entries, viewer.structure);
  const remaining = new Map(progress.map((p) => [p.bucketId, Math.max(p.requiredMc - p.completedMc - p.plannedMc, 0)]));
  const labelOf = new Map(viewer.structure.buckets.map((b) => [b.id, b.label]));

  const suggestions = joinCandidates(viewer, other).map(({ entry, term, slot }): JoinSuggestion => {
    const code = upper(entry.moduleCode);

    // Matched by module code alone: the other person's requirementTag names a bucket in *their* structure.
    const bucketId = findBucketForEntry(
      { moduleCode: code, mc: entry.mc, status: "PLANNED", requirementTag: null },
      viewer.structure.buckets,
      viewer.structure.fallbackBucketId
    );
    const fills =
      bucketId !== viewer.structure.fallbackBucketId && (remaining.get(bucketId) ?? 0) > 0 ? (labelOf.get(bucketId) ?? null) : null;

    // Ask the existing plan checker what would happen if this module were added in that semester.
    const probe = { id: `__join:${code}`, moduleCode: code, academicYear: slot.academicYear, semester: slot.semester, status: "PLANNED" as const };
    const problem = checkPlan([...viewer.entries, probe], infoByCode, { mathBackground: viewer.mathBackground })
      .get(probe.id)
      ?.find((v) => v.kind === "prereq" || v.kind === "preclusion");
    // checkPlan words its messages for the person whose plan it is ("... in your plan"). When the reader is the
    // other friend, say it neutrally rather than put that in their mouth - and don't spell out a friend's plan.
    const issue = problem ? (audience === "viewer" ? problem.message : "It doesn't fit their plan as it stands.") : null;

    return { moduleCode: code, label: entry.label, mc: entry.mc, term, fills, issue };
  });

  // Ones that fill a requirement and fit come first; then by semester, then code.
  const rank = (s: JoinSuggestion) => (s.fills && !s.issue ? 0 : s.fills ? 1 : !s.issue ? 2 : 3);
  return suggestions.sort(
    (a, b) => rank(a) - rank(b) || absTermIndex(a.term) - absTermIndex(b.term) || a.moduleCode.localeCompare(b.moduleCode)
  );
}

export function computeSharedModules(
  me: SharedPerson,
  friend: SharedPerson,
  infoByCode: Record<string, ModuleInfo | undefined>
): SharedModules {
  const friendTerms = new Map(
    placed(friend.entries).map((e) => [upper(e.moduleCode), toAbsTerm(friend.matriculationYear, e.academicYear, e.semester)] as const)
  );
  const together: TogetherModule[] = [];
  for (const entry of placed(me.entries)) {
    const mine = toAbsTerm(me.matriculationYear, entry.academicYear, entry.semester);
    const theirs = friendTerms.get(upper(entry.moduleCode));
    if (theirs && theirs.ay === mine.ay && theirs.semester === mine.semester) {
      together.push({ moduleCode: upper(entry.moduleCode), label: entry.label, term: mine });
    }
  }
  together.sort((a, b) => absTermIndex(a.term) - absTermIndex(b.term) || a.moduleCode.localeCompare(b.moduleCode));

  return {
    together,
    canJoinFriend: suggestJoins(me, friend, infoByCode, "viewer"),
    friendCanJoin: suggestJoins(friend, me, infoByCode, "other"),
    bothStillNeed: bothStillNeedCodes(me, friend).map((i) => ({
      moduleCode: i.moduleCode,
      bucketLabel: i.bucketLabel,
      offeredSemesters: infoByCode[i.moduleCode]?.semesterData?.map((s) => s.semester) ?? null,
    })),
  };
}
