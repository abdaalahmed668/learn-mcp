import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { formatDay, noteIdSchema, noteSchema, readNote } from "../notes.ts";

export function registerGetNote(server: McpServer): void {
	server.registerTool(
		"get_note",
		{
			title: "Get one customer note",
			description:
				"Return one customer note in full, by its ID. Use this when the user wants the whole text or details of a note. If you don't have the ID, use list_notes to find it.",
			inputSchema: z.object({ id: noteIdSchema }),
			outputSchema: noteSchema,
			annotations: {
				readOnlyHint: true,
				destructiveHint: false,
				idempotentHint: true,
				openWorldHint: false,
			},
		},
		async ({ id }) => {
			const note = await readNote(id);
			if (!note) {
				return {
					content: [
						{ type: "text", text: `No note has the ID ${id}. Use list_notes to find the right ID.` },
					],
					isError: true,
				};
			}

			const lines = [`Customer: ${note.customer}`];
			if (note.contact_name) lines.push(`Contact: ${note.contact_name}`);
			if (note.follow_up_date) lines.push(`Follow up: ${formatDay(note.follow_up_date)}`);
			lines.push(`Created: ${note.created_at}`, `ID: ${note.id}`, `Note: ${note.text}`);
			return {
				content: [{ type: "text", text: lines.join("\n") }],
				structuredContent: note,
			};
		},
	);
}
