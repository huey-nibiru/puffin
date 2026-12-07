import { db } from "@/db";
import { channelConfigs, workspaces } from "@/db/schema";
import { auth } from "@/lib/auth";
import { eq, and } from "drizzle-orm";
import { redirect } from "next/navigation";
import { ChannelConfigForm } from "./channel-config-form";

export const metadata = {
	title: "Channels · Settings",
};

type ChannelType = "email" | "livechat" | "whatsapp" | "instagram" | "facebook";

const CHANNELS: Array<{
	type: ChannelType;
	name: string;
	description: string;
	icon: string;
}> = [
	{
		type: "email",
		name: "Email",
		description: "Gmail inbox integration (already configured)",
		icon: "✉️",
	},
	{
		type: "livechat",
		name: "Live Chat",
		description: "Embeddable chat widget for your storefront",
		icon: "💬",
	},
	{
		type: "whatsapp",
		name: "WhatsApp",
		description: "WhatsApp Business messaging via Twilio or Cloud API",
		icon: "📱",
	},
	{
		type: "instagram",
		name: "Instagram",
		description: "Instagram Direct messages from your business page",
		icon: "📸",
	},
	{
		type: "facebook",
		name: "Facebook",
		description: "Facebook Messenger from your business page",
		icon: "👥",
	},
];

export default async function ChannelsPage() {
	const session = await auth();
	if (!session?.hasAccess || session.role !== "admin") {
		redirect("/");
	}

	const workspaceId = session.workspaceId;
	if (!workspaceId) {
		redirect("/");
	}

	// Get current channel configurations
	const configs = await db
		.select()
		.from(channelConfigs)
		.where(eq(channelConfigs.workspaceId, workspaceId));

	const configsByChannel = Object.fromEntries(
		configs.map((c) => [c.channel, c]),
	);

	const [workspace] = await db
		.select()
		.from(workspaces)
		.where(eq(workspaces.id, workspaceId))
		.limit(1);

	return (
		<div className="mx-auto max-w-4xl space-y-8 p-8">
			<div>
				<h1 className="text-2xl font-semibold text-zinc-900">Channels</h1>
				<p className="mt-1 text-sm text-zinc-600">
					Connect communication channels to receive tickets from multiple sources.
				</p>
			</div>

			<div className="space-y-4">
				{CHANNELS.map((channel) => {
					const config = configsByChannel[channel.type];
					const isEnabled = config?.enabled ?? false;

					return (
						<div
							key={channel.type}
							className="rounded-lg border border-zinc-200 bg-white p-6"
						>
							<div className="flex items-start justify-between">
								<div className="flex items-start gap-4">
									<div className="text-3xl">{channel.icon}</div>
									<div>
										<h3 className="font-medium text-zinc-900">
											{channel.name}
											{isEnabled && (
												<span className="ml-2 inline-flex items-center rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-800">
													Enabled
												</span>
											)}
										</h3>
										<p className="mt-1 text-sm text-zinc-600">
											{channel.description}
										</p>

										{channel.type === "email" && (
											<p className="mt-2 text-sm text-zinc-500">
												Email channel is managed via Gmail connection in
												Integrations.
											</p>
										)}
									</div>
								</div>

								{channel.type !== "email" && (
									<ChannelConfigForm
										workspaceId={workspaceId}
										channelType={channel.type}
										config={config ?? null}
										workspaceName={workspace?.name ?? ""}
									/>
								)}
							</div>
						</div>
					);
				})}
			</div>

			<div className="rounded-lg border border-blue-200 bg-blue-50 p-4">
				<h4 className="font-medium text-blue-900">Webhook URLs</h4>
				<p className="mt-1 text-sm text-blue-800">
					Configure these webhook URLs in your channel providers:
				</p>
				<div className="mt-3 space-y-2 font-mono text-xs">
					<div>
						<strong>WhatsApp:</strong> {process.env.NEXT_PUBLIC_APP_URL || "https://your-domain.com"}
						/api/webhooks/whatsapp
					</div>
					<div>
						<strong>Instagram:</strong> {process.env.NEXT_PUBLIC_APP_URL || "https://your-domain.com"}
						/api/webhooks/instagram
					</div>
					<div>
						<strong>Facebook:</strong> {process.env.NEXT_PUBLIC_APP_URL || "https://your-domain.com"}
						/api/webhooks/facebook
					</div>
				</div>
			</div>
		</div>
	);
}
