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

export function SortIcon({ className }: IconProps) {
	return (
		<svg viewBox="0 0 16 16" fill="none" aria-hidden className={className}>
			<path
				d="M4.5 3.5V12.5M4.5 3.5L2.25 5.75M4.5 3.5L6.75 5.75M11.5 12.5V3.5M11.5 12.5L9.25 10.25M11.5 12.5L13.75 10.25"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		</svg>
	);
}

export function FilterIcon({ className }: IconProps) {
	return (
		<svg viewBox="0 0 16 16" fill="none" aria-hidden className={className}>
			<path
				d="M2.25 3.25H13.75L9.5 8.15V12.25L6.5 13.5V8.15L2.25 3.25Z"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinejoin="round"
			/>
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

export function CustomerIcon({ className }: IconProps) {
	return (
		<svg viewBox="0 0 16 16" fill="none" className={className}>
			<circle cx="8" cy="5.5" r="2.25" stroke="currentColor" strokeWidth="1.4" />
			<path
				d="M3.5 13c.4-2.2 2.1-3.5 4.5-3.5s4.1 1.3 4.5 3.5"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
			/>
		</svg>
	);
}

export function ContextIcon({ className }: IconProps) {
	return (
		<svg viewBox="0 0 16 16" fill="none" className={className}>
			<circle cx="5.75" cy="5.25" r="2" stroke="currentColor" strokeWidth="1.4" />
			<path
				d="M2.25 12.25c.3-1.7 1.6-2.7 3.5-2.7s3.2 1 3.5 2.7"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
			/>
			<path
				d="M11.25 4.75h2.75M11.25 7.25h2.75M11.25 9.75h1.75"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
			/>
		</svg>
	);
}

export function ShopifyLogoIcon({ className }: IconProps) {
	return (
		<svg viewBox="0 0 16 18" fill="none" className={className} aria-hidden>
			<path
				fill="#95bf46"
				d="M13.86 3.72c-.01-.09-.09-.14-.16-.15l-1.45-.11s-.96-.95-1.07-1.06c-.1-.1-.31-.07-.39-.05l-.54.17a3.7 3.7 0 0 0-1.88-1.77c-.03-.1-.11-.17-.2-.17C5.85.58 4.74 3.48 4.4 4.95l-1.62.5c-.5.16-.52.17-.58.65L.02 16.12l10.26 1.92 5.56-1.2S13.87 3.81 13.86 3.72ZM9.7 2.7l-.87.27c0-.06 0-.12 0-.19c0-.57-.08-1.03-.21-1.4.51.07.85.65 1.08 1.32ZM7.98 1.5c.14.36.23.87.23 1.56v.1l-1.79.55C6.77 2.38 7.41 1.74 7.98 1.5Zm-.69-.65c.1 0 .2.03.3.1C6.85 1.3 6.05 2.18 5.71 3.94l-1.42.44C4.7 2.86 5.63.85 7.29.85"
			/>
			<path
				fill="#5e8e3e"
				d="M13.7 3.57l-1.45-.11s-.96-.95-1.07-1.06c-.04-.04-.09-.06-.15-.07L10.25 18l5.56-1.2S13.87 3.81 13.86 3.72c-.01-.09-.09-.14-.16-.15"
			/>
			<path
				fill="#fff"
				d="m8.38 6.47-.69 2.04s-.6-.32-1.34-.32c-1.08 0-1.13.68-1.13.85 0 .93 2.43 1.29 2.43 3.47 0 1.71-1.09 2.82-2.55 2.82-1.76 0-2.66-1.1-2.66-1.1l.47-1.56s.93.8 1.71.8c.51 0 .72-.4.72-.7 0-1.21-1.99-1.27-1.99-3.26 0-1.68 1.2-3.3 3.64-3.3.94 0 1.4.27 1.4.27"
			/>
		</svg>
	);
}
