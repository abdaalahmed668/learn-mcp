import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

const PROTOCOL_VERSION = "2026-07-28";

// Sends one MCP request to the Worker, the way a client would over HTTP.
// There is no session: every request says which protocol version it uses.
function callGreet(id: number, name: string): Promise<Response> {
	return exports.default.fetch("http://localhost/mcp", {
		method: "POST",
		headers: {
			// Real clients send Host automatically; this direct call has to set it.
			Host: "localhost",
			"Content-Type": "application/json",
			Accept: "application/json, text/event-stream",
			"MCP-Protocol-Version": PROTOCOL_VERSION,
			"Mcp-Method": "tools/call",
			"Mcp-Name": "greet",
		},
		body: JSON.stringify({
			jsonrpc: "2.0",
			id,
			method: "tools/call",
			params: {
				name: "greet",
				arguments: { name },
				_meta: {
					"io.modelcontextprotocol/protocolVersion": PROTOCOL_VERSION,
					"io.modelcontextprotocol/clientInfo": { name: "concurrency-test", version: "1.0.0" },
					"io.modelcontextprotocol/clientCapabilities": {},
				},
			},
		}),
	});
}

it("gives each of 20 concurrent greet calls its own name", async () => {
	const names = Array.from({ length: 20 }, (_, i) => `Customer-${i + 1}`);

	// Promise.all starts every request before waiting for any reply.
	const replies = await Promise.all(
		names.map(async (name, id) => {
			const response = await callGreet(id, name);
			return { status: response.status, body: await response.json() };
		}),
	);

	replies.forEach((reply, id) => {
		expect(reply.status).toBe(200);
		expect(reply.body).toMatchObject({
			id,
			result: {
				structuredContent: { greeting: `Hello, ${names[id]}! Welcome to Stockroom.` },
			},
		});
	});
});
