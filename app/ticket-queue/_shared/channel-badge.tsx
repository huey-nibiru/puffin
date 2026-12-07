type ChannelType = "email" | "livechat" | "whatsapp" | "instagram" | "facebook";

type Props = {
	channel: ChannelType;
	className?: string;
};

const CHANNEL_CONFIG: Record<
	ChannelType,
	{ label: string; icon: string; color: string }
> = {
	email: {
		label: "Email",
		icon: "✉️",
		color: "bg-zinc-100 text-zinc-700 border-zinc-200",
	},
	livechat: {
		label: "Live Chat",
		icon: "💬",
		color: "bg-blue-100 text-blue-700 border-blue-200",
	},
	whatsapp: {
		label: "WhatsApp",
		icon: "📱",
		color: "bg-green-100 text-green-700 border-green-200",
	},
	instagram: {
		label: "Instagram",
		icon: "📸",
		color: "bg-purple-100 text-purple-700 border-purple-200",
	},
	facebook: {
		label: "Facebook",
		icon: "👥",
		color: "bg-blue-100 text-blue-700 border-blue-200",
	},
};

export function ChannelBadge({ channel, className }: Props) {
	const config = CHANNEL_CONFIG[channel] ?? CHANNEL_CONFIG.email;

	return (
		<span
			className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${config.color} ${className ?? ""}`}
		>
			<span>{config.icon}</span>
			<span>{config.label}</span>
		</span>
	);
}
