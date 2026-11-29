"use client";

import { useEffect, useRef, useState } from "react";

export const SPECTRUM_BANDS = 32;

/** Live audio features, all roughly 0..1 (can briefly exceed 1 on loud peaks). */
export type AudioFeatures = {
  active: boolean;
  level: number;
  bass: number;
  mid: number;
  treble: number;
  /** Increments on every detected beat. */
  beats: number;
  /** Log-spaced bands from ~40 Hz to ~12 kHz. */
  spectrum: Float32Array;
};

export type MicStatus = "off" | "starting" | "on" | "denied" | "error";

export function emptyFeatures(): AudioFeatures {
  return { active: false, level: 0, bass: 0, mid: 0, treble: 0, beats: 0, spectrum: new Float32Array(SPECTRUM_BANDS) };
}

/**
 * Listens to the microphone and turns it into a few smoothed, auto-levelled
 * numbers the visualizer can react to. Works with any music in the room:
 * this browser, another device, or a record player.
 */
export function useMicAnalyser(enabled: boolean, sensitivity: number) {
  const [status, setStatus] = useState<MicStatus>("off");
  const [message, setMessage] = useState<string | null>(null);
  const features = useRef<AudioFeatures>(emptyFeatures());
  const sensitivityRef = useRef(sensitivity);
  useEffect(() => {
    sensitivityRef.current = sensitivity;
  });

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    let raf = 0;

    (async () => {
      setStatus("starting");
      setMessage(null);
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser can't use the microphone here.");
        stream = await navigator.mediaDevices.getUserMedia({
          // Raw signal: the browser's voice-call processing would squash the music.
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        });
        if (cancelled) return;
        ctx = new AudioContext();
        await ctx.resume();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 2048;
        analyser.smoothingTimeConstant = 0.55;
        source.connect(analyser);

        const bins = new Uint8Array(analyser.frequencyBinCount);
        const hzPerBin = ctx.sampleRate / analyser.fftSize;
        const binAt = (hz: number) => Math.max(1, Math.min(bins.length - 1, Math.round(hz / hzPerBin)));
        const avg = (from: number, to: number) => {
          const a = binAt(from);
          const b = Math.max(a + 1, binAt(to));
          let sum = 0;
          for (let i = a; i < b; i++) sum += bins[i];
          return sum / (b - a) / 255;
        };
        const edges = Array.from({ length: SPECTRUM_BANDS + 1 }, (_, i) => 40 * Math.pow(12000 / 40, i / SPECTRUM_BANDS));

        // Running peaks let quiet and loud rooms both fill the range.
        const peak = { level: 0.2, bass: 0.2, mid: 0.2, treble: 0.2, spec: 0.2 };
        let bassAvg = 0;
        let lastBeat = 0;
        let last = performance.now();

        const tick = (now: number) => {
          raf = requestAnimationFrame(tick);
          const dt = Math.min(0.1, (now - last) / 1000);
          last = now;
          analyser.getByteFrequencyData(bins);
          const sens = sensitivityRef.current;
          const decay = Math.exp(-dt * 0.25);
          const norm = (v: number, key: keyof typeof peak) => {
            peak[key] = Math.max(v, peak[key] * decay, 0.08);
            return Math.min(1.5, (v / peak[key]) * sens);
          };
          const ease = (prev: number, next: number, rate: number) => prev + (next - prev) * (1 - Math.exp(-dt * rate));

          const rawBass = avg(30, 160);
          const f = features.current;
          f.bass = ease(f.bass, norm(rawBass, "bass"), 18);
          f.mid = ease(f.mid, norm(avg(160, 2000), "mid"), 14);
          f.treble = ease(f.treble, norm(avg(2000, 10000), "treble"), 14);
          f.level = ease(f.level, norm(avg(30, 10000), "level"), 10);

          let specMax = 0;
          const raw = new Float32Array(SPECTRUM_BANDS);
          for (let i = 0; i < SPECTRUM_BANDS; i++) {
            raw[i] = avg(edges[i], edges[i + 1]);
            specMax = Math.max(specMax, raw[i]);
          }
          peak.spec = Math.max(specMax, peak.spec * decay, 0.08);
          for (let i = 0; i < SPECTRUM_BANDS; i++) {
            f.spectrum[i] = ease(f.spectrum[i], Math.min(1.5, (raw[i] / peak.spec) * sens), 16);
          }

          // Beat: bass jumps clearly above its recent average.
          bassAvg = ease(bassAvg, rawBass, 3);
          if (rawBass > bassAvg * 1.3 + 0.04 / sens && now - lastBeat > 280 && rawBass > 0.08) {
            f.beats++;
            lastBeat = now;
          }
          f.active = true;
        };
        raf = requestAnimationFrame(tick);
        setStatus("on");
      } catch (err) {
        if (cancelled) return;
        const denied = err instanceof DOMException && (err.name === "NotAllowedError" || err.name === "SecurityError");
        setStatus(denied ? "denied" : "error");
        setMessage(
          denied
            ? "Microphone access was blocked. Allow it in your browser's site settings, then try again."
            : err instanceof Error
              ? err.message
              : "Couldn't start the microphone.",
        );
      }
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      ctx?.close().catch(() => {});
      features.current = emptyFeatures();
      setStatus("off");
    };
  }, [enabled]);

  return { status: enabled ? status : "off", message: enabled ? message : null, features };
}
