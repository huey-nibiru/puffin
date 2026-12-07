"use client";

import { useState } from "react";

type Channel = {
	id: string;
	name: string;
	body: string;
	href: string | null;
};

export function ConnectChannelBoard({ chatHref }: { chatHref: string | null }) {
	const [closed, setClosed] = useState<string | null>(null);
	const channels: Channel[] = [
		{
			id: "email",
			name: "Email",
			body: "Manage support emails from one shared view",
			href: "/api/gmail/connect?next=%2Fmain",
		},
		{
			id: "voice",
			name: "Voice",
			body: "Take customer calls with your own number",
			href: null,
		},
		{
			id: "chat",
			name: "Chat widget",
			body: "Talk to visitors on your store in real time",
			href: chatHref,
		},
		{
			id: "meta",
			name: "Meta comments and DMs",
			body: "Reply to comments and DMs",
			href: "/integrations?app=meta",
		},
		{
			id: "tiktok",
			name: "TikTok",
			body: "Respond to TikTok comments",
			href: "/integrations?app=tiktok",
		},
		{
			id: "whatsapp",
			name: "WhatsApp",
			body: "Handle customer conversations on WhatsApp",
			href: null,
		},
		{
			id: "judgeme",
			name: "Judge.me",
			body: "Manage and reply to product reviews",
			href: null,
		},
		{
			id: "aircall",
			name: "Aircall",
			body: "Connect your phone support to your inbox",
			href: null,
		},
	];

	return (
		<div className="mx-auto w-full max-w-3xl px-6 py-8">
			<h2 className="text-lg font-semibold text-foreground">Nothing here yet</h2>
			<p className="mt-1 text-sm text-zinc-500">
				Connect a channel and your first conversations will show up here
			</p>
			<h3 className="mt-8 text-sm font-semibold text-foreground">Connect a channel</h3>
			<ul className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
				{channels.map((channel) => {
					const unavailable = closed === channel.id;
					return (
						<li
							key={channel.id}
							className="flex min-h-[92px] flex-col rounded-xl border border-zinc-200 bg-white p-3">
							<div className="flex items-start justify-between gap-3">
								<div className="min-w-0">
									<p className="text-sm font-semibold text-foreground">
										{channel.name}
									</p>
									<p className="mt-1 text-[13px] leading-5 text-zinc-500">
										{channel.body}
									</p>
								</div>
								{channel.href ? (
									<a
										href={channel.href}
										className="shrink-0 rounded-full border border-zinc-200 bg-white px-2.5 py-1 text-[12px] font-medium text-foreground hover:bg-zinc-50">
										Set up
									</a>
								) : (
									<button
										type="button"
										aria-expanded={unavailable}
										onClick={() =>
											setClosed((current) =>
												current === channel.id ? null : channel.id,
											)
										}
										className="shrink-0 rounded-full border border-zinc-200 bg-white px-2.5 py-1 text-[12px] font-medium text-foreground hover:bg-zinc-50">
										Set up
									</button>
								)}
							</div>
							{unavailable && (
								<p className="mt-2 text-[12px] text-zinc-500">
									This channel isn’t in the desk yet.
								</p>
							)}
						</li>
					);
				})}
			</ul>
		</div>
	);
}
