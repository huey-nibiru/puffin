import { NextResponse } from "next/server";
import { today } from "@/lib/operations/dates";
import {
	applyPoFieldEdit,
	buildPurchaseOrders,
	calc,
	receivePo,
	signPo,
	unsignPo,
} from "@/lib/operations/rules";
import {
	isErrorResponse,
	withOperationsSession,
} from "@/lib/operations/session";
import {
	getPo,
	loadOpsState,
	saveIngredient,
	saveLedger,
	savePo,
} from "@/lib/operations/store";
import type { OpsPo, OpsPoStatus } from "@/lib/operations/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PUT(request: Request) {
	try {
		const body = (await request.json()) as {
			action?: string;
			id?: string;
			data?: OpsPo;
			field?: "to" | "cc" | "note" | "invoice";
			value?: string | number | string[];
			status?: OpsPoStatus;
			ship?: OpsPo["ship"];
		};
		const result = await withOperationsSession(async (_workspaceId, me) => {
			const state = await loadOpsState(me);
			if (body.action === "create") {
				const rows = calc({
					flavors: state.flavors,
					ings: state.ings,
					plan: state.plan,
					cfg: state.cfg,
					pos: state.pos,
				});
				const built = buildPurchaseOrders({
					rows,
					sups: state.sups,
					ings: state.ings,
					flavors: state.flavors,
					plan: state.plan,
					cfg: state.cfg,
					existing: state.pos,
				});
				for (const [id, po] of Object.entries(built.created)) {
					await savePo(id, po);
				}
				return { ...(await loadOpsState(me)), skipped: built.skipped };
			}
			if (!body.id) throw new Error("Missing purchase order");
			const current = (await getPo(body.id)) || body.data;
			if (!current) throw new Error("Purchase order not found");
			if (body.action === "save" && body.data) {
				await savePo(body.id, body.data);
			} else if (body.action === "sign") {
				await savePo(body.id, signPo(current, state.cfg, me.email, me.id));
			} else if (body.action === "unsign") {
				await savePo(body.id, unsignPo(current, state.cfg, me.email));
			} else if (body.action === "edit" && body.field) {
				await savePo(
					body.id,
					applyPoFieldEdit(current, body.field, body.value ?? ""),
				);
			} else if (body.action === "status" && body.status) {
				const next = { ...current, ship: { ...(current.ship || {}) } };
				next.status = body.status;
				if (body.status === "shipped" && !next.ship.shipDate) {
					next.ship.shipDate = today();
				}
				if (body.status === "cancelled") {
					next.log = [
						...(next.log || []),
						{ ts: Date.now(), text: "Cancelled" },
					];
				} else {
					next.log = [
						...(next.log || []),
						{ ts: Date.now(), text: `Marked ${body.status}` },
					];
				}
				await savePo(body.id, next);
			} else if (body.action === "ship" && body.ship) {
				const next = {
					...current,
					ship: { ...(current.ship || {}), ...body.ship },
					log: [
						...(current.log || []),
						{ ts: Date.now(), text: "Updated shipment details" },
					],
				};
				await savePo(body.id, next);
			} else if (body.action === "receive") {
				const received = receivePo(
					current,
					state.ings,
					typeof body.value === "number" ? body.value : current.invoice,
				);
				await savePo(body.id, received.po);
				for (const [ingId, ingredient] of Object.entries(received.ings)) {
					if (state.ings[ingId]) await saveIngredient(ingId, ingredient);
				}
				await saveLedger(`po-${body.id}`, received.ledger);
			} else {
				throw new Error("Unknown purchase order action");
			}
			return loadOpsState(me);
		});
		if (isErrorResponse(result)) return result;
		return NextResponse.json(result);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return NextResponse.json({ error: message }, { status: 500 });
	}
}
