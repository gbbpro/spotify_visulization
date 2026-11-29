"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { usePlayback } from "@/hooks/usePlayback";
import { useMicAnalyser } from "@/hooks/useMicAnalyser";
import { useWakeLock } from "@/hooks/useWakeLock";
import { useMediaSession } from "@/hooks/useMediaSession";
import { updateSettings, useSettings } from "@/lib/settings";
import Visualizer, { VISUALIZER_MODES, type VisualizerMode } from "./Visualizer";
import SearchPanel from "./SearchPanel";
import SettingsPanel from "./SettingsPanel";
import NowPlayingPanel, { type NowPlayingTab } from "./NowPlayingPanel";
import {
  DevicesIcon,
  ExpandIcon,
  MicIcon,
  QueueIcon,
  ShuffleIcon,
  SlidersIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PrevIcon,
  SearchIcon,
  VolumeIcon,
} from "./icons";

const MODE_KEY = "sv-mode";
const IDLE_MS = 3500;

function formatTime(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// The chosen visualizer style is remembered per browser.
const modeListeners = new Set<() => void>();
let memoryMode: VisualizerMode = "aurora";
function readMode(): VisualizerMode {
  try {
    const m = localStorage.getItem(MODE_KEY);
    if (m && VISUALIZER_MODES.some((x) => x.id === m)) return m as VisualizerMode;
  } catch {}
  return memoryMode;
}
function writeMode(m: VisualizerMode) {
  memoryMode = m;
  try {
    localStorage.setItem(MODE_KEY, m);
  } catch {}
  modeListeners.forEach((l) => l());
}
function subscribeMode(l: () => void) {
  modeListeners.add(l);
  return () => modeListeners.delete(l);
}

export default function Player() {
  const router = useRouter();
  const pb = usePlayback({ onSignedOut: () => router.refresh() });
  const mode = useSyncExternalStore(subscribeMode, readMode, () => "aurora" as VisualizerMode);
  const setMode = writeMode;
  const [showSearch, setShowSearch] = useState(false);
  const [showDevices, setShowDevices] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [nowPlayingTab, setNowPlayingTab] = useState<NowPlayingTab | null>(null);
  const settings = useSettings();
  const mic = useMicAnalyser(settings.mic, settings.micSensitivity);
  const micOn = mic.status === "on";
  const [idle, setIdle] = useState(false);
  const [, setTick] = useState(0);
  const [scrub, setScrub] = useState<number | null>(null);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Re-render twice a second so the progress bar moves.
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 500);
    return () => clearInterval(id);
  }, []);

  // Fade the controls out after a few seconds without input while playing.
  const wake = useCallback(() => {
    setIdle(false);
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => setIdle(true), IDLE_MS);
  }, []);
  useEffect(() => {
    idleTimer.current = setTimeout(() => setIdle(true), IDLE_MS);
    return () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
    };
  }, [wake]);
  const hideUi = idle && (pb.isPlaying || micOn) && !showSearch && !showDevices && !showSettings && !nowPlayingTab;

  useWakeLock(settings.keepAwake && (pb.isPlaying || micOn));

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen?.().catch(() => {});
  }, []);

  // Keyboard shortcuts.
  const { togglePlay, next, previous } = pb;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") return;
      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "ArrowRight" && e.shiftKey) next();
      else if (e.key === "ArrowLeft" && e.shiftKey) previous();
      else if (e.key === "f") toggleFullscreen();
      else if (e.key === "v") {
        const i = VISUALIZER_MODES.findIndex((m) => m.id === mode);
        setMode(VISUALIZER_MODES[(i + 1) % VISUALIZER_MODES.length].id);
      } else if (e.key === "Escape") {
        setShowSettings(false);
        setNowPlayingTab(null);
        setShowDevices(false);
        setShowSearch(false);
      } else if (e.key === "/") {
        e.preventDefault();
        setShowSearch(true);
      } else return;
      wake();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, next, previous, setMode, toggleFullscreen, togglePlay, wake]);

  const duration = pb.track?.durationMs ?? 0;

  // Keyboard media keys, headphone buttons and the lock-screen player.
  useMediaSession(pb.track, pb.isPlaying, duration, pb.getProgressMs, {
    play: () => !pb.isPlaying && pb.togglePlay(),
    pause: () => pb.isPlaying && pb.togglePlay(),
    next: pb.next,
    previous: pb.previous,
    seek: pb.seek,
  });
  const progress = scrub ?? Math.min(duration, pb.getProgressMs());
  const volume = pb.device?.volume_percent ?? null;

  const openDevices = () => {
    setNowPlayingTab(null);
    setShowDevices((v) => !v);
    pb.refreshDevices();
  };

  return (
    <main
      className={`relative h-dvh w-full overflow-hidden bg-black text-white ${hideUi ? "cursor-none" : ""}`}
      onPointerMove={wake}
      onPointerDown={wake}
    >
      <Visualizer
        mode={mode}
        imageUrl={pb.track?.imageUrl ?? null}
        trackId={pb.track?.id ?? null}
        isPlaying={pb.isPlaying}
        durationMs={duration}
        getProgressMs={pb.getProgressMs}
        style={settings.styles[mode]}
        audio={mic.features}
      />

      <div className={`ui-layer ${hideUi ? "opacity-0" : "opacity-100"}`}>
        {/* Top bar */}
        <header className="app-header pointer-events-auto absolute flex items-center justify-between gap-3 p-4 sm:p-5">
          <div className="flex items-center gap-2 text-sm font-semibold tracking-tight text-white/90">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#1ed760] shadow-[0_0_12px_#1ed760]" />
            Visualizer
          </div>
          <div className="flex items-center gap-2">
            <select
              className="glass rounded-full px-3 py-2 text-xs text-white focus:outline-none lg:hidden"
              value={mode}
              onChange={(e) => setMode(e.target.value as VisualizerMode)}
              aria-label="Visualizer style"
            >
              {VISUALIZER_MODES.map((m) => (
                <option key={m.id} value={m.id} className="bg-neutral-900">
                  {m.label}
                </option>
              ))}
            </select>
            <div className="glass hidden rounded-full p-1 lg:flex" role="tablist" aria-label="Visualizer style">
              {VISUALIZER_MODES.map((m) => (
                <button
                  key={m.id}
                  role="tab"
                  aria-selected={mode === m.id}
                  onClick={() => setMode(m.id)}
                  className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                    mode === m.id ? "bg-white text-black" : "text-white/75 hover:text-white"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <button
              className={`icon-btn glass ${settings.mic ? "!text-[#1ed760]" : ""}`}
              onClick={() => updateSettings({ mic: !settings.mic })}
              aria-label={settings.mic ? "Turn off microphone mode" : "Turn on microphone mode"}
              aria-pressed={settings.mic}
              title={settings.mic ? "Microphone mode on" : "React to microphone"}
            >
              <MicIcon width={18} height={18} />
            </button>
            <button
              className={`icon-btn glass ${showSettings ? "!bg-white !text-black" : ""}`}
              onClick={() => {
                setShowSettings((v) => !v);
                setShowSearch(false);
              }}
              aria-label="Visualizer settings"
              aria-expanded={showSettings}
            >
              <SlidersIcon width={18} height={18} />
            </button>
            <button className="icon-btn glass" onClick={() => { setShowSearch(true); setShowSettings(false); }} aria-label="Search (/)">
              <SearchIcon width={18} height={18} />
            </button>
            <button className="icon-btn glass hidden sm:grid" onClick={toggleFullscreen} aria-label="Fullscreen (f)">
              <ExpandIcon width={18} height={18} />
            </button>
            <form action="/api/logout" method="post">
              <button className="glass rounded-full px-3 py-2 text-xs text-white/75 hover:text-white">
                Sign out
              </button>
            </form>
          </div>
        </header>

        {showSettings && (
          <div className="pointer-events-auto absolute right-4 top-20 sm:right-5">
            <SettingsPanel
              mode={mode}
              micStatus={mic.status}
              micMessage={mic.message}
              micFeatures={mic.features}
              onClose={() => setShowSettings(false)}
            />
          </div>
        )}

        {/* Mic problems are shown even when settings are closed. */}
        {!showSettings && mic.message && (
          <div className="pointer-events-auto absolute inset-x-0 top-20 flex justify-center px-4">
            <button
              className="glass max-w-md rounded-xl px-4 py-2 text-sm text-red-200"
              onClick={() => updateSettings({ mic: false })}
              title="Turn off microphone mode"
            >
              {mic.message}
            </button>
          </div>
        )}

        {showSearch && (
          <div className="pointer-events-auto absolute inset-x-0 top-20 flex justify-center px-4">
            <SearchPanel
              currentTrackUri={pb.track?.uri ?? null}
              onPlayTrack={pb.playUri}
              onQueueTrack={pb.addToQueue}
              onPlayAlbum={pb.playContext}
              onClose={() => {
                setShowSearch(false);
                      }}
            />
          </div>
        )}

        {/* Empty state */}
        {pb.loaded && !pb.track && !showSearch && (
          <div className="pointer-events-auto absolute inset-0 flex items-center justify-center p-6">
            <div className="glass max-w-sm rounded-2xl p-6 text-center">
              <h2 className="text-lg font-semibold">Nothing playing yet</h2>
              <p className="mt-2 text-sm text-white/70">
                Search for a song, start something in any Spotify app, or play right here in the browser.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <button className="btn-primary" onClick={() => setShowSearch(true)}>
                  Search
                </button>
                {pb.sdkStatus === "ready" && pb.sdkDeviceId && !pb.isLocal && (
                  <button className="btn-secondary" onClick={() => pb.transferTo(pb.sdkDeviceId!, true)}>
                    Play in this browser
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Notices */}
        <div className="pointer-events-auto absolute inset-x-0 bottom-36 flex flex-col items-center gap-2 px-4 sm:bottom-32">
          {pb.error && (
            <button
              onClick={pb.clearError}
              className="glass max-w-lg rounded-xl px-4 py-2 text-sm text-red-200"
              title="Dismiss"
            >
              {pb.error}
            </button>
          )}
          {pb.sdkMessage && !pb.track && (
            <p className="glass max-w-lg rounded-xl px-4 py-2 text-center text-xs text-white/70">{pb.sdkMessage}</p>
          )}
        </div>

        {/* Bottom controls */}
        <footer className="app-footer pointer-events-auto absolute inset-x-0 bottom-0 p-3 sm:p-5">
          <div className="glass mx-auto grid max-w-5xl grid-cols-1 items-center gap-3 rounded-2xl p-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:gap-6 sm:p-4">
            {/* Track info */}
            <div className="flex min-w-0 items-center gap-3">
              {pb.track?.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={pb.track.imageUrl} alt="" className="h-12 w-12 shrink-0 rounded-md object-cover shadow-lg" />
              ) : (
                <div className="h-12 w-12 shrink-0 rounded-md bg-white/10" />
              )}
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold">{pb.track?.name ?? "—"}</div>
                <div className="truncate text-xs text-white/65">
                  {pb.track?.artists ?? ""}
                  {pb.track?.albumId && (
                    <>
                      {" · "}
                      <button
                        className="hover:text-white hover:underline"
                        onClick={() => {
                          setShowDevices(false);
                          setNowPlayingTab((t) => (t === "album" ? null : "album"));
                        }}
                        title="Show album tracks"
                      >
                        {pb.track.album}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Transport + progress */}
            <div className="flex w-full flex-col items-center gap-2 sm:w-[min(42vw,460px)]">
              <div className="flex items-center gap-4">
                <button
                  className={`icon-btn relative ${pb.shuffle ? "!text-[#1ed760]" : "text-white/60"}`}
                  onClick={pb.toggleShuffle}
                  aria-label={pb.shuffle ? "Turn shuffle off" : "Turn shuffle on"}
                  aria-pressed={pb.shuffle}
                  title="Shuffle"
                >
                  <ShuffleIcon width={18} height={18} />
                  {pb.shuffle && <span className="absolute bottom-0.5 h-1 w-1 rounded-full bg-[#1ed760]" />}
                </button>
                <button className="icon-btn" onClick={pb.previous} aria-label="Previous">
                  <PrevIcon />
                </button>
                <button
                  className="grid h-11 w-11 place-items-center rounded-full bg-white text-black transition hover:scale-105 active:scale-95"
                  onClick={pb.togglePlay}
                  aria-label={pb.isPlaying ? "Pause" : "Play"}
                >
                  {pb.isPlaying ? <PauseIcon /> : <PlayIcon />}
                </button>
                <button className="icon-btn" onClick={pb.next} aria-label="Next">
                  <NextIcon />
                </button>
                <span className="w-9" aria-hidden />
              </div>
              <div className="flex w-full items-center gap-2 text-[11px] tabular-nums text-white/60">
                <span className="w-9 text-right">{formatTime(progress)}</span>
                <input
                  type="range"
                  className="range flex-1"
                  min={0}
                  max={Math.max(1, duration)}
                  value={Math.min(progress, duration)}
                  disabled={!pb.track}
                  onChange={(e) => setScrub(Number(e.target.value))}
                  onPointerUp={() => {
                    if (scrub !== null) pb.seek(scrub);
                    setScrub(null);
                  }}
                  onKeyUp={() => {
                    if (scrub !== null) pb.seek(scrub);
                    setScrub(null);
                  }}
                  aria-label="Seek"
                  style={{ "--fill": `${duration ? (progress / duration) * 100 : 0}%` } as React.CSSProperties}
                />
                <span className="w-9">{formatTime(duration)}</span>
              </div>
            </div>

            {/* Device + volume */}
            <div className="relative flex items-center justify-end gap-3">
              <button
                className={`icon-btn ${nowPlayingTab ? "!text-[#1ed760]" : "text-white/70"}`}
                onClick={() => {
                  setShowDevices(false);
                  setNowPlayingTab((t) => (t ? null : "queue"));
                }}
                aria-label="Up next and album tracks"
                aria-expanded={!!nowPlayingTab}
                title="Up next"
              >
                <QueueIcon width={18} height={18} />
              </button>
              {nowPlayingTab && (
                <div className="absolute bottom-full right-0 z-10 mb-9">
                  <NowPlayingPanel
                    tab={nowPlayingTab}
                    onTab={setNowPlayingTab}
                    track={pb.track}
                    queueVersion={pb.queueVersion}
                    onSkipTo={pb.skipForward}
                    onPlayAlbum={pb.playContext}
                    onClose={() => setNowPlayingTab(null)}
                  />
                </div>
              )}
              <button
                className={`flex min-w-0 items-center gap-2 rounded-full px-2 py-1 text-xs hover:bg-white/10 ${
                  pb.isLocal ? "text-[#1ed760]" : "text-white/70"
                }`}
                onClick={openDevices}
                aria-label="Choose device"
                title={pb.device?.name ? `Playing on ${pb.device.name}` : "No active device"}
              >
                <DevicesIcon width={18} height={18} />
                <span className="hidden max-w-[9rem] truncate 2xl:inline">{pb.device?.name ?? "No device"}</span>
              </button>
              {volume !== null && (
                <div className="hidden items-center gap-2 sm:flex">
                  <VolumeIcon width={18} height={18} className="text-white/70" />
                  <input
                    type="range"
                    className="range w-24"
                    min={0}
                    max={100}
                    value={volume}
                    onChange={(e) => pb.setVolume(Number(e.target.value))}
                    aria-label="Volume"
                    style={{ "--fill": `${volume}%` } as React.CSSProperties}
                  />
                </div>
              )}

              {showDevices && (
                <div className="glass absolute bottom-full right-0 mb-6 w-72 rounded-2xl p-2 shadow-2xl">
                  <div className="px-2 pb-1 pt-1 text-xs font-medium uppercase tracking-wide text-white/50">
                    Play on
                  </div>
                  {pb.sdkDeviceId && !pb.devices.some((d) => d.id === pb.sdkDeviceId) && (
                    <DeviceRow
                      name="This browser"
                      type="Web player"
                      active={pb.isLocal}
                      onClick={() => {
                        pb.transferTo(pb.sdkDeviceId!);
                        setShowDevices(false);
                      }}
                    />
                  )}
                  {pb.devices.map((d) => (
                    <DeviceRow
                      key={d.id ?? d.name}
                      name={d.id === pb.sdkDeviceId ? "This browser" : d.name}
                      type={d.type}
                      active={d.is_active}
                      onClick={() => {
                        if (d.id) pb.transferTo(d.id);
                        setShowDevices(false);
                      }}
                    />
                  ))}
                  {pb.devices.length === 0 && !pb.sdkDeviceId && (
                    <p className="px-2 py-2 text-xs text-white/60">
                      No devices found. Open Spotify on your phone or computer and it will show up here.
                    </p>
                  )}
                  {pb.sdkStatus === "unavailable" && (
                    <p className="px-2 pb-1 pt-2 text-[11px] leading-snug text-white/45">
                      {pb.sdkMessage ?? "The in-browser player isn't available."}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </footer>
      </div>
    </main>
  );
}

function DeviceRow({
  name,
  type,
  active,
  onClick,
}: {
  name: string;
  type: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex w-full items-center justify-between rounded-lg px-2 py-2 text-left text-sm hover:bg-white/10 ${
        active ? "text-[#1ed760]" : "text-white"
      }`}
    >
      <span className="truncate">{name}</span>
      <span className="ml-2 shrink-0 text-xs text-white/50">{active ? "Playing" : type}</span>
    </button>
  );
}
