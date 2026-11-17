import Link from "next/link";
import { formatCurrency } from "@/app/ticket-queue/_shared/format";
import type {
	CustomerListDirection,
	CustomerListSort,
	ListedCustomer,
} from "@/lib/shopify/customers";

type CustomersTableProps = {
	customers: ListedCustomer[];
	search?: string;
	sort: CustomerListSort;
	direction: CustomerListDirection;
	totalCount: number;
	pageInfo: {
		hasNextPage: boolean;
		hasPreviousPage: boolean;
		startCursor: string | null;
		endCursor: string | null;
	};
};

export function CustomersTable({
	customers,
	search = "",
	sort,
	direction,
	totalCount,
	pageInfo,
}: CustomersTableProps) {
	if (customers.length === 0) {
		return (
			<div className="flex flex-1 items-center justify-center px-6 text-sm text-zinc-500">
				{search
					? `No customers match “${search}”.`
					: "No customers found."}
			</div>
		);
	}

	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<div className="min-h-0 flex-1 overflow-auto">
				<table className="w-full min-w-[880px] border-collapse text-left text-[13px]">
					<colgroup>
						<col className="w-[20%]" />
						<col className="w-[22%]" />
						<col className="w-[16%]" />
						<col className="w-[18%]" />
						<col className="w-[10%]" />
						<col className="w-[14%]" />
					</colgroup>
					<thead className="sticky top-0 z-10 bg-surface-muted">
						<tr className="border-b border-zinc-200">
							<HeaderCell>Customer name</HeaderCell>
							<HeaderCell>Customer email</HeaderCell>
							<HeaderCell>Email subscription</HeaderCell>
							<HeaderCell>Location</HeaderCell>
							<SortHeader
								label="Orders"
								column="orders"
								search={search}
								sort={sort}
								direction={direction}
								align="right"
							/>
							<SortHeader
								label="Amount spent"
								column="spent"
								search={search}
								sort={sort}
								direction={direction}
								align="right"
							/>
						</tr>
					</thead>
					<tbody>
						{customers.map((customer) => (
							<tr
								key={customer.id}
								className="border-b border-zinc-100 last:border-b-0 hover:bg-zinc-50/80">
								<td className="border-r border-zinc-100 px-4 py-2.5 font-medium text-foreground">
									{customer.name}
								</td>
								<td className="max-w-0 border-r border-zinc-100 px-4 py-2.5 text-zinc-600">
									<span className="block truncate" title={customer.email ?? undefined}>
										{customer.email ?? "—"}
									</span>
								</td>
								<td className="border-r border-zinc-100 px-4 py-2.5">
									<SubscriptionBadge status={customer.emailSubscription} />
								</td>
								<td className="border-r border-zinc-100 px-4 py-2.5 text-zinc-600">
									{customer.location ?? "—"}
								</td>
								<td className="border-r border-zinc-100 px-4 py-2.5 text-right tabular-nums text-zinc-800">
									{customer.orderCount}
								</td>
								<td className="px-4 py-2.5 text-right tabular-nums text-zinc-800">
									{formatCurrency(customer.amountSpent, customer.currencyCode)}
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>

			<div className="flex items-center justify-between border-t border-zinc-200 px-4 py-3 text-[13px] text-zinc-500">
				<span>
					{search
						? `${customers.length.toLocaleString()} matching customers`
						: `${customers.length.toLocaleString()} of ${totalCount.toLocaleString()} customers`}
				</span>
				<div className="flex items-center gap-2">
					{pageInfo.hasPreviousPage && pageInfo.startCursor ? (
						<PageLink
							search={search}
							sort={sort}
							direction={direction}
							before={pageInfo.startCursor}>
							Previous
						</PageLink>
					) : (
						<DisabledPageLink>Previous</DisabledPageLink>
					)}
					{pageInfo.hasNextPage && pageInfo.endCursor ? (
						<PageLink
							search={search}
							sort={sort}
							direction={direction}
							after={pageInfo.endCursor}>
							Next
						</PageLink>
					) : (
						<DisabledPageLink>Next</DisabledPageLink>
					)}
				</div>
			</div>
		</div>
	);
}

function HeaderCell({
	children,
	align = "left",
	ariaSort,
}: {
	children: React.ReactNode;
	align?: "left" | "right";
	ariaSort?: "ascending" | "descending" | "none";
}) {
	return (
		<th
			scope="col"
			aria-sort={ariaSort}
			className={`border-r border-zinc-200 px-4 py-2 text-[11px] font-medium uppercase tracking-wide text-zinc-400 last:border-r-0 ${
				align === "right" ? "text-right" : "text-left"
			}`}>
			{children}
		</th>
	);
}

function SortHeader({
	label,
	column,
	search,
	sort,
	direction,
	align = "left",
}: {
	label: string;
	column: CustomerListSort;
	search: string;
	sort: CustomerListSort;
	direction: CustomerListDirection;
	align?: "left" | "right";
}) {
	const isActive = sort === column;
	const nextDirection: CustomerListDirection =
		isActive && direction === "desc" ? "asc" : "desc";
	const href = customersHref({
		search,
		sort: column,
		direction: nextDirection,
	});

	return (
		<HeaderCell
			align={align}
			ariaSort={
				isActive
					? direction === "asc"
						? "ascending"
						: "descending"
					: "none"
			}>
			<Link
				href={href}
				aria-label={`Sort by ${label}, ${
					nextDirection === "asc" ? "lowest first" : "highest first"
				}`}
				className={`inline-flex items-center gap-1 hover:text-zinc-700 ${
					align === "right" ? "flex-row-reverse" : ""
				} ${isActive ? "text-zinc-700" : ""}`}>
				{label}
				<SortChevron active={isActive} direction={isActive ? direction : null} />
			</Link>
		</HeaderCell>
	);
}

function SortChevron({
	active,
	direction,
}: {
	active: boolean;
	direction: CustomerListDirection | null;
}) {
	return (
		<svg
			viewBox="0 0 12 12"
			fill="none"
			className={`h-3 w-3 ${active ? "text-zinc-700" : "text-zinc-300"}`}
			aria-hidden>
			<path
				d="M3 7.5L6 10L9 7.5"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
				strokeLinejoin="round"
				opacity={direction === "asc" ? 0.35 : 1}
			/>
			<path
				d="M3 4.5L6 2L9 4.5"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
				strokeLinejoin="round"
				opacity={direction === "desc" ? 0.35 : 1}
			/>
		</svg>
	);
}

function SubscriptionBadge({
	status,
}: {
	status: ListedCustomer["emailSubscription"];
}) {
	const subscribed = status === "subscribed";
	return (
		<span
			className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
				subscribed
					? "bg-emerald-100 text-emerald-800"
					: "bg-zinc-100 text-zinc-600"
			}`}>
			{subscribed ? "Subscribed" : "Unsubscribed"}
		</span>
	);
}

function PageLink({
	children,
	search,
	sort,
	direction,
	after,
	before,
}: {
	children: React.ReactNode;
	search: string;
	sort: CustomerListSort;
	direction: CustomerListDirection;
	after?: string;
	before?: string;
}) {
	return (
		<Link
			href={customersHref({ search, sort, direction, after, before })}
			className="rounded-lg border border-zinc-200 bg-surface px-3 py-1.5 text-[13px] font-medium text-foreground transition-colors hover:bg-zinc-50">
			{children}
		</Link>
	);
}

function DisabledPageLink({ children }: { children: React.ReactNode }) {
	return (
		<span className="rounded-lg border border-zinc-100 px-3 py-1.5 text-[13px] font-medium text-zinc-300">
			{children}
		</span>
	);
}

function customersHref({
	search,
	sort,
	direction,
	after,
	before,
}: {
	search?: string;
	sort: CustomerListSort;
	direction: CustomerListDirection;
	after?: string;
	before?: string;
}) {
	const params = new URLSearchParams({ sort, dir: direction });
	if (search) params.set("q", search);
	if (after) params.set("after", after);
	if (before) params.set("before", before);
	return `/customers?${params.toString()}`;
}
