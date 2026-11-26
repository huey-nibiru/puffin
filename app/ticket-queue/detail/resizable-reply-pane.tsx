"use client";

import {
	useCallback,
	useEffect,
	useRef,
	useState,
	type KeyboardEvent as ReactKeyboardEvent,
	type PointerEvent as ReactPointerEvent,
	type ReactNode,
} from "react";

const MIN_REPLY_HEIGHT = 180;
const MIN_REPLY_HEIGHT_MOBILE = 140;
/** Leave room for the conversation header and message list. */
const MIN_THREAD_HEIGHT = 220;
const DEFAULT_REPLY_HEIGHT = 300;
const DEFAULT_REPLY_HEIGHT_MOBILE = 180;
const REPLY_HEIGHT_KEY = "puffin-reply-pane-height";
const MOBILE_BREAKPOINT = 1024;

function isMobileViewport() {
	return window.innerWidth < MOBILE_BREAKPOINT;
}

function minReplyHeight() {
	return isMobileViewport() ? MIN_REPLY_HEIGHT_MOBILE : MIN_REPLY_HEIGHT;
}

function defaultReplyHeight() {
	return isMobileViewport()
		? DEFAULT_REPLY_HEIGHT_MOBILE
		: DEFAULT_REPLY_HEIGHT;
}

function clampReplyHeight(height: number, parent: HTMLElement | null) {
	const min = minReplyHeight();
	const max = parent
		? Math.max(min, parent.clientHeight - MIN_THREAD_HEIGHT)
		: Number.POSITIVE_INFINITY;
	return Math.min(max, Math.max(min, height));
}

export function ResizableReplyPane({ children }: { children: ReactNode }) {
	const rootRef = useRef<HTMLDivElement>(null);
	const heightRef = useRef(DEFAULT_REPLY_HEIGHT);
	const dragRef = useRef<{ startY: number; startHeight: number } | null>(null);
	const [height, setHeight] = useState(DEFAULT_REPLY_HEIGHT);
	const [dragging, setDragging] = useState(false);

	const applyHeight = useCallback((next: number) => {
		const clamped = clampReplyHeight(
			next,
			rootRef.current?.parentElement ?? null,
		);
		heightRef.current = clamped;
		setHeight(clamped);
		return clamped;
	}, []);

	useEffect(() => {
		let stored = Number.NaN;
		try {
			stored = Number(window.localStorage.getItem(REPLY_HEIGHT_KEY));
		} catch {
			// Ignore storage access errors (private browsing, etc).
		}
		const initial =
			Number.isFinite(stored) && stored >= minReplyHeight()
				? stored
				: defaultReplyHeight();
		applyHeight(initial);
	}, [applyHeight]);

	useEffect(() => {
		function onResize() {
			applyHeight(heightRef.current);
		}
		window.addEventListener("resize", onResize);
		return () => window.removeEventListener("resize", onResize);
	}, [applyHeight]);

	function persistHeight(value: number) {
		try {
			window.localStorage.setItem(REPLY_HEIGHT_KEY, String(value));
		} catch {
			// Ignore storage access errors (private browsing, etc).
		}
	}

	function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
		event.preventDefault();
		dragRef.current = {
			startY: event.clientY,
			startHeight: heightRef.current,
		};
		setDragging(true);
		try {
			event.currentTarget.setPointerCapture(event.pointerId);
		} catch {
			// Pointer capture is unavailable for this event.
		}
		document.body.style.cursor = "ns-resize";
		document.body.style.userSelect = "none";
	}

	function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
		if (!dragRef.current) return;
		const delta = dragRef.current.startY - event.clientY;
		applyHeight(dragRef.current.startHeight + delta);
	}

	function finishResize(event: ReactPointerEvent<HTMLDivElement>) {
		if (!dragRef.current) return;
		dragRef.current = null;
		setDragging(false);
		if (event.currentTarget.hasPointerCapture(event.pointerId)) {
			event.currentTarget.releasePointerCapture(event.pointerId);
		}
		document.body.style.cursor = "";
		document.body.style.userSelect = "";
		persistHeight(heightRef.current);
	}

	function handleDoubleClick() {
		persistHeight(applyHeight(defaultReplyHeight()));
	}

	function handleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
		if (event.key === "ArrowUp") {
			event.preventDefault();
			persistHeight(applyHeight(heightRef.current + 24));
		}
		if (event.key === "ArrowDown") {
			event.preventDefault();
			persistHeight(applyHeight(heightRef.current - 24));
		}
	}

	return (
		<div ref={rootRef} className="flex shrink-0 flex-col bg-surface">
			<div
				role="separator"
				aria-orientation="horizontal"
				aria-label="Resize reply"
				aria-valuemin={MIN_REPLY_HEIGHT_MOBILE}
				aria-valuenow={Math.round(height)}
				tabIndex={0}
				onPointerDown={handlePointerDown}
				onPointerMove={handlePointerMove}
				onPointerUp={finishResize}
				onPointerCancel={finishResize}
				onDoubleClick={handleDoubleClick}
				onKeyDown={handleKeyDown}
				title="Drag to resize"
				className={`group flex h-3 shrink-0 cursor-ns-resize touch-none items-center justify-center border-t border-zinc-200 ${
					dragging ? "bg-zinc-100" : "hover:bg-zinc-50"
				}`}>
				<span
					className={`h-1 w-10 rounded-full ${
						dragging ? "bg-zinc-500" : "bg-zinc-300 group-hover:bg-zinc-400"
					}`}
				/>
			</div>
			<div className="min-h-0 shrink-0 overflow-hidden" style={{ height }}>
				{children}
			</div>
		</div>
	);
}
