import { describe, it, expect } from "vitest";
import { replaceMacroVariables } from "../macros";

describe("replaceMacroVariables", () => {
	it("replaces customer name", () => {
		const template = "Hi {{name}}, welcome!";
		const result = replaceMacroVariables(template, {
			customerName: "Alice",
		});
		expect(result).toBe("Hi Alice, welcome!");
	});

	it("replaces customer email", () => {
		const template = "Reply to {{email}}";
		const result = replaceMacroVariables(template, {
			customerEmail: "alice@example.com",
		});
		expect(result).toBe("Reply to alice@example.com");
	});

	it("replaces order number", () => {
		const template = "Your order {{order_number}} is ready";
		const result = replaceMacroVariables(template, {
			orderNumber: "#1234",
		});
		expect(result).toBe("Your order #1234 is ready");
	});

	it("replaces multiple variables", () => {
		const template = "Hi {{name}}, order {{order_number}} ({{email}})";
		const result = replaceMacroVariables(template, {
			customerName: "Alice",
			customerEmail: "alice@example.com",
			orderNumber: "#1234",
		});
		expect(result).toBe("Hi Alice, order #1234 (alice@example.com)");
	});

	it("handles missing name gracefully", () => {
		const template = "Hi {{name}}, thanks!";
		const result = replaceMacroVariables(template, {});
		expect(result).toBe("Hi there, thanks!");
	});

	it("handles missing name with 'there' fallback", () => {
		const template = "Hey {{name}}!";
		const result = replaceMacroVariables(template, {});
		expect(result).toBe("Hey there!");
	});

	it("leaves unreplaced variables unchanged", () => {
		const template = "Hi {{name}}, order total: {{order_total}}";
		const result = replaceMacroVariables(template, {
			customerName: "Alice",
		});
		expect(result).toBe("Hi Alice, order total: {{order_total}}");
	});
});
