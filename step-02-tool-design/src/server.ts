import { McpServer } from "@modelcontextprotocol/server";
import { registerGetTime } from "./tools/get-time.ts";
import { registerGreet } from "./tools/greet.ts";

// The handler calls this once per request. Building a new server each time
// means two requests running at the same moment can never share any state.
export function createServer(): McpServer {
	const server = new McpServer({
		name: "learn-mcp-step-02",
		version: "1.0.0",
	});

	registerGreet(server);
	registerGetTime(server);

	return server;
}
