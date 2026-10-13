import { integrationEnvValue } from "@/lib/integration-env";

const RECHARGE_API_VERSION = "2021-11";
const RECHARGE_API_BASE = "https://api.rechargeapps.com";

export async function isRechargeConfigured(): Promise<boolean> {
	return Boolean(await rechargeAccessToken());
}

async function rechargeAccessToken(): Promise<string | null> {
	return (
		(await integrationEnvValue("RECHARGE_API_KEY")) ||
		(await integrationEnvValue("RECHARGE_API_TOKEN"))
	);
}

async function requireApiToken(): Promise<string> {
	const token = await rechargeAccessToken();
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

type RechargeRequestOptions = {
	method?: "GET" | "POST" | "PUT";
	query?: Record<string, string | number | undefined>;
	body?: Record<string, unknown>;
};

export async function rechargeRequest<T>(
	path: string,
	options: RechargeRequestOptions = {},
): Promise<T> {
	return rechargeRequestAttempt<T>(path, options, { rateLimit: 0, gateway: 0 });
}

async function rechargeRequestAttempt<T>(
	path: string,
	options: RechargeRequestOptions,
	attempt: { rateLimit: number; gateway: number },
): Promise<T> {
	const token = await requireApiToken();
	const method = options.method ?? "GET";
	const url = new URL(path, RECHARGE_API_BASE);
	if (options.query) {
		for (const [key, value] of Object.entries(options.query)) {
			if (value == null || value === "") continue;
			url.searchParams.set(key, String(value));
		}
	}

	const res = await fetch(url, {
		method,
		headers: {
			Accept: "application/json",
			"Content-Type": "application/json",
			"X-Recharge-Access-Token": token,
			"X-Recharge-Version": RECHARGE_API_VERSION,
		},
		body: options.body ? JSON.stringify(options.body) : undefined,
		signal: AbortSignal.timeout(12_000),
	});

	// Reads stay on one short retry so a ticket page does not stall while
	// Recharge's gateway is overloaded. Writes get a few more attempts.
	const gatewayRetries = method === "GET" ? 1 : 3;
	if (res.status === 429 && attempt.rateLimit < 4) {
		await sleep(retryDelayMs(res, attempt.rateLimit));
		return rechargeRequestAttempt<T>(path, options, {
			...attempt,
			rateLimit: attempt.rateLimit + 1,
		});
	}
	if (isGatewayOverload(res.status) && attempt.gateway < gatewayRetries) {
		await sleep(retryDelayMs(res, attempt.gateway));
		return rechargeRequestAttempt<T>(path, options, {
			...attempt,
			gateway: attempt.gateway + 1,
		});
	}

	if (!res.ok) {
		const message = await readErrorMessage(res);
		console.error(`[recharge] ${method} ${path} failed (${res.status}): ${message}`);
		throw new Error(message);
	}

	if (res.status === 204) {
		return {} as T;
	}

	return (await res.json()) as T;
}

function isGatewayOverload(status: number): boolean {
	return status === 502 || status === 503 || status === 504;
}

async function readErrorMessage(res: Response): Promise<string> {
	const fallback = `Recharge request failed (${res.status})`;
	const text = await res.text();
	const trimmed = text.trim();
	if (!trimmed) {
		return overloadMessage(res.status) ?? fallback;
	}

	try {
		const json = JSON.parse(trimmed) as RechargeErrorBody;
		const fromErrors = flattenErrors(json.errors);
		const fromError = json.error?.trim();
		return fromErrors || fromError || overloadMessage(res.status) || fallback;
	} catch {
		const plain = trimmed.replace(/\s+/g, " ").slice(0, 180);
		if (plain.startsWith("<")) {
			return overloadMessage(res.status) ?? fallback;
		}
		if (isGatewayOverload(res.status) || /overloaded|overflow/i.test(plain)) {
			return "Recharge is temporarily unavailable. Try again in a moment.";
		}
		return `${fallback}: ${plain}`;
	}
}

function overloadMessage(status: number): string | null {
	if (!isGatewayOverload(status)) return null;
	return "Recharge is temporarily unavailable. Try again in a moment.";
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

function retryDelayMs(res: Response, attempt: number): number {
	const retryAfter = Number(res.headers.get("retry-after"));
	if (Number.isFinite(retryAfter) && retryAfter > 0) {
		return Math.min(retryAfter * 1000, 5000);
	}
	return Math.min(400 * 2 ** attempt, 4000);
}

function sleep(ms: number) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}
