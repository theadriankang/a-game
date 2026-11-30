"use client";

import { useEffect, useRef, useState, type DragEvent, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import Link from "next/link";
import { describeBucketMatch, type BucketProgress } from "@/lib/degree-requirements/bucket";
import type { RequirementBucketDef } from "@/lib/degree-requirements/types";
import type { PrereqViolation } from "@/lib/prereq-check";
import type { ProgrammeNudge } from "@/lib/minors/nudges";
import {
  automaticPhase,
  entryPhase,
  PHASE_TO_OVERRIDE,
  termPhase,
  type CurrentTerm,
  type EntryPhase,
  type PhaseOverrideValue,
} from "@/lib/plan-status";
import { ANYTIME_UNITS, canUseSu, suUsage } from "@/lib/su-budget";
import { readProgressPanelPosition, type ProgressPanelPosition } from "@/lib/appearance";
import { PhaseTag, type SemesterChoice } from "./phase-tag";
import { ProgrammeNudges } from "./programme-nudges";
import { SuBudgetDialog, type SuDialogEntry } from "./su-budget-dialog";
import { ViolationBadge } from "./violation-badge";

type Entry = {
  id: string;
  moduleCode: string | null;
  label: string;
  mc: number;
  academicYear: number;
  semester: number;
  status: "COMPLETED" | "PLANNED" | "RESERVED";
  requirementTag: string | null;
  isSU: boolean;
  // A Done / In progress / Planned tag the student picked by hand; null when it follows the semester and the date.
  phaseOverride: PhaseOverrideValue | null;
};

// What the S/U button on a card shows: absent when the module can't be S/U'd at all (no button), otherwise on or
// off. Pressing it when that would go over the budget opens the picker instead of being refused.
type SuControl = { on: boolean };

// A change held back because it would bust the S/U budget, until the student picks which modules to keep.
type SuConflict = {
  entryId: string;
  patch: { isSU: true } | { academicYear: number; semester: number };
};

// A specific compulsory module the degree structure still expects that isn't in the
// plan yet — see src/lib/degree-requirements/still-to-clear.ts for what qualifies.
type StillToClearEntry = {
  bucketId: string;
  bucketLabel: string;
  group: string;
  moduleCode: string;
  title: string;
  mc: number;
};

type ModuleAnalysisData = {
  summary: string;
  tags: string[];
  sources: string[];
  status: "PENDING" | "COMPLETED" | "FAILED" | "THIN_DATA";
};

type ModuleGlanceData = {
  moduleCode: string;
  title: string;
  mc: number;
  department: string | null;
  faculty: string | null;
  workload: number[] | null;
  semestersOffered: number[];
  prereqCodes: string[];
  preclusion: string | null;
  description: string | null;
};

const WORKLOAD_LABELS = ["Lecture", "Tutorial", "Lab", "Project", "Self-study"];

type Props = {
  userName: string | null;
  suBudgetTotalMc: number;
  suWindowYears: number;
  suEligibleCodes: string[];
  // Where the student is in their degree today, which decides whether each semester (and so each module in it)
  // is done, in progress or still planned. Null when we don't know their matriculation year.
  currentTerm: CurrentTerm | null;
  semesterEntries: Entry[];
  // Modules the student is considering but hasn't put in a semester yet.
  reservedEntries: Entry[];
  exemptionEntries: Entry[];
  exemptionYear: number;
  exemptionSemester: number;
  buckets: BucketProgress<Entry>[];
  // Second majors, minors and specialisations the plan already covers or is close to; empty when there are none.
  programmeNudges: ProgrammeNudge[];
  bucketDefs: RequirementBucketDef[];
  stillToClear: StillToClearEntry[];
  degreeLabel: string;
  degreeTotalMc: number;
  violationsByEntryId: Record<string, PrereqViolation[]>;
  analysisByCode: Record<string, ModuleAnalysisData>;
  pendingAnalysisCodes: string[];
  // Shows the Admin nav link below. Computed server-side from User.isAdmin —
  // see src/lib/admin.ts; this component never decides admin-ness itself.
  isAdmin: boolean;
};

const COLUMN_TAG: Partial<Record<EntryPhase, string>> = { past: "Done", current: "Now" };

// Key for the Reserved bin among the grid's columns (drag-over highlight, which add form is open). Semester
// columns use "<year>-<semester>", so this can't collide.
const RESERVED_KEY = "reserved";

// The grid always shows the standard 4 years x 2 semesters, whether or
// not a column has any modules in it yet - so creating a "semester" isn't
// a step on its own, you just add modules straight into whichever column
// you want. `extraYears` (years a user has explicitly added beyond the
// standard 4, e.g. for an overrun year) and any entry that happens to
// already live beyond year 4 both extend the grid too.
const BASE_YEARS = [1, 2, 3, 4];
const SEMESTERS = [1, 2];

function buildColumns(entries: Entry[], extraYears: number[]) {
  const years = Array.from(
    new Set([...BASE_YEARS, ...extraYears, ...entries.map((e) => e.academicYear)])
  ).sort((a, b) => a - b);

  const columns: { academicYear: number; semester: number; entries: Entry[] }[] = [];
  for (const year of years) {
    for (const sem of SEMESTERS) {
      columns.push({
        academicYear: year,
        semester: sem,
        entries: entries.filter((e) => e.academicYear === year && e.semester === sem),
      });
    }
  }
  return columns;
}

export function PlannerBoard({
  userName,
  suBudgetTotalMc,
  suWindowYears,
  suEligibleCodes,
  currentTerm,
  semesterEntries,
  reservedEntries,
  exemptionEntries,
  exemptionYear,
  exemptionSemester,
  buckets,
  programmeNudges,
  bucketDefs,
  stillToClear,
  degreeLabel,
  degreeTotalMc,
  violationsByEntryId,
  analysisByCode,
  pendingAnalysisCodes,
  isAdmin,
}: Props) {
  const router = useRouter();
  const [addingTo, setAddingTo] = useState<string | null>(null);
  const [extraYears, setExtraYears] = useState<number[]>([]);
  const [draggingEntryId, setDraggingEntryId] = useState<string | null>(null);
  const [draggingChip, setDraggingChip] = useState<StillToClearEntry | null>(null);
  const [breakdownTab, setBreakdownTab] = useState<"overview" | "clear">("overview");
  // Settings -> Appearance -> "Progress panel position". Read on mount (client-only, localStorage-backed)
  // so the server-rendered markup matches the first client render; defaults to "bottom" until then, same
  // as the default in src/lib/appearance.ts.
  const [progressPanelPosition, setProgressPanelPosition] = useState<ProgressPanelPosition>("bottom");
  useEffect(() => {
    setProgressPanelPosition(readProgressPanelPosition());
  }, []);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [expandedCode, setExpandedCode] = useState<string | null>(null);
  const [view, setView] = useState<"semester" | "requirement">("semester");
  const [requestingCode, setRequestingCode] = useState<string | null>(null);
  const [hoveredEntryId, setHoveredEntryId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [suConflict, setSuConflict] = useState<SuConflict | null>(null);
  const [suSaving, setSuSaving] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  // Measured rather than hardcoded, so the content shell below is offset by exactly however tall the
  // header actually renders (it's a fixed element now, so it no longer pushes the rest of the page down
  // on its own - something has to reserve that space instead).
  const [headerHeight, setHeaderHeight] = useState(0);
  useEffect(() => {
    const node = headerRef.current;
    if (!node) return;
    const recompute = () => setHeaderHeight(node.offsetHeight);
    recompute();
    const observer = new ResizeObserver(recompute);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const gridRowRef = useRef<HTMLDivElement>(null);
  const gridScrollerRef = useRef<HTMLDivElement>(null);
  const lastColumnRef = useRef<HTMLButtonElement>(null);
  // Scroll-snap only actually lands on a snap point if the browser's own natural max scroll position
  // (content width minus viewport width) happens to coincide with one. With no padding at all, it usually
  // doesn't - the browser then just clamps to however far it can physically go, which can stop mid-column,
  // showing a column sliced in half behind the sticky Reserved bin. Padding enough to let the very LAST
  // column reach exact flush alignment (an earlier attempt) fixes that but overshoots badly: whenever the
  // viewport is wide enough, that padding sits fully inside view once scrolled to, which just moves the bug
  // into a big empty void past "+ Add another year" instead of a sliced column. Neither extreme is needed:
  // a snap point only has to exist somewhere at or past the natural max scroll, not specifically at the
  // last column. Snap points repeat every PITCH px (one column + its gap), so the browser can never need
  // more than one PITCH worth of padding to reach the next valid one - which is small enough to never read
  // as a void, and still guarantees every resting position is a clean, unsliced column boundary.
  const [trailingSpacerWidth, setTrailingSpacerWidth] = useState(0);
  useEffect(() => {
    const scroller = gridScrollerRef.current;
    const button = lastColumnRef.current;
    if (!scroller || !button) return;
    const SCROLL_PADDING_LEFT = 240; // keep in sync with the scroll-pl-[240px] + sticky bin width below
    const PITCH = 236; // one column (220px, w-[220px]) plus the row's own gap-4 (16px)
    const recompute = () => {
      const scrollerRect = scroller.getBoundingClientRect();
      const btnRect = button.getBoundingClientRect();
      const naturalEnd = btnRect.left - scrollerRect.left + scroller.scrollLeft + btnRect.width;
      const naturalMaxScroll = Math.max(0, naturalEnd - scroller.clientWidth);
      if (naturalMaxScroll <= 0) {
        // Everything already fits in view with room to spare - nothing to scroll to, so no padding needed.
        setTrailingSpacerWidth(0);
        return;
      }
      const distancePastPhase = naturalMaxScroll - SCROLL_PADDING_LEFT;
      const remainder = ((distancePastPhase % PITCH) + PITCH) % PITCH;
      const neededPadding = remainder === 0 ? 0 : PITCH - remainder;
      setTrailingSpacerWidth(neededPadding);
    };
    recompute();
    const observer = new ResizeObserver(recompute);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, [progressPanelPosition, extraYears, semesterEntries]);

  async function requestAnalysis(moduleCode: string) {
    setRequestingCode(moduleCode);
    await fetch(`/api/modules/${moduleCode}/analysis`, { method: "POST" });
    setRequestingCode(null);
    router.refresh();
  }

  const semesters = buildColumns(semesterEntries, extraYears);
  // Where a reserved module can be planned from its tag: every semester on the grid, with what the date says
  // about it.
  const semesterChoices: SemesterChoice[] = semesters.map((col) => ({
    academicYear: col.academicYear,
    semester: col.semester,
    label: `Year ${col.academicYear} · Sem ${col.semester}`,
    phase: termPhase(col.academicYear, col.semester, currentTerm),
  }));
  const groupOrder = ["Common Curriculum", "Programme Requirements", "Unrestricted Electives"];
  const bucketsByGroup = groupOrder.map((group) => ({
    group,
    buckets: buckets.filter((b) => b.group === group),
  }));

  const stillToClearByBucket = Array.from(
    stillToClear.reduce((map, item) => {
      const existing = map.get(item.bucketId);
      if (existing) existing.items.push(item);
      else map.set(item.bucketId, { bucketLabel: item.bucketLabel, items: [item] });
      return map;
    }, new Map<string, { bucketLabel: string; items: StillToClearEntry[] }>())
  );

  // Drops a still-to-clear chip straight into a semester/the Reserved bin as a new
  // PLANNED entry, using the same add-module endpoint the "+ Add module" form uses.
  function dropChip(chip: StillToClearEntry, academicYear: number, semester: number) {
    return addEntry({
      academicYear,
      semester,
      moduleCode: chip.moduleCode,
      label: chip.title,
      mc: chip.mc,
      status: academicYear === 0 && semester === 0 ? "RESERVED" : "PLANNED",
    });
  }

  async function deleteEntry(id: string) {
    await fetch(`/api/planner/${id}`, { method: "DELETE" });
    router.refresh();
  }

  // One PATCH for every kind of edit. The server can refuse (e.g. a move that would push an S/U module past
  // what the budget allows), so show its reason instead of silently doing nothing.
  async function patchEntry(id: string, body: Record<string, unknown>) {
    const res = await fetch(`/api/planner/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) {
      setActionError(null);
    } else {
      const data = await res.json().catch(() => null);
      setActionError(data?.error ?? "Couldn't save that change.");
    }
    router.refresh();
  }

  // Parking a module in the Reserved bin. The server also takes it off S/U and drops any hand-picked tag, since
  // a reserved module isn't in a semester yet.
  function reserveEntry(id: string) {
    return patchEntry(id, { status: "RESERVED" });
  }

  // Clicking a card's tag. Reserved moves the module into the bin; the other three are a hand-picked override of
  // what the semester and date say (the server drops it again if it's the tag they'd give anyway).
  function pickPhase(id: string, phase: EntryPhase) {
    if (phase === "reserved") return reserveEntry(id);
    return patchEntry(id, { phaseOverride: PHASE_TO_OVERRIDE[phase] });
  }

  // Drag-and-drop between semester columns uses the same PATCH endpoint as every
  // other edit - moving a module is just updating which year/semester it belongs
  // to (and dragging one out of the Reserved bin is how it gets a semester).
  function moveEntry(id: string, academicYear: number, semester: number) {
    // Moving an S/U module into a later year can bust the budget (only the any-time units cover those years),
    // so ask which modules to keep rather than moving it and then refusing.
    const entry = semesterEntries.find((e) => e.id === id);
    if (entry?.isSU) {
      const others = suEntries.filter((e) => e.id !== id);
      if (!canUseSu(others, { academicYear, mc: entry.mc }, suBudgetTotalMc, suWindowYears).ok) {
        setActionError(null);
        setSuConflict({ entryId: id, patch: { academicYear, semester } });
        return;
      }
    }
    return patchEntry(id, { academicYear, semester });
  }

  const suEntries = semesterEntries.filter((e) => e.isSU);
  const suUsedMc = suUsage(suEntries, suWindowYears);
  const suEligible = new Set(suEligibleCodes);
  const suRemainingMc = Math.max(0, suBudgetTotalMc - suUsedMc.usedMc);

  // Only offered for modules NUS allows S/U on (plus any already marked, so it can always be undone), and never
  // for placeholders or exempted modules.
  function suControlFor(entry: Entry): SuControl | null {
    if (!entry.moduleCode || entry.status === "RESERVED") return null;
    if (entry.academicYear === exemptionYear && entry.semester === exemptionSemester) return null;
    if (entry.isSU) return { on: true };
    // A budget of 0 means the scheme doesn't apply to this student at all.
    if (suBudgetTotalMc <= 0) return null;
    if (!suEligible.has(entry.moduleCode.toUpperCase())) return null;
    return { on: false };
  }

  function toggleSu(entry: Entry) {
    if (entry.isSU) return patchEntry(entry.id, { isSU: false });
    if (!canUseSu(suEntries, entry, suBudgetTotalMc, suWindowYears).ok) {
      setActionError(null);
      setSuConflict({ entryId: entry.id, patch: { isSU: true } });
      return;
    }
    return patchEntry(entry.id, { isSU: true });
  }

  // The picker lists every module that would be on S/U, the one being changed included (in its new place if it
  // is being moved), so it opens over budget and the student unticks their way back under.
  const conflictEntry = suConflict ? semesterEntries.find((e) => e.id === suConflict.entryId) : undefined;
  const suDialogEntries: SuDialogEntry[] = conflictEntry
    ? [...suEntries.filter((e) => e.id !== conflictEntry.id), conflictEntry].map((e) => ({
        id: e.id,
        moduleCode: e.moduleCode ?? e.label,
        label: e.label,
        mc: e.mc,
        academicYear:
          e.id === conflictEntry.id && suConflict && "academicYear" in suConflict.patch
            ? suConflict.patch.academicYear
            : e.academicYear,
        semester:
          e.id === conflictEntry.id && suConflict && "semester" in suConflict.patch
            ? suConflict.patch.semester
            : e.semester,
      }))
    : [];

  async function applySuChoice(selectedIds: string[]) {
    if (!suConflict || !conflictEntry) return;
    const selected = new Set(selectedIds);
    setSuSaving(true);
    await patchEntry(conflictEntry.id, {
      ...suConflict.patch,
      isSU: selected.has(conflictEntry.id),
      offSU: suDialogEntries.filter((e) => e.id !== conflictEntry.id && !selected.has(e.id)).map((e) => e.id),
    });
    setSuSaving(false);
    setSuConflict(null);
  }

  async function addEntry(form: {
    academicYear: number;
    semester: number;
    moduleCode: string;
    label: string;
    mc: number;
    status: Entry["status"];
  }): Promise<string | null> {
    const res = await fetch("/api/planner", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    if (!res.ok) {
      // Leave the form open with the reason (e.g. the module is already in the plan) rather than closing it
      // as if the add had worked.
      const data = await res.json().catch(() => null);
      return data?.error ?? "Couldn't add that module.";
    }
    setAddingTo(null);
    router.refresh();
    return null;
  }

  const totalRequired = buckets.reduce((sum, b) => sum + b.requiredMc, 0);
  const totalCompleted = buckets.reduce((sum, b) => sum + b.completedMc, 0);

  // Same breakdown as the bottom strip (Overview / Still to clear, requirement buckets, S/U budget,
  // Exempted), laid out as a full-height left sidebar instead - see Settings -> Appearance ->
  // "Progress panel position". Shares all the same state and data; only the layout differs.
  function renderProgressSidebar() {
    return (
      <aside className="glass-surface flex w-[280px] shrink-0 flex-col overflow-y-auto border-r border-border p-5">
        <div className="mb-4 inline-flex w-full gap-0.5 rounded-lg border border-border bg-surface p-0.5">
          {(["overview", "clear"] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setBreakdownTab(tab)}
              className={`flex-1 rounded-md px-3 py-1 text-[12.5px] font-semibold transition-colors duration-150 ${
                breakdownTab === tab ? "bg-accent text-white" : "text-text2 hover:text-text1"
              }`}
            >
              {tab === "overview" ? "Overview" : "Still to clear"}
            </button>
          ))}
        </div>

        {breakdownTab === "clear" ? (
          <div>
            <div className="mb-1.5 flex items-baseline justify-between text-[13px] font-semibold">
              <span>Still to clear</span>
              <span className="tabular-nums text-text2">
                {stillToClear.length === 0
                  ? "All placed"
                  : `${stillToClear.length} module${stillToClear.length === 1 ? "" : "s"}`}
              </span>
            </div>
            <div className="mb-4 text-[10.5px] leading-snug text-text3">
              Specifically-named modules your degree still expects, not yet in your plan. Drag one
              straight into a semester (or the Reserved bin).
            </div>

            {stillToClear.length === 0 ? (
              <div className="text-[12.5px] text-text3">
                Every specifically-named requirement is already in your plan.
              </div>
            ) : (
              stillToClearByBucket.map(([bucketId, { bucketLabel, items }]) => (
                <div key={bucketId} className="mb-4">
                  <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-text3">
                    {bucketLabel}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {items.map((item) => (
                      <div
                        key={item.moduleCode}
                        draggable
                        onDragStart={(e) => {
                          setDraggingChip(item);
                          e.dataTransfer.setData("text/plain", item.moduleCode);
                          e.dataTransfer.effectAllowed = "copy";
                        }}
                        onDragEnd={() => setDraggingChip(null)}
                        title={`${item.title} · ${item.mc} MC`}
                        className={`inline-flex cursor-grab items-center gap-1.5 rounded-full border border-border bg-page px-2.5 py-1 text-[12px] font-semibold text-text1 transition-opacity active:cursor-grabbing ${
                          draggingChip?.moduleCode === item.moduleCode ? "opacity-40" : ""
                        }`}
                      >
                        {item.moduleCode}
                        <span className="rounded-full bg-seg-bg px-1.5 py-px text-[10px] font-semibold text-text3">
                          {item.mc}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        ) : (
          <>
            <div className="mb-4">
              <div className="flex items-baseline justify-between text-[13px] font-semibold">
                <span>Overall</span>
                <span className="tabular-nums text-text2">
                  {totalCompleted}/{totalRequired} MC
                </span>
              </div>
              <div className="mt-1.5 h-1.5 rounded-full bg-border">
                <div
                  className="h-full rounded-full bg-accent"
                  style={{
                    width: `${Math.min(100, (totalCompleted / Math.max(1, totalRequired)) * 100)}%`,
                  }}
                />
              </div>
              <div className="mt-1 text-[11px] text-text3">{degreeTotalMc} MC total for the degree</div>
            </div>

            {bucketsByGroup.map(({ group, buckets: groupBuckets }) => (
              <div key={group} className="mb-4">
                <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-text3">
                  {group}
                </div>
                <div className="flex flex-col gap-2.5">
                  {groupBuckets.map((bucket) => {
                    const def = bucketDefs.find((b) => b.id === bucket.bucketId);
                    return (
                      <div key={bucket.bucketId}>
                        <div className="flex items-baseline justify-between text-[12.5px]">
                          <span className="text-text1">{bucket.label}</span>
                          <span className="tabular-nums text-text3">
                            {bucket.completedMc}/{bucket.requiredMc}
                          </span>
                        </div>
                        {def ? (
                          <div className="mt-0.5 text-[10.5px] leading-snug text-text3">
                            {describeBucketMatch(def)}
                          </div>
                        ) : null}
                        <div className="mt-1 h-[5px] rounded-full bg-border">
                          <div
                            className="h-full rounded-full bg-green transition-[width] duration-300"
                            style={{
                              width: `${Math.min(100, (bucket.completedMc / Math.max(1, bucket.requiredMc)) * 100)}%`,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}

            <div className="mb-4 border-t border-border pt-4">
              <div className="flex items-baseline justify-between text-[12.5px]">
                <span className="text-text1">S/U budget</span>
                <span className="tabular-nums text-text3">
                  {suUsedMc.usedMc}/{suBudgetTotalMc} MC
                </span>
              </div>
              <div className="mt-1 h-[5px] rounded-full bg-border">
                <div
                  className="h-full rounded-full bg-amber transition-[width] duration-300"
                  style={{
                    width: `${Math.min(100, (suUsedMc.usedMc / Math.max(1, suBudgetTotalMc)) * 100)}%`,
                  }}
                />
              </div>
              {suBudgetTotalMc > 0 ? (
                <div className="mt-1 text-[10.5px] leading-snug text-text3">
                  {suRemainingMc} MC left
                  {suBudgetTotalMc > ANYTIME_UNITS
                    ? ` · only ${Math.max(0, Math.min(suRemainingMc, ANYTIME_UNITS - suUsedMc.laterMc))} MC of it usable after year ${suWindowYears}`
                    : ""}
                </div>
              ) : (
                <div className="mt-1 text-[10.5px] leading-snug text-text3">
                  The S/U option doesn&rsquo;t apply to you.
                </div>
              )}
            </div>

            <div className="border-t border-border pt-4">
              <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-text3">
                Exempted / already taken
              </div>
              <div className="mb-1.5 text-[10.5px] leading-snug text-text3">
                Credited outside the normal semester grid - APCs, winter/summer school, or anything
                you&rsquo;re officially exempted from, not just a semester you&rsquo;re taking it in.
              </div>
              {exemptionEntries.length > 0 ? (
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {exemptionEntries.map((entry) => (
                    <span
                      key={entry.id}
                      className="group inline-flex items-center gap-1 rounded-full border border-green-border bg-green-bg px-2 py-0.5 text-[11px] font-semibold text-green"
                    >
                      {entry.moduleCode}
                      <button
                        onClick={() => deleteEntry(entry.id)}
                        aria-label={`Remove ${entry.moduleCode}`}
                        className="text-green opacity-60 transition-opacity hover:opacity-100"
                      >
                        ✕
                      </button>
                    </span>
                  ))}
                </div>
              ) : null}

              {addingTo === "exemption" ? (
                <AddEntryForm
                  academicYear={exemptionYear}
                  semester={exemptionSemester}
                  status="COMPLETED"
                  onSubmit={addEntry}
                  onCancel={() => setAddingTo(null)}
                />
              ) : (
                <button
                  onClick={() => setAddingTo("exemption")}
                  className="w-full rounded-lg border border-dashed border-border py-1.5 text-[12px] font-medium text-text2 transition-colors duration-150 hover:border-accent hover:text-accent"
                >
                  + Add exempted module
                </button>
              )}
            </div>
          </>
        )}
      </aside>
    );
  }


  return (
    <div className="flex min-h-screen flex-col text-text0">
      <header
        ref={headerRef}
        // .glass-surface sets position: relative of its own (for its blur/z-index stacking context) and,
        // coming later in the stylesheet than Tailwind's utilities, it wins any class-vs-class tie - so
        // "fixed" alone here would silently lose. An inline style always beats a stylesheet rule, class
        // tie or not, so pin it that way instead of fighting the cascade.
        style={{ position: "fixed", top: 0, left: 0, right: 0, zIndex: 40 }}
        className="glass-surface flex items-center justify-between border-b border-border px-7 py-4"
      >
        <div>
          <div className="text-[10.5px] font-semibold uppercase tracking-wide text-text3">
            {degreeLabel}
          </div>
          <div className="text-lg font-bold tracking-tight">
            {userName ? `Good to see you, ${userName}` : "Your plan"}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/simulator"
            className="rounded-lg border border-border px-3 py-1.5 text-[13px] font-semibold text-text1 transition-colors duration-150 hover:bg-seg-bg"
          >
            What-if
          </Link>
          <Link
            href="/timetable"
            className="rounded-lg border border-border px-3 py-1.5 text-[13px] font-semibold text-text1 transition-colors duration-150 hover:bg-seg-bg"
          >
            Timetable
          </Link>
          <Link
            href="/modules"
            className="rounded-lg border border-border px-3 py-1.5 text-[13px] font-semibold text-text1 transition-colors duration-150 hover:bg-seg-bg"
          >
            Modules
          </Link>
          <Link
            href="/pathways"
            className="rounded-lg border border-border px-3 py-1.5 text-[13px] font-semibold text-text1 transition-colors duration-150 hover:bg-seg-bg"
          >
            Pathways
          </Link>
          <Link
            href="/residential-colleges"
            className="rounded-lg border border-border px-3 py-1.5 text-[13px] font-semibold text-text1 transition-colors duration-150 hover:bg-seg-bg"
          >
            Residential Colleges
          </Link>
          <Link
            href="/usage"
            className="rounded-lg border border-border px-3 py-1.5 text-[13px] font-semibold text-text1 transition-colors duration-150 hover:bg-seg-bg"
          >
            Usage
          </Link>
          {isAdmin && (
            <Link
              href="/admin"
              className="rounded-lg border border-border px-3 py-1.5 text-[13px] font-semibold text-text1 transition-colors duration-150 hover:bg-seg-bg"
            >
              Analytics
            </Link>
          )}
          <Link
            href="/settings"
            className="rounded-lg border border-border px-3 py-1.5 text-[13px] font-semibold text-text1 transition-colors duration-150 hover:bg-seg-bg"
          >
            Settings
          </Link>
          <button
            onClick={() => signOut({ callbackUrl: "/" })}
            className="rounded-lg border border-border px-3 py-1.5 text-[13px] font-semibold text-text1 transition-colors duration-150 hover:bg-seg-bg"
          >
            Sign out
          </button>
        </div>
      </header>

      <div
        style={{ marginTop: headerHeight, height: `calc(100vh - ${headerHeight}px)` }}
        className={progressPanelPosition === "left" ? "flex min-h-0" : "flex min-h-0 flex-col"}
      >
        {progressPanelPosition === "left" ? renderProgressSidebar() : null}
        <main className="flex min-w-0 min-h-0 flex-1 flex-col overflow-y-auto p-5">
          <ProgrammeNudges nudges={programmeNudges} />
          {actionError ? (
            <div
              role="alert"
              className="mb-4 flex max-w-3xl items-start justify-between gap-3 rounded-lg border border-red-border bg-red-bg px-3 py-2 text-[12.5px] text-red"
            >
              <span>{actionError}</span>
              <button
                onClick={() => setActionError(null)}
                aria-label="Dismiss"
                className="shrink-0 opacity-60 transition-opacity hover:opacity-100"
              >
                ✕
              </button>
            </div>
          ) : null}
          <div className="mb-4 inline-flex w-fit gap-0.5 rounded-lg border border-border bg-surface p-0.5">
            {(["semester", "requirement"] as const).map((v) => (
              <button
                key={v}
                onClick={() => setView(v)}
                className={`rounded-md px-3 py-1 text-[12.5px] font-semibold transition-colors duration-150 ${
                  view === v ? "bg-accent text-white" : "text-text2 hover:text-text1"
                }`}
              >
                {v === "semester" ? "By semester" : "By requirement"}
              </button>
            ))}
          </div>

          {view === "requirement" ? (
            <div className="flex max-w-3xl flex-col gap-5">
              {bucketsByGroup.map(({ group, buckets: groupBuckets }) => (
                <div key={group}>
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-text3">
                    {group}
                  </div>
                  <div className="flex flex-col gap-3">
                    {groupBuckets.map((bucket) => (
                      <div
                        key={bucket.bucketId}
                        className="rounded-xl border border-border bg-surface p-3"
                      >
                        <div className="mb-2 flex items-baseline justify-between">
                          <span className="text-[13px] font-semibold text-text1">{bucket.label}</span>
                          <span className="tabular-nums text-[11.5px] text-text3">
                            {bucket.completedMc}/{bucket.requiredMc} MC
                          </span>
                        </div>
                        {bucket.entries.length === 0 ? (
                          <div className="text-[11.5px] text-text3">No modules assigned yet.</div>
                        ) : (
                          <div className="flex flex-col gap-2">
                            {bucket.entries.map((entry) => (
                              <EntryCard
                                key={entry.id}
                                entry={entry}
                                draggable={false}
                                isDragging={false}
                                violations={violationsByEntryId[entry.id]}
                                analysis={entry.moduleCode ? analysisByCode[entry.moduleCode] : undefined}
                                pending={
                                  entry.moduleCode
                                    ? pendingAnalysisCodes.includes(entry.moduleCode)
                                    : false
                                }
                                expanded={expandedCode === entry.moduleCode}
                                onToggleExpand={() =>
                                  setExpandedCode((c) => (c === entry.moduleCode ? null : entry.moduleCode))
                                }
                                requesting={requestingCode === entry.moduleCode}
                                onRequestAnalysis={() =>
                                  entry.moduleCode && requestAnalysis(entry.moduleCode)
                                }
                                onDelete={() => deleteEntry(entry.id)}
                                phase={entryPhase(entry, currentTerm)}
                                automatic={automaticPhase(entry, currentTerm)}
                                onPickPhase={(p) => pickPhase(entry.id, p)}
                                semesterChoices={semesterChoices}
                                onMoveTo={(y, s) => moveEntry(entry.id, y, s)}
                                su={suControlFor(entry)}
                                onToggleSu={() => toggleSu(entry)}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
          // The grid only scrolls sideways of its own accord; vertically it's sized to its own content (not
          // stretched to fill main), so the banners, view toggle and grid all move together as main's single
          // scroll area - only the header above stays put. The negative margins let the columns run to the
          // screen edge instead of being clipped at main's padding.
          <div ref={gridScrollerRef} className="-mx-5 -mb-5 flex shrink-0 flex-col snap-x snap-mandatory overflow-x-auto overflow-y-hidden px-5 pb-5 scroll-pl-[240px]">
          <div className="relative flex flex-col">
          <PrereqConnectorOverlay
            containerRef={gridRowRef}
            hoveredEntryId={hoveredEntryId}
            entries={semesterEntries}
          />
          {/* The row is as wide as all its columns (not just the scroll viewport) so the sticky Reserved bin below has
              a containing block that spans the whole scroll distance. */}
          <div className="flex w-max min-w-full flex-1 gap-4" ref={gridRowRef}>
          {/* Reserved stays pinned to the left edge while the semesters scroll behind it. The wrapper is opaque and
              reaches out over the container's left padding (the negative margin cancels that padding, so the
              layout at scroll 0 is unchanged) so nothing peeks through to its left; the bin's own drag-over tint
              stays translucent on top of it. The row's own gap-4 provides the spacing to the first semester -
              scroll-snap (above) keeps every rest position aligned on that boundary, so no extra buffer is needed
              there. Sticky offsets are measured from the scroller's content box, so -left-5 cancels its px-5 and
              pins the wrapper flush to the screen edge. */}
          <div className="sticky -left-5 z-10 -ml-5 flex shrink-0 snap-start bg-page pl-5">
          <div
            onDragOver={(e) => {
              if (!draggingEntryId && !draggingChip) return;
              e.preventDefault();
              setDragOverKey(RESERVED_KEY);
            }}
            onDragLeave={() => setDragOverKey((k) => (k === RESERVED_KEY ? null : k))}
            onDrop={(e) => {
              e.preventDefault();
              const id = e.dataTransfer.getData("text/plain");
              setDragOverKey(null);
              setDraggingEntryId(null);
              if (draggingChip) {
                const chip = draggingChip;
                setDraggingChip(null);
                dropChip(chip, 0, 0);
                return;
              }
              // Dropping a module that's already in the bin back on it changes nothing.
              if (id && !reservedEntries.some((r) => r.id === id)) reserveEntry(id);
            }}
            className={`w-[220px] shrink-0 rounded-xl border border-dashed p-3 transition-colors ${
              dragOverKey === RESERVED_KEY ? "border-accent bg-accent/5" : "border-border-strong bg-page"
            }`}
          >
            <div className="mb-1 flex items-center justify-between gap-2">
              <div className="text-[12.5px] font-semibold text-text1">Reserved</div>
              <div className="text-[11px] font-semibold text-text3">
                {reservedEntries.reduce((sum, e) => sum + e.mc, 0)} MC
              </div>
            </div>
            <div className="mb-2 text-[11px] leading-snug text-text3">
              Not sure where yet? Park it here, then drag it into a semester once you decide.
            </div>
            <div className="flex flex-col gap-2">
              {reservedEntries.map((entry) => (
                <EntryCard
                  key={entry.id}
                  entry={entry}
                  draggable
                  isDragging={draggingEntryId === entry.id}
                  onDragStart={(e) => {
                    setDraggingEntryId(entry.id);
                    e.dataTransfer.setData("text/plain", entry.id);
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onDragEnd={() => {
                    setDraggingEntryId(null);
                    setDragOverKey(null);
                  }}
                  violations={undefined}
                  analysis={entry.moduleCode ? analysisByCode[entry.moduleCode] : undefined}
                  pending={entry.moduleCode ? pendingAnalysisCodes.includes(entry.moduleCode) : false}
                  expanded={expandedCode === entry.moduleCode}
                  onToggleExpand={() =>
                    setExpandedCode((c) => (c === entry.moduleCode ? null : entry.moduleCode))
                  }
                  requesting={requestingCode === entry.moduleCode}
                  onRequestAnalysis={() => entry.moduleCode && requestAnalysis(entry.moduleCode)}
                  onDelete={() => deleteEntry(entry.id)}
                  phase="reserved"
                  automatic="reserved"
                  onPickPhase={(p) => pickPhase(entry.id, p)}
                  semesterChoices={semesterChoices}
                  onMoveTo={(y, s) => moveEntry(entry.id, y, s)}
                  su={null}
                  onToggleSu={() => {}}
                />
              ))}
            </div>

            {addingTo === RESERVED_KEY ? (
              <AddEntryForm
                academicYear={0}
                semester={0}
                status="RESERVED"
                onSubmit={addEntry}
                onCancel={() => setAddingTo(null)}
              />
            ) : (
              <button
                onClick={() => setAddingTo(RESERVED_KEY)}
                className="mt-2 w-full rounded-lg border border-dashed border-border py-1.5 text-[12px] font-medium text-text2 transition-colors duration-150 hover:border-accent hover:text-accent"
              >
                + Add module
              </button>
            )}
          </div>
          </div>

          {semesters.map((col) => {
            const colKey = `${col.academicYear}-${col.semester}`;
            return (
            <div
              key={colKey}
              onDragOver={(e) => {
                if (!draggingEntryId && !draggingChip) return;
                e.preventDefault();
                setDragOverKey(colKey);
              }}
              onDragLeave={() =>
                setDragOverKey((k) => (k === colKey ? null : k))
              }
              onDrop={(e) => {
                e.preventDefault();
                const id = e.dataTransfer.getData("text/plain");
                setDragOverKey(null);
                setDraggingEntryId(null);
                if (draggingChip) {
                  const chip = draggingChip;
                  setDraggingChip(null);
                  dropChip(chip, col.academicYear, col.semester);
                  return;
                }
                if (id) moveEntry(id, col.academicYear, col.semester);
              }}
              className={`w-[220px] shrink-0 snap-start rounded-xl border p-3 transition-colors ${
                dragOverKey === colKey
                  ? "border-accent bg-accent/5"
                  : "border-border bg-surface"
              }`}
            >
              {(() => {
                const totalMc = col.entries.reduce((sum, e) => sum + e.mc, 0);
                const isLight = col.entries.length > 0 && totalMc < 18;
                const isHeavy = totalMc > 23;
                const phase = termPhase(col.academicYear, col.semester, currentTerm);
                const columnTag = COLUMN_TAG[phase];
                return (
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="text-[12.5px] font-semibold text-text1">
                      Year {col.academicYear} · Sem {col.semester}
                      {columnTag ? (
                        <span
                          className={`ml-1.5 rounded-full px-1.5 py-px align-middle text-[9.5px] font-semibold uppercase tracking-wide ${
                            phase === "current" ? "bg-accent text-white" : "bg-seg-bg text-text3"
                          }`}
                        >
                          {columnTag}
                        </span>
                      ) : null}
                    </div>
                    <div
                      className={`text-[11px] font-semibold ${
                        isLight
                          ? "text-amber-600"
                          : isHeavy
                            ? "text-red-500"
                            : "text-text3"
                      }`}
                      title={
                        isLight
                          ? "Under the usual 18 MC full-time minimum"
                          : isHeavy
                            ? "Over 23 MC — usually needs faculty approval"
                            : undefined
                      }
                    >
                      {totalMc} MC
                    </div>
                  </div>
                );
              })()}
              <div className="flex flex-col gap-2">
                {col.entries.map((entry) => (
                  <EntryCard
                    key={entry.id}
                    entry={entry}
                    draggable
                    isDragging={draggingEntryId === entry.id}
                    onDragStart={(e) => {
                      setDraggingEntryId(entry.id);
                      e.dataTransfer.setData("text/plain", entry.id);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragEnd={() => {
                      setDraggingEntryId(null);
                      setDragOverKey(null);
                    }}
                    violations={violationsByEntryId[entry.id]}
                    analysis={entry.moduleCode ? analysisByCode[entry.moduleCode] : undefined}
                    pending={entry.moduleCode ? pendingAnalysisCodes.includes(entry.moduleCode) : false}
                    expanded={expandedCode === entry.moduleCode}
                    onToggleExpand={() =>
                      setExpandedCode((c) => (c === entry.moduleCode ? null : entry.moduleCode))
                    }
                    requesting={requestingCode === entry.moduleCode}
                    onRequestAnalysis={() => entry.moduleCode && requestAnalysis(entry.moduleCode)}
                    onDelete={() => deleteEntry(entry.id)}
                    phase={entryPhase(entry, currentTerm)}
                    automatic={automaticPhase(entry, currentTerm)}
                    onPickPhase={(p) => pickPhase(entry.id, p)}
                    semesterChoices={semesterChoices}
                    onMoveTo={(y, s) => moveEntry(entry.id, y, s)}
                    su={suControlFor(entry)}
                    onToggleSu={() => toggleSu(entry)}
                    onHoverStart={() => setHoveredEntryId(entry.id)}
                    onHoverEnd={() => setHoveredEntryId((id) => (id === entry.id ? null : id))}
                  />
                ))}
              </div>

              {addingTo === colKey ? (
                <AddEntryForm
                  academicYear={col.academicYear}
                  semester={col.semester}
                  status="PLANNED"
                  onSubmit={addEntry}
                  onCancel={() => setAddingTo(null)}
                />
              ) : (
                <button
                  onClick={() => setAddingTo(colKey)}
                  className="mt-2 w-full rounded-lg border border-dashed border-border py-1.5 text-[12px] font-medium text-text2 transition-colors duration-150 hover:border-accent hover:text-accent"
                >
                  + Add module
                </button>
              )}
            </div>
            );
          })}

          <button
            ref={lastColumnRef}
            onClick={() => {
              const maxYear = Math.max(
                4,
                ...extraYears,
                ...semesterEntries.map((e) => e.academicYear)
              );
              setExtraYears((prev) => [...prev, maxYear + 1]);
            }}
            className="h-full min-h-[120px] w-[220px] shrink-0 snap-start rounded-xl border border-dashed border-border text-[12.5px] font-medium text-text2 transition-colors duration-150 hover:border-accent hover:text-accent"
          >
            + Add another year
          </button>
          <div aria-hidden className="shrink-0" style={{ width: trailingSpacerWidth }} />
          {/* Lets the last real column (or "+ Add another year") scroll all the way clear of the sticky
              Reserved overlay and land flush against it, same as every other column - sized in the effect
              above to exactly what the current viewport needs, not a fixed guess. */}
          </div>
          </div>
          </div>
          )}
        </main>

        {progressPanelPosition === "bottom" ? (
        <section className="sticky bottom-0 z-20 border-t border-border bg-page px-5 py-1">
          <div className="mb-1 flex flex-wrap items-center gap-x-5 gap-y-1">
            <div className="inline-flex w-fit gap-0.5 rounded-lg border border-border bg-surface p-px">
              {(["overview", "clear"] as const).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setBreakdownTab(tab)}
                  className={`rounded-md px-2.5 py-0.5 text-[11.5px] font-semibold leading-[14px] transition-colors duration-150 ${
                    breakdownTab === tab ? "bg-accent text-white" : "text-text2 hover:text-text1"
                  }`}
                >
                  {tab === "overview" ? "Overview" : "Still to clear"}
                </button>
              ))}
            </div>

            {breakdownTab === "clear" ? (
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                <span className="tabular-nums text-[12.5px] font-semibold text-text2">
                  {stillToClear.length === 0
                    ? "All placed"
                    : `${stillToClear.length} module${stillToClear.length === 1 ? "" : "s"}`}
                </span>
                <span className="text-[10.5px] text-text3">
                  Specifically-named modules your degree still expects, not yet in your plan. Drag
                  one straight into a semester (or the Reserved bin).
                </span>
              </div>
            ) : (
              <>
                <div
                  className="flex items-center gap-2"
                  title={`${degreeTotalMc} MC total for the degree`}
                >
                  <span className="text-[12.5px] font-semibold">Overall</span>
                  <div className="h-1.5 w-32 shrink-0 rounded-full bg-border">
                    <div
                      className="h-full rounded-full bg-accent"
                      style={{
                        width: `${Math.min(100, (totalCompleted / Math.max(1, totalRequired)) * 100)}%`,
                      }}
                    />
                  </div>
                  <span className="tabular-nums text-[12.5px] font-semibold text-text2">
                    {totalCompleted}/{totalRequired} MC
                  </span>
                </div>

                <div
                  className="ml-auto flex items-center gap-2"
                  title={
                    suBudgetTotalMc > 0
                      ? `${suRemainingMc} MC of S/U budget left${
                          suBudgetTotalMc > ANYTIME_UNITS
                            ? ` · only ${Math.max(0, Math.min(suRemainingMc, ANYTIME_UNITS - suUsedMc.laterMc))} MC of it usable after year ${suWindowYears}`
                            : ""
                        }`
                      : "The S/U option doesn’t apply to you."
                  }
                >
                  <span className="text-[10.5px] font-semibold uppercase tracking-wide text-text3">
                    S/U budget
                  </span>
                  {suBudgetTotalMc > 0 ? (
                    <>
                      <div className="h-[5px] w-20 shrink-0 rounded-full bg-border">
                        <div
                          className="h-full rounded-full bg-amber transition-[width] duration-300"
                          style={{
                            width: `${Math.min(100, (suUsedMc.usedMc / Math.max(1, suBudgetTotalMc)) * 100)}%`,
                          }}
                        />
                      </div>
                      <span className="tabular-nums text-[12px] text-text3">
                        {suUsedMc.usedMc}/{suBudgetTotalMc} MC · {suRemainingMc} left
                      </span>
                    </>
                  ) : (
                    <span className="text-[12px] text-text3">doesn&rsquo;t apply to you</span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className="whitespace-nowrap text-[10.5px] font-semibold uppercase tracking-wide text-text3"
                    title="Exempted / already taken: credited outside the normal semester grid - APCs, winter/summer school, or anything you’re officially exempted from, not just a semester you’re taking it in."
                  >
                    Exempted
                  </span>
                  {exemptionEntries.map((entry) => (
                    <span
                      key={entry.id}
                      className="group inline-flex items-center gap-1 rounded-full border border-green-border bg-green-bg px-2 py-px text-[11px] font-semibold text-green"
                    >
                      {entry.moduleCode}
                      <button
                        onClick={() => deleteEntry(entry.id)}
                        aria-label={`Remove ${entry.moduleCode}`}
                        className="text-green opacity-60 transition-opacity hover:opacity-100"
                      >
                        ✕
                      </button>
                    </span>
                  ))}
                  {addingTo === "exemption" ? null : (
                    <button
                      onClick={() => setAddingTo("exemption")}
                      className="rounded-full border border-dashed border-border px-2.5 py-px text-[11px] font-medium text-text2 transition-colors duration-150 hover:border-accent hover:text-accent"
                    >
                      + Add exempted
                    </button>
                  )}
                </div>
              </>
            )}
          </div>

          {breakdownTab === "overview" && addingTo === "exemption" ? (
            <div className="mb-2 max-w-[260px]">
              <AddEntryForm
                academicYear={exemptionYear}
                semester={exemptionSemester}
                status="COMPLETED"
                onSubmit={addEntry}
                onCancel={() => setAddingTo(null)}
              />
            </div>
          ) : null}

          {breakdownTab === "clear" ? (
            stillToClear.length === 0 ? (
              <div className="text-[12.5px] text-text3">
                Every specifically-named requirement is already in your plan.
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                {stillToClearByBucket.map(([bucketId, { bucketLabel, items }]) => (
                  <div key={bucketId} className="flex flex-wrap items-center gap-1.5">
                    <span className="mr-0.5 whitespace-nowrap text-[10px] font-semibold uppercase tracking-wide text-text3">
                      {bucketLabel}
                    </span>
                    {items.map((item) => (
                      <div
                        key={item.moduleCode}
                        draggable
                        onDragStart={(e) => {
                          setDraggingChip(item);
                          e.dataTransfer.setData("text/plain", item.moduleCode);
                          e.dataTransfer.effectAllowed = "copy";
                        }}
                        onDragEnd={() => setDraggingChip(null)}
                        title={`${item.title} · ${item.mc} MC`}
                        className={`inline-flex cursor-grab items-center gap-1.5 rounded-full border border-border bg-page px-2.5 py-0.5 text-[11.5px] font-semibold text-text1 transition-opacity active:cursor-grabbing ${
                          draggingChip?.moduleCode === item.moduleCode ? "opacity-40" : ""
                        }`}
                      >
                        {item.moduleCode}
                        <span className="rounded-full bg-seg-bg px-1.5 py-px text-[10px] font-semibold text-text3">
                          {item.mc}
                        </span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )
          ) : (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {bucketsByGroup.map(({ group, buckets: groupBuckets }) =>
                groupBuckets.map((bucket, i) => {
                  const def = bucketDefs.find((b) => b.id === bucket.bucketId);
                  const pill = (
                    <BucketPill
                      key={bucket.bucketId}
                      label={bucket.label}
                      completed={bucket.completedMc}
                      required={bucket.requiredMc}
                      title={def ? `${bucket.label} - ${describeBucketMatch(def)}` : bucket.label}
                    />
                  );
                  // The group name rides along with its first pill so it can never be stranded at the
                  // end of a line.
                  return i === 0 ? (
                    <div key={bucket.bucketId} className="flex items-center gap-2 pl-1">
                      <span className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-wide text-text3">
                        {group}
                      </span>
                      {pill}
                    </div>
                  ) : (
                    pill
                  );
                })
              )}
            </div>
          )}
        </section>
        ) : null}
      </div>

      {suConflict && conflictEntry ? (
        <SuBudgetDialog
          action={
            "isSU" in suConflict.patch
              ? `Using S/U on ${conflictEntry.moduleCode ?? conflictEntry.label}`
              : `Moving ${conflictEntry.moduleCode ?? conflictEntry.label} to Year ${suConflict.patch.academicYear}`
          }
          entries={suDialogEntries}
          highlightId={conflictEntry.id}
          highlightTag={"isSU" in suConflict.patch ? "New" : "Moving"}
          totalMc={suBudgetTotalMc}
          windowYears={suWindowYears}
          saving={suSaving}
          onCancel={() => setSuConflict(null)}
          onDone={applySuChoice}
        />
      ) : null}
    </div>
  );
}

// One requirement bucket as a slim pill: name and MC count on a single line, with the progress bar tucked
// along the bottom edge so the whole thing stays about 23px tall.
function BucketPill({
  label,
  completed,
  required,
  title,
}: {
  label: string;
  completed: number;
  required: number;
  title: string;
}) {
  const pct = Math.min(100, (completed / Math.max(1, required)) * 100);
  return (
    <div
      title={title}
      className="relative w-[150px] overflow-hidden rounded-md border border-border bg-surface px-2 pb-[5px] pt-0.5"
    >
      <div className="flex items-baseline justify-between gap-1.5 text-[11px] leading-[14px]">
        <span className="truncate text-text1">{label}</span>
        <span className="shrink-0 tabular-nums text-text3">
          {completed}/{required}
        </span>
      </div>
      <div className="absolute inset-x-0 bottom-0 h-[2px] bg-border">
        <div
          className="h-full bg-green transition-[width] duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

// Draws faint curved "cable" connectors from a hovered module card back to
// whichever of its NUSMods prerequisites already have a card in this plan -
// hidden by default, revealed only while hovering, so it never competes
// with the grid itself. Scoped to direct prerequisites of the hovered
// module (not the reverse "what this unlocks" direction, which would need
// fetching every other card's prereqs up front) - a worthwhile v1 limit
// rather than a cost paid on every page load.
function PrereqConnectorOverlay({
  containerRef,
  hoveredEntryId,
  entries,
}: {
  containerRef: RefObject<HTMLDivElement | null>;
  hoveredEntryId: string | null;
  entries: Entry[];
}) {
  const [paths, setPaths] = useState<{ id: string; d: string }[]>([]);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const prereqCache = useRef<Map<string, string[]>>(new Map());

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !hoveredEntryId) {
      setPaths([]);
      return;
    }
    const hovered = entries.find((e) => e.id === hoveredEntryId);
    if (!hovered?.moduleCode) {
      setPaths([]);
      return;
    }

    let cancelled = false;

    async function resolvePrereqCodes(moduleCode: string): Promise<string[]> {
      const cached = prereqCache.current.get(moduleCode);
      if (cached) return cached;
      try {
        const res = await fetch(`/api/modules/${moduleCode}/info`);
        if (!res.ok) return [];
        const data: { prereqCodes?: string[] } = await res.json();
        const codes = (data.prereqCodes ?? []).map((c) => c.toUpperCase());
        prereqCache.current.set(moduleCode, codes);
        return codes;
      } catch {
        return [];
      }
    }

    function draw(prereqCodes: string[]) {
      if (cancelled || !container) return;
      const containerRect = container.getBoundingClientRect();
      setSize({ width: container.scrollWidth, height: container.scrollHeight });

      const targetEl = document.getElementById(`entry-card-${hoveredEntryId}`);
      if (!targetEl) {
        setPaths([]);
        return;
      }
      const targetRect = targetEl.getBoundingClientRect();
      const targetPoint = {
        x: targetRect.left - containerRect.left,
        y: targetRect.top + targetRect.height / 2 - containerRect.top,
      };

      const prereqSet = new Set(prereqCodes);
      const next: { id: string; d: string }[] = [];
      for (const entry of entries) {
        if (entry.id === hoveredEntryId) continue;
        if (!entry.moduleCode || !prereqSet.has(entry.moduleCode.toUpperCase())) continue;
        const sourceEl = document.getElementById(`entry-card-${entry.id}`);
        if (!sourceEl) continue;
        const sourceRect = sourceEl.getBoundingClientRect();
        const sourcePoint = {
          x: sourceRect.right - containerRect.left,
          y: sourceRect.top + sourceRect.height / 2 - containerRect.top,
        };
        const midX = (sourcePoint.x + targetPoint.x) / 2;
        next.push({
          id: entry.id,
          d: `M ${sourcePoint.x} ${sourcePoint.y} C ${midX} ${sourcePoint.y}, ${midX} ${targetPoint.y}, ${targetPoint.x} ${targetPoint.y}`,
        });
      }
      setPaths(next);
    }

    resolvePrereqCodes(hovered.moduleCode).then(draw);
    const onResize = () => resolvePrereqCodes(hovered.moduleCode!).then(draw);
    window.addEventListener("resize", onResize);
    return () => {
      cancelled = true;
      window.removeEventListener("resize", onResize);
    };
  }, [hoveredEntryId, entries, containerRef]);

  if (paths.length === 0) return null;

  return (
    <svg
      className="pointer-events-none absolute left-0 top-0 z-10"
      width={size.width}
      height={size.height}
      style={{ width: size.width, height: size.height }}
    >
      {paths.map((p) => (
        <g key={p.id}>
          <path d={p.d} fill="none" stroke="var(--accent)" strokeWidth={4} strokeOpacity={0.15} strokeLinecap="round" />
          <path d={p.d} fill="none" stroke="var(--accent)" strokeWidth={1.5} strokeOpacity={0.9} strokeLinecap="round" />
        </g>
      ))}
    </svg>
  );
}


// Shared card used by both the "by semester" and "by requirement" views -
// same module info, status control and community-signal panel either way;
// only the semester view makes it draggable.
function EntryCard({
  entry,
  draggable,
  isDragging,
  onDragStart,
  onDragEnd,
  violations,
  analysis,
  pending,
  expanded,
  onToggleExpand,
  requesting,
  onRequestAnalysis,
  onDelete,
  phase,
  automatic,
  onPickPhase,
  semesterChoices,
  onMoveTo,
  su,
  onToggleSu,
  onHoverStart,
  onHoverEnd,
}: {
  entry: Entry;
  draggable: boolean;
  isDragging: boolean;
  onDragStart?: (e: DragEvent<HTMLDivElement>) => void;
  onDragEnd?: () => void;
  violations: PrereqViolation[] | undefined;
  analysis: ModuleAnalysisData | undefined;
  pending: boolean;
  expanded: boolean;
  onToggleExpand: () => void;
  requesting: boolean;
  onRequestAnalysis: () => void;
  onDelete: () => void;
  // Done / in progress / planned / reserved: what the card shows, and what it would show if the student hadn't
  // picked a tag by hand (worked out from where the module sits). Clicking the tag changes it.
  phase: EntryPhase;
  automatic: EntryPhase;
  onPickPhase: (phase: EntryPhase) => void;
  // Where a reserved module can go from its tag's menu.
  semesterChoices: SemesterChoice[];
  onMoveTo: (academicYear: number, semester: number) => void;
  su: SuControl | null;
  onToggleSu: () => void;
  // Only wired up from the "by semester" grid - used to drive the
  // hover-to-reveal prerequisite connector overlay, not needed where the
  // card isn't laid out spatially (the "by requirement" view).
  onHoverStart?: () => void;
  onHoverEnd?: () => void;
}) {
  const showTitle = Boolean(entry.label && entry.label !== entry.moduleCode);
  const [glanceOpen, setGlanceOpen] = useState(false);
  const [glanceLoading, setGlanceLoading] = useState(false);
  const [glanceData, setGlanceData] = useState<ModuleGlanceData | null>(null);

  async function toggleGlance() {
    if (glanceOpen) {
      setGlanceOpen(false);
      return;
    }
    setGlanceOpen(true);
    if (!glanceData && entry.moduleCode) {
      setGlanceLoading(true);
      try {
        const res = await fetch(`/api/modules/${entry.moduleCode}/info`);
        if (res.ok) setGlanceData(await res.json());
      } finally {
        setGlanceLoading(false);
      }
    }
  }

  return (
    <div
      id={`entry-card-${entry.id}`}
      data-module-code={entry.moduleCode ?? undefined}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onMouseEnter={onHoverStart}
      onMouseLeave={onHoverEnd}
      className={`animate-fade-slide-in rounded-lg border border-border bg-page p-2 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-sm ${
        draggable ? "cursor-grab active:cursor-grabbing" : ""
      } ${isDragging ? "opacity-40" : ""}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          {entry.moduleCode ? (
            <Link
              href={`/modules/${entry.moduleCode}`}
              className="truncate text-[13px] font-semibold hover:text-accent hover:underline"
            >
              {entry.moduleCode}
            </Link>
          ) : (
            <div className="truncate text-[13px] font-semibold">{entry.label}</div>
          )}
          {showTitle ? <div className="truncate text-[11px] text-text3">{entry.label}</div> : null}
          <div className="text-[11px] text-text3">{entry.mc} MC</div>
        </div>
        <button
          onClick={onDelete}
          aria-label={`Remove ${entry.label}`}
          className="shrink-0 text-[11px] text-text3 transition-colors duration-150 hover:text-red"
        >
          ✕
        </button>
      </div>

      <div className="mt-1.5 flex items-center gap-1.5">
        <PhaseTag
          phase={phase}
          automatic={automatic}
          onPickPhase={onPickPhase}
          semesterChoices={semesterChoices}
          onMoveTo={onMoveTo}
        />
        {su ? (
          <button
            type="button"
            onClick={onToggleSu}
            aria-pressed={su.on}
            title={
              su.on
                ? `S/U on - uses ${entry.mc} MC of your S/U budget. Click to undo.`
                : `NUS allows S/U on this module. Click to use ${entry.mc} MC of your S/U budget.`
            }
            className={`rounded-full border px-1.5 py-0.5 text-[10.5px] font-semibold transition-colors ${
              su.on
                ? "border-accent bg-accent text-white"
                : "border-border text-text2 hover:border-accent hover:text-accent"
            }`}
          >
            S/U
          </button>
        ) : null}
        {violations?.length ? <ViolationBadge violations={violations} /> : null}
      </div>

      {entry.moduleCode ? (
        <div className="mt-2 flex flex-col gap-1.5 border-t border-border pt-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <button
              onClick={toggleGlance}
              className="text-[11px] font-medium text-text2 hover:text-accent hover:underline"
            >
              {glanceOpen ? "Hide at a glance" : "At a glance"}
            </button>
            <button
              onClick={onToggleExpand}
              className="text-[11px] font-medium text-text2 hover:text-accent hover:underline"
            >
              {expanded ? "Hide community signal" : "Community signal"}
            </button>
            <Link
              href={`/modules/${entry.moduleCode}`}
              className="text-[11px] font-medium text-text3 hover:text-accent hover:underline"
            >
              Full module info →
            </Link>
          </div>

          {glanceOpen ? (
            <div className="rounded-lg border border-border bg-seg-bg p-3 text-[12px] leading-relaxed text-text1">
              {glanceLoading ? (
                <p className="text-text3">Loading…</p>
              ) : glanceData ? (
                <div className="flex flex-col gap-2">
                  {glanceData.department ? (
                    <div className="font-medium text-text2">
                      {glanceData.department}
                      {glanceData.faculty ? ` · ${glanceData.faculty}` : ""}
                    </div>
                  ) : null}
                  {glanceData.workload ? (
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-text2">
                      {glanceData.workload.map((hrs, i) =>
                        hrs > 0 || WORKLOAD_LABELS[i] ? (
                          <span key={i}>
                            {WORKLOAD_LABELS[i] ?? "Other"} {hrs}h
                          </span>
                        ) : null
                      )}
                    </div>
                  ) : null}
                  {glanceData.semestersOffered.length > 0 ? (
                    <div>Offered: Semester {glanceData.semestersOffered.join(", ")}</div>
                  ) : (
                    <div className="italic text-text3">Not offered this academic year.</div>
                  )}
                  {glanceData.prereqCodes.length > 0 ? (
                    <div>
                      <span className="text-text2">Prereqs:</span> {glanceData.prereqCodes.join(", ")}
                    </div>
                  ) : null}
                  {glanceData.preclusion ? (
                    <div>
                      <span className="text-text2">Preclusion:</span> {glanceData.preclusion}
                    </div>
                  ) : null}
                </div>
              ) : (
                <p className="italic text-text3">Couldn&rsquo;t load NUSMods data for this module.</p>
              )}
            </div>
          ) : null}

          {expanded ? (
            <div className="rounded-lg border border-border bg-seg-bg p-3 text-[12px] leading-relaxed text-text1">
              {analysis ? (
                <div className="flex flex-col gap-2">
                  <p>{analysis.summary}</p>
                  {analysis.status === "THIN_DATA" ? (
                    <p className="italic text-text3">
                      Not much public discussion found for this one.
                    </p>
                  ) : null}
                  {analysis.tags.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {analysis.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-full bg-page px-2 py-0.5 text-[11px] font-medium text-text2"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  <p className="text-[10.5px] text-text3">
                    AI-synthesized from public discussion, not an official rating.
                  </p>
                </div>
              ) : pending ? (
                <p className="text-text2">Analysis queued - check back soon.</p>
              ) : (
                <button
                  onClick={onRequestAnalysis}
                  disabled={requesting}
                  className="font-semibold text-accent hover:underline disabled:opacity-50"
                >
                  {requesting ? "Queuing…" : "Request analysis"}
                </button>
              )}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

type ModuleSearchResult = { moduleCode: string; title: string };

function ModuleCodeField({
  value,
  onChange,
  onSelect,
}: {
  value: string;
  onChange: (value: string) => void;
  onSelect: (mod: ModuleSearchResult) => void;
}) {
  const [results, setResults] = useState<ModuleSearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);

  useEffect(() => {
    if (value.trim().length < 2) {
      setResults([]);
      setOpen(false);
      return;
    }
    let cancelled = false;
    const timeout = setTimeout(async () => {
      try {
        const res = await fetch(`/api/modules/search?q=${encodeURIComponent(value.trim())}`);
        const data = await res.json();
        if (!cancelled) {
          const found: ModuleSearchResult[] = data.results ?? [];
          setResults(found);
          setOpen(found.length > 0);
          setHighlighted(0);
          // Warm the per-module MC lookup for every result shown, while the
          // person is still reading the dropdown - by the time they click
          // one, it typically resolves from cache instead of making them
          // wait through a fresh NUSMods round trip after selecting.
          for (const r of found) {
            fetch(`/api/modules/${r.moduleCode}`).catch(() => {});
          }
        }
      } catch {
        if (!cancelled) setResults([]);
      }
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [value]);

  function selectResult(result: ModuleSearchResult) {
    onChange(result.moduleCode);
    onSelect(result);
    setOpen(false);
    setResults([]);
  }

  return (
    <div className="relative">
      <input
        autoFocus
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (!open || results.length === 0) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setHighlighted((i) => Math.min(i + 1, results.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setHighlighted((i) => Math.max(i - 1, 0));
          } else if (e.key === "Enter" && results[highlighted]) {
            e.preventDefault();
            selectResult(results[highlighted]);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
        onFocus={() => {
          if (results.length > 0) setOpen(true);
        }}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        placeholder="Module code or title"
        className="w-full rounded border border-border bg-surface px-2 py-1 text-[12.5px] outline-none transition-colors focus-visible:border-accent"
      />
      {open ? (
        <div className="absolute z-10 mt-1 w-full animate-fade-slide-in overflow-hidden rounded-lg border border-border bg-surface shadow-md">
          {results.map((r, i) => (
            <button
              key={r.moduleCode}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => selectResult(r)}
              className={`block w-full px-2 py-1.5 text-left text-[12px] transition-colors duration-100 ${
                i === highlighted ? "bg-seg-bg" : "hover:bg-seg-bg"
              }`}
            >
              <span className="font-semibold text-text1">{r.moduleCode}</span>
              <span className="ml-1.5 text-text3">{r.title}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function AddEntryForm({
  academicYear,
  semester,
  status,
  onSubmit,
  onCancel,
}: {
  academicYear: number;
  semester: number;
  // Not picked by the person: a module added to a semester is planned (and shows as done or in progress once
  // that semester arrives), one added to the Reserved bin is reserved, one added as an exemption is already done.
  status: Entry["status"];
  onSubmit: (form: {
    academicYear: number;
    semester: number;
    moduleCode: string;
    label: string;
    mc: number;
    status: Entry["status"];
  }) => Promise<string | null>;
  onCancel: () => void;
}) {
  const [moduleCode, setModuleCode] = useState("");
  const [title, setTitle] = useState("");
  // Units come from the module database, never from the person: null until
  // a module has been looked up.
  const [mc, setMc] = useState<number | null>(null);
  const [resolving, setResolving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // True while the add request is in flight, so a double click can't add the module twice.
  const [submitting, setSubmitting] = useState(false);
  // Guards against a slow lookup for an earlier pick overwriting a later one.
  const lookupSeq = useRef(0);

  async function lookupModule(code: string): Promise<{ title: string; mc: number } | null> {
    const seq = ++lookupSeq.current;
    setResolving(true);
    try {
      const res = await fetch(`/api/modules/${encodeURIComponent(code)}`);
      if (!res.ok) return null;
      const data = await res.json();
      if (seq !== lookupSeq.current) return null;
      return { title: data.title, mc: data.mc };
    } catch {
      return null;
    } finally {
      if (seq === lookupSeq.current) setResolving(false);
    }
  }

  async function handleSelect(mod: ModuleSearchResult) {
    setTitle(mod.title);
    const found = await lookupModule(mod.moduleCode);
    if (found) setMc(found.mc);
    else setError("Couldn't load this module's units. Try selecting it again.");
  }

  async function handleSubmit() {
    const code = moduleCode.trim().toUpperCase();
    if (!code) return;
    let finalMc = mc;
    let finalTitle = title;
    // Typed a full code without picking it from the dropdown: look it up now
    // so the units are still the database's, not a guess.
    if (finalMc === null) {
      const found = await lookupModule(code);
      if (!found) {
        setError("Couldn't find that module. Pick one from the list.");
        return;
      }
      finalMc = found.mc;
      finalTitle = found.title;
    }
    setSubmitting(true);
    try {
      const problem = await onSubmit({
        academicYear,
        semester,
        moduleCode: code,
        label: (finalTitle || code).trim(),
        mc: finalMc,
        status,
      });
      if (problem) setError(problem);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void handleSubmit();
      }}
      className="mt-2 flex animate-fade-slide-in flex-col gap-1.5 rounded-lg border border-border bg-page p-2"
    >
      <ModuleCodeField
        value={moduleCode}
        onChange={(v) => {
          setModuleCode(v);
          setTitle("");
          setMc(null);
          setError(null);
        }}
        onSelect={handleSelect}
      />
      {title ? (
        <div className="px-0.5 text-[11px] leading-snug text-text3">
          {title}
          {resolving ? " · loading…" : ""}
        </div>
      ) : null}
      <div className="flex gap-1.5">
        <div
          aria-label="Module credits"
          className="flex min-w-14 items-center justify-center whitespace-nowrap rounded border border-border bg-seg-bg px-2 py-1 text-[12.5px] font-medium text-text2"
        >
          {mc === null ? "– MC" : `${mc} MC`}
        </div>
      </div>
      {error ? <div className="px-0.5 text-[11px] leading-snug text-red">{error}</div> : null}
      <div className="flex gap-1.5">
        <button
          type="submit"
          disabled={resolving || submitting}
          className="flex-1 rounded bg-accent py-1 text-[12px] font-semibold text-white transition-transform duration-100 active:scale-[0.98] disabled:opacity-50"
        >
          Add
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded border border-border px-2 py-1 text-[12px] text-text2 transition-colors duration-150 hover:bg-seg-bg"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
