import { auth } from "@/lib/auth";
import {
	AGENT_ACTION_TYPES,
	countInputValue,
	percentInputValue,
	refundCapInputValue,
	type AgentActionType,
	type AgentToolConfig,
} from "@/lib/triage/agent-tool";
import { bindRequestWorkspace } from "@/lib/workspace";
import { ensureWorkspaceGuidance } from "@/lib/triage/load-guidance";
import { DEFAULT_GENERAL_RULES } from "@/lib/triage/agent-guidance";
import {
	saveAgentGuidance,
	saveAgentTool,
	saveGuidance,
} from "../actions";
import { DeskField, DeskForm } from "../desk-form";

const fieldClassName =
	"w-full rounded-lg border border-zinc-200 bg-surface px-3 py-2 text-sm text-foreground outline-none placeholder:text-zinc-400 focus:border-zinc-400";

const HISTORY_RULE =
	"A refund is not proposed when refunded dollars are at least 40% of recent order totals, or the customer's only order was already refunded. Leave the cap empty and the agent will not propose a refund.";

const ACTION_LABELS: Record<AgentActionType, string> = {
	issue_refund: "Refund",
	issue_replacement: "Replacement",
	cancel_order: "Cancel order",
	manage_subscription: "Subscription",
	send_tracking_info: "Tracking reply",
	send_info_reply: "Info reply",
	escalate_to_human: "Escalate",
};

export default async function GuidancePage() {
	const session = await auth();
	const brand = session?.activeWorkspaceId
		? await bindRequestWorkspace(session.activeWorkspaceId)
		: null;
	const agent = brand?.agentTool;
	const guidance = brand ? await ensureWorkspaceGuidance(brand.id) : [];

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
				<div className="mt-6 rounded-xl border border-zinc-200 bg-surface p-4">
					<DeskForm action={saveAgentTool} submitLabel="Save AI agent">
						<AgentToolFields config={agent} />
					</DeskForm>
				</div>
			) : (
				<p className="mt-6 text-sm leading-6 text-zinc-600">
					Connect a Shopify store before the agent can draft for it.
				</p>
			)}

			<h3 className="mt-8 text-sm font-semibold tracking-tight text-foreground">
				Guidance
			</h3>
			<p className="mt-2 text-sm leading-6 text-zinc-600">
				Criteria for when a case matches and what the agent should do. Facts
				stay in the playbook. Approval stays required for this release.
			</p>
			<div className="mt-4 space-y-4">
				{guidance.map((row) => (
					<div
						key={row.id}
						className="rounded-xl border border-zinc-200 bg-surface p-4">
						<DeskForm action={saveAgentGuidance} submitLabel="Save guidance">
							<input type="hidden" name="id" value={row.id} />
							<p className="text-sm font-medium text-foreground">{row.name}</p>
							<label className="mt-3 flex items-center gap-2 text-sm">
								<input
									type="checkbox"
									name="enabled"
									defaultChecked={row.enabled}
								/>
								Enabled
							</label>
							<p className="mt-2 text-[12px] text-zinc-500">
								Requires approval: on
							</p>
							<DeskField label="Trigger">
								<textarea
									name="trigger"
									required
									rows={2}
									defaultValue={row.trigger}
									className={fieldClassName}
								/>
							</DeskField>
							<DeskField label="Instructions">
								<textarea
									name="instructions"
									required
									rows={8}
									defaultValue={row.instructions}
									className={`${fieldClassName} font-mono text-[13px] leading-5`}
								/>
							</DeskField>
							<DeskField label="Escalation">
								<textarea
									name="escalation"
									rows={3}
									defaultValue={row.escalation}
									className={fieldClassName}
								/>
							</DeskField>
						</DeskForm>
					</div>
				))}
			</div>

			<h3 className="mt-8 text-sm font-semibold tracking-tight text-foreground">
				Playbook
			</h3>
			<p className="mt-2 text-sm leading-6 text-zinc-600">
				Knowledge and voice for drafts on this store. Signature, product facts,
				and how a reply is signed.
			</p>
			{brand ? (
				<div className="mt-6 rounded-xl border border-zinc-200 bg-surface p-4">
					<DeskForm action={saveGuidance} submitLabel="Save playbook">
						<DeskField label="General rules">
							<textarea
								name="generalRules"
								rows={3}
								maxLength={1000}
								defaultValue={brand.generalRules || DEFAULT_GENERAL_RULES}
								className={fieldClassName}
							/>
						</DeskField>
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
			) : null}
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
			<p className="text-[12px] text-zinc-500">
				Require approval is on and locked. A person confirms every shop change
				and every send.
			</p>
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
				<ToolSwitch
					name="missingItem"
					label="Missing item"
					defaultChecked={config.missingItem}
					disabled={disabled}
				/>
				<ToolSwitch
					name="refundRequest"
					label="Refund request"
					defaultChecked={config.refundRequest}
					disabled={disabled}
				/>
			</div>
			<div className="space-y-3 border-t border-zinc-200 pt-4">
				<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
					Actions
				</p>
				{AGENT_ACTION_TYPES.map((action) => (
					<ToolSwitch
						key={action}
						name={`action_${action}`}
						label={ACTION_LABELS[action]}
						help={
							action === "issue_refund" ||
							action === "issue_replacement" ||
							action === "cancel_order" ||
							action === "manage_subscription"
								? "A person still confirms before this runs."
								: undefined
						}
						defaultChecked={config.actions[action]}
						disabled={disabled}
					/>
				))}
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
			<DeskField label="Max refund percent of order">
				<input
					name="refundMaxPercent"
					inputMode="decimal"
					defaultValue={percentInputValue(config.refundMaxPercent)}
					placeholder="No percent cap"
					disabled={disabled}
					className={fieldClassName}
				/>
			</DeskField>
			<DeskField label="Daily refund dollar cap">
				<input
					name="dailyRefundCap"
					inputMode="decimal"
					defaultValue={refundCapInputValue(config.dailyRefundCapCents)}
					placeholder="No daily dollar cap"
					disabled={disabled}
					className={fieldClassName}
				/>
			</DeskField>
			<DeskField label="Daily refund count">
				<input
					name="dailyRefundCount"
					inputMode="numeric"
					defaultValue={countInputValue(config.dailyRefundCount)}
					placeholder="No daily count cap"
					disabled={disabled}
					className={fieldClassName}
				/>
			</DeskField>
			<DeskField label="Max replacement value">
				<input
					name="replacementCap"
					inputMode="decimal"
					defaultValue={refundCapInputValue(config.replacementCapCents)}
					placeholder="No replacement cap"
					disabled={disabled}
					className={fieldClassName}
				/>
			</DeskField>
			<DeskField label="Daily replacement count">
				<input
					name="dailyReplacementCount"
					inputMode="numeric"
					defaultValue={countInputValue(config.dailyReplacementCount)}
					placeholder="No daily count cap"
					disabled={disabled}
					className={fieldClassName}
				/>
			</DeskField>
			<DeskField label="Daily replacement value cap">
				<input
					name="dailyReplacementCap"
					inputMode="decimal"
					defaultValue={refundCapInputValue(config.dailyReplacementCapCents)}
					placeholder="No daily value cap"
					disabled={disabled}
					className={fieldClassName}
				/>
			</DeskField>
			<div className="space-y-2 border-t border-zinc-200 pt-4">
				<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
					Action conditions
				</p>
				<ul className="list-disc space-y-1 pl-4 text-[12px] leading-5 text-zinc-600">
					<li>A shop change needs a matched order the writer owns.</li>
					<li>A refund needs selected refundable units and a refund cap.</li>
					<li>A replacement needs selected units and a shipping address.</li>
					<li>Cancel is only proposed when the order is unfulfilled.</li>
					<li>Incomplete damage intake stays an info reply.</li>
				</ul>
			</div>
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
				<span className="pointer-events-none h-5 w-9 rounded-full bg-zinc-300 peer-checked:bg-accent peer-disabled:opacity-50" />
				<span className="pointer-events-none absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-[#ffffff] transition-all peer-checked:left-4" />
			</span>
		</label>
	);
}
