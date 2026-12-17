"use server";

import { signOut } from "@/lib/auth";
import { markSignedOut } from "@/lib/workspace";

export async function signOutAction() {
	await markSignedOut();
	await signOut({ redirectTo: "/" });
}
