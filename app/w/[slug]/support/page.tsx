import { notFound } from "next/navigation";
import SupportForm from "@/app/support/nooly-support-form";
import {
	currentBrand,
	runWithWorkspace,
	workspaceBySlug,
} from "@/lib/workspace";

export default async function WorkspaceSupportPage({
	params,
}: {
	params: Promise<{ slug: string }>;
}) {
	const { slug } = await params;
	const workspace = await workspaceBySlug(slug);
	if (!workspace) notFound();
	return runWithWorkspace(workspace.id, async () => {
		const brand = currentBrand() ?? workspace;
		return (
			<SupportForm
				workspaceSlug={brand.slug}
				brandName={brand.formBrand.name}
				ink={brand.formBrand.ink}
				cream={brand.formBrand.cream}
				accent={brand.formBrand.accent}
			/>
		);
	});
}
