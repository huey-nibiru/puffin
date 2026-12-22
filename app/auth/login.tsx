"use client";

import { useState, useTransition, type FormEvent } from "react";
import { signIn } from "next-auth/react";
import { DEFAULT_DESK_PATH } from "@/lib/desk-path";

function GoogleMark() {
	return (
		<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
			<path
				d="M17.64 9.2c0-.64-.06-1.25-.17-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.9c1.7-1.56 2.7-3.87 2.7-6.62Z"
				fill="#4285F4"
			/>
			<path
				d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.9-2.26c-.8.54-1.83.86-3.06.86-2.35 0-4.34-1.58-5.05-3.71H.94v2.33A9 9 0 0 0 9 18Z"
				fill="#34A853"
			/>
			<path
				d="M3.95 10.71a5.41 5.41 0 0 1 0-3.42V4.96H.94a9 9 0 0 0 0 8.08l3.01-2.33Z"
				fill="#FBBC05"
			/>
			<path
				d="M9 3.58c1.32 0 2.5.45 3.44 1.34l2.58-2.58C13.46.89 11.43 0 9 0A9 9 0 0 0 .94 4.96l3.01 2.33C4.66 5.16 6.65 3.58 9 3.58Z"
				fill="#EA4335"
			/>
		</svg>
	);
}

function Spinner() {
	return (
		<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
			<circle
				cx="8"
				cy="8"
				r="6.5"
				fill="none"
				stroke="currentColor"
				strokeWidth="1.5"
				className="opacity-30"
			/>
			<path
				d="M14.5 8a6.5 6.5 0 0 0-6.5-6.5"
				fill="none"
				stroke="currentColor"
				strokeWidth="1.5"
				strokeLinecap="round">
				<animateTransform
					attributeName="transform"
					type="rotate"
					from="0 8 8"
					to="360 8 8"
					dur="720ms"
					repeatCount="indefinite"
				/>
			</path>
		</svg>
	);
}

const fieldClass =
	"h-12 w-full rounded-full border border-[#171513]/15 bg-white px-4 text-sm text-[#171513] outline-none placeholder:text-[#171513]/40 focus:border-[#F15A22]";

export default function Login({
	callbackUrl = DEFAULT_DESK_PATH,
	localLoginUrl = null,
}: {
	callbackUrl?: string;
	localLoginUrl?: string | null;
}) {
	const [pendingGoogle, startGoogle] = useTransition();
	const [pendingPassword, setPendingPassword] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const handleGoogle = () => {
		setError(null);
		if (localLoginUrl) {
			window.location.assign(localLoginUrl);
			return;
		}
		startGoogle(async () => {
			await signIn("google", { callbackUrl });
		});
	};

	async function handlePassword(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setError(null);
		setPendingPassword(true);
		const form = new FormData(event.currentTarget);
		const result = await signIn("credentials", {
			email: String(form.get("email") ?? ""),
			password: String(form.get("password") ?? ""),
			redirect: false,
			callbackUrl,
		});
		setPendingPassword(false);
		if (result?.error) {
			setError(
				result.code === "password_not_set"
					? "This email has no password yet. Continue with Google, or ask an admin to set one."
					: "That email and password don't match an invited account.",
			);
			return;
		}
		if (result?.url) {
			window.location.assign(result.url);
			return;
		}
		window.location.assign(callbackUrl);
	}

	const pending = pendingGoogle || pendingPassword;
	const googleClass =
		"flex h-12 w-full items-center justify-center gap-2 rounded-full border border-[#171513]/15 bg-white px-5 text-sm font-semibold text-[#171513] transition-colors hover:border-[#F15A22] disabled:cursor-default disabled:opacity-70";

	return (
		<div className="space-y-4">
			<form method="post" onSubmit={handlePassword} className="space-y-3">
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
						autoComplete="current-password"
						required
						placeholder="Password"
						className={fieldClass}
					/>
				</label>
				<div className="flex justify-end">
					<a
						href="/reset"
						target="_top"
						className="text-sm font-semibold text-[#171513] underline decoration-[#F15A22] underline-offset-4">
						Forgot password?
					</a>
				</div>
				{error && (
					<p role="alert" className="text-sm text-[#E23D32]">
						{error}
					</p>
				)}
				<button
					type="submit"
					disabled={pending}
					className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#F15A22] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#D84315] disabled:cursor-default disabled:opacity-70">
					{pendingPassword ? (
						<>
							<Spinner />
							<span>Signing in…</span>
						</>
					) : (
						"Sign in"
					)}
				</button>
			</form>

			<div className="flex items-center gap-3 text-xs font-medium uppercase tracking-[0.16em] text-[#7D92A3]">
				<span className="h-px flex-1 bg-[#171513]/10" />
				or
				<span className="h-px flex-1 bg-[#171513]/10" />
			</div>

			<button
				type="button"
				onClick={handleGoogle}
				disabled={pending}
				className={googleClass}>
				{pendingGoogle ? (
					<>
						<Spinner />
						<span>Connecting…</span>
					</>
				) : (
					<>
						<GoogleMark />
						<span>Continue with Google</span>
					</>
				)}
			</button>
		</div>
	);
}
