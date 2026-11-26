import type { NextConfig } from "next";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
	turbopack: {
		root: projectRoot,
	},
	outputFileTracingIncludes: {
		"/api/cron/poll-gmail": ["./lib/triage/nooly-response-playbook.txt"],
	},
	async headers() {
		return [
			{
				source: "/:path*",
				headers: [
					{
						key: "Content-Security-Policy",
						value:
							"frame-ancestors https://admin.shopify.com https://*.myshopify.com;",
					},
				],
			},
		];
	},
	experimental: {
		optimizePackageImports: ["lucide-react"],
		// A hovered ticket prefetch stays fresh long enough for the click to
		// reuse it. router.refresh() and server-action revalidation still refetch.
		staleTimes: {
			dynamic: 10,
		},
		serverActions: {
			bodySizeLimit: "20mb",
		},
	},
};

export default nextConfig;
