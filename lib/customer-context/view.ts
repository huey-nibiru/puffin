export type CustomerContextView = {
	recorded: boolean;
	kind: string | null;
	portrait: string | null;
	comparison: string | null;
	habits: string[];
	counts: { label: string; count: number }[];
	followUps: string;
	shopify:
		| null
		| { matched: false }
		| {
				matched: true;
				orders: string;
				lifetimeSpend: string;
				rfmGroup: string;
				subscriber: string;
			};
};

export function emptyCustomerContext(): CustomerContextView {
	return {
		recorded: false,
		kind: null,
		portrait: null,
		comparison: null,
		habits: [],
		counts: [],
		followUps: "0 follow-ups",
		shopify: null,
	};
}
