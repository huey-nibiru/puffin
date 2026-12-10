import type { UnscopedQuery } from "@/db";
import {
	applyInboxPatch,
	diffInboxForm,
	excludedSenderList,
	type FieldChange,
	type InboxFormValues,
} from "./model";

export type Query = UnscopedQuery;

export async function inTransaction<T>(query: Query, fn: (query: Query) => Promise<T>): Promise<T> {
	await query("BEGIN");
	try {
		const value = await fn(query);
		await query("COMMIT");
		return value;
	} catch (error) {
		await query("ROLLBACK");
		throw error;
	}
}

export async function saveInboxPatch(
	query: Query,
	input: {
		accountId: string;
		inboxId: string;
		actorId: string;
		current: InboxFormValues;
		patch: unknown;
		memberIds: string[];
		labelIds: string[];
		storeIds: string[];
		manageTransaction?: boolean;
	},
): Promise<{ settings: InboxFormValues; changes: FieldChange[] }> {
	const next = applyInboxPatch(input.current, input.patch);
	const memberIds = next.memberIds.filter((id) => input.memberIds.includes(id));
	const labelIds = next.allowedLabelIds.filter((id) => input.labelIds.includes(id));
	const storeId = input.storeIds.includes(next.storeId) ? next.storeId : "";
	const settings: InboxFormValues = {
		...next,
		memberIds,
		allowedLabelIds: labelIds,
		storeId,
	};
	const changes = diffInboxForm(input.current, settings);
	if (changes.length === 0) return { settings, changes };

	const write = async (tx: Query) => {
		const updated = await tx<{ id: string }>(
			`UPDATE inboxes SET
				name = $3,
				outgoing_paused = $4,
				sender_name_type = $5,
				bcc_email = $6,
				add_business_name = $7,
				agent_signatures_enabled = $8,
				ai_signature_enabled = $9,
				ai_signature = $10,
				auto_assignment = $11,
				reassign_reopened_offline = $12,
				merge_duplicate_emails = $13,
				store_id = $14,
				updated_at = now()
			 WHERE id = $1 AND account_id = $2
			 RETURNING id`,
			[
				input.inboxId,
				input.accountId,
				settings.name,
				settings.outgoingPaused,
				settings.senderNameType,
				settings.bccEmail || null,
				settings.addBusinessName,
				settings.agentSignaturesEnabled,
				settings.aiSignatureEnabled,
				settings.aiSignature || null,
				settings.autoAssignment,
				settings.reassignReopenedOffline,
				settings.mergeDuplicateEmails,
				settings.storeId || null,
			],
		);
		if (!updated[0]) throw new Error("Inbox not found");

		await tx(`DELETE FROM inbox_members WHERE inbox_id = $1`, [input.inboxId]);
		if (settings.memberIds.length) {
			await tx(
				`INSERT INTO inbox_members (inbox_id, user_id)
				 SELECT $1, member_id FROM unnest($2::uuid[]) AS member_id
				 ON CONFLICT DO NOTHING`,
				[input.inboxId, settings.memberIds],
			);
		}

		await tx(
			`INSERT INTO inbox_business_hours (inbox_id, enabled, timezone, schedule, out_of_hours_message)
			 VALUES ($1, $2, $3, $4::jsonb, $5)
			 ON CONFLICT (inbox_id) DO UPDATE SET
			   enabled = EXCLUDED.enabled,
			   timezone = EXCLUDED.timezone,
			   schedule = EXCLUDED.schedule,
			   out_of_hours_message = EXCLUDED.out_of_hours_message`,
			[
				input.inboxId,
				settings.businessHoursEnabled,
				settings.timezone,
				JSON.stringify(settings.schedule),
				settings.outOfHoursMessage,
			],
		);

		await tx(
			`INSERT INTO inbox_csat_settings (
				inbox_id, enabled, logo_url, brand_color, header, message_html, rating_words,
				sending_delay_minutes, rating_change_window_minutes, review_routing_enabled,
				positive_redirect_url, positive_query_params, negative_redirect_url,
				negative_query_params, allowed_label_ids, excluded_senders
			 ) VALUES (
				$1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13, $14::jsonb, $15::uuid[], $16
			 )
			 ON CONFLICT (inbox_id) DO UPDATE SET
			   enabled = EXCLUDED.enabled,
			   logo_url = EXCLUDED.logo_url,
			   brand_color = EXCLUDED.brand_color,
			   header = EXCLUDED.header,
			   message_html = EXCLUDED.message_html,
			   rating_words = EXCLUDED.rating_words,
			   sending_delay_minutes = EXCLUDED.sending_delay_minutes,
			   rating_change_window_minutes = EXCLUDED.rating_change_window_minutes,
			   review_routing_enabled = EXCLUDED.review_routing_enabled,
			   positive_redirect_url = EXCLUDED.positive_redirect_url,
			   positive_query_params = EXCLUDED.positive_query_params,
			   negative_redirect_url = EXCLUDED.negative_redirect_url,
			   negative_query_params = EXCLUDED.negative_query_params,
			   allowed_label_ids = EXCLUDED.allowed_label_ids,
			   excluded_senders = EXCLUDED.excluded_senders`,
			[
				input.inboxId,
				settings.csatEnabled,
				settings.logoUrl || null,
				settings.brandColor || null,
				settings.header || null,
				settings.messageHtml,
				settings.ratingWords,
				settings.sendingDelayMinutes,
				settings.ratingChangeWindowMinutes,
				settings.reviewRoutingEnabled,
				settings.positiveRedirectUrl || null,
				JSON.stringify(settings.positiveQueryParams),
				settings.negativeRedirectUrl || null,
				JSON.stringify(settings.negativeQueryParams),
				settings.allowedLabelIds,
				excludedSenderList(settings.excludedSenders),
			],
		);

		for (const change of changes) {
			await tx(
				`INSERT INTO audit_log (workspace_id, entity_type, entity_id, event, actor_type, actor_id, metadata)
				 VALUES ($1, 'inbox', $2, 'inbox.updated', 'user', $3, $4::jsonb)`,
				[
					input.accountId,
					input.inboxId,
					input.actorId,
					JSON.stringify({ field: change.field, old: change.old, new: change.new }),
				],
			);
		}
	};
	if (input.manageTransaction === false) await write(query);
	else await inTransaction(query, write);

	return { settings, changes };
}
