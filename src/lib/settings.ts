"use client";

import { useSyncExternalStore } from "react";
import type { VisualizerMode } from "@/components/Visualizer";

/** Multipliers around 1 = the default look. */
export type StyleSettings = {
  intensity: number;
  speed: number;
  density: number;
};

export type Settings = {
  styles: Record<VisualizerMode, StyleSettings>;
  keepAwake: boolean;
  mic: boolean;
  micSensitivity: number;
};

export const DEFAULT_STYLE: StyleSettings = { intensity: 1, speed: 1, density: 1 };

export const DEFAULT_SETTINGS: Settings = {
  styles: {
    aurora: DEFAULT_STYLE,
    orbit: DEFAULT_STYLE,
    waves: DEFAULT_STYLE,
    tunnel: DEFAULT_STYLE,
    kaleido: DEFAULT_STYLE,
    mosaic: DEFAULT_STYLE,
  },
  keepAwake: true,
  // Mic mode always starts off: browsers need a click to grant the mic.
  mic: false,
  micSensitivity: 1,
};

const KEY = "sv-settings";
const listeners = new Set<() => void>();
let current: Settings | null = null;

function clamp(n: unknown, lo: number, hi: number, fallback: number) {
  return typeof n === "number" && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
}

function load(): Settings {
  let raw: Partial<Settings> = {};
  try {
    raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {};
  } catch {}
  const styles = { ...DEFAULT_SETTINGS.styles };
  for (const mode of Object.keys(styles) as VisualizerMode[]) {
    const s = raw.styles?.[mode];
    styles[mode] = {
      intensity: clamp(s?.intensity, 0.3, 2, 1),
      speed: clamp(s?.speed, 0.25, 2.5, 1),
      density: clamp(s?.density, 0.4, 2, 1),
    };
  }
  return {
    styles,
    keepAwake: typeof raw.keepAwake === "boolean" ? raw.keepAwake : true,
    mic: false,
    micSensitivity: clamp(raw.micSensitivity, 0.3, 3, 1),
  };
}

export function getSettings(): Settings {
  if (!current) current = typeof window === "undefined" ? DEFAULT_SETTINGS : load();
  return current;
}

export function updateSettings(patch: Partial<Settings>) {
  current = { ...getSettings(), ...patch };
  try {
    const { mic: _mic, ...persisted } = current;
    void _mic;
    localStorage.setItem(KEY, JSON.stringify(persisted));
  } catch {}
  listeners.forEach((l) => l());
}

export function updateStyle(mode: VisualizerMode, patch: Partial<StyleSettings>) {
  const s = getSettings();
  updateSettings({ styles: { ...s.styles, [mode]: { ...s.styles[mode], ...patch } } });
}

export function resetStyle(mode: VisualizerMode) {
  updateStyle(mode, DEFAULT_STYLE);
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, getSettings, () => DEFAULT_SETTINGS);
}
