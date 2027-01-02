import { createMcpHandler } from "agents/mcp/server";
import { createServer } from "./server.ts";

// Created once, when the Worker starts. This is safe because the handler holds
// no request data: it calls createServer to build a new server per request.
const handler = createMcpHandler(() => createServer(announceNotesChanged), { route: "/mcp" });

// Tells apps that the list of notes changed. It goes through the handler, because
// the handler holds the open subscriptions/listen streams. The server made for one
// request is gone when that request ends. It reaches only the streams in this copy
// of the Worker. A failed notification must not make a saved note look unsaved.
function announceNotesChanged(): void {
	try {
		handler.notify.resourcesChanged();
	} catch (error) {
		console.error("Could not announce the changed notes:", error);
	}
}

export default {
	fetch(request, env, ctx) {
		return handler(request, env, ctx);
	},
} satisfies ExportedHandler;
