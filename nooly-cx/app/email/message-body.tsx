"use client";

import { useState } from "react";

type MessageBodyProps = {
	text: string;
	quotedText: string | null;
	html: string | null;
	quotedHtml: string | null;
	hasRemoteImages: boolean;
};

function documentFor(body: string, loadImages: boolean): string {
	const html = loadImages ? body.replace(/data-remote-src="/g, 'src="') : body;
	return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<base target="_blank">
<style>
  :root { color-scheme: light; }
  body {
    margin: 0;
    font: 13px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    color: #18181b;
    word-wrap: break-word;
    overflow-wrap: anywhere;
  }
  img { max-width: 100%; height: auto; }
  a { color: #4f6bed; }
  blockquote {
    margin: 0.5em 0;
    padding-left: 0.75em;
    border-left: 2px solid #e4e4e7;
    color: #52525b;
  }
  pre { white-space: pre-wrap; }
</style>
</head>
<body>${html}</body>
</html>`;
}

function Frame({
	html,
	loadImages,
	title,
}: {
	html: string;
	loadImages: boolean;
	title: string;
}) {
	return (
		<iframe
			title={title}
			sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
			referrerPolicy="no-referrer"
			srcDoc={documentFor(html, loadImages)}
			className="w-full border-0"
			style={{ height: 80 }}
			onLoad={(event) => {
				const frame = event.currentTarget;
				const doc = frame.contentDocument;
				if (!doc) return;
				const resize = () => {
					const height = Math.max(
						doc.documentElement?.scrollHeight ?? 0,
						doc.body?.scrollHeight ?? 0,
					);
					if (height > 0) frame.style.height = `${Math.min(height + 4, 8000)}px`;
				};
				resize();
				// Images / web fonts can change height after the first paint.
				requestAnimationFrame(resize);
				window.setTimeout(resize, 100);
			}}
		/>
	);
}

export function MessageBody({
	text,
	quotedText,
	html,
	quotedHtml,
	hasRemoteImages,
}: MessageBodyProps) {
	const [loadImages, setLoadImages] = useState(false);
	const [showQuoted, setShowQuoted] = useState(false);
	const quoted = html ? quotedHtml : quotedText;
	const hasQuoted = Boolean(quoted);

	return (
		<div className="space-y-2">
			{hasRemoteImages && (
				<button
					type="button"
					onClick={() => setLoadImages((current) => !current)}
					className="rounded-md border border-zinc-200 px-2 py-1 text-[12px] font-medium text-zinc-600 hover:bg-zinc-50">
					{loadImages ? "Hide images" : "Load images"}
				</button>
			)}
			{html ? (
				<Frame html={html} loadImages={loadImages} title="Email message" />
			) : (
				<p className="whitespace-pre-wrap text-[13px] leading-relaxed text-foreground">
					{text || "This message has no body."}
				</p>
			)}
			{hasQuoted && (
				<div>
					<button
						type="button"
						onClick={() => setShowQuoted((current) => !current)}
						className="text-[12px] font-medium text-zinc-500 hover:text-foreground">
						{showQuoted ? "Hide quoted text" : "Show quoted text"}
					</button>
					{showQuoted &&
						(quotedHtml ? (
							<div className="mt-2 border-l border-zinc-200 pl-3">
								<Frame
									html={quotedHtml}
									loadImages={loadImages}
									title="Quoted email text"
								/>
							</div>
						) : (
							<p className="mt-2 whitespace-pre-wrap border-l border-zinc-200 pl-3 text-[13px] leading-relaxed text-zinc-500">
								{quotedText}
							</p>
						))}
				</div>
			)}
		</div>
	);
}
