"use client";

import {
	useEffect,
	useRef,
	useState,
	type CSSProperties,
	type KeyboardEvent as ReactKeyboardEvent,
	type PointerEvent as ReactPointerEvent,
	type ReactNode,
} from "react";
import { ChevronRight } from "lucide-react";
import { useInboxUiOptional } from "@/app/ticket-queue/open-mail/inbox-ui-context";

const WIDTH_KEY = "puffin-email-list-width";
const COLLAPSED_KEY = "puffin-email-list-collapsed";

/** Dragging narrower than the labeled minimum snaps to this rail. */
const COLLAPSED_WIDTH = 40;
/** Narrowest width that still shows the message list. */
const MIN_WIDTH = 280;
/** Widest the list can be dragged. */
const MAX_WIDTH = 640;
const DEFAULT_WIDTH = 352;

function clampWidth(value: number) {
	return Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, value));
}

function readStoredWidth() {
	try {
		const raw = localStorage.getItem(WIDTH_KEY);
		if (raw == null) return DEFAULT_WIDTH;
		const stored = Number(raw);
		if (Number.isFinite(stored)) return clampWidth(stored);
	} catch {
		// Ignore storage access errors (private browsing, etc).
	}
	return DEFAULT_WIDTH;
}

export function InboxListPane({
	threadOpen,
	children,
}: {
	threadOpen: boolean;
	children: ReactNode;
}) {
	const ui = useInboxUiOptional();
	const listLayout = ui?.display.layout === "list";
	const [collapsed, setCollapsed] = useState(false);
	const [width, setWidth] = useState(DEFAULT_WIDTH);
	const [dragWidth, setDragWidth] = useState<number | null>(null);
	const [dragging, setDragging] = useState(false);
	const dragRef = useRef<{ startX: number; startWidth: number } | null>(null);
	const renderedWidth = dragWidth ?? (collapsed ? COLLAPSED_WIDTH : width);
	const showList = dragWidth != null || !collapsed;

	useEffect(() => {
		try {
			setCollapsed(localStorage.getItem(COLLAPSED_KEY) === "true");
			setWidth(readStoredWidth());
		} catch {
			// Ignore storage access errors (private browsing, etc).
		}
	}, []);

	function persistCollapsed(next: boolean) {
		try {
			localStorage.setItem(COLLAPSED_KEY, String(next));
		} catch {
			// Ignore storage access errors (private browsing, etc).
		}
	}

	function persistWidth(next: number) {
		const clamped = clampWidth(next);
		setWidth(clamped);
		try {
			localStorage.setItem(WIDTH_KEY, String(clamped));
		} catch {
			// Ignore storage access errors (private browsing, etc).
		}
		return clamped;
	}

	function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
		event.preventDefault();
		dragRef.current = { startX: event.clientX, startWidth: renderedWidth };
		setDragging(true);
		setDragWidth(renderedWidth);
		try {
			event.currentTarget.setPointerCapture(event.pointerId);
		} catch {
			// Pointer capture is unavailable for this event.
		}
		document.body.style.cursor = "ew-resize";
		document.body.style.userSelect = "none";
	}

	function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
		if (!dragRef.current) return;
		const raw =
			dragRef.current.startWidth + (event.clientX - dragRef.current.startX);
		const next = Math.min(MAX_WIDTH, Math.max(COLLAPSED_WIDTH, raw));
		setDragWidth(next);
	}

	function finishResize(event: ReactPointerEvent<HTMLDivElement>) {
		if (!dragRef.current) return;
		const raw =
			dragRef.current.startWidth + (event.clientX - dragRef.current.startX);
		const next = Math.min(MAX_WIDTH, Math.max(COLLAPSED_WIDTH, raw));
		dragRef.current = null;
		setDragging(false);
		setDragWidth(null);
		if (event.currentTarget.hasPointerCapture(event.pointerId)) {
			event.currentTarget.releasePointerCapture(event.pointerId);
		}
		document.body.style.cursor = "";
		document.body.style.userSelect = "";
		if (next < MIN_WIDTH) {
			setCollapsed(true);
			persistCollapsed(true);
			return;
		}
		setCollapsed(false);
		persistCollapsed(false);
		persistWidth(next);
	}

	function handleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
		if (event.key === "ArrowRight") {
			event.preventDefault();
			setCollapsed(false);
			persistCollapsed(false);
			persistWidth(renderedWidth + 16);
		}
		if (event.key === "ArrowLeft") {
			event.preventDefault();
			const next = renderedWidth - 16;
			if (next < MIN_WIDTH) {
				setCollapsed(true);
				persistCollapsed(true);
				return;
			}
			persistWidth(next);
		}
	}

	function handleDoubleClick() {
		setCollapsed(false);
		persistCollapsed(false);
		persistWidth(DEFAULT_WIDTH);
	}

	if (listLayout && threadOpen) return null;
	if (listLayout) {
		return (
			<div className="relative z-10 h-full w-full bg-transparent">
				<section className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden">{children}</section>
			</div>
		);
	}

	return (
		<div
			style={{ "--inbox-list-width": `${renderedWidth}px` } as CSSProperties}
			className={`relative z-10 h-full bg-transparent max-lg:w-full lg:w-[var(--inbox-list-width)] lg:shrink-0 ${
				dragging ? "" : "lg:transition-[width] lg:duration-200"
			} ${threadOpen ? "hidden lg:block" : "block"}`}>
			<section
				className={`flex h-full min-h-0 min-w-0 flex-col overflow-hidden border-r border-zinc-200 ${
					showList ? "" : "items-center"
				}`}>
				{showList ? (
					children
				) : (
					<button
						type="button"
						aria-label="Show conversations"
						title="Show conversations"
						onClick={() => {
							setCollapsed(false);
							persistCollapsed(false);
						}}
						className="mt-3 inline-flex h-7 w-7 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-200/70">
						<ChevronRight className="h-4 w-4" />
					</button>
				)}
			</section>
			<div
				role="separator"
				aria-orientation="vertical"
				aria-label="Resize conversation list"
				aria-valuemin={COLLAPSED_WIDTH}
				aria-valuemax={MAX_WIDTH}
				aria-valuenow={Math.round(renderedWidth)}
				tabIndex={0}
				onPointerDown={handlePointerDown}
				onPointerMove={handlePointerMove}
				onPointerUp={finishResize}
				onPointerCancel={finishResize}
				onDoubleClick={handleDoubleClick}
				onKeyDown={handleKeyDown}
				title="Drag to resize"
				className={`group absolute inset-y-0 -right-1.5 z-20 hidden w-3 cursor-ew-resize touch-none lg:block ${
					dragging ? "bg-zinc-300/80" : "hover:bg-zinc-300/70"
				}`}>
				<span
					className={`pointer-events-none absolute left-1/2 top-1/2 h-8 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full ${
						dragging ? "bg-zinc-500" : "bg-transparent group-hover:bg-zinc-400"
					}`}
				/>
			</div>
		</div>
	);
}
