"use server";

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { tickets } from "@/db/schema";
import {
	DAMAGE_PHOTO_STATUSES,
	parseDamageIntake,
	type DamagePhotoStatus,
} from "@/lib/triage/damage-intake";
import { requireTicketEditor } from "../_shared/require-ticket-editor";
import { revalidateTicketView } from "../_shared/ticket-read-cache";

export async function overrideDamagePhoto(
	ticketId: string,
	status: DamagePhotoStatus,
): Promise<{ ok: true } | { ok: false; error: string }> {
	const { session } = await requireTicketEditor(ticketId);
	if (!(DAMAGE_PHOTO_STATUSES as readonly string[]).includes(status)) {
		return { ok: false, error: "Choose a photo status." };
	}
	const [ticket] = await db
		.select({ damageIntake: tickets.damageIntake })
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);
	const current = parseDamageIntake(ticket?.damageIntake);
	if (!current) return { ok: false, error: "This ticket has no damage intake." };

	await db
		.update(tickets)
		.set({
			damageIntake: {
				...current,
				overrideStatus: status,
				overriddenBy: session.user.id,
			},
			updatedAt: new Date(),
		})
		.where(eq(tickets.id, ticketId));
	revalidateTicketView(ticketId);
	return { ok: true };
}
