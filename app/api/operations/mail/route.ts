import { NextResponse } from "next/server";
import {
	draftOpsMail,
	findOpsThread,
	gmailDraftUrl,
	gmailThreadUrl,
	loadOpsThread,
	replyOpsThread,
	sendOpsMail,
} from "@/lib/operations/mail";
import { allSigned, mailBody, mailSubject } from "@/lib/operations/rules";
import {
	isErrorResponse,
	withOperationsSession,
} from "@/lib/operations/session";
import { getPo, loadOpsState, savePo } from "@/lib/operations/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
	try {
		const body = (await request.json()) as {
			action?: "send" | "draft" | "sync" | "syncall" | "reply";
			id?: string;
			text?: string;
		};
		const result = await withOperationsSession(async (_workspaceId, me) => {
			const state = await loadOpsState(me);
			if (body.action === "syncall") {
				const threads: Record<string, { msgs: Awaited<ReturnType<typeof loadOpsThread>>; err?: string }> =
					{};
				for (const [id, po] of Object.entries(state.pos)) {
					if (["draft", "approved", "cancelled", "received"].includes(po.status)) {
						continue;
					}
					threads[id] = await syncOne(id, po.num, po.threadId);
				}
				return { state: await loadOpsState(me), threads };
			}
			if (!body.id) throw new Error("Missing purchase order");
			const po = await getPo(body.id);
			if (!po) throw new Error("Purchase order not found");
			if (body.action === "send" || body.action === "draft") {
				if (!allSigned(po, state.cfg) || po.status !== "approved") {
					throw new Error("This PO needs both sign-offs first");
				}
				if (!po.to?.length) {
					throw new Error("Add a vendor email in the To field first");
				}
				const payload = {
					to: po.to,
					cc: po.cc || [],
					subject: mailSubject(po, state.cfg.brand),
					body: mailBody({
						po,
						cfg: state.cfg,
						supplier: state.sups[po.sup],
						ings: state.ings,
					}),
				};
				if (body.action === "draft") {
					const draft = await draftOpsMail(payload);
					const next = {
						...po,
						draftUrl: draft.id ? gmailDraftUrl(draft.id) : po.draftUrl,
						log: [
							...(po.log || []),
							{ ts: Date.now(), text: "Gmail draft created" },
						],
					};
					await savePo(body.id, next);
				} else {
					const sent = await sendOpsMail(payload);
					const next = {
						...po,
						status: "sent" as const,
						sentAt: Date.now(),
						threadId: sent.threadId || po.threadId || "",
						threadUrl: sent.threadId
							? gmailThreadUrl(sent.threadId)
							: po.threadUrl,
						log: [
							...(po.log || []),
							{ ts: Date.now(), text: `Emailed to ${po.to.join(", ")}` },
						],
					};
					await savePo(body.id, next);
				}
				return { state: await loadOpsState(me) };
			}
			if (body.action === "sync") {
				const thread = await syncOne(body.id, po.num, po.threadId);
				return { state: await loadOpsState(me), thread };
			}
			if (body.action === "reply") {
				const text = body.text?.trim() || "";
				if (!text) throw new Error("Write a reply first");
				if (!po.threadId) throw new Error("Load the Gmail thread first");
				const msgs = await loadOpsThread(po.threadId);
				const last = msgs[msgs.length - 1];
				if (!last?.id) throw new Error("No message to reply to");
				await replyOpsThread({
					threadId: po.threadId,
					messageId: last.id,
					to: po.to,
					cc: po.cc,
					subject: mailSubject(po, state.cfg.brand),
					body: text,
				});
				await savePo(body.id, {
					...po,
					log: [...(po.log || []), { ts: Date.now(), text: "Replied to vendor" }],
				});
				const thread = await syncOne(body.id, po.num, po.threadId);
				return { state: await loadOpsState(me), thread };
			}
			throw new Error("Unknown mail action");
		});
		if (isErrorResponse(result)) return result;
		return NextResponse.json(result);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return NextResponse.json({ error: message }, { status: 500 });
	}
}

async function syncOne(
	id: string,
	num: string,
	threadId?: string,
): Promise<{ msgs: Awaited<ReturnType<typeof loadOpsThread>>; err?: string }> {
	try {
		const po = await getPo(id);
		if (!po) return { msgs: [], err: "Purchase order not found" };
		let nextId = threadId || po.threadId || "";
		let threadUrl = po.threadUrl;
		if (!nextId) {
			const found = await findOpsThread(num);
			if (found) {
				nextId = found.threadId;
				threadUrl = found.threadUrl;
			}
		}
		if (!nextId) return { msgs: [] };
		const msgs = await loadOpsThread(nextId);
		const replies = msgs.length;
		if (replies !== po.replies || nextId !== po.threadId) {
			await savePo(id, {
				...po,
				threadId: nextId,
				threadUrl: threadUrl || gmailThreadUrl(nextId),
				replies,
				log:
					replies > 1 && replies !== po.replies
						? [
								...(po.log || []),
								{ ts: Date.now(), text: `${replies} emails in thread` },
							]
						: po.log,
			});
		}
		return { msgs };
	} catch (error) {
		return {
			msgs: [],
			err: error instanceof Error ? error.message : String(error),
		};
	}
}
