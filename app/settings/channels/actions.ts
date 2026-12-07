"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { channelConfigs } from "@/db/schema";
import { auth } from "@/lib/auth";
import { eq, and } from "drizzle-orm";

type ChannelType = "email" | "livechat" | "whatsapp" | "instagram" | "facebook";

type UpdateChannelConfigResult =
	| { ok: true }
	| { ok: false; error: string };

export async function updateChannelConfig(input: {
	workspaceId: string;
	channelType: ChannelType;
	enabled: boolean;
	config: Record<string, unknown>;
}): Promise<UpdateChannelConfigResult> {
	const session = await auth();
	if (!session?.hasAccess || session.role !== "admin") {
		return { ok: false, error: "Unauthorized" };
	}

	if (session.workspaceId !== input.workspaceId) {
		return { ok: false, error: "Workspace mismatch" };
	}

	try {
		// Check if config exists
		const [existing] = await db
			.select()
			.from(channelConfigs)
			.where(
				and(
					eq(channelConfigs.workspaceId, input.workspaceId),
					eq(channelConfigs.channel, input.channelType),
				),
			)
			.limit(1);

		if (existing) {
			// Update existing config, merging secrets
			const mergedConfig = { ...existing.config, ...input.config };
			
			// Remove undefined values (keep existing secrets if not provided)
			Object.keys(mergedConfig).forEach((key) => {
				if (mergedConfig[key] === undefined) {
					mergedConfig[key] = (existing.config as Record<string, unknown>)[key];
				}
			});

			await db
				.update(channelConfigs)
				.set({
					enabled: input.enabled,
					config: mergedConfig,
					updatedAt: new Date(),
				})
				.where(eq(channelConfigs.id, existing.id));
		} else {
			// Create new config
			await db.insert(channelConfigs).values({
				workspaceId: input.workspaceId,
				channel: input.channelType,
				enabled: input.enabled,
				config: input.config,
				createdBy: session.user.id,
			});
		}

		revalidatePath("/settings/channels");
		return { ok: true };
	} catch (error) {
		console.error("Failed to update channel config:", error);
		return {
			ok: false,
			error: "Failed to save configuration",
		};
	}
}
