import Image from "next/image";

export function PuffinGraphic({ className }: { className?: string }) {
	return (
		<Image
			src="/puffin.png"
			alt=""
			width={408}
			height={612}
			className={className}
		/>
	);
}

const TICKETS = [
	{
		name: "Maya Chen",
		topic: "Damaged jar",
		order: "#4821",
		age: "2m",
		active: true,
	},
	{
		name: "Jonah Hale",
		topic: "Where is my order",
		order: "#4790",
		age: "18m",
		active: false,
	},
	{
		name: "Priya Shah",
		topic: "Skip next delivery",
		order: "#4774",
		age: "1h",
		active: false,
	},
	{
		name: "Ellis Ward",
		topic: "Wrong scent",
		order: "#4761",
		age: "3h",
		active: false,
	},
];

export function DeskFrame() {
	return (
		<div className="overflow-hidden rounded-2xl border border-[#171513]/10 bg-white shadow-[0_24px_60px_rgb(23_21_19/0.14)]">
			<div className="flex h-10 items-center gap-1.5 border-b border-[#171513]/8 bg-[#F7F4EE] px-3">
				<span className="size-2.5 rounded-full bg-[#E23D32]" />
				<span className="size-2.5 rounded-full bg-[#F0C14A]" />
				<span className="size-2.5 rounded-full bg-[#7D92A3]" />
				<span className="ml-2 text-xs font-medium text-[#4E6272]">Northline</span>
			</div>
			<div className="grid min-h-[340px] grid-cols-1 sm:grid-cols-[minmax(0,1fr)_190px] md:grid-cols-[132px_minmax(0,1fr)_196px]">
				<aside className="hidden border-r border-[#171513]/8 bg-[#171513] px-3 py-4 text-white md:block">
					<div className="mb-4 flex items-center gap-2">
						<PuffinGraphic className="h-7 w-auto shrink-0" />
						<span className="text-xs font-semibold tracking-wide">Puffin</span>
					</div>
					<p className="text-[10px] font-medium uppercase tracking-[0.14em] text-white/40">
						Queue
					</p>
					<ul className="mt-2 space-y-1 text-xs">
						<li className="rounded-md bg-white/10 px-2 py-1.5 text-[#F0C14A]">Open · 4</li>
						<li className="px-2 py-1.5 text-white/70">My tickets</li>
						<li className="px-2 py-1.5 text-white/70">Snoozed</li>
					</ul>
				</aside>
				<div className="hidden border-r border-[#171513]/8 sm:block">
					{TICKETS.map((ticket) => (
						<div
							key={ticket.order}
							className={
								ticket.active
									? "border-l-2 border-[#F15A22] bg-[#F15A22]/8 px-3 py-3"
									: "border-l-2 border-transparent px-3 py-3"
							}>
							<div className="flex items-baseline justify-between gap-2">
								<p className="truncate text-sm font-medium text-[#171513]">{ticket.name}</p>
								<span className="shrink-0 text-[10px] text-[#7D92A3]">{ticket.age}</span>
							</div>
							<p className="mt-0.5 truncate text-xs text-[#4E6272]">
								{ticket.topic} · {ticket.order}
							</p>
						</div>
					))}
				</div>
				<div className="bg-[#FFFCF8] px-3 py-3">
					<p className="text-[10px] font-medium uppercase tracking-[0.14em] text-[#7D92A3]">
						Order #4821
					</p>
					<p className="mt-1 text-sm font-semibold text-[#171513]">Coastal Candle</p>
					<p className="text-xs text-[#4E6272]">Sea Salt · $28.00</p>
					<div className="mt-3 rounded-xl border border-[#F15A22]/30 bg-[#F15A22]/8 p-2.5">
						<p className="text-[10px] font-medium uppercase tracking-[0.14em] text-[#D84315]">
							Proposed
						</p>
						<p className="mt-1 text-sm font-semibold text-[#171513]">Refund $28.00</p>
						<p className="mt-0.5 text-[11px] text-[#4E6272]">Waiting for approval</p>
					</div>
					<p className="mt-3 text-[10px] font-medium uppercase tracking-[0.14em] text-[#7D92A3]">
						Draft reply
					</p>
					<p className="mt-1 text-[11px] leading-4 text-[#171513]/80">
						I&apos;m sorry the jar arrived cracked. I can refund the $28, or send a
						replacement. Which do you prefer?
					</p>
				</div>
			</div>
		</div>
	);
}
