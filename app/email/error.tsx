"use client";

export default function EmailError({
	reset,
}: {
	error: Error & { digest?: string };
	reset: () => void;
}) {
	return (
		<div className="flex h-dvh items-center justify-center bg-canvas px-6 font-sans">
			<div className="max-w-sm text-center">
				<p className="text-sm font-medium text-foreground">Email could not be loaded.</p>
				<p className="mt-1 text-[13px] text-zinc-500">
					Refresh the page, or try the inbox again in a moment.
				</p>
				<button
					type="button"
					onClick={reset}
					className="mt-4 rounded-md bg-accent px-3 py-1.5 text-[13px] font-medium text-white hover:bg-accent-hover">
					Try again
				</button>
			</div>
		</div>
	);
}
