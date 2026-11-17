import { revalidatePath } from "next/cache";
import { createTtlCache } from "@/lib/ttl-cache";

/**
 * One warm ticket read shared by a hover prefetch and the click that follows.
 * Ten seconds covers that gap. Mutations and a newly ingested Gmail message
 * drop the entry so a refresh never paints a stale thread.
 */
const ticketThreadCache = createTtlCache<unknown>(10_000, 40);

export function readTicketThreadCached<T>(
	ticketId: string,
	load: () => Promise<T>,
): Promise<T> {
	return ticketThreadCache.get(ticketId, load) as Promise<T>;
}

export function invalidateTicketReadCache(ticketId: string) {
	ticketThreadCache.drop(ticketId);
}

/** Drop the warm read, then refresh the queue page. Auth and validation stay in the caller. */
export function revalidateTicketView(ticketId: string) {
	invalidateTicketReadCache(ticketId);
	revalidatePath("/main");
}
