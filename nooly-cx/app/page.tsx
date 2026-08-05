"use client";

import { useState } from "react";

export default function Home() {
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

						<button
							type="button"
							className="flex h-12 w-full items-center justify-center gap-2 rounded-full border border-zinc-300 bg-white px-5 text-sm font-medium text-black transition-colors hover:bg-zinc-50">
							Continue with Google
						</button>

						<p className="mt-8 text-center text-xs leading-5 text-zinc-500">
							Need Access? Ask your team owner.{" "}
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
