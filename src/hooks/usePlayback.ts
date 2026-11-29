"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  type ApiDevice,
  type ApiPlaybackState,
  NotAuthenticatedError,
  SpotifyApiError,
  getAccessToken,
  pickImage,
  spotify,
} from "@/lib/spotify-client";

export const PLAYER_NAME = "Spotify Visualizer";
const POLL_MS = 2500;
const SDK_TIMEOUT_MS = 15_000;

export type NowPlaying = {
  id: string;
  uri: string;
  name: string;
  artists: string;
  album: string;
  /** Spotify album id (null for episodes or local files). */
  albumId: string | null;
  imageUrl: string | null;
  durationMs: number;
};

export type SdkStatus = "loading" | "ready" | "unavailable";

type Progress = { ms: number; at: number; playing: boolean };

function describeError(err: unknown): string {
  if (err instanceof SpotifyApiError) {
    if (err.status === 404) return "No active device. Pick a device to play on.";
    if (err.status === 403) return `Spotify refused that action: ${err.message}`;
    if (err.status === 429) return "Spotify is rate limiting requests. Try again in a moment.";
    return err.message;
  }
  return err instanceof Error ? err.message : String(err);
}

let sdkScriptPromise: Promise<void> | null = null;
function loadSdkScript(): Promise<void> {
  if (window.Spotify) return Promise.resolve();
  if (sdkScriptPromise) return sdkScriptPromise;
  sdkScriptPromise = new Promise((resolve, reject) => {
    window.onSpotifyWebPlaybackSDKReady = () => resolve();
    const script = document.createElement("script");
    script.src = "https://sdk.scdn.co/spotify-player.js";
    script.async = true;
    script.onerror = () => reject(new Error("Could not load the Spotify Web Playback SDK"));
    document.body.appendChild(script);
  });
  return sdkScriptPromise;
}

export function usePlayback({ onSignedOut }: { onSignedOut: () => void }) {
  const [track, setTrack] = useState<NowPlaying | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  /** Bumps when the queue is changed from this app, so Up Next refetches. */
  const [queueVersion, setQueueVersion] = useState(0);
  const [device, setDevice] = useState<ApiDevice | null>(null);
  const [devices, setDevices] = useState<ApiDevice[]>([]);
  const [sdkStatus, setSdkStatus] = useState<SdkStatus>("loading");
  const [sdkDeviceId, setSdkDeviceId] = useState<string | null>(null);
  const [sdkMessage, setSdkMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  const progressRef = useRef<Progress>({ ms: 0, at: 0, playing: false });
  const playerRef = useRef<Spotify.Player | null>(null);
  const sdkDeviceIdRef = useRef<string | null>(null);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onSignedOutRef = useRef(onSignedOut);
  useEffect(() => {
    onSignedOutRef.current = onSignedOut;
  });

  /** Interpolated playback position, cheap enough to call every frame. */
  const getProgressMs = useCallback(() => {
    const p = progressRef.current;
    return p.playing ? p.ms + (performance.now() - p.at) : p.ms;
  }, []);

  const setProgress = (ms: number, playing: boolean) => {
    progressRef.current = { ms, at: performance.now(), playing };
  };

  const handleError = useCallback((err: unknown) => {
    if (err instanceof NotAuthenticatedError) {
      onSignedOutRef.current();
      return;
    }
    setError(describeError(err));
  }, []);

  const applyApiState = useCallback((state: ApiPlaybackState | null) => {
    setLoaded(true);
    if (!state) {
      setDevice(null);
      setIsPlaying(false);
      setProgress(getProgressMsUnsafe(progressRef.current), false);
      return;
    }
    setDevice(state.device);
    setIsPlaying(state.is_playing);
    setShuffle(state.shuffle_state);
    setProgress(state.progress_ms ?? 0, state.is_playing);
    const item = state.item;
    if (item && item.id) {
      setTrack((prev) =>
        prev?.id === item.id
          ? prev
          : {
              id: item.id,
              uri: item.uri,
              name: item.name,
              artists: item.artists.map((a) => a.name).join(", "),
              album: item.album?.name ?? "",
              albumId: item.album?.id ?? null,
              imageUrl: pickImage(item.album?.images)?.url ?? null,
              durationMs: item.duration_ms,
            },
      );
    } else if (!item) {
      setTrack(null);
    }
  }, []);

  // Poll the Web API for the current playback state on whatever device is active.
  const pollRef = useRef<() => void>(() => {});
  useEffect(() => {
    let stopped = false;
    const poll = async () => {
      if (pollTimer.current) clearTimeout(pollTimer.current);
      try {
        const state = await spotify<ApiPlaybackState>("/me/player?additional_types=episode");
        if (!stopped) applyApiState(state);
      } catch (err) {
        if (!stopped) handleError(err);
      } finally {
        if (!stopped) {
          pollTimer.current = setTimeout(
            poll,
            document.visibilityState === "visible" ? POLL_MS : POLL_MS * 4,
          );
        }
      }
    };
    pollRef.current = poll;
    poll();
    const onVisible = () => document.visibilityState === "visible" && poll();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVisible);
      if (pollTimer.current) clearTimeout(pollTimer.current);
    };
  }, [applyApiState, handleError]);

  // Set up an in-browser Spotify Connect device with the Web Playback SDK.
  useEffect(() => {
    let cancelled = false;
    const timeout = setTimeout(() => {
      if (!cancelled && !sdkDeviceIdRef.current) {
        setSdkStatus("unavailable");
        setSdkMessage(
          "The in-browser player didn't start. You can still control Spotify on your phone, desktop app or speakers.",
        );
      }
    }, SDK_TIMEOUT_MS);

    (async () => {
      try {
        await getAccessToken();
        await loadSdkScript();
        if (cancelled || !window.Spotify) return;
        const player = new window.Spotify.Player({
          name: PLAYER_NAME,
          volume: 0.7,
          getOAuthToken: (cb) => {
            getAccessToken().then(cb).catch(handleError);
          },
        });
        playerRef.current = player;

        player.addListener("ready", ({ device_id }) => {
          sdkDeviceIdRef.current = device_id;
          setSdkDeviceId(device_id);
          setSdkStatus("ready");
          setSdkMessage(null);
        });
        player.addListener("not_ready", () => {
          sdkDeviceIdRef.current = null;
          setSdkDeviceId(null);
          setSdkStatus("unavailable");
        });
        player.addListener("player_state_changed", (s) => {
          if (!s) return;
          setProgress(s.position, !s.paused);
          setIsPlaying(!s.paused);
          const t = s.track_window.current_track;
          if (t?.id) {
            setTrack((prev) =>
              prev?.id === t.id
                ? prev
                : {
                    id: t.id!,
                    uri: t.uri,
                    name: t.name,
                    artists: t.artists.map((a) => a.name).join(", "),
                    album: t.album.name,
                    albumId: t.album.uri.split(":")[2] ?? null,
                    imageUrl: pickImage(t.album.images)?.url ?? null,
                    durationMs: t.duration_ms,
                  },
            );
          }
        });
        const fail = (prefix: string) => (e: Spotify.Error) => {
          setSdkStatus("unavailable");
          setSdkMessage(`${prefix}: ${e.message}`);
        };
        player.addListener("initialization_error", fail("This browser can't run the Spotify player"));
        player.addListener("authentication_error", fail("Spotify sign-in problem"));
        player.addListener("account_error", fail("The in-browser player needs Spotify Premium"));
        player.addListener("playback_error", (e) => setError(`Playback error: ${e.message}`));

        await player.connect();
      } catch (err) {
        if (err instanceof NotAuthenticatedError) return handleError(err);
        setSdkStatus("unavailable");
        setSdkMessage(describeError(err));
      }
    })();

    return () => {
      cancelled = true;
      clearTimeout(timeout);
      playerRef.current?.disconnect();
      playerRef.current = null;
    };
  }, [handleError]);

  /** Runs an action, then re-syncs state shortly after. */
  const act = useCallback(
    async (fn: () => Promise<unknown>) => {
      setError(null);
      try {
        await fn();
      } catch (err) {
        handleError(err);
      } finally {
        setTimeout(() => pollRef.current(), 350);
      }
    },
    [handleError],
  );

  const isLocal = !!sdkDeviceId && device?.id === sdkDeviceId;

  const transferTo = useCallback(
    (deviceId: string, play = true) =>
      act(async () => {
        if (deviceId === sdkDeviceIdRef.current) {
          // Browsers block audio until a user gesture "activates" the element.
          await playerRef.current?.activateElement();
        }
        await spotify("/me/player", { method: "PUT", json: { device_ids: [deviceId], play } });
      }),
    [act],
  );

  const togglePlay = useCallback(() => {
    if (!device && sdkDeviceIdRef.current) return transferTo(sdkDeviceIdRef.current, true);
    return act(async () => {
      if (isLocal) await playerRef.current?.activateElement();
      if (isPlaying) {
        setIsPlaying(false);
        setProgress(getProgressMs(), false);
        await spotify("/me/player/pause", { method: "PUT" });
      } else {
        setIsPlaying(true);
        setProgress(getProgressMs(), true);
        await spotify("/me/player/play", { method: "PUT" });
      }
    });
  }, [act, device, getProgressMs, isLocal, isPlaying, transferTo]);

  const next = useCallback(
    () => act(() => spotify("/me/player/next", { method: "POST" })),
    [act],
  );
  const previous = useCallback(
    () => act(() => spotify("/me/player/previous", { method: "POST" })),
    [act],
  );

  const toggleShuffle = useCallback(() => {
    const nextState = !shuffle;
    setShuffle(nextState);
    return act(() => spotify(`/me/player/shuffle?state=${nextState}`, { method: "PUT" }));
  }, [act, shuffle]);

  /** Adds a track to the end of Spotify's queue. Resolves to whether it worked. */
  const addToQueue = useCallback(
    async (uri: string) => {
      setError(null);
      try {
        await spotify(`/me/player/queue?uri=${encodeURIComponent(uri)}`, { method: "POST" });
        setQueueVersion((v) => v + 1);
        return true;
      } catch (err) {
        handleError(err);
        return false;
      }
    },
    [handleError],
  );

  /**
   * Jumps ahead to a song in Up Next. Spotify has no "play queue item"
   * command, so this skips forward the right number of times.
   */
  const skipForward = useCallback(
    (count: number) =>
      act(async () => {
        for (let i = 0; i < count; i++) {
          await spotify("/me/player/next", { method: "POST" });
        }
      }),
    [act],
  );

  const seek = useCallback(
    (ms: number) => {
      setProgress(ms, isPlaying);
      return act(() =>
        spotify(`/me/player/seek?position_ms=${Math.round(ms)}`, { method: "PUT" }),
      );
    },
    [act, isPlaying],
  );

  const setVolume = useCallback(
    (percent: number) => {
      setDevice((d) => (d ? { ...d, volume_percent: percent } : d));
      if (isLocal && playerRef.current) {
        return act(() => playerRef.current!.setVolume(percent / 100));
      }
      return act(() =>
        spotify(`/me/player/volume?volume_percent=${Math.round(percent)}`, { method: "PUT" }),
      );
    },
    [act, isLocal],
  );

  const refreshDevices = useCallback(async () => {
    try {
      const res = await spotify<{ devices: ApiDevice[] }>("/me/player/devices");
      setDevices(res?.devices ?? []);
    } catch (err) {
      handleError(err);
    }
  }, [handleError]);

  /** Starts playback on the active device, or this browser if nothing is active. */
  const startPlayback = useCallback(
    (body: Record<string, unknown>) =>
      act(async () => {
        const target = device?.id ?? sdkDeviceIdRef.current;
        if (!target) throw new Error("No device available. Open Spotify somewhere or allow the in-browser player.");
        if (target === sdkDeviceIdRef.current) await playerRef.current?.activateElement();
        await spotify(`/me/player/play?device_id=${encodeURIComponent(target)}`, {
          method: "PUT",
          json: body,
        });
      }),
    [act, device?.id],
  );

  const playUri = useCallback((uri: string) => startPlayback({ uris: [uri] }), [startPlayback]);

  /** Plays an album (or playlist) from the top, or from a given track in it. */
  const playContext = useCallback(
    (contextUri: string, startAtTrackUri?: string) =>
      startPlayback({
        context_uri: contextUri,
        ...(startAtTrackUri ? { offset: { uri: startAtTrackUri } } : {}),
      }),
    [startPlayback],
  );

  return {
    loaded,
    track,
    isPlaying,
    shuffle,
    toggleShuffle,
    addToQueue,
    skipForward,
    queueVersion,
    device,
    devices,
    isLocal,
    sdkStatus,
    sdkDeviceId,
    sdkMessage,
    error,
    clearError: () => setError(null),
    getProgressMs,
    togglePlay,
    next,
    previous,
    seek,
    setVolume,
    transferTo,
    refreshDevices,
    playUri,
    playContext,
  };
}

function getProgressMsUnsafe(p: Progress) {
  return p.playing ? p.ms + (performance.now() - p.at) : p.ms;
}
