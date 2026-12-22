import { describe, expect, it } from "vitest";
import {
	damageIntakeIncomplete,
	decideDamageIntake,
	whichBottlesDraft,
	type IntakeLine,
} from "./damage-intake";
import { classifyAttachmentEvidence } from "./photo-validation";
import { SEEDED_GUIDANCE } from "./agent-guidance";

const twoBottles: IntakeLine[] = [
	{ index: 0, name: "Peach Cobbler", sku: "PC-1", quantity: 2 },
	{ index: 1, name: "Syrup Pump", sku: "PUMP", quantity: 1 },
];

describe("damage intake", () => {
	it("asks which bottles when a multi-bottle order has no photo and unnamed units", () => {
		const result = decideDamageIntake({
			emailText: "The box arrived damaged.",
			photoStatus: "missing_photo",
			photoReason: "No photo was attached.",
			attachmentIds: [],
			lines: twoBottles,
			matchedOrder: true,
		});
		expect(result.proposedAction).toBe("send_info_reply");
		expect(result.intake.nextStep).toBe("ask_which_bottles");
		const draft = whichBottlesDraft({
			customerName: "Haley",
			signature: "Rachid & Johnny",
			lines: twoBottles,
			matchedOrder: true,
			needPhoto: true,
		});
		expect(draft).toContain("Peach Cobbler (SKU PC-1) × 2");
		expect(draft).not.toMatch(/going out today/i);
	});

	it("proposes replacement of one named bottle when the photo shows damage", () => {
		const result = decideDamageIntake({
			emailText: "1 of 2 Peach Cobbler arrived broken.",
			photoStatus: "damage_visible",
			photoReason: "Broken glass is visible.",
			attachmentIds: ["att-1"],
			lines: twoBottles,
			matchedOrder: true,
		});
		expect(result.proposedAction).toBe("issue_replacement");
		expect(result.namedUnits).toEqual([{ index: 0, quantity: 1 }]);
	});

	it("asks for another photo when the photo is unusable", () => {
		const result = decideDamageIntake({
			emailText: "Peach Cobbler broke.",
			photoStatus: "unusable_photo",
			photoReason: "Too dark.",
			attachmentIds: ["att-1"],
			lines: twoBottles,
			matchedOrder: true,
		});
		expect(result.proposedAction).toBe("send_info_reply");
		expect(result.intake.nextStep).toBe("request_photo");
	});

	it("treats missing intake as incomplete", () => {
		expect(damageIntakeIncomplete(null)).toBe(true);
	});

	it("skips which-bottles on a single-unit order with a clear damage photo", () => {
		const result = decideDamageIntake({
			emailText: "The bottle arrived broken.",
			photoStatus: "damage_visible",
			photoReason: "Crushed bottle.",
			attachmentIds: ["att-1"],
			lines: [{ index: 0, name: "Classic Vanilla", sku: "CV-1", quantity: 1 }],
			matchedOrder: true,
		});
		expect(result.proposedAction).toBe("issue_replacement");
		expect(result.intake.nextStep).toBe("propose_replacement");
	});
});

describe("attachment evidence", () => {
	it("treats video or PDF as needing a photo", () => {
		expect(
			classifyAttachmentEvidence([
				{ contentType: "application/pdf", fileSizeBytes: 1200 },
			]),
		).toBe("non_image_only");
	});
});

describe("seeded damaged-item guidance", () => {
	it("mentions photo validation and which-bottles", () => {
		const damaged = SEEDED_GUIDANCE.find((row) => row.slug === "damaged-item");
		expect(damaged?.instructions).toMatch(/photo/i);
		expect(damaged?.instructions).toMatch(/which bottles/i);
	});
});
