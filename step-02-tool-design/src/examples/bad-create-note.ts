// A DELIBERATELY BAD EXAMPLE. Do not register it in server.ts.
// It is create_note with a vague name, no description and a loose schema.
// COMPARISON.md explains what goes wrong. The good version is in
// ../tools/create-note.ts.

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { newNoteSchema, strictInput } from "../notes.ts";

export function registerBadCreateNote(server: McpServer): void {
	server.registerTool(
		// Bad: "process" doesn't say what the tool does, and nothing explains it.
		"process",
		{
			inputSchema: strictInput({
				// Bad: optional, so a note can belong to no customer.
				customer: z.string().optional(),
				// Bad: the date of what? There is no description to say.
				date: z.iso.date().optional(),
				// Unchanged from the good version.
				text: newNoteSchema.shape.text,
				contact_name: newNoteSchema.shape.contact_name,
			}),
		},
		// Saves nothing, so registering it by mistake can't harm the real notes.
		async () => ({
			content: [{ type: "text", text: "This is a teaching example. Nothing was saved." }],
		}),
	);
}
