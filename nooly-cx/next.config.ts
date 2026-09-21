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
	experimental: {
		optimizePackageImports: ["lucide-react"],
		serverActions: {
			bodySizeLimit: "20mb",
		},
	},
};

export default nextConfig;
