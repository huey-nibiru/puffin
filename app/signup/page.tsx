import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PuffinGraphic } from "@/app/home/graphics";
import { auth } from "@/lib/auth";
import { DEFAULT_DESK_PATH } from "@/lib/desk-path";
import { SignupForm } from "./signup-form";

export default async function SignupPage() {
	const session = await auth();
	if (session?.user) redirect(DEFAULT_DESK_PATH);

	return (
		<SignupShell>
			<main className="relative flex flex-1 items-center overflow-hidden px-5 py-16">
				<div className="pointer-events-none absolute -left-16 top-8 size-56 rounded-full bg-[#E7EEF2]" />
				<div className="pointer-events-none absolute bottom-8 right-0 hidden size-28 rounded-full bg-[#F15A22]/15 sm:block" />
				<div className="relative mx-auto w-full max-w-md">
					<p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#7D92A3]">
						Account
					</p>
					<h1 className="mt-3 text-4xl font-semibold tracking-tight text-[#171513]">
						Create your account.
					</h1>
					<p className="mt-4 text-base leading-7 text-[#4E6272]">
						We email a confirmation code first. After it matches, you can sign in
						and look around. Connect a Shopify store from Settings when you want
						to work tickets.
					</p>
					<div className="mt-8">
						<SignupForm />
					</div>
					<p className="mt-6 text-sm leading-6 text-[#4E6272]">
						Already have an account?{" "}
						<Link
							href="/login"
							className="font-semibold text-[#171513] underline decoration-[#F15A22] underline-offset-4">
							Sign in
						</Link>
					</p>
				</div>
			</main>
		</SignupShell>
	);
}

function SignupShell({ children }: { children: ReactNode }) {
	return (
		<div className="flex min-h-screen flex-col bg-[#F4F1EA] font-sans text-[#171513]">
			<div className="h-1.5 bg-[linear-gradient(90deg,#171513_0_18%,#FFFCF8_18%_36%,#E23D32_36%_52%,#F15A22_52%_68%,#F0C14A_68%_84%,#7D92A3_84%_100%)]" />
			<header className="border-b border-[#171513]/8 bg-[#F4F1EA]/90 backdrop-blur">
				<div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5">
					<Link href="/" className="flex items-center gap-2">
						<PuffinGraphic className="h-9 w-auto" />
						<span className="text-base font-semibold tracking-tight">Puffin</span>
					</Link>
					<Link
						href="/login"
						className="text-sm font-medium text-[#4E6272] hover:text-[#171513]">
						Sign in
					</Link>
				</div>
			</header>
			{children}
		</div>
	);
}
