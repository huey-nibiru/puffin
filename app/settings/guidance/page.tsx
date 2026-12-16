import { auth } from "@/lib/auth";
import { refundCapInputValue } from "@/lib/triage/agent-tool";
import type { AgentToolConfig } from "@/lib/triage/agent-tool";
import { bindRequestWorkspace } from "@/lib/workspace";
import { saveAgentTool, saveGuidance } from "../actions";
import { DeskField, DeskForm } from "../desk-form";

const fieldClassName =
	"w-full rounded-lg border border-zinc-200 bg-surface px-3 py-2 text-sm text-foreground outline-none placeholder:text-zinc-400 focus:border-zinc-400";

const HISTORY_RULE =
	"A refund is not proposed when refunded dollars are at least 40% of recent order totals, or the customer's only order was already refunded. Leave the cap empty and the agent will not propose a refund.";

export default async function GuidancePage() {
	const session = await auth();
	const brand = session?.activeWorkspaceId
		? await bindRequestWorkspace(session.activeWorkspaceId)
		: null;
	const isAdmin = session?.role === "admin";
	const agent = brand?.agentTool;

	return (
		<div>
			<h2 className="text-lg font-bold tracking-tight text-foreground">
				AI agent
			</h2>
			<p className="mt-2 text-sm leading-6 text-zinc-600">
				Turn the agent on for the email types it may draft. It proposes an
				action for a person to confirm. It does not send, and it does not
				change the shop until an agent confirms.
			</p>
			{brand && agent ? (
				isAdmin ? (
					<div className="mt-6 rounded-xl border border-zinc-200 bg-surface p-4">
						<DeskForm action={saveAgentTool} submitLabel="Save AI agent">
							<AgentToolFields config={agent} />
						</DeskForm>
					</div>
				) : (
					<div className="mt-6 rounded-xl border border-zinc-200 px-4 py-3">
						<AgentToolFields config={agent} disabled />
					</div>
				)
			) : null}
			<h3 className="mt-8 text-sm font-semibold tracking-tight text-foreground">
				Playbook
			</h3>
			<p className="mt-2 text-sm leading-6 text-zinc-600">
				Guidance for drafts on this store. It sets the voice, what to say for
				each kind of ticket, and how a reply is signed.
			</p>
			{brand && isAdmin ? (
				<div className="mt-6 rounded-xl border border-zinc-200 bg-surface p-4">
					<DeskForm action={saveGuidance} submitLabel="Save playbook">
						<DeskField label="Playbook">
							<textarea
								name="playbook"
								required
								rows={18}
								defaultValue={brand.playbook}
								className={`${fieldClassName} font-mono text-[13px] leading-5`}
							/>
						</DeskField>
						<DeskField label="Signature">
							<textarea
								name="signature"
								rows={3}
								defaultValue={brand.signature}
								className={fieldClassName}
							/>
						</DeskField>
					</DeskForm>
				</div>
			) : (
				brand && (
					<div className="mt-6 space-y-4">
						<section className="rounded-xl border border-zinc-200 px-4 py-3">
							<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
								Playbook
							</p>
							<p className="mt-1 whitespace-pre-wrap font-mono text-[13px] leading-5 text-zinc-700">
								{brand.playbook.trim() || "No playbook yet."}
							</p>
						</section>
						<section className="rounded-xl border border-zinc-200 px-4 py-3">
							<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
								Signature
							</p>
							<p className="mt-1 whitespace-pre-wrap text-sm text-zinc-700">
								{brand.signature.trim() || "No signature yet."}
							</p>
						</section>
					</div>
				)
			)}
		</div>
	);
}

function AgentToolFields({
	config,
	disabled = false,
}: {
	config: AgentToolConfig;
	disabled?: boolean;
}) {
	return (
		<div className="space-y-4">
			<ToolSwitch
				name="enabled"
				label="AI agent"
				help="When off, mail still opens a ticket with no draft and no proposed action."
				defaultChecked={config.enabled}
				disabled={disabled}
			/>
			<div className="space-y-3 border-t border-zinc-200 pt-4">
				<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
					Email types
				</p>
				<ToolSwitch
					name="wismo"
					label="Where is my order"
					defaultChecked={config.wismo}
					disabled={disabled}
				/>
				<ToolSwitch
					name="generalInquiry"
					label="General inquiry"
					defaultChecked={config.generalInquiry}
					disabled={disabled}
				/>
				<ToolSwitch
					name="damagedItem"
					label="Damaged item"
					defaultChecked={config.damagedItem}
					disabled={disabled}
				/>
			</div>
			<DeskField label="Refund cap">
				<input
					name="refundCap"
					inputMode="decimal"
					defaultValue={refundCapInputValue(config.refundCapCents)}
					placeholder="No cap set"
					disabled={disabled}
					className={fieldClassName}
				/>
				<p className="mt-1 text-[11px] leading-4 text-zinc-500">{HISTORY_RULE}</p>
			</DeskField>
		</div>
	);
}

function ToolSwitch({
	name,
	label,
	help,
	defaultChecked,
	disabled,
}: {
	name: string;
	label: string;
	help?: string;
	defaultChecked: boolean;
	disabled?: boolean;
}) {
	return (
		<label className="flex items-start justify-between gap-4">
			<span>
				<span className="block text-sm font-medium text-foreground">{label}</span>
				{help ? (
					<span className="mt-1 block text-[11px] leading-4 text-zinc-500">
						{help}
					</span>
				) : null}
			</span>
			<span className="relative mt-0.5 inline-flex h-5 w-9 shrink-0">
				<input
					type="checkbox"
					name={name}
					role="switch"
					defaultChecked={defaultChecked}
					disabled={disabled}
					className="peer absolute inset-0 z-10 cursor-pointer opacity-0 disabled:cursor-not-allowed"
				/>
				<span className="pointer-events-none h-5 w-9 rounded-full bg-zinc-300 peer-checked:bg-black peer-disabled:opacity-50" />
				<span className="pointer-events-none absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white transition-all peer-checked:left-4" />
			</span>
		</label>
	);
}
