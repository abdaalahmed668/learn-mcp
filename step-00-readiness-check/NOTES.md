# Step 00: Readiness check notes

## Tool versions

- Node.js: v26.15.0
- npm: 11.11.0
- Git: 2.55.0
- Cloudflare CLI (cf): v0.15.0 (via npx)

## Checks

| Check | Passed? | What I read |
| --- | --- | --- |
| 1. Git and GitHub | To confirm after I commit, tag and push in GitHub Desktop | |
| 2. The terminal | Passed | |
| 3. Reading TypeScript | Passed with help | Needed hints on questions 1 and 3 |
| 4. HTTP, JSON and APIs | Passed | First curl hit GitHub's rate limit with a 403; the second got 200 |
| 5. SQL basics | Passed with help | Missed that GROUP BY gives one row per customer |
| 6. Keeping secrets safe | Passed with help | Didn't know production secrets are set with a command (cf workers secrets), not a file |
| 7. Working with Claude in a Claude project | Passed | Last item to confirm after the commit |

## Reflection

- What I learned: Fork aur clone kya hota hai.
HTTP status code (200, 403, 404).
SQL mein GROUP BY ek row banata hai.
Secrets .dev.vars mein rehte hain aur .gitignore unhein GitHub se bahar rakhti hai.
- What was hard: .dev.vard hard for me
- What I will learn next: 
