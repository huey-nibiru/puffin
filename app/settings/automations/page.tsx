import { listAutomationRules } from "./actions";
import { AutomationsManager } from "./automations-manager";

export const metadata = {
	title: "Automations | Settings",
};

export default async function AutomationsPage() {
	const rules = await listAutomationRules();

	return (
		<div className="mx-auto max-w-4xl space-y-6">
			<div>
				<h1 className="text-2xl font-semibold text-zinc-900">Automations</h1>
				<p className="mt-2 text-sm text-zinc-600">
					Create rules to automatically label, assign, prioritize, or escalate
					tickets based on conditions like message content, labels, or customer
					properties.
				</p>
			</div>

			<AutomationsManager initialRules={rules} />
		</div>
	);
}
