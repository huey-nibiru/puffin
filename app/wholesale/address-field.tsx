"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import type { AddressHit } from "@/lib/wholesale/geocode";

function setField(form: HTMLFormElement | null, name: string, value: string) {
	const field = form?.elements.namedItem(name);
	if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement) {
		field.value = value;
	}
}

export function AddressField({
	name,
	label,
	defaultValue,
	fillPlace,
}: {
	name: string;
	label: string;
	defaultValue?: string;
	fillPlace?: boolean;
}) {
	const listId = useId();
	const inputRef = useRef<HTMLInputElement | null>(null);
	const [query, setQuery] = useState(defaultValue || "");
	const [dirty, setDirty] = useState(false);
	const [hits, setHits] = useState<AddressHit[]>([]);
	const [open, setOpen] = useState(false);
	const [active, setActive] = useState(0);
	const [status, setStatus] = useState("");

	useEffect(() => {
		setQuery(defaultValue || "");
		setDirty(false);
		setHits([]);
		setOpen(false);
		setStatus("");
	}, [defaultValue]);

	useEffect(() => {
		const q = query.trim();
		if (!dirty || q.length < 3) {
			setHits([]);
			setOpen(false);
			setStatus("");
			return;
		}
		const controller = new AbortController();
		const timer = window.setTimeout(async () => {
			setStatus("Searching…");
			try {
				const res = await fetch(
					`/api/wholesale/geocode?q=${encodeURIComponent(q)}`,
					{ signal: controller.signal },
				);
				const data = (await res.json()) as {
					results?: AddressHit[];
					error?: string;
				};
				if (!res.ok) throw new Error(data.error || "Address search failed.");
				const next = data.results || [];
				setHits(next);
				setActive(0);
				setOpen(true);
				setStatus(next.length ? "" : "No matching addresses.");
			} catch (error) {
				if (controller.signal.aborted) return;
				setHits([]);
				setOpen(false);
				setStatus(error instanceof Error ? error.message : "Address search failed.");
			}
		}, 350);
		return () => {
			controller.abort();
			window.clearTimeout(timer);
		};
	}, [dirty, query]);

	function pick(hit: AddressHit) {
		const form = inputRef.current?.form || null;
		setDirty(false);
		setQuery(hit.address);
		setField(form, name, hit.address);
		if (fillPlace) {
			setField(form, "lat", String(hit.lat));
			setField(form, "lng", String(hit.lng));
			if (hit.area) setField(form, "area", hit.area);
			if (hit.city) setField(form, "city", hit.city);
		} else {
			setField(form, "lat", String(hit.lat));
			setField(form, "lng", String(hit.lng));
		}
		setHits([]);
		setOpen(false);
		setStatus("");
	}

	function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
		if (!open || !hits.length) return;
		if (event.key === "ArrowDown") {
			event.preventDefault();
			setActive((i) => (i + 1) % hits.length);
		} else if (event.key === "ArrowUp") {
			event.preventDefault();
			setActive((i) => (i - 1 + hits.length) % hits.length);
		} else if (event.key === "Enter") {
			event.preventDefault();
			pick(hits[active] || hits[0]);
		} else if (event.key === "Escape") {
			event.preventDefault();
			setOpen(false);
		}
	}

	return (
		<label className="addrfind">
			{label}
			<input
				ref={inputRef}
				name={name}
				value={query}
				autoComplete="off"
				role="combobox"
				aria-expanded={open}
				aria-controls={listId}
				aria-autocomplete="list"
				onChange={(event) => {
					setDirty(true);
					setQuery(event.target.value);
				}}
				onFocus={() => {
					if (hits.length) setOpen(true);
				}}
				onBlur={() => {
					window.setTimeout(() => setOpen(false), 120);
				}}
				onKeyDown={onKeyDown}
			/>
			{status ? <span className="addrstat">{status}</span> : null}
			{open && hits.length ? (
				<ul className="addrhits" id={listId} role="listbox">
					{hits.map((hit, index) => (
						<li key={hit.id} role="option" aria-selected={index === active}>
							<button
								type="button"
								className={index === active ? "on" : ""}
								onMouseDown={(event) => event.preventDefault()}
								onClick={() => pick(hit)}
							>
								<b>{hit.address}</b>
								<span>{hit.label}</span>
							</button>
						</li>
					))}
				</ul>
			) : null}
		</label>
	);
}
