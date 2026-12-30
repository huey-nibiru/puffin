import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { membershipsForUser, runWithBoundWorkspace } from "@/lib/workspace";
import { loadWholesaleState } from "@/lib/wholesale/store";
import { WholesaleCrm } from "./crm";

export const dynamic = "force-dynamic";

export default async function WholesalePage() {
	const session = await auth();
	if (!session?.user) redirect("/login");
	const workspaceId = session.activeWorkspaceId || "";
	const [memberships, initialState] = await Promise.all([
		session.user.id ? membershipsForUser(session.user.id) : Promise.resolve([]),
		workspaceId
			? runWithBoundWorkspace(workspaceId, session.user.id, () =>
					loadWholesaleState(),
				)
			: Promise.resolve(null),
	]);
	const active =
		memberships.find((item) => item.workspaceId === session.activeWorkspaceId) ??
		memberships[0];
	return (
		<WholesaleCrm
			user={{
				name: session.user.name || session.user.email || "Signed in",
				email: session.user.email || "",
				role: session.role === "admin" ? "Administrator" : "Agent",
				accountId: workspaceId,
				accountName: active?.name || "Account",
				workspaces: memberships.map((item) => ({
					id: item.workspaceId,
					name: item.name,
					role: item.role === "admin" ? "Administrator" : "Agent",
				})),
			}}
			initialState={initialState}
		/>
	);
}
