"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import {
	removeIntegrationEnv,
	saveIntegrationEnv,
	type IntegrationEnvState,
} from "./integration-env-actions";
import type { SavedIntegrationEnv } from "@/lib/integration-env";
import { INTEGRATION_ENV_FIELDS } from "@/lib/integration-env-fields";

const initialState: IntegrationEnvState = {};

export function IntegrationEnvForm({
	variables,
}: {
	variables: SavedIntegrationEnv[];
}) {
	const [state, formAction, isPending] = useActionState(
		saveIntegrationEnv,
		initialState,
	);
	const formRef = useRef<HTMLFormElement>(null);
	const pasteFields = INTEGRATION_ENV_FIELDS.filter(
		(field) => field.key !== "GOOGLE_GMAIL_REFRESH_TOKEN",
	);
	const [name, setName] = useState(pasteFields[0]?.key ?? "");
	const selectedField = pasteFields.find((field) => field.key === name);
	const groups: string[] = [];
	for (const field of pasteFields) {
		if (!groups.includes(field.group)) groups.push(field.group);
	}

	useEffect(() => {
		if (state.nonce) formRef.current?.reset();
	}, [state.nonce]);

	return (
		<div>
			<form ref={formRef} action={formAction}>
				<div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] sm:items-end">
					<label className="block">
						<span className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
							Name
						</span>
						<select
							name="name"
							required
							value={name}
							onChange={(event) => setName(event.target.value)}
							className="mt-1.5 w-full rounded-lg border border-zinc-200 bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-zinc-400">
							{groups.map((group) => (
								<optgroup key={group} label={group}>
									{pasteFields.filter(
										(field) => field.group === group,
									).map((field) => (
										<option key={field.key} value={field.key}>
											{field.label}
										</option>
									))}
								</optgroup>
							))}
						</select>
					</label>
					<label className="block">
						<span className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
							Value
						</span>
						<input
							name="value"
							type="password"
							required
							autoComplete="off"
							placeholder="Value"
							className="mt-1.5 w-full rounded-lg border border-zinc-200 bg-surface px-3 py-2 text-sm text-foreground outline-none placeholder:text-zinc-400 focus:border-zinc-400"
						/>
					</label>
					<button
						type="submit"
						disabled={isPending}
						className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-50">
						{isPending ? "Adding…" : "Add"}
					</button>
				</div>
				{selectedField && (
					<p className="mt-3 text-sm text-zinc-500">
						{selectedField.hint} Stored as {selectedField.key}.
					</p>
				)}
			</form>
			{state.error ? <p className="mt-3 text-sm text-red-600">{state.error}</p> : null}
			{state.success ? (
				<p className="mt-3 text-sm text-zinc-600">{state.success}</p>
			) : null}

			<div className="mt-6 overflow-x-auto rounded-lg border border-zinc-200">
				<table className="w-full min-w-[32rem] text-left text-sm">
					<thead className="bg-zinc-50 text-[11px] font-medium uppercase tracking-wide text-zinc-400">
						<tr>
							<th className="px-3 py-2 font-medium">Name</th>
							<th className="px-3 py-2 font-medium">Value</th>
							<th className="px-3 py-2 font-medium">Integration</th>
							<th className="px-3 py-2 font-medium">Age</th>
							<th className="px-3 py-2 font-medium">
								<span className="sr-only">Remove</span>
							</th>
						</tr>
					</thead>
					<tbody>
						{variables.length === 0 ? (
							<tr>
								<td colSpan={5} className="px-3 py-4 text-zinc-500">
									No environment variables yet.
								</td>
							</tr>
						) : (
							variables.map((variable) => (
								<tr key={variable.key} className="border-t border-zinc-200">
									<td className="px-3 py-2.5 font-medium text-foreground">
										{variable.key}
									</td>
									<td className="px-3 py-2.5 text-zinc-500">Encrypted</td>
									<td className="px-3 py-2.5 text-zinc-600">
										{variable.integration}
									</td>
									<td className="px-3 py-2.5 text-zinc-500">
										{formatAge(variable.updatedAt)}
									</td>
									<td className="px-3 py-2.5 text-right">
										<form action={removeIntegrationEnv}>
											<input type="hidden" name="key" value={variable.key} />
											<button
												type="submit"
												className="text-[13px] font-medium text-zinc-500 hover:text-foreground">
												Remove
											</button>
										</form>
									</td>
								</tr>
							))
						)}
					</tbody>
				</table>
			</div>
		</div>
	);
}

function formatAge(iso: string): string {
	const elapsed = Date.now() - new Date(iso).getTime();
	const minutes = Math.max(1, Math.round(elapsed / 60_000));
	if (minutes < 60) return `${minutes}m`;
	const hours = Math.round(minutes / 60);
	if (hours < 48) return `${hours}h`;
	return `${Math.round(hours / 24)}d`;
}
