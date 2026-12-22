"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { agentGuidance, auditLog, memberships, users, workspaces } from "@/db/schema";
import {
	AGENT_ACTION_TYPES,
	parseAgentToolConfig,
	type AgentActionType,
} from "@/lib/triage/agent-tool";
import { ensureWorkspaceGuidance } from "@/lib/triage/load-guidance";
import { bindRequestWorkspace } from "@/lib/workspace";
import { auth } from "@/lib/auth";
import { isColorTheme } from "@/lib/color-theme";
import { ensureColorThemeColumn } from "@/lib/color-theme-store";
import { hashPassword, passwordError, verifyPassword } from "@/lib/password";

export type InviteState = {
	error?: string;
	success?: string;
};

const USER_STATUSES = ["invited", "active", "revoked"] as const;
type UserStatus = (typeof USER_STATUSES)[number];

function isUserStatus(value: string): value is UserStatus {
	return (USER_STATUSES as readonly string[]).includes(value);
}

function normalizeEmail(value: string): string {
	return value.trim().toLowerCase();
}

function isValidEmail(email: string): boolean {
	return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

async function requireAdmin(): Promise<{ id: string; workspaceId: string }> {
	const desk = await requireDesk();
	const session = await auth();
	if (session?.role !== "admin") throw new Error("Unauthorized");
	return desk;
}

async function requireDesk(): Promise<{ id: string; workspaceId: string }> {
	const session = await auth();
	if (!session?.user?.id || !session.activeWorkspaceId) {
		throw new Error("Unauthorized");
	}
	return { id: session.user.id, workspaceId: session.activeWorkspaceId };
}

export async function inviteUser(
	_prev: InviteState,
	formData: FormData,
): Promise<InviteState> {
	const admin = await requireAdmin();
	const email = normalizeEmail(String(formData.get("email") ?? ""));
	const password = String(formData.get("password") ?? "");

	if (!isValidEmail(email)) {
		return { error: "Enter a valid email address." };
	}
	if (password) {
		const invalid = passwordError(password);
		if (invalid) return { error: invalid };
	}
	const passwordHash = password ? await hashPassword(password) : null;

	const now = new Date();
	const [existing] = await db
		.select({ id: users.id })
		.from(users)
		.where(eq(users.email, email))
		.limit(1);

	if (existing) {
		const [membership] = await db
			.select({ status: memberships.status })
			.from(memberships)
			.where(
				and(
					eq(memberships.workspaceId, admin.workspaceId),
					eq(memberships.userId, existing.id),
				),
			)
			.limit(1);
		if (membership && membership.status !== "revoked") {
			return { error: "This email is already on the team." };
		}
		await upsertMembership(admin.workspaceId, existing.id, admin.id, now);
		if (passwordHash) {
			await db
				.update(users)
				.set({ passwordHash, updatedAt: now })
				.where(eq(users.id, existing.id));
		}
		revalidatePath("/settings", "layout");
		return {
			success: membership ? `Re-invited ${email}.` : `Invite sent to ${email}.`,
		};
	}

	const [created] = await db
		.insert(users)
		.values({
			email,
			role: "agent",
			status: "invited",
			invitedBy: admin.id,
			invitedAt: now,
			passwordHash,
		})
		.returning({ id: users.id });

	if (!created) {
		return { error: "Couldn't create the invite." };
	}

	await upsertMembership(admin.workspaceId, created.id, admin.id, now);

	await db.insert(auditLog).values({
		entityType: "user",
		entityId: created.id,
		event: "user.invited",
		actorType: "user",
		actorId: admin.id,
		metadata: { email },
	});

	revalidatePath("/settings", "layout");
	return { success: `Invite sent to ${email}.` };
}

export async function updateAgentStatus(userId: string, status: string) {
	const admin = await requireAdmin();

	if (!isUserStatus(status)) {
		throw new Error("Invalid status");
	}
	if (userId === admin.id) {
		throw new Error("You can't change your own status");
	}

	const [target] = await db
		.select({ id: users.id, status: users.status })
		.from(users)
		.where(eq(users.id, userId))
		.limit(1);

	if (!target) {
		throw new Error("User not found");
	}

	const now = new Date();
	await db
		.update(memberships)
		.set({ status, updatedAt: now })
		.where(
			and(
				eq(memberships.workspaceId, admin.workspaceId),
				eq(memberships.userId, userId),
			),
		);
	await db
		.update(users)
		.set({ status, updatedAt: now })
		.where(eq(users.id, userId));

	await db.insert(auditLog).values({
		entityType: "user",
		entityId: userId,
		event: "user.status_changed",
		actorType: "user",
		actorId: admin.id,
		metadata: { from: target.status, to: status },
	});

	revalidatePath("/settings", "layout");
}

export type DeskState = {
	error?: string;
	success?: string;
};

export async function saveStore(
	_prev: DeskState,
	formData: FormData,
): Promise<DeskState> {
	const admin = await requireDesk();
	const name = String(formData.get("name") ?? "").trim();
	const supportFromName = String(formData.get("supportFromName") ?? "").trim();
	const supportFromEmail = normalizeEmail(
		String(formData.get("supportFromEmail") ?? ""),
	);
	const ticketPrefix = String(formData.get("ticketPrefix") ?? "")
		.trim()
		.toLowerCase();

	if (!name || name.length > 255) {
		return { error: "Enter the store name." };
	}
	if (!supportFromName || supportFromName.length > 255) {
		return { error: "Enter the name customers see on a reply." };
	}
	if (!isValidEmail(supportFromEmail)) {
		return { error: "Enter the mailbox address replies send from." };
	}
	if (!/^[a-z0-9][a-z0-9-]{0,31}$/.test(ticketPrefix)) {
		return {
			error: "The ticket prefix needs letters, numbers, or hyphens.",
		};
	}

	await db
		.update(workspaces)
		.set({
			name,
			supportFromName,
			supportFromEmail,
			ticketPrefix,
			updatedAt: new Date(),
		})
		.where(eq(workspaces.id, admin.workspaceId));

	revalidatePath("/settings", "layout");
	return { success: "Store saved." };
}

export async function saveGuidance(
	_prev: DeskState,
	formData: FormData,
): Promise<DeskState> {
	const admin = await requireDesk();
	const signature = String(formData.get("signature") ?? "").trim();
	const playbook = String(formData.get("playbook") ?? "").trim();

	if (signature.length > 2000) {
		return { error: "The signature is too long." };
	}
	if (!playbook) {
		return { error: "Write the guidance drafts should follow." };
	}
	if (playbook.length > 200_000) {
		return { error: "The guidance is too long." };
	}

	const generalRules = String(formData.get("generalRules") ?? "").trim();
	if (generalRules.length > 1000) {
		return { error: "General rules must be 1,000 characters or fewer." };
	}

	await db
		.update(workspaces)
		.set({
			signature,
			playbook,
			generalRules,
			updatedAt: new Date(),
		})
		.where(eq(workspaces.id, admin.workspaceId));

	revalidatePath("/settings", "layout");
	return { success: "Guidance saved." };
}

export async function saveAgentTool(
	_prev: DeskState,
	formData: FormData,
): Promise<DeskState> {
	const admin = await requireDesk();
	const capRaw = String(formData.get("refundCap") ?? "").trim();
	let refundCapCents: number | null = null;
	if (capRaw) {
		const normalized = capRaw.replace(/[$,\s]/g, "");
		if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
			return { error: "Enter a refund cap in dollars, like 25.00." };
		}
		const dollars = Number(normalized);
		if (dollars > 1_000_000) {
			return { error: "The refund cap is too high." };
		}
		refundCapCents = Math.round(dollars * 100);
	}

	const current = parseAgentToolConfig(
		(
			await db
				.select({ agentConfig: workspaces.agentConfig })
				.from(workspaces)
				.where(eq(workspaces.id, admin.workspaceId))
				.limit(1)
		)[0]?.agentConfig,
	);

	const actions = { ...current.actions };
	const askHumanBefore = { ...current.askHumanBefore };
	for (const key of AGENT_ACTION_TYPES) {
		actions[key] = formData.get(`action_${key}`) === "on";
		askHumanBefore[key] =
			key === "issue_refund" ||
			key === "issue_replacement" ||
			key === "cancel_order" ||
			key === "manage_subscription"
				? true
				: formData.get(`ask_${key}`) === "on";
	}

	await db
		.update(workspaces)
		.set({
			agentConfig: {
				enabled: formData.get("enabled") === "on",
				wismo: formData.get("wismo") === "on",
				generalInquiry: formData.get("generalInquiry") === "on",
				damagedItem: formData.get("damagedItem") === "on",
				missingItem: formData.get("missingItem") === "on",
				refundRequest: formData.get("refundRequest") === "on",
				refundCapCents,
				refundMaxPercent: parseOptionalNumber(formData.get("refundMaxPercent")),
				dailyRefundCapCents: dollarsToCentsField(
					formData.get("dailyRefundCap"),
				),
				dailyRefundCount: parseOptionalInt(formData.get("dailyRefundCount")),
				replacementCapCents: dollarsToCentsField(
					formData.get("replacementCap"),
				),
				dailyReplacementCount: parseOptionalInt(
					formData.get("dailyReplacementCount"),
				),
				dailyReplacementCapCents: dollarsToCentsField(
					formData.get("dailyReplacementCap"),
				),
				requireApproval: true,
				actions,
				askHumanBefore,
			},
			updatedAt: new Date(),
		})
		.where(eq(workspaces.id, admin.workspaceId));

	revalidatePath("/settings", "layout");
	return { success: "AI agent saved." };
}

export async function saveAgentGuidance(
	_prev: DeskState,
	formData: FormData,
): Promise<DeskState> {
	const desk = await requireDesk();
	await bindRequestWorkspace(desk.workspaceId, desk.id);
	await ensureWorkspaceGuidance();
	const id = String(formData.get("id") ?? "");
	const trigger = String(formData.get("trigger") ?? "").trim();
	const instructions = String(formData.get("instructions") ?? "").trim();
	const escalation = String(formData.get("escalation") ?? "").trim();
	if (!id || !trigger || !instructions) {
		return { error: "Guidance needs a trigger and instructions." };
	}
	await db
		.update(agentGuidance)
		.set({
			trigger,
			instructions,
			escalation,
			enabled: formData.get("enabled") === "on",
			requiresApproval: true,
			updatedAt: new Date(),
		})
		.where(
			and(
				eq(agentGuidance.id, id),
				eq(agentGuidance.workspaceId, desk.workspaceId),
			),
		);
	revalidatePath("/settings", "layout");
	return { success: "Guidance saved." };
}

function parseOptionalNumber(value: FormDataEntryValue | null): number | null {
	const raw = String(value ?? "").trim();
	if (!raw) return null;
	const amount = Number(raw);
	return Number.isFinite(amount) ? amount : null;
}

function parseOptionalInt(value: FormDataEntryValue | null): number | null {
	const amount = parseOptionalNumber(value);
	if (amount == null) return null;
	return Math.max(0, Math.floor(amount));
}

function dollarsToCentsField(value: FormDataEntryValue | null): number | null {
	const raw = String(value ?? "")
		.trim()
		.replace(/[$,\s]/g, "");
	if (!raw) return null;
	if (!/^\d+(\.\d{1,2})?$/.test(raw)) return null;
	return Math.round(Number(raw) * 100);
}

export async function setPassword(
	_prev: DeskState,
	formData: FormData,
): Promise<DeskState> {
	const session = await auth();
	if (!session?.hasAccess || !session.user?.id) {
		return { error: "Sign in again." };
	}

	const next = String(formData.get("password") ?? "");
	const confirm = String(formData.get("confirm") ?? "");
	const current = String(formData.get("current") ?? "");
	const invalid = passwordError(next);
	if (invalid) return { error: invalid };
	if (next !== confirm) return { error: "Those passwords don't match." };

	const [row] = await db
		.select({ passwordHash: users.passwordHash })
		.from(users)
		.where(eq(users.id, session.user.id))
		.limit(1);
	if (!row) return { error: "Sign in again." };
	if (row.passwordHash) {
		const matches = await verifyPassword(current, row.passwordHash);
		if (!matches) return { error: "The current password is wrong." };
	}

	await db
		.update(users)
		.set({
			passwordHash: await hashPassword(next),
			updatedAt: new Date(),
		})
		.where(eq(users.id, session.user.id));

	revalidatePath("/settings/profile");
	return { success: "Password saved. You can sign in with it next time." };
}

export async function setColorTheme(theme: string): Promise<{ error?: string }> {
	const session = await auth();
	if (!session?.user?.id) return { error: "Sign in required." };
	if (!isColorTheme(theme)) return { error: "Unknown theme." };
	await ensureColorThemeColumn();
	await db
		.update(users)
		.set({ colorTheme: theme, updatedAt: new Date() })
		.where(eq(users.id, session.user.id));
	revalidatePath("/", "layout");
	return {};
}

async function upsertMembership(
	workspaceId: string,
	userId: string,
	invitedBy: string,
	now: Date,
) {
	await db
		.insert(memberships)
		.values({
			workspaceId,
			userId,
			role: "agent",
			status: "invited",
			invitedBy,
			invitedAt: now,
		})
		.onConflictDoUpdate({
			target: [memberships.workspaceId, memberships.userId],
			set: { status: "invited", invitedBy, invitedAt: now, updatedAt: now },
		});
}
