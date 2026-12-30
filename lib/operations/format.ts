const KG = 0.45359237;

export { KG };

export function f0(n: number): string {
	return (+n || 0).toLocaleString("en-US", { maximumFractionDigits: 0 });
}

export function f2(n: number): string {
	return (+n || 0).toLocaleString("en-US", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	});
}

export function fq(n: number): string {
	if (n >= 100) return f0(n);
	if (n >= 1) return f2(n);
	return (+n || 0).toLocaleString("en-US", { maximumFractionDigits: 4 });
}

export function money(n: number, digits: number, currency = "USD"): string {
	try {
		return new Intl.NumberFormat("en-US", {
			style: "currency",
			currency: currency || "USD",
			minimumFractionDigits: digits,
			maximumFractionDigits: digits,
		}).format(+n || 0);
	} catch {
		return f2(n);
	}
}

export function usd(n: number, currency = "USD"): string {
	return money(n, 2, currency);
}

export function usd0(n: number, currency = "USD"): string {
	return money(n, 0, currency);
}

export function qtyU(q: number, unit: string): string {
	return `${fq(q)} ${unit}`;
}

export function perU(price: number, unit: string, currency = "USD"): string {
	return `${usd(price, currency)}/${unit}`;
}

export function slug(value: string): string {
	return (
		String(value)
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-|-$/g, "")
			.slice(0, 28) +
		"-" +
		Math.random().toString(36).slice(2, 6)
	);
}

export function parseEmails(value: string): string[] {
	return String(value || "")
		.split(/[,;\s]+/)
		.map((part) => part.trim())
		.filter((part) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(part));
}

export function trackUrl(carrier: string, track: string): string {
	if (!track) return "";
	const encoded = encodeURIComponent(track);
	const urls: Record<string, string> = {
		UPS: `https://www.ups.com/track?tracknum=${encoded}`,
		FedEx: `https://www.fedex.com/fedextrack/?trknbr=${encoded}`,
		USPS: `https://tools.usps.com/go/TrackConfirmAction?tLabels=${encoded}`,
		DHL: `https://www.dhl.com/us-en/home/tracking/tracking-express.html?submit=1&tracking-id=${encoded}`,
	};
	return urls[carrier] || "";
}
