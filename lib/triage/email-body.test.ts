import { describe, it, expect } from "vitest";
import { htmlToPlainText, emailBodyForTriage } from "./email-body";

describe("htmlToPlainText", () => {
	it("should convert simple HTML to plain text", () => {
		const html = "<p>Hello World</p>";
		const result = htmlToPlainText(html);
		expect(result).toBe("Hello World");
	});

	it("should handle empty or null input", () => {
		expect(htmlToPlainText(null)).toBe("");
		expect(htmlToPlainText(undefined)).toBe("");
		expect(htmlToPlainText("")).toBe("");
		expect(htmlToPlainText("   ")).toBe("");
	});

	it("should convert HTML entities", () => {
		const html = "&amp; &lt; &gt; &quot; &apos; &nbsp;";
		const result = htmlToPlainText(html);
		expect(result).toBe("& < > \" '");
	});

	it("should convert numeric entities", () => {
		const html = "&#169; &#xA9;";
		const result = htmlToPlainText(html);
		expect(result).toContain("©");
	});

	it("should convert br tags to newlines", () => {
		const html = "Line 1<br>Line 2<br/>Line 3";
		const result = htmlToPlainText(html);
		expect(result).toContain("\n");
	});

	it("should remove script and style tags", () => {
		const html = "<p>Text</p><script>alert('test')</script><style>body{}</style>";
		const result = htmlToPlainText(html);
		expect(result).not.toContain("alert");
		expect(result).not.toContain("body{}");
		expect(result).toContain("Text");
	});

	it("should handle list items", () => {
		const html = "<ul><li>Item 1</li><li>Item 2</li></ul>";
		const result = htmlToPlainText(html);
		expect(result).toContain("- Item 1");
		expect(result).toContain("- Item 2");
	});
});

describe("emailBodyForTriage", () => {
	it("should return plain text when HTML is empty", () => {
		const result = emailBodyForTriage("Plain text body", null);
		expect(result).toBe("Plain text body");
	});

	it("should return HTML text when plain is empty", () => {
		const result = emailBodyForTriage(null, "<p>HTML body</p>");
		expect(result).toBe("HTML body");
	});

	it("should return empty string when both are empty", () => {
		const result = emailBodyForTriage(null, null);
		expect(result).toBe("");
	});

	it("should combine text when plain doesn't cover HTML", () => {
		const plain = "Short text";
		const html = "<p>Much longer HTML content that is different</p>";
		const result = emailBodyForTriage(plain, html);
		expect(result).toContain("Short text");
		expect(result).toContain("Much longer HTML content");
	});

	it("should use plain text when it covers HTML content", () => {
		const plain = "This is the full content from HTML";
		const html = "<p>This is the full content from HTML</p>";
		const result = emailBodyForTriage(plain, html);
		expect(result).toBe(plain);
	});
});
