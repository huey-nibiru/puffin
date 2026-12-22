import { describe, expect, it } from "vitest";
import {
	openViewIncludesUnfiledMail,
	type TicketViewFilter,
} from "@/app/ticket-queue/queue/ticket-view-filters";

const openAny: TicketViewFilter = {
	assigned_to: "any",
	priority: "any",
	status: "open",
	category: "any",
};

describe("openViewIncludesUnfiledMail", () => {
	it("includes new conversations on Open tickets", () => {
		expect(openViewIncludesUnfiledMail(openAny)).toBe(true);
	});

	it("includes new conversations on Unassigned", () => {
		expect(
			openViewIncludesUnfiledMail({ ...openAny, assigned_to: "unassigned" }),
		).toBe(true);
	});

	it("leaves Mine and ticket-only filters unchanged", () => {
		expect(openViewIncludesUnfiledMail({ ...openAny, assigned_to: "me" })).toBe(
			false,
		);
		expect(
			openViewIncludesUnfiledMail({ ...openAny, category: "refund_request" }),
		).toBe(false);
		expect(openViewIncludesUnfiledMail({ ...openAny, status: "closed" })).toBe(
			false,
		);
		expect(openViewIncludesUnfiledMail(null)).toBe(false);
	});
});
