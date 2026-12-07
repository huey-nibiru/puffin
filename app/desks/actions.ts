"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { auth, forgetMemberships, signIn } from "@/lib/auth";
import { addDeskForUser, createDeskAccount } from "@/lib/desks";
import { shopCookieName } from "@/lib/shop-session";
import { issueWorkspaceCookie } from "@/lib/workspace";

export type CreateDeskState = {
	error?: string;
};

async function openDesk(input: {
	userId: string;
	email: string;
	name: string | null;
	workspaceId: string;
}) {
	forgetMemberships(input.email);
	const jar = await cookies();
	jar.delete(shopCookieName());
	await issueWorkspaceCookie({
		workspaceId: input.workspaceId,
		userId: input.userId,
		email: input.email,
		name: input.name,
		role: "admin",
	});
}

export async function createDesk(
	_prev: CreateDeskState,
	formData: FormData,
): Promise<CreateDeskState> {
	const created = await createDeskAccount({
		storeName: String(formData.get("storeName") ?? ""),
		email: String(formData.get("email") ?? ""),
		password: String(formData.get("password") ?? ""),
	});
	if (!created.ok) return { error: created.error };
	await openDesk(created.desk);
	await signIn("credentials", {
		email: created.desk.email,
		password: String(formData.get("password") ?? ""),
		redirectTo: "/main/",
	});
	return {};
}

export async function addDesk(
	_prev: CreateDeskState,
	formData: FormData,
): Promise<CreateDeskState> {
	const session = await auth();
	if (!session?.hasAccess || !session.user?.id || !session.user.email) {
		return { error: "Sign in before adding a store." };
	}
	const created = await addDeskForUser({
		userId: session.user.id,
		email: session.user.email,
		name: session.user.name ?? null,
		storeName: String(formData.get("storeName") ?? ""),
	});
	if (!created.ok) return { error: created.error };
	await openDesk(created.desk);
	redirect("/main/");
}
