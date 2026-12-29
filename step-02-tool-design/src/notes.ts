import { env } from "cloudflare:workers";
import { z } from "zod";

// One schema gives both the input check and the TypeScript type.
export const newNoteSchema = z.object({
	customer: z
		.string()
		.trim()
		.min(1)
		.max(100)
		.describe("The customer company the note is about, for example Karachi Foods"),
	text: z
		.string()
		.trim()
		.min(1)
		.max(500)
		.describe("The note itself: what happened or what the customer wants, in 500 characters or fewer"),
	contact_name: z
		.string()
		.trim()
		.min(1)
		.max(100)
		.optional()
		.describe("The person at the customer, for example Ali. Leave out if no person was named"),
	follow_up_date: z.iso
		.date()
		.optional()
		.describe(
			"The day to follow up, as YYYY-MM-DD, for example 2027-01-01. Work it out from the day the user names, such as Friday, and ask the user if today's date is unclear. Leave out if the user mentioned no day",
		),
});

export const noteIdSchema = z
	.uuid()
	.describe("The note's ID, as returned by list_notes or create_note");

export type NewNote = z.infer<typeof newNoteSchema>;
export type Note = NewNote & { id: string; created_at: string };

// What list_notes shows. KV returns this metadata with the list of keys, so
// listing does not need one extra read for each note. KV allows 1,024 bytes of
// metadata for each key, so it holds only the start of the text.
export type NoteSummary = Pick<Note, "customer" | "follow_up_date" | "created_at"> & {
	preview: string;
};

const PREFIX = "note:";
const PREVIEW_LENGTH = 100;

export async function saveNote(input: NewNote): Promise<Note> {
	const note: Note = {
		...input,
		id: crypto.randomUUID(),
		created_at: new Date().toISOString(),
	};
	const metadata: NoteSummary = {
		customer: note.customer,
		follow_up_date: note.follow_up_date,
		created_at: note.created_at,
		preview:
			note.text.length > PREVIEW_LENGTH ? `${note.text.slice(0, PREVIEW_LENGTH)}…` : note.text,
	};
	await env.NOTES.put(PREFIX + note.id, JSON.stringify(note), { metadata });
	return note;
}

export function readNote(id: string): Promise<Note | null> {
	return env.NOTES.get<Note>(PREFIX + id, "json");
}

export function removeNote(id: string): Promise<void> {
	return env.NOTES.delete(PREFIX + id);
}

// KV can only list keys in alphabetical order, so this reads every summary and
// then filters and sorts. That is fine for a small notes demo. A database does
// this job better, and arrives in step 5.
export async function findNotes(
	customer: string | undefined,
	limit: number,
): Promise<{ notes: (NoteSummary & { id: string })[]; total: number }> {
	const found: (NoteSummary & { id: string })[] = [];
	const wanted = customer?.toLowerCase();
	let cursor: string | undefined;

	do {
		const page = await env.NOTES.list<NoteSummary>({ prefix: PREFIX, cursor });
		for (const key of page.keys) {
			if (!key.metadata) continue;
			if (wanted && !key.metadata.customer.toLowerCase().includes(wanted)) continue;
			found.push({ id: key.name.slice(PREFIX.length), ...key.metadata });
		}
		cursor = page.list_complete ? undefined : page.cursor;
	} while (cursor);

	found.sort((a, b) => b.created_at.localeCompare(a.created_at));
	return { notes: found.slice(0, limit), total: found.length };
}

// Shows the weekday too, so a person can spot a wrongly worked out date.
export function formatDay(date: string): string {
	return new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeZone: "UTC" }).format(
		new Date(`${date}T00:00:00Z`),
	);
}
