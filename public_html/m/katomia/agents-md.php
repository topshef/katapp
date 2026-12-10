<?php
// agents-md.php — AGENT-HOME1: /agents as Markdown, for an agent that reads web pages.
// Rendered once at build to m/katomia/agents.md; router.js serves it at /agents.md and at /agents
// to a request whose Accept prefers text/markdown. Words come from agents-content.php: edit there.
require_once __DIR__ . '/site-config.php';
require_once __DIR__ . '/agents-content.php';
header('Content-Type: text/markdown; charset=utf-8');
$C = agentsContent();
$out = [];
$out[] = '# ' . $C['title'];
$out[] = '';
$out[] = '> ' . $C['lede'];
$out[] = '';
$out[] = 'Connect address (MCP, Streamable HTTP, no authentication):';
$out[] = '';
$out[] = '    ' . AGENTS_MCP_URL;
$out[] = '';
$out[] = 'Human version of this page: ' . AGENTS_HOME_URL;
$out[] = '';
$out[] = '## ' . $C['safe']['head'];
$out[] = '';
foreach ($C['safe']['body'] as $p) { $out[] = $p; $out[] = ''; }
$out[] = '## What your agent will read';
$out[] = '';
foreach ($C['reads'] as $r) $out[] = '- ' . $r;
$out[] = '';
$out[] = 'Never seen:';
$out[] = '';
foreach ($C['readsNot'] as $r) $out[] = '- ' . $r;
$out[] = '';
$out[] = 'The exact tools, descriptions and model instructions, read live from the server: https://labs.katomia.com/agents/tools (or POST {"jsonrpc":"2.0","id":1,"method":"tools/list"} to the connect address).';
$out[] = '';
$out[] = '## What it can and can\'t do';
$out[] = '';
$out[] = 'It can:';
$out[] = '';
foreach ($C['can'] as $r) $out[] = '- ' . $r;
$out[] = '';
$out[] = 'It can\'t:';
$out[] = '';
foreach ($C['cannot'] as $r) $out[] = '- ' . $r;
$out[] = '';
$out[] = '## Connect it';
foreach ($C['connect'] as $c) {
  $out[] = '';
  $out[] = '### ' . $c['name'];
  $out[] = '';
  if (!empty($c['steps'])) { $n = 1; foreach ($c['steps'] as $s) $out[] = ($n++) . '. ' . $s; $out[] = ''; }
  if (!empty($c['code'])) { $out[] = '    ' . str_replace('{MCP}', AGENTS_MCP_URL, $c['code']); $out[] = ''; }
  if (!empty($c['note'])) { $out[] = $c['note']; $out[] = ''; }
}
$out[] = '## What to ask it: a 101';
$out[] = '';
$out[] = 'Ask in your own words; these are starting points. It answers and hands over a link. The person does the acting.';
foreach ($C['asks'] as $g) {
  $out[] = '';
  $out[] = '### ' . $g['group'];
  $out[] = '';
  foreach ($g['items'] as $a) $out[] = '- "' . $a['q'] . '" ' . $a['a'] . ' (tools: ' . $a['tools'] . ')';
}
$out[] = '';
$out[] = '## Good habits';
$out[] = '';
foreach ($C['habits'] as $r) $out[] = '- ' . $r;
$out[] = '';
$out[] = $C['later'];
$out[] = '';
echo implode("\n", $out);
