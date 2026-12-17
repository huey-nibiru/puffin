export const INBOX_VIEWS = ["all", "tickets", "attachments", "today", "week"] as const;
export type InboxView = (typeof INBOX_VIEWS)[number];

export const INBOX_SORTS = ["newest", "oldest"] as const;
export type InboxSort = (typeof INBOX_SORTS)[number];

/** Which timestamp or rank the ticket list orders by. Direction is InboxSort. */
export const MAIL_SORT_FIELDS = [
	"activity",
	"message",
	"created",
	"priority",
	"pending",
] as const;
export type MailSortField = (typeof MAIL_SORT_FIELDS)[number];

export const MAIL_SORT_FIELD_LABELS: Record<MailSortField, string> = {
	activity: "Last Activity",
	message: "Last Message",
	created: "Created At",
	priority: "Priority",
	pending: "Pending Response",
};

export const MAIL_IGNORE_REASONS = [
	"any",
	"order_confirmation",
	"marketing",
	"spam",
	"vendor",
	"out_of_office",
	"duplicate",
	"other",
] as const;
export type MailIgnoreReason = (typeof MAIL_IGNORE_REASONS)[number];

export const MAIL_PRESENCE = ["any", "yes", "no"] as const;
export type MailPresence = (typeof MAIL_PRESENCE)[number];

/**
 * List filters for the ticket queue. Enumerated ticket and email attributes
 * only — primary keys and foreign keys are not filterable.
 */
export type MailTicketFilter = {
	priority: "any" | "low" | "normal" | "high" | "urgent";
	status: "any" | "open" | "snoozed" | "closed" | "spam" | "trash";
	category:
		| "any"
		| "damaged_item"
		| "refund_request"
		| "wismo"
		| "missing_item"
		| "general_inquiry"
		| "other";
	classification: "any" | ClassificationStatus;
	ignoreReason: MailIgnoreReason;
	attachments: MailPresence;
	order: MailPresence;
};

export const EMPTY_MAIL_TICKET_FILTER: MailTicketFilter = {
	priority: "any",
	status: "any",
	category: "any",
	classification: "any",
	ignoreReason: "any",
	attachments: "any",
	order: "any",
};

export const CLASSIFICATION_STATUSES = [
	"unclassified",
	"processing",
	"ignored",
	"needs_review",
	"linked_to_ticket",
] as const;
export type ClassificationStatus = (typeof CLASSIFICATION_STATUSES)[number];

export type InboxParams = {
	view: InboxView;
	q: string;
	from: string;
	status: ClassificationStatus | "";
	fromDate: string;
	toDate: string;
	sort: InboxSort;
	/** Ticket-queue sort column. The email inbox leaves this unset. */
	sortBy?: MailSortField;
	/** Ticket-queue attribute filter. The email inbox leaves this unset. */
	ticketFilter?: MailTicketFilter;
	page: number;
	thread: string;
};

export type InboxCounts = {
	all: number;
	tickets: number;
	attachments: number;
	today: number;
	week: number;
};

export type ThreadListItem = {
	id: string;
	threadId: string;
	fromName: string | null;
	fromEmail: string;
	subject: string;
	snippet: string;
	receivedAt: string;
	hasAttachments: boolean;
	messageCount: number;
	classificationStatus: ClassificationStatus;
	ticketId: string | null;
};

export type InboxPage = {
	counts: InboxCounts;
	threads: ThreadListItem[];
	total: number;
	page: number;
	pageSize: number;
};

export type EmailAttachment = {
	id: string;
	filename: string;
	contentType: string;
	sizeBytes: number | null;
	url: string | null;
};

export type ThreadMessage = {
	id: string;
	direction: "inbound" | "outbound";
	fromSupport: boolean;
	fromName: string | null;
	fromEmail: string;
	to: { email: string; name: string | null }[];
	cc: { email: string; name: string | null }[];
	bcc: { email: string; name: string | null }[];
	subject: string | null;
	sentAt: string;
	text: string;
	quotedText: string | null;
	html: string | null;
	quotedHtml: string | null;
	hasRemoteImages: boolean;
	attachments: EmailAttachment[];
};

export type EmailThread = {
	threadId: string;
	subject: string;
	ticketId: string | null;
	/** Classification of the latest inbound message. Null when the thread is replies only. */
	classificationStatus: ClassificationStatus | null;
	customerEmail: string | null;
	customerName: string | null;
	truncated: boolean;
	messages: ThreadMessage[];
	/** Queue section when this mail has not been opened as a ticket. */
	queueStatus: "open" | "closed" | "snoozed" | "spam" | "trash" | null;
};

export type CustomerOrderLink = {
	id: string;
	name: string;
	createdAt: string;
	totalLabel: string | null;
	fulfillment: string | null;
	href: string | null;
};

export type CustomerPanel = {
	email: string;
	name: string | null;
	phone: string | null;
	storeHref: string;
	orders: CustomerOrderLink[];
	error: string | null;
};
