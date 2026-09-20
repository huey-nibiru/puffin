import type { ReactNode } from "react";

type Block =
	| { type: "h1" | "h2" | "h3"; text: string }
	| { type: "p"; text: string }
	| { type: "ul"; items: string[] }
	| { type: "ol"; items: string[] }
	| { type: "table"; headers: string[]; rows: string[][] }
	| { type: "hr" };

function isTableSeparator(line: string): boolean {
	return /^\s*\|?[\s:|-]+\|\s*$/.test(line) || /^[\s|:-]+$/.test(line);
}

function splitTableRow(line: string): string[] {
	return line
		.trim()
		.replace(/^\|/, "")
		.replace(/\|$/, "")
		.split("|")
		.map((cell) => cell.trim());
}

function isBlockStart(line: string): boolean {
	const trimmed = line.trim();
	return (
		trimmed === "---" ||
		trimmed.startsWith("# ") ||
		trimmed.startsWith("## ") ||
		trimmed.startsWith("### ") ||
		trimmed.startsWith("- ") ||
		/^\d+\.\s/.test(trimmed) ||
		trimmed.startsWith("|")
	);
}

function parseBlocks(source: string): Block[] {
	const lines = source.replace(/\r\n/g, "\n").split("\n");
	const blocks: Block[] = [];
	let i = 0;

	while (i < lines.length) {
		const line = lines[i] ?? "";
		const trimmed = line.trim();

		if (trimmed === "") {
			i += 1;
			continue;
		}

		if (trimmed === "---") {
			blocks.push({ type: "hr" });
			i += 1;
			continue;
		}

		if (trimmed.startsWith("### ")) {
			blocks.push({ type: "h3", text: trimmed.slice(4) });
			i += 1;
			continue;
		}
		if (trimmed.startsWith("## ")) {
			blocks.push({ type: "h2", text: trimmed.slice(3) });
			i += 1;
			continue;
		}
		if (trimmed.startsWith("# ")) {
			blocks.push({ type: "h1", text: trimmed.slice(2) });
			i += 1;
			continue;
		}

		if (trimmed.startsWith("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1] ?? "")) {
			const headers = splitTableRow(trimmed);
			i += 2;
			const rows: string[][] = [];
			while (i < lines.length && (lines[i] ?? "").trim().startsWith("|")) {
				rows.push(splitTableRow((lines[i] ?? "").trim()));
				i += 1;
			}
			blocks.push({ type: "table", headers, rows });
			continue;
		}

		if (trimmed.startsWith("- ")) {
			const items: string[] = [];
			while (i < lines.length && (lines[i] ?? "").trim().startsWith("- ")) {
				items.push((lines[i] ?? "").trim().slice(2));
				i += 1;
			}
			blocks.push({ type: "ul", items });
			continue;
		}

		if (/^\d+\.\s/.test(trimmed)) {
			const items: string[] = [];
			while (i < lines.length && /^\d+\.\s/.test((lines[i] ?? "").trim())) {
				items.push((lines[i] ?? "").trim().replace(/^\d+\.\s/, ""));
				i += 1;
			}
			blocks.push({ type: "ol", items });
			continue;
		}

		const parts: string[] = [];
		while (i < lines.length) {
			const current = lines[i] ?? "";
			if (current.trim() === "" || isBlockStart(current)) break;
			parts.push(current.trim());
			i += 1;
		}
		if (parts.length > 0) {
			blocks.push({ type: "p", text: parts.join(" ") });
		}
	}

	return blocks;
}

function renderInline(text: string): ReactNode[] {
	const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
	const nodes: ReactNode[] = [];
	let last = 0;
	let match: RegExpExecArray | null;
	let key = 0;

	while ((match = pattern.exec(text)) !== null) {
		if (match.index > last) {
			nodes.push(text.slice(last, match.index));
		}
		const token = match[0];
		if (token.startsWith("**")) {
			nodes.push(
				<strong key={key} className="font-semibold text-foreground">
					{token.slice(2, -2)}
				</strong>,
			);
		} else if (token.startsWith("`")) {
			nodes.push(
				<code
					key={key}
					className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-[13px] text-zinc-800">
					{token.slice(1, -1)}
				</code>,
			);
		} else {
			const link = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
			if (link) {
				nodes.push(
					<a
						key={key}
						href={link[2]}
						className="font-medium text-foreground underline underline-offset-2 hover:text-zinc-600">
						{link[1]}
					</a>,
				);
			}
		}
		key += 1;
		last = match.index + token.length;
	}

	if (last < text.length) {
		nodes.push(text.slice(last));
	}

	return nodes;
}

export function MarkdownDocument({ source }: { source: string }) {
	const blocks = parseBlocks(source);

	return (
		<article className="max-w-2xl">
			{blocks.map((block, index) => {
				if (block.type === "h1") {
					return (
						<h1
							key={index}
							className="text-2xl font-bold tracking-tight text-foreground">
							{renderInline(block.text)}
						</h1>
					);
				}
				if (block.type === "h2") {
					return (
						<h2
							key={index}
							className="mt-10 text-lg font-semibold tracking-tight text-foreground">
							{renderInline(block.text)}
						</h2>
					);
				}
				if (block.type === "h3") {
					return (
						<h3
							key={index}
							className="mt-6 text-[15px] font-semibold text-foreground">
							{renderInline(block.text)}
						</h3>
					);
				}
				if (block.type === "p") {
					return (
						<p
							key={index}
							className={`${index === 0 ? "mt-0" : "mt-3"} text-sm leading-6 text-zinc-700`}>
							{renderInline(block.text)}
						</p>
					);
				}
				if (block.type === "ul") {
					return (
						<ul
							key={index}
							className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-6 text-zinc-700">
							{block.items.map((item, itemIndex) => (
								<li key={itemIndex}>{renderInline(item)}</li>
							))}
						</ul>
					);
				}
				if (block.type === "ol") {
					return (
						<ol
							key={index}
							className="mt-3 list-decimal space-y-1.5 pl-5 text-sm leading-6 text-zinc-700">
							{block.items.map((item, itemIndex) => (
								<li key={itemIndex}>{renderInline(item)}</li>
							))}
						</ol>
					);
				}
				if (block.type === "table") {
					return (
						<div
							key={index}
							className="mt-4 overflow-hidden rounded-xl border border-zinc-200">
							<table className="w-full text-left text-sm">
								<thead className="bg-zinc-50 text-[11px] font-medium uppercase tracking-wide text-zinc-400">
									<tr>
										{block.headers.map((header) => (
											<th key={header} className="px-4 py-2.5 font-medium">
												{renderInline(header)}
											</th>
										))}
									</tr>
								</thead>
								<tbody className="divide-y divide-zinc-100">
									{block.rows.map((row, rowIndex) => (
										<tr key={rowIndex}>
											{row.map((cell, cellIndex) => (
												<td
													key={cellIndex}
													className="px-4 py-2.5 text-zinc-700">
													{renderInline(cell)}
												</td>
											))}
										</tr>
									))}
								</tbody>
							</table>
						</div>
					);
				}
				return (
					<hr key={index} className="mt-8 border-zinc-200" />
				);
			})}
		</article>
	);
}
