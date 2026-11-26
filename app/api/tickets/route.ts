import { NextResponse } from "next/server";
import { unscopedQuery } from "@/db";
import { createFormTicket } from "@/lib/create-form-ticket";
import { runWithWorkspace, workspaceBySlug } from "@/lib/workspace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const corsHeaders = {
	"Access-Control-Allow-Origin": "*",
	"Access-Control-Allow-Methods": "POST, OPTIONS",
	"Access-Control-Allow-Headers": "Content-Type",
};

function json(body: unknown, status = 200) {
	return NextResponse.json(body, { status, headers: corsHeaders });
}

export async function OPTIONS() {
	return new NextResponse(null, { status: 204, headers: corsHeaders });
}

export async function POST(request: Request) {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return json(
			{ error: "Send JSON with name, email, category, and body." },
			400,
		);
	}

	if (!body || typeof body !== "object" || Array.isArray(body)) {
		return json(
			{ error: "Send JSON with name, email, category, and body." },
			400,
		);
	}

	const payload = body as Record<string, unknown>;
	const slug = typeof payload.workspaceSlug === "string" ? payload.workspaceSlug : "";
	const named = slug ? await workspaceBySlug(slug) : null;
	const only = named
		? null
		: await unscopedQuery<{ id: string }>(
				`SELECT id FROM workspaces ORDER BY created_at LIMIT 2`,
			);
	const workspaceId =
		named?.id ?? (only && only.length === 1 ? only[0]?.id : null);
	if (!workspaceId) {
		return json({ error: "Unknown store." }, 400);
	}
	const result = await runWithWorkspace(workspaceId, () =>
		createFormTicket({
		customerName: typeof payload.name === "string" ? payload.name : "",
		customerEmail: typeof payload.email === "string" ? payload.email : "",
		orderNumber:
			typeof payload.orderNumber === "string" ? payload.orderNumber : null,
		category: typeof payload.category === "string" ? payload.category : "",
		message:
			typeof payload.body === "string"
				? payload.body
				: typeof payload.message === "string"
					? payload.message
					: typeof payload.subject === "string"
						? payload.subject
						: "",
		}),
	);

	if (!result.ok) {
		return json(
			{
				error: result.error,
				fields: "fields" in result ? result.fields : undefined,
			},
			result.status,
		);
	}

	return json({
		ok: true,
		ticketId: result.ticket.id,
		ticketNumber: result.ticketNumber,
	});
}
