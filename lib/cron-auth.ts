export function isAuthorizedCronRequest(request: Request): boolean {
	const secret = process.env.CRON_SECRET;
	if (!secret) {
		return process.env.NODE_ENV !== "production";
	}

	const headerKey = request.headers.get("x-cron-key");
	if (headerKey && headerKey === secret) {
		return true;
	}

	const authHeader = request.headers.get("authorization");
	if (authHeader === `Bearer ${secret}`) {
		return true;
	}

	return false;
}
