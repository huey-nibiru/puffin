"use client";

import { useState } from "react";
import { Plus, Pencil, Trash2, ToggleLeft, ToggleRight } from "lucide-react";
import type { AutomationRule } from "@/db/schema";
import {
	toggleAutomationRule,
	deleteAutomationRule,
} from "./actions";

type AutomationsManagerProps = {
	initialRules: AutomationRule[];
};

export function AutomationsManager({ initialRules }: AutomationsManagerProps) {
	const [rules, setRules] = useState(initialRules);
	const [error, setError] = useState<string | null>(null);

	async function handleToggle(id: string, enabled: boolean) {
		const result = await toggleAutomationRule(id, enabled);
		if (result.error) {
			setError(result.error);
		} else {
			setRules(rules.map((r) => (r.id === id ? { ...r, enabled } : r)));
		}
	}

	async function handleDelete(id: string) {
		if (!confirm("Are you sure you want to delete this automation rule?"))
			return;

		const result = await deleteAutomationRule(id);
		if (result.error) {
			setError(result.error);
		} else {
			setRules(rules.filter((r) => r.id !== id));
		}
	}

	return (
		<div className="space-y-4">
			<div className="flex items-center justify-between">
				<p className="text-sm text-zinc-600">
					{rules.length} {rules.length === 1 ? "rule" : "rules"}
				</p>
				<button
					type="button"
					onClick={() =>
						(window.location.href = "/settings/automations/new")
					}
					className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent/90">
					<Plus className="h-4 w-4" />
					New Rule
				</button>
			</div>

			{error && (
				<div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900">
					{error}
				</div>
			)}

			<div className="space-y-3">
				{rules.map((rule) => (
					<RuleCard
						key={rule.id}
						rule={rule}
						onToggle={(enabled) => handleToggle(rule.id, enabled)}
						onDelete={() => handleDelete(rule.id)}
					/>
				))}
			</div>

			{rules.length === 0 && (
				<div className="rounded-lg border border-dashed border-zinc-300 p-12 text-center">
					<p className="text-sm text-zinc-600">
						No automation rules yet. Create one to get started.
					</p>
					<p className="mt-2 text-xs text-zinc-500">
						Examples: auto-label tickets mentioning "refund", auto-assign high
						priority tickets, escalate VIP customers.
					</p>
				</div>
			)}
		</div>
	);
}

function RuleCard({
	rule,
	onToggle,
	onDelete,
}: {
	rule: AutomationRule;
	onToggle: (enabled: boolean) => void;
	onDelete: () => void;
}) {
	const conditions = (rule.conditions as any[]) || [];
	const actions = (rule.actions as any[]) || [];

	return (
		<div className="rounded-lg border border-zinc-200 bg-white p-4 shadow-sm">
			<div className="flex items-start justify-between">
				<div className="flex-1">
					<div className="flex items-center gap-3">
						<button
							type="button"
							onClick={() => onToggle(!rule.enabled)}
							className="text-zinc-500 hover:text-zinc-700"
							title={rule.enabled ? "Disable rule" : "Enable rule"}>
							{rule.enabled ? (
								<ToggleRight className="h-5 w-5 text-green-600" />
							) : (
								<ToggleLeft className="h-5 w-5" />
							)}
						</button>
						<h4 className="font-medium text-zinc-900">{rule.name}</h4>
						<span
							className={`rounded px-2 py-0.5 text-xs ${
								rule.enabled
									? "bg-green-100 text-green-700"
									: "bg-zinc-100 text-zinc-600"
							}`}>
							{rule.enabled ? "Active" : "Disabled"}
						</span>
					</div>

					{rule.description && (
						<p className="mt-2 text-sm text-zinc-600">{rule.description}</p>
					)}

					<div className="mt-3 space-y-2 text-xs">
						<div>
							<span className="font-medium text-zinc-700">Trigger:</span>{" "}
							<span className="text-zinc-600">{rule.triggerEvent}</span>
						</div>
						{conditions.length > 0 && (
							<div>
								<span className="font-medium text-zinc-700">
									Conditions ({rule.conditionMode}):
								</span>
								<ul className="mt-1 space-y-1 pl-4">
									{conditions.slice(0, 3).map((cond: any, i: number) => (
										<li key={i} className="text-zinc-600">
											• {cond.type}: {JSON.stringify(cond.value)}
										</li>
									))}
									{conditions.length > 3 && (
										<li className="text-zinc-500">
											... and {conditions.length - 3} more
										</li>
									)}
								</ul>
							</div>
						)}
						{actions.length > 0 && (
							<div>
								<span className="font-medium text-zinc-700">Actions:</span>
								<ul className="mt-1 space-y-1 pl-4">
									{actions.slice(0, 3).map((action: any, i: number) => (
										<li key={i} className="text-zinc-600">
											• {action.type}: {JSON.stringify(action.value)}
										</li>
									))}
									{actions.length > 3 && (
										<li className="text-zinc-500">
											... and {actions.length - 3} more
										</li>
									)}
								</ul>
							</div>
						)}
					</div>
				</div>

				<div className="ml-4 flex gap-1">
					<button
						type="button"
						onClick={() =>
							(window.location.href = `/settings/automations/${rule.id}`)
						}
						className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-700"
						title="Edit rule">
						<Pencil className="h-4 w-4" />
					</button>
					<button
						type="button"
						onClick={onDelete}
						className="rounded-lg p-2 text-zinc-500 hover:bg-red-50 hover:text-red-700"
						title="Delete rule">
						<Trash2 className="h-4 w-4" />
					</button>
				</div>
			</div>
		</div>
	);
}
