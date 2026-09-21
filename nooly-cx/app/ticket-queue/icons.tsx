type IconProps = { className?: string };

export function SearchIcon({ className }: IconProps) {
	return (
		<svg viewBox="0 0 16 16" fill="none" className={className}>
			<circle cx="7" cy="7" r="5" stroke="currentColor" strokeWidth="1.5" />
			<path d="M14 14L11 11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
		</svg>
	);
}

export function WarningTriangleIcon({ className }: IconProps) {
	return (
		<svg viewBox="0 0 16 16" fill="none" className={className}>
			<path
				d="M8 2.5L14.5 13.5H1.5L8 2.5Z"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinejoin="round"
			/>
			<path d="M8 6.5V9.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
			<circle cx="8" cy="11.5" r="0.75" fill="currentColor" />
		</svg>
	);
}

export function CheckIcon({ className }: IconProps) {
	return (
		<svg viewBox="0 0 16 16" fill="none" className={className}>
			<path
				d="M3.5 8.5L6.5 11.5L12.5 4.5"
				stroke="currentColor"
				strokeWidth="1.6"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		</svg>
	);
}

export function ExternalLinkIcon({ className }: IconProps) {
	return (
		<svg viewBox="0 0 16 16" fill="none" className={className}>
			<path
				d="M6.5 4.5H4.5C3.94772 4.5 3.5 4.94772 3.5 5.5V11.5C3.5 12.0523 3.94772 12.5 4.5 12.5H10.5C11.0523 12.5 11.5 12.0523 11.5 11.5V9.5"
				stroke="currentColor"
				strokeWidth="1.3"
				strokeLinecap="round"
			/>
			<path d="M8.5 3.5H12.5V7.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
			<path d="M12 4L7 9" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
		</svg>
	);
}

export function TruckIcon({ className }: IconProps) {
	return (
		<svg viewBox="0 0 16 16" fill="none" className={className}>
			<path
				d="M1.5 3.5H9.5V11H1.5V3.5Z"
				stroke="currentColor"
				strokeWidth="1.3"
				strokeLinejoin="round"
			/>
			<path
				d="M9.5 6H12.5L14.5 8.2V11H9.5V6Z"
				stroke="currentColor"
				strokeWidth="1.3"
				strokeLinejoin="round"
			/>
			<circle cx="4" cy="11.75" r="1.25" stroke="currentColor" strokeWidth="1.3" />
			<circle cx="12" cy="11.75" r="1.25" stroke="currentColor" strokeWidth="1.3" />
		</svg>
	);
}

export function TagIcon({ className }: IconProps) {
	return (
		<svg viewBox="0 0 16 16" fill="none" className={className}>
			<path
				d="M2.5 8.5V3.5H7.5L13.5 9.5L9.5 13.5L2.5 8.5Z"
				stroke="currentColor"
				strokeWidth="1.3"
				strokeLinejoin="round"
			/>
			<circle cx="5.25" cy="6.25" r="0.75" fill="currentColor" />
		</svg>
	);
}

export function ChevronDownIcon({ className }: IconProps) {
	return (
		<svg viewBox="0 0 16 16" fill="none" className={className}>
			<path d="M4 6L8 10L12 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
		</svg>
	);
}

export function ChevronLeftIcon({ className }: IconProps) {
	return (
		<svg viewBox="0 0 16 16" fill="none" className={className}>
			<path
				d="M10 3.5L5.5 8L10 12.5"
				stroke="currentColor"
				strokeWidth="1.5"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		</svg>
	);
}

export function MenuIcon({ className }: IconProps) {
	return (
		<svg viewBox="0 0 16 16" fill="none" className={className}>
			<path d="M3 4.5H13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
			<path d="M3 8H13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
			<path d="M3 11.5H13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
		</svg>
	);
}

export function CloseIcon({ className }: IconProps) {
	return (
		<svg viewBox="0 0 16 16" fill="none" className={className}>
			<path d="M4 4L12 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
			<path d="M12 4L4 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
		</svg>
	);
}

export function SparkleIcon({ className }: IconProps) {
	return (
		<svg viewBox="0 0 16 16" fill="none" className={className}>
			<path
				d="M8 2L9.2 6.3 13.5 7.5 9.2 8.7 8 13 6.8 8.7 2.5 7.5 6.8 6.3 8 2Z"
				fill="currentColor"
			/>
		</svg>
	);
}

export function SendIcon({ className }: IconProps) {
	return (
		<svg viewBox="0 0 16 16" fill="none" className={className}>
			<path
				d="M2.5 8L13.5 2.5L8.5 13.5L7.5 9L2.5 8Z"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinejoin="round"
			/>
		</svg>
	);
}

export function SunIcon({ className }: IconProps) {
	return (
		<svg viewBox="0 0 16 16" fill="none" className={className}>
			<circle cx="8" cy="8" r="2.4" stroke="currentColor" strokeWidth="1.4" />
			<path
				d="M8 2.5V3.5M8 12.5V13.5M2.5 8H3.5M12.5 8H13.5M3.9 3.9L4.6 4.6M11.4 11.4L12.1 12.1M12.1 3.9L11.4 4.6M4.6 11.4L3.9 12.1"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
			/>
		</svg>
	);
}

export function MoonIcon({ className }: IconProps) {
	return (
		<svg viewBox="0 0 16 16" fill="none" className={className}>
			<path
				d="M13 10.5A5.5 5.5 0 0 1 6.5 4 5.5 5.5 0 1 0 13 10.5Z"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinejoin="round"
			/>
		</svg>
	);
}
