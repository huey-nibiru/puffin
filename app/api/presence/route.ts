import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import {
	listPresentAgents,
	readAgentPresence,
	setAgentPresence,
} from "@/lib/agent-presence";
import { isPresence } from "@/lib/presence";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function snapshot(userId: string) {
	const [status, agents] = await Promise.all([
		readAgentPresence(userId),
		listPresentAgents(),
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

	let status: unknown;
	try {
		const body = (await request.json()) as { status?: unknown };
		status = body.status;
	} catch {
		status = undefined;
	}
	if (!isPresence(status)) {
		return NextResponse.json({ error: "Invalid status" }, { status: 400 });
	}

	await setAgentPresence(session.user.id, status);
	return NextResponse.json(await snapshot(session.user.id));
}
