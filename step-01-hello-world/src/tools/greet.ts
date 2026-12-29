import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

export function registerGreet(server: McpServer): void {
	server.registerTool(
		"greet",
		{
			title: "Greet someone",
			description:
				"Return a friendly greeting for one person. Use this when the user asks to greet or say hello to someone by name.",
			inputSchema: z.object({
				name: z
					.string()
					.trim()
					.min(1)
					.max(100)
					.describe("The name of the person to greet, for example Ayesha"),
			}),
			outputSchema: z.object({
				greeting: z.string().describe("The finished greeting"),
			}),
			annotations: { readOnlyHint: true, openWorldHint: false },
		},
		async ({ name }) => {
			const greeting = `Hello, ${name}! Welcome to Stockroom.`;
			return {
				content: [{ type: "text", text: greeting }],
				structuredContent: { greeting },
			};
		},
	);
}
