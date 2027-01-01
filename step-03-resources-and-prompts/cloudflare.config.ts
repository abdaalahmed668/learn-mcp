import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "learn-mcp-step-03",
		// Cloudflare reads this date in UTC and rejects a date in the future.
		compatibilityDate: "2026-12-31",
		entrypoint,
		env: {
			// The KV namespace learn-mcp-step-03-notes. The ID is not a secret.
			NOTES: bindings.kv({ id: "2c70414d8e78420397f2019d4ec9a786" }),
		},
	},
});
