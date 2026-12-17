import { eq } from "drizzle-orm";
import { db } from "@/db";
import { tickets } from "@/db/schema";
import { auth } from "@/lib/auth";
import { syncGmailThread } from "@/lib/gmail/sync-thread";
import { getTicketThreadSnapshot } from "@/lib/gmail/thread-snapshot";
import { invalidateTicketReadCache } from "@/app/ticket-queue/_shared/ticket-read-cache";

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
			let lastAssignment: string | null = null;
			let firstPoll = true;
			try {
				while (!request.signal.aborted) {
					const [current] = await db
						.select({
							id: tickets.id,
							gmailThreadId: tickets.gmailThreadId,
							status: tickets.status,
							assignedTo: tickets.assignedTo,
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

					const assignment = `${current.assignedTo ?? ""}|${current.status}`;
					if (lastAssignment !== null && assignment !== lastAssignment) {
						invalidateTicketReadCache(ticketId);
						send("ticket", {
							assignedTo: current.assignedTo,
							status: current.status,
						});
					}
					lastAssignment = assignment;

					const notifyThread = (snapshot: Awaited<
						ReturnType<typeof getTicketThreadSnapshot>
					>) => {
						// Drop the warm ticket read so router.refresh() cannot
						// repaint a stale thread after this event advances the cursor.
						invalidateTicketReadCache(ticketId);
						lastKey = snapshot.key;
						send("thread", snapshot);
					};

					let snapshot = await getTicketThreadSnapshot(
						current.id,
						current.gmailThreadId,
					);
					if (snapshot.key !== lastKey) {
						notifyThread(snapshot);
					}

					// Force a Gmail pull on connect so an open ticket catches up
					// even if the 15s sync cache still holds a prior empty result.
					const sync = await syncGmailThread(current.gmailThreadId, {
						force: firstPoll,
					});
					firstPoll = false;
					if (sync.ingested > 0 || sync.recipientsUpdated > 0) {
						snapshot = await getTicketThreadSnapshot(
							current.id,
							current.gmailThreadId,
						);
						if (snapshot.key !== lastKey) {
							notifyThread(snapshot);
						} else {
							// Attach-only updates and recipient backfill keep the
							// same message count. Drop the warm read, and nudge
							// the client when recipients arrived without a new message.
							invalidateTicketReadCache(ticketId);
							if (sync.recipientsUpdated > 0) {
								send("thread", { ...snapshot, key: `${snapshot.key}:r` });
							}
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
