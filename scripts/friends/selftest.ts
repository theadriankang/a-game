// Checks for the friends features that need no database and no network: pairing, real-term alignment between
// students from different intakes, common free time, and the shared-modules suggestions.
//
//   npm run friends:selftest

import assert from "node:assert/strict";
import { bcompCs } from "../../src/lib/degree-requirements/bcomp-cs";
import { getDegreeStructureForProgramme } from "../../src/lib/degree-requirements/registry";
import type { ModuleInfo } from "../../src/lib/nusmods";
import { parseNusmodsShareLink } from "../../src/lib/nusmods-timetable";
import { currentTerm, withDerivedStatus } from "../../src/lib/plan-status";
import { resolveParsedTimetable } from "../../src/lib/timetable-resolve";
import { commonFreeWindows, type TimedLesson } from "../../src/lib/friends/free-time";
import { canonicalPair, otherUserId } from "../../src/lib/friends/pair";
import {
  codesNeedingInfo,
  computeSharedModules,
  type SharedPerson,
  type SharedPlanEntry,
} from "../../src/lib/friends/shared-modules";
import {
  absTermIndex,
  currentAbsTerm,
  parseTermId,
  pickDefaultTerm,
  termId,
  termLabel,
  toAbsTerm,
  toRelativeSlot,
} from "../../src/lib/friends/terms";

let failures = 0;
const pending: Promise<unknown>[] = [];
function test(name: string, fn: () => void | Promise<void>) {
  const report = (e: unknown) => {
    failures++;
    console.log(`FAIL ${name}\n     ${e instanceof Error ? e.message : e}`);
  };
  try {
    const r = fn();
    if (r instanceof Promise) pending.push(r.then(() => console.log(`ok   ${name}`), report));
    else console.log(`ok   ${name}`);
  } catch (e) {
    report(e);
  }
}

// --- pairing ---
test("a pair comes out the same whichever way round it's asked, and can't be a user with themselves", () => {
  assert.deepEqual(canonicalPair("b", "a"), { userAId: "a", userBId: "b" });
  assert.deepEqual(canonicalPair("a", "b"), { userAId: "a", userBId: "b" });
  assert.throws(() => canonicalPair("a", "a"));
  assert.equal(otherUserId({ userAId: "a", userBId: "b" }, "a"), "b");
  assert.equal(otherUserId({ userAId: "a", userBId: "b" }, "b"), "a");
  assert.equal(otherUserId({ userAId: "a", userBId: "b" }, "c"), null);
});

// --- real terms ---
test("Year/Sem turns into the real term and back, for students who started in different years", () => {
  // Year 2 Sem 1 for someone who started in 2025 is AY2026/27 Sem 1 - the same term as Year 1 Sem 1 for a 2026 intake.
  assert.deepEqual(toAbsTerm(2025, 2, 1), { ay: 2026, semester: 1 });
  assert.deepEqual(toAbsTerm(2026, 1, 1), { ay: 2026, semester: 1 });
  assert.deepEqual(toRelativeSlot(2025, { ay: 2026, semester: 2 }), { academicYear: 2, semester: 2 });
  assert.equal(toRelativeSlot(2027, { ay: 2026, semester: 1 }).academicYear, 0, "a term before they started is below Year 1");
});

test("term ids round-trip and reject junk", () => {
  assert.equal(termId({ ay: 2026, semester: 2 }), "2026-2");
  assert.deepEqual(parseTermId("2026-2"), { ay: 2026, semester: 2 });
  for (const bad of ["", "2026", "2026-5", "26-1", "2026-0", "x-1", null, undefined]) assert.equal(parseTermId(bad), null, String(bad));
  assert.equal(termLabel({ ay: 2026, semester: 1 }), "AY2026/27 Sem 1");
});

test("the current real term follows the Singapore calendar, including the break", () => {
  const at = (iso: string) => currentAbsTerm(new Date(iso));
  assert.deepEqual(at("2026-12-10T05:00:00Z"), { term: { ay: 2026, semester: 1 }, inProgress: true });
  assert.deepEqual(at("2027-02-01T05:00:00Z"), { term: { ay: 2026, semester: 2 }, inProgress: true });
  assert.deepEqual(at("2027-06-15T05:00:00Z"), { term: { ay: 2026, semester: 2 }, inProgress: false });
  assert.deepEqual(at("2026-08-20T05:00:00Z"), { term: { ay: 2026, semester: 1 }, inProgress: true });
});

test("the default term is the current or next one, else the latest", () => {
  const t = (ay: number, semester: number) => ({ ay, semester });
  const now = t(2026, 2);
  assert.deepEqual(pickDefaultTerm([t(2025, 1), t(2026, 2), t(2027, 1)], now), t(2026, 2));
  assert.deepEqual(pickDefaultTerm([t(2025, 1), t(2027, 1)], now), t(2027, 1));
  assert.deepEqual(pickDefaultTerm([t(2025, 1), t(2025, 2)], now), t(2025, 2));
  assert.equal(pickDefaultTerm([], now), null);
  assert.ok(absTermIndex(t(2026, 2)) < absTermIndex(t(2027, 1)));
});

// --- free time ---
const lesson = (day: string, startTime: string, endTime: string): TimedLesson => ({ day, startTime, endTime });
const monday = (windows: ReturnType<typeof commonFreeWindows>) => windows.filter((w) => w.day === "Monday").map((w) => `${w.start}-${w.end}`);

test("free time is the gaps between lessons within the teaching day, and an empty day is free all day", () => {
  const w = commonFreeWindows([[lesson("Monday", "1000", "1200"), lesson("Monday", "1400", "1500")]]);
  assert.deepEqual(monday(w), ["0800-1000", "1200-1400", "1500-2200"]);
  assert.deepEqual(w.filter((x) => x.day === "Tuesday").map((x) => `${x.start}-${x.end}`), ["0800-2200"]);
  assert.equal(w.find((x) => x.day === "Monday" && x.start === "1200")!.minutes, 120);
});

test("two people's lessons both block time, overlaps and back-to-back lessons merge, and short gaps are dropped", () => {
  const me = [lesson("Monday", "0900", "1100"), lesson("Monday", "1300", "1400")];
  const them = [lesson("Monday", "1000", "1200"), lesson("Monday", "1200", "1300")];
  // Busy 0900-1400 as one block. Free: 0800-0900 is only 60 min (kept at the default minimum), then 1400-2200.
  assert.deepEqual(monday(commonFreeWindows([me, them])), ["0800-0900", "1400-2200"]);
  assert.deepEqual(monday(commonFreeWindows([me, them], { minMinutes: 90 })), ["1400-2200"]);
});

test("lessons outside the window, on other days, or with bad times don't create or break windows", () => {
  const w = commonFreeWindows([
    [lesson("Monday", "0600", "0900"), lesson("Monday", "2100", "2300"), lesson("Monday", "xx", "1000"), lesson("Monday", "1100", "1000"), lesson("Saturday", "1000", "1200")],
  ]);
  assert.deepEqual(monday(w), ["0900-2100"]);
  assert.ok(w.every((x) => x.day !== "Saturday"), "weekdays only by default");
});

test("a lesson that runs past the end of the teaching day closes it without leaving a negative gap", () => {
  assert.deepEqual(monday(commonFreeWindows([[lesson("Monday", "2000", "2200")]])), ["0800-2000"]);
  assert.deepEqual(monday(commonFreeWindows([[lesson("Monday", "0800", "2200")]])), []);
});

// --- shared modules ---
const NOW = new Date("2026-12-10T05:00:00Z");
const CS = "Bachelor of Computing in Computer Science (School of Computing)";
const csStructure = getDegreeStructureForProgramme(CS);
assert.equal(csStructure, bcompCs);

let nextId = 0;
const e = (moduleCode: string | null, academicYear: number, semester: number, extra: Partial<SharedPlanEntry> = {}): SharedPlanEntry => ({
  id: `e${nextId++}`,
  moduleCode,
  label: moduleCode ?? "Reserved",
  mc: 4,
  academicYear,
  semester,
  status: "PLANNED",
  requirementTag: null,
  ...extra,
});

function person(matriculationYear: number, entries: SharedPlanEntry[], programme = CS): SharedPerson {
  const term = currentTerm(matriculationYear, NOW);
  return {
    matriculationYear,
    mathBackground: null,
    structure: getDegreeStructureForProgramme(programme),
    term,
    entries: withDerivedStatus(entries, term),
  };
}

const info = (moduleCode: string, extra: Partial<ModuleInfo> = {}): ModuleInfo => ({ moduleCode, title: moduleCode, moduleCredit: "4", ...extra });

// Me: started 2025 (Year 2 Sem 1 now = AY2026/27 Sem 1). Friend: started 2026 (Year 1 Sem 1 now) - the same real term.
test("the same module in the same real semester is 'together' even when the two are in different years, and a different semester isn't", () => {
  const me = person(2025, [e("CS2030S", 2, 1), e("CS2040S", 1, 2)]);
  const friend = person(2026, [e("CS2030S", 1, 1), e("CS2040S", 1, 1)]);
  const r = computeSharedModules(me, friend, {});
  assert.deepEqual(r.together.map((t) => t.moduleCode), ["CS2030S"]);
  assert.equal(termId(r.together[0].term), "2026-1");
});

test("a friend's upcoming module you don't have is suggested, with the requirement it would fill", () => {
  const me = person(2025, [e("CS2030S", 2, 1)]);
  const friend = person(2026, [e("CS2100", 1, 2), e("GEC1001", 1, 2)]);
  const r = computeSharedModules(me, friend, {});
  const byCode = Object.fromEntries(r.canJoinFriend.map((s) => [s.moduleCode, s]));
  assert.equal(byCode.CS2100.fills, "CS Foundation");
  assert.equal(byCode.GEC1001.fills, "Cultures and Connections");
  assert.equal(termId(byCode.CS2100.term), "2026-2");
  assert.equal(byCode.CS2100.issue, null);
});

test("a module that would only be an elective for the viewer, or whose requirement is already met, has no 'fills'", () => {
  const me = person(2025, [e("CS1101S", 1, 1), e("CS2030S", 2, 1)]);
  // Digital Literacy is a 4 MC pick-one and CS1101S already covers it, so UTC2851 would just be an elective for me.
  // CS3217 isn't in any list of mine, so it falls through to Unrestricted Electives.
  const friend = person(2026, [e("UTC2851", 1, 2), e("CS3217", 1, 2)]);
  const r = computeSharedModules(me, friend, {});
  assert.ok(r.canJoinFriend.length === 2);
  assert.ok(r.canJoinFriend.every((s) => s.fills === null));
});

test("modules you already have (planned, done, or exempted), or that are in a semester that's over, underway, or predates you, aren't suggested", () => {
  const me = person(2025, [
    e("CS2030S", 2, 1),
    e("CS1231S", 0, 0, { status: "COMPLETED" }), // exempted credit
    e("MA1521", 1, 1),
  ]);
  const friend = person(2025, [
    e("CS2030S", 2, 2), // already in my plan, wherever
    e("CS1231S", 2, 2), // I'm exempt from it
    e("CS2040S", 1, 1), // Year 1 Sem 1 is AY2025/26 Sem 1: over for me
    e("CS2106", 2, 1), // AY2026/27 Sem 1 is the semester I'm in now: too late to add a module
    e("CS3230", 2, 2), // fine
  ]);
  const r = computeSharedModules(me, friend, {});
  assert.deepEqual(r.canJoinFriend.map((s) => s.moduleCode), ["CS3230"]);

  // ...and a friend who started later can't be offered a term before they began.
  const early = person(2024, [e("CS2100", 1, 1)]);
  const late = person(2026, [e("CS2040S", 1, 1)]);
  assert.deepEqual(computeSharedModules(late, early, {}).canJoinFriend, []);
});

test("a suggestion says when it doesn't fit your plan, and ranks behind ones that fill a requirement and fit", () => {
  const me = person(2025, [e("CS2030S", 2, 1)]);
  const friend = person(2026, [e("CS3230", 1, 2), e("CS2100", 1, 2), e("GEC1001", 1, 2)]);
  const infoByCode = {
    // I haven't got CS2040S anywhere in my plan, so CS3230 doesn't fit yet.
    CS3230: info("CS3230", { prereqTree: "CS2040S" }),
    CS2100: info("CS2100"),
  };
  const r = computeSharedModules(me, friend, infoByCode);
  const byCode = Object.fromEntries(r.canJoinFriend.map((s) => [s.moduleCode, s]));
  assert.match(byCode.CS3230.issue ?? "", /CS2040S/);
  assert.equal(byCode.CS2100.issue, null);
  // Fills + fits first (CS2100, GEC1001 - in code order), then fills but doesn't fit (CS3230).
  assert.deepEqual(r.canJoinFriend.map((s) => s.moduleCode), ["CS2100", "GEC1001", "CS3230"]);
});

test("the friend-could-join list is worded neutrally and judged against the friend's plan, not yours", () => {
  const me = person(2025, [e("CS3230", 2, 2), e("CS2100", 2, 2)]);
  const friend = person(2026, [e("CS2040S", 1, 1), e("CS2030S", 1, 1)]);
  const infoByCode = { CS3230: info("CS3230", { prereqTree: "CS2040S" }), CS2100: info("CS2100") };
  const r = computeSharedModules(me, friend, infoByCode);
  const byCode = Object.fromEntries(r.friendCanJoin.map((s) => [s.moduleCode, s]));
  // The friend has CS2040S in Year 1 Sem 1, before the Year 1 Sem 2 slot CS3230 would take, so it fits their plan.
  assert.equal(byCode.CS3230.issue, null);
  assert.equal(byCode.CS3230.fills, "CS Foundation");

  const friendWithout = person(2026, [e("CS2030S", 1, 1)]);
  const r2 = computeSharedModules(me, friendWithout, infoByCode);
  const issue = r2.friendCanJoin.find((s) => s.moduleCode === "CS3230")!.issue ?? "";
  assert.ok(issue.length > 0);
  assert.ok(!/your plan|CS2040S/i.test(issue), `shouldn't speak as the friend or spell out their plan: ${issue}`);
});

test("compulsory modules neither of you has planned are listed once, with when they run", () => {
  const me = person(2025, [e("CS2030S", 2, 1)]);
  const friend = person(2026, [e("CS2040S", 1, 1)]);
  const r = computeSharedModules(me, friend, {
    CS2100: info("CS2100", { semesterData: [{ semester: 1 }, { semester: 2 }] }),
    CS3230: info("CS3230", { semesterData: [{ semester: 2 }] }),
  });
  const codes = r.bothStillNeed.map((m) => m.moduleCode);
  assert.ok(codes.includes("CS2100") && codes.includes("CS3230"));
  assert.ok(!codes.includes("CS2030S"), "I've planned CS2030S, so it isn't something we both still need");
  assert.ok(!codes.includes("CS2040S"), "and the friend has planned CS2040S");
  assert.deepEqual(r.bothStillNeed.find((m) => m.moduleCode === "CS2100")!.offeredSemesters, [1, 2]);
  assert.equal(r.bothStillNeed.find((m) => m.moduleCode === "CS2101")!.offeredSemesters, null, "no NUSMods data -> unknown, not empty");
});

test("a friend on a programme with no modelled requirements still gets suggestions, just without requirement labels", () => {
  const other = "Bachelor of Arts (Faculty of Arts and Social Sciences)";
  const me = person(2025, [e("CS2030S", 2, 2)]);
  const friend = person(2026, [e("PL1101E", 1, 2)], other);
  const r = computeSharedModules(me, friend, {});
  assert.deepEqual(r.canJoinFriend.map((s) => s.moduleCode), ["PL1101E"]);
  assert.equal(r.canJoinFriend[0].fills, null);
  // Mirror direction judged against the generic structure: nothing to fill, but nothing blown up either.
  assert.deepEqual(r.friendCanJoin.map((s) => s.moduleCode), ["CS2030S"]);
  assert.equal(r.friendCanJoin[0].fills, null);
  assert.deepEqual(r.bothStillNeed, [], "a generic structure has no named compulsory modules to intersect");
});

test("Reserved placeholders never show up as shared modules", () => {
  const me = person(2025, [e("CS2030S", 2, 1), e(null, 0, 0, { status: "RESERVED" })]);
  const friend = person(2026, [e(null, 0, 0, { status: "RESERVED" }), e("CS2030S", 1, 1)]);
  const r = computeSharedModules(me, friend, {});
  assert.deepEqual(r.together.map((t) => t.moduleCode), ["CS2030S"]);
  assert.deepEqual(r.canJoinFriend, []);
});

test("codesNeedingInfo asks only for what the suggestions use", () => {
  const me = person(2025, [e("CS2030S", 2, 2)]);
  const friend = person(2026, [e("CS2100", 1, 2)]);
  const codes = codesNeedingInfo(me, friend);
  assert.ok(codes.includes("CS2100"), "a join candidate");
  assert.ok(codes.includes("CS2030S"), "the friend could join me on this one");
  assert.ok(codes.includes("CS2040S"), "both still need it");
  assert.equal(new Set(codes).size, codes.length, "no repeats");
});

// --- timetable resolution (shared with the Timetable page) ---
test("a share link resolves to its lessons, and reports what it couldn't find instead of dropping it silently", async () => {
  const parsed = parseNusmodsShareLink("https://nusmods.com/timetable/sem-1/share?CS2030S=LEC:1,TUT:9&CS1010=LAB:1&XX9999=LEC:1&MA1521=LEC:1");
  const fake = async (_ay: string, code: string): Promise<ModuleInfo> => {
    if (code === "XX9999") throw new Error("404");
    if (code === "CS2030S") {
      return info(code, {
        title: "Programming Methodology II",
        semesterData: [{ semester: 1, timetable: [
          { classNo: "1", lessonType: "Lecture", day: "Monday", startTime: "1000", endTime: "1200", weeks: [1, 2], venue: "LT1" },
          { classNo: "2", lessonType: "Tutorial", day: "Tuesday", startTime: "1000", endTime: "1100", weeks: [1, 2], venue: "COM1" },
        ] }],
      });
    }
    if (code === "MA1521") return info(code, { semesterData: [{ semester: 2, timetable: [] }] });
    return info(code, { semesterData: [{ semester: 1 }] });
  };
  const r = await resolveParsedTimetable(parsed, "2026-2027", fake);
  assert.equal(r.semester, 1);
  assert.deepEqual(r.lessons.map((l) => `${l.moduleCode} ${l.lessonType} ${l.classNo}`), ["CS2030S Lecture 1"]);
  assert.equal(r.problems.length, 4, r.problems.join(" | "));
  assert.ok(r.problems.some((p) => p.startsWith("CS2030S") && p.includes("Tutorial 9")));
  assert.ok(r.problems.some((p) => p.startsWith("XX9999")));
  assert.ok(r.problems.some((p) => p.startsWith("CS1010")));
  assert.ok(r.problems.some((p) => p.startsWith("MA1521")));
});

Promise.all(pending).then(() => {
  if (failures > 0) {
    console.log(`\n${failures} failed`);
    process.exit(1);
  }
  console.log("\nall passed");
});
