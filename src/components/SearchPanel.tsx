"use client";

import { useEffect, useRef, useState } from "react";
import {
  type ApiAlbum,
  type ApiAlbumTrack,
  type ApiTrack,
  pickImage,
  spotify,
} from "@/lib/spotify-client";
import { CloseIcon, PlayIcon, SearchIcon } from "./icons";

type Tab = "track" | "album";

type AlbumDetail = ApiAlbum & { tracks: { items: ApiAlbumTrack[] } };

function formatTime(ms: number) {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function smallest(images: { url: string; width?: number | null }[]) {
  return pickImage(images.slice(-1))?.url ?? "";
}

export default function SearchPanel({
  onPlayTrack,
  onPlayAlbum,
  onClose,
  initialAlbumId,
  currentTrackUri,
}: {
  onPlayTrack: (uri: string) => void;
  onPlayAlbum: (albumUri: string, startAtTrackUri?: string) => void;
  onClose: () => void;
  /** Open straight into this album (e.g. the one that's playing). */
  initialAlbumId?: string | null;
  currentTrackUri?: string | null;
}) {
  const [tab, setTab] = useState<Tab>("track");
  const [query, setQuery] = useState("");
  const [tracks, setTracks] = useState<ApiTrack[]>([]);
  const [albums, setAlbums] = useState<ApiAlbum[]>([]);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [openAlbumId, setOpenAlbumId] = useState<string | null>(initialAlbumId ?? null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!initialAlbumId) inputRef.current?.focus();
  }, [initialAlbumId]);

  const hasQuery = query.trim().length > 0;

  useEffect(() => {
    const q = query.trim();
    if (!q) return;
    let cancelled = false;
    const id = setTimeout(async () => {
      setStatus("loading");
      try {
        const res = await spotify<{
          tracks?: { items: ApiTrack[] };
          albums?: { items: ApiAlbum[] };
        }>(`/search?type=${tab}&limit=10&q=${encodeURIComponent(q)}`);
        if (cancelled) return;
        if (tab === "track") setTracks(res?.tracks?.items ?? []);
        else setAlbums((res?.albums?.items ?? []).filter(Boolean));
        setStatus("idle");
      } catch {
        if (!cancelled) setStatus("error");
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, [query, tab]);

  if (openAlbumId) {
    return (
      <AlbumView
        albumId={openAlbumId}
        currentTrackUri={currentTrackUri}
        onBack={() => {
          setOpenAlbumId(null);
          setTimeout(() => inputRef.current?.focus(), 0);
        }}
        onClose={onClose}
        onPlay={(albumUri, trackUri) => {
          onPlayAlbum(albumUri, trackUri);
          onClose();
        }}
      />
    );
  }

  const shownTracks = hasQuery && tab === "track" ? tracks : [];
  const shownAlbums = hasQuery && tab === "album" ? albums : [];

  return (
    <div className="glass w-full max-w-md rounded-2xl p-3 shadow-2xl">
      <div className="flex items-center gap-2 rounded-xl bg-white/10 px-3">
        <SearchIcon className="shrink-0 text-white/60" width={18} height={18} />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && onClose()}
          placeholder={tab === "track" ? "Search for a song" : "Search for an album"}
          className="w-full bg-transparent py-2.5 text-sm text-white placeholder:text-white/50 focus:outline-none"
        />
        <button onClick={onClose} className="icon-btn -mr-1" aria-label="Close search">
          <CloseIcon width={18} height={18} />
        </button>
      </div>

      <div className="mt-2 flex gap-1" role="tablist" aria-label="Search for">
        {(
          [
            ["track", "Songs"],
            ["album", "Albums"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => {
              setTab(id);
              inputRef.current?.focus();
            }}
            className={`rounded-full px-3 py-1 text-xs font-medium transition ${
              tab === id ? "bg-white text-black" : "text-white/70 hover:bg-white/10 hover:text-white"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <ul className="mt-2 max-h-[50vh] overflow-y-auto">
        {hasQuery && status === "loading" && <li className="px-2 py-3 text-sm text-white/60">Searching…</li>}
        {hasQuery && status === "error" && (
          <li className="px-2 py-3 text-sm text-red-300">Search didn&apos;t work. Try again.</li>
        )}

        {shownTracks.map((t) => (
          <li key={t.id}>
            <button
              onClick={() => {
                onPlayTrack(t.uri);
                onClose();
              }}
              className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-white/10"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={smallest(t.album.images)} alt="" className="h-10 w-10 rounded bg-white/10 object-cover" />
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-white">{t.name}</span>
                <span className="block truncate text-xs text-white/60">
                  {t.artists.map((a) => a.name).join(", ")}
                </span>
              </span>
            </button>
          </li>
        ))}

        {shownAlbums.map((a) => (
          <li key={a.id} className="group flex items-center rounded-lg hover:bg-white/10">
            <button
              onClick={() => setOpenAlbumId(a.id)}
              className="flex min-w-0 flex-1 items-center gap-3 px-2 py-2 text-left"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={smallest(a.images)} alt="" className="h-12 w-12 rounded bg-white/10 object-cover" />
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-white">{a.name}</span>
                <span className="block truncate text-xs text-white/60">
                  {a.artists.map((x) => x.name).join(", ")} · {a.release_date?.slice(0, 4)}
                </span>
              </span>
            </button>
            <button
              onClick={() => {
                onPlayAlbum(a.uri);
                onClose();
              }}
              className="mr-2 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#1ed760] text-black opacity-0 transition group-hover:opacity-100 focus-visible:opacity-100"
              aria-label={`Play ${a.name}`}
            >
              <PlayIcon width={16} height={16} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function AlbumView({
  albumId,
  currentTrackUri,
  onBack,
  onClose,
  onPlay,
}: {
  albumId: string;
  currentTrackUri?: string | null;
  onBack: () => void;
  onClose: () => void;
  onPlay: (albumUri: string, trackUri?: string) => void;
}) {
  const [album, setAlbum] = useState<AlbumDetail | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    spotify<AlbumDetail>(`/albums/${encodeURIComponent(albumId)}`)
      .then((a) => !cancelled && setAlbum(a))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [albumId]);

  const items = album?.tracks?.items ?? [];
  const multiDisc = items.some((t) => t.disc_number > 1);

  return (
    <div
      className="glass w-full max-w-md rounded-2xl p-3 shadow-2xl"
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <div className="flex items-center justify-between">
        <button onClick={onBack} className="rounded-full px-2 py-1 text-xs text-white/70 hover:bg-white/10 hover:text-white">
          ← Search
        </button>
        <button onClick={onClose} className="icon-btn" aria-label="Close">
          <CloseIcon width={18} height={18} />
        </button>
      </div>

      {failed && <p className="px-2 py-4 text-sm text-red-300">Couldn&apos;t load this album.</p>}
      {!album && !failed && <p className="px-2 py-4 text-sm text-white/60">Loading album…</p>}

      {album && (
        <>
          <div className="mt-1 flex items-center gap-4 px-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={pickImage(album.images)?.url ?? ""}
              alt=""
              className="h-24 w-24 shrink-0 rounded-lg bg-white/10 object-cover shadow-xl"
            />
            <div className="min-w-0">
              <div className="text-[11px] uppercase tracking-wide text-white/50">{album.album_type}</div>
              <div className="line-clamp-2 text-base font-semibold leading-tight text-white">{album.name}</div>
              <div className="mt-0.5 truncate text-xs text-white/65">
                {album.artists.map((a) => a.name).join(", ")} · {album.release_date?.slice(0, 4)} ·{" "}
                {album.total_tracks} songs
              </div>
              <button className="btn-primary mt-3 inline-flex items-center gap-1.5 !px-4 !py-1.5" onClick={() => onPlay(album.uri)}>
                <PlayIcon width={14} height={14} /> Play album
              </button>
            </div>
          </div>

          <ol className="mt-3 max-h-[45vh] overflow-y-auto">
            {items.map((t, i) => {
              const playing = t.uri === currentTrackUri;
              const newDisc = multiDisc && (i === 0 || items[i - 1].disc_number !== t.disc_number);
              return (
                <li key={t.id ?? `${t.disc_number}-${t.track_number}`}>
                  {newDisc && (
                    <div className="px-2 pb-1 pt-2 text-[11px] uppercase tracking-wide text-white/45">
                      Disc {t.disc_number}
                    </div>
                  )}
                  <button
                    onClick={() => onPlay(album.uri, t.uri)}
                    className="group flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-white/10"
                  >
                    <span className={`w-5 text-right text-xs tabular-nums ${playing ? "text-[#1ed760]" : "text-white/45"}`}>
                      <span className="group-hover:hidden">{playing ? "♪" : t.track_number}</span>
                      <PlayIcon width={12} height={12} className="ml-auto hidden group-hover:block" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-sm ${playing ? "text-[#1ed760]" : "text-white"}`}>{t.name}</span>
                      {t.artists.map((a) => a.name).join(", ") !== album.artists.map((a) => a.name).join(", ") && (
                        <span className="block truncate text-xs text-white/55">
                          {t.artists.map((a) => a.name).join(", ")}
                        </span>
                      )}
                    </span>
                    <span className="text-xs tabular-nums text-white/45">{formatTime(t.duration_ms)}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </div>
  );
}
