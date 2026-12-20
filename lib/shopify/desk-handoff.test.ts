import { afterEach, describe, expect, it } from "vitest";
import { signWorkspace } from "@/lib/shop-session";
import { readDeskHandoff, signDeskHandoff } from "./desk-handoff";

const secret = "test-secret";

afterEach(() => {
	delete process.env.AUTH_SECRET;
});

describe("desk handoff", () => {
	it("round-trips a signed desk session and rejects tampering", () => {
		process.env.AUTH_SECRET = secret;
		const sessionToken = signWorkspace({
			workspaceId: "ws_1",
			userId: "user_1",
			email: "agent@shop.test",
			name: "Ada",
			role: "admin",
			shop: "ada-store.myshopify.com",
			exp: Math.floor(Date.now() / 1000) + 600,
		});
		const token = signDeskHandoff(sessionToken, secret);
		expect(readDeskHandoff(token, secret)).toBe(sessionToken);
		expect(readDeskHandoff(`${token}x`, secret)).toBeNull();
		expect(readDeskHandoff(token, "other-secret")).toBeNull();
	});
});
