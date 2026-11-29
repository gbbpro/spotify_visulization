"use client";

import { useEffect, useState } from "react";
import type { NowPlaying } from "@/hooks/usePlayback";
import { type ApiQueue, type ApiTrack, pickImage, spotify } from "@/lib/spotify-client";
import { AlbumTrackList, formatTime, useAlbum } from "./AlbumTrackList";
import { CloseIcon, PlayIcon } from "./icons";

export type NowPlayingTab = "queue" | "album";

const QUEUE_REFRESH_MS = 10_000;

export default function NowPlayingPanel({
  tab,
  onTab,
  track,
  queueVersion,
  onSkipTo,
  onPlayAlbum,
  onClose,
}: {
  tab: NowPlayingTab;
  onTab: (t: NowPlayingTab) => void;
  track: NowPlaying | null;
  queueVersion: number;
  onSkipTo: (count: number) => void;
  onPlayAlbum: (albumUri: string, startAtTrackUri?: string) => void;
  onClose: () => void;
}) {
  return (
    <div className="glass flex max-h-[min(70dvh,560px)] w-[min(24rem,calc(100vw-1.5rem))] flex-col rounded-2xl p-2 shadow-2xl">
      <div className="flex items-center justify-between px-1 pb-1">
        <div className="flex gap-1" role="tablist" aria-label="Now playing">
          {(
            [
              ["queue", "Up next"],
              ["album", "Album"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              onClick={() => onTab(id)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                tab === id ? "bg-white text-black" : "text-white/70 hover:bg-white/10 hover:text-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <button onClick={onClose} className="icon-btn -mr-1" aria-label="Close">
          <CloseIcon width={18} height={18} />
        </button>
      </div>

      {tab === "queue" ? (
        <UpNext trackId={track?.id ?? null} queueVersion={queueVersion} onSkipTo={onSkipTo} />
      ) : (
        <CurrentAlbum track={track} onPlayAlbum={onPlayAlbum} />
      )}
    </div>
  );
}

function TrackRow({ t, onClick, now }: { t: ApiTrack; onClick?: () => void; now?: boolean }) {
  const img = pickImage(t.album?.images?.slice(-1))?.url;
  const body = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={img ?? ""} alt="" className="h-9 w-9 shrink-0 rounded bg-white/10 object-cover" />
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-sm ${now ? "text-[#1ed760]" : "text-white"}`}>{t.name}</span>
        <span className="block truncate text-xs text-white/55">{t.artists?.map((a) => a.name).join(", ")}</span>
      </span>
      <span className="text-xs tabular-nums text-white/45">{t.duration_ms ? formatTime(t.duration_ms) : ""}</span>
    </>
  );
  if (!onClick) return <div className="flex items-center gap-3 rounded-lg px-2 py-1.5">{body}</div>;
  return (
    <button
      onClick={onClick}
      className="group flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-white/10"
      title="Skip to this song"
    >
      {body}
    </button>
  );
}

function UpNext({
  trackId,
  queueVersion,
  onSkipTo,
}: {
  trackId: string | null;
  queueVersion: number;
  onSkipTo: (count: number) => void;
}) {
  const [queue, setQueue] = useState<ApiQueue | null>(null);
  const [failed, setFailed] = useState(false);

  // Refetch when the song changes, when this app edits the queue, and every
  // few seconds (the queue can also change from other Spotify apps).
  useEffect(() => {
    let cancelled = false;
    const load = () =>
      spotify<ApiQueue>("/me/player/queue")
        .then((q) => {
          if (cancelled) return;
          setQueue(q);
          setFailed(false);
        })
        .catch(() => !cancelled && setFailed(true));
    load();
    const id = setInterval(load, QUEUE_REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [trackId, queueVersion]);

  const upcoming = (queue?.queue ?? []).filter((t): t is ApiTrack => !!t && !!t.name);

  return (
    <div className="min-h-0 overflow-y-auto">
      {failed && !queue && <p className="px-2 py-4 text-sm text-red-300">Couldn&apos;t load the queue.</p>}
      {!queue && !failed && <p className="px-2 py-4 text-sm text-white/60">Loading…</p>}
      {queue && (
        <>
          {queue.currently_playing && (
            <>
              <h3 className="px-2 pb-1 pt-2 text-[11px] uppercase tracking-wide text-white/45">Now playing</h3>
              <TrackRow t={queue.currently_playing} now />
            </>
          )}
          <h3 className="px-2 pb-1 pt-3 text-[11px] uppercase tracking-wide text-white/45">Next up</h3>
          {upcoming.length === 0 ? (
            <p className="px-2 py-2 text-sm text-white/60">
              Nothing queued. Use the <span className="text-white">+</span> next to a song in search to add one.
            </p>
          ) : (
            <ol>
              {upcoming.map((t, i) => (
                <li key={`${t.uri}-${i}`}>
                  <TrackRow t={t} onClick={() => onSkipTo(i + 1)} />
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </div>
  );
}

function CurrentAlbum({
  track,
  onPlayAlbum,
}: {
  track: NowPlaying | null;
  onPlayAlbum: (albumUri: string, startAtTrackUri?: string) => void;
}) {
  const { album, failed, loading } = useAlbum(track?.albumId ?? null);

  if (!track?.albumId) return <p className="px-2 py-4 text-sm text-white/60">Play a song to see its album here.</p>;
  if (failed) return <p className="px-2 py-4 text-sm text-red-300">Couldn&apos;t load this album.</p>;
  if (loading || !album) return <p className="px-2 py-4 text-sm text-white/60">Loading album…</p>;

  return (
    <div className="flex min-h-0 flex-col">
      <div className="flex items-center gap-3 px-2 pb-2 pt-1">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={pickImage(album.images)?.url ?? ""} alt="" className="h-14 w-14 shrink-0 rounded-md bg-white/10 object-cover" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-white">{album.name}</div>
          <div className="truncate text-xs text-white/60">
            {album.artists.map((a) => a.name).join(", ")} · {album.release_date?.slice(0, 4)} · {album.total_tracks} songs
          </div>
        </div>
        <button
          onClick={() => onPlayAlbum(album.uri)}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#1ed760] text-black transition hover:scale-105"
          aria-label="Play album from the start"
          title="Play album from the start"
        >
          <PlayIcon width={16} height={16} />
        </button>
      </div>
      <AlbumTrackList album={album} currentTrackUri={track.uri} onPlay={onPlayAlbum} className="min-h-0" />
    </div>
  );
}
