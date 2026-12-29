# A bad tool compared with a good one

Both versions are meant to do the same job: save a note about a customer. The good one is the real tool in `src/tools/create-note.ts`. The bad one is in `src/examples/bad-create-note.ts`. It is never registered, so no model can call it.

A model never sees the code. It sees only the tool's name, its description and its input fields, so these decide whether it calls the tool correctly.

| | Good version | Bad version |
| --- | --- | --- |
| Tool name | `create_note` | `process` |
| Tool description | Says what it does, when to use it and what it returns | None |
| Follow-up day | `follow_up_date`, with a description | `date`, with no description |
| Customer | `customer`, required | `customer`, optional |

The examples use a made-up request: "Called Sam at Blue Lantern Foods. They want a price list."

## 1. `follow_up_date` became `date`, with no description

**What was changed:** the field has a vague name, and nothing says what the date is for.

**What the model will think:** "The date of what? Probably the day of the call, so today."

**What mistake follows:** the model may guess and send today's date, although the user named no follow-up day. The server can't catch this, because today is a real date. The rep then has a follow-up that nobody asked for.

**Why the good version works better:** the name says which date it is, and the description says to leave it out if the user mentioned no day.

## 2. `create_note` became `process`, with no description

**What was changed:** the name no longer says what the tool does, and there is no description to explain it.

**What the model will think:** "Process what? This doesn't sound like saving a note."

**What mistake follows:** the model may not use the tool at all, or may pick the wrong one. It may also call `process` for a request that has nothing to do with notes. An app that searches for tools by the user's words may never find it.

**Why the good version works better:** "create" and "note" are close to the words a user says, and the description lists when to use the tool.

## 3. `customer` became optional

**What was changed:** a note can be saved without saying which company it is about.

**What the model will think:** "I don't need the company, so I don't have to ask for it."

**What mistake follows:** a note is saved that belongs to no customer. It would never show up when `list_notes` filters by customer, so a rep who looks for that customer's notes would miss it.

**Not tested, read from the code:** the result could be worse than one missing note. `list_notes` expects every note to have a customer, both when it filters and when it returns its data. One note without a customer could therefore make `list_notes` fail when it reaches that note, even for a rep who is looking for another customer.

**Why the good version works better:** `customer` is required, so a call without it is refused, and the error tells the model to ask the user.

## Summary

The good version should be called correctly more often because it leaves less to guess: the name says what the tool does, the description says when to use it, and the fields say what is needed. These are predictions from the design. The bad version was not tried with a real model.

## In my own words

I think the date change is the most dangerous. No error appears, a wrong day is saved, and the note looks fine, so the user trusts it and calls on the wrong day. The optional customer is also dangerous, because the note is saved but never shows up in list_notes later. The process rename is the least dangerous, because the tool is simply not used and the user sees that nothing was saved.