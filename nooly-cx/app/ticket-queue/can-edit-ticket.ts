export function canEditTicket(options: {
	assignedToId: string | null | undefined;
	userId: string | null | undefined;
	role: "admin" | "agent" | null | undefined;
}): boolean {
	if (!options.assignedToId || !options.userId) return false;
	return options.role === "admin" || options.assignedToId === options.userId;
}
