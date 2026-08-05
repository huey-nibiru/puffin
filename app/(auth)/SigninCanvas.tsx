/* Right-side canvas for the sign-in surface. Solid `--canvas` with a
   set of thin vertical rules echoing the queue's confidence-seam
   motif: mostly hairline, one neon, one dashed alarm. They draw
   downward in sequence on load, then hold. Reduced motion renders
   them static. */
export default function SigninCanvas() {
  // Irregular x offsets ~ 40–90px apart. Kept as a fixed seed so
  // the composition is stable across renders (no random per paint).
  const rules: { x: number; kind: "hair" | "accent" | "alarm"; delay: number }[] = [
    { x: 52,  kind: "hair",   delay: 0 },
    { x: 108, kind: "hair",   delay: 60 },
    { x: 178, kind: "accent", delay: 130 },
    { x: 232, kind: "hair",   delay: 200 },
    { x: 296, kind: "hair",   delay: 260 },
    { x: 358, kind: "alarm",  delay: 330 },
    { x: 402, kind: "hair",   delay: 400 },
    { x: 480, kind: "hair",   delay: 460 },
    { x: 540, kind: "hair",   delay: 520 },
    { x: 604, kind: "accent", delay: 580 },
    { x: 668, kind: "hair",   delay: 640 },
    { x: 738, kind: "hair",   delay: 700 },
  ];

  return (
    <div className="relative h-full w-full overflow-hidden">
      {rules.map((r, i) => (
        <span
          key={i}
          className="seam-rule absolute top-0 bottom-0"
          aria-hidden
          style={{
            left: r.x,
            width: r.kind === "accent" ? 3 : r.kind === "alarm" ? 2 : 1,
            background:
              r.kind === "accent"
                ? "var(--accent)"
                : r.kind === "alarm"
                  ? "transparent"
                  : "var(--hairline)",
            backgroundImage:
              r.kind === "alarm"
                ? "repeating-linear-gradient(to bottom, var(--alarm) 0 6px, transparent 6px 10px)"
                : undefined,
            animationDelay: `${r.delay}ms`,
          }}
        />
      ))}

      <div
        className="mono absolute bottom-6 left-8"
        style={{ fontSize: 12, color: "var(--ink-soft)", letterSpacing: "0.01em" }}
      >
        Every reply reviewed. Every action logged.
      </div>
    </div>
  );
}
