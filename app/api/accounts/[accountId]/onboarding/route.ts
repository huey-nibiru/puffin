import { NextResponse } from "next/server";
import { z } from "zod";
import { isOnboardingKey } from "@/lib/analytics/onboarding";
import { loadOnboarding, requireAccount, setOnboardingTask } from "@/lib/analytics/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
	_request: Request,
	context: { params: Promise<{ accountId: string }> },
) {
	const { accountId } = await context.params;
	const access = await requireAccount(accountId);
	if (!access.ok) {
		return NextResponse.json({ error: access.error }, { status: access.status });
	}
	return NextResponse.json(await loadOnboarding(accountId));
}

const bodySchema = z.object({
	taskKey: z.string(),
	completed: z.boolean(),
});

export async function POST(
	request: Request,
	context: { params: Promise<{ accountId: string }> },
) {
	const { accountId } = await context.params;
	const access = await requireAccount(accountId);
	if (!access.ok) {
		return NextResponse.json({ error: access.error }, { status: access.status });
	}
	const body = bodySchema.safeParse(await request.json().catch(() => null));
	if (!body.success || !isOnboardingKey(body.data.taskKey)) {
		return NextResponse.json({ error: "Unknown task." }, { status: 400 });
	}
	await setOnboardingTask(accountId, body.data.taskKey, body.data.completed);
	return NextResponse.json(await loadOnboarding(accountId));
}
