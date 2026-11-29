"use client";

let cached: { accessToken: string; expiresAt: number } | null = null;
let inflight: Promise<string> | null = null;

export class NotAuthenticatedError extends Error {}

/** Returns a valid access token, refreshing through /api/token when needed. */
export async function getAccessToken(): Promise<string> {
  if (cached && cached.expiresAt > Date.now() + 5_000) return cached.accessToken;
  if (inflight) return inflight;

  inflight = (async () => {
    try {
      const res = await fetch("/api/token", { cache: "no-store" });
      if (res.status === 401) throw new NotAuthenticatedError("Not signed in");
      if (!res.ok) throw new Error(`Token endpoint failed (${res.status})`);
      cached = await res.json();
      return cached!.accessToken;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

export class SpotifyApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Thin wrapper around the Spotify Web API. Returns null for empty bodies. */
export async function spotify<T = unknown>(
  path: string,
  init: RequestInit & { json?: unknown } = {},
): Promise<T | null> {
  const { json, ...rest } = init;
  const doFetch = async () => {
    const token = await getAccessToken();
    return fetch(`https://api.spotify.com/v1${path}`, {
      ...rest,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(json !== undefined ? { "Content-Type": "application/json" } : {}),
        ...rest.headers,
      },
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  };

  let res = await doFetch();
  if (res.status === 401) {
    cached = null; // token revoked or expired early, try once more
    res = await doFetch();
  }
  if (res.status === 204 || res.status === 202) return null;

  const text = await res.text();
  if (!res.ok) {
    let message = text;
    try {
      message = JSON.parse(text)?.error?.message ?? text;
    } catch {}
    throw new SpotifyApiError(res.status, message || `Spotify API error ${res.status}`);
  }
  // Player commands (next, previous, play, pause, seek...) can answer 200 with
  // an empty or non-JSON body, so only parse when it really is JSON.
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

// ---- Web API shapes we use ----

export type ApiImage = { url: string; width: number | null; height: number | null };

export type ApiTrack = {
  id: string;
  uri: string;
  name: string;
  duration_ms: number;
  artists: { name: string }[];
  album: { id: string; name: string; images: ApiImage[] };
};

export type ApiAlbum = {
  id: string;
  uri: string;
  name: string;
  album_type: string;
  release_date: string;
  total_tracks: number;
  artists: { name: string }[];
  images: ApiImage[];
};

export type ApiAlbumTrack = {
  id: string;
  uri: string;
  name: string;
  track_number: number;
  disc_number: number;
  duration_ms: number;
  artists: { name: string }[];
};

export type ApiQueue = {
  currently_playing: ApiTrack | null;
  /** Upcoming items; episodes and local files can appear with partial data. */
  queue: (ApiTrack | null)[];
};

export type ApiDevice = {
  id: string | null;
  is_active: boolean;
  name: string;
  type: string;
  volume_percent: number | null;
  supports_volume?: boolean;
};

export type ApiPlaybackState = {
  device: ApiDevice;
  is_playing: boolean;
  progress_ms: number | null;
  timestamp: number;
  shuffle_state: boolean;
  repeat_state: "off" | "track" | "context";
  currently_playing_type: string;
  item: ApiTrack | null;
};

/** Pick a reasonable-sized image (~640px when available). */
export function pickImage(images: { url: string; width?: number | null }[] | undefined) {
  if (!images?.length) return null;
  const sorted = [...images].sort((a, b) => (b.width ?? 0) - (a.width ?? 0));
  return sorted.find((i) => (i.width ?? 0) <= 700) ?? sorted[0];
}
