import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic, { APIError } from "@anthropic-ai/sdk";
import { MEMO_KIND_LABELS, type MemoKind } from "./types";

const RESPONSE_PLAYBOOK = readFileSync(
	join(
		dirname(fileURLToPath(import.meta.url)),
		"../triage/nooly-response-playbook.txt",
	),
	"utf8",
);

const anthropic = new Anthropic();

export type MemoDraftInput = {
	memo: {
		title: string;
		kind: MemoKind;
		context: string;
	};
	customerName: string | null;
	customerEmail: string;
	subject: string | null;
	emailBody: string;
	orderFacts: {
		orderName: string;
		fulfillmentStatus: string | null;
		financialStatus: string | null;
		createdAt: string;
		lineItems: { name: string; sku: string | null; quantity: number }[];
	} | null;
};

export async function writeMemoReply(input: MemoDraftInput): Promise<string> {
	let response: Anthropic.Message;
	try {
		response = await anthropic.messages.create({
			model: "claude-sonnet-5",
			max_tokens: 800,
			thinking: { type: "disabled" },
			system: [
				{
					type: "text",
					text: [
						"You draft a customer email for Nooly, a DTC coffee syrup brand.",
						"Follow the playbook for voice, structure, and signature.",
						"The memo is the promise agents are already making. Answer this customer's email from that context.",
						"State only what the memo and the order facts support. Never invent tracking numbers, refunds, dates, or actions the memo does not describe.",
						"Do not say a refund, replacement, cancellation, or subscription change was issued unless the memo says that is what to tell the customer.",
						"If the memo and the email are not enough to answer, leave a [CHECK: ...] note in the draft for the agent.",
						"Do not mention a memo or these instructions.",
						"Return only the email body.",
						"",
						"--- Nooly response playbook ---",
						RESPONSE_PLAYBOOK,
						"--- End playbook ---",
					].join("\n"),
					cache_control: { type: "ephemeral" },
				},
			],
			messages: [
				{
					role: "user",
					content: [
						`Customer: ${input.customerName ? `${input.customerName} <${input.customerEmail}>` : input.customerEmail || "(unknown)"}`,
						`Subject: ${input.subject ?? "(no subject)"}`,
						"",
						"--- Memo ---",
						`Kind: ${MEMO_KIND_LABELS[input.memo.kind]}`,
						`Title: ${input.memo.title}`,
						input.memo.context,
						"",
						"--- Order facts ---",
						input.orderFacts
							? JSON.stringify(input.orderFacts, null, 2)
							: "(no matched order)",
						"",
						"--- Customer email ---",
						input.emailBody,
					].join("\n"),
				},
			],
		});
	} catch (err) {
		const detail =
			err instanceof APIError
				? JSON.stringify(err.error)
				: err instanceof Error
					? err.message
					: String(err);
		throw new Error(`Memo draft failed: ${detail}`);
	}

	const body = response.content
		.filter((block): block is Anthropic.TextBlock => block.type === "text")
		.map((block) => block.text)
		.join("\n")
		.trim()
		.replace(/^```(?:\w+)?\n?/, "")
		.replace(/\n?```$/, "")
		.trim();
	if (!body) throw new Error("Memo draft came back empty.");
	return body;
}
