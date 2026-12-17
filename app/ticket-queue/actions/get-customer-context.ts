"use server";

import { auth } from "@/lib/auth";
import { loadCustomerContext } from "@/lib/customer-context/load";
import type { CustomerContextView } from "../_shared/queue-types";

export async function fetchCustomerContext(
	email: string,
): Promise<CustomerContextView | null> {
	const session = await auth();
	if (!session?.user) return null;
	return loadCustomerContext(email);
}
