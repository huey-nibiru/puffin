import { desc } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { emails } from "@/db/schema";
import { auth } from "@/lib/auth";
import { scanRecentMailbox } from "@/lib/gmail/poll-inbox";
import { runWithWorkspace } from "@/lib/workspace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type ScanPayload = {
	connected: boolean;
	ingested: number;
	revision: string;
};

const inflight = new Map<string, Promise<ScanPayload>>();

export async function GET() {
	const session = await auth();
	if (!session?.shopConnected || !session.activeWorkspaceId) {
		return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	}

	const workspaceId = session.activeWorkspaceId;
	let job = inflight.get(workspaceId);
	if (!job) {
		job = runWithWorkspace(workspaceId, () => scanWorkspace(workspaceId)).finally(() => {
			inflight.delete(workspaceId);
		});
		inflight.set(workspaceId, job);
	}

	return NextResponse.json(await job);
}

async function scanWorkspace(workspaceId: string): Promise<ScanPayload> {
	let ingested = 0;
	let connected = true;
	try {
		const scan = await scanRecentMailbox(workspaceId);
		ingested = scan.ingested;
		if (scan.pending || scan.ingested > 0) {
			console.log(
				`[gmail inbox-scan] batch ingested ${scan.ingested} of ${scan.scanned}${scan.pending ? ", more remaining" : ""}`,
			);
		}
		if (scan.errors.length > 0) {
			console.error("[gmail inbox-scan]", scan.errors.slice(0, 3));
		}
	} catch (error) {
		const message = error instanceof Error ? error.message : "Gmail scan failed";
		if (message.includes("Missing Gmail credentials")) {
			connected = false;
		} else {
			console.error("[gmail inbox-scan]", message);
		}
	}

	const [head] = await db
		.select({ id: emails.id, receivedAt: emails.receivedAt })
		.from(emails)
		.orderBy(desc(emails.receivedAt), desc(emails.id))
		.limit(1);

	return {
		connected,
		ingested,
		revision: head ? `${head.receivedAt.toISOString()}:${head.id}` : "empty",
	};
}
