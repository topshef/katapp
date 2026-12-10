<?php
// llms-txt.php — AGENT-HOME1: /llms.txt, the site's index for language models (format: llmstxt.org,
// a widely published proposal, not a ratified standard). Rendered once at build to m/katomia/llms.txt.
// Kept short on purpose: it points at /agents.md, which carries the words (agents-content.php).
require_once __DIR__ . '/site-config.php';
require_once __DIR__ . '/agents-content.php';
header('Content-Type: text/plain; charset=utf-8');
$T = katomiaTerms();
echo "# Katomia\n\n";
echo "> Katomia is a multi-party atomic-swap trading game on Hedera. A {$T['one']} is one board: accounts put things in each other's baskets, and the {$T['one']} settles as a single transaction.\n\n";
echo "AI agents connect through a read-only MCP server (Streamable HTTP, no authentication) at " . AGENTS_MCP_URL . ". It is an advisor, not an agent: it reads public {$T['many']} and the public Hedera ledger, and cannot act for anyone.\n\n";
echo "## Agents\n\n";
echo "- [Connect your agent](https://labs.katomia.com/agents.md): what an agent can read and do here, how to connect Claude, ChatGPT and other MCP apps, and what to ask\n";
echo "- [The live tool list](https://labs.katomia.com/agents/tools): every tool, its description and inputs, and the model instructions, read from the server\n\n";
echo "## Optional\n\n";
echo "- [How Katomia works](https://labs.katomia.com/learn): the game, for people\n";
