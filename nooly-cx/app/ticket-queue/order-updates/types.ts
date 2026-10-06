export type OrderUpdateListItem = {
	id: string;
	type: "potential_damage";
	status: "new" | "ticketed" | "dismissed";
	orderId: string | null;
	orderName: string;
	customerEmail: string | null;
	customerName: string | null;
	summary: string;
	ticketId: string | null;
	ticketNumber: string | null;
	adminUrl: string | null;
	createdAt: string;
};

export const TYPE_LABELS: Record<OrderUpdateListItem["type"], string> = {
	potential_damage: "Potential damaged order",
};
