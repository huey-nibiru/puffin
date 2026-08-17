import Anthropic from "@anthropic-ai/sdk";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { emails, type Email } from "@/db/schema";
import { findCandidateOrders } from "./find-candidate-orders";
import { promoteEmailToTicket } from "./promote-email-to-ticket";

const anthropic = new Anthropic(); // reads ANTHROPIC_API_KEY from env

// Below this confidence, don't auto-decide — park it in needs_review for a
// human to confirm. Tune these once you've seen real triage volume.
const AUTO_DECIDE_THRESHOLD = 0.75;

const CLASSIFY_TOOL: Anthropic.Tool = {
	name: "submit_classification",
	description: "Submit the triage decision for a single inbound support email.",
	input_schema: {
		type: "object",
		properties: {
			is_support_request: {
				type: "boolean",
				description:
					"True if this is a genuine customer support issue (WISMO, damage, missing item, discount code problem, subscription issue, refund request, general inquiry). False for marketing, order confirmations/receipts, vendor mail, spam, out-of-office autoreplies, etc.",
			},
			ignore_reason: {
				type: ["string", "null"],
				enum: [
					"order_confirmation",
					"marketing",
					"spam",
					"vendor",
					"out_of_office",
					"duplicate",
					"other",
					null,
				],
				description:
					"Required (non-null) when is_support_request is false. Null when true.",
			},
			category: {
				type: ["string", "null"],
				enum: [
					"damaged_item",
					"refund_request",
					"wismo",
					"missing_item",
					"discount_code_issue",
					"subscription_issue",
					"general_inquiry",
					"other",
					null,
				],
				description:
					"Required (non-null) when is_support_request is true. Null when false.",
			},
			priority: {
				type: "string",
				enum: ["low", "normal", "high", "urgent"],
				description:
					"Only meaningful when is_support_request is true. Default 'normal'; use 'urgent' for things like allergic reactions or repeated unresolved complaints.",
			},
			matched_order_id: {
				type: ["string", "null"],
				description:
					"The id of the candidate order (from the provided list) this email is about, or null if none of the candidates fit or no order context exists. Never invent an id that wasn't in the candidate list.",
			},
			order_match_confidence: {
				type: ["number", "null"],
				description: "0.0-1.0. Null if matched_order_id is null.",
			},
			confidence: {
				type: "number",
				description:
					"0.0-1.0 confidence in the is_support_request / category decision overall.",
			},
			reasoning: {
				type: "string",
				description:
					"1-3 sentences on why you made this call. Shown to a human reviewer, so be concrete.",
			},
		},
		required: [
			"is_support_request",
			"priority",
			"confidence",
			"reasoning",
			"ignore_reason",
			"category",
			"matched_order_id",
			"order_match_confidence",
		],
	},
};

export interface ClassificationResult {
	isSupportRequest: boolean;
	ignoreReason: string | null;
	category: string | null;
	priority: "low" | "normal" | "high" | "urgent";
	matchedOrderId: string | null;
	orderMatchConfidence: number | null;
	confidence: number;
	reasoning: string;
}

/**
 * Classifies a single email and writes the result back to the emails row.
 * If the model is confident, auto-decides (ignored / linked_to_ticket via
 * promotion). If not, leaves it in needs_review for a human to confirm.
 */
export async function classifyEmail(emailId: string): Promise<{
	email: Email;
	classification: ClassificationResult;
}> {
	const [email] = await db
		.select()
		.from(emails)
		.where(eq(emails.id, emailId))
		.limit(1);

	if (!email) throw new Error(`Email ${emailId} not found`);

	await db
		.update(emails)
		.set({ classificationStatus: "processing", updatedAt: new Date() })
		.where(eq(emails.id, emailId));

	const candidates = await findCandidateOrders(email);

	const result = await runClassifier(email, candidates);

	const autoDecide = result.confidence >= AUTO_DECIDE_THRESHOLD;

	const nextStatus = !autoDecide
		? "needs_review"
		: result.isSupportRequest
			? "linked_to_ticket"
			: "ignored";

	await db
		.update(emails)
		.set({
			// Don't claim linked_to_ticket yet — promoteEmailToTicket is what
			// actually sets that, atomically with creating the ticket. If we
			// set it here and promotion then fails, the email is stuck
			// permanently "done" with no ticket and never retried, since
			// runTriage only picks up rows still in "unclassified".
			classificationStatus:
				nextStatus === "linked_to_ticket" ? "processing" : nextStatus,
			ignoreReason: result.isSupportRequest
				? null
				: (result.ignoreReason as Email["ignoreReason"]),
			aiClassificationReasoning: result.reasoning,
			aiClassificationConfidence: result.confidence.toFixed(3),
			candidateOrderId: result.matchedOrderId,
			orderMatchConfidence: result.orderMatchConfidence?.toFixed(3) ?? null,
			updatedAt: new Date(),
		})
		.where(eq(emails.id, emailId));

	// Auto-promote only on a confident, positive classification. Anything
	// uncertain sits in needs_review and gets promoted manually/by a
	// reviewer action instead — this is the human-in-the-loop line for
	// triage, mirroring how actions.status gates on approval.
	if (nextStatus === "linked_to_ticket") {
		try {
			await promoteEmailToTicket(emailId, {
				category: result.category as any,
				priority: result.priority,
				aiCategoryConfidence: result.confidence,
			});
		} catch (err) {
			// Promotion failed (DB error, transient issue, etc.) — revert to
			// unclassified rather than leaving a false "linked_to_ticket"
			// with no actual ticket. Next triage run will retry it.
			await db
				.update(emails)
				.set({ classificationStatus: "unclassified", updatedAt: new Date() })
				.where(eq(emails.id, emailId));
			throw err;
		}
	}

	const [final] = await db
		.select()
		.from(emails)
		.where(eq(emails.id, emailId))
		.limit(1);

	if (!final) throw new Error(`Email ${emailId} not found after classification`);

	return { email: final, classification: result };
}

async function runClassifier(
	email: Email,
	candidates: Awaited<ReturnType<typeof findCandidateOrders>>,
): Promise<ClassificationResult> {
	const response = await anthropic.messages.create({
		model: "claude-sonnet-5",
		max_tokens: 1024,
		system:
			"You triage inbound customer emails for a DTC coffee syrup brand's support inbox. " +
			"Decide whether each email is a genuine support issue or something to ignore " +
			"(receipts, marketing, spam, vendor mail, autoreplies). Be conservative: if genuinely " +
			"unsure, still make your best call but reflect that uncertainty honestly in `confidence` " +
			"rather than forcing a high-confidence answer either way.",
		tools: [CLASSIFY_TOOL],
		tool_choice: { type: "tool", name: "submit_classification" },
		messages: [
			{
				role: "user",
				content: [
					`From: ${email.fromEmail}${email.fromName ? ` (${email.fromName})` : ""}`,
					`Subject: ${email.subject ?? "(no subject)"}`,
					"",
					email.bodyText ?? "(no body text)",
					"",
					"--- Candidate orders (pick one by id, or null if none fit) ---",
					candidates.length
						? JSON.stringify(
								candidates.map((c) => ({
									id: c.id,
									orderName: c.orderName,
									total: c.total,
									financialStatus: c.financialStatus,
									fulfillmentStatus: c.fulfillmentStatus,
									createdAt: c.shopifyCreatedAt,
								})),
								null,
								2,
							)
						: "(no candidate orders found for this sender)",
				].join("\n"),
			},
		],
	});

	const toolUse = response.content.find(
		(block): block is Anthropic.ToolUseBlock => block.type === "tool_use",
	);

	if (!toolUse) {
		throw new Error("Classifier did not return a tool_use block");
	}

	const input = toolUse.input as Record<string, any>;

	return {
		isSupportRequest: input.is_support_request,
		ignoreReason: input.ignore_reason ?? null,
		category: input.category ?? null,
		priority: input.priority ?? "normal",
		matchedOrderId: input.matched_order_id ?? null,
		orderMatchConfidence: input.order_match_confidence ?? null,
		confidence: input.confidence,
		reasoning: input.reasoning,
	};
}
