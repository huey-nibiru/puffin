import type { NextConfig } from "next";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
	// `next dev` only allows HMR from localhost. Opening the app on a hotspot
	// or LAN address otherwise makes the reload socket fail.
	allowedDevOrigins: ["10.*.*.*", "172.*.*.*", "192.168.*.*"],
	turbopack: {
		root: projectRoot,
	},
	outputFileTracingIncludes: {
		"/api/cron/poll-gmail": ["./lib/triage/nooly-response-playbook.txt"],
	},
	async redirects() {
		return [
			{
				source: "/marketing",
				destination: "/metrics/dashboard",
				permanent: false,
			},
			{
				source: "/marketing/:path*",
				destination: "/metrics/dashboard",
				permanent: false,
			},
		];
	},
	async headers() {
		return [
			{
				source: "/:path*",
				headers: [
					{
						key: "Content-Security-Policy",
						value: "frame-ancestors 'none';",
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
