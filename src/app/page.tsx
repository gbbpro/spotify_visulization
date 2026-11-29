import { Suspense } from "react";
import { cookies } from "next/headers";
import Player from "@/components/Player";
import { BarsMark } from "@/components/icons";

const ERRORS: Record<string, string> = {
  access_denied: "Spotify sign-in was cancelled.",
  state_mismatch: "That sign-in link expired. Please try again.",
  token_exchange_failed:
    "Spotify didn't accept the sign-in. Check the client ID, secret and redirect URI.",
};

export default function Home(props: PageProps<"/">) {
  // Signed-in state comes from cookies, so this renders per request inside Suspense.
  return (
    <Suspense fallback={<main className="min-h-dvh bg-black" />}>
      <Gate {...props} />
    </Suspense>
  );
}

async function Gate({ searchParams }: PageProps<"/">) {
  const signedIn = (await cookies()).has("sv_refresh");
  if (signedIn) return <Player />;

  const { error } = await searchParams;
  const message = typeof error === "string" ? (ERRORS[error] ?? `Sign-in failed: ${error}`) : null;
  const configured = !!process.env.SPOTIFY_CLIENT_ID && !!process.env.SPOTIFY_CLIENT_SECRET;

  return (
    <main className="login-bg relative flex min-h-dvh items-center justify-center overflow-hidden p-6 text-white">
      <div className="glass relative z-10 w-full max-w-sm rounded-3xl p-8 text-center">
        <div className="mx-auto mb-5 grid h-14 w-14 place-items-center rounded-full bg-[#1ed760] text-black shadow-[0_0_40px_rgba(30,215,96,0.5)]">
          <BarsMark width={28} height={28} />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">Spotify Visualizer</h1>
        <p className="mt-2 text-sm text-white/70">
          Connect your Spotify Premium account to play music and watch it come to life in color.
        </p>
        {message && <p className="mt-4 rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-200">{message}</p>}
        {configured ? (
          <a href="/api/login" className="btn-primary mt-6 inline-flex w-full justify-center py-3">
            Connect Spotify
          </a>
        ) : (
          <p className="mt-6 rounded-lg bg-yellow-500/15 px-3 py-2 text-left text-sm text-yellow-100">
            Set <code>SPOTIFY_CLIENT_ID</code> and <code>SPOTIFY_CLIENT_SECRET</code> in your environment, then
            reload.
          </p>
        )}
      </div>
    </main>
  );
}
