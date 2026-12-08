import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import { users } from "@/db/schema";
import { signOutAction } from "@/app/main/sign-out-action";
import { colorThemeForUser } from "@/lib/color-theme-store";
import { ColorThemePicker } from "../color-theme-picker";
import { PasswordForm } from "../password-form";

const ROLE_LABELS = {
	admin: "Administrator",
	agent: "Agent",
} as const;

export default async function ProfilePage() {
	const session = await auth();
	if (!session?.user?.id) return null;

	const [currentUser] = await db
		.select({
			name: users.name,
			email: users.email,
			passwordHash: users.passwordHash,
		})
		.from(users)
		.where(eq(users.id, session.user.id))
		.limit(1);

	if (!currentUser) return null;

	const colorTheme = await colorThemeForUser(session.user.id);
	const role = session.role === "admin" ? "admin" : "agent";

	return (
		<div>
			<h2 className="text-lg font-bold tracking-tight text-foreground">
				Profile
			</h2>
			<p className="mt-2 text-sm leading-6 text-zinc-600">
				Your role belongs to this store. The same account can be an agent on
				one shop and an administrator on another.
			</p>
			<div className="mt-6 rounded-xl border border-zinc-200 bg-surface">
				<div className="space-y-3 p-4">
					<Field label="Name" value={currentUser.name ?? "—"} />
					<Field label="Email" value={currentUser.email} />
					<Field label="Role" value={ROLE_LABELS[role]} />
				</div>
			</div>
			<section className="mt-6 rounded-xl border border-zinc-200 bg-surface p-4">
				<h3 className="text-sm font-semibold text-foreground">Password</h3>
				<p className="mt-1 text-sm text-zinc-500">
					{currentUser.passwordHash
						? "You can sign in with this email and password, or with Google."
						: "Set a password to sign in without Google."}
				</p>
				<div className="mt-4">
					<PasswordForm hasPassword={Boolean(currentUser.passwordHash)} />
				</div>
			</section>
			<ColorThemePicker current={colorTheme} />
			<form action={signOutAction} className="mt-4">
				<button
					type="submit"
					className="rounded-lg border border-zinc-200 bg-surface px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-zinc-50">
					Sign out
				</button>
			</form>
		</div>
	);
}

function Field({ label, value }: { label: string; value: string }) {
	return (
		<div>
			<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
				{label}
			</p>
			<p className="mt-0.5 text-sm text-zinc-700">{value}</p>
		</div>
	);
}
