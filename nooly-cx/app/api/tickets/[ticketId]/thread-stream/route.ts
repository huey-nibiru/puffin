import { eq } from "drizzle-orm";
import { db } from "@/db";
import { tickets } from "@/db/schema";
import { auth } from "@/lib/auth";
import { syncGmailThread } from "@/lib/gmail/sync-thread";
import { getTicketThreadSnapshot } from "@/lib/gmail/thread-snapshot";
import { invalidateTicketReadCache } from "@/app/ticket-queue/ticket-read-cache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const POLL_MS = 3_000;

function sleep(ms: number, signal: AbortSignal) {
	return new Promise<void>((resolve) => {
		if (signal.aborted) {
			resolve();
			return;
		}
		const timer = setTimeout(resolve, ms);
		signal.addEventListener(
			"abort",
			() => {
				clearTimeout(timer);
				resolve();
			},
			{ once: true },
		);
	});
}

export async function GET(
	request: Request,
	context: { params: Promise<{ ticketId: string }> },
) {
	const session = await auth();
	if (!session?.hasAccess || !session.user?.id) {
		return new Response("Unauthorized", { status: 401 });
	}

	const { ticketId } = await context.params;
	if (!ticketId) {
		return new Response("Ticket not found", { status: 404 });
	}

	const [ticket] = await db
		.select({ id: tickets.id })
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);
	if (!ticket) {
		return new Response("Ticket not found", { status: 404 });
	}

	const encoder = new TextEncoder();
	const stream = new ReadableStream({
		async start(controller) {
			const send = (event: string, data: unknown) => {
				controller.enqueue(
					encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
				);
			};

			let lastKey = "";
			try {
				while (!request.signal.aborted) {
					const [current] = await db
						.select({
							id: tickets.id,
							gmailThreadId: tickets.gmailThreadId,
							status: tickets.status,
						})
						.from(tickets)
						.where(eq(tickets.id, ticketId))
						.limit(1);

					if (
						!current ||
						current.status === "spam" ||
						current.status === "trash"
					) {
						send("end", { reason: "unavailable" });
						break;
					}

					let snapshot = await getTicketThreadSnapshot(
						current.id,
						current.gmailThreadId,
					);
					if (snapshot.key !== lastKey) {
						lastKey = snapshot.key;
						send("thread", snapshot);
					}

					const sync = await syncGmailThread(current.gmailThreadId);
					if (sync.ingested > 0) {
						invalidateTicketReadCache(ticketId);
						snapshot = await getTicketThreadSnapshot(
							current.id,
							current.gmailThreadId,
						);
						if (snapshot.key !== lastKey) {
							lastKey = snapshot.key;
							send("thread", snapshot);
						}
					} else if (snapshot.key === lastKey) {
						send("ping", { t: Date.now() });
					}

					await sleep(POLL_MS, request.signal);
				}
			} catch (error) {
				if (!request.signal.aborted) {
					const message =
						error instanceof Error ? error.message : "Thread listener failed";
					try {
						send("error", { message });
					} catch {
						// Stream already closed.
					}
				}
			} finally {
				try {
					controller.close();
				} catch {
					// Already closed.
				}
			}
		},
		cancel() {},
	});

	return new Response(stream, {
		headers: {
			"Content-Type": "text/event-stream; charset=utf-8",
			"Cache-Control": "no-cache, no-store, no-transform",
			Connection: "keep-alive",
			"X-Accel-Buffering": "no",
		},
	});
}
