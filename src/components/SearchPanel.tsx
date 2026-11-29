"use client";

import { useEffect, useRef, useState } from "react";
import { type ApiTrack, pickImage, spotify } from "@/lib/spotify-client";
import { CloseIcon, SearchIcon } from "./icons";

export default function SearchPanel({
  onPlay,
  onClose,
}: {
  onPlay: (uri: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ApiTrack[]>([]);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => inputRef.current?.focus(), []);
  const hasQuery = query.trim().length > 0;
  const shown = hasQuery ? results : [];

  useEffect(() => {
    const q = query.trim();
    if (!q) return;
    let cancelled = false;
    const id = setTimeout(async () => {
      setStatus("loading");
      try {
        const res = await spotify<{ tracks: { items: ApiTrack[] } }>(
          `/search?type=track&limit=10&q=${encodeURIComponent(q)}`,
        );
        if (!cancelled) {
          setResults(res?.tracks.items ?? []);
          setStatus("idle");
        }
      } catch {
        if (!cancelled) setStatus("error");
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, [query]);

  return (
    <div className="glass w-full max-w-md rounded-2xl p-3 shadow-2xl">
      <div className="flex items-center gap-2 rounded-xl bg-white/10 px-3">
        <SearchIcon className="shrink-0 text-white/60" width={18} height={18} />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && onClose()}
          placeholder="Search for a song"
          className="w-full bg-transparent py-2.5 text-sm text-white placeholder:text-white/50 focus:outline-none"
        />
        <button onClick={onClose} className="icon-btn -mr-1" aria-label="Close search">
          <CloseIcon width={18} height={18} />
        </button>
      </div>
      <ul className="mt-2 max-h-[50vh] overflow-y-auto">
        {hasQuery && status === "loading" && <li className="px-2 py-3 text-sm text-white/60">Searching…</li>}
        {hasQuery && status === "error" && (
          <li className="px-2 py-3 text-sm text-red-300">Search didn&apos;t work. Try again.</li>
        )}
        {shown.map((t) => (
          <li key={t.id}>
            <button
              onClick={() => {
                onPlay(t.uri);
                onClose();
              }}
              className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-white/10"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={pickImage(t.album.images.slice(-1))?.url ?? ""}
                alt=""
                className="h-10 w-10 rounded bg-white/10 object-cover"
              />
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-white">{t.name}</span>
                <span className="block truncate text-xs text-white/60">
                  {t.artists.map((a) => a.name).join(", ")}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
