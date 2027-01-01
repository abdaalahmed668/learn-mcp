Live server: https://learn-mcp-step-02.abdaalahmed668.workers.dev/mcp

# Step 02 notes: Designing Good Tools

Route: Hackathon
Hours: in class 0 · at home 3 · total 3

## What I built and how to run it

Maine 4 tools banaye jo customer notes create,list, get and delete karte hain, aur notes cloudflare KV mein save hote hain.
Computer par chalane ke liye npm run dev, test ke liye npm test, aur live karne ke liye npm run deploy chalata hoon.
Is Step mein maine error par kaam kiya, name or description clear rakhein taake model confuse na ho.

## My decisions

Maine delete_note ko aisa banaya ke wo sirf ID leta hai, aur pehle list_notes se notes dikhata hai. Kyunke is tarah model user se poochhta hai ke kaun sa note mitana hai, aur ghalti se zaroori note delete nahi hota.
Maine tools ke naam aur description saaf rakhe. Kyunke agar naam ya description ghalat ya mubham ho to model confuse ho jata hai aur ghalat tool chalata hai ya sahi tool use hi nahi karta.

## Practice
1A,2C, 3D, 4C, 5A, 6D, 7C, 8B, 9D, 10D, 11C, 12D, 13D, 14A, 15B
Practice:
1A,2C, 3D, 4C, 5A, 6D, 7C, 8B, 9D, 10D, 11C, 12D, 13D, 14A, 15B
## Reflection

- What I learned: tool create karna,uska name or description, list banana, delete karna
- What was hard, and how I got past it:claude ny pehly connector use nhi kia, memory mein save kar lia then connector ko call karna para
- What I will learn next on my own:security issues and sign in method
