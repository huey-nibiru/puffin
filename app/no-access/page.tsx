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
    <main className="min-h-screen w-full" style={{ background: "var(--canvas)" }}>
      <div className="flex min-h-screen">
        <section
          className="flex flex-1 items-center justify-center px-6"
          style={{ flexBasis: "42%" }}
        >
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

        <aside
          className="relative overflow-hidden"
          style={{ flexBasis: "58%", background: "var(--canvas)" }}
        >
          <SigninCanvas />
        </aside>

        <style>{`
          @media (max-width: 899px) {
            aside { display: none !important; }
            section { flex-basis: 100% !important; }
          }
        `}</style>
      </div>
    </main>
  );
}
