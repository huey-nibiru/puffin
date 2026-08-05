"use client";

import { useState, useTransition } from "react";
import { signIn } from "next-auth/react";
import SigninCanvas from "@/app/(auth)/SigninCanvas";

const ERROR_COPY: Record<string, string> = {
  auth: "Something went wrong signing in. Try again.",
  revoked: "Your access was removed. Contact your team owner.",
  no_invite: "That account doesn't have access yet. Ask your team owner for an invite.",
  // Auth.js's own error codes we might see bounced back on the URL:
  AccessDenied: "That account doesn't have access yet. Ask your team owner for an invite.",
  Configuration: "Something went wrong signing in. Try again.",
  Verification: "Something went wrong signing in. Try again.",
};

export default function SignInClient({
  initialError,
  callbackUrl,
}: {
  initialError: string | null;
  callbackUrl: string;
}) {
  const [pending, startTransition] = useTransition();
  const [errorKey, setErrorKey] = useState<string | null>(initialError);
  const errorMessage = errorKey ? ERROR_COPY[errorKey] ?? ERROR_COPY.auth : null;

  const handleSignIn = () => {
    setErrorKey(null);
    startTransition(async () => {
      try {
        await signIn("google", { callbackUrl });
      } catch {
        setErrorKey("auth");
      }
    });
  };

  return (
    <main className="signin-shell" style={{ background: "var(--canvas)" }}>
      <div className="signin-grid">
        {/* Left — form column, ~42%. Optical center at ~46% vertical
            (not dead-centered) so the block reads lighter than it is. */}
        <section className="signin-form-col">
          <div className="w-full" style={{ maxWidth: 380 }}>
            <div style={{ fontSize: 14, fontWeight: 550, color: "var(--ink)", letterSpacing: "-0.011em" }}>
              Nooly Support
            </div>

            <h1
              className="mt-24"
              style={{
                fontSize: 32,
                fontWeight: 550,
                letterSpacing: "-0.02em",
                color: "var(--ink)",
                lineHeight: 1.1,
              }}
            >
              Sign in
            </h1>
            <p className="mt-2" style={{ fontSize: 14, color: "var(--ink-soft)" }}>
              Access is by invitation.
            </p>

            <div className="mt-8">
              {errorMessage && (
                <p
                  role="alert"
                  className="mb-3"
                  style={{ fontSize: 13, color: "var(--alarm)", lineHeight: 1.4 }}
                >
                  {errorMessage}
                </p>
              )}

              <button
                type="button"
                onClick={handleSignIn}
                disabled={pending}
                className="w-full inline-flex items-center justify-center gap-3 transition-all"
                style={{
                  height: 48,
                  borderRadius: 10,
                  background: "var(--surface)",
                  border: "1px solid var(--hairline)",
                  color: "var(--ink)",
                  fontSize: 14,
                  fontWeight: 550,
                  cursor: pending ? "default" : "pointer",
                  opacity: pending ? 0.7 : 1,
                }}
                onMouseEnter={(e) => {
                  if (pending) return;
                  e.currentTarget.style.borderColor = "var(--hairline-h)";
                  e.currentTarget.style.transform = "translateY(-1px)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = "var(--hairline)";
                  e.currentTarget.style.transform = "translateY(0)";
                }}
              >
                {pending ? (
                  <>
                    <Spinner />
                    <span>Connecting…</span>
                  </>
                ) : (
                  <>
                    <GoogleMark />
                    <span>Continue with Google</span>
                  </>
                )}
              </button>

              <p className="mt-6" style={{ fontSize: 13, color: "var(--ink-soft)" }}>
                Need access? Ask your team owner.
              </p>
            </div>
          </div>
        </section>

        {/* Right — dark panel, full bleed, hard edge against the form.
            No radius, no shadow, no gap. */}
        <aside className="signin-panel">
          <SigninCanvas />
        </aside>

        <style>{`
          .signin-shell {
            min-height: 100vh;
            width: 100%;
          }
          .signin-grid {
            display: grid;
            grid-template-columns: 42fr 58fr;
            min-height: 100vh;
          }
          .signin-form-col {
            display: flex;
            flex-direction: column;
            justify-content: center;
            padding: 0 24px;
            padding-bottom: 8vh;                 /* pulls block up to ~46% */
          }
          .signin-panel {
            position: relative;
            overflow: hidden;
            background: #0D0E0C;                 /* fallback until inner renders */
          }
          @media (max-width: 899px) {
            .signin-grid {
              grid-template-columns: 1fr;
              grid-template-rows: 180px 1fr;
            }
            .signin-form-col {
              padding: 32px 24px 24px;
              justify-content: flex-start;
            }
            .signin-panel { height: 180px; }
          }
        `}</style>
      </div>
    </main>
  );
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path
        d="M17.64 9.2c0-.64-.06-1.25-.17-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.9c1.7-1.56 2.7-3.87 2.7-6.62Z"
        fill="#4285F4"
      />
      <path
        d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.9-2.26c-.8.54-1.83.86-3.06.86-2.35 0-4.34-1.58-5.05-3.71H.94v2.33A9 9 0 0 0 9 18Z"
        fill="#34A853"
      />
      <path
        d="M3.95 10.71a5.41 5.41 0 0 1 0-3.42V4.96H.94a9 9 0 0 0 0 8.08l3.01-2.33Z"
        fill="#FBBC05"
      />
      <path
        d="M9 3.58c1.32 0 2.5.45 3.44 1.34l2.58-2.58C13.46.89 11.43 0 9 0A9 9 0 0 0 .94 4.96l3.01 2.33C4.66 5.16 6.65 3.58 9 3.58Z"
        fill="#EA4335"
      />
    </svg>
  );
}

function Spinner() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="6.5" fill="none" stroke="var(--hairline)" strokeWidth="1.5" />
      <path
        d="M14.5 8a6.5 6.5 0 0 0-6.5-6.5"
        fill="none"
        stroke="var(--ink)"
        strokeWidth="1.5"
        strokeLinecap="round"
      >
        <animateTransform
          attributeName="transform"
          type="rotate"
          from="0 8 8"
          to="360 8 8"
          dur="720ms"
          repeatCount="indefinite"
        />
      </path>
    </svg>
  );
}
