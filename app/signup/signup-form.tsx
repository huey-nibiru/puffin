"use client";

import { useActionState, useState, type FormEvent } from "react";
import Link from "next/link";
import { confirmSignup, createAccount, type SignupState } from "./actions";

const initialState: SignupState = {};

const fieldClass =
	"h-12 w-full rounded-full border border-[#171513]/15 bg-white px-4 text-sm text-[#171513] outline-none placeholder:text-[#171513]/40 focus:border-[#F15A22]";

export function SignupForm() {
	const [state, formAction, pending] = useActionState(createAccount, initialState);
	const [confirmState, confirmAction, confirmPending] = useActionState(
		confirmSignup,
		initialState,
	);
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [confirmPassword, setConfirmPassword] = useState("");
	const [showPassword, setShowPassword] = useState(false);
	const [showConfirm, setShowConfirm] = useState(false);
	const [mismatch, setMismatch] = useState<string | null>(null);
	const sent = state.sent || confirmState.sent;
	const address = confirmState.email || state.email || email;
	const latest = (state.at ?? 0) >= (confirmState.at ?? 0) ? state : confirmState;

	if (sent && address) {
		const error = latest.error;
		return (
			<div className="space-y-3">
				<form action={confirmAction} className="space-y-3">
					<input type="hidden" name="email" value={address} />
					<input type="hidden" name="password" value={password} />
					<p className="text-sm leading-6 text-[#4E6272]">
						Enter the 6-digit code sent to {address}. After it matches, this
						email can sign in.
					</p>
					<label className="block">
						<span className="sr-only">Confirmation code</span>
						<input
							name="code"
							inputMode="numeric"
							autoComplete="one-time-code"
							placeholder="6-digit code"
							className={fieldClass}
						/>
					</label>
					{error ? (
						<p role="alert" className="text-sm text-[#E23D32]">
							{error}{" "}
							{latest.existing ? (
								<Link
									href="/login"
									className="font-semibold text-[#171513] underline decoration-[#F15A22] underline-offset-4">
									Sign in
								</Link>
							) : null}
						</p>
					) : null}
					<button
						type="submit"
						disabled={confirmPending}
						className="flex h-12 w-full items-center justify-center rounded-full bg-[#F15A22] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#D84315] disabled:cursor-default disabled:opacity-70">
						{confirmPending ? "Checking the code…" : "Confirm and sign in"}
					</button>
				</form>
				<form action={formAction}>
					<input type="hidden" name="email" value={address} />
					<input type="hidden" name="password" value={password} />
					<input type="hidden" name="confirm" value={password} />
					<button
						type="submit"
						disabled={pending}
						className="text-sm font-semibold text-[#171513] underline decoration-[#F15A22] underline-offset-4 disabled:opacity-70">
						{pending ? "Sending…" : "Send a new code"}
					</button>
				</form>
			</div>
		);
	}

	function onCreate(event: FormEvent<HTMLFormElement>) {
		if (password !== confirmPassword) {
			event.preventDefault();
			setMismatch("Passwords don't match.");
			return;
		}
		setMismatch(null);
	}

	const error = mismatch || state.error;

	return (
		<form action={formAction} noValidate onSubmit={onCreate} className="space-y-3">
			<label className="block">
				<span className="sr-only">Email</span>
				<input
					name="email"
					type="email"
					autoComplete="email"
					placeholder="Email"
					value={email}
					onChange={(event) => setEmail(event.target.value)}
					className={fieldClass}
				/>
			</label>
			<PasswordField
				name="password"
				label="Password"
				autoComplete="new-password"
				value={password}
				visible={showPassword}
				onChange={setPassword}
				onToggle={() => setShowPassword((current) => !current)}
			/>
			<PasswordField
				name="confirm"
				label="Confirm password"
				autoComplete="new-password"
				value={confirmPassword}
				visible={showConfirm}
				onChange={setConfirmPassword}
				onToggle={() => setShowConfirm((current) => !current)}
			/>
			{error ? (
				<p role="alert" className="text-sm text-[#E23D32]">
					{error}{" "}
					{state.existing ? (
						<Link
							href="/login"
							className="font-semibold text-[#171513] underline decoration-[#F15A22] underline-offset-4">
							Sign in
						</Link>
					) : null}
				</p>
			) : (
				<p className="text-xs text-[#4E6272]">
					At least 8 characters. We email a code before this address is an admin.
				</p>
			)}
			<button
				type="submit"
				disabled={pending}
				className="flex h-12 w-full items-center justify-center rounded-full bg-[#F15A22] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#D84315] disabled:cursor-default disabled:opacity-70">
				{pending ? "Sending the code…" : "Email me a code"}
			</button>
		</form>
	);
}

function PasswordField({
	name,
	label,
	autoComplete,
	value,
	visible,
	onChange,
	onToggle,
}: {
	name: string;
	label: string;
	autoComplete: string;
	value: string;
	visible: boolean;
	onChange: (value: string) => void;
	onToggle: () => void;
}) {
	return (
		<div className="relative">
			<label className="block">
				<span className="sr-only">{label}</span>
				<input
					name={name}
					type={visible ? "text" : "password"}
					autoComplete={autoComplete}
					placeholder={label}
					value={value}
					onChange={(event) => onChange(event.target.value)}
					className={`${fieldClass} pr-16`}
				/>
			</label>
			<button
				type="button"
				onClick={onToggle}
				aria-pressed={visible}
				aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
				className="absolute inset-y-0 right-4 text-xs font-semibold text-[#4E6272] hover:text-[#171513]">
				{visible ? "Hide" : "Show"}
			</button>
		</div>
	);
}
