import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

export function registerGetTime(server: McpServer): void {
	server.registerTool(
		"get_time",
		{
			title: "Get the current time",
			description:
				"Return the current date and time in one timezone. Use this when the user asks what time or date it is, in a place or in general.",
			inputSchema: z.object({
				timezone: z
					.string()
					.trim()
					.max(100)
					.optional()
					.describe("IANA timezone name, for example Asia/Karachi. Uses UTC if left out"),
			}),
			outputSchema: z.object({
				timezone: z.string().describe("The timezone used for localTime"),
				localTime: z.string().describe("The date and time in that timezone"),
				utcTime: z.string().describe("The same moment in UTC, in ISO 8601 format"),
			}),
			annotations: { readOnlyHint: true, openWorldHint: false },
		},
		async ({ timezone = "UTC" }) => {
			const now = new Date();

			let localTime: string;
			try {
				localTime = new Intl.DateTimeFormat("en-US", {
					dateStyle: "full",
					timeStyle: "medium",
					timeZone: timezone,
				}).format(now);
			} catch {
				// Intl throws when it doesn't know the timezone. Say how to fix it,
				// so the model can correct the name and call the tool again.
				return {
					content: [
						{
							type: "text",
							text: `"${timezone}" is not a timezone I know. Use an IANA name such as Asia/Karachi or Europe/London, or leave timezone out for UTC.`,
						},
					],
					isError: true,
				};
			}

			return {
				content: [{ type: "text", text: `It is ${localTime} (${timezone}).` }],
				structuredContent: { timezone, localTime, utcTime: now.toISOString() },
			};
		},
	);
}
