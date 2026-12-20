"use client";

import { useTransition, type ReactNode } from "react";
import { signOutAction } from "./sign-out-action";

export function SignOutButton({
	className,
	children,
}: {
	className?: string;
	children: ReactNode;
}) {
	const [pending, start] = useTransition();
	return (
		<button
			type="button"
			disabled={pending}
			className={className}
			onClick={() => {
				start(async () => {
					await signOutAction();
					window.location.href = "/login";
				});
			}}>
			{children}
		</button>
	);
}
