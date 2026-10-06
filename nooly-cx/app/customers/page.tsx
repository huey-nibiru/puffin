import { auth } from "@/lib/auth";
import {
	listCustomers,
	type CustomerListDirection,
	type CustomerListSort,
} from "@/lib/shopify/customers";
import { MobileMenuButton, Sidebar } from "@/app/ticket-queue/shell/sidebar";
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

	let page;
	let error: string | null = null;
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

	return (
		<div className="flex h-dvh overflow-hidden bg-canvas font-sans">
			<Sidebar activeView="customers" />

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
									? search
										? `Results for “${search}”`
										: `${page.totalCount.toLocaleString()} in the store`
									: "Shopify customer list"}
							</p>
						</div>
					</div>
					<CustomerSearch
						query={search}
						sort={sort}
						direction={direction}
					/>
				</div>

				{error || !page ? (
					<div className="flex flex-1 items-center justify-center px-6 text-sm text-zinc-500">
						{error ?? "Shopify customers could not be loaded."}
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
		</div>
	);
}
