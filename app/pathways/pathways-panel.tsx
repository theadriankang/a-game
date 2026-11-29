"use client";

import { memo, useDeferredValue, useMemo, useState } from "react";
import Link from "next/link";
import { closedReason, type MinorFit } from "@/lib/minors/fit";
import { assessCloseness, type Closeness } from "@/lib/minors/closeness";
import { FACULTIES, facultyOf } from "@/lib/minors/faculty";
import type { ProgrammeOverview } from "@/lib/minors/overview";
import type { Addable } from "@/lib/minors/mandatory";
import { ProgressBar } from "./progress-bar";
import { AddToPlanner, PickModulesToAdd } from "./add-to-planner";
import { BackButton } from "@/components/back-button";

// Every card of a kind is the same height, so a row of cards lines up and opening "How to declare" on one never shifts
// the rest. Specialisations are shorter (a few requirements, no long application steps). In rem so it scales with the
// page; a card whose requirements don't fit scrolls that list rather than growing.
const CARD_HEIGHT: Record<Kind, string> = {
  "second-major": "h-[25rem]",
  minor: "h-[25rem]",
  specialisation: "h-[16rem]",
};

// Memoised: typing in the search box re-renders the panel, and cards that stay in the list shouldn't redo their work.
const FitCard = memo(function FitCard({
  fit,
  addable,
  titles,
  inPlan,
}: {
  fit: MinorFit;
  // For each requirement that lists modules (group id -> what it offers): the modules, and whether all of them are needed
  // or they are a choice. Which of them are already in the plan is worked out here, from `inPlan`.
  addable: Record<string, Addable>;
  // Titles of those modules, for the list shown when a requirement has several to add.
  titles: Record<string, string>;
  // Every module the plan holds.
  inPlan: ReadonlySet<string>;
}) {
  const done = fit.totalCompletedMc;
  const planned = fit.totalPlannedMc;
  const required = fit.totalRequiredMc;
  const closeness = assessCloseness(fit);
  // A requirement that accepts a pattern ("any AN module at level 3000") has no list to pick from: its + searches instead.
  const acceptsPattern = (groupId: string) => (fit.minor.groups.find((x) => x.id === groupId)?.codePrefixes?.length ?? 0) > 0;
  // Whether this card has any requirement with modules to add. If it does, every row keeps a slot for the + button (empty
  // where there's nothing to add), so the MC counts stay in one column and nothing shifts when a row's modules are added.
  const hasAddable = Object.keys(addable).length > 0 || fit.groups.some((g) => acceptsPattern(g.groupId));
  return (
    <div
      className={`animate-fade-slide-in flex flex-col overflow-y-auto rounded-xl border border-border bg-surface p-4 ${CARD_HEIGHT[fit.minor.kind ?? "minor"]}`}
    >
      <div className="flex shrink-0 items-start justify-between gap-2">
        <div>
          <div className="text-[14px] font-semibold text-text1">{fit.minor.label}</div>
          <div className="text-[12px] text-text3">{fit.minor.department}</div>
          {closeness.tier === "qualifies" ? (
            <span className="mt-1.5 inline-block rounded-full border border-green-border bg-green-bg px-2 py-0.5 text-[11px] font-semibold text-green">
              Your plan covers this
            </span>
          ) : closeness.tier === "close" ? (
            <span className="mt-1.5 inline-block rounded-full border border-accent bg-page px-2 py-0.5 text-[11px] font-semibold text-accent">
              About {closeness.modulesAway} module{closeness.modulesAway === 1 ? "" : "s"} away
            </span>
          ) : null}
        </div>
        <div className="shrink-0 text-right text-[12px] text-text3">
          {done + planned}/{required} MC
        </div>
      </div>

      <ProgressBar completed={done} planned={planned} required={required} />

      {/* The requirements take whatever height the header and the links below leave, and scroll when there are more. */}
      <div className="scroll-hint mt-3 flex min-h-[3rem] flex-1 flex-col gap-2 pr-1">
        {fit.groups.map((g) => {
          const total = g.completedMc + g.plannedMc;
          const met = total >= g.requiredMc;
          // The modules the + button offers: those of the requirement not in the plan yet. Where it's a choice and the
          // requirement is already met, nothing is offered: more would only overshoot it.
          const offer = addable[g.groupId];
          const missing = offer && (offer.all || !met) ? offer.codes.filter((code) => !inPlan.has(code)) : [];
          const searchable = !met && acceptsPattern(g.groupId);
          return (
            <div key={g.groupId} className="text-[12px]">
              <div className="flex items-baseline justify-between gap-2">
                <span className={met ? "text-text1" : "text-text2"}>{g.label}</span>
                <span className="inline-flex shrink-0 items-center gap-1.5">
                  <span className={met ? "font-semibold text-accent" : "text-text3"}>
                    {total}/{g.requiredMc} MC
                  </span>
                  {hasAddable ? (
                    <span className="inline-flex h-4 w-4 items-center justify-center">
                      {/* One module is just added. With several, a small list asks which: all ticked to start when every
                          one is needed, none when it's a choice. */}
                      {missing.length === 1 ? (
                        <AddToPlanner
                          codes={missing}
                          look="icon"
                          label={`Add ${missing[0]} to the Reserved bin on your planner`}
                        />
                      ) : missing.length > 1 ? (
                        <PickModulesToAdd
                          modules={missing.map((code) => ({ code, title: titles[code] }))}
                          startTicked={offer.all}
                          hint={offer.all ? undefined : `Pick from these. Still needs ${g.requiredMc - total} MC.`}
                        />
                      ) : searchable ? (
                        <PickModulesToAdd
                          search={{ programmeId: fit.minor.id, groupId: g.groupId }}
                          startTicked={false}
                          hint={`Search the modules that count. Still needs ${g.requiredMc - total} MC.`}
                        />
                      ) : null}
                    </span>
                  ) : null}
                </span>
              </div>
              {g.matchedCodes.length > 0 ? (
                <div className="mt-0.5 text-[11px] text-text3">{g.matchedCodes.join(", ")}</div>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Pinned to the bottom of the card, so the links sit in the same place on every card. */}
      <div className="shrink-0">
        {fit.minor.application ? (
          <details className="mt-3 rounded-md border border-border bg-page px-2.5 py-1.5">
            <summary className="cursor-pointer text-[12px] font-semibold text-text1">
              {fit.minor.application.type === "apply" ? "How to apply" : "How to declare"}
              {fit.minor.application.deadline ? (
                <span className="ml-1.5 font-normal text-amber">{fit.minor.application.deadline}</span>
              ) : null}
            </summary>
            <ol className="mt-1.5 list-decimal pl-4 text-[11.5px] leading-snug text-text2">
              {fit.minor.application.steps.map((step) => (
                <li key={step} className="mt-1">
                  {step}
                </li>
              ))}
            </ol>
          </details>
        ) : null}

        <div className="mt-3 border-t border-border pt-2">
          <div className="flex items-baseline justify-between gap-2">
            <a
              href={fit.minor.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="text-[11px] text-text3 hover:text-accent hover:underline"
            >
              Source (checked {fit.minor.sourceCheckedDate})
            </a>
            <Link href={`/pathways/${fit.minor.id}`} className="text-[11.5px] font-semibold text-accent hover:underline">
              Full requirements
            </Link>
          </div>
          {fit.minor.caveats && fit.minor.caveats.length > 0 ? (
            <details className="mt-1">
              <summary className="cursor-pointer text-[11px] text-amber-700">
                {fit.minor.caveats.length} thing{fit.minor.caveats.length > 1 ? "s" : ""} to double-check
              </summary>
              <ul className="mt-1 list-disc pl-4 text-[11px] text-text3">
                {fit.minor.caveats.map((c) => (
                  <li key={c} className="mt-0.5">
                    {c}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      </div>
    </div>
  );
});

type Kind = "minor" | "second-major" | "specialisation";

// A stable "nothing to add", so a memoised card isn't handed a new empty object on every render.
const NO_ADDABLE: Record<string, Addable> = {};

// Top to bottom on the page: the biggest commitment first, then minors, then the specialisations inside the degree.
const KINDS: { kind: Kind; title: string }[] = [
  { kind: "second-major", title: "Second majors" },
  { kind: "minor", title: "Minors" },
  { kind: "specialisation", title: "Specialisations" },
];

// The programmes this student can't take, grouped by kind and then by reason ("Only open to BComp (CS) students"
// once for eleven focus areas rather than eleven times). Behind a dropdown so it's there to check without taking
// over the page.
function ClosedPrograms({
  closed,
  closedShown,
  openCount,
  shown,
  filtered,
}: {
  closed: MinorFit[];
  // The part of `closed` that matches the filters (all of it when none are set), and how many of the open programmes do.
  closedShown: MinorFit[];
  openCount: number;
  shown: number;
  filtered: boolean;
}) {
  const total = openCount + closed.length;
  if (closed.length === 0) {
    return (
      <p className="mt-10 border-t border-border pt-4 text-[13px] text-text3">
        We track {total} programmes and every one is open to you{filtered ? `; ${shown} match your filters` : ""}.
      </p>
    );
  }
  const isnt = closed.length === 1 ? "isn't" : "aren't";
  // What is listed above, and what is behind the dropdown, said in terms of the filters once there are any.
  const open = !filtered
    ? `${openCount} ${openCount === 1 ? "is" : "are"} open to you and listed above`
    : shown > 0
      ? `${shown} of the ${openCount} open to you ${shown === 1 ? "matches" : "match"} your filters and ${shown === 1 ? "is" : "are"} listed above`
      : `none of the ${openCount} open to you match your filters`;
  const notOpen = !filtered
    ? `the other ${closed.length} ${isnt} open to your programme`
    : closedShown.length > 0
      ? `${closedShown.length} of the ${closed.length} that ${isnt} open to your programme ${closedShown.length === 1 ? "matches" : "match"} too`
      : `none of the ${closed.length} that ${isnt} open to your programme match`;
  return (
    <section className="mt-10 border-t border-border pt-4">
      <p className="text-[13px] text-text2">
        We track {total} programmes. {open[0].toUpperCase() + open.slice(1)}; {notOpen}.
      </p>
      {closedShown.length > 0 ? (
        <details className="mt-2 rounded-xl border border-border bg-surface px-4 py-2.5">
          <summary className="cursor-pointer text-[13px] font-semibold text-text1">
            Show the {closedShown.length} that {closedShown.length === 1 ? "isn't" : "aren't"} open to you
            {filtered ? ` and ${closedShown.length === 1 ? "matches" : "match"} your filters` : ""}
          </summary>
          <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(min(18rem,100%),1fr))] gap-x-8 gap-y-4">
            {KINDS.map(({ kind, title }) => {
              const ofKind = closedShown.filter((fit) => (fit.minor.kind ?? "minor") === kind);
              if (ofKind.length === 0) return null;
              const byReason = new Map<string, MinorFit[]>();
              for (const fit of ofKind) {
                const reason = closedReason(fit) ?? "Not open to your programme.";
                byReason.set(reason, [...(byReason.get(reason) ?? []), fit]);
              }
              return (
                <div key={kind}>
                  <div className="text-[12px] font-semibold text-text1">
                    {title} <span className="font-normal text-text3">({ofKind.length})</span>
                  </div>
                  {[...byReason].map(([reason, fits]) => (
                    <div key={reason} className="mt-1.5">
                      <div className="text-[11.5px] text-text3">{reason}</div>
                      <ul className="mt-0.5 list-disc pl-5 text-[12px] text-text2">
                        {fits.map((fit) => (
                          <li key={fit.minor.id}>{fit.minor.label}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </details>
      ) : null}
    </section>
  );
}


// One kind of programme: its heading and a grid of cards across the full width, as many columns as fit (each at least
// 22rem) so a wide window gets cards of a sensible width rather than a few stretched ones. `total` is how many this
// student has of the kind, so a filtered list can say "3 of 12".
function Section({
  kind,
  title,
  fits,
  total,
  addableByProgramme,
  titleByCode,
  inPlan,
}: {
  kind: Kind;
  title: string;
  fits: MinorFit[];
  total: number;
  addableByProgramme: Record<string, Record<string, Addable>>;
  titleByCode: Record<string, string>;
  inPlan: ReadonlySet<string>;
}) {
  return (
    <section>
      <div className="text-[13px] font-semibold text-text1">
        {title}{" "}
        <span className="font-normal text-text3">({fits.length === total ? total : `${fits.length} of ${total}`})</span>
        {kind === "second-major" ? (
          <span className="ml-2 text-[11px] font-normal text-text3">roughly double the commitment of a minor</span>
        ) : null}
        {kind === "specialisation" ? (
          <span className="ml-2 text-[11px] font-normal text-text3">inside your degree: no extra programme to add</span>
        ) : null}
      </div>
      <div className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(min(22rem,100%),1fr))] gap-4">
        {fits.map((fit) => (
          <FitCard
            key={fit.minor.id}
            fit={fit}
            addable={addableByProgramme[fit.minor.id] ?? NO_ADDABLE}
            titles={titleByCode}
            inPlan={inPlan}
          />
        ))}
      </div>
    </section>
  );
}

// --- Filtering -------------------------------------------------------------------------------------------------
// There are ~150 programmes open to a typical student, so the page can be narrowed by name, by kind, by how far along
// the student already is, and by faculty and department. All of it happens in the browser: the overview is already loaded.

type Progress = "any" | "started" | "within-reach";
// "" for faculty and department means all of them. A department is only ever chosen from the chosen faculty's.
type Filters = { query: string; kind: Kind | "all"; progress: Progress; faculty: string; department: string };

const NO_FILTERS: Filters = { query: "", kind: "all", progress: "any", faculty: "", department: "" };

const PROGRESS_OPTIONS: { value: Progress; label: string }[] = [
  { value: "any", label: "Any progress" },
  // At least one module (completed or planned) already counts toward it.
  { value: "started", label: "Started" },
  // The two badges on a card: "Your plan covers this" and "About N modules away".
  { value: "within-reach", label: "Covered or close" },
];

type Item = { fit: MinorFit; kind: Kind; faculty: string; closeness: Closeness; haystack: string };

const toItem = (fit: MinorFit): Item => ({
  fit,
  kind: fit.minor.kind ?? "minor",
  faculty: facultyOf(fit.minor.department),
  closeness: assessCloseness(fit),
  haystack: searchText(fit),
});

const isFiltered = (f: Filters) =>
  f.query.trim() !== "" || f.kind !== "all" || f.progress !== "any" || f.faculty !== "" || f.department !== "";

const queryTerms = (query: string) => query.trim().toLowerCase().split(/\s+/).filter(Boolean);
const searchText = (fit: MinorFit) => `${fit.minor.label} ${fit.minor.department}`.toLowerCase();

function matches(item: Item, filters: Filters, terms: string[]): boolean {
  if (filters.kind !== "all" && item.kind !== filters.kind) return false;
  if (filters.faculty && item.faculty !== filters.faculty) return false;
  if (filters.department && item.fit.minor.department !== filters.department) return false;
  if (filters.progress === "started" && item.closeness.countedMc === 0) return false;
  if (filters.progress === "within-reach" && item.closeness.tier !== "qualifies" && item.closeness.tier !== "close") {
    return false;
  }
  return terms.every((term) => item.haystack.includes(term));
}

const CONTROL = "rounded-lg border border-border bg-surface text-[13px] text-text1 focus:border-accent focus:outline-none";

function FilterBar({
  filters,
  onChange,
  kindCounts,
  faculties,
  departments,
  shown,
  total,
}: {
  filters: Filters;
  onChange: (next: Filters) => void;
  kindCounts: Record<Kind, number>;
  faculties: [string, number][];
  // The departments of the chosen faculty (all of them when none is chosen).
  departments: [string, number][];
  shown: number;
  total: number;
}) {
  const active = isFiltered(filters);
  const set = (patch: Partial<Filters>) => onChange({ ...filters, ...patch });
  const kindChips: { value: Kind | "all"; label: string; count: number }[] = [
    { value: "all", label: "All", count: total },
    ...KINDS.map(({ kind, title }) => ({ value: kind, label: title, count: kindCounts[kind] })),
  ];

  return (
    <div className="border-b border-border bg-page px-6 py-3 lg:sticky lg:top-0 lg:z-10">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <input
          type="search"
          value={filters.query}
          onChange={(e) => set({ query: e.target.value })}
          placeholder="Search by name or department"
          aria-label="Search programmes"
          autoComplete="off"
          className={`${CONTROL} min-w-[14rem] flex-1 px-3 py-1.5 placeholder:text-text3 sm:max-w-sm`}
        />

        <div role="group" aria-label="Kind of programme" className="flex flex-wrap gap-0.5 rounded-lg border border-border bg-seg-bg p-0.5">
          {kindChips.map(({ value, label, count }) => {
            const on = filters.kind === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={on}
                onClick={() => set({ kind: value })}
                className={`rounded-md px-2.5 py-1 text-[12px] font-semibold transition-colors duration-150 ${
                  on ? "bg-surface text-text0 shadow-sm" : "text-text2 hover:text-text1"
                }`}
              >
                {label} <span className="font-normal text-text3">{count}</span>
              </button>
            );
          })}
        </div>

        <select
          value={filters.progress}
          onChange={(e) => set({ progress: e.target.value as Progress })}
          aria-label="Progress"
          className={`${CONTROL} px-2 py-1.5`}
        >
          {PROGRESS_OPTIONS.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>

        <select
          value={filters.faculty}
          // Picking a faculty drops a department that isn't in it.
          onChange={(e) =>
            set({
              faculty: e.target.value,
              department: filters.department && facultyOf(filters.department) === e.target.value ? filters.department : "",
            })
          }
          aria-label="Faculty"
          className={`${CONTROL} max-w-[16rem] px-2 py-1.5`}
        >
          <option value="">All faculties</option>
          {faculties.map(([name, count]) => (
            <option key={name} value={name}>
              {name} ({count})
            </option>
          ))}
        </select>

        {/* A faculty with one department (the Business School, say) has nothing to choose between. */}
        <select
          value={filters.department}
          onChange={(e) => set({ department: e.target.value })}
          disabled={departments.length <= 1}
          aria-label="Department"
          className={`${CONTROL} max-w-[16rem] px-2 py-1.5 disabled:opacity-50`}
        >
          <option value="">{filters.faculty ? "All departments in faculty" : "All departments"}</option>
          {departments.map(([name, count]) => (
            <option key={name} value={name}>
              {name} ({count})
            </option>
          ))}
        </select>
      </div>

      <div className="mt-2 flex items-baseline gap-3 text-[12px] text-text3" aria-live="polite">
        <span>{active ? `Showing ${shown} of ${total}` : `${total} open to you`}</span>
        {active ? (
          <button
            type="button"
            onClick={() => onChange(NO_FILTERS)}
            className="font-semibold text-accent hover:underline"
          >
            Clear filters
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function PathwaysPanel({
  overview,
  addableByProgramme,
  titleByCode,
  inPlanCodes,
}: {
  overview: ProgrammeOverview;
  // Per programme, what each of its requirements that lists modules offers to add (group id -> modules and whether all
  // are needed).
  addableByProgramme: Record<string, Record<string, Addable>>;
  // Titles of the modules of those requirements that have more than one.
  titleByCode: Record<string, string>;
  // Every module code the plan holds, in capitals.
  inPlanCodes: string[];
}) {
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const inPlan = useMemo(() => new Set(inPlanCodes), [inPlanCodes]);
  // The search box stays responsive while the (many) cards catch up.
  const deferredQuery = useDeferredValue(filters.query);

  const byKind = useMemo(
    () => ({
      "second-major": overview.secondMajors.map(toItem),
      minor: overview.minors.map(toItem),
      specialisation: overview.specialisations.map(toItem),
    }),
    [overview]
  );
  const closedItems = useMemo(() => overview.closed.map(toItem), [overview]);

  // Open programmes per faculty and per department, for the two dropdowns.
  const { faculties, departments } = useMemo(() => {
    const byFaculty = new Map<string, number>();
    const byDepartment = new Map<string, number>();
    for (const { kind } of KINDS) {
      for (const { fit, faculty } of byKind[kind]) {
        byFaculty.set(faculty, (byFaculty.get(faculty) ?? 0) + 1);
        byDepartment.set(fit.minor.department, (byDepartment.get(fit.minor.department) ?? 0) + 1);
      }
    }
    return {
      // Only faculties that have something open, in the order of FACULTIES.
      faculties: FACULTIES.filter((name) => byFaculty.has(name)).map((name): [string, number] => [name, byFaculty.get(name)!]),
      departments: [...byDepartment].sort(([a], [b]) => a.localeCompare(b)),
    };
  }, [byKind]);
  const departmentChoices = filters.faculty
    ? departments.filter(([name]) => facultyOf(name) === filters.faculty)
    : departments;

  const total = overview.minors.length + overview.secondMajors.length + overview.specialisations.length;
  const terms = queryTerms(deferredQuery);
  const sections = KINDS.map(({ kind, title }) => ({
    kind,
    title,
    total: byKind[kind].length,
    fits: byKind[kind].filter((item) => matches(item, filters, terms)).map((item) => item.fit),
  }));
  const shown = sections.reduce((sum, section) => sum + section.fits.length, 0);

  // The programmes that aren't open to this student follow the same filters, so a faculty or a search narrows them too
  // (a search that finds nothing open might still match one of them; the empty state says so).
  const closedShown = closedItems.filter((item) => matches(item, filters, terms)).map((item) => item.fit);

  return (
    <div className="min-h-screen bg-bg">
      <div className="screen-scale">
        <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 border-b border-border px-6 py-4">
          <div className="min-w-[16rem] flex-1">
            <h1 className="text-[18px] font-semibold text-text1">Pathways</h1>
            {/* Spreads across the header, wrapping only where it meets the button. */}
            <p className="mt-0.5 text-[13px] text-text3">
              The second majors, minors and specialisations open for your major, and how close your planned and
              completed modules already get you to each. A module that counts toward your degree can count toward one
              of these too, and it&rsquo;s shown here automatically. The + beside a requirement adds modules to the Reserved bin on
              your planner, ready to drag into a semester: pick from its list, or search when it&rsquo;s open-ended.
            </p>
          </div>
          <BackButton />
        </header>

        {total > 0 ? (
          <FilterBar
            filters={filters}
            onChange={setFilters}
            kindCounts={{
              "second-major": byKind["second-major"].length,
              minor: byKind.minor.length,
              specialisation: byKind.specialisation.length,
            }}
            faculties={faculties}
            departments={departmentChoices}
            shown={shown}
            total={total}
          />
        ) : null}

        <main className="animate-fade-in p-6">
          {total === 0 ? (
            <p className="text-[13px] text-text2">None of the programmes we track are open to your programme.</p>
          ) : null}

          {total > 0 && shown === 0 ? (
            <div className="rounded-xl border border-border bg-surface p-5 text-[13px] text-text2">
              <p>Nothing open to you matches these filters.</p>
              {closedShown.length > 0 ? (
                <p className="mt-1 text-text3">
                  {closedShown.length} programme{closedShown.length === 1 ? "" : "s"} matching your filters{" "}
                  {closedShown.length === 1 ? "isn't" : "aren't"} open to your programme: see the list at the bottom
                  of the page.
                </p>
              ) : null}
              <button
                type="button"
                onClick={() => setFilters(NO_FILTERS)}
                className="mt-2 font-semibold text-accent hover:underline"
              >
                Clear filters
              </button>
            </div>
          ) : null}

          {/* Stacked, each kind across the full width: second majors, then minors, then specialisations. */}
          <div className="flex flex-col gap-8">
            {sections
              .filter((section) => section.fits.length > 0)
              .map(({ kind, title, fits, total: kindTotal }) => (
                <Section
                  key={kind}
                  kind={kind}
                  title={title}
                  fits={fits}
                  total={kindTotal}
                  addableByProgramme={addableByProgramme}
                  titleByCode={titleByCode}
                  inPlan={inPlan}
                />
              ))}
          </div>

          <ClosedPrograms
            closed={overview.closed}
            closedShown={closedShown}
            openCount={total}
            shown={shown}
            filtered={isFiltered(filters)}
          />
        </main>
      </div>
    </div>
  );
}
