const RECHARGE_API_VERSION = "2021-11";
const RECHARGE_API_BASE = "https://api.rechargeapps.com";

export function isRechargeConfigured(): boolean {
	return Boolean(rechargeAccessToken());
}

function rechargeAccessToken(): string | null {
	return (
		process.env.RECHARGE_API_KEY?.trim() ||
		process.env.RECHARGE_API_TOKEN?.trim() ||
		null
	);
}

function requireApiToken(): string {
	const token = rechargeAccessToken();
	if (!token) {
		throw new Error(
			"RECHARGE_API_KEY must be set to look up or change Recharge subscriptions.",
		);
	}
	return token;
}

type RechargeErrorBody = {
	error?: string;
	errors?: unknown;
};

export async function rechargeRequest<T>(
	path: string,
	options: {
		method?: "GET" | "POST" | "PUT";
		query?: Record<string, string | number | undefined>;
		body?: Record<string, unknown>;
	} = {},
	retriesLeft = 4,
): Promise<T> {
	const token = requireApiToken();
	const url = new URL(path, RECHARGE_API_BASE);
	if (options.query) {
		for (const [key, value] of Object.entries(options.query)) {
			if (value == null || value === "") continue;
			url.searchParams.set(key, String(value));
		}
	}

	const res = await fetch(url, {
		method: options.method ?? "GET",
		headers: {
			Accept: "application/json",
			"Content-Type": "application/json",
			"X-Recharge-Access-Token": token,
			"X-Recharge-Version": RECHARGE_API_VERSION,
		},
		body: options.body ? JSON.stringify(options.body) : undefined,
		signal: AbortSignal.timeout(12_000),
	});

	if (res.status === 429 && retriesLeft > 0) {
		await sleep(retryDelayMs(res, retriesLeft));
		return rechargeRequest<T>(path, options, retriesLeft - 1);
	}

	if (!res.ok) {
		const message = await readErrorMessage(res);
		throw new Error(message);
	}

	if (res.status === 204) {
		return {} as T;
	}

	return (await res.json()) as T;
}

async function readErrorMessage(res: Response): Promise<string> {
	const fallback = `Recharge request failed (${res.status})`;
	try {
		const json = (await res.json()) as RechargeErrorBody;
		const fromErrors = flattenErrors(json.errors);
		const fromError = json.error?.trim();
		return fromErrors || fromError || fallback;
	} catch {
		return fallback;
	}
}

function flattenErrors(errors: unknown): string {
	if (!errors) return "";
	if (typeof errors === "string") return errors.trim();
	if (Array.isArray(errors)) {
		return errors
			.map((item) => (typeof item === "string" ? item : flattenErrors(item)))
			.filter(Boolean)
			.join("; ");
	}
	if (typeof errors === "object") {
		return Object.values(errors as Record<string, unknown>)
			.map((value) => flattenErrors(value))
			.filter(Boolean)
			.join("; ");
	}
	return "";
}

function retryDelayMs(res: Response, retriesLeft: number): number {
	const retryAfter = Number(res.headers.get("retry-after"));
	if (Number.isFinite(retryAfter) && retryAfter > 0) {
		return Math.min(retryAfter * 1000, 5000);
	}
	return Math.min(500 * 2 ** (4 - retriesLeft), 4000);
}

function sleep(ms: number) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}
