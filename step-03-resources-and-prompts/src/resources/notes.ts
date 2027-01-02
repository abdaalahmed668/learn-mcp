import {
	type McpServer,
	ProtocolError,
	ProtocolErrorCode,
	ResourceNotFoundError,
	ResourceTemplate,
} from "@modelcontextprotocol/server";
import { findNotes, formatDay, type Note, noteIdInputSchema, readNote } from "../notes.ts";

const MAX_LISTED = 50;
const MIME_TYPE = "text/plain";

// A resource has no isError result like a tool has, so a failure is thrown as a
// protocol error. The real error goes to the log, because it can hold internal details.
async function withStorage<T>(work: () => Promise<T>): Promise<T> {
	try {
		return await work();
	} catch (error) {
		console.error("Notes storage failed:", error);
		throw new ProtocolError(
			ProtocolErrorCode.InternalError,
			"The notes storage did not answer. Try again in a moment.",
		);
	}
}

// The text a person attaches to a chat: only what is useful to read there.
function noteText(note: Note): string {
	const lines = [`Customer: ${note.customer}`];
	if (note.contact_name) lines.push(`Contact: ${note.contact_name}`);
	if (note.follow_up_date) lines.push(`Follow up: ${formatDay(note.follow_up_date)}`);
	if (note.tag) lines.push(`Tag: ${note.tag}`);
	lines.push(`Note: ${note.text}`);
	return lines.join("\n");
}

export function registerNoteResources(server: McpServer): void {
	server.registerResource(
		"customer-note",
		new ResourceTemplate("note://{id}", {
			// An older note is not listed, but can still be read by its address.
			list: async () => {
				const { notes } = await withStorage(() => findNotes({ limit: MAX_LISTED }));
				return {
					resources: notes.map((note) => {
						const label = `${note.customer}: ${note.preview}`;
						const details: string[] = [];
						if (note.follow_up_date) details.push(`Follow up: ${formatDay(note.follow_up_date)}`);
						if (note.tag) details.push(`Tag: ${note.tag}`);
						return {
							uri: `note://${note.id}`,
							name: label,
							title: label,
							mimeType: MIME_TYPE,
							...(details.length > 0 ? { description: details.join(". ") } : {}),
						};
					}),
				};
			},
		}),
		{
			title: "Customer note",
			description: "One saved customer note, as plain text",
			mimeType: MIME_TYPE,
		},
		async (uri, { id }) => {
			// Something that isn't a note ID can't be in the storage, so don't ask it.
			const input = noteIdInputSchema.safeParse({ id });
			const note = input.success ? await withStorage(() => readNote(input.data.id)) : null;
			if (!note) {
				throw new ResourceNotFoundError(
					uri.href,
					`No note has the address ${uri.href}. It may have been deleted. List the resources again, or use the list_notes tool, to find the right note. A note saved in the last minute may not show yet.`,
				);
			}
			return { contents: [{ uri: uri.href, mimeType: MIME_TYPE, text: noteText(note) }] };
		},
	);
}
