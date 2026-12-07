"use client";

import { useState, useTransition } from "react";
import { Plus, Pencil, Trash2, Save, X } from "lucide-react";
import type { Macro } from "@/db/schema";
import {
	createMacroAction,
	updateMacroAction,
	deleteMacroAction,
} from "./actions";

type MacrosManagerProps = {
	initialMacros: Macro[];
};

type MacroFormData = {
	name: string;
	body: string;
	tags: string;
};

export function MacrosManager({ initialMacros }: MacrosManagerProps) {
	const [macros, setMacros] = useState(initialMacros);
	const [editingId, setEditingId] = useState<string | null>(null);
	const [isCreating, setIsCreating] = useState(false);
	const [formData, setFormData] = useState<MacroFormData>({
		name: "",
		body: "",
		tags: "",
	});
	const [error, setError] = useState<string | null>(null);
	const [isPending, startTransition] = useTransition();

	function handleEdit(macro: Macro) {
		setEditingId(macro.id);
		setFormData({
			name: macro.name,
			body: macro.body,
			tags: macro.tags.join(", "),
		});
		setIsCreating(false);
		setError(null);
	}

	function handleCreate() {
		setIsCreating(true);
		setEditingId(null);
		setFormData({
			name: "",
			body: "",
			tags: "",
		});
		setError(null);
	}

	function handleCancel() {
		setIsCreating(false);
		setEditingId(null);
		setFormData({ name: "", body: "", tags: "" });
		setError(null);
	}

	function handleSave() {
		startTransition(async () => {
			const tags = formData.tags
				.split(",")
				.map((t) => t.trim())
				.filter(Boolean);

			if (isCreating) {
				const result = await createMacroAction({
					name: formData.name,
					body: formData.body,
					tags,
				});

				if (result.error) {
					setError(result.error);
				} else if (result.macro) {
					setMacros([...macros, result.macro]);
					handleCancel();
				}
			} else if (editingId) {
				const result = await updateMacroAction(editingId, {
					name: formData.name,
					body: formData.body,
					tags,
				});

				if (result.error) {
					setError(result.error);
				} else if (result.macro) {
					setMacros(
						macros.map((m) => (m.id === editingId ? result.macro! : m)),
					);
					handleCancel();
				}
			}
		});
	}

	function handleDelete(id: string) {
		if (!confirm("Are you sure you want to delete this macro?")) return;

		startTransition(async () => {
			const result = await deleteMacroAction(id);
			if (result.error) {
				setError(result.error);
			} else {
				setMacros(macros.filter((m) => m.id !== id));
			}
		});
	}

	return (
		<div className="space-y-4">
			<div className="flex items-center justify-between">
				<p className="text-sm text-zinc-600">
					{macros.length} {macros.length === 1 ? "macro" : "macros"}
				</p>
				<button
					type="button"
					onClick={handleCreate}
					disabled={isCreating || editingId !== null}
					className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent/90 disabled:opacity-50">
					<Plus className="h-4 w-4" />
					New Macro
				</button>
			</div>

			{error && (
				<div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900">
					{error}
				</div>
			)}

			{(isCreating || editingId) && (
				<MacroForm
					formData={formData}
					setFormData={setFormData}
					onSave={handleSave}
					onCancel={handleCancel}
					isPending={isPending}
					isCreating={isCreating}
				/>
			)}

			<div className="space-y-3">
				{macros.map((macro) =>
					editingId === macro.id ? null : (
						<MacroCard
							key={macro.id}
							macro={macro}
							onEdit={() => handleEdit(macro)}
							onDelete={() => handleDelete(macro.id)}
							isPending={isPending}
						/>
					),
				)}
			</div>

			{macros.length === 0 && !isCreating && (
				<div className="rounded-lg border border-dashed border-zinc-300 p-12 text-center">
					<p className="text-sm text-zinc-600">
						No macros yet. Create one to get started.
					</p>
				</div>
			)}
		</div>
	);
}

function MacroForm({
	formData,
	setFormData,
	onSave,
	onCancel,
	isPending,
	isCreating,
}: {
	formData: MacroFormData;
	setFormData: (data: MacroFormData) => void;
	onSave: () => void;
	onCancel: () => void;
	isPending: boolean;
	isCreating: boolean;
}) {
	return (
		<div className="rounded-lg border border-zinc-200 bg-white p-6 shadow-sm">
			<h3 className="mb-4 text-lg font-medium text-zinc-900">
				{isCreating ? "New Macro" : "Edit Macro"}
			</h3>

			<div className="space-y-4">
				<div>
					<label
						htmlFor="macro-name"
						className="block text-sm font-medium text-zinc-700">
						Name
					</label>
					<input
						id="macro-name"
						type="text"
						value={formData.name}
						onChange={(e) => setFormData({ ...formData, name: e.target.value })}
						className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
						placeholder="e.g., Order tracking"
						disabled={isPending}
					/>
				</div>

				<div>
					<label
						htmlFor="macro-tags"
						className="block text-sm font-medium text-zinc-700">
						Tags <span className="text-zinc-500">(comma-separated)</span>
					</label>
					<input
						id="macro-tags"
						type="text"
						value={formData.tags}
						onChange={(e) => setFormData({ ...formData, tags: e.target.value })}
						className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
						placeholder="e.g., wismo, shipping, tracking"
						disabled={isPending}
					/>
				</div>

				<div>
					<label
						htmlFor="macro-body"
						className="block text-sm font-medium text-zinc-700">
						Message Body
					</label>
					<p className="mt-1 text-xs text-zinc-500">
						Use variables: {"{{name}}"}, {"{{email}}"}, {"{{order_number}}"}
					</p>
					<textarea
						id="macro-body"
						value={formData.body}
						onChange={(e) => setFormData({ ...formData, body: e.target.value })}
						rows={8}
						className="mt-2 block w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm font-mono focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
						placeholder="Hi {{name}},&#10;&#10;Your order is on the way..."
						disabled={isPending}
					/>
				</div>

				<div className="flex gap-2">
					<button
						type="button"
						onClick={onSave}
						disabled={isPending || !formData.name || !formData.body}
						className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent/90 disabled:opacity-50">
						<Save className="h-4 w-4" />
						{isPending ? "Saving..." : "Save Macro"}
					</button>
					<button
						type="button"
						onClick={onCancel}
						disabled={isPending}
						className="inline-flex items-center gap-2 rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50">
						<X className="h-4 w-4" />
						Cancel
					</button>
				</div>
			</div>
		</div>
	);
}

function MacroCard({
	macro,
	onEdit,
	onDelete,
	isPending,
}: {
	macro: Macro;
	onEdit: () => void;
	onDelete: () => void;
	isPending: boolean;
}) {
	return (
		<div className="rounded-lg border border-zinc-200 bg-white p-4 shadow-sm">
			<div className="flex items-start justify-between">
				<div className="flex-1">
					<h4 className="font-medium text-zinc-900">{macro.name}</h4>
					{macro.tags.length > 0 && (
						<div className="mt-2 flex flex-wrap gap-1">
							{macro.tags.map((tag) => (
								<span
									key={tag}
									className="rounded bg-zinc-100 px-2 py-0.5 text-xs text-zinc-600">
									{tag}
								</span>
							))}
						</div>
					)}
					<pre className="mt-3 max-h-32 overflow-auto whitespace-pre-wrap rounded bg-zinc-50 p-3 text-xs text-zinc-700">
						{macro.body}
					</pre>
				</div>
				<div className="ml-4 flex gap-1">
					<button
						type="button"
						onClick={onEdit}
						disabled={isPending}
						className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-700 disabled:opacity-50"
						title="Edit macro">
						<Pencil className="h-4 w-4" />
					</button>
					<button
						type="button"
						onClick={onDelete}
						disabled={isPending}
						className="rounded-lg p-2 text-zinc-500 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
						title="Delete macro">
						<Trash2 className="h-4 w-4" />
					</button>
				</div>
			</div>
		</div>
	);
}
