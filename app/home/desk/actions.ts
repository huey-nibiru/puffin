"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { tickets } from "@/db/schema";
import { auth } from "@/lib/auth";
import { VIEW_CATEGORIES, type ViewCategory } from "@/app/ticket-queue/queue/ticket-view-filters";

export type CreateConversationResult =
	| { ok: true; ticketId: string }
	| { ok: false; error: string };

function isCategory(value: string): value is Exclude<ViewCategory, "any"> {
	return (VIEW_CATEGORIES as readonly string[]).includes(value) && value !== "any";
}

export async function createConversation(input: {
	email: string;
	name: string;
	message: string;
	category: string;
}): Promise<CreateConversationResult> {
	const session = await auth();
	if (!session?.user?.id || !session.activeWorkspaceId) {
		return { ok: false, error: "Sign in to open a conversation." };
	}
	if (!session.shopConnected) {
		return { ok: false, error: "Connect a Shopify store before opening a conversation." };
	}

	const email = input.email.trim().toLowerCase();
	const name = input.name.trim().slice(0, 255);
	const message = input.message.trim();
	if (!email || !email.includes("@")) {
		return { ok: false, error: "Enter the customer's email." };
	}
	if (!message) {
		return { ok: false, error: "Enter the customer's message." };
	}
	const category = isCategory(input.category) ? input.category : "general_inquiry";

	try {
		const [ticket] = await db
			.insert(tickets)
			.values({
				gmailThreadId: `manual-${crypto.randomUUID()}`,
				customerEmail: email,
				customerName: name || null,
				message,
				category,
				aiSummary: "Opened from the desk.",
				openedAt: new Date(),
			})
			.returning({ id: tickets.id });
		if (!ticket) return { ok: false, error: "The conversation could not be created." };
		revalidatePath("/main");
		revalidatePath("/home");
		revalidatePath("/metrics/dashboard");
		return { ok: true, ticketId: ticket.id };
	} catch (error) {
		console.error("[createConversation]", error);
		return { ok: false, error: "The conversation could not be created." };
	}
}
