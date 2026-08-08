import Link from "next/link";
import { signOutAction } from "./sign-out-action";

export function NavBar() {
	return (
		<header className="border-b border-zinc-200 bg-[#FAF7EF]">
			<nav className="mx-auto flex h-14 max-w-4xl items-center justify-between px-6 sm:px-10">
				<Link
					href="/main/"
					className="text-sm font-medium text-black transition-colors hover:text-zinc-600">
					Home
				</Link>
				<form action={signOutAction}>
					<button
						type="submit"
						className="text-sm font-medium text-zinc-600 transition-colors hover:text-black">
						Sign out
					</button>
				</form>
			</nav>
		</header>
	);
}
