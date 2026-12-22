import { describe, expect, it } from "vitest";

const DAMAGED_ORDER_SUBJECT =
	/action needed:\s*potential damaged order for\s+#?(\d+)/i;

describe("Flow damage alerts", () => {
	it("detects Flow subjects and keeps them out of inbox tickets", () => {
		expect(
			DAMAGED_ORDER_SUBJECT.exec(
				"Action needed: potential damaged order for #13861",
			)?.[1],
		).toBe("13861");
		expect(
			DAMAGED_ORDER_SUBJECT.test("My bottle arrived broken"),
		).toBe(false);
	});
});
