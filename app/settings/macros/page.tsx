import { listMacros } from "./actions";
import { MacrosManager } from "./macros-manager";

export const metadata = {
	title: "Macros | Settings",
};

export default async function MacrosPage() {
	const macros = await listMacros();

	return (
		<div className="mx-auto max-w-4xl space-y-6">
			<div>
				<h1 className="text-2xl font-semibold text-zinc-900">Macros</h1>
				<p className="mt-2 text-sm text-zinc-600">
					Create saved reply templates with variables like{" "}
					<code className="rounded bg-zinc-100 px-1 py-0.5 text-xs">
						{"{{name}}"}
					</code>{" "}
					and{" "}
					<code className="rounded bg-zinc-100 px-1 py-0.5 text-xs">
						{"{{order_number}}"}
					</code>
					. Agents can insert these while composing ticket replies.
				</p>
			</div>

			<MacrosManager initialMacros={macros} />
		</div>
	);
}
