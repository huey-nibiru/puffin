"use client";

import { useState, useTransition } from "react";
import { updateAgentStatus } from "./actions";

type AgentRow = {
	id: string;
	name: string | null;
	email: string;
	role: "admin" | "agent";
	status: "invited" | "active" | "revoked";
};

const STATUS_LABELS: Record<AgentRow["status"], string> = {
	invited: "Invited",
	active: "Active",
	revoked: "Revoked",
};

const ROLE_LABELS: Record<AgentRow["role"], string> = {
	admin: "Admin",
	agent: "Agent",
};

type AgentsTableProps = {
	agents: AgentRow[];
	currentUserId: string;
};

export function AgentsTable({ agents, currentUserId }: AgentsTableProps) {
	if (agents.length === 0) {
		return <p className="py-4 text-sm text-zinc-400">No agents yet.</p>;
	}

	return (
		<ul className="divide-y divide-zinc-100">
			{agents.map((agent) => (
				<li
					key={agent.id}
					className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
					<div className="min-w-0">
						<p className="truncate text-sm font-medium text-foreground">
							{agent.name ?? "—"}
						</p>
						<p className="truncate text-sm text-zinc-500">{agent.email}</p>
					</div>
					<div className="flex items-center gap-3">
						<span className="text-sm text-zinc-600">
							{ROLE_LABELS[agent.role]}
						</span>
						{agent.id === currentUserId ? (
							<span className="text-sm text-zinc-600">
								{STATUS_LABELS[agent.status]}
							</span>
						) : (
							<StatusSelect userId={agent.id} status={agent.status} />
						)}
					</div>
				</li>
			))}
		</ul>
	);
}

function StatusSelect({
	userId,
	status,
}: {
	userId: string;
	status: AgentRow["status"];
}) {
	const [value, setValue] = useState(status);
	const [isPending, startTransition] = useTransition();

	function handleChange(next: AgentRow["status"]) {
		const previous = value;
		setValue(next);
		startTransition(async () => {
			try {
				await updateAgentStatus(userId, next);
			} catch {
				setValue(previous);
			}
		});
	}

	return (
		<select
			value={value}
			disabled={isPending}
			onChange={(event) =>
				handleChange(event.target.value as AgentRow["status"])
			}
			className="rounded-lg border border-zinc-200 bg-surface px-2.5 py-1.5 text-sm text-foreground outline-none focus:border-zinc-400 disabled:opacity-50">
			{(Object.keys(STATUS_LABELS) as AgentRow["status"][]).map((option) => (
				<option key={option} value={option}>
					{STATUS_LABELS[option]}
				</option>
			))}
		</select>
	);
}
