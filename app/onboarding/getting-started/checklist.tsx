"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { OnboardingItem } from "@/lib/analytics/onboarding";

export function GettingStartedChecklist({
	accountId,
	tasks,
}: {
	accountId: string;
	tasks: OnboardingItem[];
}) {
	const router = useRouter();
	const [pending, setPending] = useState<string | null>(null);
	const done = tasks.filter((task) => task.done).length;

	async function toggle(task: OnboardingItem) {
		if (task.derived || !accountId) return;
		setPending(task.key);
		await fetch(`/api/accounts/${accountId}/onboarding`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ taskKey: task.key, completed: !task.done }),
		});
		setPending(null);
		router.refresh();
	}

	return (
		<div className="mx-auto max-w-2xl px-6 py-2">
			<p className="text-sm text-[#6B7280]">{done}/{tasks.length} tasks</p>
			<ul className="mt-4 space-y-2">
				{tasks.map((task) => (
					<li key={task.key} className="flex items-center gap-3 rounded-xl bg-white px-4 py-3 shadow-[var(--hd-shadow)]">
						<button
							type="button"
							aria-pressed={task.done}
							disabled={task.derived || pending === task.key}
							onClick={() => void toggle(task)}
							className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${task.done ? "border-emerald-600 bg-emerald-600 text-white" : "border-[#D1D5DB]"}`}>
							{task.done ? "✓" : ""}
						</button>
						<div className="min-w-0 flex-1">
							<Link href={task.href} className="text-sm font-medium hover:underline">
								{task.label}
							</Link>
							{task.derived ? (
								<p className="text-[12px] text-[#6B7280]">Completed from your account</p>
							) : null}
						</div>
					</li>
				))}
			</ul>
		</div>
	);
}
