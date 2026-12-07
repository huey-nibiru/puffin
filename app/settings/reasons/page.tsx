import { TICKET_CATEGORY_LABELS } from "@/app/ticket-queue/_shared/action-types";

const REASONS: { id: string; body: string }[] = [
	{
		id: "damaged_item",
		body: "The parcel arrived crushed, leaking, or otherwise damaged.",
	},
	{
		id: "missing_item",
		body: "Something from the order was not in the box.",
	},
	{
		id: "refund_request",
		body: "The customer wants money back, in full or in part.",
	},
	{
		id: "wismo",
		body: "They are asking where a parcel is, or for the tracking link.",
	},
	{
		id: "general_inquiry",
		body: "A question about the product, an order, or the store.",
	},
	{
		id: "other",
		body: "A support message that does not fit the reasons above.",
	},
];

export default function ContactReasonsPage() {
	return (
		<div>
			<h2 className="text-lg font-bold tracking-tight text-foreground">
				Contact reasons
			</h2>
			<p className="mt-2 text-sm leading-6 text-zinc-600">
				Every ticket gets one reason. It is chosen from this list when the
				message arrives, and an agent can see it on the ticket. Saved views can
				filter by it.
			</p>
			<ul className="mt-6 divide-y divide-zinc-100 rounded-xl border border-zinc-200">
				{REASONS.map((reason) => (
					<li key={reason.id} className="px-4 py-3.5">
						<p className="text-sm font-medium text-foreground">
							{TICKET_CATEGORY_LABELS[reason.id]}
						</p>
						<p className="mt-0.5 text-sm leading-5 text-zinc-500">{reason.body}</p>
					</li>
				))}
			</ul>
		</div>
	);
}
