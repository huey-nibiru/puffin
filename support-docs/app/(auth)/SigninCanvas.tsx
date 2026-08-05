/* Sign-in canvas — v2.
   Near-black dark panel showing a cropped, oversized view of the
   queue running on a continuous ~14s loop. Rows slide up from
   below, hold in a stack, then the top row flashes neon and
   settles up and out. One row carries the dashed alarm seam and
   is the only element that ever pulses.

   Pure CSS transforms + opacity — no JS animation loop, no canvas.
   `prefers-reduced-motion` renders a static composed frame with
   one row mid-resolve.

   Composition: 6 rows share the same keyframe cycle, staggered by
   14s / 6 ≈ 2.33s so at any moment 5 slots (bottom → top) are
   filled and one is in the resolve/exit phase. Rows run off the
   right edge to sell the "detail crop of something larger" read. */

type Row = {
  name: string;
  order: string;
  action: string;
  cost: string | null;
  seam: "neon" | "alarm";
};

const ROWS: Row[] = [
  { name: "Haley Z.",    order: "#12957",   action: "Send 1 Peach Cobbler",             cost: "$18.95", seam: "neon"  },
  { name: "Anna H.",     order: "#12577",   action: "Send 1 Almond Croissant",          cost: "$18.95", seam: "neon"  },
  { name: "Oksana B.",   order: "#11167",   action: "Send 1 Almond Croissant + 1 Pump", cost: "$24.90", seam: "neon"  },
  { name: "Tatiana",     order: "no match", action: "Pick order",                        cost: null,     seam: "alarm" },
  { name: "Elizabeth C.",order: "#13048",   action: "Ask which bottles broke",           cost: null,     seam: "neon"  },
  { name: "Bryce C.",    order: "#12518",   action: "Invoice · 1 Pump",                  cost: "$6.00",  seam: "neon"  },
];

export default function SigninCanvas() {
  return (
    <div className="canvas-root">
      <div className="canvas-rail">
        {ROWS.map((r, i) => (
          <div
            key={i}
            className={`canvas-row ${r.seam === "alarm" ? "canvas-row-alarm" : ""}`}
            style={{ animationDelay: `${-i * (14 / ROWS.length)}s` }}
            aria-hidden
          >
            <span className={`canvas-seam ${r.seam === "alarm" ? "canvas-seam-alarm" : "canvas-seam-neon"}`} />
            <span className="canvas-flash" />
            <div className="canvas-row-body">
              <div className="canvas-row-line">
                <span className="canvas-name">{r.name}</span>
                <span className="canvas-order mono">{r.order}</span>
              </div>
              <div className="canvas-row-line canvas-row-line-sub">
                <span className="canvas-action">{r.action}</span>
                {r.cost && <span className="canvas-cost mono">{r.cost}</span>}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="canvas-caption mono">
        Every reply reviewed. Every action logged.
      </div>

      <style>{`
        .canvas-root {
          position: relative;
          width: 100%;
          height: 100%;
          background: #0D0E0C;
          overflow: hidden;
          isolation: isolate;
        }

        /* Rail holds all rows. Bottom-anchored so slot 5 (bottom)
           is the entry position at translateY(0). */
        .canvas-rail {
          position: absolute;
          left: 0; right: 0;
          bottom: 44px;
          height: 400px;
        }

        .canvas-row {
          position: absolute;
          left: 40px;
          right: -80px;                        /* run off right edge */
          height: 76px;
          padding: 0 16px;
          display: flex;
          align-items: center;
          gap: 16px;
          color: #F6F7F4;
          border-bottom: 1px solid rgba(255,255,255,0.06);
          transform: translateY(80px);
          opacity: 0;
          will-change: transform, opacity;
          animation: canvas-row-cycle 14s cubic-bezier(0.32, 0.72, 0, 1) infinite;
        }

        /* Confidence seam — 4px wide, matches the queue's own seam. */
        .canvas-seam {
          position: absolute;
          left: 0; top: 0; bottom: 0;
          width: 4px;
        }
        .canvas-seam-neon {
          background: #D3F53F;
        }
        .canvas-seam-alarm {
          background-image: repeating-linear-gradient(
            to bottom,
            #E5484D 0 7px,
            transparent 7px 12px
          );
          animation: canvas-alarm-pulse 1400ms ease-in-out infinite;
        }

        /* Resolve-moment flash. Full-width neon wash triggered by the
           row-cycle keyframes via opacity. */
        .canvas-flash {
          position: absolute;
          inset: 0;
          background: linear-gradient(
            to right,
            rgba(211,245,63,0.55) 0%,
            rgba(211,245,63,0.20) 60%,
            rgba(211,245,63,0) 100%
          );
          opacity: 0;
          pointer-events: none;
          animation: canvas-flash-cycle 14s cubic-bezier(0.32, 0.72, 0, 1) infinite;
          animation-delay: inherit;
        }

        .canvas-row-body {
          position: relative;
          display: flex;
          flex-direction: column;
          gap: 3px;
          min-width: 0;
          padding-left: 8px;
          flex: 1;
        }
        .canvas-row-line {
          display: flex;
          align-items: baseline;
          gap: 12px;
          min-width: 0;
        }
        .canvas-row-line-sub { opacity: 0.72; }

        .canvas-name  { font-size: 17px; font-weight: 550; letter-spacing: -0.011em; }
        .canvas-order { font-size: 13px; color: rgba(255,255,255,0.55); }
        .canvas-action{ font-size: 14px; color: rgba(255,255,255,0.78); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .canvas-cost  { font-size: 14px; color: rgba(255,255,255,0.90); margin-left: auto; padding-right: 100px; }

        .canvas-caption {
          position: absolute;
          left: 40px;
          bottom: 20px;
          font-size: 12px;
          color: rgba(255,255,255,0.45);
          letter-spacing: 0.01em;
          z-index: 2;
        }

        /* Row lifecycle — 14s per row. Staggered per row via
           animation-delay so at any moment slots 5→1 are filled. */
        @keyframes canvas-row-cycle {
          /* Enter from below into slot 5 (bottom-most visible) */
          0%   { transform: translateY(80px);   opacity: 0; }
          3%   { transform: translateY(60px);   opacity: 0.35; }  /* seam appears first */
          6%   { transform: translateY(0);      opacity: 1; }
          /* Sit in slot 5 */
          15%  { transform: translateY(0);      opacity: 1; }
          /* Shift to slot 4 */
          19%  { transform: translateY(-76px);  opacity: 1; }
          32%  { transform: translateY(-76px);  opacity: 1; }
          /* Shift to slot 3 */
          36%  { transform: translateY(-152px); opacity: 1; }
          49%  { transform: translateY(-152px); opacity: 1; }
          /* Shift to slot 2 */
          53%  { transform: translateY(-228px); opacity: 1; }
          66%  { transform: translateY(-228px); opacity: 1; }
          /* Shift to slot 1 (top) */
          70%  { transform: translateY(-304px); opacity: 1; }
          82%  { transform: translateY(-304px); opacity: 1; }
          /* Resolve flash is fired by canvas-flash-cycle in parallel here */
          88%  { transform: translateY(-304px); opacity: 1; }
          /* Settle upward and out */
          92%  { transform: translateY(-360px); opacity: 0.4; }
          96%  { transform: translateY(-400px); opacity: 0; }
          100% { transform: translateY(80px);   opacity: 0; }  /* reset below */
        }

        /* Flash timed to the row's stay in slot 1 (top). */
        @keyframes canvas-flash-cycle {
          0%,  82% { opacity: 0; }
          84%      { opacity: 0.9; }
          88%      { opacity: 0.3; }
          92%      { opacity: 0; }
          100%     { opacity: 0; }
        }

        /* Alarm seam pulse — the only pulsing element on the page. */
        @keyframes canvas-alarm-pulse {
          0%, 100% { opacity: 0.55; }
          50%      { opacity: 1; }
        }

        /* Responsive: below 900px, the panel is a 180px band across
           the top showing 2–3 animating rows. The rail sits toward
           the bottom of the band so rows enter from just off-screen. */
        @media (max-width: 899px) {
          .canvas-rail   { height: 240px; bottom: 8px; }
          .canvas-row    { height: 60px; padding: 0 12px; left: 20px; right: -60px; }
          .canvas-name   { font-size: 15px; }
          .canvas-order  { font-size: 12px; }
          .canvas-action { font-size: 13px; }
          .canvas-cost   { font-size: 13px; padding-right: 40px; }
          .canvas-caption{ left: 20px; bottom: 12px; }
          @keyframes canvas-row-cycle {
            0%   { transform: translateY(70px);   opacity: 0; }
            5%   { transform: translateY(50px);   opacity: 0.35; }
            10%  { transform: translateY(0);      opacity: 1; }
            30%  { transform: translateY(0);      opacity: 1; }
            35%  { transform: translateY(-60px);  opacity: 1; }
            60%  { transform: translateY(-60px);  opacity: 1; }
            65%  { transform: translateY(-120px); opacity: 1; }
            82%  { transform: translateY(-120px); opacity: 1; }
            90%  { transform: translateY(-180px); opacity: 0.4; }
            95%  { transform: translateY(-220px); opacity: 0; }
            100% { transform: translateY(70px);   opacity: 0; }
          }
        }

        /* Reduced motion — render a static composed frame with one
           row mid-resolve. All animations disabled; each row parked
           at its slot via transform (nth-child targets the stagger
           order so the composition still reads deliberately). */
        @media (prefers-reduced-motion: reduce) {
          .canvas-row,
          .canvas-flash,
          .canvas-seam-alarm {
            animation: none !important;
          }
          .canvas-row { opacity: 1; }
          .canvas-row:nth-child(1) { transform: translateY(-304px); }   /* slot 1 — mid-resolve */
          .canvas-row:nth-child(1) .canvas-flash { opacity: 0.7; }
          .canvas-row:nth-child(2) { transform: translateY(-228px); }
          .canvas-row:nth-child(3) { transform: translateY(-152px); }
          .canvas-row:nth-child(4) { transform: translateY(-76px);  }
          .canvas-row:nth-child(5) { transform: translateY(0);      }
          .canvas-row:nth-child(6) { transform: translateY(80px); opacity: 0; }
        }
      `}</style>
    </div>
  );
}
