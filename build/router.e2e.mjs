// Worker-level test of build/dist + router.js without the Cloudflare runtime:
//   node build/router.e2e.mjs            → asserts the deployed contract, exits non-zero on failure
//   node build/router.e2e.mjs --serve    → serves the bundle on http://127.0.0.1:8787 through
//                                          the same router (for Playwright / eyeballing)
// env.ASSETS is emulated over build/dist; the alias hop is captured (never sent) so the test
// proves WHAT the Worker would forward, not whether the backend is up.
import worker from './router.js';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import assert from 'node:assert/strict';

const DIST = new URL('./dist/', import.meta.url).pathname;
const TYPES = { '.png': 'image/png', '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };

const ASSETS = { async fetch(req) {
  const p = decodeURIComponent(new URL(req.url).pathname);
  const f = path.join(DIST, p);
  if (!f.startsWith(DIST)) return new Response('forbidden', { status: 403 });
  try {
    if (!(await stat(f)).isFile()) throw 0;
    return new Response(await readFile(f), { headers: { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' } });
  } catch { return new Response('not found', { status: 404 }); }
} };

const forwarded = [];
const env = { ASSETS, ALIAS_ORIGIN: 'https://api.katomia.com',
  HAPI: { async fetch(req) { forwarded.push({ url: req.url, method: req.method, body: await req.text(), xfh: req.headers.get('x-forwarded-host') });
           return new Response('{"stub":true}', { headers: { 'content-type': 'application/json' } }); } } };

const call = (p, init, origin = 'https://katui.example') => worker.fetch(new Request(origin + p, init), env);

if (process.argv.includes('--serve')) {
  createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const r = await call(req.url, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }, 'http://' + (req.headers.host || '127.0.0.1:8787'));
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
  }).listen(8787, '127.0.0.1', () => console.log('katui bundle on http://127.0.0.1:8787 (alias calls stubbed)'));
} else {
  let r;
  // ROOT-MOVE1: Katomia at the root; the old page addresses redirect there with the query kept
  r = await call('/qa'); assert.equal(r.status, 302); assert.equal(new URL(r.headers.get('location')).pathname, '/qa/');
  for (const [from, to] of [['/m/katomia/', '/'], ['/m/katomia', '/'], ['/m/katomia/board/t-trio?skin=ring16', '/board/t-trio?skin=ring16'],
      ['/m/katomia/create?skin=basic', '/create?skin=basic'], ['/m/katomia/qa/', '/qa/'], ['/m/katomia/KEA/', '/KEA/'], ['/m', '/']]) {
    r = await call(from); assert.equal(r.status, 302, from);
    const loc = new URL(r.headers.get('location')); assert.equal(loc.pathname + loc.search, to, from);
  }
  r = await call('/m/katomia/qa/data/tests.json'); assert.equal(r.status, 200);
  r = await call('/qa/data/tests.json'); assert.equal(r.status, 200);
  for (const [p, needle] of [
    ['/',                         'Katomia'],
    ['/create',                   'Create your own circle'],
    ['/create?skin=basic',        'class="form kf skin-basic"'],
    ['/circles',                  'Katomia'],
    ['/host',                     'Katomia'],
    ['/learn',                    'Katomia'],
    ['/markets',                  'Katomia'],
    ['/agents',                   'Katomia'],
    ['/agents/tools',             'Katomia'],
    ['/agents/katomia.css',       ''],
    ['/game/AbC123',              'HAPI_BASE: "api.katomia.com/hapi"'],
    ['/board/AbC123',             'HAPI_BASE: "api.katomia.com/hapi"'],
    // TRADE-BOX1: the simple trade view, its script (which must stay look-only) and a sibling asset
    ['/trade/t-fx-brlgbp',        'id="tradeBox"'],
    ['/trade/t-fx-brlgbp',        'id="tbCta" type="button" disabled'],
    ['/trade/katomia-trade.js',   'restingOffers'],
    ['/trade/kemoji.js',          ''],
    ['/KEA/',                     '<html'],
    ['/qa/',                      'data/tests.json'],
    ['/qa/tests.html',            '<html'],
    ['/board/kemoji.js',          ''],
    ['/katomia-core.js',          'getGameId'],
    ['/katomia.css',              ''],
    ['/assets/katomia-ring.svg',  '<svg'],
    ['/footer.html',              ''],
    ['/build-info.json',          'source_sha'],
    // FELT-NUMBER1: the digit face, from katomia-board.css at the root and under /board/<id>
    ['/assets/fonts/felt-digits.woff2', 'wOF2'],
    ['/board/assets/fonts/felt-digits.woff2', 'wOF2'],
    // the old file addresses keep working for a page cached before the move
    ['/m/katomia/katomia-core.js', 'getGameId'],
    ['/m/katomia/board/kemoji.js', ''],
    ['/m/katomia/footer.html',    ''],
    ['/vendor/kpay/kpool_widget/config.js', 'HAPI_BASE: "api.katomia.com/hapi"'],
    // SIGNPAGE-STATIC1: the external signing page + the site chrome it pulls in
    ['/m/sign/?network=testnet&txid=0.0.1@2.3&pch=abc', '<base href="/">'],
    ['/future/',                  'kpool_widget/bootstrap.js'],
    ['/binding.php?network=testnet&accountId=0.0.1879', 'hapi.php?action=bindings'],
    ['/assets/css/style.css.php?1', ''],
    ['/future/future.css',        ''],
    ['/vendor/bootstrap/css/bootstrap.min.css', ''],
    ['/vendor/jquery/jquery.min.js', ''],
  ]) {
    r = await call(p); const body = await r.text();
    assert.equal(r.status, 200, `${p} → ${r.status}`);
    assert.ok(body.includes(needle), `${p}: expected to contain ${JSON.stringify(needle)}`);
    assert.ok(!/<\?php|<\?=/.test(body), `${p}: unrendered PHP`);
  }
  // every page shell references the alias, never a backend host and never lab22
  for (const p of ['/', '/create', '/board/x', '/game/x', '/trade/x', '/circles', '/host', '/m/sign/']) {
    const body = await (await call(p)).text();
    assert.ok(!/hapi2\.hbar\.live|lab22\.kpay\.uk|127\.0\.0\.1/.test(body), `${p}: leaks a backend/lab/render host`);
  }
  // ROOT-MOVE1: the root pages link the root and call the API by its root name — no page
  // link, asset or API call is left pointing under /m/katomia (only the both-layouts path tests)
  for (const p of ['/', '/create', '/board/x', '/game/x', '/trade/x', '/circles', '/host', '/learn', '/markets', '/agents', '/agents/tools']) {
    const body = (await (await call(p)).text()).replace(/location\.pathname\.startsWith\("\/m\/katomia"\)[^\n]*/g, '').replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\//g, '');
    assert.ok(!/["'`(]\/m\/katomia/.test(body), `${p}: still links under /m/katomia: ${(body.match(/.{0,60}["'`(]\/m\/katomia.{0,40}/) || [''])[0]}`);
  }
  assert.ok((await (await call('/circles')).text()).includes('"/hapi/katomia/games"'), '/circles lists games from /hapi/katomia/games');
  assert.ok((await (await call('/create')).text()).includes('"/hapi/katomia/create"'), '/create posts to /hapi/katomia/create');
  // AGENT-HOME1: one address, HTML for people and Markdown for agents, each saying Vary: Accept;
  // the Markdown twin and llms.txt carry the connect address; the old /advisor redirects
  r = await call('/agents'); assert.match(r.headers.get('content-type') || '', /text\/html/); assert.match(r.headers.get('vary') || '', /Accept/);
  assert.ok((await r.text()).includes('https://labs.katomia.com/hapi/mcp'), '/agents shows the connect address');
  r = await call('/agents', { headers: { accept: 'text/markdown, text/html, */*' } });
  assert.match(r.headers.get('content-type') || '', /text\/markdown/); assert.match(r.headers.get('vary') || '', /Accept/);
  let md = await r.text(); assert.ok(md.startsWith('# Connect your agent to Katomia'), '/agents as Markdown'); assert.ok(md.includes('https://labs.katomia.com/hapi/mcp'));
  assert.ok(!/<[a-z]/i.test(md), '/agents.md has no HTML in it');
  r = await call('/agents.md'); assert.match(r.headers.get('content-type') || '', /text\/markdown/); assert.equal(await r.text(), md, '/agents.md = /agents as Markdown');
  r = await call('/llms.txt'); assert.match(r.headers.get('content-type') || '', /text\/plain/);
  const llms = await r.text(); assert.ok(llms.startsWith('# Katomia\n\n> '), 'llms.txt: H1 then a blockquote (llmstxt.org)'); assert.ok(llms.includes('/agents.md'));
  for (const old of ['/advisor', '/m/katomia/advisor']) { r = await call(old); assert.equal(r.status, 302, old); assert.equal(new URL(r.headers.get('location')).pathname, '/agents', old); }
  assert.ok((await (await call('/learn')).text()).includes('href="/agents"'), '/learn FAQ links the agent home');
  // domain-aware walletconnect config
  const wc = await (await call('/vendor/walletconnect/config.json')).json();
  assert.equal(wc.metadata.url, 'https://katui.example');
  assert.deepEqual(wc.metadata.icons, [], 'no brand, no icon');
  // APP-DOMAIN1 + WC-ICON1: on a Katomia host the wallet sees that host, the Katomia name and a PNG icon that serves
  const wcApp = await (await call('/vendor/walletconnect/config.json', undefined, 'https://app.katomia.com')).json();
  assert.equal(wcApp.metadata.url, 'https://app.katomia.com');
  assert.equal(wcApp.metadata.name, 'Katomia');
  assert.deepEqual(wcApp.metadata.icons, ['https://app.katomia.com/assets/katomia-icon-256.png']);
  const icon = await call('/assets/katomia-icon-256.png', undefined, 'https://app.katomia.com');
  assert.equal(icon.status, 200, 'the WalletConnect icon serves');
  assert.match(icon.headers.get('content-type') || '', /image\/png/);
  // same-origin API: the create form POSTs /hapi/katomia/create (ROOT-MOVE1; it was ./hapi/create
  // under /m/katomia) → alias /hapi/katomia/create (= backend /katomia/create), body intact
  r = await call('/hapi/katomia/create', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"name":"qa"}' });
  assert.equal(r.status, 200);
  assert.deepEqual(forwarded.at(-1), { url: 'https://api.katomia.com/hapi/katomia/create', method: 'POST', body: '{"name":"qa"}', xfh: 'katui.example' });
  // the root hapi.php shim (KBASE "" + "/hapi.php") reaches the same backend route, POST body intact
  r = await call('/hapi.php?action=assets', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"a":1}' });
  assert.deepEqual(forwarded.at(-1), { url: 'https://api.katomia.com/hapi/katomia/assets', method: 'POST', body: '{"a":1}', xfh: 'katui.example' });
  // the old API addresses SERVE (never redirect: a redirect turns a cached page's POST into a GET)
  r = await call('/m/katomia/hapi/create', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"name":"qa"}' });
  assert.equal(r.status, 200);
  assert.deepEqual(forwarded.at(-1), { url: 'https://api.katomia.com/hapi/katomia/create', method: 'POST', body: '{"name":"qa"}', xfh: 'katui.example' });
  await call('/m/katomia/hapi/entities?network=testnet');
  assert.equal(forwarded.at(-1).url, 'https://api.katomia.com/hapi/katomia/entities?network=testnet');
  await call('/m/katomia/hapi.php?action=games');
  assert.equal(forwarded.at(-1).url, 'https://api.katomia.com/hapi/katomia/games');
  await call('/m/sign/?action=txList&network=testnet&since=600&until=600');
  assert.equal(forwarded.at(-1).url, 'https://api.katomia.com/hapi/kpool/txList?network=testnet&since=600&until=600');
  r = await call('/m/sign/?action=txSave', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"network":"testnet"}' });
  assert.equal(forwarded.at(-1).url, 'https://api.katomia.com/hapi/kpool/txSave');
  assert.equal(forwarded.at(-1).body, '{"network":"testnet"}');
  await call('/future/?action=txRead&txid=0.0.1@2');
  assert.equal(forwarded.at(-1).url, 'https://api.katomia.com/hapi/kpool/txRead?txid=0.0.1%402');
  // the widget's hardcoded txRead path must reach the same backend route, or a signed tx
  // never gets its status read back and the board stays orange
  await call('/m/bid/explore/kpool?action=txRead&network=testnet&txid=0.0.1-2-3&detail=1');
  assert.equal(forwarded.at(-1).url, 'https://api.katomia.com/hapi/kpool/txRead?network=testnet&txid=0.0.1-2-3&detail=1');
  r = await call('/m/katomia/hapi.php?action=..'); assert.equal(r.status, 400);
  r = await call('/diag', { method: 'POST', body: '{"k":"board:result:shown"}' }); assert.equal(r.status, 200);
  assert.equal(forwarded.at(-1).url, 'https://api.katomia.com/hapi/diag');
  assert.equal(forwarded.at(-1).body, '{"k":"board:result:shown"}');
  r = await call('/m/katomia/build-info.json'); assert.equal(r.status, 200); assert.ok((await r.json()).source_sha);
  await call('/feedback-widget.js');
  assert.equal(forwarded.at(-1).url, 'https://api.katomia.com/feedback-widget.js');
  r = await call('/m/katomia/hapi/../x'); assert.equal(r.status, 404);
  r = await call('/m/katomia/nope'); assert.equal(r.status, 404);
  // KATAPP-SPLIT1: with a PAGES binding, the pages that stayed in phpjabbers are handed through
  // untouched (method, URL, body) and Katomia's own routes never are
  const handed = [];
  const envP = { ...env, PAGES: { async fetch(req) { handed.push({ url: req.url, method: req.method, body: await req.text() }); return new Response('pages'); } } };
  const callP = (p, init) => worker.fetch(new Request('https://lab1.example' + p, init), envP);
  r = await callP('/keaton/notes/bots/'); assert.equal(await r.text(), 'pages');
  assert.equal(handed.at(-1).url, 'https://lab1.example/keaton/notes/bots/');
  r = await callP('/legacy/deals/?action=search&id=35d71e'); assert.equal(handed.at(-1).url, 'https://lab1.example/legacy/deals/?action=search&id=35d71e');
  r = await callP('/deal/edit/', { method: 'POST', body: 'x=1' }); assert.equal(handed.at(-1).method, 'POST'); assert.equal(handed.at(-1).body, 'x=1');
  const before = handed.length;
  r = await callP('/'); assert.equal(r.status, 200);
  r = await callP('/board/t-trio'); assert.equal(r.status, 200);
  r = await callP('/m/sign/'); assert.equal(r.status, 200);
  // SIGNPAGE-HOME1: the signing page at its own address, and an old /keaton signing link sent
  // there (query intact) instead of being handed to the Keaton dashboard
  r = await callP('/sign/?network=testnet&txid=0.0.1@2.3'); assert.equal(r.status, 200);
  assert.match(await r.text(), /<base href="\/">/);
  r = await callP('/keaton/?network=testnet&since=900&auto=60&txid=0.0.1@2.3&pch=abc');
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), 'https://lab1.example/sign/?network=testnet&since=900&auto=60&txid=0.0.1@2.3&pch=abc');
  assert.equal(handed.length, before, 'Katomia routes must not be handed through');
  r = await callP('/keaton/?network=testnet'); assert.equal(await r.text(), 'pages', 'the dashboard without a txid is still Keaton');
  console.log('router e2e: bundle + Worker contract OK');
}
