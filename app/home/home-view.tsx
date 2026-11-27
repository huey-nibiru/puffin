import Link from "next/link";
import { DeskFrame, PuffinGraphic } from "@/app/home/graphics";
import { StartForm } from "@/app/home/start-form";

const STEPS = [
	{
		n: "1",
		title: "Install on the shop",
		body: "Installing the app creates the workspace and opens the desk inside Shopify.",
	},
	{
		n: "2",
		title: "Invite the people who answer",
		body: "Agents sign in with Google. Someone who works more than one store switches workspace.",
	},
	{
		n: "3",
		title: "Connect the inbox",
		body: "Use the Gmail address customers already write to. Those messages become tickets.",
	},
	{
		n: "4",
		title: "Write a short playbook",
		body: "Drafts follow it, so replies sound like the brand before anyone hits send.",
	},
];

const CARDS = [
	{
		kicker: "The order",
		title: "Matched to the customer",
		body: "Each ticket carries the person who wrote and the Shopify order that fits the message.",
		swatch: "bg-[#171513]",
	},
	{
		kicker: "The proposal",
		title: "A resolution ready to review",
		body: "Refund, replacement, cancellation, subscription change, tracking, or a plain reply. A shop change runs after an agent confirms it.",
		swatch: "bg-[#F15A22]",
	},
	{
		kicker: "The reply",
		title: "A draft from your playbook",
		body: "The agent edits it and sends from the store mailbox. The customer sees the address they already know.",
		swatch: "bg-[#7D92A3]",
	},
];

export function HomeView() {
	return (
		<div className="min-h-screen bg-[#F4F1EA] font-sans text-[#171513]">
			<div className="h-1.5 bg-[linear-gradient(90deg,#171513_0_18%,#FFFCF8_18%_36%,#E23D32_36%_52%,#F15A22_52%_68%,#F0C14A_68%_84%,#7D92A3_84%_100%)]" />
			<header className="sticky top-0 z-20 border-b border-[#171513]/8 bg-[#F4F1EA]/90 backdrop-blur">
				<div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5">
					<Link href="/" className="flex items-center gap-2">
						<PuffinGraphic className="h-9 w-auto" />
						<span className="text-base font-semibold tracking-tight">
							Puffin
						</span>
					</Link>
					<nav className="hidden items-center gap-6 text-sm text-[#4E6272] sm:flex">
						<a href="#product" className="hover:text-[#171513]">
							Product
						</a>
						<a href="#how" className="hover:text-[#171513]">
							How it works
						</a>
					</nav>
					<div className="flex items-center gap-3">
						<Link
							href="/login"
							className="text-sm font-medium text-[#4E6272] hover:text-[#171513]">
							Sign in
						</Link>
						<a
							href="#start"
							className="rounded-full bg-[#F15A22] px-4 py-2 text-sm font-semibold text-white hover:bg-[#D84315]">
							Start
						</a>
					</div>
				</div>
			</header>

			<main>
				<section className="relative overflow-hidden">
					<div className="pointer-events-none absolute -left-16 top-10 size-56 rounded-full bg-[#E7EEF2]" />
					<div className="pointer-events-none absolute right-0 top-24 hidden size-40 rounded-full bg-[#F0C14A]/30 sm:block" />
					<div className="pointer-events-none absolute bottom-0 left-1/3 hidden size-28 rounded-full bg-[#F15A22]/15 sm:block" />
					<div className="relative mx-auto grid max-w-6xl items-center gap-12 px-5 py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:py-24">
						<div>
							<p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#7D92A3]">
								Support desk for Shopify
							</p>
							<h1 className="mt-3 max-w-xl text-4xl font-semibold tracking-tight text-[#171513] sm:text-5xl sm:leading-[1.08]">
								Customer mail, matched to the order.
							</h1>
							<p className="mt-5 max-w-lg text-base leading-7 text-[#4E6272]">
								Manage your store via the inbox. Match an email to an order, and
								let Puffin propose the resolution.
							</p>
							<div className="mt-8 max-w-lg">
								<StartForm id="start" />
							</div>
						</div>
						<div className="relative pt-44 sm:pt-60">
							<PuffinGraphic className="pointer-events-none absolute left-0 top-0 z-10 h-auto w-28 sm:w-36" />
							<DeskFrame />
						</div>
					</div>
				</section>

				<section
					id="product"
					className="scroll-mt-20 border-t border-[#171513]/8 bg-[#FFFCF8]">
					<div className="mx-auto max-w-6xl px-5 py-16 lg:py-20">
						<h2 className="max-w-lg text-3xl font-semibold tracking-tight">
							What lands on a ticket
						</h2>
						<p className="mt-3 max-w-xl text-[#4E6272]">
							Inbound mail from the shop becomes a queue an agent can claim,
							review, and send.
						</p>
						<div className="mt-10 grid gap-4 md:grid-cols-3">
							{CARDS.map((card) => (
								<article
									key={card.title}
									className="rounded-2xl border border-[#171513]/8 bg-[#F4F1EA] p-5">
									<span
										className={`mb-5 block h-1.5 w-12 rounded-full ${card.swatch}`}
									/>
									<p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#7D92A3]">
										{card.kicker}
									</p>
									<h3 className="mt-2 text-lg font-semibold">{card.title}</h3>
									<p className="mt-2 text-sm leading-6 text-[#4E6272]">
										{card.body}
									</p>
								</article>
							))}
						</div>
					</div>
				</section>

				<section id="how" className="scroll-mt-20">
					<div className="mx-auto max-w-6xl px-5 py-16 lg:py-20">
						<h2 className="text-3xl font-semibold tracking-tight">
							How a store starts
						</h2>
						<ol className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
							{STEPS.map((step) => (
								<li key={step.n}>
									<span className="flex size-9 items-center justify-center rounded-full bg-[#F15A22] text-sm font-semibold text-white">
										{step.n}
									</span>
									<h3 className="mt-4 text-base font-semibold">{step.title}</h3>
									<p className="mt-2 text-sm leading-6 text-[#4E6272]">
										{step.body}
									</p>
								</li>
							))}
						</ol>
					</div>
				</section>

				<section className="border-t border-[#171513]/8 bg-[#E7EEF2]">
					<div className="mx-auto max-w-6xl px-5 py-16 lg:py-20">
						<h2 className="text-3xl font-semibold tracking-tight">
							Around the desk
						</h2>
						<p className="mt-3 max-w-xl text-[#4E6272]">
							Shopify is the shop. Gmail is the inbox. Slack hands a ticket to
							the team. Recharge covers stores that sell subscriptions.
						</p>
						<ul className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
							{["Shopify", "Gmail", "Slack", "Recharge"].map((name) => (
								<li
									key={name}
									className="rounded-2xl border border-[#171513]/8 bg-[#FFFCF8] px-4 py-5 text-center text-sm font-semibold">
									{name}
								</li>
							))}
						</ul>
						<p className="mt-6 max-w-xl text-sm leading-6 text-[#4E6272]">
							Share a contact form on the store, or let the existing inbox flow
							into the queue. Damaged-order alerts from Shopify Flow stay in
							their own list.
						</p>
					</div>
				</section>

				<section className="bg-[#171513] text-[#FFFCF8]">
					<div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 lg:grid-cols-[minmax(0,1fr)_auto] lg:py-20">
						<div>
							<h2 className="text-3xl font-semibold tracking-tight">
								Open the desk on your shop.
							</h2>
							<p className="mt-3 max-w-lg text-sm leading-6 text-white/65">
								Start installs Puffin through Shopify. Agents you invite sign in
								with Google.
							</p>
							<div className="mt-8 max-w-lg">
								<StartForm id="start-close" variant="dark" />
							</div>
						</div>
						<PuffinGraphic className="mx-auto h-auto w-40 lg:w-48" />
					</div>
				</section>
			</main>

			<footer className="border-t border-white/10 bg-[#171513] text-white/55">
				<div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-6 text-sm">
					<span className="flex items-center gap-2 text-white">
						<PuffinGraphic className="h-7 w-auto" />
						Puffin
					</span>
					<Link href="/login" className="hover:text-white">
						Sign in
					</Link>
				</div>
			</footer>
		</div>
	);
}
