import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "learn-mcp-step-02",
		// Cloudflare reads this date in UTC and rejects a date in the future.
		compatibilityDate: "2026-12-29",
		entrypoint,
		env: {
			// The KV namespace learn-mcp-step-02-notes. The ID is not a secret.
			NOTES: bindings.kv({ id: "b299657d08284a0b9d323d818c76a112" }),
		},
	},
});
