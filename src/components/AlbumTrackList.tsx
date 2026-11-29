"use client";

import { useEffect, useRef, useState } from "react";
import { type ApiAlbum, type ApiAlbumTrack, spotify } from "@/lib/spotify-client";
import { PlayIcon } from "./icons";

export type AlbumDetail = ApiAlbum & { tracks: { items: ApiAlbumTrack[] } };

export function formatTime(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

const albumCache = new Map<string, AlbumDetail>();

/** Loads an album with its track list (cached for the session). */
export function useAlbum(albumId: string | null) {
  const [state, setState] = useState<{ id: string | null; album: AlbumDetail | null; failed: boolean }>({
    id: null,
    album: null,
    failed: false,
  });

  useEffect(() => {
    if (!albumId || albumCache.has(albumId)) return;
    let cancelled = false;
    spotify<AlbumDetail>(`/albums/${encodeURIComponent(albumId)}`)
      .then((a) => {
        if (!a) throw new Error("empty");
        albumCache.set(albumId, a);
        if (!cancelled) setState({ id: albumId, album: a, failed: false });
      })
      .catch(() => !cancelled && setState({ id: albumId, album: null, failed: true }));
    return () => {
      cancelled = true;
    };
  }, [albumId]);

  const cached = albumId ? albumCache.get(albumId) : undefined;
  if (cached) return { album: cached, failed: false, loading: false };
  const mine = state.id === albumId;
  return { album: null, failed: mine && state.failed, loading: !!albumId && !(mine && state.failed) };
}

export function AlbumTrackList({
  album,
  currentTrackUri,
  onPlay,
  className = "max-h-[45vh]",
}: {
  album: AlbumDetail;
  currentTrackUri?: string | null;
  onPlay: (albumUri: string, trackUri: string) => void;
  className?: string;
}) {
  const listRef = useRef<HTMLOListElement>(null);
  // Bring the playing song into view when the list opens.
  useEffect(() => {
    listRef.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "center" });
  }, [album.id]);
  const items = album.tracks?.items ?? [];
  const multiDisc = items.some((t) => t.disc_number > 1);
  const albumArtists = album.artists.map((a) => a.name).join(", ");

  return (
    <ol ref={listRef} className={`overflow-y-auto ${className}`}>
      {items.map((t, i) => {
        const playing = t.uri === currentTrackUri;
        const newDisc = multiDisc && (i === 0 || items[i - 1].disc_number !== t.disc_number);
        const artists = t.artists.map((a) => a.name).join(", ");
        return (
          <li key={t.id ?? `${t.disc_number}-${t.track_number}`}>
            {newDisc && (
              <div className="px-2 pb-1 pt-2 text-[11px] uppercase tracking-wide text-white/45">Disc {t.disc_number}</div>
            )}
            <button
              onClick={() => onPlay(album.uri, t.uri)}
              className={`group flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-white/10 ${
                playing ? "bg-white/5" : ""
              }`}
              aria-current={playing ? "true" : undefined}
            >
              <span className={`w-5 text-right text-xs tabular-nums ${playing ? "text-[#1ed760]" : "text-white/45"}`}>
                <span className="group-hover:hidden">{playing ? "♪" : t.track_number}</span>
                <PlayIcon width={12} height={12} className="ml-auto hidden group-hover:block" />
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block truncate text-sm ${playing ? "text-[#1ed760]" : "text-white"}`}>{t.name}</span>
                {artists !== albumArtists && <span className="block truncate text-xs text-white/55">{artists}</span>}
              </span>
              <span className="text-xs tabular-nums text-white/45">{formatTime(t.duration_ms)}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
