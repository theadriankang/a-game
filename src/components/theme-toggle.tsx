"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";

const MODES = ["light", "dark", "system"] as const;
type Mode = (typeof MODES)[number];

const ICONS: Record<Mode, React.ReactNode> = {
  light: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-4 w-4">
      <circle cx="12" cy="12" r="4" />
      <path
        strokeLinecap="round"
        d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"
      />
    </svg>
  ),
  dark: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-4 w-4">
      <path strokeLinecap="round" strokeLinejoin="round" d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z" />
    </svg>
  ),
  system: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-4 w-4">
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path strokeLinecap="round" d="M8 20h8M12 16v4" />
    </svg>
  ),
};

const LABELS: Record<Mode, string> = {
  light: "Light",
  dark: "Dark",
  system: "System",
};

/**
 * Small fixed control that cycles Light -> Dark -> System. Lives at the
 * root layout so it's available on every page without touching each
 * page's own local header.
 */
export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  // Avoid rendering anything theme-dependent until mounted on the client,
  // so the server-rendered markup matches the first client render.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (!mounted) {
    return <div className="fixed bottom-4 right-4 h-8 w-[88px]" aria-hidden />;
  }

  const current = (theme as Mode) ?? "system";

  function cycle() {
    const next = MODES[(MODES.indexOf(current) + 1) % MODES.length];
    setTheme(next);
  }

  return (
    <button
      onClick={cycle}
      className="fixed bottom-4 right-4 z-50 flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-[12px] font-semibold text-text1 shadow-sm transition-colors duration-150 hover:bg-seg-bg"
      title="Change color theme"
      aria-label={`Color theme: ${LABELS[current]}. Click to change.`}
    >
      {ICONS[current]}
      {LABELS[current]}
    </button>
  );
}
