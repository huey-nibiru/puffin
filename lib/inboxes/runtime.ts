import { unscopedQuery } from "@/db";
import { currentBrand, currentWorkspaceId } from "@/lib/workspace";
import {
	agentOnline,
	composeOutbound,
	csatEligible,
	mergeTarget,
	pickRoundRobin,
	reassignReopened,
	type AssignmentMember,
} from "./policy";
import { enqueueOutbound, getInbox } from "./service";

export class OutgoingPausedError extends Error {
	constructor() {
		super("Replies from this inbox wait in the queue and go out when you turn this off.");
		this.name = "OutgoingPausedError";
	}
}

type OutboundResult =
	| { queued: true }
	| { queued: false; bodyText: string; bodyHtml: string | null; bcc: string | null };

export async function prepareOutbound(input: {
	bodyText: string;
	bodyHtml: string | null;
	kind: "agent" | "ai";
	ignorePause?: boolean;
	payload: Record<string, unknown>;
}): Promise<OutboundResult> {
	const accountId = currentWorkspaceId();
	const brand = currentBrand();
	if (!accountId) {
		return { queued: false, bodyText: input.bodyText, bodyHtml: input.bodyHtml, bcc: null };
	}
	const [inbox] = await unscopedQuery<{
		id: string;
		outgoing_paused: boolean;
		bcc_email: string | null;
		agent_signatures_enabled: boolean;
		ai_signature_enabled: boolean;
		ai_signature: string | null;
	}>(
		`SELECT id, outgoing_paused, bcc_email, agent_signatures_enabled, ai_signature_enabled, ai_signature
		 FROM inboxes
		 WHERE account_id = $1 AND channel_type = 'email'
		 ORDER BY (status = 'connected') DESC, created_at
		 LIMIT 1`,
		[accountId],
	);
	if (!inbox) {
		return { queued: false, bodyText: input.bodyText, bodyHtml: input.bodyHtml, bcc: null };
	}
	if (inbox.outgoing_paused && !input.ignorePause) {
		await enqueueOutbound(accountId, inbox.id, input.payload);
		return { queued: true };
	}
	const composed = composeOutbound({
		paused: false,
		bodyText: input.bodyText,
		bodyHtml: input.bodyHtml,
		kind: input.kind,
		agentSignature: brand?.signature ?? null,
		aiSignature: inbox.ai_signature,
		agentSignaturesEnabled: inbox.agent_signatures_enabled,
		aiSignatureEnabled: inbox.ai_signature_enabled,
		bcc: inbox.bcc_email,
	});
	if (composed.queued) {
		return { queued: false, bodyText: input.bodyText, bodyHtml: input.bodyHtml, bcc: null };
	}
	return composed;
}

async function membersFor(accountId: string): Promise<AssignmentMember[]> {
	const rows = await unscopedQuery<{ id: string; last_login_at: Date | null }>(
		`SELECT u.id, u.last_login_at
		 FROM inbox_members im
		 JOIN users u ON u.id = im.user_id
		 JOIN inboxes i ON i.id = im.inbox_id
		 WHERE i.account_id = $1 AND i.channel_type = 'email'
		 ORDER BY u.id`,
		[accountId],
	);
	const now = new Date();
	return rows.map((row) => ({
		id: row.id,
		online: agentOnline(row.last_login_at ? new Date(row.last_login_at) : null, now),
	}));
}

export async function applyInboundInboxPolicy(ticket: {
	id: string;
	workspaceId: string;
	customerEmail: string;
	assignedTo: string | null;
}): Promise<{ id: string; changed: boolean }> {
	try {
		const [inbox] = await unscopedQuery<{
			id: string;
			auto_assignment: boolean;
			merge_duplicate_emails: boolean;
		}>(
			`SELECT id, auto_assignment, merge_duplicate_emails
			 FROM inboxes
			 WHERE account_id = $1 AND channel_type = 'email' AND status = 'connected'
			 ORDER BY created_at
			 LIMIT 1`,
			[ticket.workspaceId],
		);
		if (!inbox) return { id: ticket.id, changed: false };
		let id = ticket.id;
		let assignedTo = ticket.assignedTo;
		let changed = false;
		if (inbox.merge_duplicate_emails) {
			const [open] = await unscopedQuery<{ id: string }>(
				`SELECT id FROM tickets
				 WHERE workspace_id = $1
				   AND id <> $2
				   AND status = 'open'
				   AND lower(customer_email) = lower($3)
				 ORDER BY created_at
				 LIMIT 1`,
				[ticket.workspaceId, ticket.id, ticket.customerEmail],
			);
			const target = mergeTarget({
				enabled: true,
				sameMatter: true,
				openConversationId: open?.id ?? null,
			});
			if (target) {
				await unscopedQuery(`UPDATE emails SET ticket_id = $2 WHERE ticket_id = $1`, [
					ticket.id,
					target,
				]);
				await unscopedQuery(`UPDATE attachments SET ticket_id = $2 WHERE ticket_id = $1`, [
					ticket.id,
					target,
				]);
				await unscopedQuery(`DELETE FROM tickets WHERE id = $1`, [ticket.id]);
				id = target;
				changed = true;
				const [kept] = await unscopedQuery<{ assigned_to: string | null }>(
					`SELECT assigned_to FROM tickets WHERE id = $1`,
					[target],
				);
				assignedTo = kept?.assigned_to ?? null;
			}
		}
		if (!assignedTo && inbox.auto_assignment) {
			const members = await membersFor(ticket.workspaceId);
			const [last] = await unscopedQuery<{ assigned_to: string | null }>(
				`SELECT assigned_to FROM tickets
				 WHERE workspace_id = $1 AND assigned_to IS NOT NULL
				 ORDER BY updated_at DESC
				 LIMIT 1`,
				[ticket.workspaceId],
			);
			const assignee = pickRoundRobin({
				members,
				lastAssignedId: last?.assigned_to ?? null,
			});
			if (assignee) {
				await unscopedQuery(
					`UPDATE tickets SET assigned_to = $2, updated_at = now() WHERE id = $1`,
					[id, assignee],
				);
				changed = true;
			}
		}
		return { id, changed };
	} catch (error) {
		console.error("[inbox] inbound policy", error);
		return { id: ticket.id, changed: false };
	}
}

export async function scheduleInboxCsat(input: {
	ticketId: string;
	workspaceId: string;
	customerEmail: string;
	labelIds?: string[];
}): Promise<void> {
	try {
		const [inbox] = await unscopedQuery<{ id: string }>(
			`SELECT id FROM inboxes
			 WHERE account_id = $1 AND channel_type = 'email' AND status = 'connected'
			 ORDER BY created_at LIMIT 1`,
			[input.workspaceId],
		);
		if (!inbox) return;
		const detail = await getInbox(input.workspaceId, inbox.id);
		if (!detail) return;
		const excluded = detail.form.excludedSenders
			.split("\n")
			.map((line) => line.trim())
			.filter(Boolean);
		if (
			!csatEligible({
				enabled: detail.form.csatEnabled,
				sender: input.customerEmail,
				excludedSenders: excluded,
				conversationLabelIds: input.labelIds ?? [],
				allowedLabelIds: detail.form.allowedLabelIds,
			})
		) {
			return;
		}
		const sendAt = new Date(Date.now() + detail.form.sendingDelayMinutes * 60_000);
		await unscopedQuery(
			`INSERT INTO csat_surveys (account_id, inbox_id, ticket_id, send_at)
			 VALUES ($1, $2, $3, $4)
			 ON CONFLICT (inbox_id, ticket_id) DO NOTHING`,
			[input.workspaceId, inbox.id, input.ticketId, sendAt],
		);
	} catch (error) {
		console.error("[inbox] csat schedule", error);
	}
}

export async function reassignReopenedTicket(input: {
	ticketId: string;
	workspaceId: string;
	assigneeId: string | null;
}): Promise<void> {
	try {
		const [inbox] = await unscopedQuery<{
			auto_assignment: boolean;
			reassign_reopened_offline: boolean;
		}>(
			`SELECT auto_assignment, reassign_reopened_offline
			 FROM inboxes
			 WHERE account_id = $1 AND channel_type = 'email' AND status = 'connected'
			 ORDER BY created_at LIMIT 1`,
			[input.workspaceId],
		);
		if (!inbox?.reassign_reopened_offline || !input.assigneeId) return;
		const [user] = await unscopedQuery<{ last_login_at: Date | null }>(
			`SELECT last_login_at FROM users WHERE id = $1`,
			[input.assigneeId],
		);
		const members = await membersFor(input.workspaceId);
		const next = reassignReopened({
			autoAssignment: inbox.auto_assignment,
			reassignOffline: true,
			assigneeOnline: agentOnline(
				user?.last_login_at ? new Date(user.last_login_at) : null,
				new Date(),
			),
			currentAssigneeId: input.assigneeId,
			members,
			lastAssignedId: input.assigneeId,
		});
		if (next === input.assigneeId) return;
		await unscopedQuery(
			`UPDATE tickets SET assigned_to = $2, updated_at = now() WHERE id = $1`,
			[input.ticketId, next],
		);
	} catch (error) {
		console.error("[inbox] reopen assignment", error);
	}
}
