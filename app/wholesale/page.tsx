import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { WholesaleCrm } from "./crm";

export const dynamic = "force-dynamic";

export default async function WholesalePage() {
	const session = await auth();
	if (!session?.user) redirect("/login");
	return <WholesaleCrm />;
}
