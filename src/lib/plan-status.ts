// A module's status in the plan follows from where they put it, unless the student overrides it.
//   - in a semester that is over            -> done
//   - in the semester they're in right now  -> in progress
//   - in a later semester                   -> planned
//   - in the Reserved bin (no semester yet) -> reserved
// "Reserved" is stored (PlannerEntry.status = RESERVED, slot 0/0). The rest is worked out from the date every time
// the plan is read, so a module moves from planned to in progress to done by itself as the semesters go by, with
// nothing to keep in sync - until the student picks a tag by hand (PlannerEntry.phaseOverride), which then wins
// over the date for that module until it moves to another semester or they pick the automatic tag again.

export type StoredStatus = "COMPLETED" | "PLANNED" | "RESERVED";

/** A tag picked by hand; mirrors the PhaseOverride enum in the Prisma schema. */
export type PhaseOverrideValue = "DONE" | "IN_PROGRESS" | "PLANNED";

/** The phase a hand-picked tag stands for. */
export const OVERRIDE_TO_PHASE: Record<PhaseOverrideValue, TermPhase> = {
  DONE: "past",
  IN_PROGRESS: "current",
  PLANNED: "future",
};

/** The tag to store for a phase. */
export const PHASE_TO_OVERRIDE: Record<TermPhase, PhaseOverrideValue> = {
  past: "DONE",
  current: "IN_PROGRESS",
  future: "PLANNED",
};

/** Where a slot sits relative to today. */
export type TermPhase = "past" | "current" | "future";

/** What a module on the plan shows as. */
export type EntryPhase = TermPhase | "reserved";

/**
 * Where the student is in their degree. `index` counts semesters from the start of Year 1 Sem 1 (= 1), and may
 * be zero or negative before they've started. `inProgress` is false between semesters (the June-July break):
 * then `index` is the semester that just finished.
 */
export type CurrentTerm = { index: number; inProgress: boolean };

const SINGAPORE = "Asia/Singapore";

/** The calendar date in Singapore, since that's the clock NUS's semesters run on (servers usually run on UTC). */
function singaporeDate(now: Date): { year: number; month: number } {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: SINGAPORE, year: "numeric", month: "numeric" }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { year: get("year"), month: get("month") };
}

/** Position of a planner slot in `CurrentTerm.index` terms. Year 1 Sem 1 is 1; the exemption slot (0/0) is -2. */
export function termIndex(academicYear: number, semester: number): number {
  return (academicYear - 1) * 2 + semester;
}

/**
 * The semester the student is in on `now`, or null when we can't tell (accounts from before the matriculation
 * year was collected), in which case nothing is treated as done or in progress.
 *
 * The academic year starts in August: Aug-Dec is Sem 1, Jan-May is Sem 2, and June-July is the break between
 * them. That's a calendar approximation, not the Registrar's exact dates, which is plenty to say which side of
 * "now" a semester falls on.
 */
export function currentTerm(matriculationYear: number | null | undefined, now: Date = new Date()): CurrentTerm | null {
  if (matriculationYear == null) return null;
  const { year, month } = singaporeDate(now);
  const yearsIn = (month >= 8 ? year : year - 1) - matriculationYear;
  if (month >= 8) return { index: yearsIn * 2 + 1, inProgress: true };
  if (month <= 5) return { index: yearsIn * 2 + 2, inProgress: true };
  return { index: yearsIn * 2 + 2, inProgress: false };
}

export function termPhase(academicYear: number, semester: number, current: CurrentTerm | null): TermPhase {
  // The exemption slot holds credit already granted.
  if (academicYear < 1) return "past";
  if (!current) return "future";
  const index = termIndex(academicYear, semester);
  if (index < current.index) return "past";
  if (index === current.index) return current.inProgress ? "current" : "past";
  return "future";
}

type Placed = {
  status: StoredStatus;
  academicYear: number;
  semester: number;
  phaseOverride?: PhaseOverrideValue | null;
};

/** What the date says about a module in a semester, ignoring any tag the student picked. */
export function automaticPhase(entry: Placed, current: CurrentTerm | null): EntryPhase {
  if (entry.status === "RESERVED") return "reserved";
  return termPhase(entry.academicYear, entry.semester, current);
}

export function entryPhase(entry: Placed, current: CurrentTerm | null): EntryPhase {
  // Only a module in a real semester can be overridden: the Reserved bin is its own state, and exempted credit
  // (slot 0/0) is always done.
  if (entry.phaseOverride && entry.status !== "RESERVED" && entry.academicYear >= 1) {
    return OVERRIDE_TO_PHASE[entry.phaseOverride];
  }
  return automaticPhase(entry, current);
}

/**
 * The same entries with `status` replaced by what the placement says, for everything that counts progress
 * (degree buckets, minors, prerequisites). The semester in progress counts as planned: it isn't finished yet.
 */
export function withDerivedStatus<T extends Placed>(entries: T[], current: CurrentTerm | null): T[] {
  return entries.map((entry) => {
    const phase = entryPhase(entry, current);
    const status: StoredStatus = phase === "reserved" ? "RESERVED" : phase === "past" ? "COMPLETED" : "PLANNED";
    return status === entry.status ? entry : { ...entry, status };
  });
}
