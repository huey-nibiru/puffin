import Anthropic, { APIError } from "@anthropic-ai/sdk";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { emails, type Email } from "@/db/schema";
import {
	ACTION_TYPES,
	isActionType,
	type ActionType,
} from "@/app/ticket-queue/_shared/action-types";
import {
	attachInboundEmailToExistingTicket,
	findTicketForGmailThread,
} from "@/lib/gmail/attach-to-ticket";
import type { ShopifyOrder } from "@/lib/shopify/orders";
import { customerIdentityForEmail } from "./contact-form";
import { classifyDamagedOrderAlert } from "./damaged-order-alert";
import { emailBodyForTriage } from "./email-body";
import { findCandidateOrders } from "./find-candidate-orders";
import { actionAcceptsBriefingDraft } from "@/lib/briefing/match";
import { promoteEmailToTicket } from "./promote-email-to-ticket";
import { createProposedAction } from "./create-proposed-action";
import { draftReplyFromBriefing } from "./draft-from-briefing";
import { refreshBriefingDraftForTicket } from "./refresh-briefing-draft";
import { currentBrand } from "@/lib/workspace";
import { detectLanguage, translateIncomingMessage } from "@/lib/ai/translation";
import {
	generateTicketLabels,
	updateTicketLabels,
} from "@/lib/ai/labels";

const anthropic = new Anthropic(); // reads ANTHROPIC_API_KEY from env

// Below this confidence, don't auto-ignore. Still open a ticket so a human
// reviews it in the queue. Tune this once you've seen real triage volume.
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
					"True if this is a genuine customer support issue (WISMO, damage, missing item, refund request, general inquiry). False for marketing, order confirmations/receipts, vendor mail, spam, out-of-office autoreplies, etc.",
			},
			ignore_reason: {
				type: "string",
				enum: [
					"order_confirmation",
					"marketing",
					"spam",
					"vendor",
					"out_of_office",
					"duplicate",
					"other",
				],
				description: "Set when is_support_request is false. Omit when true.",
			},
			category: {
				type: "string",
				enum: [
					"damaged_item",
					"refund_request",
					"wismo",
					"missing_item",
					"general_inquiry",
					"other",
				],
				description: "Set when is_support_request is true. Omit when false.",
			},
			priority: {
				type: "string",
				enum: ["low", "normal", "high", "urgent"],
				description:
					"Only meaningful when is_support_request is true. Default 'normal'; use 'urgent' for things like allergic reactions or repeated unresolved complaints.",
			},
			matched_order_id: {
				type: "string",
				description:
					"The id of the candidate order (from the provided list) this email is about. Omit if none of the candidates fit or no order context exists. Never invent an id that wasn't in the candidate list.",
			},
			order_match_confidence: {
				type: "number",
				description: "0.0-1.0. Omit if matched_order_id is omitted.",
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
			proposed_action: {
				type: "string",
				enum: [...ACTION_TYPES],
				description:
					"Set when is_support_request is true. The action a human would confirm, matching the playbook for this ticket type (replace by default; refund only if they asked or didn't like the product; manage_subscription for pause/cancel subscription requests; escalate_to_human for safety/allergens, wholesale, creator/affiliate). Use cancel_order for a full Shopify order cancellation (refund + restock), not a subscription. Omit when false.",
			},
			reply_draft: {
				type: "string",
				description:
					"Set when is_support_request is true. Follow the workspace response playbook exactly: 2-3 short paragraphs (acknowledge, the fix as already done, what's next), signed the way the playbook specifies. Use candidate-order facts. Do not invent tracking, refunds, or order details. No em dashes. No support-desk cliches. Must not contradict proposed_action. Omit when is_support_request is false.",
			},
		},
		required: ["is_support_request", "priority", "confidence", "reasoning"],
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
	proposedAction: ActionType | null;
	replyDraft: string | null;
}

/**
 * Classifies a single email and writes the result back to the emails row.
 * A confident non-support message is ignored. A confident support request,
 * and anything below the auto-decide threshold (needs_review), is promoted
 * into the ticket queue.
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

	const existingTicket = await findTicketForGmailThread(
		email.gmailThreadId,
		email.ticketId,
	);
	if (
		existingTicket &&
		existingTicket.status !== "spam" &&
		existingTicket.status !== "trash"
	) {
		await attachInboundEmailToExistingTicket(emailId);
		await refreshBriefingDraftForTicket(existingTicket.id);

		// Regenerate ticket summary with the new message
		try {
			const { regenerateTicketMetadata } = await import(
				"./regenerate-on-new-message"
			);
			await regenerateTicketMetadata(existingTicket.id);
		} catch (err) {
			console.error(
				"[classify] Failed to regenerate ticket metadata:",
				err,
			);
		}
		const [linked] = await db
			.select()
			.from(emails)
			.where(eq(emails.id, emailId))
			.limit(1);
		if (!linked) throw new Error(`Email ${emailId} not found after attach`);
		return {
			email: linked,
			classification: {
				isSupportRequest: true,
				ignoreReason: null,
				category: existingTicket.category,
				priority: existingTicket.priority,
				matchedOrderId: existingTicket.orderId,
				orderMatchConfidence: existingTicket.orderMatchConfidence
					? Number(existingTicket.orderMatchConfidence)
					: null,
				confidence: 1,
				reasoning: "Continuation of an existing ticket thread.",
				proposedAction: null,
				replyDraft: null,
			},
		};
	}

	const damagedAlert = await classifyDamagedOrderAlert(email);
	if (damagedAlert) {
		const [final] = await db
			.select()
			.from(emails)
			.where(eq(emails.id, emailId))
			.limit(1);
		if (!final)
			throw new Error(`Email ${emailId} not found after damaged-order triage`);
		return { email: final, classification: damagedAlert };
	}

	await db
		.update(emails)
		.set({ classificationStatus: "processing", updatedAt: new Date() })
		.where(eq(emails.id, emailId));

	const candidates = await findCandidateOrders(email);
	const threadEmails = await db
		.select({
			fromEmail: emails.fromEmail,
			fromName: emails.fromName,
			subject: emails.subject,
			bodyText: emails.bodyText,
			bodyHtml: emails.bodyHtml,
			receivedAt: emails.receivedAt,
		})
		.from(emails)
		.where(eq(emails.gmailThreadId, email.gmailThreadId))
		.orderBy(asc(emails.receivedAt));

	const customer = customerIdentityForEmail(email);

	// Detect language
	const bodyForLanguage = emailBodyForTriage(email.bodyText, email.bodyHtml);
	const detectedLanguage = bodyForLanguage
		? await detectLanguage(bodyForLanguage)
		: "en";

	const result = await runClassifier(email, customer, candidates, threadEmails);

	const confident = result.confidence >= AUTO_DECIDE_THRESHOLD;
	// Low confidence used to stop at needs_review with no ticket. Those
	// emails belong in the queue too — only a confident non-support call
	// is safe to ignore.
	const ignore = confident && !result.isSupportRequest;

	await db
		.update(emails)
		.set({
			// Don't claim linked_to_ticket yet — promoteEmailToTicket is what
			// actually sets that, atomically with creating the ticket. If we
			// set it here and promotion then fails, the email is stuck
			// permanently "done" with no ticket and never retried, since
			// runTriage only picks up rows still in "unclassified".
			classificationStatus: ignore ? "ignored" : "processing",
			ignoreReason: ignore
				? (result.ignoreReason as Email["ignoreReason"])
				: null,
			aiClassificationReasoning: result.reasoning,
			aiClassificationConfidence: result.confidence.toFixed(3),
			candidateOrderId: result.matchedOrderId,
			orderMatchConfidence: result.orderMatchConfidence?.toFixed(3) ?? null,
			detectedLanguage,
			updatedAt: new Date(),
		})
		.where(eq(emails.id, emailId));

	if (!ignore) {
		try {
			const ticket = await promoteEmailToTicket(emailId, {
				category: result.category,
				priority: result.priority,
				aiCategoryConfidence: result.confidence,
				aiSummary: result.reasoning,
				detectedLanguage,
			});

			// Generate and apply auto-labels
			try {
				const labels = await generateTicketLabels({
					category: result.category,
					message: bodyForLanguage?.slice(0, 1000) ?? null,
					customerEmail: customer.email,
					orderId: result.matchedOrderId,
					priority: result.priority,
				});
				await updateTicketLabels(ticket, labels);
			} catch (labelErr) {
				console.error("[labels] Failed to generate labels:", labelErr);
			}

			if (result.proposedAction) {
				const briefingDraft = await briefingDraftForClassification({
					action: result.proposedAction,
					category: result.category,
					order:
						candidates.find(
							(order) => order.shopifyOrderId === result.matchedOrderId,
						) ?? null,
					customerName: customer.name,
					customerEmail: customer.email,
					subject: email.subject,
					threadEmails,
				});
				await createProposedAction({
					ticketId: ticket.id,
					type: result.proposedAction,
					replyDraft: briefingDraft?.body ?? result.replyDraft,
					briefingId: briefingDraft?.briefingId ?? null,
					aiReasoning: result.reasoning,
					aiConfidence: result.confidence,
					customerEmail: customer.email,
					subject: email.subject,
				});
			}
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

	if (!final)
		throw new Error(`Email ${emailId} not found after classification`);

	return { email: final, classification: result };
}

async function briefingDraftForClassification(input: {
	action: ActionType;
	category: string | null;
	order: Awaited<ReturnType<typeof findCandidateOrders>>[number] | null;
	customerName: string | null;
	customerEmail: string;
	subject: string | null;
	threadEmails: {
		fromEmail: string;
		fromName: string | null;
		subject: string | null;
		bodyText: string | null;
		bodyHtml: string | null;
		receivedAt: Date;
	}[];
}) {
	if (!actionAcceptsBriefingDraft(input.action)) return null;
	try {
		return await draftReplyFromBriefing({
			category: input.category,
			order: input.order,
			customerName: input.customerName,
			customerEmail: input.customerEmail,
			subject: input.subject,
			threadText: input.threadEmails
				.slice(-8)
				.map((message) => {
					const who = `${message.fromEmail}${message.fromName ? ` (${message.fromName})` : ""}`;
					const body = (
						emailBodyForTriage(message.bodyText, message.bodyHtml) ||
						"(no body text)"
					).slice(0, 2500);
					return [
						`[${message.receivedAt.toISOString()}] From: ${who}`,
						`Subject: ${message.subject ?? "(no subject)"}`,
						body,
					].join("\n");
				})
				.join("\n\n---\n\n"),
		});
	} catch (err) {
		console.error("[briefing] draft failed, keeping classifier draft:", err);
		return null;
	}
}

async function runClassifier(
	email: Email,
	customer: { email: string; name: string | null },
	candidates: Awaited<ReturnType<typeof findCandidateOrders>>,
	threadEmails: {
		fromEmail: string;
		fromName: string | null;
		subject: string | null;
		bodyText: string | null;
		bodyHtml: string | null;
		receivedAt: Date;
	}[],
): Promise<ClassificationResult> {
	const threadText = threadEmails
		.map((message) => {
			const who = `${message.fromEmail}${message.fromName ? ` (${message.fromName})` : ""}`;
			const body =
				emailBodyForTriage(message.bodyText, message.bodyHtml) ||
				"(no body text)";
			return [
				`[${message.receivedAt.toISOString()}] From: ${who}`,
				`Subject: ${message.subject ?? "(no subject)"}`,
				body,
			].join("\n");
		})
		.join("\n\n---\n\n");

	let response: Anthropic.Message;
	try {
		const brand = currentBrand();
		const playbook = brand?.playbook?.trim() || "Reply in the store's voice.";
		response = await anthropic.messages.create({
			model: "claude-sonnet-5",
			max_tokens: 2048,
			thinking: { type: "disabled" },
			system: [
				`You triage inbound customer emails for ${brand?.name ?? "this store"}.`,
				"Decide whether each email is a genuine support issue or something to ignore " +
					"(receipts, marketing, spam, vendor mail, autoreplies). Be conservative: if genuinely " +
					"unsure, still make your best call but reflect that uncertainty honestly in `confidence` " +
					"rather than forcing a high-confidence answer either way.",
				"Emails whose subject is 'Action needed: potential damaged order for #…' are Shopify Flow " +
					"damage alerts. Treat those as support requests with category damaged_item and " +
					"proposed_action issue_replacement. Match the order number in the subject.",
				"When it is a support request, pick proposed_action from the playbook for that ticket type, " +
					"then write reply_draft as the email an agent would send after approving that action. " +
					"Use cancel_order when the customer wants the whole Shopify order cancelled (not a partial refund, replacement, or subscription). " +
					"Use manage_subscription when they want to pause or cancel a Recharge subscription.",
				"reply_draft must follow the workspace response playbook below. " +
					"It is the source of truth for voice, structure, signature, verification, and what to say by issue type. " +
					"This inbox is email, so use the email channel rules (2-3 short paragraphs, signed by the ticket's assigned agent, no emoji).",
				"Look up the matched candidate order before drafting. Name real flavors, order numbers, and dates from that order. " +
					"Never invent facts. Never ask for an order number the system already has. " +
					"If no candidate fits, say you'll look it up rather than guessing.",
				"",
				"--- response playbook ---",
				playbook,
				"--- End playbook ---",
			].join("\n"),
			tools: [CLASSIFY_TOOL],
			tool_choice: { type: "tool", name: "submit_classification" },
			messages: [
				{
					role: "user",
					content: [
						customer.email === email.fromEmail.toLowerCase()
							? `From: ${email.fromEmail}${email.fromName ? ` (${email.fromName})` : ""}`
							: `Customer: ${customer.name ? `${customer.name} <${customer.email}>` : customer.email}\nStore notification from: ${email.fromEmail}${email.fromName ? ` (${email.fromName})` : ""}\nReply to the customer email above, not the store notification address.`,
						`Subject: ${email.subject ?? "(no subject)"}`,
						"",
						emailBodyForTriage(email.bodyText, email.bodyHtml) ||
							"(no body text)",
						"",
						"--- Full Gmail thread (oldest first) ---",
						threadText || "(no thread messages)",
						"",
						"--- Candidate orders from Shopify (pick one by id, or null if none fit) ---",
						candidates.length
							? JSON.stringify(candidates.map(serializeCandidateOrder), null, 2)
							: "(no candidate orders found for this customer)",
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
		throw new Error(`Classifier request failed: ${detail}`);
	}

	const toolUse = response.content.find(
		(block): block is Anthropic.ToolUseBlock => block.type === "tool_use",
	);

	if (!toolUse) {
		throw new Error("Classifier did not return a tool_use block");
	}

	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const input = toolUse.input as any;
	const candidateIds = new Set(candidates.map((c) => c.shopifyOrderId));
	const matchedOrderId =
		typeof input.matched_order_id === "string" &&
		candidateIds.has(input.matched_order_id)
			? input.matched_order_id
			: null;

	return {
		isSupportRequest: input.is_support_request,
		ignoreReason: input.ignore_reason ?? null,
		category: input.category ?? null,
		priority: input.priority ?? "normal",
		matchedOrderId,
		orderMatchConfidence: matchedOrderId
			? (input.order_match_confidence ?? null)
			: null,
		confidence: input.confidence,
		reasoning: input.reasoning,
		proposedAction: isActionType(input.proposed_action)
			? input.proposed_action
			: input.is_support_request
				? "send_info_reply"
				: null,
		replyDraft: input.reply_draft ?? null,
	};
}

function serializeCandidateOrder(order: ShopifyOrder) {
	return {
		id: order.shopifyOrderId,
		orderName: order.orderName,
		total: order.total,
		financialStatus: order.financialStatus,
		fulfillmentStatus: order.fulfillmentStatus,
		createdAt: order.shopifyCreatedAt,
		cancelledAt: order.cancelledAt,
		refundedAmount: order.refundedAmount,
		tags: order.tags,
		lineItems: order.lineItems.map((item) => ({
			name: item.name,
			quantity: item.quantity,
			sku: item.sku,
		})),
		discountCodes: (order.discountCodes ?? []).map((code) => code.code),
		totalDiscounts: order.totalDiscounts,
		shipping: order.shippingAddress
			? {
					city: order.shippingAddress.city,
					provinceCode: order.shippingAddress.provinceCode,
					zip: order.shippingAddress.zip,
				}
			: null,
	};
}
