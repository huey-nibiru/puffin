import { requireAccount } from "@/lib/analytics/service";

export async function requireInboxAdmin(accountId: string) {
	const access = await requireAccount(accountId);
	if (!access.ok) return access;
	if (access.membership.role !== "admin") {
		return {
			ok: false as const,
			status: 403,
			error: "Only an administrator can change inboxes.",
		};
	}
	return access;
}
