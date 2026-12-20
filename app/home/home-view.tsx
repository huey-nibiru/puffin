import Link from "next/link";
import { DeskFrame, PuffinGraphic } from "@/app/home/graphics";

const STEPS = [
	{
		n: "1",
		title: "Open Puffin from Shopify",
		body: "Install and open the app in Shopify admin. Shopify connects the shop before the desk loads.",
	},
	{
		n: "2",
		title: "Invite the people who answer",
		body: "Agents sign in with email and a password, or with Google. Someone who works more than one desk switches workspace.",
	},
	{
		n: "3",
		title: "Connect the inbox",
		body: "Use the Gmail address customers already write to, and write a short playbook so drafts sound like the brand.",
	},
];

const PREPARES = [
	{
		title: "A draft on the ticket",
		body: "It uses the customer, the matched order, and the store playbook. The agent edits it, then sends from the mailbox the customer already knows.",
	},
	{
		title: "One contact reason",
		body: "Damaged item, refund, missing item, where is my order, a general question, or other. The reason stays on the ticket for the team.",
	},
	{
		title: "A shop change, waiting",
		body: "Refund, replacement, cancellation, subscription change, or tracking. Nothing in Shopify or Recharge runs until an agent confirms it.",
	},
	{
		title: "A handoff when it should leave the queue",
		body: "Escalate assigns the ticket to an admin and emails them the details. A remark records that the note went out.",
	},
];

const CHANNELS = [
	{
		title: "Email",
		body: "Connect the Gmail address customers already write to. Support mail becomes a ticket. Marketing and receipts stay out of the queue.",
	},
	{
		title: "Damaged-order alerts",
		body: "Shopify Flow alerts for a damaged order stay in their own list, so they do not crowd the inbox.",
	},
	{
		title: "Slack",
		body: "Share a ticket into a channel the team already uses. Slack is a handoff, not another inbox.",
	},
];

const DESK = [
	{
		title: "Open",
		body: "Unclaimed tickets. Claim one before writing, so two people are not answering the same customer.",
	},
	{
		title: "My tickets",
		body: "Tickets you have claimed. A new customer reply marks the row until you open it.",
	},
	{
		title: "The thread",
		body: "Customer messages, internal remarks, and the reply box. Remarks never go to the customer.",
	},
	{
		title: "The order beside it",
		body: "Customer profile, matched order, payment, fulfillment, and the proposed action on the same ticket.",
	},
	{
		title: "The store",
		body: "Live customers and products, plus a checkout link when someone needs to order again.",
	},
	{
		title: "Your numbers",
		body: "Closed today, tickets you still hold, handle time, and how often you change the proposed action.",
	},
];

const QUESTIONS = [
	{
		q: "Does a reply send on its own?",
		a: "No. A draft sits on the ticket. An agent edits it and sends it from the store mailbox.",
	},
	{
		q: "Does a refund, replacement, or cancellation run on its own?",
		a: "No. Those shop changes, and a Recharge pause or cancel, run after an agent confirms them.",
	},
	{
		q: "What if a teammate needs to take the ticket?",
		a: "They claim it and see the thread, the order, and the proposal. Escalate sends it to an admin with the ticket details.",
	},
	{
		q: "Can one person work more than one store?",
		a: "Yes. Each desk is its own workspace. They switch workspace. Tickets, mail, and keys stay on that desk.",
	},
	{
		q: "Where do customers write?",
		a: "The Gmail address you connect. Damaged-order alerts from Shopify Flow stay in their own list.",
	},
	{
		q: "Where does the desk open?",
		a: "After you create an account. Connect the Shopify store from settings when you are ready. Agents you invite sign in with email and a password, or with Google.",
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
					<nav className="hidden items-center gap-6 text-sm text-[#4E6272] md:flex">
						<a href="#product" className="hover:text-[#171513]">
							Product
						</a>
						<a href="#channels" className="hover:text-[#171513]">
							Channels
						</a>
						<a href="#desk" className="hover:text-[#171513]">
							Desk
						</a>
						<a href="#how" className="hover:text-[#171513]">
							How it works
						</a>
						<a href="#questions" className="hover:text-[#171513]">
							Questions
						</a>
					</nav>
					<div className="flex items-center gap-3">
						<Link
							href="/login"
							className="text-sm font-medium text-[#4E6272] hover:text-[#171513]">
							Sign in
						</Link>
						<a
							href="/signup"
							target="_top"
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
							<div id="start" className="mt-8 max-w-lg">
								<a
									href="/signup"
									target="_top"
									className="inline-flex h-12 items-center rounded-full bg-[#F15A22] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#D84315]">
									Start
								</a>
								<p className="mt-2 text-xs text-[#4E6272]">
									Create an account. A code confirms the email before it is the admin.
								</p>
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

				<section className="border-t border-[#171513]/8">
					<div className="mx-auto max-w-6xl px-5 py-16 lg:py-20">
						<p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#7D92A3]">
							On every ticket
						</p>
						<h2 className="mt-3 max-w-xl text-3xl font-semibold tracking-tight">
							The reply is prepared. A person sends it.
						</h2>
						<p className="mt-3 max-w-xl text-[#4E6272]">
							Puffin reads the message the way an agent would, then stops.
							The draft and the proposed action wait on the ticket.
						</p>
						<div className="mt-10 grid gap-4 sm:grid-cols-2">
							{PREPARES.map((item) => (
								<article
									key={item.title}
									className="rounded-2xl border border-[#171513]/8 bg-[#FFFCF8] p-5">
									<h3 className="text-lg font-semibold">{item.title}</h3>
									<p className="mt-2 text-sm leading-6 text-[#4E6272]">
										{item.body}
									</p>
								</article>
							))}
						</div>
					</div>
				</section>

				<section
					id="channels"
					className="scroll-mt-20 border-t border-[#171513]/8 bg-[#E7EEF2]">
					<div className="mx-auto max-w-6xl px-5 py-16 lg:py-20">
						<p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#4E6272]">
							Channels
						</p>
						<h2 className="mt-3 max-w-xl text-3xl font-semibold tracking-tight">
							Mail in. The same queue.
						</h2>
						<p className="mt-3 max-w-xl text-[#4E6272]">
							Shopify is the shop. Recharge covers stores that sell
							subscriptions. The messages customers send land here.
						</p>
						<div className="mt-10 grid gap-4 sm:grid-cols-2">
							{CHANNELS.map((item) => (
								<article
									key={item.title}
									className="rounded-2xl border border-[#171513]/8 bg-[#FFFCF8] p-5">
									<h3 className="text-lg font-semibold">{item.title}</h3>
									<p className="mt-2 text-sm leading-6 text-[#4E6272]">
										{item.body}
									</p>
								</article>
							))}
						</div>
					</div>
				</section>

				<section id="desk" className="scroll-mt-20 border-t border-[#171513]/8 bg-[#FFFCF8]">
					<div className="mx-auto max-w-6xl px-5 py-16 lg:py-20">
						<p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#7D92A3]">
							The desk
						</p>
						<h2 className="mt-3 max-w-lg text-3xl font-semibold tracking-tight">
							What an agent works
						</h2>
						<p className="mt-3 max-w-xl text-[#4E6272]">
							Claim a ticket, read the thread, check the order, then send.
						</p>
						<div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
							{DESK.map((item) => (
								<article
									key={item.title}
									className="rounded-2xl border border-[#171513]/8 bg-[#F4F1EA] p-5">
									<h3 className="text-lg font-semibold">{item.title}</h3>
									<p className="mt-2 text-sm leading-6 text-[#4E6272]">
										{item.body}
									</p>
								</article>
							))}
						</div>
					</div>
				</section>

				<section id="how" className="scroll-mt-20">
					<div className="mx-auto max-w-6xl px-5 py-16 lg:py-20">
						<h2 className="text-3xl font-semibold tracking-tight">
							How a desk starts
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

				<section id="questions" className="scroll-mt-20 border-t border-[#171513]/8 bg-[#FFFCF8]">
					<div className="mx-auto max-w-6xl px-5 py-16 lg:py-20">
						<h2 className="text-3xl font-semibold tracking-tight">Questions</h2>
						<div className="mt-8 divide-y divide-[#171513]/8 border-y border-[#171513]/8">
							{QUESTIONS.map((item) => (
								<details key={item.q} className="group py-4">
									<summary className="cursor-pointer list-none text-base font-semibold [&::-webkit-details-marker]:hidden">
										<span className="flex items-center justify-between gap-4">
											{item.q}
											<span className="text-[#7D92A3] group-open:hidden">+</span>
											<span className="hidden text-[#7D92A3] group-open:inline">–</span>
										</span>
									</summary>
									<p className="mt-2 max-w-2xl text-sm leading-6 text-[#4E6272]">
										{item.a}
									</p>
								</details>
							))}
						</div>
					</div>
				</section>

				<section className="bg-[#171513] text-[#FFFCF8]">
					<div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 lg:grid-cols-[minmax(0,1fr)_auto] lg:py-20">
						<div>
							<h2 className="text-3xl font-semibold tracking-tight">
								Open your desk.
							</h2>
							<p className="mt-3 max-w-lg text-sm leading-6 text-white/65">
								Create an account with email and a password. A code confirms that
								email before it is the admin. Connect your Shopify store after you
								are in. Agents you invite sign in with email and a password, or
								with Google.
							</p>
							<div id="start-close" className="mt-8">
								<a
									href="/signup"
									target="_top"
									className="inline-flex h-12 items-center rounded-full bg-[#F15A22] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#D84315]">
									Start
								</a>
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
