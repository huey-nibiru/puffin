import { getTicketDetail } from "./queries";
import { formatWaitingSince } from "./format";
import { ExternalLinkIcon, WarningTriangleIcon } from "./icons";
import { DetectedReasonCardClient } from "./detected-reason-card-client";
import { TicketDetailActions } from "./ticket-detail-actions";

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
						#{ticket.ticketNumber}
						<ExternalLinkIcon className="h-3 w-3 text-zinc-400" />
					</span>
				</div>

				{/* Detected reason */}
				<div className="mt-4">
					<DetectedReasonCardClient
						ticketId={ticket.id}
						actionId={ticket.actionId}
						selectedActionType={ticket.selectedActionType}
						summary={ticket.detectedReason.summary}
						detail={ticket.detectedReason.detail}
					/>
				</div>

				{/* Message + order */}
				<div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2 ">
					<div>
						<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
							Customer message
						</p>
						<div className="mt-2 rounded-xl border border-zinc-200 bg-white p-4 ">
							<div className="flex items-center gap-2">
								<span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-[10px] font-semibold text-zinc-600">
									{initials(ticket.customerName ?? ticket.customerEmail)}
								</span>
								<p className="text-sm font-medium text-black">
									{ticket.customerMessagePreview}
								</p>
							</div>
							{ticket.customerMessageBody !== ticket.customerMessagePreview && (
								<p className="mt-3 text-sm text-zinc-600">
									{ticket.customerMessageBody}
								</p>
							)}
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
											{ticket.order.contents.map((item) => (
												<li key={item.name} className="text-sm text-zinc-700">
													{item.quantity}× {item.name}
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

				{/* Customer */}
				<details className="group mt-6 rounded-xl border border-zinc-200 open:pb-3 bg-white">
					<summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 bg-white">
						<div>
							<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
								Customer
							</p>
							<p className="mt-1 text-sm font-semibold text-black">
								{ticket.customerName ?? ticket.customerEmail}
							</p>
							<p className="text-xs text-zinc-500">
								{ticket.isFirstTimeCustomer
									? "First-time customer"
									: "Returning customer"}
							</p>
						</div>
						<span className="text-zinc-400 transition-transform group-open:rotate-180">
							⌄
						</span>
					</summary>
					<div className="border-t border-zinc-100 px-4 pt-3 text-sm text-zinc-600">
						{ticket.customerEmail}
					</div>
				</details>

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

function initials(name: string) {
	return name
		.split(/[\s@.]+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((part) => part[0]?.toUpperCase())
		.join("");
}
