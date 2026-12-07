import { auth } from "@/lib/auth";
import { deskCreationEnabled } from "@/lib/desks";
import { bindRequestWorkspace } from "@/lib/workspace";
import { AddDeskForm } from "../add-desk-form";
import { saveStore } from "../actions";
import { DeskField, DeskForm, fieldClass } from "../desk-form";

export default async function StorePage() {
	const session = await auth();
	const brand = session?.activeWorkspaceId
		? await bindRequestWorkspace(session.activeWorkspaceId)
		: null;
	const isAdmin = session?.role === "admin";

	return (
		<div>
			<h2 className="text-lg font-bold tracking-tight text-foreground">
				Store
			</h2>
			<p className="mt-2 text-sm leading-6 text-zinc-600">
				This desk is the workspace for one Shopify store. Tickets, mail, and
				keys stay here.
			</p>
			<dl className="mt-6 rounded-xl border border-zinc-200 px-4 py-3">
				<dt className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
					Shopify
				</dt>
				<dd className="mt-0.5 text-sm text-zinc-700">
					{brand?.shopifyShopDomain ?? "Not connected"}
				</dd>
			</dl>
			{brand && isAdmin ? (
				<div className="mt-4 rounded-xl border border-zinc-200 bg-surface p-4">
					<DeskForm action={saveStore} submitLabel="Save store">
						<DeskField label="Store name">
							<input
								name="name"
								required
								defaultValue={brand.name}
								className={fieldClass}
							/>
						</DeskField>
						<DeskField label="Sender name">
							<input
								name="supportFromName"
								required
								defaultValue={brand.supportFromName}
								className={fieldClass}
							/>
						</DeskField>
						<DeskField label="Sender email">
							<input
								name="supportFromEmail"
								type="email"
								required
								defaultValue={brand.supportFromEmail}
								className={fieldClass}
							/>
						</DeskField>
						<DeskField label="Ticket prefix">
							<input
								name="ticketPrefix"
								required
								defaultValue={brand.ticketPrefix}
								className={fieldClass}
							/>
						</DeskField>
					</DeskForm>
				</div>
			) : (
				brand && (
					<div className="mt-4 space-y-3 rounded-xl border border-zinc-200 px-4 py-3">
						<Readout label="Store name" value={brand.name} />
						<Readout label="Sender name" value={brand.supportFromName} />
						<Readout label="Sender email" value={brand.supportFromEmail} />
					</div>
				)
			)}
			{isAdmin && deskCreationEnabled() && <AddDeskForm />}
		</div>
	);
}

function Readout({ label, value }: { label: string; value: string }) {
	return (
		<div>
			<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
				{label}
			</p>
			<p className="mt-0.5 text-sm text-zinc-700">{value}</p>
		</div>
	);
}
