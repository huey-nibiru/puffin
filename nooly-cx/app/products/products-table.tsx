import Link from "next/link";
import { formatCurrency } from "@/app/ticket-queue/_shared/format";
import type {
	ListedProduct,
	ProductListDirection,
	ProductListSort,
} from "@/lib/shopify/products";

type ProductsTableProps = {
	products: ListedProduct[];
	sort: ProductListSort | null;
	direction: ProductListDirection;
	totalCount: number;
	pageInfo: {
		hasNextPage: boolean;
		hasPreviousPage: boolean;
		startCursor: string | null;
		endCursor: string | null;
	};
};

export function ProductsTable({
	products,
	sort,
	direction,
	totalCount,
	pageInfo,
}: ProductsTableProps) {
	if (products.length === 0) {
		return (
			<div className="flex flex-1 items-center justify-center px-6 text-sm text-zinc-500">
				No products found.
			</div>
		);
	}

	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<div className="min-h-0 flex-1 overflow-auto">
				<table className="w-full min-w-[720px] border-collapse text-left text-[13px]">
					<colgroup>
						<col className="w-[88px]" />
						<col />
						<col className="w-[22%]" />
						<col className="w-[22%]" />
					</colgroup>
					<thead className="sticky top-0 z-10 bg-surface-muted">
						<tr className="border-b border-zinc-200">
							<HeaderCell>Image</HeaderCell>
							<HeaderCell>Name</HeaderCell>
							<SortHeader
								label="Price"
								column="price"
								sort={sort}
								direction={direction}
								align="right"
							/>
							<SortHeader
								label="Availability"
								column="availability"
								sort={sort}
								direction={direction}
								align="right"
							/>
						</tr>
					</thead>
					<tbody>
						{products.map((product) => (
							<tr
								key={product.id}
								className="border-b border-zinc-100 last:border-b-0 hover:bg-zinc-50/80">
								<td className="border-r border-zinc-100 px-4 py-2">
									<ProductThumb product={product} />
								</td>
								<td className="border-r border-zinc-100 px-4 py-2.5 font-medium text-foreground">
									{product.name}
								</td>
								<td className="border-r border-zinc-100 px-4 py-2.5 text-right tabular-nums text-zinc-800">
									{formatPrice(product)}
								</td>
								<td className="px-4 py-2.5 text-right tabular-nums text-zinc-800">
									<Availability product={product} />
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>

			<div className="flex items-center justify-between border-t border-zinc-200 px-4 py-3 text-[13px] text-zinc-500">
				<span>
					{products.length.toLocaleString()} of {totalCount.toLocaleString()}{" "}
					products
				</span>
				<div className="flex items-center gap-2">
					{pageInfo.hasPreviousPage && pageInfo.startCursor ? (
						<PageLink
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

function ProductThumb({ product }: { product: ListedProduct }) {
	if (!product.imageUrl) {
		return (
			<span className="flex h-11 w-11 items-center justify-center rounded-md border border-zinc-200 bg-zinc-50 text-[10px] text-zinc-400">
				No image
			</span>
		);
	}

	return (
		<img
			src={product.imageUrl}
			alt={product.imageAlt ?? product.name}
			width={44}
			height={44}
			className="h-11 w-11 rounded-md object-cover"
		/>
	);
}

function formatPrice(product: ListedProduct): string {
	const min = formatCurrency(product.priceMin, product.currencyCode);
	if (product.priceMax <= product.priceMin) return min;
	return `${min} – ${formatCurrency(product.priceMax, product.currencyCode)}`;
}

function Availability({ product }: { product: ListedProduct }) {
	if (!product.tracksInventory) {
		return <span className="text-zinc-400">Not tracked</span>;
	}
	if (product.inventory === 0) {
		return <span className="text-zinc-400">Out of stock</span>;
	}
	return <span>{product.inventory.toLocaleString()}</span>;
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
	sort,
	direction,
	align = "left",
}: {
	label: string;
	column: ProductListSort;
	sort: ProductListSort | null;
	direction: ProductListDirection;
	align?: "left" | "right";
}) {
	const isActive = sort === column;
	const nextDirection: ProductListDirection =
		isActive && direction === "desc" ? "asc" : "desc";
	const href = productsHref({ sort: column, direction: nextDirection });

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
	direction: ProductListDirection | null;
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

function PageLink({
	children,
	sort,
	direction,
	after,
	before,
}: {
	children: React.ReactNode;
	sort: ProductListSort | null;
	direction: ProductListDirection;
	after?: string;
	before?: string;
}) {
	return (
		<Link
			href={productsHref({ sort, direction, after, before })}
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

function productsHref({
	sort,
	direction,
	after,
	before,
}: {
	sort: ProductListSort | null;
	direction: ProductListDirection;
	after?: string;
	before?: string;
}) {
	const params = new URLSearchParams();
	if (sort) {
		params.set("sort", sort);
		params.set("dir", direction);
	}
	if (after) params.set("after", after);
	if (before) params.set("before", before);
	const query = params.toString();
	return query ? `/products?${query}` : "/products";
}
