import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Spotify Visualizer",
    short_name: "Visualizer",
    description: "A personal Spotify player with an album-art visualizer.",
    start_url: "/",
    scope: "/",
    // Desktop Chrome/Edge: draw the app into the title bar, leaving only the
    // window buttons. Everywhere else: a plain app window with no browser UI.
    display_override: ["window-controls-overlay", "standalone"],
    display: "standalone",
    orientation: "any",
    background_color: "#000000",
    theme_color: "#000000",
    categories: ["music", "entertainment"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
