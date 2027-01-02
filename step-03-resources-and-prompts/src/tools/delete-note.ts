import type { McpServer } from "@modelcontextprotocol/server";
import { toolError, withStorageErrors } from "../errors.ts";
import { noteIdInputSchema, noteSchema, readNote, removeNote } from "../notes.ts";

export function registerDeleteNote(server: McpServer, onNotesChanged: () => void): void {
	server.registerTool(
		"delete_note",
		{
			title: "Delete a customer note",
			description:
				"Permanently delete one customer note, by its ID. This cannot be undone. Use this only when the user asks to delete or remove a note. If you don't have the ID, use list_notes to find it. If more than one note could match, the user should choose which one to delete.",
			inputSchema: noteIdInputSchema,
			outputSchema: noteSchema.pick({ id: true, customer: true }),
			annotations: {
				readOnlyHint: false,
				destructiveHint: true,
				idempotentHint: true,
				openWorldHint: false,
			},
		},
		({ id }) =>
			// Deleting the same ID twice does no harm, so trying again is safe.
			withStorageErrors(
				"The notes storage did not answer, so the note may not have been deleted. Try again in a moment with the same ID.",
				async () => {
					// KV reports success even for a key that doesn't exist, so look first.
					const note = await readNote(id);
					if (!note) {
						return toolError(
							`No note has the ID ${id}, so nothing was deleted. Use list_notes to find the right ID. A note saved in the last minute may not show yet.`,
						);
					}

					await removeNote(id);
					onNotesChanged();
					return {
						content: [{ type: "text", text: `Deleted the note for ${note.customer} (ID ${id}).` }],
						structuredContent: { id, customer: note.customer },
					};
				},
			),
	);
}
