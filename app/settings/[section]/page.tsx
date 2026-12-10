import { notFound } from "next/navigation";
import { SETTINGS_PLACEHOLDERS } from "../settings-links";

export default async function SettingsSectionPage({
	params,
}: {
	params: Promise<{ section: string }>;
}) {
	const { section } = await params;
	const title = SETTINGS_PLACEHOLDERS[section];
	if (!title) notFound();

	return (
		<div>
			<h1 className="text-xl font-semibold tracking-tight text-zinc-900">{title}</h1>
			<p className="mt-2 text-sm text-zinc-500">Nothing to configure here yet.</p>
		</div>
	);
}
