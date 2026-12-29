import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { findNotes, formatDay, noteListItemSchema } from "../notes.ts";

export function registerListNotes(server: McpServer): void {
	server.registerTool(
		"list_notes",
		{
			title: "List customer notes",
			description:
				"List saved customer notes, newest first, with each note's ID, customer, dates and the start of its text. Use this when the user asks what notes there are, or to find a note's ID. It does not search inside the text. For one full note, use get_note.",
			inputSchema: z.object({
				customer: z
					.string()
					.trim()
					.min(1)
					.max(100)
					.optional()
					.describe(
						"Show only customers whose name contains this, for example Karachi. Leave out for all customers",
					),
				limit: z
					.number()
					.int()
					.min(1)
					.max(50)
					.default(20)
					.describe("The most notes to return, from 1 to 50"),
			}),
			outputSchema: z.object({
				notes: z.array(noteListItemSchema).describe("The notes, newest first"),
				total: z
					.number()
					.int()
					.describe("How many notes matched, which can be more than were returned"),
			}),
			annotations: {
				readOnlyHint: true,
				destructiveHint: false,
				idempotentHint: true,
				openWorldHint: false,
			},
		},
		async ({ customer, limit }) => {
			const { notes, total } = await findNotes(customer, limit);
			if (total === 0) {
				const text = customer
					? `No notes found for a customer matching "${customer}".`
					: "There are no notes yet.";
				return { content: [{ type: "text", text }], structuredContent: { notes, total } };
			}

			const lines = notes.map((note) => {
				const followUp = note.follow_up_date
					? ` | follow up ${formatDay(note.follow_up_date)}`
					: "";
				return `- ${note.customer} | created ${note.created_at}${followUp} | ID ${note.id}\n  ${note.preview}`;
			});
			const text = [`Showing ${notes.length} of ${total} notes, newest first.`, ...lines].join("\n");
			return { content: [{ type: "text", text }], structuredContent: { notes, total } };
		},
	);
}
