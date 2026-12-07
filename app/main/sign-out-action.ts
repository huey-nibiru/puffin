"use server";

import { cookies } from "next/headers";
import { signOut } from "@/lib/auth";
import { shopCookieName, workspaceCookieName } from "@/lib/shop-session";

export async function signOutAction() {
	const jar = await cookies();
	jar.delete(workspaceCookieName());
	jar.delete(shopCookieName());
	await signOut({ redirectTo: "/" });
}
