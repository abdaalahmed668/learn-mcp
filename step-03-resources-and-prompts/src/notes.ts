import { env } from "cloudflare:workers";
import { z } from "zod";

// Builds a tool's input schema. A field the tool doesn't know is refused, not
// ignored: otherwise a misspelled follow_up_date would be lost without a word.
export function strictInput<Shape extends z.ZodRawShape>(shape: Shape) {
	const allowed = Object.keys(shape).join(", ");
	return z.strictObject(shape, {
		error: (issue) =>
			issue.code === "unrecognized_keys"
				? `Unknown field: ${issue.keys.join(", ")}. Nothing was done. Use only these fields: ${allowed}.`
				: undefined,
	});
}

// Cleans and checks a tag. create_note and list_notes both use it, so that
// "Late Delivery" is saved, and found, as late-delivery. It is a refine, not a
// regex, so that apps don't refuse "Late Delivery" before we can clean it.
export function tagInput(error: string) {
	return z
		.string(error)
		.trim()
		.toLowerCase()
		.overwrite((tag) => tag.replace(/\s+/g, "-"))
		.refine((tag) => /^[a-z0-9-]{1,30}$/.test(tag), error);
}

const CUSTOMER_ERROR =
	"customer is required, in 1 to 100 characters. Ask the user which company the note is about.";
const TEXT_ERROR =
	"text is required, in 1 to 500 characters. Shorten a longer text, or split it into two notes.";
const CONTACT_ERROR =
	"contact_name must have 1 to 100 characters. Leave it out if no person was named.";
const DATE_ERROR =
	"follow_up_date must be a real date written as YYYY-MM-DD, for example 2027-01-01. Leave it out if the user gave no day.";
const TAG_ERROR =
	"tag must be one short label of 1 to 30 characters, with only the letters a to z, digits and hyphens, for example late-delivery. Nothing was saved. Leave it out if the user gave no tag.";
const ID_ERROR =
	"id must be a note ID from list_notes, not a customer name. Use list_notes to find it.";

// One schema gives both the input check and the TypeScript type.
export const newNoteSchema = strictInput({
	customer: z
		.string(CUSTOMER_ERROR)
		.trim()
		.min(1, CUSTOMER_ERROR)
		.max(100, CUSTOMER_ERROR)
		.describe("The customer company the note is about, for example Karachi Foods"),
	text: z
		.string(TEXT_ERROR)
		.trim()
		.min(1, TEXT_ERROR)
		.max(500, TEXT_ERROR)
		.describe("The note itself: what happened or what the customer wants, in 500 characters or fewer"),
	contact_name: z
		.string(CONTACT_ERROR)
		.trim()
		.min(1, CONTACT_ERROR)
		.max(100, CONTACT_ERROR)
		.optional()
		.describe("The person at the customer, for example Ali. Leave out if no person was named"),
	follow_up_date: z.iso
		.date(DATE_ERROR)
		.optional()
		.describe(
			"The day to follow up, as YYYY-MM-DD, for example 2027-01-01. Work it out from the day the user names, such as Friday, and ask the user if today's date is unclear. Leave out if the user mentioned no day",
		),
	tag: tagInput(TAG_ERROR)
		.optional()
		.describe(
			"One short label that groups notes, for example late-delivery. Up to 30 characters: letters a to z, digits and hyphens. Saved in lowercase, with hyphens for spaces. Use it only when the user gives a tag. Leave out if the user gave none",
		),
});

// The input of get_note and delete_note: exactly one ID.
export const noteIdInputSchema = strictInput({
	id: z.uuid(ID_ERROR).describe("The note's ID, as returned by list_notes or create_note"),
});

// What create_note and get_note return as data.
export const noteSchema = z.object({
	id: z.string().describe("The note's ID"),
	customer: z.string().describe("The customer company the note is about"),
	text: z.string().describe("The full note, as the user wrote it"),
	contact_name: z.string().optional().describe("The person at the customer, if one was named"),
	follow_up_date: z.string().optional().describe("The day to follow up, as YYYY-MM-DD, if set"),
	tag: z.string().optional().describe("The note's tag, in lowercase with hyphens, if set"),
	created_at: z.string().describe("When the note was saved, in UTC, in ISO 8601 format"),
});

// One entry in the result of list_notes.
export const noteListItemSchema = noteSchema
	.pick({ id: true, customer: true, follow_up_date: true, tag: true, created_at: true })
	.extend({ preview: z.string().describe("The start of the note's text") });

export type NewNote = z.infer<typeof newNoteSchema>;
export type Note = z.infer<typeof noteSchema>;
export type NoteListItem = z.infer<typeof noteListItemSchema>;

// KV returns this metadata with the list of keys, so listing does not need one
// extra read for each note. KV allows 1,024 bytes of metadata for each key, so
// it holds only the start of the text. With the longest customer, preview and tag
// it takes about 740 bytes, even in scripts that need 3 bytes for each character.
type NoteSummary = Omit<NoteListItem, "id">;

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
		tag: note.tag,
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
export async function findNotes({
	customer,
	tag,
	limit,
}: {
	customer?: string;
	tag?: string;
	limit: number;
}): Promise<{ notes: NoteListItem[]; total: number }> {
	const found: NoteListItem[] = [];
	const wanted = customer?.toLowerCase();
	let cursor: string | undefined;

	do {
		const page = await env.NOTES.list<NoteSummary>({ prefix: PREFIX, cursor });
		for (const key of page.keys) {
			if (!key.metadata) continue;
			if (wanted && !key.metadata.customer.toLowerCase().includes(wanted)) continue;
			if (tag && key.metadata.tag !== tag) continue;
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
