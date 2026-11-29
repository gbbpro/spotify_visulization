"use client";

import { useEffect, useRef } from "react";
import type { NowPlaying } from "./usePlayback";

type Handlers = {
  play: () => void;
  pause: () => void;
  next: () => void;
  previous: () => void;
  seek: (ms: number) => void;
};

/** A few seconds of silent 8-bit mono WAV. */
function silentWavUrl(seconds = 6, rate = 8000) {
  const n = seconds * rate;
  const buf = new ArrayBuffer(44 + n);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + n, true);
  str(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, rate, true);
  v.setUint32(28, rate, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  str(36, "data");
  v.setUint32(40, n, true);
  new Uint8Array(buf, 44).fill(128); // 128 = silence for 8-bit audio
  return URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
}

/**
 * Hooks the player up to the OS media controls: keyboard media keys,
 * headphone buttons, and the lock-screen / notification player.
 *
 * Browsers only route those controls to a page that is playing audio. When the
 * music is on another device, this page plays nothing, so a silent loop keeps
 * it eligible. The loop starts on the first click or key press.
 */
export function useMediaSession(
  track: NowPlaying | null,
  isPlaying: boolean,
  durationMs: number,
  getProgressMs: () => number,
  handlers: Handlers,
) {
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  });
  const hasTrack = !!track;

  // Action handlers (set once; they read the latest handlers through a ref).
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    const set = (action: MediaSessionAction, fn: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(action, fn);
      } catch {
        // Action not supported by this browser.
      }
    };
    set("play", () => handlersRef.current.play());
    set("pause", () => handlersRef.current.pause());
    set("nexttrack", () => handlersRef.current.next());
    set("previoustrack", () => handlersRef.current.previous());
    set("seekto", (d) => d.seekTime != null && handlersRef.current.seek(d.seekTime * 1000));
    return () => {
      for (const a of ["play", "pause", "nexttrack", "previoustrack", "seekto"] as const) set(a, null);
    };
  }, []);

  // Silent keep-alive audio while there's something to control.
  useEffect(() => {
    if (!hasTrack || !("mediaSession" in navigator)) return;
    const url = silentWavUrl();
    const audio = new Audio(url);
    audio.loop = true;
    audio.volume = 0.01;
    const tryPlay = () => {
      audio.play().then(removeListeners).catch(() => {});
    };
    const removeListeners = () => {
      window.removeEventListener("pointerdown", tryPlay);
      window.removeEventListener("keydown", tryPlay);
    };
    window.addEventListener("pointerdown", tryPlay);
    window.addEventListener("keydown", tryPlay);
    tryPlay();
    return () => {
      removeListeners();
      audio.pause();
      audio.removeAttribute("src");
      URL.revokeObjectURL(url);
    };
  }, [hasTrack]);

  // Track info and artwork.
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    navigator.mediaSession.metadata = track
      ? new MediaMetadata({
          title: track.name,
          artist: track.artists,
          album: track.album,
          artwork: track.imageUrl ? [{ src: track.imageUrl, sizes: "640x640", type: "image/jpeg" }] : [],
        })
      : null;
  }, [track]);

  // Play state and position (for the scrubber in the OS controls).
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    navigator.mediaSession.playbackState = track ? (isPlaying ? "playing" : "paused") : "none";
    if (track && durationMs > 0) {
      try {
        navigator.mediaSession.setPositionState({
          duration: durationMs / 1000,
          position: Math.min(durationMs, Math.max(0, getProgressMs())) / 1000,
          playbackRate: 1,
        });
      } catch {}
    }
  }, [track, isPlaying, durationMs, getProgressMs]);
}
