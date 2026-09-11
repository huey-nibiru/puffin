import { auth } from "@/lib/auth";
import {
	listCustomers,
	type CustomerListDirection,
	type CustomerListSort,
} from "@/lib/shopify/customers";
import { Sidebar } from "@/app/ticket-queue/sidebar";
import { CustomersTable } from "./customers-table";

type CustomersPageProps = {
	searchParams: Promise<{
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
			<div className="flex min-h-screen items-center justify-center bg-white">
				<p className="text-sm font-medium tracking-wide text-black">
					ACCESS DENIED
				</p>
			</div>
		);
	}

	const params = await searchParams;
	const sort: CustomerListSort = params.sort === "orders" ? "orders" : "spent";
	const direction: CustomerListDirection =
		params.dir === "asc" ? "asc" : "desc";

	let page;
	let error: string | null = null;
	try {
		page = await listCustomers({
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
		<div className="flex h-screen overflow-hidden bg-[#FAF7EF] font-sans">
			<Sidebar activeView="customers" />

			<main className="flex min-h-0 flex-1 flex-col overflow-hidden bg-white">
				<div className="border-b border-zinc-200 px-6 py-4 sm:px-10">
					<h1 className="text-lg font-bold tracking-tight text-black">
						Customers
					</h1>
					<p className="mt-1 text-sm text-zinc-500">
						{page
							? `${page.totalCount.toLocaleString()} in the store`
							: "Shopify customer list"}
					</p>
				</div>

				{error || !page ? (
					<div className="flex flex-1 items-center justify-center px-6 text-sm text-zinc-500">
						{error ?? "Shopify customers could not be loaded."}
					</div>
				) : (
					<CustomersTable
						customers={page.customers}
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
