import type { McpServer } from "@modelcontextprotocol/server";
import { toolError, withStorageErrors } from "../errors.ts";
import { formatDay, noteIdInputSchema, noteSchema, readNote } from "../notes.ts";

export function registerGetNote(server: McpServer): void {
	server.registerTool(
		"get_note",
		{
			title: "Get one customer note",
			description:
				"Return one customer note in full, by its ID. Use this when the user wants the whole text or details of a note. If you don't have the ID, use list_notes to find it.",
			inputSchema: noteIdInputSchema,
			outputSchema: noteSchema,
			annotations: {
				readOnlyHint: true,
				destructiveHint: false,
				idempotentHint: true,
				openWorldHint: false,
			},
		},
		({ id }) =>
			withStorageErrors(
				"The notes storage did not answer, so the note could not be read. Try again in a moment.",
				async () => {
					const note = await readNote(id);
					if (!note) {
						return toolError(
							`No note has the ID ${id}. Use list_notes to find the right ID. A note saved in the last minute may not show yet.`,
						);
					}

					const lines = [`Customer: ${note.customer}`];
					if (note.contact_name) lines.push(`Contact: ${note.contact_name}`);
					if (note.tag) lines.push(`Tag: ${note.tag}`);
					if (note.follow_up_date) lines.push(`Follow up: ${formatDay(note.follow_up_date)}`);
					lines.push(`Created: ${note.created_at}`, `ID: ${note.id}`, `Note: ${note.text}`);
					return {
						content: [{ type: "text", text: lines.join("\n") }],
						structuredContent: note,
					};
				},
			),
	);
}
