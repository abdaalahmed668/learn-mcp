import type { McpServer } from "@modelcontextprotocol/server";
import { withStorageErrors } from "../errors.ts";
import { formatDay, newNoteSchema, noteSchema, saveNote } from "../notes.ts";

export function registerCreateNote(server: McpServer, onNotesChanged: () => void): void {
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
		(input) =>
			// A failed save may still have worked, and a second call adds a second
			// note. So this message asks for a check before a new try.
			withStorageErrors(
				"The notes storage did not confirm the save, so the note may not have been saved. Check list_notes for this customer before trying again, so that you don't create the note twice.",
				async () => {
					const note = await saveNote(input);
					onNotesChanged();
					const lines = [`Saved a note for ${note.customer}.`, `ID: ${note.id}`];
					if (note.contact_name) lines.push(`Contact: ${note.contact_name}`);
					if (note.tag) lines.push(`Tag: ${note.tag}`);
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
			),
	);
}
