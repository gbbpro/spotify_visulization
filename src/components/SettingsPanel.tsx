"use client";

import { type RefObject, useEffect, useRef } from "react";
import { type AudioFeatures, type MicStatus, SPECTRUM_BANDS } from "@/hooks/useMicAnalyser";
import { DEFAULT_STYLE, resetStyle, updateSettings, updateStyle, useSettings } from "@/lib/settings";
import { CloseIcon } from "./icons";
import { DENSITY_LABEL, VISUALIZER_MODES, type VisualizerMode } from "./Visualizer";

function Slider({
  label,
  value,
  min,
  max,
  step = 0.05,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
}) {
  const fill = ((value - min) / (max - min)) * 100;
  return (
    <label className="block">
      <span className="flex justify-between text-xs text-white/70">
        <span>{label}</span>
        <span className="tabular-nums text-white/45">{Math.round(value * 100)}%</span>
      </span>
      <input
        type="range"
        className="range mt-2 w-full"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ "--fill": `${fill}%` } as React.CSSProperties}
      />
    </label>
  );
}

function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-start justify-between gap-4 text-left"
    >
      <span>
        <span className="block text-sm text-white">{label}</span>
        {hint && <span className="mt-0.5 block text-xs leading-snug text-white/50">{hint}</span>}
      </span>
      <span
        className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition ${checked ? "bg-[#1ed760]" : "bg-white/20"}`}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${checked ? "left-[18px]" : "left-0.5"}`}
        />
      </span>
    </button>
  );
}

/** Tiny live spectrum so you can see the mic is hearing the music. */
function MicMeter({ features }: { features: RefObject<AudioFeatures> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const ctx = c.getContext("2d")!;
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const f = features.current;
      const w = (c.width = c.clientWidth * 2);
      const h = (c.height = c.clientHeight * 2);
      ctx.clearRect(0, 0, w, h);
      const bw = w / SPECTRUM_BANDS;
      for (let i = 0; i < SPECTRUM_BANDS; i++) {
        const v = Math.min(1, f.spectrum[i]);
        ctx.fillStyle = `rgba(30,215,96,${0.35 + 0.65 * v})`;
        ctx.fillRect(i * bw + 1, h - v * h, bw - 2, v * h);
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [features]);
  return <canvas ref={ref} className="h-8 w-full rounded bg-black/30" aria-hidden />;
}

export default function SettingsPanel({
  mode,
  micStatus,
  micMessage,
  micFeatures,
  onClose,
}: {
  mode: VisualizerMode;
  micStatus: MicStatus;
  micMessage: string | null;
  micFeatures: RefObject<AudioFeatures>;
  onClose: () => void;
}) {
  const settings = useSettings();
  const style = settings.styles[mode];
  const label = VISUALIZER_MODES.find((m) => m.id === mode)?.label ?? mode;
  const isDefault =
    style.intensity === DEFAULT_STYLE.intensity &&
    style.speed === DEFAULT_STYLE.speed &&
    style.density === DEFAULT_STYLE.density;

  return (
    <div className="glass max-h-[calc(100dvh-9rem)] w-80 overflow-y-auto rounded-2xl p-4 shadow-2xl">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">{label} settings</h2>
        <button onClick={onClose} className="icon-btn -mr-2" aria-label="Close settings">
          <CloseIcon width={18} height={18} />
        </button>
      </div>

      <div className="mt-3 space-y-4">
        <Slider label="Intensity" value={style.intensity} min={0.3} max={2} onChange={(v) => updateStyle(mode, { intensity: v })} />
        <Slider label="Speed" value={style.speed} min={0.25} max={2.5} onChange={(v) => updateStyle(mode, { speed: v })} />
        <Slider
          label={DENSITY_LABEL[mode]}
          value={style.density}
          min={0.4}
          max={2}
          onChange={(v) => updateStyle(mode, { density: v })}
        />
        <button
          disabled={isDefault}
          onClick={() => resetStyle(mode)}
          className="text-xs text-white/60 hover:text-white disabled:opacity-40"
        >
          Reset {label} to default
        </button>
      </div>

      <hr className="my-4 border-white/10" />

      <div className="space-y-3">
        <Toggle
          label="React to microphone"
          hint="Listens to the music in the room so the visuals move with the beat. Works with speakers, not headphones."
          checked={settings.mic}
          onChange={(v) => updateSettings({ mic: v })}
        />
        {settings.mic && (
          <div className="space-y-3 rounded-xl bg-white/5 p-3">
            {micStatus === "starting" && <p className="text-xs text-white/60">Starting microphone…</p>}
            {micStatus === "on" && <MicMeter features={micFeatures} />}
            {micMessage && <p className="text-xs text-red-200">{micMessage}</p>}
            <Slider
              label="Mic sensitivity"
              value={settings.micSensitivity}
              min={0.3}
              max={3}
              onChange={(v) => updateSettings({ micSensitivity: v })}
            />
          </div>
        )}
      </div>

      <hr className="my-4 border-white/10" />

      <Toggle
        label="Keep screen awake"
        hint="Stops the display from sleeping while music is playing."
        checked={settings.keepAwake}
        onChange={(v) => updateSettings({ keepAwake: v })}
      />
    </div>
  );
}
