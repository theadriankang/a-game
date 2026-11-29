"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";

/** A gentle ease-out used for everything on this page, so the motion feels like one thing. */
export const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

/**
 * Slides a panel open and closed instead of popping it in. The padding lives inside the animated box so the gap above
 * the panel opens and closes with it (a flex `gap` would jump when the panel mounts).
 */
export function Reveal({ show, children }: { show: boolean; children: ReactNode }) {
  const reduce = useReducedMotion();
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div
          key="reveal"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: reduce ? 0 : 0.28, ease: EASE }}
          style={{ overflow: "hidden" }}
        >
          <div className="pt-4">{children}</div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Keeps its height equal to its content's, and glides between heights while `animate` is on (a step change), so the
 * buttons below move smoothly instead of jumping when the next step is taller or shorter.
 *
 * Outside a step change the height follows the content instantly and overflow is visible: that way the module search's
 * dropdown, which hangs below the last field, isn't clipped, and in-step panels animate themselves with `Reveal`.
 */
export function AutoHeight({ animate, children }: { animate: boolean; children: ReactNode }) {
  const reduce = useReducedMotion();
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(null);

  useEffect(() => {
    const el = inner.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setHeight(el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const glide = animate && !reduce;
  return (
    <motion.div
      initial={false}
      animate={height === null ? undefined : { height }}
      transition={glide ? { duration: 0.34, ease: EASE } : { duration: 0 }}
      style={{ overflow: glide ? "hidden" : "visible" }}
    >
      <div ref={inner} className="flow-root">
        {children}
      </div>
    </motion.div>
  );
}
