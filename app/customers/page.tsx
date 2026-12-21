import Link from "next/link";
import { auth } from "@/lib/auth";
import {
	listCustomers,
	type CustomerListDirection,
	type CustomerListSort,
} from "@/lib/shopify/customers";
import {
	bindRequestWorkspace,
	currentBrand,
} from "@/lib/workspace";
import { DeskFrame } from "@/app/home/desk/frame";
import { MobileMenuButton } from "@/app/ticket-queue/shell/sidebar";
import { CustomerSearch } from "./customer-search";
import { CustomersTable } from "./customers-table";

type CustomersPageProps = {
	searchParams: Promise<{
		q?: string;
		sort?: string;
		dir?: string;
		after?: string;
		before?: string;
	}>;
};

export default async function CustomersPage({
	searchParams,
}: CustomersPageProps) {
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
	const search = params.q?.trim() ?? "";
	const sort: CustomerListSort = params.sort === "orders" ? "orders" : "spent";
	const direction: CustomerListDirection =
		params.dir === "asc" ? "asc" : "desc";

	let shopDomain: string | null = currentBrand()?.shopifyShopDomain ?? null;
	if (!shopDomain && session.activeWorkspaceId) {
		try {
			shopDomain =
				(await bindRequestWorkspace(session.activeWorkspaceId))
					.shopifyShopDomain ?? null;
		} catch (err) {
			if (!(err instanceof Error) || err.message !== "Workspace not found") {
				throw err;
			}
		}
	}

	let page;
	let error: string | null = null;
	if (shopDomain) {
		try {
			page = await listCustomers({
				search,
				sort,
				direction,
				after: params.after,
				before: params.before,
			});
		} catch (err) {
			console.error("[CustomersPage] Shopify customer list failed:", err);
			error = "Shopify customers could not be loaded.";
			page = null;
		}
	}

	return (
		<DeskFrame title="Customers" active="customers" fill showHeader={false}>
			<main className="flex min-h-0 flex-1 flex-col overflow-hidden bg-surface">
				<div className="flex flex-col gap-3 border-b border-zinc-200 px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-10">
					<div className="flex min-w-0 items-start gap-2">
						<MobileMenuButton className="mt-0.5" />
						<div className="min-w-0">
							<h1 className="text-lg font-bold tracking-tight text-foreground">
								Customers
							</h1>
							<p className="mt-1 text-sm text-zinc-500">
								{page
									? page.restricted
										? page.storeCount != null
											? `${page.storeCount.toLocaleString()} in the store. Customer records are hidden from this app, so this list shows people who have written in.`
											: "Customer records are hidden from this app, so this list shows people who have written in."
										: search
											? `Results for “${search}”`
											: `${page.totalCount.toLocaleString()} in the store`
									: shopDomain
										? "Shopify customer list"
										: "No Shopify store connected"}
							</p>
						</div>
					</div>
					<CustomerSearch
						query={search}
						sort={sort}
						direction={direction}
					/>
				</div>

				{!shopDomain ? (
					<div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
						<p className="text-sm text-zinc-500">
							Customers come from the Shopify store connected to this desk.
						</p>
						<Link
							href="/settings/store"
							className="text-sm font-medium text-foreground underline underline-offset-2">
							Connect this store
						</Link>
					</div>
				) : error || !page ? (
					<div className="flex flex-1 items-center justify-center px-6 text-sm text-zinc-500">
						{error ?? "Shopify customers could not be loaded."}
					</div>
				) : page.restricted && page.customers.length === 0 ? (
					<div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center text-sm text-zinc-500">
						<p>
							{page.storeCount != null
								? `Shopify reports ${page.storeCount.toLocaleString()} customers, and this app is not approved to read those records.`
								: "This app is not approved to read Shopify customer records."}
						</p>
						<p>People appear here after they write in.</p>
					</div>
				) : (
					<CustomersTable
						customers={page.customers}
						search={search}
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
