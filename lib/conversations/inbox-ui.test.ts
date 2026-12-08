import { describe, expect, it } from "vitest";
import {
	decodeInboxFilters,
	DEFAULT_INBOX_DISPLAY,
	encodeInboxFilters,
	filterBadgeCount,
	operatorsFor,
	parseInboxDisplay,
	reduceInboxKey,
	type FilterRow,
} from "./inbox-ui";

describe("inbox display options", () => {
	it("falls back to the defaults", () => {
		expect(parseInboxDisplay(null)).toEqual(DEFAULT_INBOX_DISPLAY);
		expect(parseInboxDisplay({ layout: "nope", showReason: false })).toEqual({
			...DEFAULT_INBOX_DISPLAY,
			showReason: false,
		});
	});

	it("keeps a saved list layout and compact rows", () => {
		expect(
			parseInboxDisplay({
				layout: "list",
				rows: "compact",
				groupBy: "customer",
				showTicket: true,
				showLabels: false,
			}),
		).toMatchObject({
			layout: "list",
			rows: "compact",
			groupBy: "customer",
			showTicket: true,
			showLabels: false,
		});
	});
});

describe("inbox filters", () => {
	const rows: FilterRow[] = [
		{ field: "status", operator: "eq", value: "pending" },
		{ field: "hours_waiting", operator: "gt", value: "4" },
	];

	it("round-trips every stored row", () => {
		expect(decodeInboxFilters(encodeInboxFilters(rows))).toEqual(rows);
	});

	it("drops unknown fields and illegal operators", () => {
		expect(
			decodeInboxFilters(
				encodeInboxFilters([
					{ field: "not-a-field", operator: "eq", value: "x" },
					{ field: "status", operator: "before", value: "open" },
				]),
			),
		).toEqual([{ field: "status", operator: "eq", value: "open" }]);
	});

	it("gives dates and numbers their own operators", () => {
		expect(operatorsFor("date")).toContain("before");
		expect(operatorsFor("number")).toContain("gt");
		expect(operatorsFor("status")).not.toContain("gt");
	});

	it("hides the badge for the default open row", () => {
		expect(filterBadgeCount([{ field: "status", operator: "eq", value: "open" }])).toBe(0);
		expect(filterBadgeCount(rows)).toBe(2);
	});
});

describe("inbox keyboard", () => {
	const start = { index: 0, tab: "all" as const };

	it("moves the selection with arrows and j/k", () => {
		const down = reduceInboxKey(start, { key: "ArrowDown", meta: false, ctrl: false }, 4);
		expect(down.state.index).toBe(1);
		expect(down.effect).toEqual({ type: "move", index: 1 });
		const up = reduceInboxKey(down.state, { key: "k", meta: false, ctrl: false }, 4);
		expect(up.state.index).toBe(0);
	});

	it("switches tabs with left and right", () => {
		const next = reduceInboxKey(start, { key: "ArrowLeft", meta: false, ctrl: false }, 4);
		expect(next.effect).toEqual({ type: "tab", tab: "unassigned" });
		const back = reduceInboxKey(next.state, { key: "ArrowRight", meta: false, ctrl: false }, 4);
		expect(back.state.tab).toBe("all");
	});

	it("opens, replies, resolves, selects all, and clears", () => {
		expect(reduceInboxKey(start, { key: "Enter", meta: false, ctrl: false }, 3).effect).toEqual({
			type: "open",
			index: 0,
		});
		expect(reduceInboxKey(start, { key: "r", meta: false, ctrl: false }, 3).effect?.type).toBe(
			"reply",
		);
		expect(reduceInboxKey(start, { key: "n", meta: false, ctrl: false }, 3).effect?.type).toBe(
			"note",
		);
		expect(reduceInboxKey(start, { key: "h", meta: false, ctrl: false }, 3).effect?.type).toBe(
			"pending",
		);
		expect(reduceInboxKey(start, { key: "e", meta: false, ctrl: false }, 3).effect?.type).toBe(
			"resolve",
		);
		expect(
			reduceInboxKey(start, { key: "a", meta: true, ctrl: false }, 3).effect?.type,
		).toBe("select-all");
		expect(reduceInboxKey(start, { key: "Escape", meta: false, ctrl: false }, 3).effect?.type).toBe(
			"clear",
		);
	});
});
