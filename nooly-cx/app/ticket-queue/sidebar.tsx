import { getOpenTicketCount } from "./queries";
import { SidebarClient, type SidebarView } from "./sidebar-client";

export { MobileMenuButton } from "./sidebar-client";

type SidebarProps = {
	activeView?: SidebarView | null;
};

export async function Sidebar({ activeView = "open" }: SidebarProps) {
	const openTicketCount = await getOpenTicketCount();
	return (
		<SidebarClient activeView={activeView} openTicketCount={openTicketCount} />
	);
}
