import { auth, signOut } from "@/lib/auth";

/* Placeholder queue landing until the mockup is ported into pages.
   Until then it links to the static mockup so you can still see the
   surface after signing in. */
export default async function QueuePage() {
  const session = await auth();

  return (
    <main className="min-h-screen p-8" style={{ background: "var(--canvas)" }}>
      <div className="mx-auto" style={{ maxWidth: 640 }}>
        <div style={{ fontSize: 14, fontWeight: 550, color: "var(--ink)", letterSpacing: "-0.011em" }}>
          Nooly Support
        </div>

        <h1
          className="mt-10"
          style={{ fontSize: 28, fontWeight: 550, letterSpacing: "-0.017em", color: "var(--ink)" }}
        >
          You&rsquo;re signed in
        </h1>
        <p className="mt-2" style={{ fontSize: 14, color: "var(--ink-soft)", lineHeight: 1.5 }}>
          {session?.user?.email} &middot; role{" "}
          <span className="mono" style={{ color: "var(--ink)" }}>{session?.role ?? "—"}</span>
          {session?.tenantId && (
            <>
              {" "}&middot; tenant{" "}
              <span className="mono" style={{ color: "var(--ink)" }}>{session.tenantId}</span>
            </>
          )}
        </p>

        <div
          className="mt-8 p-4 rounded-xl"
          style={{ background: "var(--surface)", border: "1px solid var(--hairline)" }}
        >
          <p style={{ fontSize: 14, color: "var(--ink)", lineHeight: 1.5 }}>
            The queue UI hasn&rsquo;t been ported into pages yet. The static mockup
            still lives at{" "}
            <a href="/mockup/approval-queue.html" style={{ color: "var(--ink)", textDecoration: "underline" }}>
              /mockup/approval-queue.html
            </a>.
          </p>
        </div>

        <form
          action={async () => {
            "use server";
            await signOut({ redirectTo: "/signin" });
          }}
          className="mt-6"
        >
          <button
            type="submit"
            style={{
              height: 34,
              padding: "0 12px",
              borderRadius: 8,
              background: "var(--surface)",
              border: "1px solid var(--hairline)",
              color: "var(--ink)",
              fontSize: 12,
              fontWeight: 500,
              cursor: "pointer",
            }}
          >
            Sign out
          </button>
        </form>
      </div>
    </main>
  );
}
