"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BackButton } from "@/components/back-button";
import { hhmmToMinutes, WEEKDAYS, type FreeWindow } from "@/lib/friends/free-time";
import type { FreeTimeResult } from "@/lib/friends/service";
import type { BothNeedModule, JoinSuggestion, SharedModules, TogetherModule } from "@/lib/friends/shared-modules";
import { termId, termLabel } from "@/lib/friends/terms";

type ModulesResponse = { ok: true; modules: SharedModules } | { ok: false; reason: "missing-matriculation-year"; who: "you" | "friend" };

// A fetch that keeps showing the previous answer while the next one loads, so picking another semester doesn't
// blank the whole section.
type Loadable<T> = { status: "loading"; previous: T | null } | { status: "error" } | { status: "ready"; data: T };

function useLoad<T>(url: string): Loadable<T> {
  const [result, setResult] = useState<Loadable<T>>({ status: "loading", previous: null });
  useEffect(() => {
    let cancelled = false;
    setResult((r) => ({ status: "loading", previous: r.status === "ready" ? r.data : r.status === "loading" ? r.previous : null }));
    fetch(url)
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as T;
        if (!cancelled) setResult({ status: "ready", data });
      })
      .catch(() => {
        if (!cancelled) setResult({ status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [url]);
  return result;
}

const dataOf = <T,>(r: Loadable<T>): T | null => (r.status === "ready" ? r.data : r.status === "loading" ? r.previous : null);

export function FriendDetail({ friendshipId, name }: { friendshipId: string; name: string }) {
  return (
    <div className="min-h-screen bg-page">
      <header className="flex items-start justify-between gap-6 border-b border-border px-6 py-4">
        <div>
          <h1 className="text-[18px] font-semibold text-text1">{name}</h1>
          <p className="mt-0.5 text-[13px] text-text3">When you&rsquo;re both free, and what you could take together.</p>
        </div>
        <BackButton href="/friends" label="Back to friends" />
      </header>

      <main className="animate-fade-in max-w-3xl space-y-10 p-6">
        <FreeTimeSection friendshipId={friendshipId} name={name} />
        <ModulesSection friendshipId={friendshipId} name={name} />
      </main>
    </div>
  );
}

function Notice({ tone, children }: { tone: "error" | "warn" | "info"; children: React.ReactNode }) {
  const style =
    tone === "error"
      ? "border-red-border bg-red-bg text-red"
      : tone === "warn"
        ? "border-amber-border bg-amber-bg text-amber"
        : "border-border bg-seg-bg text-text2";
  return <div className={`rounded-lg border px-3 py-2 text-[13px] ${style}`}>{children}</div>;
}

function MissingYear({ who, name }: { who: "you" | "friend"; name: string }) {
  return who === "you" ? (
    <Notice tone="info">
      You haven&rsquo;t said which year you started, so your semesters can&rsquo;t be lined up with {name}&rsquo;s. Add it in{" "}
      <Link href="/onboarding" className="font-semibold text-accent">
        onboarding
      </Link>
      .
    </Notice>
  ) : (
    <Notice tone="info">{name} hasn&rsquo;t said which year they started yet, so your semesters can&rsquo;t be lined up until they do.</Notice>
  );
}

// --- free time ---

const DAY_START = 8 * 60;
const DAY_END = 22 * 60;

const clock = (hhmm: string) => `${hhmm.slice(0, 2)}:${hhmm.slice(2)}`;
const hoursText = (minutes: number) => `${Number.isInteger(minutes / 60) ? minutes / 60 : (minutes / 60).toFixed(1)}h`;

function FreeTimeSection({ friendshipId, name }: { friendshipId: string; name: string }) {
  const [chosen, setChosen] = useState<string | null>(null);
  const r = useLoad<FreeTimeResult>(`/api/friends/${friendshipId}/free-time${chosen ? `?term=${chosen}` : ""}`);
  const data = dataOf(r);
  const loading = r.status === "loading";

  return (
    <section>
      <h2 className="text-[15px] font-semibold text-text1">Free time together</h2>
      <p className="mt-0.5 text-[13px] text-text3">
        Gaps in the week with no lesson for either of you, worked out from the timetables you&rsquo;ve each saved.
      </p>

      <div className="mt-4 space-y-3">
        {r.status === "error" ? <Notice tone="error">Couldn&rsquo;t load your free time. Try again in a moment.</Notice> : null}
        {r.status === "loading" && !data ? <p className="text-[13px] text-text3">Loading…</p> : null}
        {data && !data.ok ? <MissingYear who={data.who} name={name} /> : null}

        {data?.ok ? (
          <div className={loading ? "space-y-3 opacity-60 transition-opacity" : "space-y-3 transition-opacity"}>
            {data.terms.length === 0 ? (
              <Notice tone="info">
                Neither of you has saved a timetable yet. Free time needs both: save yours on the{" "}
                <Link href="/timetable" className="font-semibold text-accent">
                  Timetable page
                </Link>
                , and ask {name} to do the same.
              </Notice>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {data.terms.map((t) => {
                  const id = termId(t);
                  const isSelected = data.selected != null && termId(data.selected) === id;
                  const both = t.mine && t.theirs;
                  return (
                    <button
                      key={id}
                      onClick={() => setChosen(id)}
                      title={both ? "You've both saved a timetable" : t.mine ? `${name} hasn't saved one` : "You haven't saved one"}
                      className={`rounded-full border px-2.5 py-1 text-[12px] font-semibold transition-colors duration-150 ${
                        isSelected
                          ? "border-accent bg-accent text-white"
                          : both
                            ? "border-border bg-seg-bg text-text1 hover:bg-border"
                            : "border-dashed border-border text-text3 hover:text-text2"
                      }`}
                    >
                      {termLabel(t)}
                    </button>
                  );
                })}
              </div>
            )}

            {data.terms.length > 0 && !data.selected ? (
              <Notice tone="info">You haven&rsquo;t both saved a timetable for the same semester yet. A dashed semester is one only one of you has.</Notice>
            ) : null}

            {data.selected && !data.free && data.problems.length === 0 ? (
              <Notice tone="info">
                {!data.terms.find((t) => termId(t) === termId(data.selected!))?.mine ? (
                  <>
                    You haven&rsquo;t saved a timetable for {termLabel(data.selected)}. Add one on the{" "}
                    <Link href="/timetable" className="font-semibold text-accent">
                      Timetable page
                    </Link>
                    .
                  </>
                ) : (
                  <>{name} hasn&rsquo;t saved a timetable for {termLabel(data.selected)} yet.</>
                )}
              </Notice>
            ) : null}

            {data.problems.length > 0 ? (
              <Notice tone="warn">
                {data.free
                  ? "Some classes couldn't be loaded from NUSMods, so there may be less free time than shown:"
                  : "Couldn't work out your free time:"}
                <ul className="mt-1 list-disc pl-5 text-[12.5px]">
                  {data.problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </Notice>
            ) : null}

            {data.free ? <FreeStrips free={data.free} /> : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}

function FreeStrips({ free }: { free: FreeWindow[] }) {
  const total = free.reduce((sum, w) => sum + w.minutes, 0);
  const pct = (minutes: number) => `${((minutes - DAY_START) / (DAY_END - DAY_START)) * 100}%`;
  const ticks = [8, 10, 12, 14, 16, 18, 20, 22];

  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <div className="text-[13px] font-semibold text-text1">
        {total === 0 ? "No gaps this semester" : `${hoursText(total)} free together each week`}
      </div>

      <div className="mt-3 space-y-2.5">
        <div className="relative ml-[52px] h-4">
          {ticks.map((h) => (
            <span key={h} className="absolute -translate-x-1/2 text-[10.5px] text-text3" style={{ left: pct(h * 60) }}>
              {String(h).padStart(2, "0")}
            </span>
          ))}
        </div>
        {WEEKDAYS.map((day) => {
          const windows = free.filter((w) => w.day === day);
          return (
            <div key={day} className="flex items-start gap-3">
              <div className="w-10 shrink-0 pt-1 text-[12px] font-semibold text-text2">{day.slice(0, 3)}</div>
              <div className="min-w-0 flex-1">
                <div className="relative h-6 rounded-md bg-seg-bg">
                  {windows.map((w) => {
                    const start = hhmmToMinutes(w.start);
                    return (
                      <div
                        key={w.start}
                        title={`${clock(w.start)}–${clock(w.end)}`}
                        className="absolute inset-y-0 rounded-md border border-green-border bg-green-bg"
                        style={{ left: pct(start), width: `${(w.minutes / (DAY_END - DAY_START)) * 100}%` }}
                      />
                    );
                  })}
                </div>
                <div className="mt-1 text-[12px] text-text2">
                  {windows.length > 0 ? windows.map((w) => `${clock(w.start)}–${clock(w.end)}`).join("  ·  ") : <span className="text-text3">No shared gap</span>}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <p className="mt-4 text-[12px] leading-relaxed text-text3">
        Weekdays, 8am to 10pm, gaps of an hour or more. A lesson counts as busy every week, even one that only runs on some, so
        this is time that&rsquo;s free in every teaching week. Exams and anything that isn&rsquo;t on your NUSMods timetables
        aren&rsquo;t counted.
      </p>
    </div>
  );
}

// --- modules ---

function ModulesSection({ friendshipId, name }: { friendshipId: string; name: string }) {
  const r = useLoad<ModulesResponse>(`/api/friends/${friendshipId}/modules`);
  const data = dataOf(r);

  return (
    <section>
      <h2 className="text-[15px] font-semibold text-text1">Modules together</h2>
      <p className="mt-0.5 text-[13px] text-text3">
        Compared by real semester, so it works even if you started in different years.
      </p>

      <div className="mt-4 space-y-6">
        {r.status === "error" ? <Notice tone="error">Couldn&rsquo;t load the module comparison. Try again in a moment.</Notice> : null}
        {r.status === "loading" && !data ? <p className="text-[13px] text-text3">Loading…</p> : null}
        {data && !data.ok ? <MissingYear who={data.who} name={name} /> : null}

        {data?.ok ? (
          <>
            <ModuleList
              title="Already planned together"
              hint="The same module in the same semester, in both your plans."
              empty="Nothing yet: no module is in both your plans for the same semester."
              rows={data.modules.together.map((m) => ({ key: m.moduleCode, module: m }))}
              render={(m: TogetherModule) => <Row code={m.moduleCode} label={m.label} meta={termLabel(m.term)} />}
            />
            <ModuleList
              title="You both still need"
              hint="Compulsory modules neither of you has planned yet. Pick the same semester and you'll have company."
              empty="No compulsory module is outstanding for both of you, or your programme's requirements aren't modelled in detail yet."
              rows={data.modules.bothStillNeed.map((m) => ({ key: m.moduleCode, module: m }))}
              render={(m: BothNeedModule) => (
                <Row
                  code={m.moduleCode}
                  label={m.bucketLabel}
                  meta={m.offeredSemesters ? (m.offeredSemesters.length > 0 ? `Runs in Sem ${m.offeredSemesters.join(" & ")}` : "Not listed this year") : "Semesters unknown"}
                />
              )}
            />
            <ModuleList
              title={`${name} is taking, and you could join`}
              hint="In their plan, not in yours, in a semester that hasn't started. Ones that fill a requirement you haven't met come first."
              empty="Nothing in their plan that you could still join."
              rows={data.modules.canJoinFriend.map((m) => ({ key: m.moduleCode, module: m }))}
              render={(m: JoinSuggestion) => <JoinRow m={m} />}
            />
            <ModuleList
              title={`You're taking, and ${name} could join`}
              hint="In your plan, not in theirs, in a semester that hasn't started for them."
              empty="Nothing in your plan that they could still join."
              rows={data.modules.friendCanJoin.map((m) => ({ key: m.moduleCode, module: m }))}
              render={(m: JoinSuggestion) => <JoinRow m={m} />}
            />
          </>
        ) : null}
      </div>
    </section>
  );
}

function ModuleList<T>({
  title,
  hint,
  empty,
  rows,
  render,
}: {
  title: string;
  hint: string;
  empty: string;
  rows: { key: string; module: T }[];
  render: (m: T) => React.ReactNode;
}) {
  return (
    <div>
      <h3 className="text-[13px] font-semibold text-text1">
        {title}
        {rows.length > 0 ? <span className="ml-1.5 font-normal text-text3">{rows.length}</span> : null}
      </h3>
      <p className="mt-0.5 text-[12.5px] text-text3">{hint}</p>
      {rows.length === 0 ? (
        <p className="mt-2 text-[13px] text-text3">{empty}</p>
      ) : (
        <ul className="mt-2 divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
          {rows.map((row) => (
            <li key={row.key} className="px-4 py-2.5">
              {render(row.module)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Row({ code, label, meta, children }: { code: string; label: string; meta: string; children?: React.ReactNode }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <div className="min-w-0">
          <Link href={`/modules/${code}`} className="text-[13px] font-semibold text-accent">
            {code}
          </Link>
          {label !== code ? <span className="ml-2 text-[13px] text-text1">{label}</span> : null}
        </div>
        <div className="shrink-0 text-[12px] text-text3">{meta}</div>
      </div>
      {children}
    </div>
  );
}

function JoinRow({ m }: { m: JoinSuggestion }) {
  return (
    <Row code={m.moduleCode} label={m.label} meta={`${termLabel(m.term)} · ${m.mc} MC`}>
      {m.fills || m.issue ? (
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
          {m.fills ? (
            <span className="rounded-full border border-green-border bg-green-bg px-2 py-0.5 text-[11.5px] font-semibold text-green">
              Fills: {m.fills}
            </span>
          ) : null}
          {m.issue ? <span className="text-[12px] text-amber">Heads up: {m.issue}</span> : null}
        </div>
      ) : null}
    </Row>
  );
}
