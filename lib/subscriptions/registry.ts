/**
 * Phase 5: Subscription provider registry
 * 
 * Central registry for all subscription providers with dynamic provider selection.
 */

import { RechargeProvider } from "./providers/recharge";
import { LoopProvider } from "./providers/loop";
import { SkioProvider } from "./providers/skio";
import { FakeSubscriptionProvider } from "./fake-provider";
import type { ISubscriptionProvider, SubscriptionProvider, Subscription } from "./types";
import { integrationEnvValue } from "@/lib/integration-env";

const providers: Record<SubscriptionProvider, ISubscriptionProvider> = {
	recharge: new RechargeProvider(),
	loop: new LoopProvider(),
	skio: new SkioProvider(),
	appstle: new FakeSubscriptionProvider("appstle"),
	stayai: new FakeSubscriptionProvider("stayai"),
	kaching: new FakeSubscriptionProvider("kaching"),
};

/**
 * Check if we should use fake providers (for testing)
 */
export async function useFakeProviders(): Promise<boolean> {
	const env = process.env.USE_FAKE_SUBSCRIPTIONS || 
	            process.env.USE_FAKE_CHANNELS ||
	            process.env.LLM_PROVIDER;
	return env === "true" || env === "fake";
}

/**
 * Get a specific subscription provider
 */
export async function getSubscriptionProvider(
	provider: SubscriptionProvider,
): Promise<ISubscriptionProvider> {
	if (await useFakeProviders()) {
		return new FakeSubscriptionProvider(provider);
	}
	return providers[provider];
}

/**
 * Get all configured and enabled subscription providers for this workspace
 */
export async function getEnabledProviders(): Promise<ISubscriptionProvider[]> {
	if (await useFakeProviders()) {
		return [
			new FakeSubscriptionProvider("recharge"),
			new FakeSubscriptionProvider("loop"),
			new FakeSubscriptionProvider("skio"),
		];
	}

	const enabled: ISubscriptionProvider[] = [];

	for (const provider of Object.values(providers)) {
		if (await provider.isConfigured()) {
			enabled.push(provider);
		}
	}

	return enabled;
}

/**
 * Find subscriptions across all enabled providers for a customer email
 */
export async function findAllSubscriptions(email: string): Promise<Subscription[]> {
	const enabledProviders = await getEnabledProviders();
	
	const results = await Promise.allSettled(
		enabledProviders.map((provider) => provider.findByEmail(email)),
	);

	const allSubscriptions: Subscription[] = [];
	
	for (const result of results) {
		if (result.status === "fulfilled") {
			allSubscriptions.push(...result.value);
		}
	}

	return allSubscriptions.sort((a, b) => {
		// Sort by status (active first), then by provider, then by title
		const statusRank = (s: string) => (s === "active" ? 0 : 1);
		const byStatus = statusRank(a.status) - statusRank(b.status);
		if (byStatus !== 0) return byStatus;
		
		const byProvider = a.provider.localeCompare(b.provider);
		if (byProvider !== 0) return byProvider;
		
		return a.productTitle.localeCompare(b.productTitle);
	});
}

/**
 * Get a subscription by ID and provider
 */
export async function getSubscription(
	provider: SubscriptionProvider,
	subscriptionId: string,
): Promise<Subscription | null> {
	const providerInstance = await getSubscriptionProvider(provider);
	return providerInstance.getSubscription(subscriptionId);
}

/**
 * Check which actions a provider supports
 */
export async function getProviderCapabilities(
	provider: SubscriptionProvider,
): Promise<{
	cancel: boolean;
	pause: boolean;
	resume: boolean;
	skipNext: boolean;
	delayNext: boolean;
	swapItems: boolean;
	applyDiscount: boolean;
}> {
	const providerInstance = await getSubscriptionProvider(provider);
	
	return {
		cancel: providerInstance.supportsAction("cancel"),
		pause: providerInstance.supportsAction("pause"),
		resume: providerInstance.supportsAction("resume"),
		skipNext: providerInstance.supportsAction("skip_next"),
		delayNext: providerInstance.supportsAction("delay_next"),
		swapItems: providerInstance.supportsAction("swap_items"),
		applyDiscount: providerInstance.supportsAction("apply_discount"),
	};
}
