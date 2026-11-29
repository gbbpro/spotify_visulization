"use client";

export type RGB = [number, number, number];

export type Palette = {
  /** Vivid colors for the visuals, most prominent first. */
  colors: RGB[];
  /** A deep tone from the art for the background. */
  background: RGB;
};

export const DEFAULT_PALETTE: Palette = {
  colors: [
    [30, 215, 96],
    [120, 80, 255],
    [255, 90, 140],
    [40, 180, 255],
    [255, 190, 60],
  ],
  background: [8, 10, 14],
};

function rgbToHsl([r, g, b]: RGB): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h / 6, s, l];
}

function hslToRgb(h: number, s: number, l: number): RGB {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const hue = (p: number, q: number, t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [hue(p, q, h + 1 / 3) * 255, hue(p, q, h) * 255, hue(p, q, h - 1 / 3) * 255];
}

/** Boost a color so it glows against a dark background. */
function vivid(c: RGB): RGB {
  const [h, s, l] = rgbToHsl(c);
  return hslToRgb(h, Math.min(1, Math.max(s, 0.25) * 1.25), Math.min(0.68, Math.max(0.5, l)));
}

function dist(a: RGB, b: RGB) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load album art"));
    img.src = src;
  });
}

/** Extracts a palette from album art via the same-origin /api/art proxy. */
export async function extractPalette(imageUrl: string): Promise<Palette> {
  const img = await loadImage(`/api/art?url=${encodeURIComponent(imageUrl)}`);
  const size = 48;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return DEFAULT_PALETTE;
  ctx.drawImage(img, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);

  // Bucket colors into a coarse 4-bit-per-channel histogram.
  const buckets = new Map<number, { sum: RGB; count: number }>();
  let darkest: RGB = [255, 255, 255];
  let darkestL = 1;
  for (let i = 0; i < data.length; i += 4) {
    const c: RGB = [data[i], data[i + 1], data[i + 2]];
    const key = ((c[0] >> 4) << 8) | ((c[1] >> 4) << 4) | (c[2] >> 4);
    const b = buckets.get(key) ?? { sum: [0, 0, 0] as RGB, count: 0 };
    b.sum[0] += c[0];
    b.sum[1] += c[1];
    b.sum[2] += c[2];
    b.count++;
    buckets.set(key, b);
    const [, s, l] = rgbToHsl(c);
    if (l > 0.04 && l < darkestL && s > 0.15) {
      darkestL = l;
      darkest = c;
    }
  }

  const candidates = [...buckets.values()]
    .map(({ sum, count }) => {
      const c: RGB = [sum[0] / count, sum[1] / count, sum[2] / count];
      const [, s, l] = rgbToHsl(c);
      // Favor common, saturated, mid-light colors.
      const score = count * (0.25 + s) * (1 - Math.abs(l - 0.5));
      return { c, score };
    })
    .sort((a, b) => b.score - a.score);

  const picked: RGB[] = [];
  for (const { c } of candidates) {
    const v = vivid(c);
    if (picked.every((p) => dist(p, v) > 60)) picked.push(v);
    if (picked.length === 5) break;
  }

  // Monochrome art: fill out with hue-shifted variants of what we found.
  const base = picked[0] ?? DEFAULT_PALETTE.colors[0];
  const [h, s, l] = rgbToHsl(base);
  let shift = 1;
  while (picked.length < 5) {
    picked.push(hslToRgb((h + shift * 0.08) % 1, Math.max(s, 0.45), l));
    shift++;
  }

  const [bh, bs] = rgbToHsl(darkestL < 1 ? darkest : base);
  return { colors: picked, background: hslToRgb(bh, Math.min(0.6, bs), 0.06) };
}

export function mix(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function rgba(c: RGB, a = 1) {
  return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
}
