import { auth, signOut } from "@/lib/auth";
import { redirect } from "next/navigation";
import SigninCanvas from "@/app/(auth)/SigninCanvas";

export const metadata = { title: "No access — Nooly Support" };

export default async function NoAccessPage() {
  const session = await auth();
  if (!session?.user) redirect("/signin");
  if (session.tenantId) redirect("/queue");

  const email = session.user.email ?? "your Google account";

  return (
    <main className="signin-shell" style={{ background: "var(--canvas)" }}>
      <div className="signin-grid">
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
              No access yet
            </h1>
            <p className="mt-3" style={{ fontSize: 14, color: "var(--ink-soft)", lineHeight: 1.5 }}>
              You&rsquo;re signed in as <span style={{ color: "var(--ink)", fontWeight: 550 }}>{email}</span>,
              but this account isn&rsquo;t on the team.
            </p>

            <form
              action={async () => {
                "use server";
                await signOut({ redirectTo: "/signin" });
              }}
              className="mt-8"
            >
              <button
                type="submit"
                className="inline-flex items-center justify-center transition-all"
                style={{
                  height: 40,
                  padding: "0 16px",
                  borderRadius: 10,
                  background: "var(--surface)",
                  border: "1px solid var(--hairline)",
                  color: "var(--ink)",
                  fontSize: 13,
                  fontWeight: 550,
                  cursor: "pointer",
                }}
              >
                Sign out
              </button>
            </form>

            <p className="mt-6" style={{ fontSize: 13, color: "var(--ink-soft)" }}>
              Signed into the wrong Google account? Sign out and try again.
            </p>
          </div>
        </section>

        <aside className="signin-panel">
          <SigninCanvas />
        </aside>

        <style>{`
          .signin-shell { min-height: 100vh; width: 100%; }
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
            padding-bottom: 8vh;
          }
          .signin-panel {
            position: relative;
            overflow: hidden;
            background: #0D0E0C;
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
