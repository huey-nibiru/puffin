import { requireAccount } from "@/lib/analytics/service";

export async function requireInboxAdmin(accountId: string) {
	const access = await requireAccount(accountId);
	if (!access.ok) return access;
	return access;
}
