import { auth } from "@/lib/auth";
import { currentBrand } from "@/lib/workspace";
import { saveGuidance } from "../actions";
import { DeskField, DeskForm, fieldClass } from "../desk-form";

export default async function GuidancePage() {
	const session = await auth();
	const brand = currentBrand();
	const isAdmin = session?.role === "admin";

	return (
		<div>
			<h2 className="text-lg font-bold tracking-tight text-foreground">
				Playbook
			</h2>
			<p className="mt-2 text-sm leading-6 text-zinc-600">
				Guidance for drafts on this store. It sets the voice, what to say for
				each kind of ticket, and how a reply is signed. It does not send, and
				it does not change the shop until an agent confirms.
			</p>
			{brand && isAdmin ? (
				<div className="mt-6 rounded-xl border border-zinc-200 bg-surface p-4">
					<DeskForm action={saveGuidance} submitLabel="Save playbook">
						<DeskField label="Signature">
							<textarea
								name="signature"
								rows={3}
								defaultValue={brand.signature}
								className={fieldClass}
							/>
						</DeskField>
						<DeskField label="Playbook">
							<textarea
								name="playbook"
								required
								rows={18}
								defaultValue={brand.playbook}
								className={`${fieldClass} font-mono text-[13px] leading-5`}
							/>
						</DeskField>
					</DeskForm>
				</div>
			) : (
				brand && (
					<div className="mt-6 space-y-4">
						<section className="rounded-xl border border-zinc-200 px-4 py-3">
							<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
								Signature
							</p>
							<p className="mt-1 whitespace-pre-wrap text-sm text-zinc-700">
								{brand.signature.trim() || "No signature yet."}
							</p>
						</section>
						<section className="rounded-xl border border-zinc-200 px-4 py-3">
							<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
								Playbook
							</p>
							<p className="mt-1 whitespace-pre-wrap font-mono text-[13px] leading-5 text-zinc-700">
								{brand.playbook.trim() || "No playbook yet."}
							</p>
						</section>
					</div>
				)
			)}
		</div>
	);
}
