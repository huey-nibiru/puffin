"use client";

import { useTicketMobile } from "../shell/ticket-mobile";

export function OpenMailDetailsButton() {
	const { openDetails } = useTicketMobile();
	return (
		<button
			type="button"
			onClick={openDetails}
			className="inline-flex items-center rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-0.5 text-[12px] font-medium text-zinc-700 hover:border-zinc-300 hover:bg-zinc-100 lg:hidden">
			Details
		</button>
	);
}
