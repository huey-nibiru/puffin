import { listAssignmentRules } from "./actions";
import { AssignmentRulesManager } from "./assignment-rules-manager";

export const metadata = {
	title: "Assignment Rules | Settings",
};

export default async function AssignmentRulesPage() {
	const rules = await listAssignmentRules();

	return (
		<div className="mx-auto max-w-4xl space-y-6">
			<div>
				<h1 className="text-2xl font-semibold text-zinc-900">
					Assignment Rules
				</h1>
				<p className="mt-2 text-sm text-zinc-600">
					Configure automatic ticket assignment with round-robin, label-based,
					or least-busy strategies.
				</p>
			</div>

			<AssignmentRulesManager initialRules={rules} />
		</div>
	);
}
