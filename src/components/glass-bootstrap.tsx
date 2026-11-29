"use client";

import { useEffect } from "react";
import { applyGlassSettings, readGlassSettings } from "@/lib/appearance";

/**
 * Two jobs: (1) applies whatever glass settings were last saved in Settings -> Appearance as soon as the
 * app mounts, so every page gets the user's chosen blur/translucency/tint, and (2) renders the ambient
 * `.glass-wash` color glow that "background tint" in Settings actually controls - fixed in place behind
 * the whole app, invisible (opacity 0, see globals.css) until glass is turned on. Solid cards and the
 * header still fully cover it as always; `.glass-surface` panels and the plain gaps between cards let it
 * show through.
 */
export function GlassBootstrap() {
  useEffect(() => {
    applyGlassSettings(readGlassSettings());
  }, []);

  return <div aria-hidden className="glass-wash" />;
}
