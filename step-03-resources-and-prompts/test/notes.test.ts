import { createExecutionContext } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import worker from "../src/index.ts";

// Every customer in this file is made up.

const PROTOCOL_VERSION = "2026-07-28";

afterEach(() => {
	vi.restoreAllMocks();
});

type Reply = {
	error?: { code: number; message: string };
	result?: {
		isError?: boolean;
		content?: { type: string; text: string }[];
		structuredContent?: Record<string, unknown>;
		tools?: { name: string; annotations?: unknown; outputSchema?: unknown }[];
		resources?: { uri: string; name: string; title?: string; description?: string }[];
		resourceTemplates?: { uriTemplate: string }[];
		contents?: { uri: string; mimeType?: string; text: string }[];
		prompts?: { name: string; arguments?: { name: string; required?: boolean }[] }[];
		messages?: { role: string; content: { type: string; text: string } }[];
		cacheScope?: string;
		ttlMs?: number;
	};
};

// Sends one MCP request over HTTP, the way a client would.
// There is no session: every request says which protocol version it uses.
// targetName is the tool's name, or the address of the resource to read.
async function post(method: string, params: Record<string, unknown>, targetName?: string) {
	return exports.default.fetch("http://localhost/mcp", {
		method: "POST",
		headers: {
			// Real clients send Host automatically; this direct call has to set it.
			Host: "localhost",
			"Content-Type": "application/json",
			Accept: "application/json, text/event-stream",
			"MCP-Protocol-Version": PROTOCOL_VERSION,
			"Mcp-Method": method,
			...(targetName ? { "Mcp-Name": targetName } : {}),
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
}

async function send(method: string, params: Record<string, unknown>, targetName?: string) {
	const response = await post(method, params, targetName);
	return (await response.json()) as Reply;
}

function readResource(uri: string) {
	return send("resources/read", { uri }, uri);
}

// Calls the Worker's own fetch, so that everything runs in the test's context.
// Only the notification test needs this. The test runtime turns off the help that
// Workers give when one request writes to another request's stream, so there the
// stream and the tool calls must share one context. Two separate requests were
// checked with curl against npm run dev.
function fetchDirectly(method: string, params: Record<string, unknown>, targetName?: string) {
	const request = new Request<unknown, IncomingRequestCfProperties>("http://localhost/mcp", {
		method: "POST",
		headers: {
			Host: "localhost",
			"Content-Type": "application/json",
			Accept: "application/json, text/event-stream",
			"MCP-Protocol-Version": PROTOCOL_VERSION,
			"Mcp-Method": method,
			...(targetName ? { "Mcp-Name": targetName } : {}),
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
	return worker.fetch(request, env, createExecutionContext());
}

async function callToolDirectly(name: string, args: Record<string, unknown>) {
	const response = await fetchDirectly("tools/call", { name, arguments: args }, name);
	const reply = (await response.json()) as Reply;
	return {
		failed: reply.error !== undefined || reply.result?.isError === true,
		text: reply.result?.content?.[0]?.text ?? reply.error?.message ?? "",
	};
}

// Opens a stream that waits for changes, and collects the name of each message.
async function listenForChanges() {
	const response = await fetchDirectly("subscriptions/listen", {
		notifications: { resourcesListChanged: true },
	});
	if (!response.body) throw new Error("The stream has no body");
	const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
	const methods: string[] = [];
	const finished = (async () => {
		let buffer = "";
		while (true) {
			const { done, value } = await reader.read();
			if (done) return;
			buffer += value;
			const frames = buffer.split("\n\n");
			buffer = frames.pop() ?? "";
			for (const frame of frames) {
				const data = frame.split("\n").find((line) => line.startsWith("data: "));
				if (data) methods.push((JSON.parse(data.slice(6)) as { method: string }).method);
			}
		}
	})();
	return {
		methods,
		close: async () => {
			await reader.cancel();
			await finished;
		},
	};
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

it("saves a tag in one clean form and shows it in every tool", async () => {
	const customer = "Amber Harbour Foods";
	const created = await callTool("create_note", {
		customer,
		text: "The truck came two days late.",
		tag: "  Late Delivery ",
	});
	expect(created.failed).toBe(false);
	expect(created.text).toContain("Tag: late-delivery");
	expect(created.data).toMatchObject({ tag: "late-delivery" });

	const note = await callTool("get_note", { id: idFrom(created.text) });
	expect(note.text).toContain("Tag: late-delivery");
	expect(note.data).toEqual(created.data);

	const list = await callTool("list_notes", { customer });
	expect(list.text).toContain(`${customer} | tag late-delivery`);
	expect(list.data).toMatchObject({ total: 1, notes: [{ tag: "late-delivery" }] });

	const untagged = await callTool("create_note", { customer: "Plain Label Shop", text: "No tag" });
	expect(untagged.text).not.toContain("Tag:");
	expect(untagged.data).not.toHaveProperty("tag");
});

it("filters by the whole tag, alone or together with a customer", async () => {
	for (const customer of ["Maple Gate Stores", "River Stone Traders"]) {
		await callTool("create_note", { customer, text: "Late again", tag: "late-delivery-x" });
	}
	await callTool("create_note", { customer: "Maple Gate Stores", text: "Other", tag: "other-x" });

	const byTag = await callTool("list_notes", { tag: "late-delivery-x" });
	expect(byTag.data).toMatchObject({ total: 2 });

	const both = await callTool("list_notes", { tag: "late-delivery-x", customer: "maple" });
	expect(both.data).toMatchObject({
		total: 1,
		notes: [{ customer: "Maple Gate Stores", tag: "late-delivery-x" }],
	});

	const partOfTag = await callTool("list_notes", { tag: "delivery-x" });
	expect(partOfTag.failed).toBe(false);
	expect(partOfTag.data).toEqual({ notes: [], total: 0 });
	expect(partOfTag.text).toContain('No notes found with the tag "delivery-x". Leave tag out');

	const noMatch = await callTool("list_notes", { tag: "other-x", customer: "River Stone" });
	expect(noMatch.data).toEqual({ notes: [], total: 0 });
	expect(noMatch.text).toContain(
		'with the tag "other-x" for a customer matching "River Stone". Leave tag out',
	);
});

it("still lists and reads a note saved before tags existed", async () => {
	const id = crypto.randomUUID();
	const customer = "Old Ledger Company";
	const text = "Saved before tags";
	const created_at = "2026-12-29T10:00:00.000Z";
	await env.NOTES.put(`note:${id}`, JSON.stringify({ id, customer, text, created_at }), {
		metadata: { customer, created_at, preview: text },
	});

	const list = await callTool("list_notes", { customer });
	expect(list.failed).toBe(false);
	expect(list.data).toEqual({ notes: [{ id, customer, created_at, preview: text }], total: 1 });

	const note = await callTool("get_note", { id });
	expect(note.failed).toBe(false);
	expect(note.data).toEqual({ id, customer, text, created_at });

	const filtered = await callTool("list_notes", { customer, tag: "before-tags" });
	expect(filtered.data).toEqual({ notes: [], total: 0 });
});

it("refuses an empty or too long tag in both tools and saves nothing", async () => {
	const customer = "Tag Length Goods";
	for (const tag of ["", "x".repeat(31)]) {
		const created = await callTool("create_note", { customer, text: "Some text", tag });
		expect(created.failed, tag).toBe(true);
		expect(created.text).toContain("tag must be one short label of 1 to 30 characters");

		const listed = await callTool("list_notes", { tag });
		expect(listed.failed, tag).toBe(true);
		expect(listed.text).toContain("tag must be one label of 1 to 30 characters");
	}
	const list = await callTool("list_notes", { customer });
	expect(list.data).toEqual({ notes: [], total: 0 });
});

it("cleans the tag filter the same way as a saved tag", async () => {
	await callTool("create_note", {
		customer: "Green Kettle Cafe",
		text: "Wants new prices",
		tag: "price-request",
	});
	const list = await callTool("list_notes", { tag: "  Price   Request " });
	expect(list.failed).toBe(false);
	expect(list.data).toMatchObject({
		total: 1,
		notes: [{ customer: "Green Kettle Cafe", tag: "price-request" }],
	});
});

it("refuses a tag with other characters and saves nothing", async () => {
	const customer = "Tag Letters Goods";
	for (const tag of ["Wants a price list, soon!", "late_delivery", "دیر"]) {
		const created = await callTool("create_note", { customer, text: "Some text", tag });
		expect(created.failed, tag).toBe(true);
		expect(created.text).toContain("only the letters a to z, digits and hyphens");
		expect(created.text).toContain("Nothing was saved");
	}
	const list = await callTool("list_notes", { customer });
	expect(list.data).toEqual({ notes: [], total: 0 });
});

it("keeps the longest list summary within KV's 1,024 bytes of metadata", async () => {
	// Each of these characters takes 3 bytes.
	const created = await callTool("create_note", {
		customer: "漢".repeat(100),
		text: "漢".repeat(500),
		tag: "s".repeat(30),
		follow_up_date: "2027-01-01",
	});
	expect(created.failed).toBe(false);

	const { metadata } = await env.NOTES.getWithMetadata(`note:${idFrom(created.text)}`);
	expect(metadata).toMatchObject({ tag: "s".repeat(30), follow_up_date: "2027-01-01" });
	expect(new TextEncoder().encode(JSON.stringify(metadata)).length).toBeLessThanOrEqual(1024);
});

it("gives a note as plain text, without storage details", async () => {
	const created = await callTool("create_note", {
		customer: "Maple Harbor Foods",
		contact_name: "Lina",
		follow_up_date: "2027-01-08",
		tag: "price-request",
		text: "Wants the new price list before Friday.",
	});
	const id = idFrom(created.text);
	const uri = `note://${id}`;

	const { result } = await readResource(uri);
	// Runtimes differ in the comma after the weekday, so the test takes it out.
	const text = [
		"Customer: Maple Harbor Foods",
		"Contact: Lina",
		"Follow up: Friday 8 January 2027",
		"Tag: price-request",
		"Note: Wants the new price list before Friday.",
	].join("\n");
	expect(result?.contents).toEqual([{ uri, mimeType: "text/plain", text: expect.any(String) }]);
	const given = result?.contents?.[0]?.text ?? "";
	expect(given.replace("Friday,", "Friday")).toBe(text);
	expect(given).not.toContain(id);
	expect(given).not.toContain("note:");
	expect(result).toMatchObject({ cacheScope: "private", ttlMs: 0 });

	const templates = await send("resources/templates/list", {});
	expect(templates.result?.resourceTemplates).toMatchObject([{ uriTemplate: "note://{id}" }]);
});

it("leaves out of the resource what the note doesn't have", async () => {
	const created = await callTool("create_note", {
		customer: "Quiet Brook Bakery",
		text: "Happy with the last order.",
	});
	const { result } = await readResource(`note://${idFrom(created.text)}`);
	expect(result?.contents?.[0]?.text).toBe(
		"Customer: Quiet Brook Bakery\nNote: Happy with the last order.",
	);
});

it("says what to do next when a resource address has no note", async () => {
	const created = await callTool("create_note", { customer: "Gone Tomorrow Ltd", text: "Delete me" });
	const deletedId = idFrom(created.text);
	expect((await readResource(`note://${deletedId}`)).error).toBeUndefined();
	await callTool("delete_note", { id: deletedId });

	for (const id of [crypto.randomUUID(), deletedId, "maple-harbor"]) {
		const { error, result } = await readResource(`note://${id}`);
		expect(result, id).toBeUndefined();
		expect(error?.code, id).toBe(-32602);
		expect(error?.message).toContain(`No note has the address note://${id}`);
		expect(error?.message).toContain("use the list_notes tool");
	}
});

it("lists the newest 50 notes as resources, with their customers", async () => {
	const wait = () => new Promise((resolve) => setTimeout(resolve, 5));
	const create = async (customer: string) => {
		const created = await callTool("create_note", { customer, text: "Hello", tag: "crowded" });
		return `note://${idFrom(created.text)}`;
	};
	const oldest = await create("Oldest Shelf Shop");
	await wait();
	await Promise.all(Array.from({ length: 50 }, (_, i) => create(`Shelf Shop ${i + 1}`)));
	await wait();
	const newest = await create("Newest Shelf Shop");

	const { result } = await send("resources/list", {});
	const resources = result?.resources ?? [];
	expect(resources).toHaveLength(50);
	expect(resources[0]).toMatchObject({
		uri: newest,
		name: "Newest Shelf Shop: Hello",
		title: "Newest Shelf Shop: Hello",
		description: "Tag: crowded",
		mimeType: "text/plain",
	});
	for (const resource of resources.slice(1)) expect(resource.name).toMatch(/^Shelf Shop \d+: Hello$/);
	expect(result).toMatchObject({ cacheScope: "private", ttlMs: 0 });

	expect(resources.map((resource) => resource.uri)).not.toContain(oldest);
	expect((await readResource(oldest)).result?.contents?.[0]?.text).toContain("Oldest Shelf Shop");
});

it("hides a storage failure's details in resources too", async () => {
	const failure = new Error("secret internal detail");
	vi.spyOn(env.NOTES, "get").mockRejectedValue(failure);
	vi.spyOn(env.NOTES, "list").mockRejectedValue(failure);
	const log = vi.spyOn(console, "error").mockImplementation(() => {});

	const replies = [
		await send("resources/list", {}),
		await readResource(`note://${crypto.randomUUID()}`),
	];
	for (const { error } of replies) {
		expect(error?.code).toBe(-32603);
		expect(error?.message).toContain("Try again in a moment");
		expect(error?.message).not.toContain("secret");
	}
	expect(log).toHaveBeenCalledTimes(2);
});

it("announces a changed list after a successful create or delete only", async () => {
	const customer = "Signal Hill Stores";
	const existing = await callToolDirectly("create_note", { customer, text: "Keep me" });
	const acknowledged = "notifications/subscriptions/acknowledged";
	const changed = "notifications/resources/list_changed";

	const stream = await listenForChanges();
	// Waits a little first, in case a message arrives late.
	const expectStillOnly = async (...methods: string[]) => {
		await new Promise((resolve) => setTimeout(resolve, 200));
		expect(stream.methods).toEqual(methods);
	};
	try {
		await vi.waitFor(() => expect(stream.methods).toEqual([acknowledged]));
		vi.spyOn(console, "error").mockImplementation(() => {});

		// None of these four changes a note, so none may send a notification.
		const badTag = await callToolDirectly("create_note", { customer, text: "Hi", tag: "late!" });
		expect(badTag.failed).toBe(true);
		expect(badTag.text).toContain("tag must be one short label");
		await expectStillOnly(acknowledged);

		const unknownId = await callToolDirectly("delete_note", { id: crypto.randomUUID() });
		expect(unknownId.failed).toBe(true);
		expect(unknownId.text).toContain("nothing was deleted");
		await expectStillOnly(acknowledged);

		vi.spyOn(env.NOTES, "put").mockRejectedValueOnce(new Error("no save"));
		const notSaved = await callToolDirectly("create_note", { customer, text: "Not saved" });
		expect(notSaved.failed).toBe(true);
		expect(notSaved.text).toContain("did not confirm the save");
		await expectStillOnly(acknowledged);

		vi.spyOn(env.NOTES, "delete").mockRejectedValueOnce(new Error("no delete"));
		const notDeleted = await callToolDirectly("delete_note", { id: idFrom(existing.text) });
		expect(notDeleted.failed).toBe(true);
		expect(notDeleted.text).toContain("may not have been deleted");
		await expectStillOnly(acknowledged);

		// Each of these two changes the list, so each sends exactly one.
		const created = await callToolDirectly("create_note", { customer, text: "Saved" });
		expect(created.failed).toBe(false);
		await vi.waitFor(() => expect(stream.methods).toEqual([acknowledged, changed]));
		await expectStillOnly(acknowledged, changed);

		const deleted = await callToolDirectly("delete_note", { id: idFrom(created.text) });
		expect(deleted.failed).toBe(false);
		await vi.waitFor(() => expect(stream.methods).toEqual([acknowledged, changed, changed]));
		await expectStillOnly(acknowledged, changed, changed);
	} finally {
		await stream.close();
	}
});

// Gets the prompt as an app would after the person picks it.
function getSummaryPrompt(args?: { tag?: string }) {
	const params = { name: "summarize_notes", ...(args ? { arguments: args } : {}) };
	return send("prompts/get", params, "summarize_notes");
}

it("offers the summarize_notes prompt with an optional tag", async () => {
	const { result } = await send("prompts/list", {});
	expect(result?.prompts).toHaveLength(1);
	expect(result?.prompts?.[0]).toMatchObject({
		name: "summarize_notes",
		arguments: [{ name: "tag", required: false }],
	});
});

it("asks for all notes when the prompt gets no tag or a blank one", async () => {
	for (const args of [undefined, {}, { tag: "" }, { tag: "   " }]) {
		const { result } = await getSummaryPrompt(args);
		expect(result?.messages).toHaveLength(1);
		expect(result?.messages?.[0]?.role).toBe("user");
		const text = result?.messages?.[0]?.content.text;
		expect(text).toContain("Call list_notes with limit 50.");
		expect(text).toContain("get_note");
		expect(text).toContain("answer only: No notes in the last 7 days.");
		expect(text).not.toContain("with the tag");
	}
});

it("puts the cleaned tag in the prompt's search and in its empty answer", async () => {
	const { result } = await getSummaryPrompt({ tag: "  Late Delivery " });
	const text = result?.messages?.[0]?.content.text;
	expect(text).toContain('Call list_notes with tag "late-delivery" and limit 50.');
	expect(text).toContain(
		'answer only: No notes with the tag "late-delivery" in the last 7 days.',
	);
});

it("refuses a bad tag in the prompt", async () => {
	const { error, result } = await getSummaryPrompt({ tag: "late!" });
	expect(result).toBeUndefined();
	expect(error?.code).toBe(-32602);
	expect(error?.message).toContain("tag must be one label of 1 to 30 characters");
	expect(error?.message).toContain("Leave it out to summarise notes with any tag or none");
});

it("gives the prompt exactly 7 days and changes no notes", async () => {
	const countNotes = async () => (await callTool("list_notes", {})).data?.total;
	const totalBefore = await countNotes();

	const before = Date.now();
	const { result } = await getSummaryPrompt();
	const after = Date.now();

	const text = result?.messages?.[0]?.content.text ?? "";
	const since = text.match(/created at or after (\S+Z)\./)?.[1] ?? "";
	const requested = Date.parse(since) + 7 * 24 * 60 * 60 * 1000;
	expect(requested).toBeGreaterThanOrEqual(before);
	expect(requested).toBeLessThanOrEqual(after);
	expect(text).toContain(`Today is ${new Date(requested).toISOString().slice(0, 10)} (UTC)`);

	expect(totalBefore).toEqual(expect.any(Number));
	expect(await countNotes()).toBe(totalBefore);
});
