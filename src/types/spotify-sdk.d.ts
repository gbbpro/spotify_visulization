// Minimal typings for the Spotify Web Playback SDK (https://sdk.scdn.co/spotify-player.js)

declare namespace Spotify {
  interface Image {
    url: string;
    height?: number | null;
    width?: number | null;
  }

  interface Track {
    uri: string;
    id: string | null;
    name: string;
    duration_ms: number;
    album: { uri: string; name: string; images: Image[] };
    artists: { uri: string; name: string }[];
  }

  interface PlaybackState {
    paused: boolean;
    position: number;
    duration: number;
    timestamp: number;
    track_window: {
      current_track: Track | null;
      previous_tracks: Track[];
      next_tracks: Track[];
    };
  }

  interface WebPlaybackInstance {
    device_id: string;
  }

  interface Error {
    message: string;
  }

  interface PlayerInit {
    name: string;
    getOAuthToken: (cb: (token: string) => void) => void;
    volume?: number;
  }

  class Player {
    constructor(options: PlayerInit);
    connect(): Promise<boolean>;
    disconnect(): void;
    activateElement(): Promise<void>;
    getCurrentState(): Promise<PlaybackState | null>;
    togglePlay(): Promise<void>;
    setVolume(volume: number): Promise<void>;
    addListener(event: "ready" | "not_ready", cb: (d: WebPlaybackInstance) => void): boolean;
    addListener(event: "player_state_changed", cb: (s: PlaybackState | null) => void): boolean;
    addListener(
      event: "initialization_error" | "authentication_error" | "account_error" | "playback_error",
      cb: (e: Error) => void,
    ): boolean;
  }
}

interface Window {
  onSpotifyWebPlaybackSDKReady?: () => void;
  Spotify?: typeof Spotify;
}
