import type { CallToolResult } from "@modelcontextprotocol/server";

// An error the model can read. isError tells the app that the call failed, and
// the text should say what went wrong and what to do next.
export function toolError(text: string): CallToolResult {
	return { content: [{ type: "text", text }], isError: true };
}

// Runs a tool's work. If the storage fails, the model gets `message`, and the
// real error goes to the server's log, because it can hold internal details.
export async function withStorageErrors(
	message: string,
	work: () => Promise<CallToolResult>,
): Promise<CallToolResult> {
	try {
		return await work();
	} catch (error) {
		console.error("Notes storage failed:", error);
		return toolError(message);
	}
}
