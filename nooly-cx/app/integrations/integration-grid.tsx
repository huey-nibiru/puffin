"use client";

import { useEffect, type ReactNode } from "react";
import {
	INTEGRATIONS,
	INTEGRATION_GROUPS,
	type IntegrationOption,
} from "./catalog";
import { disconnectSlack } from "./slack-actions";

const SLACK_SIGN_IN = "/api/slack/connect?next=%2Fintegrations%3Fapp%3Dslack";

export function IntegrationGrid({
	rechargeConnected,
	slackConnected,
	slackPersonal,
	slackTeamName,
	slackOAuthReady,
	selected,
}: {
	rechargeConnected: boolean;
	slackConnected: boolean;
	slackPersonal: boolean;
	slackTeamName: string | null;
	slackOAuthReady: boolean;
	selected: string | null;
}) {
	useEffect(() => {
		if (!selected || !INTEGRATIONS.some((item) => item.id === selected)) return;
		document.getElementById(selected)?.scrollIntoView({ block: "nearest" });
	}, [selected]);

	return (
		<div className="max-w-5xl space-y-8">
			{INTEGRATION_GROUPS.map((group) => {
				const items = INTEGRATIONS.filter((item) => item.group === group);
				return (
					<section key={group} aria-label={group}>
						<h2 className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
							{group}
						</h2>
						<ul className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
							{items.map((item) => (
								<li key={item.id}>
									<IntegrationCard
										item={item}
										connected={
											(item.id === "recharge" && rechargeConnected) ||
											(item.id === "slack" && slackConnected)
										}
										selected={selected === item.id}
										slackPersonal={item.id === "slack" && slackPersonal}
										slackTeamName={
											item.id === "slack" ? slackTeamName : null
										}
										slackOAuthReady={
											item.id === "slack" ? slackOAuthReady : false
										}
									/>
								</li>
							))}
						</ul>
					</section>
				);
			})}
		</div>
	);
}

function IntegrationCard({
	item,
	connected,
	selected,
	slackPersonal,
	slackTeamName,
	slackOAuthReady,
}: {
	item: IntegrationOption;
	connected: boolean;
	selected: boolean;
	slackPersonal?: boolean;
	slackTeamName?: string | null;
	slackOAuthReady?: boolean;
}) {
	return (
		<article
			id={item.id}
			className={`flex h-full scroll-mt-4 flex-col rounded-xl border bg-surface p-4 ${
				selected ? "border-accent ring-2 ring-accent/25" : "border-zinc-200"
			}`}>
			<div className="flex items-start gap-3">
				<IntegrationMark id={item.id} />
				<div className="min-w-0 flex-1">
					<div className="flex items-start justify-between gap-2">
						<h3 className="text-[15px] font-semibold text-foreground">{item.name}</h3>
						<span
							className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
								connected
									? "bg-accent-soft text-accent"
									: "bg-zinc-100 text-zinc-500"
							}`}>
							{connected ? "Connected" : "Not connected"}
						</span>
					</div>
					<p className="mt-1 text-sm leading-5 text-zinc-500">{item.description}</p>
					{item.id === "slack" && connected && slackTeamName && (
						<p className="mt-1 text-sm text-foreground">{slackTeamName}</p>
					)}
					{item.id === "slack" && !connected && slackOAuthReady === false && (
						<p className="mt-1 text-sm text-zinc-500">
							Add the Slack app client id and secret before agents can sign in.
						</p>
					)}
				</div>
			</div>
			<div className="mt-4">
				{item.id === "slack" && slackPersonal ? (
					<form action={disconnectSlack}>
						<button
							type="submit"
							className="glass-button inline-flex rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors">
							Disconnect
						</button>
					</form>
				) : item.id === "slack" && connected ? null : item.id === "slack" ? (
					<a
						href={SLACK_SIGN_IN}
						aria-label="Sign in with Slack"
						className="glass-button inline-flex rounded-md px-3 py-1.5 text-[13px] font-medium no-underline transition-colors">
						Sign in with Slack
					</a>
				) : (
					<a
						href={item.loginUrl}
						target="_blank"
						rel="noopener noreferrer"
						aria-label={`${connected ? "Disconnect" : "Connect"} ${item.name}`}
						className="glass-button inline-flex rounded-md px-3 py-1.5 text-[13px] font-medium no-underline transition-colors">
						{connected ? "Disconnect" : "Connect"}
					</a>
				)}
			</div>
		</article>
	);
}

function IntegrationMark({ id }: { id: string }) {
	const mark = MARKS[id] ?? { label: "?", className: "bg-zinc-800 text-white" };
	if (mark.src) {
		return (
			<img
				src={mark.src}
				alt=""
				className="h-10 w-10 shrink-0 rounded-lg object-cover"
			/>
		);
	}
	return (
		<span
			aria-hidden
			className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[15px] font-bold ${mark.className}`}>
			{mark.node ?? mark.label}
		</span>
	);
}

const MARKS: Record<
	string,
	{ label: string; className: string; node?: ReactNode; src?: string }
> = {
	klaviyo: { label: "K", className: "", src: "/integrations/klaviyo.png" },
	recharge: { label: "R", className: "", src: "/integrations/recharge.png" },
	slack: {
		label: "S",
		className: "bg-white ring-1 ring-zinc-200",
		node: (
			<svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
				<path
					fill="#E01E5A"
					d="M6 15a2 2 0 0 1-2 2 2 2 0 0 1-2-2 2 2 0 0 1 2-2h2v2zm1 0a2 2 0 0 1 2-2 2 2 0 0 1 2 2v5a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-5z"
				/>
				<path
					fill="#36C5F0"
					d="M9 6a2 2 0 0 1-2-2 2 2 0 0 1 2-2 2 2 0 0 1 2 2v2H9zm0 1a2 2 0 0 1 2 2 2 2 0 0 1-2 2H4a2 2 0 0 1-2-2 2 2 0 0 1 2-2h5z"
				/>
				<path
					fill="#2EB67D"
					d="M18 9a2 2 0 0 1 2-2 2 2 0 0 1 2 2 2 2 0 0 1-2 2h-2V9zm-1 0a2 2 0 0 1-2 2 2 2 0 0 1-2-2V4a2 2 0 0 1 2-2 2 2 0 0 1 2 2v5z"
				/>
				<path
					fill="#ECB22E"
					d="M15 18a2 2 0 0 1 2 2 2 2 0 0 1-2 2 2 2 0 0 1-2-2v-2h2zm0-1a2 2 0 0 1-2-2 2 2 0 0 1 2-2h5a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-5z"
				/>
			</svg>
		),
	},
	tiktok: {
		label: "T",
		className: "bg-zinc-950 text-white",
		node: (
			<svg viewBox="0 0 16 16" className="h-5 w-5" aria-hidden>
				<path
					d="M9.2 2.2c.5 1.5 1.6 2.6 3.1 3v1.7c-1.1 0-2.1-.3-3-.9v4.2a3.7 3.7 0 1 1-3.7-3.7c.2 0 .4 0 .6.1v1.8a2 2 0 1 0 1.4 1.9V2.2h1.6Z"
					fill="currentColor"
				/>
			</svg>
		),
	},
	meta: {
		label: "M",
		className: "bg-[#0081FB] text-white",
		node: (
			<svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden>
				<path
					fill="currentColor"
					d="M6.915 4.03c-1.968 0-3.683 1.28-4.871 3.113C.704 9.208 0 11.883 0 14.449c0 .706.07 1.369.21 1.973a6.624 6.624 0 0 0 .265.86 5.297 5.297 0 0 0 .371.761c.696 1.159 1.818 1.927 3.593 1.927 1.497 0 2.633-.671 3.965-2.444.76-1.012 1.144-1.626 2.663-4.32l.756-1.339.186-.325c.061.1.121.196.183.3l2.152 3.595c.724 1.21 1.665 2.556 2.47 3.314 1.046.987 1.992 1.22 3.06 1.22 1.075 0 1.876-.355 2.455-.843a3.743 3.743 0 0 0 .81-.973c.542-.939.861-2.127.861-3.745 0-2.72-.681-5.357-2.084-7.45-1.282-1.912-2.957-2.93-4.716-2.93-1.047 0-2.088.467-3.053 1.308-.652.57-1.257 1.29-1.82 2.05-.69-.875-1.335-1.547-1.958-2.056-1.182-.966-2.315-1.303-3.454-1.303zm10.16 2.053c1.147 0 2.188.758 2.992 1.999 1.132 1.748 1.647 4.195 1.647 6.4 0 1.548-.368 2.9-1.839 2.9-.58 0-1.027-.23-1.664-1.004-.496-.601-1.343-1.878-2.832-4.358l-.617-1.028a44.908 44.908 0 0 0-1.255-1.98c.07-.109.141-.224.211-.327 1.12-1.667 2.118-2.602 3.358-2.602zm-10.201.553c1.265 0 2.058.791 2.675 1.446.307.327.737.871 1.234 1.579l-1.02 1.566c-.757 1.163-1.882 3.017-2.837 4.338-1.191 1.649-1.81 1.817-2.486 1.817-.524 0-1.038-.237-1.383-.794-.263-.426-.464-1.13-.464-2.046 0-2.221.63-4.535 1.66-6.088.454-.687.964-1.226 1.533-1.533a2.264 2.264 0 0 1 1.088-.285z"
				/>
			</svg>
		),
	},
	google: {
		label: "G",
		className: "bg-white text-[#4285F4] ring-1 ring-zinc-200",
		node: (
			<svg viewBox="0 0 16 16" className="h-5 w-5" aria-hidden>
				<path
					d="M14.2 8.2c0-.5 0-.9-.1-1.3H8.2v2.5h3.4c-.1.8-.6 1.5-1.3 2v1.6h2.1c1.2-1.1 1.8-2.8 1.8-4.8Z"
					fill="#4285F4"
				/>
				<path
					d="M8.2 14.5c1.7 0 3.2-.6 4.2-1.5l-2.1-1.6c-.6.4-1.3.6-2.1.6-1.6 0-3-1.1-3.5-2.6H2.5v1.7c1 2 3.1 3.4 5.7 3.4Z"
					fill="#34A853"
				/>
				<path
					d="M4.7 9.4a3.7 3.7 0 0 1 0-2.4V5.3H2.5a6.4 6.4 0 0 0 0 5.8l2.2-1.7Z"
					fill="#FBBC05"
				/>
				<path
					d="M8.2 4.4c.9 0 1.7.3 2.4 1l1.8-1.8A6.3 6.3 0 0 0 2.5 5.3l2.2 1.7c.5-1.5 1.9-2.6 3.5-2.6Z"
					fill="#EA4335"
				/>
			</svg>
		),
	},
};
