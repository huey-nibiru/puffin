import { describe, expect, it } from "vitest";
import {
	authSessionCookieName,
	readGoogleHandoff,
	safeNextPath,
	shopifyHostParam,
	signGoogleHandoff,
} from "./google-handoff";

const secret = "test-secret";

describe("google handoff", () => {
	it("keeps a same-origin path and drops an external one", () => {
		expect(safeNextPath("/main/")).toBe("/main/");
		expect(safeNextPath("/ticket-queue?id=1")).toBe("/ticket-queue?id=1");
		expect(safeNextPath("https://evil.example/main")).toBe(
			"/main?view=open&istatus=all",
		);
		expect(safeNextPath("//evil.example")).toBe("/main?view=open&istatus=all");
	});

	it("accepts Shopify's host param only", () => {
		expect(shopifyHostParam("YWRtaW4uc2hvcGlmeS5jb20vc3RvcmUvYQ")).toBe(
			"YWRtaW4uc2hvcGlmeS5jb20vc3RvcmUvYQ",
		);
		expect(shopifyHostParam("https://admin.shopify.com")).toBeNull();
	});

	it("round-trips a signed handoff and rejects tampering", () => {
		const token = signGoogleHandoff(
			{
				email: "Agent@Shop.test",
				name: "Ada",
				shop: "Ada-Store.myshopify.com",
				next: "/main/",
				host: "abc",
			},
			secret,
		);
		const payload = readGoogleHandoff(token, secret);
		expect(payload?.email).toBe("agent@shop.test");
		expect(payload?.shop).toBe("ada-store.myshopify.com");
		expect(payload?.name).toBe("Ada");
		expect(readGoogleHandoff(`${token}x`, secret)).toBeNull();
		expect(readGoogleHandoff(token, "other")).toBeNull();
	});

	it("rejects an expired handoff", () => {
		const token = signGoogleHandoff(
			{
				email: "agent@shop.test",
				name: null,
				shop: "ada.myshopify.com",
				next: "/main/",
				host: null,
				exp: Math.floor(Date.now() / 1000) - 5,
			},
			secret,
		);
		expect(readGoogleHandoff(token, secret)).toBeNull();
	});

	it("matches Auth.js secure cookie names", () => {
		expect(authSessionCookieName(true)).toBe("__Secure-authjs.session-token");
		expect(authSessionCookieName(false)).toBe("authjs.session-token");
	});
});
