Live server: https://learn-mcp-step-01.abdaalahmed668.workers.dev/mcp

# Step 01 notes: Hello World: A Minimal Remote MCP Server on Cloudflare

Route: Hackathon
Hours: in class 2 · at home 2 · total 4

## What I built and how to run it

A small remote MCP server with two read-only tools and no sign-in:

- `greet` takes a `name` and returns a greeting.
- `get_time` takes an optional IANA `timezone`, such as `Asia/Karachi`, and returns the current time. It uses UTC if no timezone is given.

Run these commands inside `step-01-hello-world/`:

| Job | Command |
| --- | --- |
| Install the packages | `npm install` |
| Run the server on this computer, usually at `http://localhost:5173/mcp` | `npm run dev` |
| Check the types | `npm run typecheck` |
| Run the test that sends 20 calls at once | `npm test` |
| Sign in to Cloudflare, once | `npx cf auth login` |
| Rehearse a deploy without publishing | `npx cf build`, then `npx cf deploy --prebuilt --dry-run` |
| Publish the server | `npm run deploy` |

To list the tools with the MCP Inspector while the server is running:

```bash
npx @modelcontextprotocol/inspector@2.20.0 --cli http://localhost:5173/mcp --transport http --protocol-era modern --method tools/list
```

Use the live URL instead of the local one to check the published server.

## My decisions

- `get_time` uses UTC when no timezone is given, because the user can be from any country. The reply always names the timezone so there is no confusion.
- My 20-call test first got a 403 error. The server refused the request because the test did not send a `Host` header. I fixed it in the test, not in the server, so the server's security check stays in place.

## Practice

Practice:

## Reflection

- What I learned: I learned how to deploy a server to Cloudflare, how to edit code in the project files, and how to set up an MCP server.
- What was hard, and how I got past it: Writing and changing the code in the files was hard for me. I got past it by reading each file with Claude's explanation and asking when I did not understand.
- What I will learn next on my own: I will learn how to build a proper design for an MCP server, starting with Step 02 on tool design.