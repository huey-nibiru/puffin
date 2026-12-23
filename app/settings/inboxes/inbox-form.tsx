"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useFieldArray, useForm } from "react-hook-form";
import {
	Check,
	ChevronDown,
	ChevronLeft,
	Loader2,
	Mail,
	Plus,
	Star,
	Store,
	X,
} from "lucide-react";
import type { Weekday } from "@/lib/analytics/business-hours";
import {
	firstName,
	inboxFormSchema,
	RATING_PLACEHOLDERS,
	saveButtonState,
	type InboxFormValues,
	type QueryVariable,
} from "@/lib/inboxes/model";
import type { AgentOption, LabelOption, StoreOption } from "@/lib/inboxes/service";
import { messagePreviewHtml, RichText } from "./rich-text";

const DAY_LABEL: Record<Weekday, string> = {
	sun: "Sunday",
	mon: "Monday",
	tue: "Tuesday",
	wed: "Wednesday",
	thu: "Thursday",
	fri: "Friday",
	sat: "Saturday",
};
const DAY_ORDER: Weekday[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const TIMES = Array.from({ length: 48 }, (_, index) => {
	const hour = Math.floor(index / 2);
	return `${String(hour).padStart(2, "0")}:${index % 2 ? "30" : "00"}`;
});
const VARIABLES: { id: "" | QueryVariable; label: string }[] = [
	{ id: "", label: "Fixed value" },
	{ id: "rating", label: "rating" },
	{ id: "email", label: "email" },
	{ id: "name", label: "name" },
	{ id: "conversation_id", label: "conversation id" },
];

export function InboxForm({
	accountId,
	inboxId,
	emailAddress,
	status,
	agentName,
	canEdit,
	agents,
	labels,
	stores,
	defaults,
}: {
	accountId: string;
	inboxId: string;
	emailAddress: string | null;
	status: "connected" | "incomplete" | "disconnected";
	agentName: string;
	canEdit: boolean;
	agents: AgentOption[];
	labels: LabelOption[];
	stores: StoreOption[];
	defaults: InboxFormValues;
}) {
	const form = useForm<InboxFormValues>({
		resolver: zodResolver(inboxFormSchema),
		defaultValues: defaults,
	});
	const {
		register,
		control,
		handleSubmit,
		watch,
		setValue,
		reset,
		formState: { isDirty, errors },
	} = form;
	const [saving, setSaving] = useState(false);
	const [toast, setToast] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [theme, setTheme] = useState<"light" | "dark">("light");
	// Live preview reads every field. react-hook-form's watch cannot be memoized.
	// eslint-disable-next-line react-hooks/incompatible-library
	const values = watch();
	const button = saveButtonState({ dirty: isDirty && canEdit, saving });
	const positive = useFieldArray({ control, name: "positiveQueryParams" });
	const negative = useFieldArray({ control, name: "negativeQueryParams" });
	const agent = firstName(agentName);
	const zones =
		typeof Intl !== "undefined" && "supportedValuesOf" in Intl
			? Intl.supportedValuesOf("timeZone")
			: ["America/New_York"];

	useEffect(() => {
		if (!isDirty) return;
		const leave = (event: BeforeUnloadEvent) => {
			event.preventDefault();
			event.returnValue = "";
		};
		const click = (event: MouseEvent) => {
			const anchor = (event.target as HTMLElement | null)?.closest("a");
			if (!anchor || anchor.target === "_blank") return;
			const href = anchor.getAttribute("href");
			if (!href || href.startsWith("#")) return;
			if (!window.confirm("You have unsaved changes. Leave without saving?")) {
				event.preventDefault();
				event.stopPropagation();
			}
		};
		window.addEventListener("beforeunload", leave);
		document.addEventListener("click", click, true);
		return () => {
			window.removeEventListener("beforeunload", leave);
			document.removeEventListener("click", click, true);
		};
	}, [isDirty]);

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
				event.preventDefault();
				if (button.disabled) return;
				void handleSubmit(onSubmit)();
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	});

	async function onSubmit(payload: InboxFormValues) {
		setSaving(true);
		setError(null);
		try {
			const response = await fetch(`/api/accounts/${accountId}/inboxes/${inboxId}`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(payload),
			});
			const body = (await response.json()) as { error?: string; inbox?: { form: InboxFormValues } };
			if (!response.ok || !body.inbox) {
				setError(body.error ?? "Could not save the inbox.");
				return;
			}
			reset(body.inbox.form);
			setToast("Inbox updated");
			window.setTimeout(() => setToast(null), 2500);
		} catch {
			setError("Could not save the inbox.");
		} finally {
			setSaving(false);
		}
	}

	async function uploadLogo(file: File | undefined) {
		if (!file) return;
		if (!["image/png", "image/jpeg"].includes(file.type) || file.size > 2 * 1024 * 1024) {
			setError("Logo must be a PNG or JPG up to 2 MB.");
			return;
		}
		const data = new FormData();
		data.set("file", file);
		const response = await fetch(`/api/accounts/${accountId}/inboxes/${inboxId}/csat/logo`, {
			method: "POST",
			body: data,
		});
		const body = (await response.json()) as { url?: string; error?: string };
		if (!response.ok || !body.url) {
			setError(body.error ?? "Could not upload the logo.");
			return;
		}
		setValue("logoUrl", body.url, { shouldDirty: true });
	}

	const words = values.ratingWords.map((word, index) => word || RATING_PLACEHOLDERS[index]);
	const header = values.header.trim() || "How did we do?";
	const starColor = /^#[0-9a-fA-F]{6}$/.test(values.brandColor) ? values.brandColor : "#a1a1aa";

	return (
		<form id="inbox-settings" onSubmit={handleSubmit(onSubmit)} className="pb-16">
			<div className="flex items-start justify-between gap-3">
				<div className="min-w-0">
					<Link href="/settings/inboxes" className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-800">
						<ChevronLeft className="h-3.5 w-3.5" />
						Inboxes
					</Link>
					<div className="mt-2 flex flex-wrap items-center gap-2">
						<h1 className="text-xl font-semibold leading-7 tracking-tight text-foreground">
							{values.name || "Inbox"}
						</h1>
						{status === "connected" ? (
							<span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-surface px-2 py-0.5 text-[11px] font-medium text-zinc-700">
								<span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
								Connected
							</span>
						) : null}
					</div>
				</div>
				<button
					type="submit"
					disabled={button.disabled}
					className="inline-flex items-center gap-2 rounded-full bg-accent px-4 py-1.5 text-sm font-medium text-accent-foreground disabled:opacity-40">
					{button.pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
					Save
				</button>
			</div>
			{error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}

			<section className="mt-5 rounded-lg border border-zinc-200 bg-surface px-4 py-3 shadow-sm">
				<div className="flex items-start justify-between gap-4">
					<div>
						<p className="text-xs font-medium text-foreground">Pause outgoing messages</p>
						<p className="mt-1 max-w-md text-[11px] leading-4 text-zinc-500">
							Replies from this inbox wait in the queue and go out when you turn this off
						</p>
					</div>
					<Controller
						control={control}
						name="outgoingPaused"
						render={({ field }) => (
							<button
								type="button"
								role="switch"
								aria-checked={field.value}
								disabled={!canEdit}
								onClick={() => field.onChange(!field.value)}
								className={`relative h-5 w-9 shrink-0 rounded-full ${field.value ? "bg-accent" : "bg-zinc-300"}`}>
								<span className={`absolute top-0.5 h-4 w-4 rounded-full bg-[#ffffff] transition ${field.value ? "left-4" : "left-0.5"}`} />
							</button>
						)}
					/>
				</div>
			</section>

			<Section title="Copywriting" description="Set heading, tagline and company name">
				<Row label="Inbox name">
					<div className="relative w-56">
						<input {...register("name")} disabled={!canEdit} className={inputClass} />
						<span className="absolute right-1 top-1 grid h-6 w-6 place-items-center text-zinc-400">
							<Mail className="h-3.5 w-3.5" />
						</span>
					</div>
					<Err message={errors.name?.message} />
				</Row>
				<div className="border-t border-zinc-100 px-4 py-3">
					<p className="text-xs font-medium text-foreground">Sender name</p>
					<p className="mt-1 text-[11px] text-zinc-500">
						Choose the sender name customers see in emails from your agents.
					</p>
					<div className="mt-3 grid gap-2 sm:grid-cols-2">
						<SenderCard
							selected={values.senderNameType === "friendly"}
							title="Friendly"
							body="Include agent names in email headers to create personal connections."
							onSelect={() => setValue("senderNameType", "friendly", { shouldDirty: true })}
							disabled={!canEdit}>
							<SenderPreview
								letter={agent.slice(0, 1)}
								primary={<><strong>{agent}</strong> from <strong>{values.name || "Inbox"}</strong></>}
								email={emailAddress}
							/>
						</SenderCard>
						<SenderCard
							selected={values.senderNameType === "professional"}
							title="Professional"
							body="Use only company name for a consistent brand voice."
							onSelect={() => setValue("senderNameType", "professional", { shouldDirty: true })}
							disabled={!canEdit}>
							<SenderPreview
								letter={agent.slice(0, 1)}
								primary={<strong>{values.name || "Inbox"}</strong>}
								email={emailAddress}
							/>
						</SenderCard>
					</div>
				</div>
				<Row
					label="BCC address (optional)"
					help="Every reply sent from this inbox, AI agent replies included, also goes to this address as a blind copy, so your own mailbox keeps a record">
					<input {...register("bccEmail")} disabled={!canEdit} placeholder="records@yourstore.com" className={inputClass} />
					<Err message={errors.bccEmail?.message} />
				</Row>
				<div className="border-t border-zinc-100 px-4 py-3">
					<p className="text-xs font-semibold text-foreground">Additional options</p>
					<CheckRow
						checked={values.addBusinessName}
						disabled={!canEdit}
						label="Add business name"
						onChange={(checked) => setValue("addBusinessName", checked, { shouldDirty: true })}
					/>
				</div>
				<div className="border-t border-zinc-100 px-4 py-3">
					<p className="text-xs font-semibold text-foreground">Signatures</p>
					<CheckRow
						checked={values.agentSignaturesEnabled}
						disabled={!canEdit}
						label="Add agent signatures"
						help="When off, agent replies from this inbox go out without a signature and the signature button is hidden"
						onChange={(checked) => setValue("agentSignaturesEnabled", checked, { shouldDirty: true })}
					/>
					<CheckRow
						checked={values.aiSignatureEnabled}
						disabled={!canEdit}
						label="Add the AI agent signature"
						help="When off, AI agent replies from this inbox go out without a signature"
						onChange={(checked) => setValue("aiSignatureEnabled", checked, { shouldDirty: true })}
					/>
					<label className="mt-3 block text-xs font-medium text-foreground">
						AI agent signature for this inbox (optional)
						<textarea {...register("aiSignature")} disabled={!canEdit} className={`${inputClass} mt-1 min-h-20 w-full resize-y`} />
					</label>
					<p className="mt-1 text-[11px] text-zinc-500">Leave empty to use the signature from the AI agent settings</p>
				</div>
			</Section>

			<Section
				title="Collaborators"
				description="Choose which team members can access this inbox. Only selected agents will see and respond to its messages.">
				<div className="px-4 py-3">
					<p className="text-xs font-medium text-foreground">Agents</p>
					<AgentSelect
						agents={agents}
						value={values.memberIds}
						disabled={!canEdit}
						onChange={(ids) => setValue("memberIds", ids, { shouldDirty: true })}
					/>
					<p className="mt-1 text-[11px] text-zinc-500">
						As an administrator, add yourself as an agent to each inbox you create if you need access to all messages.
					</p>
				</div>
				<div className="border-t border-zinc-100 px-4 py-3">
					<p className="text-xs font-semibold text-foreground">Agent assignment</p>
					<p className="mt-1 text-[11px] text-zinc-500">Automatically route new conversations to your team members.</p>
					<CheckRow
						checked={values.autoAssignment}
						disabled={!canEdit}
						label="Enable auto-assignment"
						help="Distribute new conversations evenly among your team members. By default, only agents who are online are assigned."
						onChange={(checked) => setValue("autoAssignment", checked, { shouldDirty: true })}
					/>
					<CheckRow
						checked={values.reassignReopenedOffline}
						disabled={!canEdit}
						label="Reassign reopened conversations from offline agents"
						help="A conversation that reopens while its agent is offline goes to an online agent when auto-assignment is on. Otherwise it's unassigned so your team can pick it up."
						onChange={(checked) => setValue("reassignReopenedOffline", checked, { shouldDirty: true })}
					/>
				</div>
			</Section>

			<Section
				title="Business hours"
				description="Set your support availability and configure automatic responses for outside business hours">
				<div className="px-4 py-3">
					<CheckRow
						checked={values.businessHoursEnabled}
						disabled={!canEdit}
						label="Enable business availability for this inbox"
						help="Enabling business availability for this inbox will automatically send an autoresponder email to anyone who sends a message outside of business hours. This autoresponse lets senders know when they can expect a reply based on your set availability."
						onChange={(checked) => setValue("businessHoursEnabled", checked, { shouldDirty: true })}
					/>
					{values.businessHoursEnabled ? (
						<div className="mt-3 space-y-2">
							<label className="block text-xs font-medium text-foreground">
								Timezone
								<select {...register("timezone")} disabled={!canEdit} className={`${inputClass} mt-1 w-full`}>
									{zones.map((zone) => (
										<option key={zone} value={zone}>{zone}</option>
									))}
								</select>
							</label>
							{DAY_ORDER.map((day) => (
								<DayRow
									key={day}
									label={DAY_LABEL[day]}
									intervals={values.schedule[day]}
									disabled={!canEdit}
									onChange={(intervals) =>
										setValue(`schedule.${day}`, intervals, { shouldDirty: true })
									}
								/>
							))}
							<label className="block text-xs font-medium text-foreground">
								Outside business hours reply
								<div className="mt-1">
									<RichText
										value={values.outOfHoursMessage}
										disabled={!canEdit}
										onChange={(html) => setValue("outOfHoursMessage", html, { shouldDirty: true })}
									/>
								</div>
							</label>
						</div>
					) : null}
				</div>
			</Section>

			<Section
				title="Duplicate emails"
				description="Choose what happens when a customer writes again about the same matter">
				<div className="px-4 py-3">
					<CheckRow
						checked={values.mergeDuplicateEmails}
						disabled={!canEdit}
						label="Merge duplicate emails automatically"
						help="A new email about the same matter as the customer's open conversation joins that conversation. You can unmerge it at any time."
						onChange={(checked) => setValue("mergeDuplicateEmails", checked, { shouldDirty: true })}
					/>
				</div>
			</Section>

			<Section
				title="Customer satisfaction (CSAT) surveys"
				description="Ask customers to rate their support experience after conversations are resolved">
				<div className="px-4 py-3">
					<CheckRow
						checked={values.csatEnabled}
						disabled={!canEdit}
						label="Enable CSAT"
						onChange={(checked) => setValue("csatEnabled", checked, { shouldDirty: true })}
					/>
				</div>
				<div className={values.csatEnabled ? "" : "pointer-events-none opacity-50"}>
					<Row label="Logo" help="Shown in the CSAT email and survey page. PNG or JPG, up to 2 MB">
						<label className="inline-flex cursor-pointer rounded-md border border-zinc-300 px-2.5 py-1 text-xs font-medium">
							Choose file
							<input type="file" accept="image/png,image/jpeg" className="sr-only" onChange={(event) => void uploadLogo(event.target.files?.[0])} />
						</label>
						{values.logoUrl ? (
							<Image src={values.logoUrl} alt="" width={32} height={32} unoptimized className="mt-2 h-8 w-8 rounded object-cover" />
						) : null}
					</Row>
					<Row label="Brand color" help="Used to tint stars and buttons in the CSAT email and survey page">
						<div className="flex items-center gap-2">
							<input
								type="color"
								value={/^#[0-9a-fA-F]{6}$/.test(values.brandColor) ? values.brandColor : "#000000"}
								onChange={(event) => setValue("brandColor", event.target.value, { shouldDirty: true })}
								className="h-7 w-7 cursor-pointer rounded border border-zinc-200 bg-surface p-0.5"
								aria-label="Brand color"
							/>
							<input {...register("brandColor")} placeholder="#000000" className={`${inputClass} w-28`} />
						</div>
						<Err message={errors.brandColor?.message} />
					</Row>
					<Row label="Header" help="Leave blank to use the default in your account language">
						<input {...register("header")} placeholder="How did we do?" className={inputClass} />
					</Row>
					<div className="border-t border-zinc-100 px-4 py-3">
						<p className="mb-1 text-xs font-medium text-foreground">CSAT message</p>
						<RichText
							value={values.messageHtml}
							onChange={(html) => setValue("messageHtml", html, { shouldDirty: true })}
						/>
					</div>
					<div className="border-t border-zinc-100 px-4 py-3">
						<p className="text-xs font-medium text-foreground">Rating words</p>
						<p className="mt-1 text-[11px] text-zinc-500">Shown with each star. Leave blank to use the default.</p>
						<div className="mt-2 space-y-2">
							{RATING_PLACEHOLDERS.map((placeholder, index) => (
								<label key={placeholder} className="flex items-center gap-2 text-[11px] text-zinc-500">
									<Star className="h-3.5 w-3.5" style={{ color: starColor }} />
									<span className="w-16 shrink-0 whitespace-nowrap">{index + 1} star{index ? "s" : ""}</span>
									<input
										{...register(`ratingWords.${index as 0 | 1 | 2 | 3 | 4}`)}
										placeholder={placeholder}
										className={`${inputClass} w-40`}
									/>
								</label>
							))}
						</div>
					</div>
					<Row label="Sending delay (minutes)">
						<input type="number" min={0} max={10080} {...register("sendingDelayMinutes", { valueAsNumber: true })} className={`${inputClass} w-24`} />
						<Err message={errors.sendingDelayMinutes?.message} />
					</Row>
					<div className="border-t border-zinc-100 px-4 py-3">
						<CheckRow
							checked={values.reviewRoutingEnabled}
							label="Enable review routing"
							help="Send happy customers to public review sites and unhappy ones to a private feedback form, based on their rating"
							onChange={(checked) => setValue("reviewRoutingEnabled", checked, { shouldDirty: true })}
						/>
						<div className={values.reviewRoutingEnabled ? "mt-3 space-y-4" : "pointer-events-none mt-3 space-y-4 opacity-50"}>
							<RedirectFields
								title="Positive rating redirect (4 to 5 stars)"
								required
								placeholder="https://www.trustpilot.com/evaluate/yourstore.com"
								urlRegister={register("positiveRedirectUrl")}
								error={errors.positiveRedirectUrl?.message}
								fields={positive.fields}
								onAdd={() => positive.append({ key: "", value: "", variable: "" })}
								onRemove={positive.remove}
								registerKey={(index) => register(`positiveQueryParams.${index}.key`)}
								registerValue={(index) => register(`positiveQueryParams.${index}.value`)}
								variableName={(index) => `positiveQueryParams.${index}.variable` as const}
								control={control}
							/>
							<RedirectFields
								title="Negative rating redirect (1 to 3 stars)"
								placeholder="https://forms.google.com/your-feedback-form"
								urlRegister={register("negativeRedirectUrl")}
								error={errors.negativeRedirectUrl?.message}
								fields={negative.fields}
								onAdd={() => negative.append({ key: "", value: "", variable: "" })}
								onRemove={negative.remove}
								registerKey={(index) => register(`negativeQueryParams.${index}.key`)}
								registerValue={(index) => register(`negativeQueryParams.${index}.value`)}
								variableName={(index) => `negativeQueryParams.${index}.variable` as const}
								control={control}
							/>
						</div>
					</div>
					<Row
						label="Rating change window (minutes)"
						help="How long customers can pick a different rating after they submit one">
						<input type="number" min={0} max={1440} {...register("ratingChangeWindowMinutes", { valueAsNumber: true })} className={`${inputClass} w-24`} />
						<Err message={errors.ratingChangeWindowMinutes?.message} />
					</Row>
					<div className="border-t border-zinc-100 px-4 py-3">
						<p className="text-xs font-medium text-foreground">Labels that allow a survey (optional)</p>
						<p className="mt-1 text-[11px] text-zinc-500">
							When you pick labels, only conversations with one of them get a survey. The labels are checked when the survey is sent.
						</p>
						<LabelSelect
							labels={labels}
							value={values.allowedLabelIds}
							onChange={(ids) => setValue("allowedLabelIds", ids, { shouldDirty: true })}
						/>
					</div>
					<div className="border-t border-zinc-100 px-4 py-3">
						<label className="text-xs font-medium text-foreground">
							Customers with no survey (optional)
							<textarea {...register("excludedSenders")} placeholder="notifications@example.com" className={`${inputClass} mt-1 min-h-20 w-full`} />
						</label>
						<p className="mt-1 text-[11px] text-zinc-500">
							One email address or domain per line, such as orders@courier.com or courier.com. A domain also covers its subdomains.
						</p>
						<Err message={errors.excludedSenders?.message} />
					</div>
					<div className="border-t border-zinc-100 px-4 py-3">
						<p className="text-xs font-medium text-foreground">Preview</p>
						<div
							className="mt-2 rounded-lg p-4"
							style={{
								backgroundImage: "radial-gradient(#d4d4d8 1px, transparent 1px)",
								backgroundSize: "12px 12px",
								backgroundColor: theme === "dark" ? "#18181b" : "#f4f4f5",
							}}>
							<div className="mb-3 inline-flex rounded-full bg-white/80 p-0.5 text-[11px] text-[#18181b]">
								<button type="button" className={`rounded-full px-2 py-1 ${theme === "light" ? "bg-[#18181b] text-white" : ""}`} onClick={() => setTheme("light")}>☀ Light</button>
								<button type="button" className={`rounded-full px-2 py-1 ${theme === "dark" ? "bg-[#18181b] text-white" : ""}`} onClick={() => setTheme("dark")}>☾ Dark</button>
							</div>
							<div className={`rounded-xl border p-5 ${theme === "dark" ? "border-[#3f3f46] bg-[#18181b] text-[#f4f4f5]" : "border-[#e4e4e7] bg-[#ffffff] text-[#18181b]"}`}>
								{values.logoUrl ? (
									<Image src={values.logoUrl} alt="" width={32} height={32} unoptimized className="mb-3 h-8 w-8 rounded object-cover" />
								) : null}
								<h2 className="text-xl font-semibold">{header}</h2>
								<div
									className="mt-3 text-sm leading-6 [&_.var-chip]:font-mono"
									dangerouslySetInnerHTML={{ __html: messagePreviewHtml(values.messageHtml) }}
								/>
								<div className="mt-4 grid grid-cols-5 gap-2">
									{words.map((word, index) => (
										<div key={RATING_PLACEHOLDERS[index]} className={`rounded-lg px-1 py-2 text-center text-[10px] ${theme === "dark" ? "bg-[#27272a]" : "bg-[#f4f4f5]"}`}>
											<Star className="mx-auto h-4 w-4" style={{ color: starColor }} />
											<span className="mt-1 block">{word}</span>
										</div>
									))}
								</div>
								<p className={`mt-4 text-center text-[11px] ${theme === "dark" ? "text-[#a1a1aa]" : "text-[#71717a]"}`}>
									One tap is all we need
								</p>
							</div>
						</div>
					</div>
				</div>
			</Section>

			<Section title="Store" description="Select the store inbox is associated with">
				<div className="px-4 py-3">
					<p className="text-xs font-medium text-foreground">Store</p>
					<StoreSelect
						stores={stores}
						value={values.storeId}
						disabled={!canEdit}
						onChange={(id) => setValue("storeId", id, { shouldDirty: true })}
					/>
				</div>
			</Section>
			{toast ? (
				<p className="settings-ui fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-accent px-4 py-2 text-sm text-accent-foreground shadow-lg">
					{toast}
				</p>
			) : null}
		</form>
	);
}

const inputClass =
	"rounded-md border border-zinc-300 bg-surface px-2 py-1.5 text-xs text-foreground outline-none focus:ring-1 focus:ring-accent";

function Section({ title, description, children }: { title: string; description: string; children: ReactNode }) {
	return (
		<section className="mt-6">
			<h2 className="text-sm font-semibold text-foreground">{title}</h2>
			<p className="mt-1 text-xs text-zinc-500">{description}</p>
			<div className="mt-3 overflow-hidden rounded-lg border border-zinc-200 bg-surface shadow-sm">{children}</div>
		</section>
	);
}

function Row({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
	return (
		<div className="flex items-start justify-between gap-4 border-t border-zinc-100 px-4 py-3 first:border-t-0">
			<div className="max-w-[55%]">
				<p className="text-xs font-medium text-foreground">{label}</p>
				{help ? <p className="mt-1 text-[11px] leading-4 text-zinc-500">{help}</p> : null}
			</div>
			<div className="shrink-0 text-right">{children}</div>
		</div>
	);
}

function Err({ message }: { message?: string }) {
	if (!message) return null;
	return <p className="mt-1 text-left text-[11px] text-red-600">{message}</p>;
}

function CheckRow({
	checked,
	label,
	help,
	disabled,
	onChange,
}: {
	checked: boolean;
	label: string;
	help?: string;
	disabled?: boolean;
	onChange: (checked: boolean) => void;
}) {
	return (
		<label className={`mt-3 flex items-start gap-2 ${disabled ? "opacity-60" : ""}`}>
			<input type="checkbox" className="sr-only" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
			<span className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border ${checked ? "border-accent bg-accent text-accent-foreground" : "border-zinc-400 bg-surface"}`}>
				{checked ? <Check className="h-2.5 w-2.5" /> : null}
			</span>
			<span>
				<span className="text-xs font-medium text-foreground">{label}</span>
				{help ? <span className="mt-0.5 block text-[11px] leading-4 text-zinc-500">{help}</span> : null}
			</span>
		</label>
	);
}

function SenderCard({
	selected,
	title,
	body,
	onSelect,
	disabled,
	children,
}: {
	selected: boolean;
	title: string;
	body: string;
	onSelect: () => void;
	disabled?: boolean;
	children: ReactNode;
}) {
	return (
		<button
			type="button"
			disabled={disabled}
			onClick={onSelect}
			className={`rounded-lg border p-3 text-left ${selected ? "border-2 border-zinc-900" : "border-zinc-200"}`}>
			<span className="text-xs font-semibold text-foreground">{title}</span>
			<span className="mt-1 block text-[11px] leading-4 text-zinc-500">{body}</span>
			{children}
		</button>
	);
}

function SenderPreview({
	letter,
	primary,
	email,
}: {
	letter: string;
	primary: ReactNode;
	email: string | null;
}) {
	return (
		<span className="mt-3 flex items-center gap-2 rounded-md bg-zinc-50 px-2 py-2">
			<span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#e85aad] text-sm font-semibold text-white">
				{letter.toUpperCase()}
			</span>
			<span className="min-w-0 text-left text-[12px] text-zinc-800">
				<span className="block truncate">{primary}</span>
				<span className="block truncate text-zinc-500">{email || "No email address"}</span>
			</span>
		</span>
	);
}

function AgentSelect({
	agents,
	value,
	disabled,
	onChange,
}: {
	agents: AgentOption[];
	value: string[];
	disabled?: boolean;
	onChange: (ids: string[]) => void;
}) {
	const [open, setOpen] = useState(false);
	const selected = agents.filter((agent) => value.includes(agent.id));
	return (
		<div className="relative mt-2">
			<button type="button" disabled={disabled} onClick={() => setOpen((next) => !next)} className="flex min-h-9 w-full flex-wrap items-center gap-1 rounded-md border border-zinc-300 bg-surface px-2 py-1 text-left">
				{selected.map((agent) => (
					<span key={agent.id} className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-1.5 py-0.5 text-[11px]">
						<span className="grid h-4 w-4 place-items-center rounded-full bg-[#e85aad] text-[9px] font-semibold text-white">
							{agent.name.slice(0, 1).toUpperCase()}
						</span>
						{agent.name}
						<span
							role="button"
							aria-label={`Remove ${agent.name}`}
							className="text-zinc-400"
							onClick={(event) => {
								event.stopPropagation();
								onChange(value.filter((id) => id !== agent.id));
							}}>
							<X className="h-3 w-3" />
						</span>
					</span>
				))}
				<ChevronDown className="ml-auto h-3.5 w-3.5 text-zinc-400" />
			</button>
			{open ? (
				<ul className="absolute z-20 mt-1 max-h-48 w-full overflow-auto rounded-md border border-zinc-200 bg-surface py-1 shadow-lg">
					{agents.map((agent) => {
						const on = value.includes(agent.id);
						return (
							<li key={agent.id}>
								<button
									type="button"
									className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-xs hover:bg-zinc-50"
									onClick={() => onChange(on ? value.filter((id) => id !== agent.id) : [...value, agent.id])}>
									<span className={`grid h-3.5 w-3.5 place-items-center rounded-full border ${on ? "border-accent bg-accent text-accent-foreground" : "border-zinc-300"}`}>
										{on ? <Check className="h-2.5 w-2.5" /> : null}
									</span>
									{agent.name}
								</button>
							</li>
						);
					})}
				</ul>
			) : null}
		</div>
	);
}

function LabelSelect({
	labels,
	value,
	onChange,
}: {
	labels: LabelOption[];
	value: string[];
	onChange: (ids: string[]) => void;
}) {
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState("");
	const visible = labels.filter((label) => label.name.toLowerCase().includes(query.trim().toLowerCase()));
	return (
		<div className="relative mt-2">
			<button type="button" onClick={() => setOpen((next) => !next)} className={`${inputClass} flex w-full items-center justify-between`}>
				<span className="text-zinc-400">{value.length ? `${value.length} selected` : "Select labels"}</span>
				<ChevronDown className="h-3.5 w-3.5" />
			</button>
			{open ? (
				<div className="absolute z-20 mt-1 w-full rounded-md border border-zinc-200 bg-surface p-2 shadow-lg">
					<input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search" className={`${inputClass} mb-2 w-full`} />
					<ul className="max-h-40 overflow-auto">
						{visible.map((label) => {
							const on = value.includes(label.id);
							return (
								<li key={label.id}>
									<label className="flex items-center gap-2 px-1 py-1 text-xs">
										<input
											type="checkbox"
											checked={on}
											onChange={() => onChange(on ? value.filter((id) => id !== label.id) : [...value, label.id])}
										/>
										{label.name}
									</label>
								</li>
							);
						})}
					</ul>
				</div>
			) : null}
		</div>
	);
}

function StoreSelect({
	stores,
	value,
	disabled,
	onChange,
}: {
	stores: StoreOption[];
	value: string;
	disabled?: boolean;
	onChange: (id: string) => void;
}) {
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState("");
	const current = stores.find((store) => store.id === value);
	const visible = stores.filter((store) =>
		`${store.name} ${store.domain}`.toLowerCase().includes(query.trim().toLowerCase()),
	);
	return (
		<div className="relative mt-2">
			<button type="button" disabled={disabled} onClick={() => setOpen((next) => !next)} className={`${inputClass} flex w-56 items-center gap-2`}>
				<Store className="h-3.5 w-3.5 text-zinc-400" />
				<span className={current ? "" : "text-zinc-400"}>{current?.name ?? "Select a store"}</span>
				<ChevronDown className="ml-auto h-3.5 w-3.5 text-zinc-400" />
			</button>
			{open ? (
				<div className="absolute z-20 mt-1 w-64 rounded-md border border-zinc-200 bg-surface p-2 shadow-lg">
					<input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search" className={`${inputClass} mb-2 w-full`} />
					<ul>
						{visible.map((store) => (
							<li key={store.id}>
								<button
									type="button"
									className="flex w-full items-start gap-2 rounded px-1 py-1.5 text-left hover:bg-zinc-50"
									onClick={() => {
										onChange(store.id);
										setOpen(false);
									}}>
									<span className="mt-0.5 w-4">{store.id === value ? <Check className="h-3.5 w-3.5" /> : null}</span>
									<span>
										<span className="block text-xs font-medium">{store.name}</span>
										<span className="block text-[11px] text-zinc-500">{store.domain}</span>
									</span>
								</button>
							</li>
						))}
					</ul>
				</div>
			) : null}
		</div>
	);
}

function DayRow({
	label,
	intervals,
	disabled,
	onChange,
}: {
	label: string;
	intervals: { start: string; end: string }[];
	disabled?: boolean;
	onChange: (intervals: { start: string; end: string }[]) => void;
}) {
	const open = intervals.length > 0;
	return (
		<div className="flex flex-wrap items-center gap-2 text-xs">
			<span className="w-24">{label}</span>
			<button
				type="button"
				role="switch"
				aria-checked={open}
				disabled={disabled}
				onClick={() => onChange(open ? [] : [{ start: "09:00", end: "17:00" }])}
				className={`relative h-5 w-9 rounded-full ${open ? "bg-accent" : "bg-zinc-300"}`}>
				<span className={`absolute top-0.5 h-4 w-4 rounded-full bg-[#ffffff] ${open ? "left-4" : "left-0.5"}`} />
			</button>
			{intervals.map((interval, index) => (
				<span key={`${interval.start}-${index}`} className="flex items-center gap-1">
					<select
						value={interval.start}
						disabled={disabled}
						className={inputClass}
						onChange={(event) => {
							const next = intervals.slice();
							next[index] = { ...interval, start: event.target.value };
							onChange(next);
						}}>
						{TIMES.map((time) => (
							<option key={time} value={time}>{time}</option>
						))}
					</select>
					<select
						value={interval.end}
						disabled={disabled}
						className={inputClass}
						onChange={(event) => {
							const next = intervals.slice();
							next[index] = { ...interval, end: event.target.value };
							onChange(next);
						}}>
						{TIMES.map((time) => (
							<option key={`end-${time}`} value={time}>{time}</option>
						))}
					</select>
				</span>
			))}
			{open ? (
				<button
					type="button"
					disabled={disabled}
					className="text-[11px] font-medium text-zinc-600"
					onClick={() => onChange([...intervals, { start: "13:00", end: "17:00" }])}>
					+ Add interval
				</button>
			) : null}
		</div>
	);
}

function RedirectFields({
	title,
	required,
	placeholder,
	urlRegister,
	error,
	fields,
	onAdd,
	onRemove,
	registerKey,
	registerValue,
	variableName,
	control,
}: {
	title: string;
	required?: boolean;
	placeholder: string;
	urlRegister: ReturnType<ReturnType<typeof useForm<InboxFormValues>>["register"]>;
	error?: string;
	fields: { id: string }[];
	onAdd: () => void;
	onRemove: (index: number) => void;
	registerKey: (index: number) => ReturnType<ReturnType<typeof useForm<InboxFormValues>>["register"]>;
	registerValue: (index: number) => ReturnType<ReturnType<typeof useForm<InboxFormValues>>["register"]>;
	variableName: (index: number) => `positiveQueryParams.${number}.variable` | `negativeQueryParams.${number}.variable`;
	control: ReturnType<typeof useForm<InboxFormValues>>["control"];
}) {
	return (
		<div>
			<p className="text-xs font-medium text-foreground">
				{title}
				{required ? <span className="text-red-500"> *</span> : null}
			</p>
			<input {...urlRegister} placeholder={placeholder} className={`${inputClass} mt-1 w-full`} />
			<Err message={error} />
			<div className="mt-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-[11px] leading-4 text-blue-900">
				<p className="font-medium">How query parameters work</p>
				<p className="mt-1">
					Add any query parameters your review platform supports, with a fixed value or a variable like the rating, email, or name. Check your platform&apos;s documentation to see which parameters it accepts.
				</p>
			</div>
			<div className="mt-2 rounded-md border border-dashed border-zinc-300 p-3">
				<p className="text-[11px] font-medium text-zinc-500">Query parameters</p>
				{fields.length === 0 ? null : (
					<ul className="mt-2 space-y-2">
						{fields.map((field, index) => (
							<li key={field.id} className="flex flex-wrap items-center gap-1">
								<input {...registerKey(index)} placeholder="key" className={`${inputClass} w-24`} />
								<Controller
									control={control}
									name={variableName(index)}
									render={({ field: variable }) => (
										<select {...variable} className={inputClass}>
											{VARIABLES.map((item) => (
												<option key={item.label} value={item.id}>{item.label}</option>
											))}
										</select>
									)}
								/>
								<input {...registerValue(index)} placeholder="value" className={`${inputClass} w-28`} />
								<button type="button" aria-label="Delete parameter" onClick={() => onRemove(index)}>
									<X className="h-3.5 w-3.5" />
								</button>
							</li>
						))}
					</ul>
				)}
				<button type="button" onClick={onAdd} className="mx-auto mt-2 flex items-center gap-1 text-xs font-medium text-zinc-700">
					<Plus className="h-3.5 w-3.5" /> Add parameter
				</button>
			</div>
		</div>
	);
}
