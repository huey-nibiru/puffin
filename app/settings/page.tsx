import { count, eq } from "drizzle-orm";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import { memberships } from "@/db/schema";
import { currentBrand } from "@/lib/workspace";

export default async function GettingStartedPage() {
	const session = await auth();
	const brand = currentBrand();
	const isAdmin = session?.role === "admin";

	const [members] = brand
		? await db
				.select({ value: count() })
				.from(memberships)
				.where(eq(memberships.workspaceId, brand.id))
		: [{ value: 0 }];

	const steps = [
		{
			title: "Connect this store",
			body: brand?.shopifyShopDomain
				? brand.shopifyShopDomain
				: "Install Puffin on the Shopify shop this desk belongs to.",
			done: Boolean(brand?.shopifyShopDomain),
			href: "/settings/store",
		},
		{
			title: "Add the email inbox",
			body: brand?.gmailConnected
				? `Mail from ${brand.gmailMailbox ?? "the connected mailbox"} becomes tickets.`
				: "Connect the Gmail address customers already write to.",
			done: Boolean(brand?.gmailConnected),
			href: "/settings/inboxes",
		},
		{
			title: "Invite the people who answer",
			body:
				(members?.value ?? 0) > 1
					? "Agents sign in with email and a password, or with Google."
					: "An administrator adds each person under Agents.",
			done: (members?.value ?? 0) > 1,
			href: isAdmin ? "/settings/agents" : "/settings/profile",
		},
		{
			title: "Write the playbook",
			body: "Drafts follow it. A refund, replacement, or cancellation still waits for a person.",
			done: (brand?.playbook.trim().length ?? 0) > 40,
			href: "/settings/guidance",
		},
		{
			title: "Set the signature",
			body: "Replies close with the store's signature.",
			done: Boolean(brand?.signature.trim()),
			href: "/settings/guidance",
		},
	];
	const ready = steps.filter((step) => step.done).length;

	return (
		<div>
			<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
				{ready} of {steps.length} ready
			</p>
			<h2 className="mt-1 text-lg font-bold tracking-tight text-foreground">
				Getting started
			</h2>
			<p className="mt-2 text-sm leading-6 text-zinc-600">
				One store is one desk. Mail lands in an inbox, becomes a ticket with one
				contact reason, and a draft follows the playbook.
			</p>
			<ol className="mt-6 divide-y divide-zinc-100 rounded-xl border border-zinc-200">
				{steps.map((step, index) => (
					<li key={step.title}>
						<Link
							href={step.href}
							className="flex items-start gap-3 px-4 py-3.5 transition-colors hover:bg-zinc-50">
							<span
								className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
									step.done
										? "bg-accent text-white"
										: "border border-zinc-300 text-zinc-500"
								}`}>
								{step.done ? "✓" : index + 1}
							</span>
							<span>
								<span className="block text-sm font-medium text-foreground">
									{step.title}
								</span>
								<span className="mt-0.5 block text-sm leading-5 text-zinc-500">
									{step.body}
								</span>
							</span>
						</Link>
					</li>
				))}
			</ol>
		</div>
	);
}
