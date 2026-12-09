import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import {
	listAgentPresence,
	readAgentPresence,
	setAgentPresence,
	touchAgentPresence,
} from "@/lib/agent-presence";
import { isPresence } from "@/lib/presence";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function snapshot(userId: string) {
	const [status, agents] = await Promise.all([
		readAgentPresence(userId),
		listAgentPresence(),
	]);
	return { status, agents };
}

export async function GET() {
	const session = await auth();
	if (!session?.hasAccess || !session.user?.id) {
		return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	}
	return NextResponse.json(await snapshot(session.user.id));
}

export async function POST(request: Request) {
	const session = await auth();
	if (!session?.hasAccess || !session.user?.id) {
		return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	}

	let body: { status?: unknown; ping?: unknown };
	try {
		body = (await request.json()) as { status?: unknown; ping?: unknown };
	} catch {
		return NextResponse.json({ error: "Invalid status" }, { status: 400 });
	}
	if (body.ping === true) {
		await touchAgentPresence(session.user.id);
	} else if (isPresence(body.status)) {
		await setAgentPresence(session.user.id, body.status);
	} else {
		return NextResponse.json({ error: "Invalid status" }, { status: 400 });
	}
	return NextResponse.json(await snapshot(session.user.id));
}
