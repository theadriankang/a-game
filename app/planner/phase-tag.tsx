"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import type { EntryPhase, TermPhase } from "@/lib/plan-status";

export const PHASE_LABEL: Record<EntryPhase, string> = {
  past: "Done",
  current: "In progress",
  future: "Planned",
  reserved: "Reserved",
};

export const PHASE_CLASS: Record<EntryPhase, string> = {
  past: "bg-green-bg text-green border border-green-border",
  current: "bg-page text-accent border border-accent",
  future: "bg-amber-bg text-amber border border-amber-border",
  reserved: "bg-seg-bg text-text2 border border-border",
};

// The order they read in on a module's life: finished, under way, still ahead, parked.
const PHASE_ORDER: EntryPhase[] = ["past", "current", "future", "reserved"];

/** A semester a reserved module can be planned into, with what the date says about it. */
export type SemesterChoice = { academicYear: number; semester: number; label: string; phase: TermPhase };

const POPOVER_WIDTH = 216;
const GAP = 6;
const VIEWPORT_MARGIN = 8;
const MAX_HEIGHT = 288;

type Position = { left: number; top: number };

/**
 * The Done / In progress / Planned / Reserved tag on a planner card. Clicking it opens a small menu to change it.
 *
 * Done, in progress and planned normally follow from the semester the module sits in and today's date, so picking
 * one here is an override that sticks until the module moves to another semester. Picking the tag the date would
 * give anyway hands control back to the date. Reserved is different: it's a place (the bin) rather than a label,
 * so choosing it moves the module there, and a reserved module has no semester for a tag to describe - its menu
 * asks which semester to plan it in instead.
 *
 * Renders its menu into a portal with fixed positioning for the same reason ViolationBadge does: the cards sit
 * inside overflow-clipped columns and a transformed hover state.
 */
export function PhaseTag({
  phase,
  automatic,
  onPickPhase,
  semesterChoices,
  onMoveTo,
}: {
  // What the card shows now.
  phase: EntryPhase;
  // What it would show with nothing picked by hand; differs from `phase` when the student overrode it.
  automatic: EntryPhase;
  onPickPhase: (phase: EntryPhase) => void;
  // Only used while the module is reserved.
  semesterChoices: SemesterChoice[];
  onMoveTo: (academicYear: number, semester: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<Position | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const overridden = phase !== automatic;
  const reserved = phase === "reserved";

  // Measure once the menu has mounted (hidden, at 0,0) so it can be placed using its real height: below the tag
  // when there's room, above it otherwise, and always inside the viewport.
  useLayoutEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }
    const button = buttonRef.current;
    const menu = menuRef.current;
    if (!button || !menu) return;
    const anchor = button.getBoundingClientRect();
    const width = Math.min(POPOVER_WIDTH, window.innerWidth - 2 * VIEWPORT_MARGIN);
    const height = menu.offsetHeight;
    const left = Math.max(VIEWPORT_MARGIN, Math.min(anchor.left, window.innerWidth - width - VIEWPORT_MARGIN));
    const fitsBelow = anchor.bottom + GAP + height <= window.innerHeight - VIEWPORT_MARGIN;
    const top = fitsBelow ? anchor.bottom + GAP : Math.max(VIEWPORT_MARGIN, anchor.top - GAP - height);
    setPosition({ left, top });
  }, [open]);

  // Once it's placed, move focus in so the keyboard works straight away (the current choice first).
  useEffect(() => {
    if (!position) return;
    const items = menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]');
    const checked = menuRef.current?.querySelector<HTMLElement>('[aria-checked="true"]');
    (checked ?? items?.[0])?.focus({ preventScroll: true });
  }, [position]);

  // A fixed menu would be left floating in the wrong place if the page moved under it, so scrolling the page or
  // resizing dismisses it (scrolling inside the menu's own list doesn't). So does a press anywhere else.
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onScroll = (e: Event) => {
      if (!menuRef.current?.contains(e.target as Node)) close();
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!buttonRef.current?.contains(target) && !menuRef.current?.contains(target)) close();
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

  function onMenuKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      buttonRef.current?.focus();
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? []);
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = e.key === "ArrowDown" ? at + 1 : at - 1;
    items[(next + items.length) % items.length]?.focus();
  }

  function pick(choice: EntryPhase) {
    setOpen(false);
    buttonRef.current?.focus({ preventScroll: true });
    if (choice !== phase) onPickPhase(choice);
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        title={
          reserved
            ? "Click to plan this module in a semester"
            : overridden
              ? `Set by you (the semester says ${PHASE_LABEL[automatic]}). Click to change.`
              : "Click to change"
        }
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold outline-none transition-[filter] hover:brightness-95 focus-visible:ring-2 focus-visible:ring-accent ${PHASE_CLASS[phase]} ${
          overridden ? "border-dashed" : ""
        }`}
      >
        {PHASE_LABEL[phase]}
        <span aria-hidden className="text-[8px] leading-none opacity-60">
          ▾
        </span>
      </button>
      {open
        ? createPortal(
            <div
              ref={menuRef}
              id={menuId}
              role="menu"
              aria-label={reserved ? "Plan in a semester" : "Change status"}
              onKeyDown={onMenuKeyDown}
              style={{
                left: position?.left ?? 0,
                top: position?.top ?? 0,
                width: `min(${POPOVER_WIDTH}px, calc(100vw - ${2 * VIEWPORT_MARGIN}px))`,
                maxHeight: MAX_HEIGHT,
                // Hidden (but laid out, so it can be measured) until the position effect has run.
                visibility: position ? "visible" : "hidden",
              }}
              className="fixed z-50 flex animate-fade-in flex-col overflow-y-auto rounded-lg border border-border bg-surface py-1 text-[12px] text-text1 shadow-lg"
            >
              {reserved ? (
                <>
                  <div className="px-3 pb-1 pt-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-text3">
                    Plan it in
                  </div>
                  {semesterChoices.map((choice) => (
                    <button
                      key={`${choice.academicYear}-${choice.semester}`}
                      type="button"
                      role="menuitemradio"
                      aria-checked={false}
                      onClick={() => {
                        setOpen(false);
                        onMoveTo(choice.academicYear, choice.semester);
                      }}
                      className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left outline-none transition-colors hover:bg-seg-bg focus-visible:bg-seg-bg"
                    >
                      <span className="font-medium text-text0">{choice.label}</span>
                      <span className="text-[10.5px] text-text3">{PHASE_LABEL[choice.phase]}</span>
                    </button>
                  ))}
                </>
              ) : (
                <>
                  <div className="px-3 pb-1 pt-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-text3">
                    Mark as
                  </div>
                  {PHASE_ORDER.map((choice) => (
                    <button
                      key={choice}
                      type="button"
                      role="menuitemradio"
                      aria-checked={choice === phase}
                      onClick={() => pick(choice)}
                      className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left outline-none transition-colors hover:bg-seg-bg focus-visible:bg-seg-bg"
                    >
                      <span className={`rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold ${PHASE_CLASS[choice]}`}>
                        {PHASE_LABEL[choice]}
                      </span>
                      <span className="text-[10.5px] text-text3">
                        {choice === phase ? "✓ " : ""}
                        {choice === automatic ? "automatic" : choice === "reserved" ? "leaves its semester" : ""}
                      </span>
                    </button>
                  ))}
                  <div className="mx-3 mb-1 mt-1 border-t border-border pt-1.5 text-[10.5px] leading-snug text-text3">
                    {overridden
                      ? "Set by you, so the semester no longer decides it. Pick the automatic one to undo."
                      : "Follows the semester it's in until you pick another."}
                  </div>
                </>
              )}
            </div>,
            document.body
          )
        : null}
    </>
  );
}
