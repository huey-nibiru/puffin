import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { requireInboxAdmin } from "@/lib/inboxes/access";
import { getInbox, listAgents, listLabels, listStores, saveInbox } from "@/lib/inboxes/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
	_request: Request,
	context: { params: Promise<{ accountId: string; inboxId: string }> },
) {
	const { accountId, inboxId } = await context.params;
	const access = await requireInboxAdmin(accountId);
	if (!access.ok) {
		return NextResponse.json({ error: access.error }, { status: access.status });
	}
	const inbox = await getInbox(accountId, inboxId);
	if (!inbox) return NextResponse.json({ error: "Inbox not found." }, { status: 404 });
	const [agents, labels, stores] = await Promise.all([
		listAgents(accountId),
		listLabels(accountId),
		listStores(accountId),
	]);
	return NextResponse.json({ inbox, agents, labels, stores });
}

export async function PATCH(
	request: Request,
	context: { params: Promise<{ accountId: string; inboxId: string }> },
) {
	const { accountId, inboxId } = await context.params;
	const access = await requireInboxAdmin(accountId);
	if (!access.ok) {
		return NextResponse.json({ error: access.error }, { status: access.status });
	}
	const current = await getInbox(accountId, inboxId);
	if (!current) return NextResponse.json({ error: "Inbox not found." }, { status: 404 });
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
	}
	try {
		const saved = await saveInbox({
			accountId,
			inboxId,
			actorId: access.session.user.id,
			current: current.form,
			patch: body,
		});
		return NextResponse.json({
			inbox: { ...current, name: saved.settings.name, form: saved.settings },
		});
	} catch (error) {
		if (error instanceof ZodError) {
			return NextResponse.json(
				{ error: error.issues[0]?.message ?? "Check the form and try again." },
				{ status: 400 },
			);
		}
		const message = error instanceof Error ? error.message : "Could not save the inbox.";
		if (/duplicate key|unique/i.test(message)) {
			return NextResponse.json(
				{ error: "An inbox with that name already exists." },
				{ status: 409 },
			);
		}
		return NextResponse.json({ error: message }, { status: 400 });
	}
}
