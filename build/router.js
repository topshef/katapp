// katui router — the Worker in front of the static katomia bundle (build/dist).
// Mirrors lab22's Apache rules (public_html/m/katomia/.htaccess + the root vhost) so the
// URLs people already share keep working on Cloudflare, plus shims for the lab22 PHP
// endpoints the static bundle lost (KATUI-SHIMS1). Route map:
//
//  ROOT-MOVE1 (owner 2026-10-31): katapp serves Katomia at the hostname ROOT. The files still
//  live under m/katomia/ in the bundle (so the old addresses keep their files); the URLs drop it.
//  page routes (clean URL → rendered shell; the shell's JS reads ids from the URL)
//   /, /welcome                        → m/katomia/index.html   (?skin=liquid|clay|bubble → index-<skin>.html)
//   /markets|circles|learn|host|create|binding|agents → m/katomia/<name>.html
//   /agents with Accept preferring text/markdown → m/katomia/agents.md (AGENT-HOME1: one address,
//                                        HTML for people, Markdown for agents; Vary: Accept on both)
//   /agents.md, /agents/tools, /llms.txt → m/katomia/agents.md | agents-tools.html | llms.txt
//   /advisor, /m/katomia/advisor        → 302 /agents (the page's old name, KATOMIA-MCP5)
//                                        (create?skin=basic → create-basic.html)
//   /game/<id>                         → m/katomia/game.html
//   /board/<id>                        → m/katomia/board.html
//   /trade/<id>                        → m/katomia/trade.html   (TRADE-BOX1: the simple trade view, look only)
//   /KEA/                              → m/katomia/KEA/index.html (KEA-WEB1; /KEA and /kea/ redirect)
//   /qa/                               → m/katomia/qa/index.html  (/qa redirects to the slash form,
//                                        so the dashboard's relative data/… fetches resolve)
//   /m, /m/                            → 302 /
//  the old page addresses (shared links, QR codes, bookmarks, advisor answers) → the same path
//  without /m/katomia, query kept: /m/katomia/board/t-trio → /board/t-trio. 302 while lab1 is
//  on trial — a browser caches a 301 for good, and with a rollback to the old layout (which
//  sends / to /m/katomia/) that cached 301 would loop. Flip OLDPAGE_CODE to 301 once it holds.
//   /m/katomia[/], /m/katomia/<page>, /m/katomia/(game|board)[/<id>], /m/katomia/KEA…, /m/katomia/qa[/],
//   /m/katomia/binding.php             → OLDPAGE_CODE to the root form
//  files: pages use RELATIVE asset paths, so at the root they ask for /katomia-core.js,
//  /assets/katomia-ring.svg, /KEA/kea-app.js, /qa/data/tests.json … Anything the bundle does not
//  have at the root is looked up under m/katomia/ (the fetch fallback at the bottom). Old
//  /m/katomia/<file> addresses are still real files, so a page cached before the move works.
//  sibling assets (under /game/<id> and /board/<id> the browser resolves relative paths one
//  level deep, so rewrite back to the m/katomia/ sibling — at the root and at the old prefix)
//   /(game|board|trade|agents)/<file>.<ext> → /m/katomia/<file>.<ext>
//   /m/katomia/(game|board)/<file>.<ext> → /m/katomia/<file>.<ext>
//  API — everything below is forwarded to the kpay-api-alias Worker over the HAPI SERVICE
//  BINDING (Workers cannot fetch sibling *.workers.dev URLs on the same account, error 1042).
//  The alias maps /hapi/<path> → <BACKEND_ORIGIN>/<path>.
//   /m/katomia/hapi/<x>                → /hapi/katomia/<x>   (.htaccess ^hapi/… → hapi.php → /katomia/<x>)
//   /m/katomia/hapi.php?action=X&qs    → /hapi/katomia/X?qs  (lab22 hapi.php convention, default create)
//   /hapi.php?action=X&qs              → /hapi/katomia/X?qs  (ROOT-MOVE1: KBASE + "/hapi.php" at the root.
//                                        The old /m/katomia API paths keep SERVING, never redirect:
//                                        a redirect turns a POST into a GET, so a cached page's call
//                                        would silently fail. Pages at the root call /hapi/katomia/<x>.)
//   /keaton/, /keaton/help/, /keaton/notes/<slug>/   → the Keaton dashboard and its notes
//   /future/v3…                        → 301 /keaton…      (KEATON-HOME1: the old home)
//   /future/?action=X&qs               → /hapi/kpool/X?qs    (lab22 future/kpool.php; board signing
//   /m/sign/?action=X&qs                                       reads tx bytes from /future/?action=txRead;
//                                                             the sign page lists via /m/sign/?action=txList)
//   /sign/ (SIGNPAGE-HOME1), /m/sign/, /future/ (no action) → m/sign/index.html; /keaton/?…txid=… → 302 /sign/?…  (SIGNPAGE-STATIC1: the external signing page,
//                                                             future/index_v2.php rendered at build; deep-link
//                                                             ?network=&txid=&pch= is read client-side)
//   /m/katomia/binding.php?…           → binding.html        (katomia-auth.js links the .php name)
//   /m/feedback/?product=…             → m/feedback/index.html (the feedback widget's fallback link)
//   /assets/css/style.css.php?ts       → /assets/css/style.php.css (site chrome, rendered at build)
//   /m/bid/explore/kpool?action=X&qs   → /hapi/kpool/X?qs    (the kpool WIDGET's own txRead path)
//   /hapi/<x>                          → /hapi/<x>           (root vhost /hapi/ reverse proxy: /hapi/ws,
//                                                             used when a page runs with HAPI_BASE "")
//   /kfeedback…, /feedback-widget.js   → same paths          (clean aliases on the alias Worker)
//   /legacy/deals/                     → legacy/deals/index.html   (LEGACY-DEALS1: the V1 deal
//   /legacy/deals/?action=X&qs         → /hapi/legacy/X?qs           archive lookup. Own top-level
//                                                                    prefix so ONE Cloudflare rule
//                                                                    gates the page and its API.)
//  local-only endpoints
//   /diag                              → /hapi/diag  (DIAG-SINK1: the backend keeps the client trail)
//   /kflow                             → 204  (lab22-local log drop; no backend equivalent)
//   /m/tools/glog/latest/*             → /m/tools/glog/src/* (glog ships no dist build)
//  config
//   /vendor/walletconnect/config.json  → static file with metadata.url/name patched to the
//     serving origin (what vendor/walletconnect/config.php does per request on lab22)
//
//  hand-through (KATAPP-SPLIT1) — pages that are not Katomia and stayed in phpjabbers
//   /keaton…, /deal…, /deals…, /legacy…, /future/v3…, /assets/js/page-feedback.js
//                                            → env.PAGES (the Worker that still builds them),
//                                               request unchanged; checked before route()
//
// Everything else is served straight from assets (html_handling = none: no auto redirects,
// so an asset named board.html never captures /board/<id> — that bit KATUI-HOME1).

const K = '/m/katomia';
// ROOT-MOVE1: how the old /m/katomia page addresses redirect to the root. 302 during the lab1
// trial (see the route map); 301 once the owner keeps the root layout.
const OLDPAGE_CODE = 302;
// the old page addresses, matched whole; the redirect target is the same path without K
const OLDPAGE = /^\/m\/katomia(?:\/?|\/(?:welcome|markets|circles|learn|host|create|binding|agents)\/?|\/(?:game|board)(?:\/[^/.]+)?\/?|\/(?:KEA|kea)(?:\/|\/index\.php|\/app\.html)?|\/qa\/?|\/binding\.php)$/;
// KATAPP-SPLIT1 (owner 2026-10-19): katapp is the Katomia front end alone. Keaton (/keaton and
// its old home /future/v3), the deal pages (/deal) and the V1 archive (/legacy) stayed in
// phpjabbers, so this Worker hands those paths, request unchanged, to the PAGES service binding —
// the Worker that still builds them — and the host answers them exactly as labs does. With no
// binding (local harnesses) they fall through to route() and 404 on the files katapp lacks.
// ROOT-MOVE1 (2026-10-31): plus what phpjabbers gained after the split, so lab1 answers every
// path labs does — /deals (SHOP-KBAR1, the GoMint shop) and /assets/js/page-feedback.js
// (FEEDBACK-TAG1, the feedback tag the handed-through pages load from THIS origin).
const HANDTHROUGH = /^\/(?:keaton|deal|deals|legacy)(?:\/|$)|^\/future\/v3(?:\/|$)|^\/assets\/js\/page-feedback\.js$/;
export const handThrough = (url) => HANDTHROUGH.test(url.pathname);
const PAGES = new Set(['welcome', 'markets', 'circles', 'learn', 'host', 'create', 'binding', 'agents']);
// AGENT-HOME1 (owner 2026-12-10): the agent home. The old /advisor address (and its /m/katomia form,
// matched first so it is one hop, not two) redirects here: advisor answers and the FAQ linked it.
const ADVISOR_OLD = /^(?:\/m\/katomia)?\/advisor\/?$/;
// Content negotiation: an agent that asks for Markdown first (Claude Code's fetch sends
// "text/markdown, text/html, */*") gets the page's Markdown twin at the same address.
export function wantsMarkdown(accept) {
  let md = -1, html = -1;
  for (const part of String(accept || '').toLowerCase().split(',')) {
    const [type, ...params] = part.trim().split(';');
    const qp = params.map(x => x.trim()).find(x => x.startsWith('q='));
    const q = qp ? parseFloat(qp.slice(2)) : 1;
    if (Number.isNaN(q)) continue;
    if (type === 'text/markdown' || type === 'text/x-markdown') md = Math.max(md, q);
    else if (type === 'text/html') html = Math.max(html, q);
  }
  return md > 0 && md >= html;
}
const LANDING_SKINS = new Set(['liquid', 'clay', 'bubble']);
// The alias's own path allowlist is [A-Za-z0-9/_~-]: no dots, so "..", hidden files and
// traversal are unexpressible (same SAFE BY OMISSION rule as the .htaccess hapi rule).
// SIDECIRCLE-PATH1 (2026-11-10): `~` added here and in the alias (phpjabbers api-alias/worker.js) —
// side-circle ids are <parent>~<n> (m-prop~18), and /hapi/katomia/game/m-prop~18 answered 404.
const KHAPI = /^\/m\/katomia\/hapi\/([A-Za-z0-9/_~-]+)\/?$/;
const RHAPI = /^\/hapi\/([A-Za-z0-9/_~-]+)\/?$/;
const ACTION = /^[A-Za-z0-9_-]+$/;
// TRADE-BOX1 (owner 2026-12-08): `trade` joins game and board in both patterns below. It is NOT in
// OLDPAGE on purpose: the page was born at the root, so no /m/katomia/trade/<id> address ever existed.
const SIBLING = /^(?:\/m\/katomia)?\/(?:game|board|trade|agents)\/(.+\.[^/]+)$/;   // [/m/katomia]/game/<any>.<ext>; AGENT-HOME1: /agents/tools asks for ../katomia.css as /agents/katomia.css
const IDPAGE = /^\/(game|board|trade)(?:\/([^/.]+))?\/?$/;            // game, board, trade, or …/<id> (ROOT-MOVE1: at the root)
// The kpool widget's txRead is hardcoded to this absolute path (model.js), which lab22
// served via m/bid/explore/.htaccess `^kpool$ -> kpool.php` -> <backend>/kpool/<action>.
// Missing it cost a real signing flow: the tx signs and submits fine, but the status
// readback 404s, so the board never repaints the signature green (2026-09-03).
const KPOOL = /^\/m\/bid\/explore\/kpool(\.php)?$/;
// SIGNPAGE-STATIC1: /m/sign/ is lab22's `require /future/index.php` shim, so both spellings are
// the same page AND the same ?action= proxy (future/index.php dispatches to kpool.php on action).
// KEATON-HOME1 (2026-09-21): the dashboard lives at /keaton/ — KEATON is the name of a signer
// instance (KEA stays the module name), and the page was never a version of /future. Every
// /future/v3* address 301s to the /keaton equivalent below, permanently, because those links
// are in notes, READMEs and other people's bookmarks.
// SIGNER-SLASH1 (2026-09-17): these match the SLASH form only. The bare /future/v3 used to
// match too and served the same page — but the page resolved its API base relatively, as
// `new URL('../')`, which is /future/ from /future/v3/ and / from /future/v3. Without the
// slash every call went to /?action=… , which 302s to the katomia home page, so the dashboard
// parsed HTML as JSON and reported "could not reach the pool" while every endpoint was fine.
// A directory-style page has to have its trailing slash; the bare form redirects to it below,
// exactly as /qa and /m/katomia/KEA already do.
const SIGNERVIEW = /^\/keaton(?:\/|\/index\.html)$/;    // SIGNER-VIEW1: the signer view
const SIGNERHELP = /^\/keaton\/help(?:\/|\/index\.html)$/;  // SIGNER-VIEW1: how Keaton works
const SIGNERBIZ  = /^\/keaton\/help\/business(?:\/|\/index\.html)$/;  // the same, in business terms
// NOTES-CHROME1: the working notes — design notes and post-mortems, one directory each, so the
// set can grow without touching this file again. Served at /keaton/notes/<slug>/.
const SIGNERNOTE  = /^\/keaton\/notes(?:\/|\/index\.html)$/;
// the old home, matched whole so one rule redirects the page, the help, the notes and anything
// else that was under it — with its query string, which the redirect below preserves
const OLDHOME = /^\/future\/v3(?:\/(.*))?$/;
// DEAL-CONVERT1: the v1 → v2 deal converter, a static page + a bundled module beside it.
// LEGACY-DEALS1: the V1 deal archive lookup. Its own top-level prefix on purpose — the page
// AND every call it makes live under /legacy, so one Cloudflare rule gates the whole feature
// without touching code, and removing the feature is deleting these lines plus the directory.
// Same ?action= convention as the v3 pages: /legacy/deals/?action=search → /hapi/legacy/search.
const LEGACYDEALS = /^\/legacy\/deals(?:\/|\/index\.html)$/;
const SIGNERNOTES = /^\/keaton\/notes\/([a-z0-9-]+)(?:\/|\/index\.html)$/;
// DEALPAGE1: /deal/ — look a deal up by id. Deliberately at the ROOT, not under the
// dashboard: a deal is not a Keaton view, it is the document every signer answers to, and it
// is read by people who are not running one. It is not a signer view, so it needs no ?action=
// proxy — it calls /hapi/kpool/... and the publishers' catalogues directly.
const DEALPAGE = /^\/deal(?:\/|\/index\.html)$/;
// KATOMIC1: the script editor and its spec, beside the deal page — you write a deal whether
// or not you run a signer, so neither belongs under /keaton/ (the dashboard).
const DEALEDIT = /^\/deal\/edit(?:\/|\/index\.html)$/;
const DEALCONV = /^\/deal\/convert(?:\/|\/index\.html)$/;
const DEALSPEC = /^\/deal\/edit\/spec(?:\/|\/index\.html)$/;
// SIGNPAGE-HOME1 (KIX #9179, owner 2026-12-03): the general signing page has its own address,
// /sign/?network=&txid=&pch=. Same page and same ?action= proxy as /m/sign/ (the page has
// <base href="/"> and lists via `${location.pathname}?action=txList`, so it works unchanged here).
const SIGNPAGE = /^\/(?:m\/sign|future|sign)(?:\/|\/index\.php)?$/;
// SIGNPAGE-HOME1: signing is not Keaton's job (owner 2026-11-26: "Keaton is not what that is";
// Monty B62 16:36: "we still need to get this pop up not to show on Keaton"). Every "sign this"
// link used to be /keaton/?network=&txid=&pch= (xproof's SIGN_PAGE), which popped the signing
// modal over the signers' dashboard. Those links are out there, so they keep working: a /keaton
// address that names a txid goes to /sign/ with its whole query string. /keaton/ without one is
// still the dashboard. Checked BEFORE the hand-through, since /keaton itself is phpjabbers'.
const KEATON_SIGN = /^\/keaton(?:\/|\/index\.html)?$/;
export const oldSignLink = (url) => KEATON_SIGN.test(url.pathname) && url.searchParams.has('txid');
const GLOG = /^\/m\/tools\/glog\/latest\/(.+)$/;
const BRANDS = [
  ['gomint.me',   { name: 'GoMint',  description: 'Tokenizing the future' }],
  // WC-ICON1 (2026-11-10, for the HashPack listing of app.katomia.com): the icon a wallet shows in its
  // pairing prompt. A PNG (wallet apps do not all draw SVG) of the site's ring mark, katomia-ring.svg.
  ['katomia.com', { name: 'Katomia', description: 'Multi-party value exchange on Hedera', icon: '/assets/katomia-icon-256.png' }],
  ['katomic.org', { name: 'Katomia', description: 'Multi-party value exchange on Hedera', icon: '/assets/katomia-icon-256.png' }],
];

function asset(env, request, url, path) {
  return env.ASSETS.fetch(new Request(new URL(path + url.search, url), request));
}

// AGENT-HOME1: one address, two forms. Serve the Markdown twin to a request that prefers it, set the
// type a .md/.txt file needs (the asset store may not know text/markdown), and say Vary: Accept so a
// cache never hands a person the Markdown or an agent the HTML.
async function typedAsset(env, request, url, r) {
  const md = r.negotiate && wantsMarkdown(request.headers.get('accept'));
  const res = await asset(env, request, url, md ? r.negotiate : r.path);
  const out = new Response(res.body, res);
  if (md) out.headers.set('content-type', 'text/markdown; charset=utf-8');
  else if (r.type) out.headers.set('content-type', r.type);
  if (r.negotiate) out.headers.append('vary', 'Accept');
  if (md || r.type) out.headers.set('access-control-allow-origin', '*');
  return out;
}

async function proxyAlias(env, request, url, path, search = url.search) {
  const target = new URL(path + search, env.ALIAS_ORIGIN || 'https://api.katomia.com');
  const headers = new Headers(request.headers);
  headers.set('X-Forwarded-Host', url.host);   // backend-built permalinks point at THIS origin
  const init = { method: request.method, headers, redirect: 'manual' };
  if (!['GET', 'HEAD'].includes(request.method)) { init.body = request.body; init.duplex = 'half'; }  // duplex: Node's fetch needs it for stream bodies; Workers ignore it
  const req = new Request(target, init);
  return env.HAPI ? env.HAPI.fetch(req) : fetch(req);   // binding in production; plain fetch only for local harnesses
}

// lab22's ?action= proxy convention → the alias's path convention
function actionRoute(url, base, defAction) {
  const q = new URLSearchParams(url.search);
  const action = q.get('action') || defAction;
  q.delete('action');
  q.delete('hapi_base');   // admin-only override; kpool.php never forwarded it upstream either
  if (!ACTION.test(action)) return { kind: 'bad' };
  const qs = q.toString();
  return { kind: 'alias', path: base + action, search: qs ? '?' + qs : '' };
}

async function wcConfig(env, request, url) {
  const res = await asset(env, request, url, '/vendor/walletconnect/config.json');
  if (!res.ok) return res;
  let cfg;
  try { cfg = await res.json(); } catch { return res; }
  cfg.metadata = cfg.metadata || {};
  cfg.metadata.url = url.origin;
  for (const [suffix, brand] of BRANDS)
    if (url.hostname.endsWith(suffix)) {
      cfg.metadata.name = brand.name; cfg.metadata.description = brand.description;
      if (brand.icon && !(cfg.metadata.icons || []).length) cfg.metadata.icons = [url.origin + brand.icon];
      break;
    }
  return new Response(JSON.stringify(cfg, null, 2), {
    headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'cache-control': 'no-cache' },
  });
}

export function route(url) {
  // { kind: 'asset', path } | { kind: 'alias', path, search? } | { kind: 'wc' } | { kind: 'redirect', to }
  // | { kind: 'empty' } | { kind: 'bad' } | null (plain asset)
  const p = url.pathname;
  let m;
  if (oldSignLink(url)) return { kind: 'redirect', to: '/sign/' };   // SIGNPAGE-HOME1 (query rides along)
  // ROOT-MOVE1: Katomia's pages at the root; every old /m/katomia page address redirects there
  if (p === '/m' || p === '/m/') return { kind: 'redirect', to: '/' };
  if (ADVISOR_OLD.test(p)) return { kind: 'redirect', to: '/agents', code: 302 };   // AGENT-HOME1
  if (OLDPAGE.test(p)) return { kind: 'redirect', to: p.slice(K.length) || '/', code: OLDPAGE_CODE };
  if (p === '/agents' || p === '/agents/') return { kind: 'asset', path: K + '/agents.html', negotiate: K + '/agents.md' };
  if (p === '/agents.md') return { kind: 'asset', path: K + '/agents.md', type: 'text/markdown; charset=utf-8' };
  if (p === '/agents/tools' || p === '/agents/tools/') return { kind: 'asset', path: K + '/agents-tools.html' };
  if (p === '/llms.txt') return { kind: 'asset', path: K + '/llms.txt', type: 'text/plain; charset=utf-8' };
  if (p === '/' || p === '/welcome' || p === '/welcome/') {
    const skin = url.searchParams.get('skin');
    return { kind: 'asset', path: K + (skin && LANDING_SKINS.has(skin) ? `/index-${skin}.html` : '/index.html') };
  }
  if ((m = p.match(/^\/([a-z]+)\/?$/)) && PAGES.has(m[1])) {
    if (m[1] === 'create' && url.searchParams.get('skin') === 'basic') return { kind: 'asset', path: K + '/create-basic.html' };
    return { kind: 'asset', path: K + `/${m[1]}.html` };
  }
  if (p === '/qa') return { kind: 'redirect', to: '/qa/' };
  if (p === '/qa/') return { kind: 'asset', path: K + '/qa/index.html' };
  // KEA-WEB1: the KEA web app (the browser body of the signer) — index.php renders to KEA/index.html
  if (p === '/KEA' || p === '/kea' || p === '/kea/') return { kind: 'redirect', to: '/KEA/' };
  if (p === '/KEA/' || p === '/KEA/index.php' || p === '/KEA/app.html') return { kind: 'asset', path: K + '/KEA/index.html' };
  if ((m = p.match(KHAPI))) return { kind: 'alias', path: '/hapi/katomia/' + m[1] };
  if (p === K + '/hapi.php' || p === '/hapi.php') return actionRoute(url, '/hapi/katomia/', 'create');   // 'create' = hapi.php's own default
  // SIGNER-VIEW1: the dashboard, a plain static page, and its help and notes.
  // KEATON-HOME1: its old home under /future/v3 redirects here PERMANENTLY — matched before
  // everything else it could fall into, SIGNPAGE's /future prefix included. /future/v3/convert
  // kept its own destination (DEAL-CONVERT2) and is matched first.
  // SIGNER-SLASH1: the slash-less forms, so a directory page always gets its trailing slash.
  if (/^\/future\/v3\/convert(?:\/|\/index\.html)?$/.test(p)) return { kind: 'redirect', to: '/deal/convert/', code: 301 };
  if ((m = p.match(OLDHOME))) return { kind: 'redirect', to: '/keaton/' + (m[1] || ''), code: 301 };
  if (p === '/keaton')               return { kind: 'redirect', to: '/keaton/' };
  if (p === '/keaton/help')          return { kind: 'redirect', to: '/keaton/help/' };
  if (p === '/keaton/help/business') return { kind: 'redirect', to: '/keaton/help/business/' };
  if (p === '/keaton/notes')         return { kind: 'redirect', to: '/keaton/notes/' };
  if (p === '/deal/convert') return { kind: 'redirect', to: '/deal/convert/' };
  if (DEALCONV.test(p)) return { kind: 'asset', path: '/deal/convert/index.html' };
  if (/^\/keaton\/notes\/[a-z0-9-]+$/.test(p)) return { kind: 'redirect', to: p + '/' };
  if (SIGNERNOTES.test(p)) return { kind: 'asset', path: '/keaton/notes/' + SIGNERNOTES.exec(p)[1] + '/index.html' };
  if (SIGNERNOTE.test(p))  return { kind: 'asset', path: '/keaton/notes/index.html' };
  if (SIGNERBIZ.test(p))  return { kind: 'asset', path: '/keaton/help/business/index.html' };
  if (SIGNERHELP.test(p)) return { kind: 'asset', path: '/keaton/help/index.html' };
  // the dashboard reads the pass-through at /future/ (SIGNPAGE below), so ?action= here is
  // only the old relative habit — kept working rather than left to 404
  if (SIGNERVIEW.test(p)) return url.searchParams.has('action')
    ? actionRoute(url, '/hapi/kpool/', '')
    : { kind: 'asset', path: '/keaton/index.html' };
  if (p === '/deal') return { kind: 'redirect', to: '/deal/' };
  if (p === '/deal/edit') return { kind: 'redirect', to: '/deal/edit/' };
  if (p === '/deal/edit/spec') return { kind: 'redirect', to: '/deal/edit/spec/' };
  if (DEALSPEC.test(p)) return { kind: 'asset', path: '/deal/edit/spec/index.html' };
  if (DEALEDIT.test(p)) return { kind: 'asset', path: '/deal/edit/index.html' };
  if (DEALPAGE.test(p)) return { kind: 'asset', path: '/deal/index.html' };
  if (p === '/legacy/deals') return { kind: 'redirect', to: '/legacy/deals/' };
  if (LEGACYDEALS.test(p)) return url.searchParams.has('action')
    ? actionRoute(url, '/hapi/legacy/', '')
    : { kind: 'asset', path: '/legacy/deals/index.html' };
  if (SIGNPAGE.test(p)) return url.searchParams.has('action') ? actionRoute(url, '/hapi/kpool/', '') : { kind: 'asset', path: '/m/sign/index.html' };
  if (p === '/binding.php') return { kind: 'asset', path: K + '/binding.html' };   // ROOT-MOVE1 (the old address redirects above)
  if (/^\/m\/feedback(?:\/|\/index\.php)?$/.test(p)) return { kind: 'asset', path: '/m/feedback/index.html' };   // widget fallback link
  if (p === '/assets/css/style.css.php') return { kind: 'asset', path: '/assets/css/style.php.css' };
  if (KPOOL.test(p)) return actionRoute(url, '/hapi/kpool/', 'txList');
  if ((m = p.match(RHAPI))) return { kind: 'alias', path: '/hapi/' + m[1] };
  if (p === '/feedback-widget.js' || p.startsWith('/kfeedback')) return { kind: 'alias', path: p };
  if (p === '/diag') return { kind: 'alias', path: '/hapi/diag' };
  if (p === '/m/katomia/qa/results.php' || p === '/qa/results.php') return { kind: 'alias', path: '/hapi/qa/results' };   // QA-EVENTS1: kwallet.html's verdict feed, now served by the backend   // DIAG-SINK1: client diag beacons → backend data/diag
  if (p === '/kflow') return { kind: 'empty' };
  if ((m = p.match(GLOG))) return { kind: 'asset', path: '/m/tools/glog/src/' + m[1] };
  if ((m = p.match(SIBLING))) return { kind: 'asset', path: K + '/' + m[1] };
  // NAV-BOOKPATH1 R2 (owner 2026-11-10: "the ring view flag only works when it says board … I have to put
  // the ring view equals 1 and then change game to board"): an order book's page is /game/<id>; its ring
  // view lives on the board, so /game/<id>?ringview=1 goes there (the query string rides along).
  if ((m = p.match(/^\/game\/([^/.]+)\/?$/)) && url.searchParams.has('ringview')) return { kind: 'redirect', to: '/board/' + m[1] };
  if ((m = p.match(IDPAGE))) return { kind: 'asset', path: K + `/${m[1]}.html` };
  if (p === '/vendor/walletconnect/config.json') return { kind: 'wc' };
  return null;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // SIGNPAGE-HOME1: an old /keaton/?txid= signing link goes to /sign/ before /keaton is handed through
    if (oldSignLink(url)) return Response.redirect(new URL('/sign/' + url.search, url), 302);
    if (env.PAGES && handThrough(url)) return env.PAGES.fetch(request);   // KATAPP-SPLIT1
    const r = route(url);
    if (!r) {
      const res = await env.ASSETS.fetch(request);
      // ROOT-MOVE1: a file the bundle does not have at the root is Katomia's, from a page at the
      // root asking relatively (/katomia-core.js, /assets/katomia-ring.svg, /KEA/kea-app.js,
      // /qa/data/tests.json). Not under /m/: those are real prefixes with their own files.
      if (res.status !== 404 || url.pathname.startsWith('/m/')) return res;
      return asset(env, request, url, K + url.pathname);
    }
    switch (r.kind) {
      case 'redirect': return Response.redirect(new URL(r.to + url.search, url), r.code || 302);
      case 'asset':    return r.negotiate || r.type ? typedAsset(env, request, url, r) : asset(env, request, url, r.path);
      case 'alias':    return proxyAlias(env, request, url, r.path, r.search);
      case 'wc':       return wcConfig(env, request, url);
      case 'empty':    return new Response(null, { status: 204 });
      case 'bad':      return new Response('bad action', { status: 400 });
    }
  },
};
