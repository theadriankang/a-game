"use client";

import { AnimatePresence, motion } from "motion/react";

/**
 * A tappable card for a yes/no or pick-any question. `role="checkbox"` for pick-any, `role="radio"` for pick-one
 * (put those inside a `role="radiogroup"`). The tick scales in rather than appearing, and the border and tint ease over.
 */
export function ChoiceCard({
  selected,
  onSelect,
  title,
  description,
  role = "checkbox",
}: {
  selected: boolean;
  onSelect: () => void;
  title: string;
  description?: string;
  role?: "checkbox" | "radio";
}) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={selected}
      onClick={onSelect}
      className={`flex w-full items-start gap-3 rounded-lg border p-3 text-left outline-none transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
        selected ? "border-accent bg-accent/5" : "border-border bg-surface hover:border-border-strong"
      }`}
    >
      <span
        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center border transition-colors duration-150 ${
          role === "radio" ? "rounded-full" : "rounded-[4px]"
        } ${selected ? "border-accent bg-accent text-white" : "border-border-strong bg-surface"}`}
      >
        <AnimatePresence initial={false}>
          {selected && (
            <motion.svg
              key="tick"
              viewBox="0 0 12 12"
              className="h-2.5 w-2.5"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.4, opacity: 0 }}
              transition={{ duration: 0.15 }}
              aria-hidden
            >
              <path d="M2.5 6.5 5 9l4.5-5.5" />
            </motion.svg>
          )}
        </AnimatePresence>
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-[13px] font-medium text-text0">{title}</span>
        {description && <span className="text-[12px] leading-snug text-text3">{description}</span>}
      </span>
    </button>
  );
}
