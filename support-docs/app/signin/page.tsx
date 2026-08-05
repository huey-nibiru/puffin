import type { Metadata } from "next";
import SignInClient from "./SignInClient";

export const metadata: Metadata = { title: "Sign in — Nooly Support" };

/* Server component so we can read the `error` query param on the
   initial render and hand it to the client for inline display. */
export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; callbackUrl?: string }>;
}) {
  const { error, callbackUrl } = await searchParams;
  return <SignInClient initialError={error ?? null} callbackUrl={callbackUrl ?? "/"} />;
}
