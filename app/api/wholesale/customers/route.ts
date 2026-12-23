import { NextResponse } from "next/server";
import { applyManualWholesale, emptyCustomer } from "@/lib/wholesale/rules";
import { isErrorResponse, withWholesaleSession } from "@/lib/wholesale/session";
import {
	getCustomerByExternalId,
	saveCustomer,
} from "@/lib/wholesale/store";
import type { WholesaleCustomer } from "@/lib/wholesale/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
	const body = (await request.json()) as Partial<WholesaleCustomer> & {
		manualWholesale?: boolean;
	};
	const result = await withWholesaleSession(async () => {
		const existing = body.id ? await getCustomerByExternalId(body.id) : null;
		const base = existing ?? emptyCustomer(body.email || "");
		let next: WholesaleCustomer = {
			...base,
			...body,
			id: body.id || existing?.id || "",
			log: body.log ?? base.log,
			orderIds: body.orderIds ?? base.orderIds,
		};
		if (body.manualWholesale && typeof body.wholesale === "boolean") {
			next = applyManualWholesale(next, body.wholesale);
		} else if (!existing) {
			next.wholesale = true;
			next.wholesaleManual = true;
			next.wholesaleWhy = next.wholesaleWhy || "Set by hand";
		} else if (existing.wholesaleManual) {
			next.wholesale = existing.wholesale;
			next.wholesaleManual = true;
			next.wholesaleWhy = existing.wholesaleWhy;
		}
		return saveCustomer(next);
	});
	if (isErrorResponse(result)) return result;
	return NextResponse.json(result);
}
