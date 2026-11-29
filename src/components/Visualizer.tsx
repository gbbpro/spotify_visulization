"use client";

import { type RefObject, useEffect, useRef } from "react";
import { DEFAULT_PALETTE, type Palette, type RGB, extractPalette, mix, rgba } from "@/lib/palette";
import type { StyleSettings } from "@/lib/settings";
import { type AudioFeatures, SPECTRUM_BANDS } from "@/hooks/useMicAnalyser";

export type VisualizerMode = "aurora" | "orbit" | "waves" | "tunnel" | "kaleido" | "mosaic";

export const VISUALIZER_MODES: { id: VisualizerMode; label: string }[] = [
  { id: "aurora", label: "Aurora" },
  { id: "orbit", label: "Orbit" },
  { id: "waves", label: "Waves" },
  { id: "tunnel", label: "Tunnel" },
  { id: "kaleido", label: "Kaleido" },
  { id: "mosaic", label: "Mosaic" },
];

/** What the "density" slider changes in each style. */
export const DENSITY_LABEL: Record<VisualizerMode, string> = {
  aurora: "Color blobs",
  orbit: "Particles",
  waves: "Wave layers",
  tunnel: "Rings",
  kaleido: "Mirror segments",
  mosaic: "Tile count",
};

type Props = {
  mode: VisualizerMode;
  imageUrl: string | null;
  trackId: string | null;
  isPlaying: boolean;
  durationMs: number;
  getProgressMs: () => number;
  style: StyleSettings;
  /** Live microphone features; inactive when mic mode is off. */
  audio: RefObject<AudioFeatures>;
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

    const makeParticle = (): Particle => ({
      r: 0.18 + Math.random() ** 0.7 * 0.62,
      a: Math.random() * Math.PI * 2,
      speed: (0.05 + Math.random() * 0.25) * (Math.random() < 0.5 ? 1 : -1),
      size: 0.6 + Math.random() * 2.2,
      color: Math.floor(Math.random() * 5),
      wobble: Math.random() * Math.PI * 2,
    });
    const particles: Particle[] = Array.from({ length: 320 }, makeParticle);

    const palette = clonePalette(DEFAULT_PALETTE);
    let energy = 0.2;
    let kick = 0; // short pulse on each detected beat (mic mode)
    let seenBeats = 0;
    let t = 0;
    let last = performance.now();
    let lastMode: VisualizerMode | null = null;

    // Tunnel: rings at depths 0..1 (1 = far away), spawned at the far end.
    const rings = Array.from({ length: 28 }, (_, i) => ({ z: (i + 1) / 28, color: i % 5 }));
    let ringSpawn = 0;

    // Kaleido: the art mirrored into a 2x2 tile so it repeats seamlessly.
    let mirror: { src: string; pattern: CanvasPattern | null; size: number } = { src: "", pattern: null, size: 1 };
    const getMirrorPattern = (img: HTMLImageElement) => {
      if (mirror.src === img.src) return mirror;
      const size = 512;
      const c = document.createElement("canvas");
      c.width = size * 2;
      c.height = size * 2;
      const mc = c.getContext("2d")!;
      for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
        mc.setTransform(sx, 0, 0, sy, size, size);
        mc.drawImage(img, 0, 0, size, size);
      }
      mirror = { src: img.src, pattern: ctx.createPattern(c, "repeat"), size: size * 2 };
      return mirror;
    };

    // Mosaic: album art sampled down to one pixel per tile.
    const sampler = document.createElement("canvas");
    const samplerCtx = sampler.getContext("2d", { willReadFrequently: true })!;
    let tiles: { key: string; cols: number; rows: number; data: Uint8ClampedArray | null } = {
      key: "",
      cols: 0,
      rows: 0,
      data: null,
    };
    let raf = 0;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const { mode, isPlaying, durationMs, getProgressMs, style } = live.current;
      const audio = live.current.audio.current;
      const mic = !!audio?.active;
      const I = style.intensity;
      const density = style.density;

      // Ease palette, energy and the track-change burst.
      const k = 1 - Math.exp(-dt * 2.2);
      for (let i = 0; i < 5; i++) {
        palette.colors[i] = mix(palette.colors[i], target.current.colors[i], k);
      }
      palette.background = mix(palette.background, target.current.background, k);
      // With the mic on, loudness drives energy and beats fire short kicks.
      const energyTarget = mic ? Math.min(1.4, 0.2 + audio.level * 0.95) : isPlaying ? 1 : 0.12;
      energy += (energyTarget - energy) * (1 - Math.exp(-dt * (mic ? 9 : 1.5)));
      if (mic && audio.beats !== seenBeats) {
        seenBeats = audio.beats;
        kick = 1;
      }
      kick *= Math.exp(-dt * 6);
      burst.current *= Math.exp(-dt * 1.8);
      const pulse = kick * 0.6 * I; // beat pulse, scaled by intensity
      const bass = mic ? audio.bass : 0;
      const treble = mic ? audio.treble : 0;
      const band = (u: number) => (mic ? audio.spectrum[Math.min(SPECTRUM_BANDS - 1, Math.floor(u * SPECTRUM_BANDS))] : 0);

      const speed =
        style.speed * (reduceMotion.matches ? 0.3 : 1) * (0.15 + 0.85 * energy + burst.current * 1.5 + kick * 0.6);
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
      else if (mode === "waves") drawWaves();
      else if (mode === "tunnel") drawTunnel(dt * speed, progress);
      else if (mode === "kaleido") drawKaleido();
      else drawMosaic();

      function drawTunnel(step: number, prog: number) {
        const m = Math.max(w, h);
        // The vanishing point drifts a little so it feels like flying.
        const cx = w / 2 + Math.sin(t * 0.37) * w * 0.06;
        const cy = h / 2 + Math.cos(t * 0.29) * h * 0.06;
        ctx.globalCompositeOperation = "source-over";
        ctx.fillStyle = rgba(palette.background);
        ctx.fillRect(0, 0, w, h);
        const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, m * 0.25);
        core.addColorStop(0, rgba(palette.colors[2], Math.min(0.8, 0.25 * (0.3 + 0.7 * energy) * I + pulse * 0.3)));
        core.addColorStop(1, rgba(palette.colors[2], 0));
        ctx.fillStyle = core;
        ctx.fillRect(0, 0, w, h);

        const count = Math.round(28 * density);
        while (rings.length < count) rings.push({ z: Math.random(), color: ringSpawn++ % 5 });
        if (rings.length > count) rings.length = count;
        const advance = step * 0.32;
        for (const r of rings) {
          r.z -= advance * r.z; // perspective: rings speed up as they get close
          r.z -= advance * 0.04;
        }
        for (const r of rings) {
          if (r.z <= 0.02) {
            r.z += 1;
            r.color = ringSpawn++ % 5;
          }
        }
        rings.sort((a, b) => b.z - a.z);

        ctx.globalCompositeOperation = "lighter";
        const sides = 6;
        for (const r of rings) {
          const radius = (m * 0.07) / r.z;
          if (radius > m * 1.6) continue;
          const fade = Math.min(1, (1 - r.z) * 2.5) * Math.min(1, r.z * 12);
          const twist = t * 0.25 + r.z * 2.2 + prog * Math.PI;
          ctx.strokeStyle = rgba(palette.colors[r.color], Math.min(1, 0.75 * fade * (0.35 + 0.65 * energy) * (0.6 + 0.4 * I) + pulse * 0.3));
          ctx.lineWidth = Math.max(1, (2.4 / r.z) * (1 + burst.current + pulse * 1.5 + bass * 0.6 * I) * (0.6 + 0.4 * I));
          ctx.beginPath();
          for (let i = 0; i <= sides; i++) {
            const a = twist + (i / sides) * Math.PI * 2;
            const x = cx + Math.cos(a) * radius;
            const y = cy + Math.sin(a) * radius;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      }

      function drawKaleido() {
        const cx = w / 2;
        const cy = h / 2;
        const R = Math.hypot(w, h) / 2 + 2;
        const segments = Math.max(3, Math.round(10 * density));
        const half = Math.PI / segments;
        const img = art.current;
        ctx.globalCompositeOperation = "source-over";
        ctx.fillStyle = rgba(palette.background);
        ctx.fillRect(0, 0, w, h);

        const tileSize =
          Math.min(w, h) * (0.5 + 0.08 * Math.sin(t * 0.4) * I) * (1 + burst.current * 0.3 + pulse * 0.25 + bass * 0.15 * I);
        for (let i = 0; i < segments * 2; i++) {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(i * half + t * 0.05);
          if (i % 2) ctx.scale(1, -1); // mirror every other wedge
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(R * Math.cos(-half / 2 - 0.004), R * Math.sin(-half / 2 - 0.004));
          ctx.lineTo(R * Math.cos(half / 2 + 0.004), R * Math.sin(half / 2 + 0.004));
          ctx.closePath();
          ctx.clip();
          // Slide and turn the (endlessly repeating) art inside the wedge.
          const ox = Math.sin(t * 0.23) * tileSize * 0.6;
          const oy = Math.cos(t * 0.19) * tileSize * 0.6;
          const mp = img ? getMirrorPattern(img) : null;
          if (mp?.pattern) {
            const k = tileSize / mp.size;
            mp.pattern.setTransform(
              new DOMMatrix().rotate((t * 0.18 * 180) / Math.PI).translate(ox, oy).scale(k),
            );
            ctx.fillStyle = mp.pattern;
            ctx.fillRect(-R, -R, R * 2, R * 2);
          } else {
            for (let k = 0; k < 5; k++) {
              const gx = ox + Math.cos(t * 0.3 + k) * tileSize * 0.3;
              const gy = oy + Math.sin(t * 0.25 + k * 2) * tileSize * 0.3;
              const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, tileSize * 0.5);
              g.addColorStop(0, rgba(palette.colors[k], 0.9));
              g.addColorStop(1, rgba(palette.colors[k], 0));
              ctx.fillStyle = g;
              ctx.fillRect(-R, -R, R * 2, R * 2);
            }
          }
          ctx.restore();
        }

        // Dim when paused, soften the edges, and add a glowing core.
        const v = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.2, cx, cy, R);
        v.addColorStop(0, "rgba(0,0,0,0)");
        v.addColorStop(1, rgba(palette.background, 0.85));
        ctx.fillStyle = v;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = `rgba(0,0,0,${0.45 * (1 - energy)})`;
        ctx.fillRect(0, 0, w, h);
        ctx.globalCompositeOperation = "lighter";
        const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.min(w, h) * 0.18);
        glow.addColorStop(0, rgba(palette.colors[0], Math.min(0.9, 0.35 * energy * I + burst.current * 0.4 + pulse * 0.5)));
        glow.addColorStop(1, rgba(palette.colors[0], 0));
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, w, h);
      }

      function drawMosaic() {
        const cell = Math.max(10, Math.min(w, h) / (20 * density));
        const cols = Math.ceil(w / cell);
        const rows = Math.ceil(h / cell);
        const img = art.current;
        const key = `${img?.src ?? "none"}|${cols}x${rows}`;
        if (tiles.key !== key) {
          let data: Uint8ClampedArray | null = null;
          if (img) {
            // "Cover" crop the art to the grid's aspect ratio, one pixel per tile.
            sampler.width = cols;
            sampler.height = rows;
            const iw = img.naturalWidth;
            const ih = img.naturalHeight;
            const scale = Math.max(cols / iw, rows / ih);
            const sw = cols / scale;
            const sh = rows / scale;
            samplerCtx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, 0, 0, cols, rows);
            data = samplerCtx.getImageData(0, 0, cols, rows).data;
          }
          tiles = { key, cols, rows, data };
        }

        ctx.globalCompositeOperation = "source-over";
        ctx.fillStyle = rgba(palette.background);
        ctx.fillRect(0, 0, w, h);
        const ox = (w - cols * cell) / 2;
        const oy = (h - rows * cell) / 2;
        const ccx = cols / 2;
        const ccy = rows / 2;
        const rippleR = (1 - burst.current) * Math.hypot(ccx, ccy) * 1.2;
        for (let y = 0; y < rows; y++) {
          for (let x = 0; x < cols; x++) {
            const d = Math.hypot(x - ccx, y - ccy);
            // Two overlapping waves roll out from the middle; a ring sweeps outward on track change.
            const wave = Math.sin(d * 0.55 - t * 2.4) * 0.5 + Math.sin((x + y) * 0.25 + t * 1.3) * 0.25;
            const hit = burst.current > 0.02 ? Math.max(0, 1 - Math.abs(d - rippleR) / 2.5) * burst.current : 0;
            // In mic mode each column also follows its slice of the spectrum.
            const spec = mic ? band(x / cols) * 0.45 * I : 0;
            const size =
              cell * Math.min(0.98, Math.max(0.08, 0.5 + (0.12 + 0.3 * energy) * wave * I + 0.3 * energy + hit * 0.5 + spec + pulse * 0.15));
            let c: RGB;
            if (tiles.data) {
              const i = (y * cols + x) * 4;
              c = [tiles.data[i], tiles.data[i + 1], tiles.data[i + 2]];
            } else {
              c = mix(palette.colors[(x + y) % 5], palette.colors[(x * 3 + y) % 5], 0.5);
            }
            const lift = 0.55 + 0.45 * energy + 0.25 * wave * energy + hit;
            ctx.fillStyle = rgba(c, Math.min(1, lift));
            const px = ox + x * cell + (cell - size) / 2;
            const py = oy + y * cell + (cell - size) / 2;
            ctx.beginPath();
            ctx.roundRect(px, py, size, size, size * 0.22);
            ctx.fill();
          }
        }
      }

      function drawAurora() {
        const lw = low.width;
        const lh = low.height;
        lowCtx.globalCompositeOperation = "source-over";
        lowCtx.fillStyle = rgba(palette.background);
        lowCtx.fillRect(0, 0, lw, lh);
        lowCtx.globalCompositeOperation = "lighter";
        const m = Math.max(lw, lh);
        const blobs = Math.max(2, Math.round(6 * density));
        for (let i = 0; i < blobs; i++) {
          const c = palette.colors[i % 5];
          const x = lw * (0.5 + 0.38 * Math.sin(t * (0.21 + i * 0.07) + i * 1.7));
          const y = lh * (0.5 + 0.36 * Math.cos(t * (0.17 + i * 0.05) + i * 2.3));
          const r =
            m * (0.32 + 0.12 * Math.sin(t * 0.9 + i) * I) * (1 + burst.current * 0.4 + pulse * 0.35 + bass * 0.3 * I) * Math.sqrt(6 / blobs);
          const g = lowCtx.createRadialGradient(x, y, 0, x, y, r);
          g.addColorStop(0, rgba(c, Math.min(0.9, 0.5 * (0.45 + 0.55 * energy) * (0.55 + 0.45 * I))));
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

        const count = Math.round(320 * density);
        while (particles.length < count) particles.push(makeParticle());
        if (particles.length > count) particles.length = count;

        // Each particle is drawn as a short comet tail along its orbit.
        ctx.globalCompositeOperation = "lighter";
        ctx.lineCap = "round";
        const tail = 0.12 + 0.25 * energy;
        for (const p of particles) {
          p.a += p.speed * step * 1.6;
          const r =
            m * 0.5 * p.r * (1 + 0.05 * I * Math.sin(t * 2 + p.wobble) + burst.current * 0.25 + pulse * 0.12 + treble * 0.08 * I * Math.sin(p.wobble * 3 + t * 6));
          const ry = r * 0.92;
          const a0 = p.a - Math.sign(p.speed) * tail * (0.3 + Math.abs(p.speed) * 2);
          ctx.strokeStyle = rgba(palette.colors[p.color], Math.min(1, (0.45 + 0.4 * energy) * (0.7 + 0.3 * I)));
          ctx.lineWidth = p.size * (0.7 + 0.5 * energy) * (0.7 + 0.3 * I) * (1 + pulse * 0.6);
          ctx.beginPath();
          ctx.ellipse(cx, cy, r, ry, 0, Math.min(a0, p.a), Math.max(a0, p.a));
          ctx.stroke();
        }

        // Spinning "record" in the middle, with a progress ring.
        ctx.globalCompositeOperation = "source-over";
        const rr = m * 0.15 * (1 + pulse * 0.06);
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
        const layers = Math.max(2, Math.round(5 * density));
        const gap = 0.5 / layers;
        for (let i = 0; i < layers; i++) {
          const c = palette.colors[i % 5];
          const baseY = h * (0.38 + i * gap);
          // In mic mode each layer rides its own slice of the spectrum (low layers = bass).
          const bandLevel = band(1 - (i + 0.5) / layers);
          const amp =
            h * (0.05 + 0.07 * energy) * I * (1 + burst.current * 0.8 + pulse * 0.5 + bandLevel * 0.9) * Math.max(0.4, 1 - i * (0.4 / layers));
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
