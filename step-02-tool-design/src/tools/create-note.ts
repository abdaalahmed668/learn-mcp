import type { McpServer } from "@modelcontextprotocol/server";
import { formatDay, newNoteSchema, noteSchema, saveNote } from "../notes.ts";

export function registerCreateNote(server: McpServer): void {
	server.registerTool(
		"create_note",
		{
			title: "Create a customer note",
			description:
				"Save a new note about a customer. Use this when the user reports a call, visit or request, or asks to write something down about a customer. Returns the new note's ID. It adds a new note every time and does not change an existing one.",
			inputSchema: newNoteSchema,
			outputSchema: noteSchema,
			annotations: {
				readOnlyHint: false,
				destructiveHint: false,
				idempotentHint: false,
				openWorldHint: false,
			},
		},
		async (input) => {
			const note = await saveNote(input);
			const lines = [`Saved a note for ${note.customer}.`, `ID: ${note.id}`];
			if (note.contact_name) lines.push(`Contact: ${note.contact_name}`);
			lines.push(
				note.follow_up_date
					? `Follow up: ${formatDay(note.follow_up_date)}`
					: "Follow up: no date set",
			);
			return {
				content: [{ type: "text", text: lines.join("\n") }],
				structuredContent: note,
			};
		},
	);
}
