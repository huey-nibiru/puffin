import type { ReactNode } from "react";
import { getTicketDetail } from "./queries";
import { formatCurrency, formatWaitingSince } from "./format";
import { ExternalLinkIcon, WarningTriangleIcon } from "./icons";
import { DetectedReasonCardClient } from "./detected-reason-card-client";
import { TicketDetailActions } from "./ticket-detail-actions";
import type { CustomerProfile } from "./queue-types";

type TicketDetailPanelProps = {
	ticketId: string;
};

export async function TicketDetailPanel({ ticketId }: TicketDetailPanelProps) {
	const ticket = await getTicketDetail(ticketId);

	if (!ticket) {
		return (
			<div className="flex flex-1 items-center justify-center text-sm text-zinc-400">
				This ticket couldn't be found.
			</div>
		);
	}

	return (
		<div className="flex h-full flex-1 flex-col overflow-hidden bg-[#f2f3ef]">
			<div className="flex-1 overflow-y-auto px-6 py-5">
				{/* Header */}
				<div className="flex items-baseline justify-between">
					<div className="flex items-baseline gap-3">
						<h2 className="text-xl font-semibold tracking-tight text-black">
							{ticket.customerName ?? ticket.customerEmail}
						</h2>
						<span className="font-mono text-[13px] font-medium text-red-500">
							Waiting {formatWaitingSince(ticket.receivedAt)}
						</span>
					</div>
					{ticket.slaLabel && (
						<span className="font-mono text-xs text-zinc-400">
							{ticket.slaLabel}
						</span>
					)}
				</div>

				<div className="mt-2 flex items-center gap-2">
					<span className="rounded-md border border-zinc-200 px-2.5 py-1 text-[12px] text-zinc-600">
						{ticket.subjectTag}
					</span>
					<span className="flex items-center gap-1 rounded-md border border-zinc-200 px-2.5 py-1 text-[12px] text-zinc-600">
						{ticket.ticketNumber}
						<ExternalLinkIcon className="h-3 w-3 text-zinc-400" />
					</span>
				</div>

				{/* Detected reason */}
				<div className="mt-4">
					<DetectedReasonCardClient
						ticketId={ticket.id}
						actionId={ticket.actionId}
						selectedActionType={ticket.selectedActionType}
						category={ticket.category}
					/>
				</div>

				{/* Message + order */}
				<div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2 ">
					<div>
						<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
							Customer message
						</p>
						<div className="mt-2 rounded-xl border border-zinc-200 bg-white p-4 ">
							<div className="flex items-start gap-2">
								<span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-[10px] font-semibold text-zinc-600">
									{initials(ticket.customerName ?? ticket.customerEmail)}
								</span>
								<p className="whitespace-pre-wrap text-sm text-zinc-700">
									{getLatestMessage(ticket.customerMessageBody) ||
										"No message body on file."}
								</p>
							</div>
						</div>
					</div>

					<div>
						<div className="flex items-center justify-between">
							<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
								Their order
							</p>
							{ticket.order && (
								<p className="text-[11px] text-zinc-400">
									Matched to this order
								</p>
							)}
						</div>
						<div className="mt-2 rounded-xl border border-zinc-200 bg-white p-4">
							{ticket.order ? (
								<>
									<p className="text-sm font-medium text-black">
										#{ticket.order.orderNumber}{" "}
										<span className="font-normal text-zinc-500">
											· {ticket.order.status}
										</span>
									</p>
									<p className="mt-3 text-[11px] font-medium uppercase tracking-wide text-zinc-400">
										Contents
									</p>
									{ticket.order.contents.length === 0 ? (
										<p className="mt-1 text-sm text-zinc-400">
											No line items on file.
										</p>
									) : (
										<ul className="mt-1 space-y-0.5">
											{ticket.order.contents.map((item, index) => (
												<li
													key={`${item.name}-${index}`}
													className="flex items-baseline justify-between gap-3 text-sm text-zinc-700">
													<span>
														{item.quantity}× {item.name}
													</span>
													<span className="shrink-0 text-zinc-500">
														{item.price == null
															? "—"
															: formatCurrency(item.price)}
													</span>
												</li>
											))}
										</ul>
									)}
								</>
							) : (
								<p className="flex items-center gap-2 text-sm text-zinc-500">
									<WarningTriangleIcon className="h-3.5 w-3.5 text-red-400" />
									No matching order found for this customer.
								</p>
							)}
						</div>
					</div>
				</div>

				{/* Reply preview */}
				<div className="mt-6">
					<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
						The reply we'll send
					</p>
					<div className="mt-2 rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-700">
						{ticket.replyDraft ?? (
							<span className="text-zinc-400">
								No reply drafted yet — use "Edit the reply" below to write one.
							</span>
						)}
					</div>
				</div>

				<CustomerProfileSections profile={ticket.customerProfile} />

				{/* Approval outcome */}
				<div className="mt-6">
					<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
						What happens when you approve
					</p>
					<div className="mt-2 rounded-xl border border-zinc-200">
						<div className="px-4 py-4 bg-white">
							<p className="text-sm font-semibold text-black">
								{ticket.approvalOutcome.headline}
							</p>
							{ticket.approvalOutcome.description.map((line, index) => (
								<p
									key={index}
									className={`mt-1 text-sm ${index === ticket.approvalOutcome.description.length - 1 ? "font-medium text-black" : "text-zinc-600"}`}>
									{line}
								</p>
							))}
						</div>

						{ticket.approvalOutcome.warning && (
							<div className="border-t border-zinc-100 px-4 py-4 bg-white">
								<div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5">
									<WarningTriangleIcon className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
									<div>
										<p className="text-sm font-semibold text-red-700">
											{ticket.approvalOutcome.warning.title}
										</p>
										<p className="text-xs text-red-500/80">
											{ticket.approvalOutcome.warning.subtitle}
										</p>
									</div>
								</div>
								<p className="mt-3 text-[11px] font-medium uppercase tracking-wide text-zinc-400">
									Why
								</p>
								<p className="mt-1 text-sm text-zinc-600">
									{ticket.approvalOutcome.warning.why}
								</p>
							</div>
						)}
					</div>
				</div>

				
			</div>

			<TicketDetailActions
				ticketId={ticket.id}
				actionId={ticket.actionId}
				replyDraft={ticket.replyDraft}
				selectedActionType={ticket.selectedActionType}
			/>
		</div>
	);
}

function CustomerProfileSections({ profile }: { profile: CustomerProfile }) {
	return (
		<div className="mt-6">
			<div className="rounded-xl border border-zinc-200 bg-white">
				<ProfileSection label="Contact">
					<ProfileField label="Name" value={profile.name ?? "—"} />
					<ProfileField label="Email" value={profile.email} />
					<ProfileField label="Phone" value={profile.phone ?? "—"} />
					<ProfileField
						label="Customer since"
						value={profile.customerSince ?? "No orders on file"}
					/>
				</ProfileSection>

				<ProfileSection label="What they spend">
					<ProfileField label="Orders" value={String(profile.orderCount)} />
					<ProfileField
						label="Most popular item"
						value={profile.mostPopularItem ?? "—"}
					/>
				</ProfileSection>

				<ProfileSection label="Tags">
					{profile.tags.length === 0 ? (
						<p className="text-sm text-zinc-400">No tags on file.</p>
					) : (
						<div className="flex flex-wrap gap-1.5">
							{profile.tags.map((tag) => (
								<span
									key={tag}
									className="rounded-md border border-zinc-200 px-2 py-0.5 text-xs text-zinc-600">
									{tag}
								</span>
							))}
						</div>
					)}
				</ProfileSection>

				<ProfileSection label="What we've sent them" last>
					<ProfileField label="Tickets" value={String(profile.ticketCount)} />
					<ProfileField
						label="Replacements sent"
						value={String(profile.replacementsSent)}
					/>
					<ProfileField
						label="Refunds sent"
						value={formatCurrency(profile.refundsSent)}
					/>
				</ProfileSection>
			</div>
		</div>
	);
}

function ProfileSection({
	label,
	children,
	last = false,
}: {
	label: string;
	children: ReactNode;
	last?: boolean;
}) {
	return (
		<div className={`space-y-3 p-4 ${last ? "" : "border-b border-zinc-100"}`}>
			<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
				{label}
			</p>
			{children}
		</div>
	);
}

function ProfileField({ label, value }: { label: string; value: string }) {
	return (
		<div>
			<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
				{label}
			</p>
			<p className="mt-0.5 text-sm text-zinc-700">{value}</p>
		</div>
	);
}

function getLatestMessage(body: string | null | undefined): string {
	if (!body) return "";

	// Patterns that mark the start of a quoted/previous message in the thread.
	const quoteStartPatterns = [
		/^[ \t]*>.*$/m, // lines starting with ">" (standard quote marker)
		/^[ \t]*On .{0,150} wrote:[ \t]*$/m, // "On <date>, <name> wrote:"
		/^[ \t]*-{2,}[ \t]*Original Message[ \t]*-{2,}/im, // "----- Original Message -----"
		/^[ \t]*From:[ \t].+\n(?:[ \t]*Sent|[ \t]*Date):/im, // Outlook-style header block
	];

	let cutIndex = body.length;
	for (const pattern of quoteStartPatterns) {
		const match = body.match(pattern);
		if (match && match.index !== undefined && match.index < cutIndex) {
			cutIndex = match.index;
		}
	}

	let latest = body.slice(0, cutIndex).trimEnd();

	// Strip trailing mobile signature lines like "Sent from my iPhone"
	latest = latest.replace(
		/\n?[ \t]*Sent from my (iPhone|iPad|Android|Galaxy|Samsung)[^\n]*$/i,
		"",
	);

	return latest.trim();
}

function initials(name: string) {
	return name
		.split(/[\s@.]+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((part) => part[0]?.toUpperCase())
		.join("");
}
