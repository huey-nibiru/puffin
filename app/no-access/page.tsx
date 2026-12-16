import { redirect } from "next/navigation";

export default function NoAccessPage() {
	redirect("/login?error=no-access");
}
