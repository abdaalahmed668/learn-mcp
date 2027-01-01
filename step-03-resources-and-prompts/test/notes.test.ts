import { env, exports } from "cloudflare:workers";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

// Every customer in this file is made up.

const PROTOCOL_VERSION = "2026-07-28";

afterEach(() => {
	vi.restoreAllMocks();
});

type Reply = {
	error?: { message: string };
	result?: {
		isError?: boolean;
		content?: { type: string; text: string }[];
		structuredContent?: Record<string, unknown>;
		tools?: { name: string; annotations?: unknown; outputSchema?: unknown }[];
	};
};

// Sends one MCP request over HTTP, the way a client would.
// There is no session: every request says which protocol version it uses.
async function send(method: string, params: Record<string, unknown>, toolName?: string) {
	const response = await exports.default.fetch("http://localhost/mcp", {
		method: "POST",
		headers: {
			// Real clients send Host automatically; this direct call has to set it.
			Host: "localhost",
			"Content-Type": "application/json",
			Accept: "application/json, text/event-stream",
			"MCP-Protocol-Version": PROTOCOL_VERSION,
			"Mcp-Method": method,
			...(toolName ? { "Mcp-Name": toolName } : {}),
		},
		body: JSON.stringify({
			jsonrpc: "2.0",
			id: 1,
			method,
			params: {
				...params,
				_meta: {
					"io.modelcontextprotocol/protocolVersion": PROTOCOL_VERSION,
					"io.modelcontextprotocol/clientInfo": { name: "notes-test", version: "1.0.0" },
					"io.modelcontextprotocol/clientCapabilities": {},
				},
			},
		}),
	});
	return (await response.json()) as Reply;
}

async function callTool(name: string, args: Record<string, unknown>) {
	const reply = await send("tools/call", { name, arguments: args }, name);
	return {
		// Bad input can come back as a protocol error or as a tool error.
		failed: reply.error !== undefined || reply.result?.isError === true,
		text: reply.result?.content?.[0]?.text ?? reply.error?.message ?? "",
		data: reply.result?.structuredContent,
	};
}

function idFrom(text: string): string {
	const id = text.match(/ID:? ([0-9a-f-]{36})/)?.[1];
	if (!id) throw new Error(`No note ID in: ${text}`);
	return id;
}

// The first request also loads the whole server, which can take about 5 seconds.
// Do that here with its own limit, so each test keeps the normal 5-second limit.
beforeAll(async () => {
	const { result } = await send("tools/list", {});
	expect(result?.tools).toBeDefined();
}, 30_000);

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

	expect(created.data).toEqual({
		id: idFrom(created.text),
		created_at: expect.any(String),
		customer: "Blue Lantern Foods",
		text: "Wants a price list.",
		contact_name: "Sam",
		follow_up_date: "2027-01-01",
	});
	expect(note.data).toEqual(created.data);
});

it("saves a note without the optional fields and invents no date", async () => {
	const created = await callTool("create_note", {
		customer: "Paper Kite Traders",
		text: "Happy with the last order.",
	});
	expect(created.failed).toBe(false);
	expect(created.text).toContain("no date set");
	expect(created.data).not.toHaveProperty("follow_up_date");
	expect(created.data).not.toHaveProperty("contact_name");
});

it("refuses bad input, says how to fix it and saves nothing", async () => {
	const customer = "Refused Goods";
	const text = "Some text";
	const badInputs: [input: Record<string, unknown>, message: string][] = [
		[{ customer, text, follow_up_date: "2027-02-30" }, "must be a real date written as YYYY-MM-DD"],
		[{ customer, text, follow_up_date: "Friday" }, "must be a real date written as YYYY-MM-DD"],
		[{ customer, text: "x".repeat(501) }, "split it into two notes"],
		[{ customer, text: "   " }, "text is required"],
		[{ customer }, "text is required"],
		[{ text }, "Ask the user which company"],
		[{ customer: "", text }, "Ask the user which company"],
		[{ customer, text, contact_name: "" }, "Leave it out if no person was named"],
		[{ customer, text, followup_date: "2027-01-01" }, "Unknown field: followup_date."],
	];
	for (const [input, message] of badInputs) {
		const reply = await callTool("create_note", input);
		expect(reply.failed, JSON.stringify(input)).toBe(true);
		expect(reply.text).toContain(message);
	}
	const list = await callTool("list_notes", { customer });
	expect(list.failed).toBe(false);
	expect(list.text).toContain("No notes found");
	expect(list.text).toContain("Try a shorter part of the name");
	expect(list.data).toEqual({ notes: [], total: 0 });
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
	expect(list.data).toMatchObject({
		total: 3,
		notes: [{ preview: "Third visit" }, { preview: "Second visit" }],
	});
});

it("deletes a note, and says so when a note does not exist", async () => {
	const created = await callTool("create_note", {
		customer: "Silver Fern Supplies",
		text: "Delete me",
	});
	const id = idFrom(created.text);

	const deleted = await callTool("delete_note", { id });
	expect(deleted.failed).toBe(false);
	expect(deleted.data).toEqual({ id, customer: "Silver Fern Supplies" });

	for (const tool of ["get_note", "delete_note"]) {
		const missing = await callTool(tool, { id });
		expect(missing.failed).toBe(true);
		expect(missing.text).toContain("Use list_notes");
		expect(missing.text).toContain("in the last minute may not show yet");
	}
});

it("explains a wrong ID, a wrong limit and an unknown field", async () => {
	for (const tool of ["get_note", "delete_note"]) {
		const wrongId = await callTool(tool, { id: "Refused Goods" });
		expect(wrongId.failed).toBe(true);
		expect(wrongId.text).toContain("id must be a note ID from list_notes, not a customer name");
	}

	const wrongLimit = await callTool("list_notes", { limit: 51 });
	expect(wrongLimit.failed).toBe(true);
	expect(wrongLimit.text).toContain("limit must be a whole number from 1 to 50");

	const unknownField = await callTool("list_notes", { name: "Refused Goods" });
	expect(unknownField.failed).toBe(true);
	expect(unknownField.text).toContain("Unknown field: name.");
});

it("shows three notes of one customer apart, and deletes only the chosen one", async () => {
	const customer = "Triple Oak Market";
	for (const text of ["Asked for prices", "Late delivery", "New shop opens"]) {
		await callTool("create_note", { customer, text });
	}
	const before = (await callTool("list_notes", { customer })).data as {
		notes: { id: string; preview: string }[];
	};
	expect(new Set(before.notes.map((note) => note.id)).size).toBe(3);

	const chosen = before.notes.find((note) => note.preview === "Late delivery");
	expect((await callTool("delete_note", { id: chosen?.id })).failed).toBe(false);

	const after = (await callTool("list_notes", { customer })).data as typeof before;
	expect(after.notes.map((note) => note.preview).sort()).toEqual([
		"Asked for prices",
		"New shop opens",
	]);
});

it("hides a storage failure's details and says what to do next", async () => {
	const id = crypto.randomUUID();
	const failure = new Error("secret internal detail");
	vi.spyOn(env.NOTES, "get").mockRejectedValue(failure);
	vi.spyOn(env.NOTES, "list").mockRejectedValue(failure);
	vi.spyOn(env.NOTES, "put").mockRejectedValue(failure);
	const log = vi.spyOn(console, "error").mockImplementation(() => {});

	const calls: [tool: string, args: Record<string, unknown>, message: string][] = [
		["list_notes", {}, "Try again in a moment"],
		["get_note", { id }, "Try again in a moment"],
		["delete_note", { id }, "Try again in a moment"],
		["create_note", { customer: "Storm Cellar Foods", text: "Hello" }, "Check list_notes"],
	];
	for (const [tool, args, message] of calls) {
		const reply = await callTool(tool, args);
		expect(reply.failed, tool).toBe(true);
		expect(reply.text).toContain(message);
		expect(reply.text).not.toContain("secret");
	}
	expect(log).toHaveBeenCalledTimes(calls.length);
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

it("tells clients which tools read, add and delete", async () => {
	const { result } = await send("tools/list", {});
	const tools = result?.tools ?? [];
	const hints = Object.fromEntries(tools.map((tool) => [tool.name, tool.annotations]));

	const readOnly = {
		readOnlyHint: true,
		destructiveHint: false,
		idempotentHint: true,
		openWorldHint: false,
	};
	expect(hints).toEqual({
		list_notes: readOnly,
		get_note: readOnly,
		create_note: {
			readOnlyHint: false,
			destructiveHint: false,
			idempotentHint: false,
			openWorldHint: false,
		},
		delete_note: {
			readOnlyHint: false,
			destructiveHint: true,
			idempotentHint: true,
			openWorldHint: false,
		},
	});
	for (const tool of tools) expect(tool.outputSchema, tool.name).toBeDefined();
});
