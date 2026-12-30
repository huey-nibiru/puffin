import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { membershipsForUser } from "@/lib/workspace";
import { OperationsPlanner } from "./planner";

export const dynamic = "force-dynamic";

export default async function OperationsPage() {
	const session = await auth();
	if (!session?.user) redirect("/login");
	const memberships = session.user.id
		? await membershipsForUser(session.user.id)
		: [];
	const active =
		memberships.find((item) => item.workspaceId === session.activeWorkspaceId) ??
		memberships[0];
	return (
		<OperationsPlanner
			user={{
				name: session.user.name || session.user.email || "Signed in",
				email: session.user.email || "",
				role: session.role === "admin" ? "Administrator" : "Agent",
				accountId: active?.workspaceId || session.activeWorkspaceId || "",
				accountName: active?.name || "Account",
				workspaces: memberships.map((item) => ({
					id: item.workspaceId,
					name: item.name,
					role: item.role === "admin" ? "Administrator" : "Agent",
				})),
			}}
		/>
	);
}
