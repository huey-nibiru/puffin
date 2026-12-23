"use client";

import { useEffect, useMemo, useState } from "react";
import type { IntegrationCardModel } from "./cards";
import { ConnectDialog } from "./connect-dialog";
import { IntegrationMark } from "./integration-marks";

const EMPTY_OVERRIDES: Record<
	string,
	{ connected: boolean; credentialStored: boolean }
> = {};

export function AppsSection({
	cards,
	selected,
	fullList,
	error,
}: {
	cards: IntegrationCardModel[];
	selected: string | null;
	fullList: boolean;
	error: string | null;
}) {
	const [query, setQuery] = useState("");
	const [activeId, setActiveId] = useState<string | null>(null);
	const signature = cards
		.map(
			(card) =>
				`${card.id}:${card.connected}:${card.credentialStored}:${card.slack?.oauthConnected ?? false}`,
		)
		.join("|");
	const [overrideState, setOverrideState] = useState<{
		signature: string;
		values: Record<string, { connected: boolean; credentialStored: boolean }>;
	}>({ signature: "", values: {} });
	const overrides =
		overrideState.signature === signature
			? overrideState.values
			: EMPTY_OVERRIDES;

	useEffect(() => {
		if (!selected) return;
		document.getElementById(selected)?.scrollIntoView({ block: "nearest" });
	}, [selected, signature]);

	const viewed = useMemo(
		() => cards.map((card) => applyOverride(card, overrides[card.id])),
		[cards, overrides],
	);

	const visible = useMemo(() => {
		const needle = query.trim().toLowerCase();
		if (!needle) return viewed;
		return viewed.filter((card) => card.searchText.includes(needle));
	}, [viewed, query]);

	const active = viewed.find((card) => card.id === activeId) ?? null;
	const connectedCount = viewed.filter((card) => card.connected).length;

	return (
		<section aria-label="Apps" className="max-w-5xl">
			<div className="flex flex-wrap items-end justify-between gap-3">
				<div>
					<h2 className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
						Apps
					</h2>
					<p className="mt-1 text-sm text-zinc-500">
						{fullList
							? "Connect an app to store the credential it uses. The team shares these connections."
							: "Connect an app to store the credential it uses. Shopify returned sales channels; the full installed-app list needs the read_apps scope."}
					</p>
				</div>
				<p className="text-sm text-zinc-500">{connectedCount} connected</p>
			</div>

			{error && (
				<p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
					{error}
				</p>
			)}

			<label className="mt-4 block max-w-sm">
				<span className="sr-only">Search apps</span>
				<input
					value={query}
					onChange={(event) => setQuery(event.target.value)}
					placeholder="Search apps"
					autoComplete="off"
					className="w-full rounded-lg border border-zinc-200 bg-surface px-3 py-2 text-sm text-foreground outline-none placeholder:text-zinc-400 focus:border-zinc-400"
				/>
			</label>

			{cards.length === 0 ? (
				<p className="mt-4 text-sm text-zinc-500">No apps to connect yet.</p>
			) : visible.length === 0 ? (
				<p className="mt-4 text-sm text-zinc-500">No apps match that search.</p>
			) : (
				<ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
					{visible.map((card) => {
						const anchorId = /^[a-z0-9-]+$/.test(card.id) ? card.id : undefined;
						const highlighted = selected === card.id;
						return (
							<li
								key={card.id}
								id={anchorId}
								className={anchorId ? "scroll-mt-4" : undefined}>
								{card.gmail ? (
									<a
										href="/api/gmail/connect?next=%2Fintegrations%3Fapp%3Dgmail"
										aria-label={`${card.connected ? "Reconnect" : "Authorize Gmail"} ${card.title}`}
										className={`flex h-full w-full items-center gap-3 rounded-xl border bg-surface p-4 text-left no-underline transition-colors ${
											highlighted
												? "border-accent ring-2 ring-accent/25"
												: "border-zinc-200 hover:border-zinc-300"
										}`}>
										<CardMark card={card} />
										<span className="min-w-0 flex-1">
											<span className="block truncate text-[15px] font-semibold text-foreground">
												{card.title}
											</span>
											<span className="mt-0.5 block truncate text-sm text-zinc-500">
												{card.subtitle}
											</span>
										</span>
										<span className="shrink-0 rounded-lg bg-accent px-2.5 py-1 text-[11px] font-semibold text-accent-foreground">
											{card.connected ? "Reconnect" : "Authorize Gmail"}
										</span>
									</a>
								) : (
								<button
									type="button"
									aria-haspopup="dialog"
									aria-expanded={activeId === card.id}
									aria-controls="integration-connect-dialog"
									aria-label={`${card.connected ? "Manage" : "Connect"} ${card.title}`}
									onClick={() => setActiveId(card.id)}
									className={`flex h-full w-full items-center gap-3 rounded-xl border bg-surface p-4 text-left transition-colors ${
										highlighted
											? "border-accent ring-2 ring-accent/25"
											: "border-zinc-200 hover:border-zinc-300"
									}`}>
									<CardMark card={card} />
									<span className="min-w-0 flex-1">
										<span className="block truncate text-[15px] font-semibold text-foreground">
											{card.title}
										</span>
										<span className="mt-0.5 block truncate text-sm text-zinc-500">
											{card.subtitle}
										</span>
									</span>
									<span
										className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
											card.connected
												? "bg-accent-soft text-accent"
												: "bg-zinc-100 text-zinc-500"
										}`}>
										{card.connected ? "Connected" : "Connect"}
									</span>
								</button>
								)}
							</li>
						);
					})}
				</ul>
			)}

			{active && (
				<ConnectDialog
					key={active.id}
					card={active}
					onClose={() => setActiveId(null)}
					onSaved={(id) =>
						setOverrideState((current) => {
							const values =
								current.signature === signature ? current.values : {};
							return {
								signature,
								values: {
									...values,
									[id]: { connected: true, credentialStored: true },
								},
							};
						})
					}
					onRemoved={(id, connected) =>
						setOverrideState((current) => {
							const values =
								current.signature === signature ? current.values : {};
							return {
								signature,
								values: {
									...values,
									[id]: { connected, credentialStored: false },
								},
							};
						})
					}
				/>
			)}
		</section>
	);
}

function applyOverride(
	card: IntegrationCardModel,
	override: { connected: boolean; credentialStored: boolean } | undefined,
): IntegrationCardModel {
	if (!override) return card;
	const slack = card.slack
		? {
				...card.slack,
				tokenStored: override.credentialStored,
				tokenConfigured:
					override.credentialStored ||
					(card.remainsConnected && !card.slack.oauthConnected),
			}
		: null;
	return {
		...card,
		connected: override.connected,
		credentialStored: override.credentialStored,
		statusNote: override.connected
			? override.credentialStored
				? "A credential is already saved."
				: card.statusNote
			: null,
		slack,
	};
}

function CardMark({ card }: { card: IntegrationCardModel }) {
	if (card.iconUrl) {
		return (
			<img
				src={card.iconUrl}
				alt=""
				className="h-10 w-10 shrink-0 rounded-lg object-cover"
			/>
		);
	}
	if (card.markId) return <IntegrationMark id={card.markId} />;
	return (
		<span
			aria-hidden
			className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-zinc-800 text-[15px] font-bold text-white">
			{card.title.slice(0, 1).toUpperCase()}
		</span>
	);
}
