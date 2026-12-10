// The planner and the saved timetables number everything relative to the student: "Year 2, Sem 1". Two friends who
// started in different years mean different calendar semesters by the same label, so before anything is compared
// between them it has to be turned into a real academic term, using each person's matriculation year.
//
// An AbsTerm is that real term: `ay` is the year the academic year starts in (2026 for AY2026/27), `semester` is 1 or 2.

import { currentTerm } from "@/lib/plan-status";

export type AbsTerm = { ay: number; semester: number };

/** Stable string form, safe in a URL: "2026-1". */
export function termId(t: AbsTerm): string {
  return `${t.ay}-${t.semester}`;
}

export function parseTermId(raw: string | null | undefined): AbsTerm | null {
  const m = /^(\d{4})-([1-4])$/.exec(raw ?? "");
  return m ? { ay: Number(m[1]), semester: Number(m[2]) } : null;
}

/** "AY2026/27 Sem 1" */
export function termLabel(t: AbsTerm): string {
  return `AY${t.ay}/${String(t.ay + 1).slice(2)} Sem ${t.semester}`;
}

/** NUSMods' spelling of the academic year, as its API paths want it: "2026-2027". */
export function acadYearString(ay: number): string {
  return `${ay}-${ay + 1}`;
}

/** A student's "Year N, Sem S" as the real term it falls in. */
export function toAbsTerm(matriculationYear: number, academicYear: number, semester: number): AbsTerm {
  return { ay: matriculationYear + academicYear - 1, semester };
}

/**
 * The same real term as "Year N, Sem S" for a student who started in `matriculationYear`. academicYear comes out
 * below 1 for a term before they started, which callers treat as "not available to them".
 */
export function toRelativeSlot(matriculationYear: number, t: AbsTerm): { academicYear: number; semester: number } {
  return { academicYear: t.ay - matriculationYear + 1, semester: t.semester };
}

/** A number that grows with time, for ordering terms and measuring how far apart two are. */
export function absTermIndex(t: AbsTerm): number {
  // x4 rather than x2 so a special term (sem 3/4) can't collide with the next year's sem 1.
  return t.ay * 4 + (t.semester - 1);
}

/**
 * The real term it is today (in Singapore). Reuses plan-status's calendar rules by asking for a student who started
 * in "year 0": their term index then counts semesters from year 0, which is just the calendar.
 */
export function currentAbsTerm(now: Date = new Date()): { term: AbsTerm; inProgress: boolean } {
  const c = currentTerm(0, now)!;
  return { term: { ay: Math.floor((c.index - 1) / 2), semester: ((c.index - 1) % 2) + 1 }, inProgress: c.inProgress };
}

/**
 * Which of `candidates` to show first: the current or next upcoming term, and if they're all in the past, the most
 * recent one.
 */
export function pickDefaultTerm(candidates: AbsTerm[], now: AbsTerm): AbsTerm | null {
  if (candidates.length === 0) return null;
  const sorted = [...candidates].sort((a, b) => absTermIndex(a) - absTermIndex(b));
  return sorted.find((t) => absTermIndex(t) >= absTermIndex(now)) ?? sorted[sorted.length - 1];
}
