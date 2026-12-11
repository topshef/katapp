// qa/board/inset.mjs — MOBILE-INSET1 (KIX klab-2 #5749, owner 2026-12-11): Chrome on Android's
// bottom toolbar / gesture bar must never sit over a Katomia control.
//
//   node qa/board/inset.mjs            AUDIT=1 node qa/board/inset.mjs  (list every bottom element, pass or fail)
//
// Phone emulation (Pixel 7) over the BUILT bundle (build/dist) through the real route map. Chrome's own
// bottom UI is simulated with DevTools' safe-area override (bottom inset INSET px), which is what Chrome
// reports to a page drawn edge-to-edge (viewport-fit=cover). The rule is kmigrate's "nothing that pops up
// may cover a control", applied to Chrome's UI: for every visible control inside a fixed or sticky element
// (bottom bars, the trade box, sheets, the ☰ menu, toasts, chat), its middle must be above the strip
// Chrome covers, and elementFromPoint there must be the control (or inside it). Each page is checked with
// the inset off and on, and must say viewport-fit=cover so Chrome reports the inset at all.
import { chromium, devices } from 'playwright'
import { readFileSync, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { route } from '../../build/router.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const DIST = resolve(ROOT, process.env.DIST || 'build/dist')
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' }
const SILENT = 110   // MOBILE-INSET2: Chrome's bottom toolbar on the owner's Samsung, which the page is never told about
const INSET = 56   // UNCERTAIN: a bottom toolbar plus gesture bar is about this tall on a Pixel; any value tests the rule
let failed = 0, total = 0
const ok = (c, m, x) => { total++; if (c) console.log('  PASS ' + m); else { failed++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')) } }

// the trade page needs one order book to show its box: the real snapshot qa/board/tradebox.mjs uses
const ID = 'qa-trade'
const GAME = (() => { const g = JSON.parse(readFileSync(join(ROOT, 'qa/trade/fixtures/t-fx-brlgbp.2026-12-08.json'), 'utf8')).game; g.id = ID
  for (const p of Object.values(g.players)) for (const o of Object.values(p.orders)) { o.expiresAt = Date.now() + 3600e3; o.issuedAt = Date.now() - 60e3 }; return g })()
const GAMES = [{ id: ID, network: 'testnet', config: { tradingMode: 'orderBook', network: 'testnet' }, profile: { name: 'BRL GBP (stand-in)' }, you: { accounts: 0 } }]

const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1')
  const json = o => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)) }
  const file = p => { const f = join(DIST, p); if (!f.startsWith(DIST) || !existsSync(f) || statSync(f).isDirectory()) return false
    res.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream' }); res.end(readFileSync(f)); return true }
  if (/\/vendor\/walletconnect\//.test(url.pathname)) { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end('') }
  const r = route(url)
  if (r && r.kind === 'alias') {
    if (r.path === '/hapi/katomia/game/' + ID) return json({ ok: true, eligible: true, game: { ...GAME, txPending: {} } })
    if (r.path === '/hapi/katomia/games') return json({ ok: true, games: GAMES })
    if (/\/trades$/.test(r.path)) return json({ ok: true, trades: [] })
    return json({ ok: false, error: 'not in this test' })
  }
  if (r && r.kind === 'asset' && file(r.path)) return
  if (r && r.kind === 'empty') { res.writeHead(204); return res.end() }
  if (!r && (file(url.pathname) || file('/m/katomia' + url.pathname))) return
  res.writeHead(404); res.end()
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const BASE = `http://127.0.0.1:${server.address().port}`
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {})

// every visible control inside a fixed / sticky element, and whether Chrome's strip would cover it
function audit(inset) {
  const H = innerHeight, line = H - inset, out = []
  const CTL = 'button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [onclick], [tabindex]:not([tabindex="-1"])'
  const pinned = el => { for (let e = el; e && e !== document.body; e = e.parentElement) { const p = getComputedStyle(e).position; if (p === 'fixed' || p === 'sticky') return e } return null }
  const name = e => (e.id ? '#' + e.id : e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : ''))
  for (const c of document.querySelectorAll(CTL)) {
    const box = pinned(c); if (!box) continue
    const r = c.getBoundingClientRect(), cs = getComputedStyle(c)
    if (r.width < 2 || r.height < 2 || cs.visibility === 'hidden' || +cs.opacity === 0 || r.top >= H || r.bottom <= 0) continue
    if (r.bottom < H * 0.5) continue   // only the lower half of the screen can meet the strip
    const cx = Math.min(Math.max(r.left + r.width / 2, 1), innerWidth - 1), cy = r.top + r.height / 2
    const hit = document.elementFromPoint(cx, Math.min(cy, H - 1))
    const reachable = !!hit && (hit === c || c.contains(hit) || hit.contains(c))
    // a control that sits on the page's own scrolling area can be scrolled clear; one in a pinned box cannot
    if (!reachable) continue   // under something else already (a closed sheet, a hidden layer): not Chrome's doing
    out.push({ ctl: name(c) + ' ' + (c.textContent || c.value || c.getAttribute('aria-label') || '').trim().slice(0, 24), box: name(box), mid: Math.round(cy), line, covered: cy > line })
  }
  return out
}

const PAGES = [
  ['home', '/'],
  ['circles', '/circles'],
  ['board', '/board/DEMO?demo=1'],
  ['board ring16', '/board/DEMO?demo=1&skin=ring16'],
  ['trade', '/trade/' + ID],
  ['order book', '/game/' + ID],
  ['markets', '/markets'],
  ['create', '/create'],
  ['KEA', '/KEA/'],
  ['agents', '/agents'],
  ['learn', '/learn'],
]

for (const [label, path] of PAGES) {
  console.log(label + ' ' + path)
  for (const inset of [0, INSET]) {
    const ctx = await browser.newContext({ ...devices['Pixel 7'] })
    const page = await ctx.newPage()
    const cdp = await ctx.newCDPSession(page)
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom: inset, bottomMax: inset } })
    await page.route(u => !u.href.startsWith(BASE), r => r.abort())
    const resp = await page.goto(BASE + path, { waitUntil: 'load' }).catch(e => null)
    await page.waitForTimeout(1500)
    if (!resp || resp.status() >= 400) { ok(false, `${label}: page opens`, resp && resp.status()); await ctx.close(); continue }
    if (inset === 0) {
      const vp = await page.evaluate(() => (document.querySelector('meta[name=viewport]') || {}).content || '')
      ok(/viewport-fit\s*=\s*cover/.test(vp), `${label}: viewport says viewport-fit=cover, so Chrome reports its bottom inset`, vp)
    }
    // the ☰ menu, opened as a person would, is checked too
    const states = [['as opened', async () => {}], ['☰ open', async () => {
      const b = await page.$('#appMenuBtn, .app-menu-btn, [aria-label*="enu"]'); if (!b) return false; await b.click().catch(() => {}); await page.waitForTimeout(400) }], ['messages full view', async () => {
      // the board's full-screen messages view (VIEW-MSGS2): the same dock stretched to the foot of the screen
      if (!/^\/board\//.test(path)) return false
      await page.keyboard.press('Escape'); await page.evaluate(() => document.body.classList.add('kchat-fullopen')); await page.waitForTimeout(300) }]]
    // the end of the page: scrolled right down, the last control on it must be above Chrome's strip too
    // MOBILE-INSET2: at inset 0 the toolbar is the one Chrome does NOT report (the owner's Samsung,
    // 2026-12-11): the page must still scroll its last control wholly above a SILENT-px strip
    if (!/^\/board\//.test(path)) {
      const last = await page.evaluate(i => { scrollTo(0, document.documentElement.scrollHeight); const H = innerHeight
        const all = [...document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea')].filter(e => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e)
          return r.width > 1 && r.height > 1 && e.checkVisibility({ contentVisibilityAuto: true, opacityProperty: true, visibilityProperty: true }) && r.top < H && r.bottom > 0 && !e.closest('[hidden]') && (() => { for (let x = e; x; x = x.parentElement) { const p = getComputedStyle(x).position; if (p === 'fixed' || p === 'sticky') return false } return true })() })
        const low = all.map(e => ({ e, r: e.getBoundingClientRect() })).sort((a, b) => b.r.bottom - a.r.bottom)[0]
        if (!low) return null
        return { ctl: (low.e.id || low.e.tagName) + ' ' + (low.e.textContent || '').trim().slice(0, 20), bottom: Math.round(low.r.bottom), line: H - i } }, inset || SILENT)
      if (last) ok(last.bottom <= last.line, `${label}, ${inset ? 'inset ' + inset : 'a ' + SILENT + 'px toolbar Chrome does not report'}: scrolled to the end, the last control is wholly above it`, last)
      await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(200)
    }
    for (const [sname, act] of states) {
      if ((await act()) === false) continue
      const list = await page.evaluate(audit, inset)
      if (process.env.AUDIT) for (const x of list) console.log('    ' + (x.covered ? 'COVERED ' : 'clear   ') + `inset ${inset} ${sname}: ${x.ctl} in ${x.box} (mid ${x.mid}, Chrome from ${x.line})`)
      const bad = list.filter(x => x.covered)
      ok(bad.length === 0, `${label}, inset ${inset}, ${sname}: no pinned control under Chrome's bottom strip (${list.length} checked)`, bad.map(x => x.ctl + ' in ' + x.box).join('; '))
    }
    await ctx.close()
  }
}
// MOBILE-OVERFLOW1 (owner 2026-12-11, /game Trades: "page is bleeding off rhs"): nothing on a phone may
// reach past the right edge, at a common width and a narrow one (a small phone, or larger text)
function overflow() {
  const W = document.documentElement.clientWidth, out = []
  const scroller = e => { for (let x = e.parentElement; x && x !== document.body && x !== document.documentElement; x = x.parentElement) { const o = getComputedStyle(x).overflowX; if (o !== 'visible') return true } return false }
  for (const e of document.querySelectorAll('body *')) {
    const r = e.getBoundingClientRect(), cs = getComputedStyle(e)
    if (!r.width || !r.height || cs.visibility === 'hidden' || cs.position === 'fixed' || r.right <= W + 1 || scroller(e)) continue
    out.push((e.id ? '#' + e.id : e.tagName.toLowerCase() + '.' + String(e.className).trim().split(/\s+/)[0]) + ' to ' + Math.round(r.right))
  }
  return { W, sw: document.documentElement.scrollWidth, out: out.slice(0, 6) }
}
// MOBILE-INSET2: the order form (owner's screenshot) is a full-screen card that scrolls inside itself
console.log('order form')
{
  const ctx = await browser.newContext({ ...devices['Pixel 7'] })
  const page = await ctx.newPage()
  await page.route(u => !u.href.startsWith(BASE), r => r.abort())
  await page.goto(BASE + '/game/' + ID, { waitUntil: 'load' }); await page.waitForTimeout(1500)
  const r = await page.evaluate(S => {
    const m = document.getElementById('createOrderModal'); m.classList.remove('hidden'); m.style.display = 'flex'
    const card = m.querySelector('.asset-modal-card'); card.scrollTop = card.scrollHeight
    const H = innerHeight
    const ctl = [...card.querySelectorAll('button, summary, a[href], input:not([type=hidden]), select, textarea')].filter(e => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.getBoundingClientRect().height > 1)
    const low = ctl.map(e => ({ e, r: e.getBoundingClientRect() })).sort((a, b) => b.r.bottom - a.r.bottom)[0]
    return low ? { ctl: (low.e.id || low.e.tagName) + ' ' + low.e.textContent.trim().slice(0, 20), bottom: Math.round(low.r.bottom), line: H - S } : null }, SILENT)
  ok(r && r.bottom <= r.line, `order form, scrolled to its end: the last control is wholly above a ${SILENT}px toolbar Chrome does not report`, r)
  await ctx.close()
}
console.log('right edge')
for (const width of [412, 340]) for (const [label, path] of PAGES) {
  const ctx = await browser.newContext({ ...devices['Pixel 7'], viewport: { width, height: 800 } })
  const page = await ctx.newPage()
  await page.route(u => !u.href.startsWith(BASE), r => r.abort())
  await page.goto(BASE + path, { waitUntil: 'load' }).catch(() => {}); await page.waitForTimeout(1200)
  const o = await page.evaluate(overflow)
  ok(!o.out.length && o.sw <= o.W, `${label} at ${width}px: nothing past the right edge`, o)
  await ctx.close()
}
await browser.close(); server.close()
console.log(`\n${total - failed}/${total} passed`)
process.exit(failed ? 1 : 0)
