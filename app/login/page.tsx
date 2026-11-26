import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Login from "@/app/auth/login";
import LoginCanvas from "@/app/auth/login-canvas";
import { auth } from "@/lib/auth";

export const metadata: Metadata = {
	title: "Sign in — Puffin",
};

type LoginPageProps = {
	searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function callbackFrom(value: string | string[] | undefined): string {
	const raw = Array.isArray(value) ? value[0] : value;
	if (raw && raw.startsWith("/") && !raw.startsWith("//")) return raw;
	return "/main/";
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
	const session = await auth();

	if (session?.hasAccess) {
		redirect("/main/");
	}

	if (session?.user && !session.hasAccess) {
		return (
			<div className="flex min-h-screen items-center justify-center bg-surface">
				<p className="text-sm font-medium tracking-wide text-foreground">
					ACCESS DENIED
				</p>
			</div>
		);
	}

	const params = await searchParams;

	return (
		<div className="flex min-h-screen flex-col bg-canvas font-sans">
			<main className="flex flex-1 flex-col lg:flex-row">
				<section className="flex flex-1 items-center justify-center px-6 py-14 sm:px-10">
					<div className="w-full max-w-sm">
						<div className="mb-8">
							<h2 className="text-2xl font-bold tracking-tight text-foreground">
								Support desk
							</h2>
							<p className="mt-1 text-sm text-zinc-600">
								Access is by invitation.
							</p>
						</div>

						<Login callbackUrl={callbackFrom(params.callbackUrl)} />

						<p className="mt-8 text-center text-xs leading-5 text-zinc-500">
							Need Access? Ask your team owner.{" "}
						</p>
					</div>
				</section>

				<section className="relative min-h-[500px] flex-1 overflow-hidden">
					<LoginCanvas />
				</section>
			</main>
		</div>
	);
}
