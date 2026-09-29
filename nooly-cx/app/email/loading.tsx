export default function EmailLoading() {
	return (
		<div className="flex h-dvh overflow-hidden bg-canvas font-sans">
			<div className="hidden w-60 shrink-0 border-r border-zinc-200 bg-canvas lg:block" />
			<div className="flex min-w-0 flex-1">
				<div className="hidden w-52 shrink-0 flex-col gap-2 border-r border-zinc-200 p-3 lg:flex">
					<div className="h-4 w-16 rounded bg-zinc-200" />
					<div className="h-8 rounded-lg bg-zinc-100" />
					<div className="h-8 rounded-lg bg-zinc-100" />
					<div className="h-8 rounded-lg bg-zinc-100" />
					<div className="h-8 rounded-lg bg-zinc-100" />
				</div>
				<div className="flex w-full flex-col border-r border-zinc-200 lg:w-[22rem]">
					<div className="space-y-2 border-b border-zinc-200 p-3">
						<div className="h-8 rounded-lg bg-zinc-100" />
						<div className="grid grid-cols-2 gap-2">
							<div className="h-8 rounded-lg bg-zinc-100" />
							<div className="h-8 rounded-lg bg-zinc-100" />
						</div>
					</div>
					<div className="space-y-px p-3">
						{Array.from({ length: 8 }, (_, index) => (
							<div key={index} className="space-y-2 border-b border-zinc-100 py-3">
								<div className="h-3 w-2/3 rounded bg-zinc-200" />
								<div className="h-3 w-1/2 rounded bg-zinc-100" />
								<div className="h-3 w-full rounded bg-zinc-100" />
							</div>
						))}
					</div>
				</div>
				<div className="hidden min-w-0 flex-1 flex-col gap-3 p-5 lg:flex">
					<div className="h-4 w-48 rounded bg-zinc-200" />
					<div className="h-40 rounded-xl bg-zinc-100" />
				</div>
			</div>
		</div>
	);
}
