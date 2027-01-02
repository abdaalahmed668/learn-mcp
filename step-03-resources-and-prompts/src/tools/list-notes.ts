import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { withStorageErrors } from "../errors.ts";
import { findNotes, formatDay, noteListItemSchema, strictInput, tagInput } from "../notes.ts";

const CUSTOMER_ERROR =
	"customer must have 1 to 100 characters. Leave it out to list notes for all customers.";
const TAG_ERROR =
	"tag must be one label of 1 to 30 characters, with only the letters a to z, digits and hyphens, for example late-delivery. Leave it out to list notes with any tag or none.";
const LIMIT_ERROR = "limit must be a whole number from 1 to 50. Leave it out to get up to 20 notes.";

export function registerListNotes(server: McpServer): void {
	server.registerTool(
		"list_notes",
		{
			title: "List customer notes",
			description:
				"List saved customer notes, newest first, with each note's ID, customer, tag, dates and the start of its text. Use this when the user asks what notes there are, or to find a note's ID. It does not search inside the text. For one full note, use get_note.",
			inputSchema: strictInput({
				customer: z
					.string(CUSTOMER_ERROR)
					.trim()
					.min(1, CUSTOMER_ERROR)
					.max(100, CUSTOMER_ERROR)
					.optional()
					.describe(
						"Show only customers whose name contains this, for example Karachi. Leave out for all customers",
					),
				tag: tagInput(TAG_ERROR)
					.optional()
					.describe(
						"Show only notes with exactly this tag, for example late-delivery. Leave out for all notes, with or without a tag",
					),
				limit: z
					.number(LIMIT_ERROR)
					.int(LIMIT_ERROR)
					.min(1, LIMIT_ERROR)
					.max(50, LIMIT_ERROR)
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
		({ customer, tag, limit }) =>
			withStorageErrors(
				"The notes storage did not answer, so the notes could not be listed. Try again in a moment.",
				async () => {
					const { notes, total } = await findNotes({ customer, tag, limit });
					if (total === 0) {
						// An empty list is a normal answer, so this is not an error.
						const forCustomer = customer ? ` for a customer matching "${customer}"` : "";
						const text = tag
							? `No notes found with the tag "${tag}"${forCustomer}. Leave tag out to see all notes and the tags they use. A note saved in the last minute may not show yet.`
							: customer
								? `No notes found for a customer matching "${customer}". Try a shorter part of the name, or leave customer out to see all notes. A note saved in the last minute may not show yet.`
								: "There are no notes yet. A note saved in the last minute may not show yet.";
						return { content: [{ type: "text", text }], structuredContent: { notes, total } };
					}

					const lines = notes.map((note) => {
						const followUp = note.follow_up_date
							? ` | follow up ${formatDay(note.follow_up_date)}`
							: "";
						const tagged = note.tag ? ` | tag ${note.tag}` : "";
						return `- ${note.customer}${tagged} | created ${note.created_at}${followUp} | ID ${note.id}\n  ${note.preview}`;
					});
					const text = [
						`Showing ${notes.length} of ${total} notes, newest first.`,
						...lines,
					].join("\n");
					return { content: [{ type: "text", text }], structuredContent: { notes, total } };
				},
			),
	);
}
