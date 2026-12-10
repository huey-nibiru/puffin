import { describe, expect, it } from "vitest";
import { emptyInboxForm, inboxFormSchema, saveButtonState } from "./model";
import {
	csatEligible,
	inboxOwnsMailbox,
	pickRoundRobin,
	ratingChangeAllowed,
	reassignReopened,
	reviewDestination,
	senderExcluded,
} from "./policy";

describe("inbox form schema", () => {
	it("accepts the default inbox and rejects a bad color, delay, and bcc", () => {
		expect(inboxFormSchema.safeParse(emptyInboxForm("yousefmacer inbox")).success).toBe(true);
		const values = emptyInboxForm("yousefmacer inbox");
		expect(inboxFormSchema.safeParse({ ...values, name: "" }).success).toBe(false);
		expect(inboxFormSchema.safeParse({ ...values, name: "x".repeat(81) }).success).toBe(false);
		expect(inboxFormSchema.safeParse({ ...values, bccEmail: "not-an-email" }).success).toBe(false);
		expect(inboxFormSchema.safeParse({ ...values, bccEmail: "" }).success).toBe(true);
		expect(inboxFormSchema.safeParse({ ...values, brandColor: "#12ab" }).success).toBe(false);
		expect(inboxFormSchema.safeParse({ ...values, brandColor: "#12abCD" }).success).toBe(true);
		expect(inboxFormSchema.safeParse({ ...values, sendingDelayMinutes: 10081 }).success).toBe(false);
		expect(inboxFormSchema.safeParse({ ...values, ratingChangeWindowMinutes: 1441 }).success).toBe(false);
		expect(
			inboxFormSchema.safeParse({
				...values,
				excludedSenders: "orders@courier.com\ncourier.com\nnot a domain",
			}).success,
		).toBe(false);
	});

	it("requires an https positive redirect only when review routing is on", () => {
		const values = emptyInboxForm("Inbox");
		expect(inboxFormSchema.safeParse({ ...values, reviewRoutingEnabled: true }).success).toBe(false);
		expect(
			inboxFormSchema.safeParse({
				...values,
				reviewRoutingEnabled: true,
				positiveRedirectUrl: "http://example.com",
			}).success,
		).toBe(false);
		expect(
			inboxFormSchema.safeParse({
				...values,
				reviewRoutingEnabled: true,
				positiveRedirectUrl: "https://www.trustpilot.com/evaluate/yourstore.com",
				negativeRedirectUrl: "https://forms.google.com/your-feedback-form",
			}).success,
		).toBe(true);
	});
});

describe("save button", () => {
	it("stays disabled until the form is dirty, then shows a pending save", () => {
		expect(saveButtonState({ dirty: false, saving: false })).toEqual({
			disabled: true,
			pending: false,
		});
		expect(saveButtonState({ dirty: true, saving: false })).toEqual({
			disabled: false,
			pending: false,
		});
		expect(saveButtonState({ dirty: true, saving: true })).toEqual({
			disabled: true,
			pending: true,
		});
	});
});

describe("inbox mailbox ownership", () => {
	it("treats the only email inbox as the mailbox, and an extra inbox only when the address matches", () => {
		expect(
			inboxOwnsMailbox({
				channelType: "email",
				emailAddress: null,
				gmailMailbox: null,
				emailInboxCount: 1,
			}),
		).toBe(true);
		expect(
			inboxOwnsMailbox({
				channelType: "email",
				emailAddress: null,
				gmailMailbox: "store@gmail.com",
				emailInboxCount: 2,
			}),
		).toBe(false);
		expect(
			inboxOwnsMailbox({
				channelType: "email",
				emailAddress: "Store@gmail.com",
				gmailMailbox: "store@gmail.com",
				emailInboxCount: 2,
			}),
		).toBe(true);
		expect(
			inboxOwnsMailbox({
				channelType: "chat",
				emailAddress: "store@gmail.com",
				gmailMailbox: "store@gmail.com",
				emailInboxCount: 1,
			}),
		).toBe(false);
	});
});

describe("excluded senders", () => {
	const rules = ["orders@courier.com", "courier.com"];

	it("matches an address, its domain, and subdomains", () => {
		expect(senderExcluded("orders@courier.com", rules)).toBe(true);
		expect(senderExcluded("Orders@Courier.com", rules)).toBe(true);
		expect(senderExcluded("person@courier.com", rules)).toBe(true);
		expect(senderExcluded("alerts@mail.courier.com", rules)).toBe(true);
		expect(senderExcluded("person@courier.com.evil.test", rules)).toBe(false);
		expect(senderExcluded("person@other.com", rules)).toBe(false);
	});
});

describe("CSAT eligibility", () => {
	it("skips disabled inboxes, excluded senders, and conversations without an allowed label", () => {
		expect(
			csatEligible({
				enabled: false,
				sender: "a@b.com",
				excludedSenders: [],
				conversationLabelIds: [],
				allowedLabelIds: [],
			}),
		).toBe(false);
		expect(
			csatEligible({
				enabled: true,
				sender: "a@shop.com",
				excludedSenders: ["shop.com"],
				conversationLabelIds: ["label"],
				allowedLabelIds: ["label"],
			}),
		).toBe(false);
		expect(
			csatEligible({
				enabled: true,
				sender: "a@shop.com",
				excludedSenders: [],
				conversationLabelIds: ["other"],
				allowedLabelIds: ["label"],
			}),
		).toBe(false);
		expect(
			csatEligible({
				enabled: true,
				sender: "a@shop.com",
				excludedSenders: [],
				conversationLabelIds: ["label"],
				allowedLabelIds: ["label"],
			}),
		).toBe(true);
		expect(
			csatEligible({
				enabled: true,
				sender: "a@shop.com",
				excludedSenders: [],
				conversationLabelIds: [],
				allowedLabelIds: [],
			}),
		).toBe(true);
	});
});

describe("round robin", () => {
	const members = [
		{ id: "a", online: true },
		{ id: "b", online: false },
		{ id: "c", online: true },
	];

	it("walks online agents and skips someone who is offline", () => {
		expect(pickRoundRobin({ members, lastAssignedId: null })).toBe("a");
		expect(pickRoundRobin({ members, lastAssignedId: "a" })).toBe("c");
		expect(pickRoundRobin({ members, lastAssignedId: "c" })).toBe("a");
		expect(pickRoundRobin({ members: [{ id: "b", online: false }], lastAssignedId: null })).toBe(
			null,
		);
	});

	it("reassigns a reopen from an offline agent only when auto-assignment is on", () => {
		expect(
			reassignReopened({
				autoAssignment: true,
				reassignOffline: true,
				assigneeOnline: false,
				currentAssigneeId: "b",
				members,
				lastAssignedId: "a",
			}),
		).toBe("c");
		expect(
			reassignReopened({
				autoAssignment: false,
				reassignOffline: true,
				assigneeOnline: false,
				currentAssigneeId: "b",
				members,
				lastAssignedId: null,
			}),
		).toBe(null);
		expect(
			reassignReopened({
				autoAssignment: true,
				reassignOffline: true,
				assigneeOnline: true,
				currentAssigneeId: "a",
				members,
				lastAssignedId: null,
			}),
		).toBe("a");
	});
});

describe("review routing and the rating window", () => {
	it("sends 4–5 stars to the positive url and 1–3 to the negative one", () => {
		const settings = {
			reviewRoutingEnabled: true,
			positiveRedirectUrl: "https://www.trustpilot.com/evaluate/yourstore.com",
			positiveQueryParams: [{ key: "stars", value: "", variable: "rating" as const }],
			negativeRedirectUrl: "https://forms.google.com/your-feedback-form",
			negativeQueryParams: [{ key: "email", value: "", variable: "email" as const }],
		};
		const context = { email: "a@b.com", name: "A", conversationId: "c1" };
		expect(reviewDestination(5, settings, context)).toBe(
			"https://www.trustpilot.com/evaluate/yourstore.com?stars=5",
		);
		expect(reviewDestination(2, settings, context)).toBe(
			"https://forms.google.com/your-feedback-form?email=a%40b.com",
		);
		expect(reviewDestination(5, { ...settings, reviewRoutingEnabled: false }, context)).toBe(null);
	});

	it("allows a new rating only inside the window", () => {
		const submitted = new Date("2026-12-08T12:00:00Z");
		expect(ratingChangeAllowed(submitted, new Date("2026-12-08T12:09:00Z"), 10)).toBe(true);
		expect(ratingChangeAllowed(submitted, new Date("2026-12-08T12:11:00Z"), 10)).toBe(false);
	});
});
