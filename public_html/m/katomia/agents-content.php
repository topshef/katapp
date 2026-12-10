<?php
// agents-content.php — AGENT-HOME1 (owner 2026-12-10, kmigrate KIX klab-2 #1793).
//
// ONE SOURCE for the agent home. Three things are built from this file:
//   agents.php        → /agents          the friendly page a person reads
//   agents-md.php     → /agents.md       the same words as Markdown, for an agent that browses
//                                        (router.js also serves it at /agents to a request that
//                                        asks for text/markdown: content negotiation)
//   llms-txt.php      → /llms.txt        the site's index for language models (llmstxt.org)
// Edit the words HERE, so a person and an agent are never told different things.
// The live tool list is not copied anywhere: /agents/tools (agents-tools.php) asks the server.
//
// The line the advisor exists to draw (owner, 2026-09-15, KATOMIA-MCP4): it is an ADVISOR, not an
// agent. Nothing in it can act, so connecting it is not a decision about trust. Lead with that.
// A Katomia AGENT that acts would be a separate thing with its own sign-in and consent.
//
// Still deliberately BURIED (owner, 2026-09-15: "bury it in the documents"): linked from the /learn
// FAQ and handed out directly, not in the ☰ menu or on Home. Leave it so unless he says otherwise.

// The address a connector needs. The canonical public one; pages fill in the reader's own origin
// client-side (a static shell can't know whether it is on labs, lab1 or app).
const AGENTS_MCP_URL = 'https://labs.katomia.com/hapi/mcp';
const AGENTS_HOME_URL = 'https://labs.katomia.com/agents';

function agentsContent() {
  $T = function_exists('katomiaTerms') ? katomiaTerms() : ['one' => 'circle', 'many' => 'circles', 'One' => 'Circle', 'Many' => 'Circles'];
  $one = $T['one']; $many = $T['many'];
  return [
    'title' => 'Connect your agent to Katomia',
    'lede'  => "This is the address you give your AI agent. Paste it into Claude, ChatGPT or any app that "
             . "speaks MCP, and your agent can see every public $one and the Hedera ledger underneath, "
             . "and answer your questions about them.",

    'safe' => [
      'head' => 'An advisor, not an agent',
      'body' => [
        "It holds no keys, joins no $one, and has no way to place an offer, accept one, or move anything. "
        . "There is no button it can press for you, because no such tool exists in it.",
        "So connecting it is not a decision about trust: it reads the same public pages your browser can, "
        . "and all it gives back is words and a link. You are the one who acts, here in the app.",
      ],
    ],

    'reads' => [
      "Every public $one: who is at the table, what each account holds, what is on offer and what is wanted.",
      "The public Hedera ledger: what any account holds, what a token is, who holds it, and recent activity.",
    ],
    'readsNot' => [
      "Unlisted and private $many. They never appear to it.",
      "Your wallet, your keys, your chats. It has no way to sign in as you.",
    ],

    'can' => [
      "Find where something you hold is wanted, and where a swap is stuck",
      "Explain a $one in plain words",
      "Check a token is the one you think it is",
      "Look up an account before you invite it",
      "Hand you a link to open, in the view you asked for",
    ],
    'cannot' => [
      "Join a $one or take a seat",
      "Place, accept or cancel an offer",
      "Chat, sign, lock or move anything",
      "See anything that isn't public",
    ],

    // How to connect. 'steps' are plain text; 'code' is a command line.
    // UNCERTAIN (2026-12-10): ChatGPT's menu names and which plans have custom connectors. Checked
    // only from public reporting; re-check when a ChatGPT user tries it, and fix the words here.
    'connect' => [
      ['id' => 'claude', 'name' => 'Claude (web, desktop and mobile)', 'steps' => [
        'Open Settings, then Connectors.',
        'Choose Add custom connector.',
        'Paste the address. If it asks for a name, call it Katomia. The name is only a label for you.',
        'Click Add, then start a chat and ask it something from the list below.',
      ], 'note' => 'You only do this once. After that it is there in any chat; turn it on from the chat\'s tools menu if it is off.'],
      ['id' => 'claude-code', 'name' => 'Claude Code (the terminal one)', 'code' => 'claude mcp add --scope user --transport http katomia {MCP}'],
      ['id' => 'chatgpt', 'name' => 'ChatGPT', 'steps' => [
        'Open Settings, then Apps & Connectors.',
        'Under Advanced settings, turn on Developer mode.',
        'Create a connector, paste the address, and choose no authentication.',
        'In a chat, pick it from the tools menu, then ask away.',
      ], 'note' => 'Custom connectors depend on your ChatGPT plan, and the menus move. If yours differ, look for "connectors" or "MCP" in settings.'],
      ['id' => 'other', 'name' => 'Cursor, VS Code, and other MCP apps', 'steps' => [
        'Add a remote MCP server of type "Streamable HTTP" (sometimes just "HTTP").',
        'Paste the address. There is no key and no sign-in.',
      ]],
      ['id' => 'browse', 'name' => 'An agent that can only read web pages', 'steps' => [
        'Give it this page\'s address: ' . AGENTS_HOME_URL . '. It will read the plain-text version and can tell you how to connect.',
        'To answer questions about live ' . $many . ' it needs to be connected as above; reading this page alone is not enough.',
      ]],
    ],

    // The 101. Each ask works with today's tools (named in 'tools', which the page shows small).
    'asks' => [
      ['group' => 'Find a trade', 'items' => [
        ['q' => "Where is anything I hold wanted right now? My account is 0.0.1532.",
         'a' => "It reads what you hold, then scans every public $one for someone who wants it.",
         'tools' => 'hedera_account_assets, katomia_scan_boards'],
        ['q' => "Which $many have chickens in them?",
         'a' => "Search by what a thing is called. The answer always gives you the token id back.",
         'tools' => 'katomia_scan_boards'],
        ['q' => "The BRL to GBP order book looks stuck. Who could unstick it?",
         'a' => "It finds what someone there wants that nobody there holds, then who holds it on the ledger: people worth inviting.",
         'tools' => 'katomia_read_board, hedera_token_holders'],
      ]],
      ['group' => 'Understand what you see', 'items' => [
        ['q' => "Explain what's happening in the Market Hall, in plain words.",
         'a' => "Who is at the table, what's on offer, what would settle, and the link to open it.",
         'tools' => 'katomia_list_games, katomia_read_board'],
        ['q' => "Give me a link to that $one with the account numbers big on the felt.",
         'a' => "A link that opens it in the view you asked for. It changes only your screen, nothing else.",
         'tools' => 'katomia_view_link'],
      ]],
      ['group' => 'Check before you trade', 'items' => [
        ['q' => "Is \"Chickens\" 0.0.2341021 the real one?",
         'a' => "Who made it, how many exist and who holds them. It warns when two tokens share a name.",
         'tools' => 'hedera_token_info, hedera_token_holders'],
        ['q' => "Has that collection been moving lately?",
         'a' => "Recent transfers across the whole collection, and how the pieces are spread now.",
         'tools' => 'hedera_token_activity'],
        ['q' => "Is 0.0.1532 worth inviting?",
         'a' => "What they hold and what they've done lately, even if they've never opened Katomia.",
         'tools' => 'hedera_account_assets, hedera_account_history'],
      ]],
    ],

    'habits' => [
      "Go by the token id, not the name. Names on Hedera cost nothing to copy; the advisor always shows the id beside the name.",
      "Open the link it gives you. That's where you act, and where you can see for yourself.",
      "If an agent ever says it placed an order or reserved something for you, it is mistaken. It has no way to. The $one's page shows the truth.",
      "Say which network you mean (mainnet or testnet) when you ask about an account or token.",
    ],

    'later' => "A Katomia agent that could hold a seat and act for you would be a separate thing, with its own "
             . "sign-in, your permission, and a security story of its own. Nothing here is a step toward it by accident. "
             . "When it exists, it will be described on this page too.",
  ];
}
