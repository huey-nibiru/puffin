/**
 * Display detected customer language.
 */

import { getLanguageName } from "@/lib/ai/translation";

type LanguageBadgeProps = {
	languageCode: string | null;
	className?: string;
};

export function LanguageBadge({
	languageCode,
	className = "",
}: LanguageBadgeProps) {
	if (!languageCode || languageCode === "en") return null;

	const languageName = getLanguageName(
		languageCode as Parameters<typeof getLanguageName>[0],
	);

	return (
		<span
			className={`inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 ring-1 ring-inset ring-blue-700/10 ${className}`}
			title={`Customer is writing in ${languageName}`}>
			🌐 {languageName}
		</span>
	);
}
