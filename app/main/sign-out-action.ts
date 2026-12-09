"use server";

import { auth, signOut } from "@/lib/auth";
import { setAgentPresence } from "@/lib/agent-presence";

export async function signOutAction() {
	const session = await auth();
	if (session?.user?.id) {
		await setAgentPresence(session.user.id, "offline");
	}
	await signOut({ redirectTo: "/" });
}
