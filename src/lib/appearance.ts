/**
 * Glass-surface appearance settings (Settings -> Appearance). Separate from `next-themes`, which already
 * owns light/dark via the `data-theme` attribute - this only drives the `--glass-*` CSS custom properties
 * that `.glass-surface` (see globals.css) reads, and persists to localStorage so it survives a reload.
 */

export type GlassTint = "blue" | "purple" | "green" | "orange";

export const GLASS_TINTS: Record<GlassTint, { label: string; hex: string }> = {
  blue: { label: "Blue", hex: "#2f6fe0" },
  purple: { label: "Purple", hex: "#7c3aed" },
  green: { label: "Green", hex: "#157a4a" },
  orange: { label: "Orange", hex: "#c2540c" },
};

export type GlassSettings = {
  enabled: boolean;
  /** 0-100, the "how glassy" slider. Kept even while `enabled` is false, so switching back on restores it. */
  level: number;
  tint: GlassTint;
};

export const DEFAULT_GLASS_SETTINGS: GlassSettings = {
  enabled: false,
  level: 40,
  tint: "blue",
};

const STORAGE_KEY = "agame:glass";

export function readGlassSettings(): GlassSettings {
  if (typeof window === "undefined") return DEFAULT_GLASS_SETTINGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_GLASS_SETTINGS;
    const parsed = JSON.parse(raw);
    const tint: GlassTint = parsed?.tint in GLASS_TINTS ? parsed.tint : DEFAULT_GLASS_SETTINGS.tint;
    const level =
      typeof parsed?.level === "number" && Number.isFinite(parsed.level)
        ? Math.min(100, Math.max(0, parsed.level))
        : DEFAULT_GLASS_SETTINGS.level;
    return { enabled: Boolean(parsed?.enabled), level, tint };
  } catch {
    return DEFAULT_GLASS_SETTINGS;
  }
}

export function writeGlassSettings(settings: GlassSettings) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}

/** Pushes the settings onto `:root` as CSS custom properties. Safe to call as often as you like. */
export function applyGlassSettings(settings: GlassSettings) {
  if (typeof document === "undefined") return;
  const effectiveLevel = settings.enabled ? settings.level : 0;
  const root = document.documentElement.style;
  // How much blur + see-through a `.glass-surface` panel gets.
  root.setProperty("--glass-blur", `${(effectiveLevel / 100) * 20}px`);
  root.setProperty("--glass-translucency", `${(effectiveLevel / 100) * 45}`);
  // How visible the ambient `.glass-wash` background glow is, and what color it is.
  root.setProperty("--glass-opacity", `${(effectiveLevel / 100) * 0.7}`);
  root.setProperty("--glass-tint-color", GLASS_TINTS[settings.tint].hex);
}

/**
 * Where the degree-progress breakdown (Overview / Still to clear, requirement buckets, S/U budget,
 * Exempted) lives on the Planner page: a full-height left sidebar, or a slim strip pinned to the
 * bottom. Purely a layout preference - the data and interactions are identical either way.
 */
export type ProgressPanelPosition = "left" | "bottom";

export const DEFAULT_PROGRESS_PANEL_POSITION: ProgressPanelPosition = "bottom";

const PROGRESS_PANEL_STORAGE_KEY = "agame:progressPanelPosition";

export function readProgressPanelPosition(): ProgressPanelPosition {
  if (typeof window === "undefined") return DEFAULT_PROGRESS_PANEL_POSITION;
  const raw = window.localStorage.getItem(PROGRESS_PANEL_STORAGE_KEY);
  return raw === "left" || raw === "bottom" ? raw : DEFAULT_PROGRESS_PANEL_POSITION;
}

export function writeProgressPanelPosition(position: ProgressPanelPosition) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(PROGRESS_PANEL_STORAGE_KEY, position);
}
