import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { noteIdSchema, noteSchema, readNote, removeNote } from "../notes.ts";

export function registerDeleteNote(server: McpServer): void {
	server.registerTool(
		"delete_note",
		{
			title: "Delete a customer note",
			description:
				"Permanently delete one customer note, by its ID. This cannot be undone. Use this only when the user asks to delete or remove a note. If you don't have the ID, use list_notes to find it.",
			inputSchema: z.object({ id: noteIdSchema }),
			outputSchema: noteSchema.pick({ id: true, customer: true }),
			annotations: {
				readOnlyHint: false,
				destructiveHint: true,
				idempotentHint: true,
				openWorldHint: false,
			},
		},
		async ({ id }) => {
			// KV reports success even for a key that doesn't exist, so look first.
			const note = await readNote(id);
			if (!note) {
				return {
					content: [
						{
							type: "text",
							text: `No note has the ID ${id}, so nothing was deleted. Use list_notes to find the right ID.`,
						},
					],
					isError: true,
				};
			}

			await removeNote(id);
			return {
				content: [{ type: "text", text: `Deleted the note for ${note.customer} (ID ${id}).` }],
				structuredContent: { id, customer: note.customer },
			};
		},
	);
}
