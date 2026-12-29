import { McpServer } from "@modelcontextprotocol/server";
import { registerCreateNote } from "./tools/create-note.ts";
import { registerDeleteNote } from "./tools/delete-note.ts";
import { registerGetNote } from "./tools/get-note.ts";
import { registerListNotes } from "./tools/list-notes.ts";

// The handler calls this once per request. Building a new server each time
// means two requests running at the same moment can never share any state.
export function createServer(): McpServer {
	const server = new McpServer({
		name: "learn-mcp-step-02",
		version: "1.0.0",
	});

	registerListNotes(server);
	registerGetNote(server);
	registerCreateNote(server);
	registerDeleteNote(server);

	return server;
}
