import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

// Every customer in this file is made up.

const PROTOCOL_VERSION = "2026-07-28";

type Reply = {
	error?: { message: string };
	result?: { isError?: boolean; content: { type: string; text: string }[] };
};

// Calls one tool over HTTP, the way a client would.
// There is no session: every request says which protocol version it uses.
async function callTool(name: string, args: Record<string, unknown>) {
	const response = await exports.default.fetch("http://localhost/mcp", {
		method: "POST",
		headers: {
			// Real clients send Host automatically; this direct call has to set it.
			Host: "localhost",
			"Content-Type": "application/json",
			Accept: "application/json, text/event-stream",
			"MCP-Protocol-Version": PROTOCOL_VERSION,
			"Mcp-Method": "tools/call",
			"Mcp-Name": name,
		},
		body: JSON.stringify({
			jsonrpc: "2.0",
			id: 1,
			method: "tools/call",
			params: {
				name,
				arguments: args,
				_meta: {
					"io.modelcontextprotocol/protocolVersion": PROTOCOL_VERSION,
					"io.modelcontextprotocol/clientInfo": { name: "notes-test", version: "1.0.0" },
					"io.modelcontextprotocol/clientCapabilities": {},
				},
			},
		}),
	});
	const reply = (await response.json()) as Reply;
	return {
		// Bad input can come back as a protocol error or as a tool error.
		failed: reply.error !== undefined || reply.result?.isError === true,
		text: reply.result?.content[0]?.text ?? reply.error?.message ?? "",
	};
}

function idFrom(text: string): string {
	const id = text.match(/ID:? ([0-9a-f-]{36})/)?.[1];
	if (!id) throw new Error(`No note ID in: ${text}`);
	return id;
}

it("creates a note and reads it back in full", async () => {
	const created = await callTool("create_note", {
		customer: "Blue Lantern Foods",
		text: "Wants a price list.",
		contact_name: "Sam",
		follow_up_date: "2027-01-01",
	});
	expect(created.failed).toBe(false);
	expect(created.text).toContain("Friday");

	const note = await callTool("get_note", { id: idFrom(created.text) });
	expect(note.failed).toBe(false);
	expect(note.text).toContain("Customer: Blue Lantern Foods");
	expect(note.text).toContain("Contact: Sam");
	expect(note.text).toContain("Note: Wants a price list.");
});

it("saves a note without the optional fields and invents no date", async () => {
	const created = await callTool("create_note", {
		customer: "Paper Kite Traders",
		text: "Happy with the last order.",
	});
	expect(created.failed).toBe(false);
	expect(created.text).toContain("no date set");
});

it("refuses bad input and saves nothing", async () => {
	const customer = "Refused Goods";
	const badInputs = [
		{ customer, text: "Impossible date", follow_up_date: "2027-02-30" },
		{ customer, text: "Not a date", follow_up_date: "Friday" },
		{ customer, text: "x".repeat(501) },
		{ customer, text: "   " },
		{ customer },
		{ text: "No customer" },
	];
	for (const input of badInputs) {
		expect((await callTool("create_note", input)).failed, JSON.stringify(input)).toBe(true);
	}
	expect((await callTool("list_notes", { customer })).text).toContain("No notes found");
});

it("lists notes newest first, filters by customer and respects the limit", async () => {
	for (const text of ["First visit", "Second visit", "Third visit"]) {
		await callTool("create_note", { customer: "Copper Pine Stores", text });
		// Notes made in the same millisecond have no order, so wait a moment.
		await new Promise((resolve) => setTimeout(resolve, 5));
	}
	await callTool("create_note", { customer: "Another Shop", text: "Not for this list" });

	const list = await callTool("list_notes", { customer: "copper pine", limit: 2 });
	expect(list.text).toContain("Showing 2 of 3 notes");
	expect(list.text.indexOf("Third visit")).toBeGreaterThan(-1);
	expect(list.text.indexOf("Third visit")).toBeLessThan(list.text.indexOf("Second visit"));
	expect(list.text).not.toContain("First visit");
	expect(list.text).not.toContain("Another Shop");
});

it("deletes a note, and says so when a note does not exist", async () => {
	const created = await callTool("create_note", {
		customer: "Silver Fern Supplies",
		text: "Delete me",
	});
	const id = idFrom(created.text);

	expect((await callTool("delete_note", { id })).failed).toBe(false);

	for (const tool of ["get_note", "delete_note"]) {
		const missing = await callTool(tool, { id });
		expect(missing.failed).toBe(true);
		expect(missing.text).toContain("Use list_notes");
	}
});

it("keeps 20 notes created at the same time apart", async () => {
	const numbers = Array.from({ length: 20 }, (_, i) => i + 1);

	// Promise.all starts every request before waiting for any reply.
	const created = await Promise.all(
		numbers.map((n) =>
			callTool("create_note", { customer: `Crowd Customer ${n}`, text: `Message ${n}.` }),
		),
	);
	const ids = created.map((reply) => idFrom(reply.text));
	expect(new Set(ids).size).toBe(20);

	const notes = await Promise.all(ids.map((id) => callTool("get_note", { id })));
	notes.forEach((note, i) => {
		expect(note.text).toContain(`Customer: Crowd Customer ${numbers[i]}\n`);
		expect(note.text).toContain(`Note: Message ${numbers[i]}.`);
	});
});
