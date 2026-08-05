"use client";

import { useState } from "react";

const TICKER_ITEMS = [
	"SUPPORT ADMIN — AUTHORIZED STAFF ONLY",
	"BATCH 006 QUEUE LIVE",
	"SUPPORT ADMIN — AUTHORIZED STAFF ONLY",
	"BATCH 006 QUEUE LIVE",
];

export default function Home() {
	const [showPassword, setShowPassword] = useState(false);
	const [status, setStatus] = useState<"idle" | "loading">("idle");
	const [email, setEmail] = useState("");

	function handleSubmit(e: React.FormEvent) {
		e.preventDefault();
		setStatus("loading");
		setTimeout(() => setStatus("idle"), 1400);
	}

	return (
		<div className="flex min-h-screen flex-col bg-[#FAF7EF] font-sans">
			{/* Main */}
			<main className="flex flex-1 flex-col lg:flex-row">
				{/* Left: Login panel */}
				<section className="flex flex-1 items-center justify-center px-6 py-14 sm:px-10">
					<div className="w-full max-w-sm">
						<div className="mb-8">
							<h2 className="text-2xl font-bold tracking-tight text-black">
								Nooly Support
							</h2>
							<p className="mt-1 text-sm text-zinc-600">
								Access is by invitation.
							</p>
						</div>

						<form onSubmit={handleSubmit} className="flex flex-col gap-4">
							<label className="flex flex-col gap-1.5">
								<span className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
									Work email
								</span>
								<input
									type="email"
									required
									value={email}
									onChange={(e) => setEmail(e.target.value)}
									placeholder="you@drinknooly.com"
									className="rounded-lg border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-black placeholder:text-zinc-400 outline-none transition-colors focus:border-black focus:ring-2 focus:ring-black/10"
								/>
							</label>

							<label className="flex flex-col gap-1.5">
								<span className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
									Password
								</span>
								<div className="relative">
									<input
										type={showPassword ? "text" : "password"}
										required
										placeholder="••••••••••"
										className="w-full rounded-lg border border-zinc-300 bg-white px-3.5 py-2.5 pr-16 text-sm text-black placeholder:text-zinc-400 outline-none transition-colors focus:border-black focus:ring-2 focus:ring-black/10"
									/>
									<button
										type="button"
										onClick={() => setShowPassword((s) => !s)}
										className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-zinc-500 hover:text-black">
										{showPassword ? "Hide" : "Show"}
									</button>
								</div>
							</label>

							<div className="flex items-center justify-between text-xs">
								<label className="flex items-center gap-2 text-zinc-600">
									<input
										type="checkbox"
										defaultChecked
										className="h-3.5 w-3.5 rounded border-zinc-300 accent-black"
									/>
									Keep me signed in
								</label>
								<a
									href="#"
									className="font-semibold text-black hover:underline">
									Forgot password?
								</a>
							</div>

							<button
								type="submit"
								disabled={status === "loading"}
								className="mt-2 flex h-12 w-full items-center justify-center rounded-full bg-black px-5 text-sm font-semibold text-[#F5D949] transition-colors hover:bg-[#1a1a1a] disabled:opacity-70">
								{status === "loading" ? "Signing in…" : "Sign in"}
							</button>
						</form>

						<div className="my-6 flex items-center gap-3">
							<span className="h-px flex-1 bg-zinc-200" />
							<span className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
								Or
							</span>
							<span className="h-px flex-1 bg-zinc-200" />
						</div>

						<button
							type="button"
							className="flex h-12 w-full items-center justify-center gap-2 rounded-full border border-zinc-300 bg-white px-5 text-sm font-medium text-black transition-colors hover:bg-zinc-50">
							Continue with Google Workspace
						</button>

						<p className="mt-8 text-center text-xs leading-5 text-zinc-500">
							For authorized Nooly support staff only. Trouble signing in?{" "}
							<a
								href="mailto:it@drinknooly.com"
								className="font-semibold text-black hover:underline">
								it@drinknooly.com
							</a>
						</p>
					</div>
				</section>

				{/* Right: Queue panel */}
				<section className="relative flex flex-1 flex-col justify-between overflow-hidden bg-black px-8 py-14 text-white sm:px-14 lg:py-20">
					{/* Support Facts — nutrition-label nod */}
				</section>
			</main>
		</div>
	);
}
