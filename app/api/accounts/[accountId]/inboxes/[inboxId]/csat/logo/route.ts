import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { requireInboxAdmin } from "@/lib/inboxes/access";
import { getInbox } from "@/lib/inboxes/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 2 * 1024 * 1024;

export async function POST(
	request: Request,
	context: { params: Promise<{ accountId: string; inboxId: string }> },
) {
	const { accountId, inboxId } = await context.params;
	const access = await requireInboxAdmin(accountId);
	if (!access.ok) {
		return NextResponse.json({ error: access.error }, { status: access.status });
	}
	const inbox = await getInbox(accountId, inboxId);
	if (!inbox) return NextResponse.json({ error: "Inbox not found." }, { status: 404 });

	const form = await request.formData();
	const file = form.get("file");
	if (!(file instanceof File)) {
		return NextResponse.json({ error: "Choose a PNG or JPG." }, { status: 400 });
	}
	if (file.size > MAX_BYTES) {
		return NextResponse.json({ error: "Logo must be 2 MB or smaller." }, { status: 400 });
	}
	const type = file.type === "image/png" ? "png" : file.type === "image/jpeg" ? "jpg" : null;
	if (!type) {
		return NextResponse.json({ error: "Logo must be a PNG or JPG." }, { status: 400 });
	}
	const bytes = Buffer.from(await file.arrayBuffer());
	const dir = path.join(process.cwd(), "public", "uploads", "csat");
	await mkdir(dir, { recursive: true });
	const filename = `${inboxId}-${Date.now()}.${type}`;
	await writeFile(path.join(dir, filename), bytes);
	return NextResponse.json({ url: `/uploads/csat/${filename}` });
}
