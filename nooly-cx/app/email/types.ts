export const INBOX_VIEWS = ["all", "tickets", "attachments", "today", "week"] as const;
export type InboxView = (typeof INBOX_VIEWS)[number];

export const INBOX_SORTS = ["newest", "oldest"] as const;
export type InboxSort = (typeof INBOX_SORTS)[number];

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
	toEmail: string | null;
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
