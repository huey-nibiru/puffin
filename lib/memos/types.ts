export const MEMO_KINDS = ["product", "operation", "logistics"] as const;

export type MemoKind = (typeof MEMO_KINDS)[number];

export const MEMO_KIND_LABELS: Record<MemoKind, string> = {
	product: "Product",
	operation: "Operation",
	logistics: "Logistics",
};

export function isMemoKind(value: string): value is MemoKind {
	return (MEMO_KINDS as readonly string[]).includes(value);
}

export type MemoListItem = {
	id: string;
	title: string;
	kind: MemoKind;
	context: string;
	active: boolean;
	updatedAt: string;
};

export type ActiveMemoOption = {
	id: string;
	title: string;
	kind: MemoKind;
};
