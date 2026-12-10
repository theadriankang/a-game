// Common free time: the stretches of the teaching day in which nobody in a group has a lesson.
//
// Deliberately simple and conservative. A lesson counts as busy every week of the semester, even one that runs only
// in odd weeks or on a handful of weeks (its `weeks` field is ignored), so what comes out is time that is free in
// every teaching week. That under-reports a little for alternating classes, but it never suggests a slot that
// clashes in some week. Exams, consultations and anything not on a NUSMods timetable are invisible to it.

export type TimedLesson = { day: string; startTime: string; endTime: string };

export type FreeWindow = {
  day: string;
  /** "HHMM", 24-hour, the way NUSMods writes lesson times. */
  start: string;
  end: string;
  minutes: number;
};

export type FreeTimeOptions = {
  days?: string[];
  /** Minutes after midnight the teaching day starts and ends. */
  dayStart?: number;
  dayEnd?: number;
  /** Shorter gaps than this aren't worth meeting in. */
  minMinutes?: number;
};

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

/** "0930" -> 570. NaN for anything that isn't four digits, which callers skip. */
export function hhmmToMinutes(hhmm: string): number {
  return /^\d{4}$/.test(hhmm) ? Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(2)) : NaN;
}

export function minutesToHhmm(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}${String(minutes % 60).padStart(2, "0")}`;
}

/**
 * Free windows common to everyone in `people` (one lesson list each), in day order and then time order. Works for
 * any number of people, so a group of friends later needs no change here.
 */
export function commonFreeWindows(people: TimedLesson[][], options: FreeTimeOptions = {}): FreeWindow[] {
  const days = options.days ?? WEEKDAYS;
  const dayStart = options.dayStart ?? 8 * 60;
  const dayEnd = options.dayEnd ?? 22 * 60;
  const minMinutes = options.minMinutes ?? 60;

  const out: FreeWindow[] = [];
  for (const day of days) {
    const busy: [number, number][] = [];
    for (const lessons of people) {
      for (const lesson of lessons) {
        if (lesson.day !== day) continue;
        const start = hhmmToMinutes(lesson.startTime);
        const end = hhmmToMinutes(lesson.endTime);
        if (Number.isNaN(start) || Number.isNaN(end) || end <= start) continue;
        busy.push([start, end]);
      }
    }
    busy.sort((a, b) => a[0] - b[0]);

    const push = (from: number, to: number) => {
      if (to - from >= minMinutes) out.push({ day, start: minutesToHhmm(from), end: minutesToHhmm(to), minutes: to - from });
    };

    // Sweep the day left to right; `cursor` is where the free stretch that's currently open began. Overlapping and
    // back-to-back lessons just keep pushing it forward.
    let cursor = dayStart;
    for (const [start, end] of busy) {
      if (cursor >= dayEnd) break;
      if (start > cursor) push(cursor, Math.min(start, dayEnd));
      cursor = Math.max(cursor, end);
    }
    if (cursor < dayEnd) push(cursor, dayEnd);
  }
  return out;
}
