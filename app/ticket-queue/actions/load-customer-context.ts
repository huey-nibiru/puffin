"use server";

import { auth } from "@/lib/auth";
import { loadCustomerContextView } from "@/lib/customer-context/load";
import {
	emptyCustomerContext,
	type CustomerContextView,
} from "@/lib/customer-context/view";

export type { CustomerContextView };

export async function loadCustomerContext(
	email: string,
): Promise<CustomerContextView> {
	const session = await auth();
	if (!session?.user) return emptyCustomerContext();
	return loadCustomerContextView(email);
}
