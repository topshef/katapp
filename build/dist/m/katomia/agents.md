# Connect your agent to Katomia

> This is the address you give your AI agent. Paste it into Claude, ChatGPT or any app that speaks MCP, and your agent can see every public circle and the Hedera ledger underneath, and answer your questions about them.

Connect address (MCP, Streamable HTTP, no authentication):

    https://labs.katomia.com/hapi/mcp

Human version of this page: https://labs.katomia.com/agents

## An advisor, not an agent

It holds no keys, joins no circle, and has no way to place an offer, accept one, or move anything. There is no button it can press for you, because no such tool exists in it.

So connecting it is not a decision about trust: it reads the same public pages your browser can, and all it gives back is words and a link. You are the one who acts, here in the app.

## What your agent will read

- Every public circle: who is at the table, what each account holds, what is on offer and what is wanted.
- The public Hedera ledger: what any account holds, what a token is, who holds it, and recent activity.

Never seen:

- Unlisted and private circles. They never appear to it.
- Your wallet, your keys, your chats. It has no way to sign in as you.

The exact tools, descriptions and model instructions, read live from the server: https://labs.katomia.com/agents/tools (or POST {"jsonrpc":"2.0","id":1,"method":"tools/list"} to the connect address).

## What it can and can't do

It can:

- Find where something you hold is wanted, and where a swap is stuck
- Explain a circle in plain words
- Check a token is the one you think it is
- Look up an account before you invite it
- Hand you a link to open, in the view you asked for

It can't:

- Join a circle or take a seat
- Place, accept or cancel an offer
- Chat, sign, lock or move anything
- See anything that isn't public

## Connect it

### Claude (web, desktop and mobile)

1. Open Settings, then Connectors.
2. Choose Add custom connector.
3. Paste the address. If it asks for a name, call it Katomia. The name is only a label for you.
4. Click Add, then start a chat and ask it something from the list below.

You only do this once. After that it is there in any chat; turn it on from the chat's tools menu if it is off.


### Claude Code (the terminal one)

    claude mcp add --scope user --transport http katomia https://labs.katomia.com/hapi/mcp


### ChatGPT

1. Open Settings, then Apps & Connectors.
2. Under Advanced settings, turn on Developer mode.
3. Create a connector, paste the address, and choose no authentication.
4. In a chat, pick it from the tools menu, then ask away.

Custom connectors depend on your ChatGPT plan, and the menus move. If yours differ, look for "connectors" or "MCP" in settings.


### Cursor, VS Code, and other MCP apps

1. Add a remote MCP server of type "Streamable HTTP" (sometimes just "HTTP").
2. Paste the address. There is no key and no sign-in.


### An agent that can only read web pages

1. Give it this page's address: https://labs.katomia.com/agents. It will read the plain-text version and can tell you how to connect.
2. To answer questions about live circles it needs to be connected as above; reading this page alone is not enough.

## What to ask it: a 101

Ask in your own words; these are starting points. It answers and hands over a link. The person does the acting.

### Find a trade

- "Where is anything I hold wanted right now? My account is 0.0.1532." It reads what you hold, then scans every public circle for someone who wants it. (tools: hedera_account_assets, katomia_scan_boards)
- "Which circles have chickens in them?" Search by what a thing is called. The answer always gives you the token id back. (tools: katomia_scan_boards)
- "The BRL to GBP order book looks stuck. Who could unstick it?" It finds what someone there wants that nobody there holds, then who holds it on the ledger: people worth inviting. (tools: katomia_read_board, hedera_token_holders)

### Understand what you see

- "Explain what's happening in the Market Hall, in plain words." Who is at the table, what's on offer, what would settle, and the link to open it. (tools: katomia_list_games, katomia_read_board)
- "Give me a link to that circle with the account numbers big on the felt." A link that opens it in the view you asked for. It changes only your screen, nothing else. (tools: katomia_view_link)

### Check before you trade

- "Is "Chickens" 0.0.2341021 the real one?" Who made it, how many exist and who holds them. It warns when two tokens share a name. (tools: hedera_token_info, hedera_token_holders)
- "Has that collection been moving lately?" Recent transfers across the whole collection, and how the pieces are spread now. (tools: hedera_token_activity)
- "Is 0.0.1532 worth inviting?" What they hold and what they've done lately, even if they've never opened Katomia. (tools: hedera_account_assets, hedera_account_history)

## Good habits

- Go by the token id, not the name. Names on Hedera cost nothing to copy; the advisor always shows the id beside the name.
- Open the link it gives you. That's where you act, and where you can see for yourself.
- If an agent ever says it placed an order or reserved something for you, it is mistaken. It has no way to. The circle's page shows the truth.
- Say which network you mean (mainnet or testnet) when you ask about an account or token.

A Katomia agent that could hold a seat and act for you would be a separate thing, with its own sign-in, your permission, and a security story of its own. Nothing here is a step toward it by accident. When it exists, it will be described on this page too.