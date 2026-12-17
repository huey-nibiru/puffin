"use server";

import { cookies } from "next/headers";
import { and, desc, eq, gt } from "drizzle-orm";
import { accountDeletionCodes } from "@/db/schema";
import { db, unscopedQuery } from "@/db";
import { auth, forgetMemberships } from "@/lib/auth";
import { shopCookieName, workspaceCookieName } from "@/lib/shop-session";
import {
	DELETION_CODE_TTL_MS,
	DELETION_MAX_ATTEMPTS,
	DELETION_RESEND_MS,
	createDeletionCode,
	deletionCodeMatches,
	hashDeletionCode,
	normalizeDeletionCode,
} from "@/lib/account-deletion";
import { sendGmailMessage } from "@/lib/gmail/send-reply";
import {
	bindRequestWorkspace,
	issueWorkspaceCookie,
	membershipsForUser,
} from "@/lib/workspace";

export type DeleteAccountState = {
	error?: string;
	sent?: boolean;
	deleted?: boolean;
	/** Full page load target after the account is gone. */
	home?: string;
	signedOut?: boolean;
};

async function requireAdminAccount(): Promise<{
	userId: string;
	email: string;
	name: string | null;
	workspaceId: string;
	accountName: string;
}> {
	const session = await auth();
	if (!session?.hasAccess || !session.user?.id || !session.user.email || !session.activeWorkspaceId) {
		throw new Error("Unauthorized");
	}
	const membershipList = await membershipsForUser(session.user.id);
	const account = membershipList.find(
		(item) => item.workspaceId === session.activeWorkspaceId,
	);
	if (!account) throw new Error("Unauthorized");
	if (account.role !== "admin") throw new Error("Forbidden");
	await bindRequestWorkspace(account.workspaceId, session.user.id);
	return {
		userId: session.user.id,
		email: session.user.email,
		name: session.user.name ?? null,
		workspaceId: account.workspaceId,
		accountName: account.name,
	};
}

function denied(error: unknown): DeleteAccountState {
	if (error instanceof Error && error.message === "Forbidden") {
		return { error: "Only an administrator can delete this account." };
	}
	return { error: "Sign in again as an administrator." };
}

export async function sendAccountDeletionCode(
	prev: DeleteAccountState,
	formData: FormData,
): Promise<DeleteAccountState> {
	void prev;
	void formData;
	let admin: Awaited<ReturnType<typeof requireAdminAccount>>;
	try {
		admin = await requireAdminAccount();
	} catch (error) {
		return denied(error);
	}

	const [latest] = await db
		.select({ createdAt: accountDeletionCodes.createdAt })
		.from(accountDeletionCodes)
		.where(
			and(
				eq(accountDeletionCodes.workspaceId, admin.workspaceId),
				eq(accountDeletionCodes.userId, admin.userId),
			),
		)
		.orderBy(desc(accountDeletionCodes.createdAt))
		.limit(1);

	if (
		latest &&
		Date.now() - latest.createdAt.getTime() < DELETION_RESEND_MS
	) {
		return {
			error: "A code was just sent. Check your email, or wait a minute to send another.",
		};
	}

	const code = createDeletionCode();
	await db
		.delete(accountDeletionCodes)
		.where(
			and(
				eq(accountDeletionCodes.workspaceId, admin.workspaceId),
				eq(accountDeletionCodes.userId, admin.userId),
			),
		);
	await db.insert(accountDeletionCodes).values({
		workspaceId: admin.workspaceId,
		userId: admin.userId,
		codeHash: hashDeletionCode(code),
		expiresAt: new Date(Date.now() + DELETION_CODE_TTL_MS),
	});

	const [sender] = await unscopedQuery<{
		support_from_name: string;
		support_from_email: string;
	}>(
		`SELECT support_from_name, support_from_email
		 FROM workspaces WHERE id = $1`,
		[admin.workspaceId],
	);
	if (!sender?.support_from_email) {
		return {
			error: "This account has no sender address to email the confirmation code.",
		};
	}

	try {
		await sendGmailMessage({
			toEmail: admin.email,
			from: {
				name: sender.support_from_name,
				email: sender.support_from_email,
			},
			subject: `Confirm deleting ${admin.accountName}`,
			ignorePause: true,
			bodyText: [
				`Use this code to delete the ${admin.accountName} account in Puffin:`,
				"",
				code,
				"",
				"The code expires in 20 minutes. If you did not ask to delete this account, ignore this email.",
			].join("\n"),
		});
	} catch (error) {
		await db
			.delete(accountDeletionCodes)
			.where(
				and(
					eq(accountDeletionCodes.workspaceId, admin.workspaceId),
					eq(accountDeletionCodes.userId, admin.userId),
				),
			);
		console.error("[delete-account] confirmation email failed", error);
		const missing = error instanceof Error && /Missing Gmail credentials/i.test(error.message);
		return {
			error: missing
				? "Connect the store inbox first. The confirmation code is sent from that mailbox."
				: "The confirmation email could not be sent. Try again in a minute.",
		};
	}

	return { sent: true };
}

export async function confirmAccountDeletion(
	_prev: DeleteAccountState,
	formData: FormData,
): Promise<DeleteAccountState> {
	let admin: Awaited<ReturnType<typeof requireAdminAccount>>;
	try {
		admin = await requireAdminAccount();
	} catch (error) {
		return denied(error);
	}

	const code = normalizeDeletionCode(String(formData.get("code") ?? ""));
	if (!/^\d{6}$/.test(code)) {
		return { error: "Enter the 6-digit code from the email." };
	}

	const [row] = await db
		.select({
			id: accountDeletionCodes.id,
			codeHash: accountDeletionCodes.codeHash,
			attempts: accountDeletionCodes.attempts,
		})
		.from(accountDeletionCodes)
		.where(
			and(
				eq(accountDeletionCodes.workspaceId, admin.workspaceId),
				eq(accountDeletionCodes.userId, admin.userId),
				gt(accountDeletionCodes.expiresAt, new Date()),
			),
		)
		.orderBy(desc(accountDeletionCodes.createdAt))
		.limit(1);

	if (!row) {
		return { error: "That code expired. Send a new one." };
	}
	if (row.attempts >= DELETION_MAX_ATTEMPTS) {
		return { error: "That code was entered too many times. Send a new one." };
	}
	if (!deletionCodeMatches(code, row.codeHash)) {
		await db
			.update(accountDeletionCodes)
			.set({ attempts: row.attempts + 1 })
			.where(eq(accountDeletionCodes.id, row.id));
		if (row.attempts + 1 >= DELETION_MAX_ATTEMPTS) {
			return { error: "That code was entered too many times. Send a new one." };
		}
		return { error: "That code doesn't match." };
	}

	try {
		const deleted = await unscopedQuery<{ id: string }>(
			`DELETE FROM workspaces WHERE id = $1 RETURNING id`,
			[admin.workspaceId],
		);
		if (deleted.length === 0) {
			return { error: "This account is already gone." };
		}
	} catch (error) {
		console.error("[delete-account] workspace delete failed", error);
		return { error: "This account could not be deleted. Nothing was removed." };
	}

	forgetMemberships(admin.email);
	const jar = await cookies();
	jar.delete(shopCookieName());
	jar.delete(workspaceCookieName());

	const remaining = (await membershipsForUser(admin.userId)).find(
		(item) => item.workspaceId !== admin.workspaceId,
	);
	if (remaining) {
		await issueWorkspaceCookie({
			workspaceId: remaining.workspaceId,
			userId: admin.userId,
			email: admin.email,
			name: admin.name,
			role: remaining.role,
		});
		return { deleted: true, home: "/home" };
	}

	return { deleted: true, home: "/", signedOut: true };
}
