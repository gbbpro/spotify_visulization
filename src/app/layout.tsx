import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import "./globals.css";

export const metadata: Metadata = {
  title: "Spotify Visualizer",
  description: "A personal Spotify player with an album-art visualizer.",
  applicationName: "Spotify Visualizer",
  // iPhone/iPad "Add to Home Screen": full-screen, content under the status bar.
  appleWebApp: { capable: true, title: "Visualizer", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#000000",
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${GeistSans.variable} h-full antialiased`}>
      <body className="min-h-full bg-black">{children}</body>
    </html>
  );
}
