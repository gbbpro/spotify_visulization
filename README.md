# Spotify Visualizer

A personal Next.js player for your Spotify account, with a full-screen visualizer that takes its colors from the current album art.

- **Plays in the browser** as its own Spotify Connect device (Web Playback SDK), or **remote-controls** whatever device is already playing (phone, desktop app, speakers).
- **Six visualizer styles**: Aurora, Orbit (a spinning record with a progress ring), Waves, Tunnel, Kaleido (a kaleidoscope made from the cover) and Mosaic (the cover as rippling tiles). Colors come from the album art and fade between tracks. Motion slows when you pause and pulses when the track changes.
- Search songs and albums, play whole albums, add songs to the queue, play/pause, skip, seek, volume and device switching.
- **Up next & album dropdown** (queue button in the player bar, or click the album name): see what's coming up and skip ahead to any of it, or browse the current album's tracks and jump to one.
- **Microphone mode** (mic button, top right): the visuals react to the actual beat and frequencies of whatever's playing in the room, including another device or a record player. It needs speakers, not headphones.
- **Per-style settings** (sliders button): intensity, speed and density for each style, saved in the browser.
- **Installable app** with its own window, a screen wake lock while music plays, shuffle, and media-key / lock-screen controls.
- Controls fade out while music plays; move the mouse to bring them back.

> **Why a microphone for beats?** Spotify streams are DRM-protected, so a web app can't read the audio itself, and Spotify no longer gives new apps its audio-analysis (beat/tempo) data. Without the mic, the visuals follow the album art, play/pause, track changes and progress. With it on, they react to what the mic hears.

## Requirements

- **Spotify Premium** on the account that owns the developer app. Since 2026, Development Mode apps stop working without it, and the in-browser player always needs it.
- Development Mode allows up to **5 users** per app. Add yourself (and anyone else) under *User Management* in the Spotify dashboard.

## Setup

### 1. Create the Spotify app

1. Go to <https://developer.spotify.com/dashboard> → **Create app**.
2. Under **APIs used**, tick **Web API** and **Web Playback SDK**.
3. Add both **Redirect URIs** (they must match exactly):
   - `http://127.0.0.1:3000/api/callback` (local dev; Spotify no longer accepts `localhost`)
   - `https://<your-vercel-domain>/api/callback`
4. Save, then copy the **Client ID** and **Client Secret** from *Settings*.

### 2. Run locally

```bash
cp .env.example .env.local   # fill in the two values
npm install
npm run dev                  # serves on http://127.0.0.1:3000
```

Open **http://127.0.0.1:3000**, not `localhost`, or the redirect URI won't match.

### 3. Deploy on Vercel

Add `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET` under *Project → Settings → Environment Variables*, then redeploy. The redirect URI is derived from the domain you visit, so register the exact production domain in Spotify. Preview deployment URLs won't be able to sign in unless you register them too.

## Installing as an app

In Chrome or Edge, use the install icon in the address bar (or *⋮ → Cast, save and share → Install page as app*). The window has no browser bar, and the visualizer extends into the title bar. If you installed the app before the manifest existed, uninstall it and install it again to get the new window style.

On iPhone or iPad, open the site in Safari, then *Share → Add to Home Screen*.

## Keyboard

| Key | Action |
| --- | --- |
| Space | Play / pause |
| Shift + → / ← | Next / previous |
| V | Next visualizer style |
| F | Fullscreen |
| / | Search |
| Media keys | Play/pause, next, previous (also headphone buttons and the lock screen) |
| Esc | Close panels |

## How auth works

Authorization Code flow on the server (`/api/login` → Spotify → `/api/callback`). The refresh token and client secret stay in httpOnly cookies and environment variables. The browser only gets short-lived access tokens from `/api/token`, which the Web Playback SDK requires. Album art goes through `/api/art` (Spotify image hosts only) so the visualizer can read its colors.

## Troubleshooting

- **"INVALID_CLIENT: Invalid redirect URI"**: the URI in the Spotify dashboard must match exactly, including `http` vs `https` and port. Avoid hyphens in local loopback paths.
- **"This browser" never appears as a device**: some browsers or extensions block the SDK's DRM module, and some developers have reported the SDK stalling in Development Mode since the 2026 changes. Start playback in another Spotify app; this one will control it and visualize as normal.
- **403 on actions**: the account isn't Premium or isn't on the app's user list.
