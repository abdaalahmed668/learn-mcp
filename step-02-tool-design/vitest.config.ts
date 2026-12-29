import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
	// Runs the tests in Cloudflare's own runtime, using cloudflare.config.ts.
	plugins: [cloudflareTest({ config: true })],
});
