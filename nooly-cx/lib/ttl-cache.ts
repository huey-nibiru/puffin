type CacheEntry<T> = {
	expires: number;
	value: T;
};

/**
 * Short-lived in-process cache with in-flight dedupe. On Vercel this lives
 * for the life of a warm instance, so repeat ticket opens and parallel
 * server actions share one Shopify/Gmail round trip instead of N.
 */
export function createTtlCache<T>(ttlMs: number) {
	const values = new Map<string, CacheEntry<T>>();
	const inflight = new Map<string, Promise<T>>();

	return {
		peek(key: string): T | undefined {
			const hit = values.get(key);
			if (!hit || hit.expires <= Date.now()) return undefined;
			return hit.value;
		},
		set(key: string, value: T) {
			values.set(key, { expires: Date.now() + ttlMs, value });
		},
		async get(key: string, load: () => Promise<T>, options?: { bust?: boolean }) {
			if (!options?.bust) {
				const hit = values.get(key);
				if (hit && hit.expires > Date.now()) return hit.value;
				const pending = inflight.get(key);
				if (pending) return pending;
			} else {
				const pending = inflight.get(key);
				if (pending) return pending;
			}

			const promise = load()
				.then((value) => {
					values.set(key, { expires: Date.now() + ttlMs, value });
					return value;
				})
				.finally(() => {
					inflight.delete(key);
				});
			inflight.set(key, promise);
			return promise;
		},
	};
}
