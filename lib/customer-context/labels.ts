import { TICKET_CATEGORY_LABELS } from "@/app/ticket-queue/_shared/action-types";

const IGNORE_REASON_LABELS: Record<string, string> = {
	order_confirmation: "Order confirmation",
	marketing: "Marketing",
	spam: "Spam",
	vendor: "Vendor",
	out_of_office: "Out of office",
	duplicate: "Duplicate",
	other: "Other",
};

const CATEGORY_TYPES = new Set(Object.keys(TICKET_CATEGORY_LABELS));
const IGNORE_TYPES = new Set(Object.keys(IGNORE_REASON_LABELS));

export function normalizeContextType(
	type: string | null | undefined,
	kind: "category" | "ignore",
): string {
	const value = type?.trim() || "other";
	if (kind === "ignore") return IGNORE_TYPES.has(value) ? value : "other";
	return CATEGORY_TYPES.has(value) ? value : "other";
}

export function contextTypeLabel(type: string): string {
	return (
		TICKET_CATEGORY_LABELS[type] ??
		IGNORE_REASON_LABELS[type] ??
		type.replace(/_/g, " ")
	);
}
