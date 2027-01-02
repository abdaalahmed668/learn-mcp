import { McpServer } from "@modelcontextprotocol/server";
import { registerSummarizeNotes } from "./prompts/summarize-notes.ts";
import { registerNoteResources } from "./resources/notes.ts";
import { registerCreateNote } from "./tools/create-note.ts";
import { registerDeleteNote } from "./tools/delete-note.ts";
import { registerGetNote } from "./tools/get-note.ts";
import { registerListNotes } from "./tools/list-notes.ts";

// The handler calls this once per request. Building a new server each time
// means two requests running at the same moment can never share any state.
export function createServer(onNotesChanged: () => void): McpServer {
	const server = new McpServer(
		{
			name: "learn-mcp-step-03",
			version: "1.0.0",
		},
		{
			// Notes are customer data, so no shared cache may keep them.
			cacheHints: {
				"resources/list": { ttlMs: 0, cacheScope: "private" },
				"resources/read": { ttlMs: 0, cacheScope: "private" },
			},
		},
	);

	registerListNotes(server);
	registerGetNote(server);
	registerCreateNote(server, onNotesChanged);
	registerDeleteNote(server, onNotesChanged);
	registerNoteResources(server);
	registerSummarizeNotes(server);

	return server;
}
