"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, useTransition, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";

// How the button looks, by where it sits: beside a module, as a link on a requirement, full size for a whole programme,
// or (on a Pathways card, where there's no room for words) a bare + in a small circle. `wrap` is the box around the
// button and its error message.
const LOOK = {
  module: {
    wrap: "inline-flex flex-col items-end gap-0.5",
    button:
      "rounded-md border border-border px-1.5 py-0.5 text-[11px] font-semibold text-accent hover:border-accent hover:bg-seg-bg",
  },
  group: {
    wrap: "inline-flex flex-col items-end gap-0.5",
    button: "text-[11px] font-semibold text-accent hover:underline",
  },
  programme: {
    wrap: "inline-flex flex-col items-end gap-0.5",
    button: "rounded-lg border border-accent px-3 py-1.5 text-[12.5px] font-semibold text-accent hover:bg-seg-bg",
  },
  icon: {
    wrap: "inline-flex",
    button: "inline-flex h-4 w-4 items-center justify-center rounded-full border text-[11px] font-bold leading-none",
  },
} as const;

// The icon look's colours: normal, and after the server refused (the reason is its tooltip; clicking again retries).
const ICON_OK = "border-border text-accent hover:border-accent hover:bg-seg-bg";
const ICON_FAILED = "border-red text-red";

// Puts modules in the Reserved bin on the student's planner (POST /api/planner/reserve), then refreshes the page so the
// progress follows. `add` resolves true when everything asked for went in; otherwise `problem` says what the server
// refused, so it never looks as if it worked.
function useReserve() {
  const router = useRouter();
  const [sending, setSending] = useState(false);
  // The page refresh that follows a successful add is part of it: stay busy until it lands.
  const [refreshing, startRefresh] = useTransition();
  const [problem, setProblem] = useState<string | null>(null);

  async function add(codes: string[]): Promise<boolean> {
    setSending(true);
    setProblem(null);
    try {
      const res = await fetch("/api/planner/reserve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ moduleCodes: codes }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setProblem(data?.error ?? "Couldn't add that to your planner.");
        return false;
      }
      const notFound: string[] = data?.notFound ?? [];
      // Whatever did go in is on the planner, so the page still refreshes.
      startRefresh(() => router.refresh());
      if (notFound.length > 0) {
        setProblem(`${notFound.join(", ")} ${notFound.length === 1 ? "isn't" : "aren't"} offered this academic year, so wasn't added.`);
        return false;
      }
      return true;
    } catch {
      setProblem("Couldn't reach the server. Try again.");
      return false;
    } finally {
      setSending(false);
    }
  }

  return { add, busy: sending || refreshing, problem, clearProblem: () => setProblem(null) };
}

// Adds all of `codes` in one click.
export function AddToPlanner({
  codes,
  label,
  look,
  title,
}: {
  codes: string[];
  // The button's text; for the icon look, which has none, what it says to a screen reader and in its tooltip.
  label: string;
  look: keyof typeof LOOK;
  title?: string;
}) {
  const { add, busy, problem } = useReserve();
  const icon = look === "icon";

  return (
    <span className={LOOK[look].wrap}>
      <button
        type="button"
        onClick={() => add(codes)}
        disabled={busy}
        title={icon ? (problem ?? label) : title}
        aria-label={icon ? (problem ?? label) : undefined}
        className={`${LOOK[look].button} ${icon ? (problem ? ICON_FAILED : ICON_OK) : ""} transition-colors duration-150 disabled:cursor-wait disabled:opacity-60 ${
          icon && busy ? "animate-pulse" : ""
        }`}
      >
        {icon ? (problem ? "!" : <PlusIcon />) : busy ? "Adding…" : label}
      </button>
      {/* The icon has no room for the reason; it's the button's tooltip instead. */}
      {problem && !icon ? (
        <span role="alert" className="max-w-[16rem] text-right text-[11px] leading-snug text-red">
          {problem}
        </span>
      ) : null}
    </span>
  );
}

export type PickableModule = { code: string; title?: string };

// A list of this many modules or more gets a filter box (some requirements list dozens). Sooner on a phone, where a long
// list is more tedious to scroll: "mobile" is below Tailwind's md breakpoint (768px), done in CSS so it follows the
// window with no script.
const FILTER_FROM_DESKTOP = 8;
const FILTER_FROM_MOBILE = 5;

const POPOVER_WIDTH = 288;
const GAP = 6;
const VIEWPORT_MARGIN = 8;
const MAX_HEIGHT = 300;

// The page may be zoomed up on a big screen (.screen-scale), which a portal into <body> doesn't inherit.
function pageScale(from: Element | null): number {
  const value = getComputedStyle(from?.closest(".screen-scale") ?? document.body).getPropertyValue("--screen-scale");
  return Number(value) || 1;
}

// What a search for a requirement's modules has come back with so far.
type Lookup = { state: "loading" } | { state: "failed" } | { state: "done"; modules: PickableModule[]; total: number };

// The same + as AddToPlanner's icon, for a requirement with more than one module to add: it opens a small popup to choose
// from, which floats over the card (no room is taken from it), the way the tag menu on a planner card does, and for the
// same reason renders into a portal: the card scrolls and would clip it.
//
// The popup lists `modules`, with a filter box once there are more than a handful. Where every module is needed they
// start ticked, so adding them all is one click and the student unticks the ones they don't want; where it's a choice
// between them none is ticked, and `hint` says how much is still needed. For a requirement that is a pattern rather than a
// list ("any AN module at level 3000"), pass `search` instead: the popup then searches the modules that count, a few at a
// time, as the planner's "Add module" box does, and keeps whatever has been ticked listed at the top as the search changes.
export function PickModulesToAdd({
  modules = [],
  search,
  startTicked,
  hint,
}: {
  modules?: PickableModule[];
  search?: { programmeId: string; groupId: string };
  startTicked: boolean;
  hint?: string;
}) {
  const { add, busy, problem, clearProblem } = useReserve();
  const [open, setOpen] = useState(false);
  // What's ticked, with titles, so a module found by one search stays listed (and can be unticked) after the next.
  const [chosen, setChosen] = useState<ReadonlyMap<string, PickableModule>>(new Map());
  const [query, setQuery] = useState("");
  const [lookup, setLookup] = useState<Lookup>({ state: "loading" });
  const [scale, setScale] = useState(1);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const popoverId = useId();
  const searchProgramme = search?.programmeId;
  const searchGroup = search?.groupId;

  function toggleOpen() {
    if (open) {
      setOpen(false);
      return;
    }
    setChosen(new Map(startTicked ? modules.map((m) => [m.code, m]) : []));
    setQuery("");
    setLookup({ state: "loading" });
    setScale(pageScale(buttonRef.current));
    clearProblem();
    setOpen(true);
  }

  // Searching: once on opening (what the requirement accepts, in code order), then again a moment after each change to
  // what was typed. A slow answer to an earlier search is dropped rather than overwriting a newer one.
  useEffect(() => {
    if (!open || !searchProgramme || !searchGroup) return;
    let stale = false;
    const timer = setTimeout(
      async () => {
        try {
          const params = new URLSearchParams({ programme: searchProgramme, group: searchGroup, q: query.trim() });
          const res = await fetch(`/api/modules/for-requirement?${params}`);
          const data = await res.json().catch(() => null);
          if (stale) return;
          setLookup(
            res.ok && data
              ? { state: "done", modules: data.modules ?? [], total: data.total ?? 0 }
              : { state: "failed" }
          );
        } catch {
          if (!stale) setLookup({ state: "failed" });
        }
      },
      query === "" ? 0 : 250
    );
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [open, query, searchProgramme, searchGroup]);

  // Measure once the popup has mounted (hidden, at 0,0) so it can be placed using its real height: below the + when
  // there's room, above it otherwise, right edges together, and always inside the viewport. A searching popup is always
  // full height, so what arrives later can't push it off the screen.
  useLayoutEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }
    const button = buttonRef.current;
    const popover = popoverRef.current;
    if (!button || !popover) return;
    const anchor = button.getBoundingClientRect();
    const width = Math.min(POPOVER_WIDTH * scale, window.innerWidth - 2 * VIEWPORT_MARGIN);
    const height = popover.offsetHeight;
    const left = Math.max(VIEWPORT_MARGIN, Math.min(anchor.right - width, window.innerWidth - width - VIEWPORT_MARGIN));
    const fitsBelow = anchor.bottom + GAP + height <= window.innerHeight - VIEWPORT_MARGIN;
    const top = fitsBelow ? anchor.bottom + GAP : Math.max(VIEWPORT_MARGIN, anchor.top - GAP - height);
    setPosition({ left, top });
  }, [open, scale]);

  // Once it's placed, move focus in so the keyboard works straight away (the search box when there is one).
  useEffect(() => {
    if (!position) return;
    const inputs = Array.from(popoverRef.current?.querySelectorAll<HTMLElement>("input") ?? []);
    inputs.find((input) => input.getClientRects().length > 0)?.focus({ preventScroll: true });
  }, [position]);

  // A fixed popup would be left floating in the wrong place if the page moved under it, so scrolling the page or
  // resizing dismisses it (scrolling inside its own list doesn't). So does a press anywhere else.
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onScroll = (e: Event) => {
      if (!popoverRef.current?.contains(e.target as Node)) close();
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!buttonRef.current?.contains(target) && !popoverRef.current?.contains(target)) close();
    };
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", close);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", close);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      buttonRef.current?.focus();
    }
  }

  function toggle(module: PickableModule) {
    setChosen((current) => {
      const next = new Map(current);
      if (!next.delete(module.code)) next.set(module.code, module);
      return next;
    });
  }

  async function submit() {
    const codes = [...chosen.keys()];
    if (codes.length > 0 && (await add(codes))) setOpen(false);
  }

  const label = search
    ? "Search for modules to add to the Reserved bin on your planner"
    : `${startTicked ? "Choose which of the" : "Pick from the"} ${modules.length} modules to add to the Reserved bin on your planner`;
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  // A fixed list is filtered here; a search is answered by the server, with what's ticked kept at the top.
  const shown: PickableModule[] = search
    ? [...chosen.values(), ...(lookup.state === "done" ? lookup.modules.filter((m) => !chosen.has(m.code)) : [])]
    : modules.filter((m) => {
        const text = `${m.code} ${m.title ?? ""}`.toLowerCase();
        return terms.every((term) => text.includes(term));
      });
  // A search always has its box. A list's is in the page from the mobile threshold and hidden at md and up until the desktop one.
  const hasBox = !!search || modules.length >= FILTER_FROM_MOBILE;
  const boxMobileOnly = !search && modules.length < FILTER_FROM_DESKTOP;
  const truncated = lookup.state === "done" && lookup.total > lookup.modules.length;

  return (
    <span className={LOOK.icon.wrap}>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        title={open ? undefined : (problem ?? label)}
        aria-label={problem && !open ? problem : label}
        onClick={toggleOpen}
        className={`${LOOK.icon.button} ${problem && !open ? ICON_FAILED : ICON_OK} transition-colors duration-150`}
      >
        {problem && !open ? "!" : <PlusIcon />}
      </button>
      {open
        ? createPortal(
            <div
              ref={popoverRef}
              id={popoverId}
              role="dialog"
              aria-label="Choose modules to add"
              onKeyDown={onKeyDown}
              style={{
                left: position?.left ?? 0,
                top: position?.top ?? 0,
                width: `min(${POPOVER_WIDTH * scale}px, calc(100vw - ${2 * VIEWPORT_MARGIN}px))`,
                // Hidden (but laid out, so it can be measured) until the position effect has run.
                visibility: position ? "visible" : "hidden",
              }}
              className="fixed z-50 animate-fade-in overflow-hidden rounded-lg border border-border bg-surface text-[12px] text-text1 shadow-lg"
            >
              {/* Zoomed to match the page, and capped (or, for a search, fixed) at the popup's height in that zoomed space.
                  The list takes what the heading, hint, search box and footer leave and scrolls, so Add is always in reach. */}
              <div
                style={{
                  ...(scale === 1 ? {} : { zoom: scale }),
                  ...(search ? { height: MAX_HEIGHT } : { maxHeight: MAX_HEIGHT }),
                }}
                className="flex flex-col"
              >
                <div className="shrink-0 px-3 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-wide text-text3">
                  Add to your planner
                </div>
                {hint ? <div className="shrink-0 px-3 pb-1 text-[11px] leading-snug text-text2">{hint}</div> : null}
                {hasBox ? (
                  <div className={`shrink-0 px-3 pb-1 ${boxMobileOnly ? "md:hidden" : ""}`}>
                    <input
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder={search ? "Search by code or title" : "Filter by code or title"}
                      aria-label={search ? "Search modules" : "Filter modules"}
                      autoComplete="off"
                      className="w-full rounded-md border border-border bg-page px-2 py-1 text-[12px] text-text1 placeholder:text-text3 focus:border-accent focus:outline-none"
                    />
                  </div>
                ) : null}
                <div className="min-h-0 flex-1 overflow-y-auto">
                  <ul>
                    {shown.map((m) => (
                      <li key={m.code}>
                        <label className="flex cursor-pointer items-start gap-2 px-3 py-1.5 transition-colors hover:bg-seg-bg">
                          <input
                            type="checkbox"
                            checked={chosen.has(m.code)}
                            onChange={() => toggle(m)}
                            disabled={busy}
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--accent)]"
                          />
                          <span className="min-w-0 leading-snug">
                            <span className="font-semibold text-text0">{m.code}</span>
                            {m.title ? <span className="text-text3"> {m.title}</span> : null}
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                  {search && lookup.state === "loading" ? (
                    <div className="px-3 py-2 text-[11.5px] text-text3">Searching…</div>
                  ) : search && lookup.state === "failed" ? (
                    <div className="px-3 py-2 text-[11.5px] text-red">Couldn&rsquo;t load the modules. Close this and try again.</div>
                  ) : shown.length === 0 ? (
                    <div className="px-3 py-2 text-[11.5px] text-text3">No module matches.</div>
                  ) : null}
                  {truncated ? (
                    <div className="px-3 pb-2 pt-1 text-[10.5px] leading-snug text-text3">
                      {lookup.state === "done" ? `Showing the first ${lookup.modules.length} of ${lookup.total}. ` : ""}
                      Type to narrow it down.
                    </div>
                  ) : null}
                </div>
                <div className="mx-3 mb-2 mt-1 flex shrink-0 items-center justify-between gap-2 border-t border-border pt-2">
                  <span className="text-[10.5px] leading-snug text-text3">Goes in the Reserved bin</span>
                  <button
                    type="button"
                    onClick={submit}
                    disabled={busy || chosen.size === 0}
                    className="shrink-0 rounded-md border border-accent px-2.5 py-1 text-[12px] font-semibold text-accent transition-colors hover:bg-seg-bg disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {busy ? "Adding…" : chosen.size === 0 ? "Add" : `Add ${chosen.size}`}
                  </button>
                </div>
                {problem ? (
                  <div role="alert" className="mx-3 mb-2 shrink-0 text-[11px] leading-snug text-red">
                    {problem}
                  </div>
                ) : null}
              </div>
            </div>,
            document.body
          )
        : null}
    </span>
  );
}

function PlusIcon() {
  return (
    <svg width="8" height="8" viewBox="0 0 8 8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
      <path d="M4 .75v6.5M.75 4h6.5" />
    </svg>
  );
}
