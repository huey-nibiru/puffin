"use client";

import { useActionState } from "react";
import { createDesk, type CreateDeskState } from "@/app/desks/actions";

const fieldClass =
	"h-12 w-full rounded-full border border-[#171513]/15 bg-white px-4 text-sm text-[#171513] outline-none placeholder:text-[#171513]/40 focus:border-[#F15A22]";

const initialState: CreateDeskState = {};

export function CreateDeskForm() {
	const [state, action, pending] = useActionState(createDesk, initialState);

	return (
		<form action={action} className="space-y-3">
			<label className="block">
				<span className="sr-only">Store name</span>
				<input
					name="storeName"
					type="text"
					required
					placeholder="Store name"
					className={fieldClass}
				/>
			</label>
			<label className="block">
				<span className="sr-only">Email</span>
				<input
					name="email"
					type="email"
					autoComplete="email"
					required
					placeholder="Email"
					className={fieldClass}
				/>
			</label>
			<label className="block">
				<span className="sr-only">Password</span>
				<input
					name="password"
					type="password"
					autoComplete="new-password"
					required
					minLength={8}
					placeholder="Password"
					className={fieldClass}
				/>
			</label>
			{state.error && (
				<p role="alert" className="text-sm text-[#E23D32]">
					{state.error}
				</p>
			)}
			<button
				type="submit"
				disabled={pending}
				className="flex h-12 w-full items-center justify-center rounded-full border border-[#171513]/15 bg-white px-5 text-sm font-semibold text-[#171513] transition-colors hover:border-[#F15A22] disabled:cursor-default disabled:opacity-70">
				{pending ? "Creating…" : "Create a desk"}
			</button>
		</form>
	);
}
