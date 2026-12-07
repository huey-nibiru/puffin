"use client";

import { useState, useTransition } from "react";
import { updateChannelConfig } from "./actions";
import type { ChannelConfig } from "@/db/schema";

type ChannelType = "livechat" | "whatsapp" | "instagram" | "facebook";

type Props = {
	workspaceId: string;
	channelType: ChannelType;
	config: ChannelConfig | null;
	workspaceName: string;
};

export function ChannelConfigForm({
	workspaceId,
	channelType,
	config,
	workspaceName,
}: Props) {
	const [isOpen, setIsOpen] = useState(false);
	const [enabled, setEnabled] = useState(config?.enabled ?? false);
	const [isPending, startTransition] = useTransition();
	const [error, setError] = useState<string | null>(null);

	// Channel-specific form fields
	const [liveChatToken, setLiveChatToken] = useState(
		(config?.config as { widgetToken?: string })?.widgetToken ?? "",
	);
	const [whatsappProvider, setWhatsappProvider] = useState(
		(config?.config as { provider?: string })?.provider ?? "twilio",
	);
	const [whatsappAccountSid, setWhatsappAccountSid] = useState(
		(config?.config as { accountSid?: string })?.accountSid ?? "",
	);
	const [whatsappAuthToken, setWhatsappAuthToken] = useState("");
	const [whatsappPhone, setWhatsappPhone] = useState(
		(config?.config as { phoneNumber?: string })?.phoneNumber ?? "",
	);
	const [metaPageId, setMetaPageId] = useState(
		(config?.config as { pageId?: string })?.pageId ?? "",
	);
	const [metaAccessToken, setMetaAccessToken] = useState("");
	const [metaAppSecret, setMetaAppSecret] = useState("");

	function handleSubmit(e: React.FormEvent) {
		e.preventDefault();
		setError(null);

		let configData: Record<string, unknown> = {};

		if (channelType === "livechat") {
			const token =
				liveChatToken || `livechat-${Date.now()}-${Math.random().toString(36).substring(7)}`;
			configData = {
				widgetToken: token,
				allowedDomains: ["*"],
			};
			setLiveChatToken(token);
		} else if (channelType === "whatsapp") {
			configData = {
				provider: whatsappProvider,
				accountSid: whatsappAccountSid,
				authToken: whatsappAuthToken || undefined,
				phoneNumber: whatsappPhone,
			};
		} else if (channelType === "instagram" || channelType === "facebook") {
			configData = {
				pageId: metaPageId,
				pageAccessToken: metaAccessToken || undefined,
				appSecret: metaAppSecret || undefined,
			};
		}

		startTransition(async () => {
			const result = await updateChannelConfig({
				workspaceId,
				channelType,
				enabled,
				config: configData,
			});

			if (!result.ok) {
				setError(result.error);
			} else {
				setIsOpen(false);
			}
		});
	}

	return (
		<>
			<button
				type="button"
				onClick={() => setIsOpen(true)}
				className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800"
			>
				{config ? "Configure" : "Set Up"}
			</button>

			{isOpen && (
				<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
					<div className="w-full max-w-lg rounded-lg bg-white p-6 shadow-xl">
						<div className="flex items-center justify-between">
							<h2 className="text-lg font-semibold text-zinc-900">
								Configure {channelType.charAt(0).toUpperCase() + channelType.slice(1)}
							</h2>
							<button
								type="button"
								onClick={() => setIsOpen(false)}
								className="text-zinc-400 hover:text-zinc-600"
							>
								×
							</button>
						</div>

						<form onSubmit={handleSubmit} className="mt-4 space-y-4">
							{error && (
								<div className="rounded-md bg-red-50 p-3 text-sm text-red-800">
									{error}
								</div>
							)}

							<label className="flex items-center gap-2">
								<input
									type="checkbox"
									checked={enabled}
									onChange={(e) => setEnabled(e.target.checked)}
									className="h-4 w-4 rounded border-zinc-300"
								/>
								<span className="text-sm font-medium text-zinc-700">
									Enable this channel
								</span>
							</label>

							{channelType === "livechat" && (
								<>
									<div>
										<label className="block text-sm font-medium text-zinc-700">
											Widget Token
										</label>
										<input
											type="text"
											value={liveChatToken}
											onChange={(e) => setLiveChatToken(e.target.value)}
											placeholder="Auto-generated if empty"
											className="mt-1 block w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
										/>
										<p className="mt-1 text-xs text-zinc-500">
											Leave empty to auto-generate a secure token
										</p>
									</div>
									{liveChatToken && (
										<div>
											<label className="block text-sm font-medium text-zinc-700">
												Embed Code
											</label>
											<textarea
												readOnly
												value={generateLiveChatEmbed(workspaceId, liveChatToken)}
												className="mt-1 block w-full rounded-md border border-zinc-300 bg-zinc-50 px-3 py-2 font-mono text-xs"
												rows={8}
											/>
											<p className="mt-1 text-xs text-zinc-500">
												Add this code to your storefront
											</p>
										</div>
									)}
								</>
							)}

							{channelType === "whatsapp" && (
								<>
									<div>
										<label className="block text-sm font-medium text-zinc-700">
											Provider
										</label>
										<select
											value={whatsappProvider}
											onChange={(e) => setWhatsappProvider(e.target.value)}
											className="mt-1 block w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
										>
											<option value="twilio">Twilio</option>
											<option value="cloud-api">WhatsApp Cloud API</option>
										</select>
									</div>
									{whatsappProvider === "twilio" && (
										<>
											<div>
												<label className="block text-sm font-medium text-zinc-700">
													Account SID
												</label>
												<input
													type="text"
													value={whatsappAccountSid}
													onChange={(e) => setWhatsappAccountSid(e.target.value)}
													className="mt-1 block w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
												/>
											</div>
											<div>
												<label className="block text-sm font-medium text-zinc-700">
													Auth Token
												</label>
												<input
													type="password"
													value={whatsappAuthToken}
													onChange={(e) => setWhatsappAuthToken(e.target.value)}
													placeholder="Leave empty to keep existing"
													className="mt-1 block w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
												/>
											</div>
											<div>
												<label className="block text-sm font-medium text-zinc-700">
													Phone Number (with country code)
												</label>
												<input
													type="text"
													value={whatsappPhone}
													onChange={(e) => setWhatsappPhone(e.target.value)}
													placeholder="+1234567890"
													className="mt-1 block w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
												/>
											</div>
										</>
									)}
								</>
							)}

							{(channelType === "instagram" || channelType === "facebook") && (
								<>
									<div>
										<label className="block text-sm font-medium text-zinc-700">
											Page ID
										</label>
										<input
											type="text"
											value={metaPageId}
											onChange={(e) => setMetaPageId(e.target.value)}
											className="mt-1 block w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
										/>
									</div>
									<div>
										<label className="block text-sm font-medium text-zinc-700">
											Page Access Token
										</label>
										<input
											type="password"
											value={metaAccessToken}
											onChange={(e) => setMetaAccessToken(e.target.value)}
											placeholder="Leave empty to keep existing"
											className="mt-1 block w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
										/>
									</div>
									<div>
										<label className="block text-sm font-medium text-zinc-700">
											App Secret
										</label>
										<input
											type="password"
											value={metaAppSecret}
											onChange={(e) => setMetaAppSecret(e.target.value)}
											placeholder="Leave empty to keep existing"
											className="mt-1 block w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
										/>
									</div>
								</>
							)}

							<div className="flex gap-2 pt-4">
								<button
									type="submit"
									disabled={isPending}
									className="flex-1 rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
								>
									{isPending ? "Saving..." : "Save Configuration"}
								</button>
								<button
									type="button"
									onClick={() => setIsOpen(false)}
									disabled={isPending}
									className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
								>
									Cancel
								</button>
							</div>
						</form>
					</div>
				</div>
			)}
		</>
	);
}

function generateLiveChatEmbed(workspaceId: string, widgetToken: string): string {
	const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://your-domain.com";
	return `<script>
(function() {
  window.PuffinChatConfig = {
    workspaceId: '${workspaceId}',
    widgetToken: '${widgetToken}',
    apiUrl: '${baseUrl}/api/webhooks/livechat'
  };
  var s = document.createElement('script');
  s.src = '${baseUrl}/widget/livechat.js';
  s.async = true;
  document.head.appendChild(s);
})();
</script>`;
}
