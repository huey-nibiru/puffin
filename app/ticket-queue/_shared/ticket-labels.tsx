/**
 * Display auto-generated ticket labels.
 */

type TicketLabelsProps = {
	labels: string[];
	className?: string;
};

export function TicketLabels({ labels, className = "" }: TicketLabelsProps) {
	if (!labels || labels.length === 0) return null;

	return (
		<div className={`flex flex-wrap gap-1.5 ${className}`}>
			{labels.map((label) => (
				<span
					key={label}
					className="inline-flex items-center rounded-md bg-violet-50 px-2 py-0.5 text-[11px] font-medium text-violet-700 ring-1 ring-inset ring-violet-700/10">
					{label}
				</span>
			))}
		</div>
	);
}
