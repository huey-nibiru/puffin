import { NextResponse } from "next/server";
import { today } from "@/lib/wholesale/dates";
import { stampOrder } from "@/lib/wholesale/rules";
import {
	draftWholesaleMail,
	sendWholesaleMail,
} from "@/lib/wholesale/mail";
import { isErrorResponse, withWholesaleSession } from "@/lib/wholesale/session";
import {
	getCustomerByExternalId,
	saveCustomer,
} from "@/lib/wholesale/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
	const body = (await request.json()) as {
		id?: string;
		to?: string;
		subject?: string;
		message?: string;
		draft?: boolean;
		stage?: string;
		nextStep?: string;
		by?: string;
	};
	const to = body.to?.trim() || "";
	const message = body.message || "";
	if (!body.id || !to || !message.trim()) {
		return NextResponse.json({ error: "Missing mail fields" }, { status: 400 });
	}
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
		return NextResponse.json({ error: "Check the email address." }, { status: 400 });
	}
	try {
		const result = await withWholesaleSession(async () => {
			const customer = await getCustomerByExternalId(body.id as string);
			if (!customer) throw new Error("Account not found");
			const subject = body.subject?.trim() || `Wholesale for ${customer.name}`;
			const mail = body.draft
				? await draftWholesaleMail({ to, subject, body: message })
				: await sendWholesaleMail({ to, subject, body: message });
			const day = today();
			let next = {
				...customer,
				email: to,
				lastTouch: day,
				updatedAt: day,
				updatedBy: body.by || customer.updatedBy,
				log: [
					...(customer.log || []),
					{
						at: Date.now(),
						by: body.by || "team",
						type: body.draft ? "draft" : "sent",
						text: message.slice(0, 280),
					},
				],
			};
			if (!body.draft) {
				next = stampOrder(customer.stage, {
					...next,
					stage: body.stage || customer.stage,
					waitingOn: "them",
					nextStep: body.nextStep?.trim() || customer.nextStep,
				});
			}
			const saved = await saveCustomer(next);
			return { mail, customer: saved };
		});
		if (isErrorResponse(result)) return result;
		return NextResponse.json(result);
	} catch (error) {
		const messageText = error instanceof Error ? error.message : String(error);
		return NextResponse.json({ error: messageText }, { status: 500 });
	}
}
