"use client";

import { useEffect, useRef } from "react";
import { DEFAULT_PALETTE, type Palette, type RGB, extractPalette, mix, rgba } from "@/lib/palette";

export type VisualizerMode = "aurora" | "orbit" | "waves";

export const VISUALIZER_MODES: { id: VisualizerMode; label: string }[] = [
  { id: "aurora", label: "Aurora" },
  { id: "orbit", label: "Orbit" },
  { id: "waves", label: "Waves" },
];

type Props = {
  mode: VisualizerMode;
  imageUrl: string | null;
  trackId: string | null;
  isPlaying: boolean;
  durationMs: number;
  getProgressMs: () => number;
};

type Particle = { r: number; a: number; speed: number; size: number; color: number; wobble: number };

const clonePalette = (p: Palette): Palette => ({
  colors: p.colors.map((c) => [...c] as RGB),
  background: [...p.background] as RGB,
});

export default function Visualizer(props: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Everything the animation loop reads lives in refs so React re-renders
  // never restart the loop.
  const live = useRef(props);
  useEffect(() => {
    live.current = props;
  });

  const target = useRef<Palette>(clonePalette(DEFAULT_PALETTE));
  const art = useRef<HTMLImageElement | null>(null);
  const burst = useRef(0);

  useEffect(() => {
    burst.current = 1;
  }, [props.trackId]);

  useEffect(() => {
    if (!props.imageUrl) {
      target.current = clonePalette(DEFAULT_PALETTE);
      art.current = null;
      return;
    }
    let cancelled = false;
    extractPalette(props.imageUrl)
      .then((p) => !cancelled && (target.current = p))
      .catch(() => !cancelled && (target.current = clonePalette(DEFAULT_PALETTE)));
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => !cancelled && (art.current = img);
    img.src = `/api/art?url=${encodeURIComponent(props.imageUrl)}`;
    return () => {
      cancelled = true;
    };
  }, [props.imageUrl]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const low = document.createElement("canvas");
    const lowCtx = low.getContext("2d")!;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    let w = 0;
    let h = 0;
    let dpr = 1;
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      low.width = Math.max(1, Math.round(w / 6));
      low.height = Math.max(1, Math.round(h / 6));
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const particles: Particle[] = Array.from({ length: 320 }, () => ({
      r: 0.18 + Math.random() ** 0.7 * 0.62,
      a: Math.random() * Math.PI * 2,
      speed: (0.05 + Math.random() * 0.25) * (Math.random() < 0.5 ? 1 : -1),
      size: 0.6 + Math.random() * 2.2,
      color: Math.floor(Math.random() * 5),
      wobble: Math.random() * Math.PI * 2,
    }));

    const palette = clonePalette(DEFAULT_PALETTE);
    let energy = 0.2;
    let t = 0;
    let last = performance.now();
    let lastMode: VisualizerMode | null = null;
    let raf = 0;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const { mode, isPlaying, durationMs, getProgressMs } = live.current;

      // Ease palette, energy and the track-change burst.
      const k = 1 - Math.exp(-dt * 2.2);
      for (let i = 0; i < 5; i++) {
        palette.colors[i] = mix(palette.colors[i], target.current.colors[i], k);
      }
      palette.background = mix(palette.background, target.current.background, k);
      energy += ((isPlaying ? 1 : 0.12) - energy) * (1 - Math.exp(-dt * 1.5));
      burst.current *= Math.exp(-dt * 1.8);

      const speed = (reduceMotion.matches ? 0.3 : 1) * (0.15 + 0.85 * energy + burst.current * 1.5);
      t += dt * speed;

      const progress = durationMs > 0 ? Math.min(1, Math.max(0, getProgressMs() / durationMs)) : 0;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (mode !== lastMode) {
        ctx.globalCompositeOperation = "source-over";
        ctx.fillStyle = rgba(palette.background);
        ctx.fillRect(0, 0, w, h);
        lastMode = mode;
      }

      if (mode === "aurora") drawAurora();
      else if (mode === "orbit") drawOrbit(dt * speed, progress);
      else drawWaves();

      function drawAurora() {
        const lw = low.width;
        const lh = low.height;
        lowCtx.globalCompositeOperation = "source-over";
        lowCtx.fillStyle = rgba(palette.background);
        lowCtx.fillRect(0, 0, lw, lh);
        lowCtx.globalCompositeOperation = "lighter";
        const m = Math.max(lw, lh);
        for (let i = 0; i < 6; i++) {
          const c = palette.colors[i % 5];
          const x = lw * (0.5 + 0.38 * Math.sin(t * (0.21 + i * 0.07) + i * 1.7));
          const y = lh * (0.5 + 0.36 * Math.cos(t * (0.17 + i * 0.05) + i * 2.3));
          const r = m * (0.32 + 0.12 * Math.sin(t * 0.9 + i)) * (1 + burst.current * 0.4);
          const g = lowCtx.createRadialGradient(x, y, 0, x, y, r);
          g.addColorStop(0, rgba(c, 0.5 * (0.45 + 0.55 * energy)));
          g.addColorStop(1, rgba(c, 0));
          lowCtx.fillStyle = g;
          lowCtx.fillRect(0, 0, lw, lh);
        }
        ctx.globalCompositeOperation = "source-over";
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(low, 0, 0, w, h);
      }

      function drawOrbit(step: number, prog: number) {
        const cx = w / 2;
        const cy = h / 2;
        const m = Math.min(w, h);
        ctx.globalCompositeOperation = "source-over";
        ctx.fillStyle = rgba(palette.background);
        ctx.fillRect(0, 0, w, h);
        const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, m * 0.55);
        glow.addColorStop(0, rgba(palette.colors[1], 0.18 * (0.4 + 0.6 * energy)));
        glow.addColorStop(1, rgba(palette.colors[1], 0));
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, w, h);

        // Each particle is drawn as a short comet tail along its orbit.
        ctx.globalCompositeOperation = "lighter";
        ctx.lineCap = "round";
        const tail = 0.12 + 0.25 * energy;
        for (const p of particles) {
          p.a += p.speed * step * 1.6;
          const r = m * 0.5 * p.r * (1 + 0.05 * Math.sin(t * 2 + p.wobble) + burst.current * 0.25);
          const ry = r * 0.92;
          const a0 = p.a - Math.sign(p.speed) * tail * (0.3 + Math.abs(p.speed) * 2);
          ctx.strokeStyle = rgba(palette.colors[p.color], 0.45 + 0.4 * energy);
          ctx.lineWidth = p.size * (0.7 + 0.5 * energy);
          ctx.beginPath();
          ctx.ellipse(cx, cy, r, ry, 0, Math.min(a0, p.a), Math.max(a0, p.a));
          ctx.stroke();
        }

        // Spinning "record" in the middle, with a progress ring.
        ctx.globalCompositeOperation = "source-over";
        const rr = m * 0.15;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(t * 0.6);
        ctx.beginPath();
        ctx.arc(0, 0, rr, 0, Math.PI * 2);
        ctx.closePath();
        ctx.fillStyle = "#0b0b0c";
        ctx.fill();
        if (art.current) {
          ctx.save();
          ctx.clip();
          ctx.drawImage(art.current, -rr, -rr, rr * 2, rr * 2);
          ctx.restore();
        }
        ctx.strokeStyle = "rgba(0,0,0,0.25)";
        for (let g = 0.45; g < 1; g += 0.11) {
          ctx.beginPath();
          ctx.arc(0, 0, rr * g, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(0, 0, rr * 0.07, 0, Math.PI * 2);
        ctx.fillStyle = rgba(palette.background);
        ctx.fill();
        ctx.restore();

        ctx.lineCap = "round";
        ctx.lineWidth = 3;
        ctx.strokeStyle = "rgba(255,255,255,0.12)";
        ctx.beginPath();
        ctx.arc(cx, cy, rr + 12, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = rgba(palette.colors[0], 0.95);
        ctx.beginPath();
        ctx.arc(cx, cy, rr + 12, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2);
        ctx.stroke();
      }

      function drawWaves() {
        ctx.globalCompositeOperation = "source-over";
        ctx.fillStyle = rgba(palette.background);
        ctx.fillRect(0, 0, w, h);
        ctx.globalCompositeOperation = "source-over";
        const layers = 5;
        for (let i = 0; i < layers; i++) {
          const c = palette.colors[i];
          const baseY = h * (0.38 + i * 0.1);
          const amp = h * (0.05 + 0.07 * energy) * (1 + burst.current * 0.8) * (1 - i * 0.08);
          const f1 = 1.4 + i * 0.35;
          const f2 = 3.1 + i * 0.5;
          ctx.beginPath();
          ctx.moveTo(0, h);
          for (let x = 0; x <= w + 8; x += 8) {
            const u = x / w;
            const y =
              baseY +
              Math.sin(u * Math.PI * f1 + t * (0.8 + i * 0.15) + i) * amp +
              Math.sin(u * Math.PI * f2 - t * (1.1 + i * 0.1)) * amp * 0.35;
            ctx.lineTo(x, y);
          }
          ctx.lineTo(w, h);
          ctx.closePath();
          const g = ctx.createLinearGradient(0, baseY - amp, 0, h);
          g.addColorStop(0, rgba(c, 0.62));
          g.addColorStop(0.55, rgba(mix(c, palette.background, 0.6), 0.35));
          g.addColorStop(1, rgba(palette.background, 0));
          ctx.fillStyle = g;
          ctx.fill();
        }
      }
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-hidden />;
}
