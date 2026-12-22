"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { DamageIntakeState, DamagePhotoStatus } from "@/lib/triage/damage-intake";
import { overrideDamagePhoto } from "../actions/override-damage-photo";

const STATUS_LABEL: Record<DamagePhotoStatus, string> = {
	missing_photo: "No usable photo",
	unusable_photo: "Photo not assessable",
	damage_visible: "Damage visible",
	not_damage: "Photo is not damage",
	needs_human: "Needs a person",
};

const NEXT_LABEL: Record<DamageIntakeState["nextStep"], string> = {
	request_photo: "Ask for a photo",
	ask_which_bottles: "Ask which bottles broke",
	propose_replacement: "Replacement of the named units",
	propose_refund: "Refund of the named units",
	escalate: "Hand to a person",
	none: "No intake step",
};

export function DamageIntakeCard({
	ticketId,
	intake,
	canEdit,
}: {
	ticketId: string;
	intake: DamageIntakeState;
	canEdit: boolean;
}) {
	const router = useRouter();
	const [isPending, startTransition] = useTransition();
	const [error, setError] = useState<string | null>(null);
	const status = intake.overrideStatus ?? intake.photoStatus;

	function override(next: DamagePhotoStatus) {
		if (!canEdit) return;
		setError(null);
		startTransition(async () => {
			const result = await overrideDamagePhoto(ticketId, next);
			if (!result.ok) {
				setError(result.error);
				return;
			}
			router.refresh();
		});
	}

	return (
		<div className="rounded-xl border border-zinc-200 bg-surface px-4 py-3">
			<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
				Damage intake
			</p>
			<p className="mt-2 text-sm font-medium text-foreground">
				{STATUS_LABEL[status]}
			</p>
			<p className="mt-1 text-[13px] leading-5 text-zinc-600">{intake.reason}</p>
			<p className="mt-2 text-[13px] text-zinc-600">
				Bottles: {intake.bottlesConfirmed ? "confirmed" : "still needed"}
			</p>
			<p className="mt-1 text-[13px] text-zinc-600">
				Next email: {NEXT_LABEL[intake.nextStep]}
			</p>
			{canEdit ? (
				<label className="mt-3 block text-[12px] text-zinc-500">
					Override photo status
					<select
						className="mt-1 w-full rounded-md border border-zinc-200 bg-surface px-2 py-1.5 text-[13px] text-foreground"
						disabled={isPending}
						value={status}
						onChange={(event) =>
							override(event.target.value as DamagePhotoStatus)
						}>
						{Object.entries(STATUS_LABEL).map(([value, label]) => (
							<option key={value} value={value}>
								{label}
							</option>
						))}
					</select>
				</label>
			) : null}
			{error ? <p className="mt-2 text-[12px] text-red-600">{error}</p> : null}
		</div>
	);
}
