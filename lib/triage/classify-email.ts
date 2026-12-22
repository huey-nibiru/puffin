import Anthropic, { APIError } from "@anthropic-ai/sdk";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { emails, tickets, type Email } from "@/db/schema";
import {
	ACTION_TYPES,
	isActionType,
	type ActionType,
} from "@/app/ticket-queue/_shared/action-types";
import {
	attachInboundEmailToExistingTicket,
	findTicketForGmailThread,
} from "@/lib/gmail/attach-to-ticket";
import { getOrderById, type ShopifyOrder } from "@/lib/shopify/orders";
import { customerIdentityForEmail } from "./contact-form";
import { classifyDamagedOrderAlert } from "./damaged-order-alert";
import { emailBodyForTriage } from "./email-body";
import { findCandidateOrders } from "./find-candidate-orders";
import { recordCustomerContextEmail } from "@/lib/customer-context/record";
import { promoteEmailToTicket } from "./promote-email-to-ticket";
import { createProposedAction } from "./create-proposed-action";
import { currentBrand } from "@/lib/workspace";
import {
	decideAgentProposal,
	DEFAULT_AGENT_TOOL,
	formatLimitsForPrompt,
} from "./agent-tool";
import { formatGuidanceForPrompt } from "./agent-guidance";
import { ensureWorkspaceGuidance } from "./load-guidance";
import { formatOrderLinesForIntake, looksLikeDamage } from "./damage-intake";
import { valueFromUnitSelections } from "@/lib/shopify/unit-selection";
import { runDamageIntake } from "./run-damage-intake";
import {
	payloadForUnits,
	selectionsFromClassifier,
	selectionsFromEmailText,
} from "./proposal-units";
import { loadGuardrailContext } from "./guardrail-context";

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
					"Set when is_support_request is true. Follow the workspace response playbook exactly: 2-3 short paragraphs (acknowledge, the fix as already done, what's next), signed the way the playbook specifies. Use candidate-order facts. Do not invent tracking, refunds, or order details. No em dashes. No support-desk cliches. Must not contradict proposed_action. Omit when is_support_request is false. If damage intake is incomplete, do not say a replacement is already going out.",
			},
			item_quantities: {
				type: "array",
				description:
					"When proposed_action is issue_refund or issue_replacement and the email plus matched order make units knowable, list {index, quantity} using the matched order's named line indexes starting at 0. Example: 1 of 2 Peach Cobbler is quantity 1 on that line. Omit or use an empty array when units are unknown.",
				items: {
					type: "object",
					properties: {
						index: { type: "number" },
						quantity: { type: "number" },
					},
				},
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
	itemQuantities: Array<{ index: number; quantity: number }> | null;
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
		const followUpText = emailBodyForTriage(email.bodyText, email.bodyHtml);
		if (
			existingTicket.category === "damaged_item" ||
			looksLikeDamage(followUpText)
		) {
			await rerunDamageIntakeOnTicket({
				ticketId: existingTicket.id,
				emailId,
				emailText: followUpText,
				customerName: existingTicket.customerName,
				customerEmail: existingTicket.customerEmail,
				orderId: existingTicket.orderId,
				category: existingTicket.category,
				subject: email.subject,
			});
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
				itemQuantities: null,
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
			updatedAt: new Date(),
		})
		.where(eq(emails.id, emailId));

	if (ignore) {
		await recordCustomerContextEmail({
			emailId: email.id,
			fromEmail: email.fromEmail,
			fromName: email.fromName,
			bodyText: email.bodyText,
			bodyHtml: email.bodyHtml,
			subject: email.subject,
			receivedAt: email.receivedAt,
			emailType: result.ignoreReason,
			followUp: false,
		});
	}

	if (!ignore) {
		try {
			const ticket = await promoteEmailToTicket(emailId, {
				category: result.category as any,
				priority: result.priority,
				aiCategoryConfidence: result.confidence,
				aiSummary: result.reasoning,
			});
			const emailText = emailBodyForTriage(email.bodyText, email.bodyHtml);
			const matchedOrder = result.matchedOrderId
				? (candidates.find(
						(order) => order.shopifyOrderId === result.matchedOrderId,
					) ?? null)
				: null;
			let proposedAction = result.proposedAction;
			let replyDraft = result.replyDraft;
			let payload: Record<string, unknown> = {};
			if (
				result.category === "damaged_item" ||
				looksLikeDamage(emailText)
			) {
				const intake = await runDamageIntake({
					ticketId: ticket.id,
					emailId,
					emailText,
					customerName: customer.name,
					order: matchedOrder,
					category: result.category ?? "damaged_item",
				});
				if (intake.proposedAction) {
					proposedAction = intake.proposedAction;
					if (intake.replyDraft) replyDraft = intake.replyDraft;
					payload = intake.payload;
				}
			} else if (
				proposedAction === "issue_refund" ||
				proposedAction === "issue_replacement"
			) {
				const namedLines = (matchedOrder?.lineItems ?? []).filter((item) =>
					Boolean(item.name?.trim() || item.title?.trim()),
				);
				const intakeLines = formatOrderLinesForIntake(namedLines);
				const mode =
					proposedAction === "issue_refund" ? "refund" : "replace";
				const selections =
					selectionsFromClassifier(
						result.itemQuantities,
						namedLines,
						mode,
					) ??
					selectionsFromEmailText(
						emailText,
						intakeLines,
						namedLines,
						mode,
					);
				payload = payloadForUnits(proposedAction, selections);
				if (!selections?.length) {
					proposedAction = "send_info_reply";
				}
			}
			const selectedQuantities =
				proposedAction === "issue_refund"
					? ((payload.refundItemQuantities as
							| Array<{ index: number; quantity: number }>
							| undefined) ?? [])
					: proposedAction === "issue_replacement"
						? ((payload.replacementItemQuantities as
								| Array<{ index: number; quantity: number }>
								| undefined) ?? [])
						: [];
			const selectedValue = valueFromUnitSelections(
				matchedOrder?.lineItems ?? [],
				selectedQuantities,
			);
			const guardrails = await loadGuardrailContext({
				ticketId: ticket.id,
				customerEmail: customer.email,
				orderId: result.matchedOrderId,
				category: result.category,
				emailText,
				refundAmount:
					proposedAction === "issue_refund" ? selectedValue : undefined,
				replacementValue:
					proposedAction === "issue_replacement" ? selectedValue : undefined,
				writerOwnsOrder: Boolean(result.matchedOrderId),
				hasSelectedUnits:
					proposedAction === "issue_refund" ||
					proposedAction === "issue_replacement"
						? selectedQuantities.length > 0
						: undefined,
				hasShippingAddress: Boolean(matchedOrder?.shippingAddress?.address1),
				orderUnfulfilled:
					(matchedOrder?.fulfillmentStatus ?? "").toLowerCase() !==
					"fulfilled",
			});
			const decision = decideAgentProposal({
				config: currentBrand()?.agentTool ?? DEFAULT_AGENT_TOOL,
				category: result.category,
				proposedAction,
				orders: candidates.map((order) => ({
					shopifyOrderId: order.shopifyOrderId,
					total: order.total,
					refundedAmount: order.refundedAmount,
				})),
				matchedOrderId: result.matchedOrderId,
				guardrails,
			});
			if (
				decision.summaryNote &&
				!ticket.aiSummary?.includes(decision.summaryNote)
			) {
				const summary = [ticket.aiSummary?.trim(), decision.summaryNote]
					.filter(Boolean)
					.join(" ");
				await db
					.update(tickets)
					.set({ aiSummary: summary, updatedAt: new Date() })
					.where(eq(tickets.id, ticket.id));
			}
			if (decision.propose && proposedAction) {
				await createProposedAction({
					ticketId: ticket.id,
					type: proposedAction,
					replyDraft,
					aiReasoning: result.reasoning,
					aiConfidence: result.confidence,
					customerEmail: customer.email,
					subject: email.subject,
					payload,
				});
			} else if (!decision.propose && proposedAction === "send_info_reply") {
				await createProposedAction({
					ticketId: ticket.id,
					type: "send_info_reply",
					replyDraft,
					aiReasoning: result.reasoning,
					aiConfidence: result.confidence,
					customerEmail: customer.email,
					subject: email.subject,
				});
			} else if (
				!decision.propose &&
				(proposedAction === "issue_refund" ||
					proposedAction === "issue_replacement")
			) {
				await createProposedAction({
					ticketId: ticket.id,
					type: "send_info_reply",
					replyDraft,
					aiReasoning: [result.reasoning, decision.summaryNote]
						.filter(Boolean)
						.join(" "),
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
		const guidance = formatGuidanceForPrompt(await ensureWorkspaceGuidance());
		const generalRules = brand?.generalRules?.trim() || "";
		const limits = formatLimitsForPrompt(brand?.agentTool ?? DEFAULT_AGENT_TOOL);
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
				"If units for a refund or replacement are unknown, set proposed_action to send_info_reply and ask which items. Do not assume every remaining unit.",
				"--- response playbook ---",
				playbook,
				"--- End playbook ---",
				generalRules ? "--- general rules ---" : "",
				generalRules,
				generalRules ? "--- End general rules ---" : "",
				"--- guidance ---",
				guidance,
				"--- End guidance ---",
				"--- live limits ---",
				limits,
				"--- End live limits ---",
			]
				.filter(Boolean)
				.join("\n"),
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

	const input = toolUse.input as Record<string, any>;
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
		itemQuantities: Array.isArray(input.item_quantities)
			? input.item_quantities
			: null,
	};
}

async function rerunDamageIntakeOnTicket(input: {
	ticketId: string;
	emailId: string;
	emailText: string;
	customerName: string | null;
	customerEmail: string;
	orderId: string | null;
	category: string | null;
	subject: string | null;
}) {
	const order = input.orderId ? await getOrderById(input.orderId) : null;
	const intake = await runDamageIntake({
		ticketId: input.ticketId,
		emailId: input.emailId,
		emailText: input.emailText,
		customerName: input.customerName,
		order,
		category: input.category ?? "damaged_item",
	});
	if (!intake.proposedAction) return;
	const selectedQuantities =
		((intake.payload.replacementItemQuantities as
			| Array<{ index: number; quantity: number }>
			| undefined) ??
			(intake.payload.refundItemQuantities as
				| Array<{ index: number; quantity: number }>
				| undefined) ??
			[]);
	const selectedValue = valueFromUnitSelections(
		order?.lineItems ?? [],
		selectedQuantities,
	);
	const guardrails = await loadGuardrailContext({
		ticketId: input.ticketId,
		customerEmail: input.customerEmail,
		orderId: input.orderId,
		category: "damaged_item",
		emailText: input.emailText,
		refundAmount:
			intake.proposedAction === "issue_refund" ? selectedValue : undefined,
		replacementValue:
			intake.proposedAction === "issue_replacement"
				? selectedValue
				: undefined,
		writerOwnsOrder: Boolean(input.orderId),
		hasSelectedUnits: selectedQuantities.length > 0,
		hasShippingAddress: Boolean(order?.shippingAddress?.address1),
	});
	const decision = decideAgentProposal({
		config: currentBrand()?.agentTool ?? DEFAULT_AGENT_TOOL,
		category: "damaged_item",
		proposedAction: intake.proposedAction,
		orders: order
			? [
					{
						shopifyOrderId: order.shopifyOrderId,
						total: order.total,
						refundedAmount: order.refundedAmount,
					},
				]
			: [],
		matchedOrderId: input.orderId,
		guardrails,
	});
	if (!decision.propose && intake.proposedAction !== "send_info_reply") {
		await createProposedAction({
			ticketId: input.ticketId,
			type: "send_info_reply",
			replyDraft: intake.replyDraft,
			aiReasoning: decision.summaryNote ?? "Damage intake follow-up.",
			aiConfidence: 1,
			customerEmail: input.customerEmail,
			subject: input.subject,
		});
		return;
	}
	await createProposedAction({
		ticketId: input.ticketId,
		type: intake.proposedAction,
		replyDraft: intake.replyDraft,
		aiReasoning: "Damage intake re-ran on the customer's reply.",
		aiConfidence: 1,
		customerEmail: input.customerEmail,
		subject: input.subject,
		payload: intake.payload,
	});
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
