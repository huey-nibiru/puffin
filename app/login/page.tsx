import type { ReactNode } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { CreateDeskForm } from "@/app/auth/create-desk-form";
import Login from "@/app/auth/login";
import { PuffinGraphic } from "@/app/home/graphics";
import { auth } from "@/lib/auth";
import { deskCreationEnabled } from "@/lib/desks";

type LoginPageProps = {
	searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Dev server reports every request as localhost, so a Google callback always returns there. */
function devLocalLoginUrl(host: string | null): string | null {
	if (process.env.NODE_ENV === "production" || !host) return null;
	const hostname = host.split(":")[0];
	if (hostname === "localhost" || hostname === "127.0.0.1") return null;
	const port = host.split(":")[1] || "3000";
	return `http://localhost:${port}/login`;
}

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
			<LoginShell>
				<main className="mx-auto flex max-w-lg flex-1 flex-col justify-center px-5 py-16">
					<p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#7D92A3]">
						Sign in
					</p>
					<h1 className="mt-3 text-3xl font-semibold tracking-tight">
						This account is not on a desk.
					</h1>
					<p className="mt-4 text-base leading-7 text-[#4E6272]">
						Ask a store admin to invite this email from Settings. Store owners
						open the desk by installing Puffin on their shop.
					</p>
					<Link
						href="/"
						className="mt-8 inline-flex h-12 w-fit items-center rounded-full bg-[#F15A22] px-6 text-sm font-semibold text-white hover:bg-[#D84315]">
						Back to Puffin
					</Link>
					{deskCreationEnabled() && (
						<div className="mt-10 border-t border-[#171513]/10 pt-8">
							<p className="text-sm leading-6 text-[#4E6272]">
								In development, you can open an empty desk for this email
								without a Shopify shop.
							</p>
							<div className="mt-4">
								<CreateDeskForm />
							</div>
						</div>
					)}
				</main>
			</LoginShell>
		);
	}

	const params = await searchParams;
	const error = Array.isArray(params.error) ? params.error[0] : params.error;
	const denied = error === "no-access";
	const localLoginUrl = devLocalLoginUrl((await headers()).get("host"));
	const intro = localLoginUrl
		? "Google sign-in has to start on localhost. Continue with Google will open that address. Email and password still work here."
		: denied
			? "That Google account is not on a desk. Sign in with an invited email, or ask a store admin to invite it from Settings."
			: error === "Configuration"
				? "Google sign-in did not finish. Start it again from localhost so the sign-in cookie and the callback stay on the same address."
				: "Access is by invitation. Sign in with the email and password your admin set, or with Google.";

	return (
		<LoginShell>
			<main className="relative flex flex-1 items-center overflow-hidden px-5 py-16">
				<div className="pointer-events-none absolute -left-16 top-8 size-56 rounded-full bg-[#E7EEF2]" />
				<div className="pointer-events-none absolute bottom-8 right-0 hidden size-28 rounded-full bg-[#F15A22]/15 sm:block" />
				<div className="relative mx-auto w-full max-w-md">
					<p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#7D92A3]">
						Agents
					</p>
					<h1 className="mt-3 text-4xl font-semibold tracking-tight text-[#171513]">
						Sign in to the desk.
					</h1>
					<p className="mt-4 text-base leading-7 text-[#4E6272]">{intro}</p>
					<div className="mt-8">
						<Login
							callbackUrl={callbackFrom(params.callbackUrl)}
							localLoginUrl={localLoginUrl}
						/>
					</div>
					<p className="mt-6 text-sm leading-6 text-[#4E6272]">
						Store owners install from the shop.{" "}
						<Link href="/#start" className="font-semibold text-[#171513] underline decoration-[#F15A22] underline-offset-4">
							Start on your store
						</Link>
					</p>
					{deskCreationEnabled() && (
						<div className="mt-8 border-t border-[#171513]/10 pt-8">
							<p className="text-sm font-semibold text-[#171513]">
								Create a desk
							</p>
							<p className="mt-2 text-sm leading-6 text-[#4E6272]">
								Development only. This opens a store with no Shopify shop so
								you can test more than one desk.
							</p>
							<div className="mt-4">
								<CreateDeskForm />
							</div>
						</div>
					)}
				</div>
			</main>
		</LoginShell>
	);
}

function LoginShell({ children }: { children: ReactNode }) {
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
						href="/#start"
						className="rounded-full bg-[#F15A22] px-4 py-2 text-sm font-semibold text-white hover:bg-[#D84315]">
						Start
					</Link>
				</div>
			</header>
			{children}
		</div>
	);
}
