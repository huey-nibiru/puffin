import Image from "next/image";

/** Shown while Shopify admin frames the app and the session token is exchanged. */
export function EmbeddedEntry() {
	return (
		<div className="flex min-h-screen flex-col items-center justify-center bg-[#F4F1EA] px-6 font-sans text-[#171513]">
			<Image src="/puffin.png" alt="" width={408} height={612} className="h-28 w-auto" />
			<h1 className="mt-6 text-2xl font-semibold tracking-tight">Opening your desk</h1>
			<p className="mt-2 max-w-sm text-center text-sm leading-6 text-[#4E6272]">
				Puffin is connecting this shop. Invites, the inbox, and the playbook are set up
				from here, inside Shopify.
			</p>
		</div>
	);
}
