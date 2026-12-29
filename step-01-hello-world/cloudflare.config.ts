import { defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "learn-mcp-step-01",
		// Cloudflare reads this date in UTC and rejects a date in the future.
		compatibilityDate: "2026-12-26",
		entrypoint,
	},
});
