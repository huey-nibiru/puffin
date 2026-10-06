import Link from "next/link";
import { SearchIcon } from "@/app/ticket-queue/_shared/icons";
import type {
	CustomerListDirection,
	CustomerListSort,
} from "@/lib/shopify/customers";

type CustomerSearchProps = {
	query: string;
	sort: CustomerListSort;
	direction: CustomerListDirection;
};

export function CustomerSearch({
	query,
	sort,
	direction,
}: CustomerSearchProps) {
	const clearHref = `/customers?${new URLSearchParams({
		sort,
		dir: direction,
	}).toString()}`;

	return (
		<form
			action="/customers"
			method="get"
			className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
			<input type="hidden" name="sort" value={sort} />
			<input type="hidden" name="dir" value={direction} />
			<label className="relative min-w-0 flex-1 sm:flex-none">
				<span className="sr-only">Search customers by name or email</span>
				<SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
				<input
					type="search"
					name="q"
					defaultValue={query}
					placeholder="Search name or email"
					className="w-full rounded-lg border border-zinc-200 bg-surface py-1.5 pl-8 pr-3 text-sm text-foreground outline-none placeholder:text-zinc-400 focus:border-zinc-400 sm:w-64"
				/>
			</label>
			{query ? (
				<Link
					href={clearHref}
					className="shrink-0 text-[13px] text-zinc-500 hover:text-foreground">
					Clear
				</Link>
			) : null}
		</form>
	);
}
