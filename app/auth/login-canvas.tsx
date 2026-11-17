type Row = {
	name: string;
	order: string;
	action: string;
	cost: string | null;
	seam: "neon" | "alarm";
};

const ROWS: Row[] = [
	{
		name: "Haley Z.",
		order: "#12957",
		action: "Send 1 Peach Cobbler",
		cost: "$18.95",
		seam: "neon",
	},
	{
		name: "Anna H.",
		order: "#12577",
		action: "Send 1 Almond Croissant",
		cost: "$18.95",
		seam: "neon",
	},
	{
		name: "Oksana B.",
		order: "#11167",
		action: "Send 1 Almond Croissant + 1 Pump",
		cost: "$24.90",
		seam: "neon",
	},
	{
		name: "Tatiana",
		order: "no match",
		action: "Pick order",
		cost: null,
		seam: "alarm",
	},
	{
		name: "Elizabeth C.",
		order: "#13048",
		action: "Ask which bottles broke",
		cost: null,
		seam: "neon",
	},
	{
		name: "Bryce C.",
		order: "#12518",
		action: "Invoice · 1 Pump",
		cost: "$6.00",
		seam: "neon",
	},
];

const CYCLE_SECONDS = 10;

export default function LoginCanvas() {
	return (
		<div className="login-canvas-root">
			<div className="login-canvas-rail">
				{ROWS.map((row, index) => (
					<div
						key={index}
						className={`login-canvas-row ${row.seam === "alarm" ? "login-canvas-row-alarm" : ""}`}
						style={{
							animationDelay: `${-index * (CYCLE_SECONDS / ROWS.length)}s`,
						}}
						aria-hidden>
						<span
							className={`login-canvas-seam ${row.seam === "alarm" ? "login-canvas-seam-alarm" : "login-canvas-seam-neon"}`}
						/>
						<span className="login-canvas-highlight" />
						<div className="login-canvas-row-body">
							<div className="login-canvas-row-line">
								<span className="login-canvas-name">{row.name}</span>
								<span className="login-canvas-order login-canvas-mono">
									{row.order}
								</span>
							</div>
							<div className="login-canvas-row-line login-canvas-row-line-sub">
								<span className="login-canvas-action">{row.action}</span>
								{row.cost && (
									<span className="login-canvas-cost login-canvas-mono">
										{row.cost}
									</span>
								)}
							</div>
						</div>
					</div>
				))}
			</div>

			<div className="login-canvas-caption login-canvas-mono">
				Every reply reviewed. Every action logged.
			</div>

			<style>{`
        .login-canvas-root {
          position: absolute;
          width: 100%;
          height: 100%;
          min-height: 280px;
          background: #0d0e0c;
          overflow: hidden;
          isolation: isolate;
        }

        .login-canvas-rail {
          position: absolute;
          left: 0;
          right: 0;
          bottom: 44px;
          height: 400px;
        }

        .login-canvas-row {
          position: absolute;
          left: 40px;
          right: -80px;
          height: 80px;
          padding: 0 16px;
          display: flex;
          align-items: center;
          gap: 16px;
          color: #f6f7f4;
          border-bottom: 1px solid rgba(255, 255, 255, 0.06);
          transform: translateY(80px);
          opacity: 0;
          will-change: transform, opacity;
          animation: login-canvas-row-cycle ${CYCLE_SECONDS}s cubic-bezier(0.32, 0.72, 0, 1) infinite;
        }

        .login-canvas-seam {
          position: absolute;
          left: 0;
          top: 0;
          bottom: 0;
          width: 4px;
        }

        .login-canvas-seam-neon {
          background: #d3f53f;
        }

        .login-canvas-seam-alarm {
          background-image: repeating-linear-gradient(
            to bottom,
            #e5484d 0 7px,
            transparent 7px 12px
          );
          animation: login-canvas-alarm-pulse 1400ms ease-in-out infinite;
        }

        .login-canvas-highlight {
          position: absolute;
          inset: 0;
          background: linear-gradient(
            to right,
            rgba(255, 244, 180, 0.55) 0%,
            rgba(255, 244, 180, 0.18) 60%,
            rgba(255, 244, 180, 0) 100%
          );
          opacity: 0;
          pointer-events: none;
          animation: login-canvas-highlight-cycle ${CYCLE_SECONDS}s cubic-bezier(0.32, 0.72, 0, 1) infinite;
          animation-delay: inherit;
        }

        .login-canvas-row-body {
          position: relative;
          display: flex;
          flex-direction: column;
          gap: 3px;
          min-width: 0;
          padding-left: 8px;
          flex: 1;
        }

        .login-canvas-row-line {
          display: flex;
          align-items: baseline;
          gap: 12px;
          min-width: 0;
        }

        .login-canvas-row-line-sub {
          opacity: 0.5;
        }

        .login-canvas-name {
          font-size: 17px;
          font-weight: 550;
          letter-spacing: -0.011em;
        }

        .login-canvas-order {
          font-size: 13px;
          color: rgba(255, 255, 255, 0.55);
        }

        .login-canvas-action {
          font-size: 14px;
          color: rgba(255, 255, 255, 0.78);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .login-canvas-cost {
          font-size: 14px;
          color: rgba(255, 255, 255, 0.9);
          margin-left: auto;
          padding-right: 100px;
        }

        .login-canvas-mono {
          font-family: var(--font-geist-mono), ui-monospace, Menlo, Consolas, monospace;
          font-variant-numeric: tabular-nums;
        }

        .login-canvas-caption {
          position: absolute;
          left: 40px;
          bottom: 20px;
          font-size: 12px;
          color: rgba(255, 255, 255, 0.45);
          letter-spacing: 0.01em;
          z-index: 2;
        }

        @keyframes login-canvas-row-cycle {
          0% {
            transform: translateY(80px);
            opacity: 0;
          }
          3% {
            transform: translateY(60px);
            opacity: 0.35;
          }
          6% {
            transform: translateY(0);
            opacity: 1;
          }
          15% {
            transform: translateY(0);
            opacity: 1;
          }
          19% {
            transform: translateY(-76px);
            opacity: 1;
          }
          32% {
            transform: translateY(-76px);
            opacity: 1;
          }
          36% {
            transform: translateY(-152px);
            opacity: 1;
          }
          49% {
            transform: translateY(-152px);
            opacity: 1;
          }
          53% {
            transform: translateY(-228px);
            opacity: 1;
          }
          66% {
            transform: translateY(-228px);
            opacity: 1;
          }
          70% {
            transform: translateY(-304px);
            opacity: 1;
          }
          82% {
            transform: translateY(-304px);
            opacity: 1;
          }
          88% {
            transform: translateY(-304px);
            opacity: 0;
          }
          92% {
            transform: translateY(-360px);
            opacity: 0;
          }
          96% {
            transform: translateY(-400px);
            opacity: 0;
          }
          100% {
            transform: translateY(80px);
            opacity: 0;
          }
        }

        @keyframes login-canvas-highlight-cycle {
          0%,
          82% {
            opacity: 0;
          }
          84% {
            opacity: 0.95;
          }
          88% {
            opacity: 0.35;
          }
          92%,
          100% {
            opacity: 0;
          }
        }

        @keyframes login-canvas-alarm-pulse {
          0%,
          100% {
            opacity: 0.55;
          }
          50% {
            opacity: 1;
          }
        }

        @media (max-width: 1023px) {
          .login-canvas-rail {
            height: 300px;
            bottom: -100px;
          }

          .login-canvas-row {
            height: 50px;
            padding: 0 12px;
            left: 0px;
            right: 0px;
            transform: translateY(30px);
          }

          .login-canvas-name {
            font-size: 15px;
          }

          .login-canvas-order {
            font-size: 12px;
          }

          .login-canvas-action {
            font-size: 13px;
          }

          .login-canvas-cost {
            font-size: 13px;
            padding-right: 40px;
          }

          .login-canvas-caption {
            left: 20px;
            bottom: 12px;
          }

          @keyframes login-canvas-row-cycle {
            0% {
              transform: translateY(60px);
              opacity: 0;
            }
            3% {
              transform: translateY(45px);
              opacity: 0.35;
            }
            6% {
              transform: translateY(0);
              opacity: 1;
            }
            15% {
              transform: translateY(0);
              opacity: 1;
            }
            19% {
              transform: translateY(-57px);
              opacity: 1;
            }
            32% {
              transform: translateY(-57px);
              opacity: 1;
            }
            36% {
              transform: translateY(-114px);
              opacity: 1;
            }
            49% {
              transform: translateY(-114px);
              opacity: 1;
            }
            53% {
              transform: translateY(-171px);
              opacity: 1;
            }
            66% {
              transform: translateY(-171px);
              opacity: 1;
            }
            70% {
              transform: translateY(-228px);
              opacity: 1;
            }
            82% {
              transform: translateY(-228px);
              opacity: 1;
            }
            88% {
              transform: translateY(-228px);
              opacity: 0;
            }
            92% {
              transform: translateY(-270px);
              opacity: 0;
            }
            96% {
              transform: translateY(-300px);
              opacity: 0;
            }
            100% {
              transform: translateY(60px);
              opacity: 0;
            }
          }

          @media (prefers-reduced-motion: reduce) {
            .login-canvas-row:nth-child(1) {
              transform: translateY(-228px);
            }

            .login-canvas-row:nth-child(1) .login-canvas-highlight {
              opacity: 0.7;
            }

            .login-canvas-row:nth-child(2) {
              transform: translateY(-171px);
            }

            .login-canvas-row:nth-child(3) {
              transform: translateY(-114px);
            }

            .login-canvas-row:nth-child(4) {
              transform: translateY(-57px);
            }

            .login-canvas-row:nth-child(5) {
              transform: translateY(0);
            }

            .login-canvas-row:nth-child(6) {
              transform: translateY(60px);
              opacity: 0;
            }
          }
        }

        @media (prefers-reduced-motion: reduce) {
          .login-canvas-row,
          .login-canvas-highlight,
          .login-canvas-seam-alarm {
            animation: none !important;
          }

          .login-canvas-row {
            opacity: 1;
          }

          @media (min-width: 1024px) {
            .login-canvas-row:nth-child(1) {
              transform: translateY(-304px);
            }

            .login-canvas-row:nth-child(1) .login-canvas-highlight {
              opacity: 0.7;
            }

            .login-canvas-row:nth-child(2) {
              transform: translateY(-228px);
            }

            .login-canvas-row:nth-child(3) {
              transform: translateY(-152px);
            }

            .login-canvas-row:nth-child(4) {
              transform: translateY(-76px);
            }

            .login-canvas-row:nth-child(5) {
              transform: translateY(0);
            }

            .login-canvas-row:nth-child(6) {
              transform: translateY(80px);
              opacity: 0;
            }
          }
        }
      `}</style>
		</div>
	);
}
