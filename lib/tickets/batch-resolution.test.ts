import { describe, expect, it } from "vitest";
import { skipReasonForBatchTicket } from "./batch-resolution";

const ready = {
	ticketId: "t1",
	assignedTo: "user-1",
	canEdit: true,
	orderId: "1001",
	cancelled: false,
	fullyRefunded: false,
	alreadyExecuted: false,
	actionType: "issue_refund",
	quantities: [{ index: 0, quantity: 1 }],
};

describe("batch skip reasons", () => {
	it("skips tickets with no unit selection", () => {
		expect(
			skipReasonForBatchTicket({ ...ready, quantities: null }, "issue_refund"),
		).toBe("Choose units on the ticket first.");
	});

	it("skips unclaimed and unmatched tickets", () => {
		expect(
			skipReasonForBatchTicket({ ...ready, assignedTo: null }, "issue_refund"),
		).toMatch(/Unclaimed/);
		expect(
			skipReasonForBatchTicket({ ...ready, orderId: null }, "issue_refund"),
		).toMatch(/No matching/);
	});

	it("allows a claimed ticket with stored units", () => {
		expect(skipReasonForBatchTicket(ready, "issue_refund")).toBeNull();
	});
});
