type CacheEntry<T> = {
	expires: number;
	value: T;
};

/**
 * Short-lived in-process cache with in-flight dedupe. On Vercel this lives
 * for the life of a warm instance, so repeat ticket opens and parallel
 * server actions share one Shopify/Gmail round trip instead of N.
 *
 * Expired entries are dropped on write, and the map is capped so a busy
 * instance cannot grow without bound.
 */
export function createTtlCache<T>(ttlMs: number, maxEntries = 250) {
	const values = new Map<string, CacheEntry<T>>();
	const inflight = new Map<string, Promise<T>>();
	const generations = new Map<string, number>();
	let globalGeneration = 0;

	function generation(key: string) {
		return (generations.get(key) ?? 0) + globalGeneration;
	}

	function prune(now: number) {
		if (values.size === 0) return;
		for (const [key, hit] of values) {
			if (hit.expires <= now) values.delete(key);
		}
		while (values.size > maxEntries) {
			const oldest = values.keys().next().value;
			if (oldest === undefined) break;
			values.delete(oldest);
		}
	}

	function touch(key: string, hit: CacheEntry<T>) {
		values.delete(key);
		values.set(key, hit);
	}

	return {
		peek(key: string): T | undefined {
			const hit = values.get(key);
			if (!hit) return undefined;
			if (hit.expires <= Date.now()) {
				values.delete(key);
				return undefined;
			}
			touch(key, hit);
			return hit.value;
		},
		set(key: string, value: T) {
			const now = Date.now();
			prune(now);
			values.set(key, { expires: now + ttlMs, value });
		},
		async get(key: string, load: () => Promise<T>, options?: { bust?: boolean }) {
			const now = Date.now();
			if (!options?.bust) {
				const hit = values.get(key);
				if (hit && hit.expires > now) {
					touch(key, hit);
					return hit.value;
				}
				const pending = inflight.get(key);
				if (pending) return pending;
			} else {
				const pending = inflight.get(key);
				if (pending) return pending;
			}

			const seen = generation(key);
			const promise = load()
				.then((value) => {
					// A drop/clear during the load must not republish a stale snapshot.
					if (generation(key) !== seen) return value;
					prune(Date.now());
					values.set(key, { expires: Date.now() + ttlMs, value });
					return value;
				})
				.finally(() => {
					if (inflight.get(key) === promise) inflight.delete(key);
				});
			inflight.set(key, promise);
			return promise;
		},
		/** Forget one key so the next read misses, including an in-flight load. */
		drop(key: string) {
			values.delete(key);
			inflight.delete(key);
			generations.set(key, (generations.get(key) ?? 0) + 1);
		},
		clear() {
			values.clear();
			inflight.clear();
			generations.clear();
			globalGeneration += 1;
		},
	};
}
