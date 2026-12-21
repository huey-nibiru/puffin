import { auth } from "@/lib/auth";
import {
	listProducts,
	type ProductListDirection,
	type ProductListSort,
} from "@/lib/shopify/products";
import { DeskFrame } from "@/app/home/desk/frame";
import { MobileMenuButton } from "@/app/ticket-queue/shell/sidebar";
import { ProductsTable } from "./products-table";

type ProductsPageProps = {
	searchParams: Promise<{
		sort?: string;
		dir?: string;
		after?: string;
		before?: string;
	}>;
};

export default async function ProductsPage({
	searchParams,
}: ProductsPageProps) {
	const session = await auth();

	if (!session?.hasAccess) {
		return (
			<div className="flex min-h-screen items-center justify-center bg-surface">
				<p className="text-sm font-medium tracking-wide text-foreground">
					ACCESS DENIED
				</p>
			</div>
		);
	}

	const params = await searchParams;
	const sort: ProductListSort | null =
		params.sort === "price" || params.sort === "availability"
			? params.sort
			: null;
	const direction: ProductListDirection =
		params.dir === "asc" ? "asc" : "desc";

	let page;
	let error: string | null = null;
	try {
		page = await listProducts({
			sort,
			direction,
			after: params.after,
			before: params.before,
		});
	} catch (err) {
		console.error("[ProductsPage] Shopify product list failed:", err);
		error = "Shopify products could not be loaded.";
		page = null;
	}

	return (
		<DeskFrame title="Products" active="products" fill showHeader={false}>
			<main className="flex min-h-0 flex-1 flex-col overflow-hidden bg-surface">
				<div className="border-b border-zinc-200 px-4 py-4 sm:px-10">
					<div className="flex items-center gap-2">
						<MobileMenuButton />
						<h1 className="text-lg font-bold tracking-tight text-foreground">
							Products
						</h1>
					</div>
					<p className="mt-1 text-sm text-zinc-500 max-lg:pl-10">
						{page
							? `${page.totalCount.toLocaleString()} in the store`
							: "Shopify product list"}
					</p>
				</div>

				{error || !page ? (
					<div className="flex flex-1 items-center justify-center px-6 text-sm text-zinc-500">
						{error ?? "Shopify products could not be loaded."}
					</div>
				) : (
					<ProductsTable
						products={page.products}
						sort={sort}
						direction={direction}
						totalCount={page.totalCount}
						pageInfo={page.pageInfo}
					/>
				)}
			</main>
		</DeskFrame>
	);
}

