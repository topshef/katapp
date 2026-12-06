// qa/board — BOARD-REGRESSION1 (2026-09-07): the board's two shapes, driven in a real browser.
//
// Born with CAROUSEL1. The operator's condition for adding a second board shape was that it
// must not break the first: "build any necessary regression tests and run those before
// applying any changes". This suite is that guard, kept: the Round Table's baseline facts and
// the Carousel's contract, over the BUILT bundle (build/dist) and the demo fixture (?demo=1 —
// a local reducer behind a fake socket, no backend, no network). Real pointer input; an
// offer is made by an actual drag, the board's own amount modal and its Offer button.
//
//   node qa/board/run.mjs            DIST=<another dist> node qa/board/run.mjs
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const DIST = resolve(ROOT, process.env.DIST || 'build/dist')
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' }
let failed = 0, total = 0
const ok = (c, m, x) => { total++; if (c) console.log('  PASS ' + m); else { failed++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + x : '')) } }

const server = createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html'
  // HOSTMENU-STATIC2: the Worker's clean-URL rewrites (build/router.js IDPAGE + SIBLING), so a
  // scenario can load /board/<id> exactly as lab1 serves it — no ?game= to lean on.
  // ROOT-MOVE1: at the hostname root, as the router serves it; a file the bundle lacks at the
  // root is looked up under m/katomia/, like the router's fetch fallback.
  // S13-NEWCIRCLE1: /create?skin=basic → create-basic.html, as build/router.js maps it
  if (p === '/create') p = new URL(req.url, 'http://x').searchParams.get('skin') === 'basic' ? '/create-basic.html' : '/create.html'
  p = p.replace(/^\/(game|board)\/[^/.]+\/?$/, '/$1.html').replace(/^\/(?:game|board)\/([^/]+\.[^/]+)$/, '/$1')
  const read = q => { const f = join(DIST, q); if (!f.startsWith(DIST)) throw 0; return readFileSync(f) }
  let body, file = p; try { body = read(p) } catch { try { file = '/m/katomia' + p; body = read(file) } catch { res.writeHead(404); return res.end() } }
  res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' }); res.end(body)
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const BASE = `http://127.0.0.1:${server.address().port}`
const browser = await chromium.launch()

async function open(q) {
  const page = await browser.newPage({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true })
  const errs = []; page.on('pageerror', e => errs.push(e.message.slice(0, 160)))
  page.on('dialog', d => d.accept('1'))
  await page.goto(`${BASE}/board.html?demo=1${q ? '&' + q : ''}`, { waitUntil: 'networkidle' })
  await page.evaluate(() => { document.getElementById('preloader')?.remove(); document.getElementById('cookieNotice')?.remove() })
  await page.waitForTimeout(1000)
  return { page, errs }
}
const baskets = page => page.evaluate(() => Object.values(state.accounts).reduce((n, a) => n + (a.basket || []).length, 0))

// ── Round Table baseline ──────────────────────────────────────────────────────────────────
console.log('1. Round Table is the default and renders whole')
{
  const { page, errs } = await open('')
  const r = await page.evaluate(() => {
    const zones = [...(_boardSimZones ? _boardSimZones.entries() : [])].filter(([, z]) => !z.isBasket).map(([, z]) => z.bandFull)
    return { skin: document.body.dataset.boardSkin, svg: !!document.querySelector('#boardRoot svg'), hub: !!document.querySelector('.ring-hub'),
      chips: document.querySelectorAll('.asset').length, owners: new Set([...document.querySelectorAll('.board-chip[data-owner-account]')].map(c => c.dataset.ownerAccount)).size,
      chipShape: document.body.dataset.chipShape, tallSplit: !!document.querySelector('.board-chip .asset-sym, .board-chip [class*="sym"]'),
      bands: zones, options: [...document.getElementById('boardSkinSelect').options].map(o => o.value) }
  })
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  ok(r.skin === 'ring16' && r.svg && r.hub, 'ring16 by default, with its SVG felt and hub', JSON.stringify(r))
  ok(r.chips === 15 && r.owners === 5, 'all 15 demo chips across 5 owners', `${r.chips}/${r.owners}`)
  ok(r.chipShape === 'tall', 'tall chips are the default (F06)')
  ok(new Set(r.bands).size === 1, 'COUNTER-UNIFORM1: one counter depth for every segment', JSON.stringify(r.bands))
  ok(r.options.includes('ring16') && r.options.includes('carousel'), 'the skin dropdown lists Round Table and Carousel', JSON.stringify(r.options))
  await page.close()
}

// ── Carousel ──────────────────────────────────────────────────────────────────────────────
console.log('2. Carousel: two stripes, baskets meeting in the middle, footer clear')
{
  const { page, errs } = await open('skin=carousel')
  const r = await page.evaluate(() => {
    const b = el => { if (!el) return null; const r = el.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] }
    const q = s => [...document.querySelectorAll(s)]
    return { skin: document.body.dataset.boardSkin, root: !!document.querySelector('.carousel'), svg: !!document.querySelector('#boardRoot svg.ring-felt'), /* the ring's felt; the conveyor button's icon is an svg too (CAROUSEL-WHEEL1) */
      others: q('.carousel-row--others .carousel-card').length, mine: q('.carousel-row--mine .carousel-card').length, chips: q('.asset').length,
      top: b(document.querySelector('.carousel-row--others')), centre: b(document.querySelector('.carousel-centre')), bottom: b(document.querySelector('.carousel-row--mine')), footer: b(document.querySelector('.ring-footer')),
      otherBasketLow: (() => { const c = document.querySelector('.carousel-card--other'); return c && c.querySelector('.carousel-basket').getBoundingClientRect().top > c.querySelector('.carousel-store').getBoundingClientRect().top })(),
      mineBasketHigh: (() => { const c = document.querySelector('.carousel-card--mine'); return c && c.querySelector('.carousel-basket').getBoundingClientRect().top < c.querySelector('.carousel-store').getBoundingClientRect().top })(),
      selected: document.getElementById('boardSkinSelect').value, lockTally: document.querySelector('.carousel-centre-lp')?.textContent || '' }
  })
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  ok(r.skin === 'carousel' && r.root && !r.svg, 'carousel root, no ring SVG')
  ok(r.others === 3 && r.mine === 2 && r.chips === 15, 'three other players on top, my two below, every chip present', JSON.stringify([r.others, r.mine, r.chips]))
  ok(r.top[1] + r.top[3] <= r.centre[1] + 1 && r.centre[1] + r.centre[3] <= r.bottom[1] + 1, 'others / centre strip / mine, in that order')
  ok(r.bottom[1] + r.bottom[3] <= r.footer[1] + 1, 'my row ends above the footer', `${JSON.stringify(r.bottom)} vs ${JSON.stringify(r.footer)}`)
  ok(Math.abs(r.top[3] - r.bottom[3]) <= 8, 'the rows split the space evenly', `${r.top[3]} vs ${r.bottom[3]}`)
  ok(r.otherBasketLow && r.mineBasketHigh, 'baskets face the centre strip')
  ok(r.selected === 'carousel' && /🔒 \d\/\d/.test(r.lockTally), 'dropdown shows it selected; the strip carries the lock tally', r.lockTally)

  console.log('3. Carousel: an offer by real drag, through the shared drop target and the amount modal')
  const b0 = await baskets(page)
  await page.locator('.carousel-card--mine .carousel-store .asset').first().dragTo(page.locator('.carousel-card--other').first())
  const offer = page.locator('.board-amount-btn', { hasText: /^Offer$/ })
  await offer.waitFor({ timeout: 8000 })
  await page.locator('input[type=number], input[inputmode=decimal]').last().fill('1')
  await offer.click(); await page.waitForTimeout(1000)
  const b1 = await baskets(page)
  ok(b1 === b0 + 1, 'one more item in a basket in the game state', `${b0} → ${b1}`)

  console.log('4. Carousel: the rows stay where you left them across a render')
  // CAROUSEL-WHEEL1: the row is a wheel at phone width, so "where you left it" is which stall
  // is at the left edge — move one stall on, repaint, and the same stall must still be there
  const first = () => page.evaluate(() => { const t = document.querySelector('.carousel-row--others .carousel-track'), b = t.getBoundingClientRect(); return [...t.querySelectorAll('.carousel-card')].map(c => [c.dataset.accountId, Math.round(c.getBoundingClientRect().left - b.left)]).find(([, x]) => x === 0)?.[0] || null })
  const f0 = await first()
  await page.evaluate(() => { const t = document.querySelector('.carousel-row--others .carousel-track'); t.scrollBy({ left: t._wheel ? t._wheel.W : 274, behavior: 'instant' }) })
  await page.waitForTimeout(300); const f1 = await first()
  await page.evaluate(() => render()); await page.waitForTimeout(300)
  const kept = await first()
  ok(f1 && f1 !== f0 && kept === f1, 'the top row kept its scroll position (CAROUSEL2 sticky rows)', JSON.stringify({ f0, f1, kept }))

  console.log('5. Carousel: the REAL strike — every side locks, the demo raises a tx, the board signs')
  // the demo reducer strikes on the last lock exactly as the backend does: baskets are
  // emptied server-side and a pending tx appears — the board must keep the picture
  const active = await page.evaluate(() => { const s = new Set(); Object.values(state.accounts).forEach(x => { if (x.basket.length) s.add(x.id); x.basket.forEach(i => i.fromId && s.add(i.fromId)) }); return [...s] })
  for (const id of active) { await page.evaluate(id => socket.send(JSON.stringify({ type: 'game_toggleLock', accountId: id })), id); await page.waitForTimeout(150) }
  await page.waitForTimeout(700)
  const s = await page.evaluate(() => ({
    pending: (state.tx?.pending || []).length, signing: !!boardSigning,
    pill: document.querySelector('.carousel-centre .ring-hub-count')?.textContent || '',
    counting: !!document.querySelector('.carousel-centre--counting'),
    txchipsInBaskets: document.querySelectorAll('.carousel-basket .board-txchip').length,
    signBtn: document.querySelector('[data-testid=sign]')?.textContent || '',
    banner: document.getElementById('boardBanner')?.textContent || '',
    bodySigning: document.body.dataset.signing === '1',
    rims: document.querySelectorAll('.carousel-rim[class*="carousel-rim--"]').length
  }))
  ok(s.pending === 1 && s.signing, 'the carousel detects the signing phase (boardDetectSigning admits it)', JSON.stringify(s))
  ok(/^\d:\d\d$/.test(s.pill) && s.counting, 'the hub\'s countdown pill ticks on the centre line', s.pill)
  ok(s.txchipsInBaskets > 0, 'the struck legs stay painted in the baskets — the table is not cleared', s.txchipsInBaskets)
  ok(/Sign/.test(s.signBtn), 'the footer offers ✍ Sign', s.signBtn)
  ok(/submit|signatures/i.test(s.banner), 'the banner narrates the signing phase', s.banner)
  ok(s.bodySigning && s.rims > 0, 'read-only cues: body marked signing, rims carry signature status', `${s.bodySigning}/${s.rims}`)
  await page.close()
}

console.log('5. Carousel: the conveyor drifts and stops')
{
  const { page, errs } = await open('skin=carousel&conveyor=1')
  const sl = () => page.evaluate(() => document.querySelector('.carousel-row--others .carousel-track').scrollLeft)
  const a = await sl(); await page.waitForTimeout(1200); const b = await sl()
  ok(b > a, 'the top row moves by itself', `${a} → ${b}`)
  await page.locator('.carousel-conveyor').click(); await page.waitForTimeout(400)
  const c = await sl(); await page.waitForTimeout(900); const d = await sl()
  ok(d === c, '⟳ stops it', `${c} → ${d}`)
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()
}

console.log('8. SIDECIRCLE-SOFTSWAP1: the last lock on a breakout circle follows the deal in place — no page load')
{
  const page = await browser.newPage({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true })
  const errs = []; page.on('pageerror', e => errs.push(e.message.slice(0, 160)))
  page.on('dialog', d => d.accept('1'))
  // the clean /board/<id> route, as labs serves it, so the switch has a real address to rewrite
  await page.goto(`${BASE}/board/DEMO?demo=1&skin=ring16&breakout=1`, { waitUntil: 'networkidle' })
  await page.evaluate(() => { document.getElementById('preloader')?.remove(); document.getElementById('cookieNotice')?.remove(); window.__pageLived = 1 })
  await page.waitForTimeout(1000)
  const before = await page.evaluate(() => ({ id: window.katomiaGameId(), n: boardFilteredAccounts().length, name: window.name }))
  ok(before.id === 'DEMO' && before.n === 5 && before.name === 'DEMO', 'starts on the parent with all five accounts', JSON.stringify(before))
  // per-frame trace of the membership tween — the leavers must shrink out, not vanish
  await page.evaluate(() => { window.__trace = []; const t0 = performance.now(); const tick = () => { window.__trace.push({ t: (performance.now() - t0) | 0, n: boardFilteredAccounts().length, anim: !!_boardPartyAnim, id: window.katomiaGameId(), signing: !!boardSigning }); if (performance.now() - t0 < 3000) requestAnimationFrame(tick) }; requestAnimationFrame(tick) })
  // Bud (0.0.3003) is locked in the fixture; Ada then You complete the cluster's locks
  for (const id of ['p2:0.0.2002', 'p1:0.0.1001']) { await page.evaluate(id => socket.send(JSON.stringify({ type: 'game_toggleLock', accountId: id })), id); await page.waitForTimeout(200) }
  await page.waitForTimeout(2500)
  const r = await page.evaluate(() => ({
    id: window.katomiaGameId(), path: location.pathname, search: location.search, name: window.name, title: document.title,
    parent: state.parent, accounts: Object.keys(state.accounts).sort(), signing: !!boardSigning, lived: window.__pageLived,
    moveOut: _boardMoveOutParty, movedTo: window.__kMovedTo, switching: window.__kSwitchingTo,
    signBtn: document.querySelector('[data-testid=sign]')?.textContent || '', banner: document.getElementById('boardBanner')?.textContent || '',
    tweened: window.__trace.some(s => s.anim && s.id === 'DEMO'), framesWhileTweening: window.__trace.filter(s => s.anim).length,
    neverFewerThanParty: window.__trace.every(s => s.n >= 3)
  }))
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  ok(r.lived === 1 && r.id === 'DEMO~1', 'the tab is now in the side circle without a page load', JSON.stringify({ lived: r.lived, id: r.id }))
  ok(r.path.endsWith('/board/DEMO~1') && r.search.includes('demo=1') && r.name === 'DEMO~1' && /^DEMO~1 /.test(r.title), 'address bar, tab name and title follow the circle (query kept)', `${r.path}${r.search} / ${r.name} / ${r.title}`)
  ok(r.parent === 'DEMO' && r.accounts.join() === 'p1:0.0.1001,p2:0.0.2002,p3:0.0.3003', 'the side circle holds exactly the deal\'s three accounts', JSON.stringify(r.accounts))
  ok(r.tweened && r.framesWhileTweening > 5 && r.neverFewerThanParty, 'the two non-party segments tweened out on the parent before the switch', JSON.stringify({ tweened: r.tweened, frames: r.framesWhileTweening }))
  ok(r.signing && /Sign/.test(r.signBtn) && /submit|signatures/i.test(r.banner), 'the side circle arrives in the signing phase', `${r.signBtn} / ${r.banner}`)
  ok(r.moveOut === null && r.movedTo === null && r.switching === null, 'the move-out filter and the switch guards are released on arrival', JSON.stringify({ moveOut: r.moveOut, movedTo: r.movedTo, switching: r.switching }))
  await page.close()
}

console.log('9. ASSETMEM1: an automatic re-add brings back what the account last had on the table, not everything')
{
  const page = await browser.newPage({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true })
  const errs = []; page.on('pageerror', e => errs.push(e.message.slice(0, 160)))
  await page.goto(`${BASE}/board/DEMO?demo=1&skin=ring16`, { waitUntil: 'networkidle' })
  await page.evaluate(() => { document.getElementById('preloader')?.remove(); document.getElementById('cookieNotice')?.remove() })
  await page.waitForTimeout(800)
  const r = await page.evaluate(() => {
    const out = {}
    // the sandbox has no circle id; the in-place switch gives it one (the fake socket swallows the join)
    switchGame('DEMO')
    rememberAssetsOnTable()
    out.full = rememberedAddLabel('0.0.1001')          // store + its two standing offers, deduped
    out.second = rememberedAddLabel('0.0.1111')
    out.unknown = rememberedAddLabel('0.0.9999')       // never seen here → bare (everything, as before)
    out.filtered = rememberedAddLabel('0.0.1001(0.0.555)')   // a caller's own filter is kept
    delete state.accounts['p1:0.0.1001'].assets['0.0.555']   // hidden / taken off the table
    rememberAssetsOnTable()
    out.afterHide = rememberedAddLabel('0.0.1001')
    delete state.accounts['p1:0.0.1001']                     // the idle sweep bounced it
    rememberAssetsOnTable()
    out.afterKick = rememberedAddLabel('0.0.1001')
    state.accounts['p1:0.0.1111'].assets = {}                // on the table with nothing showing
    rememberAssetsOnTable()
    out.empty = rememberedAddLabel('0.0.1111')
    forgetAssetsOnTable('0.0.1001')                          // 🗑 Remove account — a fresh add next time
    out.afterForget = rememberedAddLabel('0.0.1001')
    out.key = Object.keys(localStorage).find(k => k.startsWith('katomiaAssetsOnTable:DEMO:')) || null
    return out
  })
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  ok(r.full === '0.0.1001(HBAR,0.0.456,0.0.555,0.0.789-12)', 'store plus standing offers, NFT serial in wire form, no duplicates', r.full)
  ok(r.second === '0.0.1111(HBAR)' && r.unknown === '0.0.9999' && r.filtered === '0.0.1001(0.0.555)', 'a second account, an unseen label (bare) and a caller-filtered label', `${r.second} / ${r.unknown} / ${r.filtered}`)
  ok(r.afterHide === '0.0.1001(HBAR,0.0.456,0.0.789-12)', 'a hidden asset stays hidden on re-add', r.afterHide)
  ok(r.afterKick === '0.0.1001(HBAR,0.0.456,0.0.789-12)', 'the memory survives the account being bounced from the game', r.afterKick)
  ok(r.empty === '0.0.1111(!none)', 'an account that showed nothing comes back showing nothing', r.empty)
  ok(r.afterForget === '0.0.1001' && !!r.key, 'a deliberate Remove account forgets it; memory is scoped per circle and player', `${r.afterForget} / ${r.key}`)
  await page.close()
}

console.log('10. COUNTER-NFT1 + BOARD-SAFEAREA2: the counter is one thumbnail deep whatever is on the board; the header reserve hugs its content; walls stay in bounds')
{
  const page = await browser.newPage({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true })
  const errs = []; page.on('pageerror', e => errs.push(e.message.slice(0, 160)))
  await page.goto(`${BASE}/board.html?demo=1&skin=ring16`, { waitUntil: 'networkidle' })
  await page.evaluate(() => { document.getElementById('preloader')?.remove(); document.getElementById('cookieNotice')?.remove(); boardZoneWalls = true; render() })
  await page.waitForTimeout(1200)
  const probe = () => page.evaluate(() => {
    const root = document.getElementById('boardRoot')
    const thumb = boardThumbHeight(root.clientWidth, root.clientHeight)
    const stores = [...(_boardSimZones ? _boardSimZones.entries() : [])].filter(([, z]) => !z.isBasket).map(([, z]) => z.bandFull)
    // COUNTER-THIRD1: a ghost / rim pile is an obstacle now, not a fat band — no store chip may sit on one
    const rects = [...(_boardSimBodies ? _boardSimBodies.values() : [])].filter(b => b.el && !_boardSimZones.get(b.zoneKey)?.isBasket).map(b => ({ inner: b.inner, z: b.zoneKey, r: b.el.getBoundingClientRect() }))
    const held = rects.filter(a => a.inner)
    const onCounter = held.reduce((n, a) => n + rects.filter(b => !b.inner && b.z === a.z && a.r.left < b.r.right && b.r.left < a.r.right && a.r.top < b.r.bottom && b.r.top < a.r.bottom).length, 0)
    const banner = document.querySelector('body.board-page .app-banner')
    let contentBottom = 0; for (const el of banner.querySelectorAll('*')) { if (el.getClientRects().length) contentBottom = Math.max(contentBottom, el.getBoundingClientRect().bottom) }
    const walls = [...document.querySelectorAll('.board-zonewalls path')]
    return { thumb, stores, held: held.length, onCounter, uniform: new Set(stores).size === 1, safeTop: _boardSimEnv.safeTop, bannerBox: banner.getBoundingClientRect().bottom, contentBottom,
      hasThumbOnBoard: !!document.querySelector('.board-chip .asset-thumb'), walls: walls.length, clipped: walls.every(p => /board-zonewalls-clip/.test(p.getAttribute('clip-path') || '')) }
  })
  const a = await probe()
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  // COUNTER-THIRD1 (owner 2026-10-09): the clear gap ring → store chip (the wall's 8px + the band) is a
  // third of COUNTER-NFT1's 8 + thumbnail + 8
  const third = t => Math.max(0, Math.round((t + 16) / 3) - 8)
  ok(a.hasThumbOnBoard && a.uniform && a.stores[0] === third(a.thumb), 'with NFTs on the board: every store, occupied or not, reserves a third of the old gap (8 + thumbnail + 8)', JSON.stringify({ thumb: a.thumb, stores: a.stores, want: third(a.thumb) }))
  ok(a.held > 0 && a.onCounter === 0, 'the counter\'s occupants (ghosts, rim piles) are obstacles: no store chip sits on one', JSON.stringify({ held: a.held, onCounter: a.onCounter }))
  await page.evaluate(() => { for (const x of Object.values(state.accounts)) { for (const k of Object.keys(x.assets)) if (k.includes('#')) delete x.assets[k]; x.basket = x.basket.filter(i => !String(i.assetId).includes('#')) } render() })
  await page.waitForTimeout(1200)
  const b = await probe()
  ok(!b.hasThumbOnBoard && b.uniform && b.stores[0] === a.stores[0] && b.onCounter === 0, 'with no NFT anywhere: the same reservation — the gauge is the CSS, not whatever chip is present', JSON.stringify({ stores: b.stores, before: a.stores[0] }))
  ok(a.safeTop === Math.round(a.contentBottom) + 4 && a.safeTop < a.bannerBox, 'the header reserve ends 4px under the banner\'s content, inside the banner box', JSON.stringify({ safeTop: a.safeTop, contentBottom: a.contentBottom, bannerBox: a.bannerBox }))
  ok(a.walls > 0 && a.clipped, 'every zone wall is clipped to the safe rect', `${a.walls} paths`)
  await page.close()
}

console.log('6. Player card on desktop: tapping an account header filters to it (ACCTFILTER1), and Host options is in the page (HOSTMENU-STATIC1)')
{
  // desktop + fine pointer is exactly where the 2026-09-05 "drag the card aside" took pointer
  // capture on press and swallowed the header's click
  const page = await browser.newPage({ viewport: { width: 1100, height: 800 } })
  const errs = []; page.on('pageerror', e => errs.push(e.message.slice(0, 160)))
  await page.goto(`${BASE}/board.html?demo=1`, { waitUntil: 'networkidle' })
  await page.evaluate(() => { document.getElementById('preloader')?.remove(); document.getElementById('cookieNotice')?.remove() })
  await page.waitForTimeout(800)
  await page.evaluate(() => boardPlayerModal('p1'))
  await page.waitForTimeout(300)
  const before = await page.evaluate(() => ({ heads: document.querySelectorAll('#boardPlayerModal .board-playercard-acctid').length, tappable: document.querySelectorAll('#boardPlayerModal .board-playercard-acctid--tappable').length }))
  ok(before.heads === 2 && before.tappable === 2, 'the card shows both of p1\'s accounts, both tappable', JSON.stringify(before))
  await page.locator('#boardPlayerModal .board-playercard-acctid--tappable').first().click()
  await page.waitForTimeout(400)
  const after = await page.evaluate(() => ({ heads: document.querySelectorAll('#boardPlayerModal .board-playercard-acctid').length, showAll: !!document.querySelector('#boardPlayerModal .board-playercard-showall'), sub: document.querySelector('#boardPlayerModal .board-playercard-sub')?.textContent || '' }))
  ok(after.heads === 1 && after.showAll, 'a real click on the header filters the card to that account and offers Show all', JSON.stringify(after))
  await page.locator('#boardPlayerModal .board-playercard-showall').click()
  await page.waitForTimeout(300)
  const back = await page.evaluate(() => document.querySelectorAll('#boardPlayerModal .board-playercard-acctid').length)
  ok(back === 2, 'Show all brings both back', String(back))
  const host = await page.evaluate(() => { const el = document.getElementById('katomiaHostOptions'); return { present: !!el, hidden: el?.hidden, shown: el ? getComputedStyle(el).display : null } })
  ok(host.present && host.hidden && host.shown === 'none', 'Host options is in the static page, hidden, and hidden means not displayed', JSON.stringify(host))
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()
}

console.log('7. Host options reveals to the host on the CLEAN /board/<id> URL (HOSTMENU-STATIC2)')
{
  // The first fix passed only because this suite loaded board.html?game=… — the header's
  // reveal script runs before katomia-core.js exists, so on labs' /board/<id> (no ?game=)
  // the id resolved to "" and the script quit before registering its load handler.
  const adminHex = 'ab'.repeat(32)
  const jwkX = Buffer.from(adminHex, 'hex').toString('base64url')
  const open = async (keyHex) => {
    const ctx = await browser.newContext({ viewport: { width: 1100, height: 800 } })
    if (keyHex) await ctx.addInitScript(x => localStorage.setItem('katomiaPlayerKeypair', JSON.stringify({ publicKeyJwk: { kty: 'OKP', crv: 'Ed25519', x } })), Buffer.from(keyHex, 'hex').toString('base64url'))
    const page = await ctx.newPage()
    const errs = []; page.on('pageerror', e => errs.push(e.message.slice(0, 160)))
    await page.goto(`${BASE}/board/QA-HOST?demo=1`, { waitUntil: 'load' })
    // the socket would deliver this meta ~600 ms after join; the demo has no socket, so hand it over
    await page.evaluate(hex => { gameMeta = { ...(typeof gameMeta === 'object' && gameMeta ? gameMeta : {}), id: 'QA-HOST', admin: { type: 'ed25519PublicKeyHex', value: hex } } }, adminHex)
    await page.waitForTimeout(1200)
    const r = await page.evaluate(() => { const el = document.getElementById('katomiaHostOptions'); return { gameId: typeof getGameId === 'function' ? getGameId() : null, hidden: el.hidden, display: getComputedStyle(el).display, href: el.getAttribute('href'), errs: [] } })
    r.errs = errs; await ctx.close(); return r
  }
  const asHost = await open(adminHex)
  ok(asHost.gameId === 'QA-HOST', 'the clean URL yields the circle id client-side', JSON.stringify(asHost))
  ok(asHost.hidden === false && asHost.display !== 'none' && asHost.href === '/host?game=QA-HOST', 'the host sees 🎪 Host options, linked to this circle', JSON.stringify(asHost))
  ok(!asHost.errs.length, 'no page errors', JSON.stringify(asHost.errs))
  const asGuest = await open('cd'.repeat(32))
  ok(asGuest.hidden === true && asGuest.display === 'none', 'another key does not see it', JSON.stringify(asGuest))
  const noKey = await open(null)
  ok(noKey.hidden === true, 'a browser with no key does not see it', JSON.stringify(noKey))
}

console.log('11. MENU-SPEC1 + MENU-NET1: the ☰ by page — network only on Home, no row for the page you are on, You, Developer nested')
{
  const GAMES = { ok: true, games: {
    'QA-T1': { id: 'QA-T1', config: { tradingMode: 'proposal', network: 'testnet' }, profile: { name: 'Test circle' } },
    'QA-T1~1': { id: 'QA-T1~1', config: { tradingMode: 'proposal', network: 'testnet' }, profile: { name: 'Side circle' } },
    'QA-M1': { id: 'QA-M1', config: { tradingMode: 'proposal', network: 'mainnet' }, profile: { name: 'Main circle' } },
    'demo-play': { id: 'demo-play', config: { tradingMode: 'proposal', network: 'playnet' }, profile: { name: 'Play demo' } } } }
  const visit = async (path, { nerd = false, net = null, width = 390 } = {}) => {
    const ctx = await browser.newContext({ viewport: { width, height: 800 } })
    await ctx.addInitScript(([n, v]) => { localStorage.setItem('katomia.nerd.v1', n ? '1' : '0'); if (v) localStorage.setItem('katomiaNetwork', v) }, [nerd, net])
    await ctx.route('**/hapi/katomia/games*', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify(GAMES) }))
    const page = await ctx.newPage()
    const errs = []; page.on('pageerror', e => errs.push(e.message.slice(0, 160)))
    await page.goto(`${BASE}/${path}`, { waitUntil: 'load' })
    await page.waitForTimeout(900)
    await page.evaluate(() => { document.getElementById('preloader')?.remove(); document.getElementById('cookieNotice')?.remove() })
    const rows = () => page.evaluate(() => {
      const shown = el => !!el && el.getClientRects().length > 0
      const menu = document.getElementById('appMenu')
      return { items: [...menu.querySelectorAll(':scope > .app-menu-item')].filter(shown).map(e => e.textContent.trim()),
        netrow: shown(menu.querySelector('[data-menu-network]')), dev: shown(menu.querySelector('[data-menu-group="dev"]')),
        playnet: shown(menu.querySelector('[data-net="playnet"]')),
        pressed: [...menu.querySelectorAll('[data-net][aria-pressed="true"]')].map(b => b.dataset.net) }
    })
    return { ctx, page, errs, rows }
  }
  // Home
  {
    const { ctx, page, errs, rows } = await visit('index.html')
    await page.click('#appMenuBtn'); await page.waitForTimeout(250)
    const r = await rows()
    ok(r.netrow && !r.items.some(t => /Home/.test(t)), 'Home: the network row heads the menu and there is no 🏠 Home row', JSON.stringify(r))
    ok(['Circles', 'You', 'Send feedback'].every(w => r.items.some(t => t.includes(w))) && !r.items.some(t => /Profile/.test(t)), 'Home: ⭕ Circles, 👤 You, 💬 Send feedback — and "Profile" is gone', JSON.stringify(r.items))
    ok(!r.dev && !r.playnet && r.pressed.join() === 'testnet', 'Home, normal mode: no Developer group, no Playnet, testnet until chosen', JSON.stringify(r))
    for (const n of ['mainnet', 'testnet', 'mainnet', 'testnet', 'mainnet']) await page.click(`[data-net="${n}"]`)
    // NAV-WALL1: a switch first reads your seats (one round trip), so give the last tap a moment to land
    await page.waitForFunction(() => localStorage.getItem('katomiaNetwork') === 'mainnet', null, { timeout: 3000 }).catch(() => {})
    const s = await page.evaluate(() => ({ stored: localStorage.getItem('katomiaNetwork'), open: !document.getElementById('appMenu').classList.contains('hidden'),
      auth: document.getElementById('authNetwork')?.value, kam: document.getElementById('kamNetwork')?.value,
      notes: document.querySelectorAll('[data-network-note]').length, noteText: document.querySelector('[data-network-note="authNetwork"]')?.textContent,
      rows: [...document.querySelectorAll('#authNetworkRow, #kamNetworkRow')].map(e => e.classList.contains('hidden')) }))
    ok(s.stored === 'mainnet' && s.open, 'tapping Mainnet stores it and the menu stays open (a switch, not a destination)', JSON.stringify(s))
    ok(s.auth === 'mainnet' && s.kam === 'mainnet' && s.noteText === 'Mainnet', 'the You and Authenticate wallet pickers follow it, and the note names it', JSON.stringify(s))
    ok(s.notes === 2 && s.rows.every(Boolean), 'five switches later there is still exactly one note per modal and both picker rows stay hidden (lab2 piled notes up)', JSON.stringify(s))
    // NAV-WALL1 R2: with a slow seat read, Testnet then Mainnet tapped quickly must end on Mainnet (the last tap)
    await page.route('**/hapi/katomia/games*', async r => { await new Promise(x => setTimeout(x, 400)); r.fulfill({ contentType: 'application/json', body: JSON.stringify(GAMES) }) })
    await page.click('#appMenuBtn').catch(() => {}); await page.waitForTimeout(250)
    if (await page.evaluate(() => document.getElementById('appMenu').classList.contains('hidden'))) { await page.click('#appMenuBtn'); await page.waitForTimeout(250) }
    await page.click('[data-net="testnet"]'); await page.click('[data-net="mainnet"]')
    await page.waitForTimeout(900)
    const last = await page.evaluate(() => localStorage.getItem('katomiaNetwork'))
    ok(last === 'mainnet', 'a slow switch never overrides a later tap: Testnet then Mainnet ends on Mainnet', last)
    ok(!errs.length, 'no page errors on Home', JSON.stringify(errs))
    await ctx.close()
  }
  {
    const { ctx, page, rows } = await visit('index.html', { nerd: true, net: 'playnet' })
    await page.click('#appMenuBtn'); await page.waitForTimeout(250)
    const r = await rows()
    ok(r.dev && r.playnet && r.pressed.join() === 'playnet', 'developer mode: a 🧪 Developer group and Playnet appear', JSON.stringify(r))
    const clip = () => page.evaluate(() => { const i = document.querySelector('[data-menu-group="dev"] .app-menu-groupinner'); return { h: Math.round(i.getBoundingClientRect().height), vis: getComputedStyle(i).visibility,
      w: Math.round(document.getElementById('appMenu').getBoundingClientRect().width), open: !document.getElementById('appMenu').classList.contains('hidden'),
      items: [...i.querySelectorAll('.app-menu-item')].filter(e => e.getClientRects().length).map(e => e.textContent.trim()) } })
    const before = await clip()
    await page.click('[data-menu-group="dev"] > .app-menu-grouphead'); await page.waitForTimeout(400)
    const after = await clip()
    ok(before.h === 0 && before.vis === 'hidden' && after.h > 40 && after.vis === 'visible' && after.open, 'the group is collapsed until tapped, then unrolls in place with the menu still open', JSON.stringify({ before, after }))
    ok(after.items.some(t => /All markets/.test(t)) && after.items.some(t => /QA/.test(t)), 'inside: All markets (raw) and QA', JSON.stringify(after.items))
    ok(before.w === after.w, 'the menu does not get wider as the group opens — it was full width from the start', `${before.w} → ${after.w}`)
    await ctx.close()
  }
  {
    const { ctx, page, rows } = await visit('index.html', { nerd: false, net: 'playnet' })
    await page.click('#appMenuBtn'); await page.waitForTimeout(250)
    const r = await rows()
    ok(r.pressed.join() === 'testnet', 'a stored Playnet reads as Testnet once developer mode is off', JSON.stringify(r))
    await ctx.close()
  }
  // Circles — MENU-NET2: the same switch as Home, no chips, the list follows it live
  {
    const { ctx, page, errs, rows } = await visit('circles.html', { net: 'testnet' })
    await page.click('#appMenuBtn'); await page.waitForTimeout(250)
    const r = await rows()
    ok(r.netrow && r.pressed.join() === 'testnet' && r.items.some(t => /Home/.test(t)) && !r.items.some(t => /Circles/.test(t)), 'Circles: the network switch heads the ☰ (as on Home), 🏠 Home, no ⭕ Circles row', JSON.stringify(r))
    const names = () => page.evaluate(() => ({ names: [...document.querySelectorAll('#circlesList .circle-name')].map(e => e.textContent),
      netChips: [...document.querySelectorAll('.circles-filterrow .circles-filterlabel')].map(e => e.textContent), url: location.search }))
    const l = await names()
    ok(l.names.includes('Test circle') && l.names.includes('Play demo') && !l.names.includes('Main circle'), 'the list follows the network: testnet circles plus play demos, no mainnet', JSON.stringify(l))
    ok(!l.names.includes('Side circle'), 'side circles (<parent>~<n>) are never listed', JSON.stringify(l.names))
    ok(!l.netChips.includes('Network'), 'no network chips on the page — the ☰ is the switch', JSON.stringify(l.netChips))
    await page.click('#appMenu [data-net="mainnet"]'); await page.waitForTimeout(300)
    const m = await names()
    const stored = await page.evaluate(() => localStorage.getItem('katomiaNetwork'))
    ok(m.names.includes('Main circle') && !m.names.includes('Test circle') && stored === 'mainnet' && !/network=/.test(m.url), 'switching to Mainnet in this ☰ re-lists at once and sets the same setting Home reads', JSON.stringify({ m, stored }))
    ok(!errs.length, 'no page errors on Circles', JSON.stringify(errs))
    await ctx.close()
  }
  {
    const { ctx, page } = await visit('circles.html?network=mainnet', { net: 'testnet' })
    const st = await page.evaluate(() => ({ stored: localStorage.getItem('katomiaNetwork'), url: location.search, names: [...document.querySelectorAll('#circlesList .circle-name')].map(e => e.textContent) }))
    ok(st.stored === 'mainnet' && st.names.includes('Main circle') && !/network=/.test(st.url), 'a ?network= deep link sets the network (the one setting) and leaves the URL', JSON.stringify(st))
    await ctx.close()
  }
  // Board — MENU-NET2: the network is shown, read-only
  {
    const { ctx, page, errs, rows } = await visit('board.html?demo=1')
    await page.click('#appMenuBtn'); await page.waitForTimeout(250)
    const r = await rows()
    const ro = await page.evaluate(() => { const p = document.querySelector('[data-menu-network-ro] .app-menu-netpill'); return { shown: !!p && p.getClientRects().length > 0, text: p?.textContent, net: p?.dataset.net, buttons: document.querySelectorAll('#appMenu [data-net] button, #appMenu button[data-net]').length, first: document.querySelector('#appMenu > *:not(script)')?.matches('[data-menu-network-ro]') } })
    ok(!r.netrow && r.items.some(t => /Home/.test(t)) && !r.items.some(t => /Circles/.test(t)) && r.items.some(t => /You/.test(t)), 'on a board: 🏠 Home and 👤 You, no Circles, no network SWITCH', JSON.stringify(r))
    ok(ro.shown && ro.first && ro.net && ro.text === { playnet: 'Playnet', testnet: 'Testnet', mainnet: 'Mainnet' }[ro.net] && ro.buttons === 0, 'the ☰ opens on "Network <this circle\'s network>", read-only', JSON.stringify(ro))
    ok(!errs.length, 'no page errors on the board', JSON.stringify(errs))
    await ctx.close()
  }
}

console.log('12. MENU-VIEW1: one 👁 View group on the board — screen views, layout, Round-Table rows, Chips, Lab; the board does not shrink under an open menu')
{
  const visit = async ({ nerd = false, width = 390 } = {}) => {
    const ctx = await browser.newContext({ viewport: { width, height: 800 } })
    await ctx.addInitScript(n => { localStorage.setItem('katomia.nerd.v1', n ? '1' : '0') }, nerd)
    const page = await ctx.newPage()
    const errs = []; page.on('pageerror', e => errs.push(e.message.slice(0, 160)))
    await page.goto(`${BASE}/board.html?demo=1`, { waitUntil: 'networkidle' })
    await page.evaluate(() => { document.getElementById('preloader')?.remove(); document.getElementById('cookieNotice')?.remove() })
    await page.waitForTimeout(1000)
    return { ctx, page, errs }
  }
  const look = page => page.evaluate(() => {
    const shown = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' && el.closest('.app-menu-groupinner')?.getBoundingClientRect().height !== 0
    const lab = id => document.getElementById(id)?.closest('label')
    const menu = document.getElementById('appMenu')
    return { top: [...menu.querySelectorAll(':scope > .app-menu-item, :scope > .app-menu-group > .app-menu-grouphead')].filter(e => e.getClientRects().length).map(e => e.textContent.trim()),
      w: Math.round(menu.getBoundingClientRect().width),
      viewRow: shown(menu.querySelector('[data-menu-view="split"]')), layout: shown(lab('boardSkinSelect')), layoutText: lab('boardSkinSelect')?.firstChild?.textContent.trim(),
      selfBottom: shown(lab('boardPrefSelfBottom')), maxSeg: shown(lab('boardPrefMaxSeg')), partyOnly: shown(lab('boardPrefPartyOnly')),
      chips: ['boardPrefAutoArrange', 'boardPrefUiSize', 'boardPrefLayout', 'boardPrefChipShape', 'boardPrefChipStyle', 'boardPrefNet', 'boardPrefSticky', 'boardPrefTrailResidual'].map(id => shown(lab(id))),
      labHead: shown(menu.querySelector('[data-menu-group="view.lab"] > .app-menu-grouphead')),
      lab: ['boardPrefChipScale', 'boardPrefAnimSpeed', 'boardPrefHugRing', 'boardPrefClassicCounter', 'boardPrefAvatarSpoke', 'boardPrefZoneWalls'].map(id => shown(lab(id))),
      inMenu: ['boardPrefPickable', 'boardPrefExtSign', 'boardPrefTickets'].map(id => !!menu.querySelector('#' + id)),
      safeTop: Math.round(_boardSimEnv?.safeTop || 0), skin: document.body.dataset.boardSkin }
  })
  {
    const { ctx, page, errs } = await visit()
    const closedTop = await page.evaluate(() => Math.round(_boardSimEnv?.safeTop || 0))
    await page.click('#appMenuBtn'); await page.waitForTimeout(300)
    const a = await look(page)
    ok(a.top.join('|') === '🏠 Home|➕ New circle|👁View▸|👤 You|💬 Send feedback', 'the board ☰ reads Home, New circle (S13-NEWCIRCLE1), View, You (and Send feedback) — no ⚙ Settings, no Circles', JSON.stringify(a.top))
    ok(!a.viewRow && !a.layout, 'View starts collapsed', JSON.stringify(a))
    await page.click('[data-menu-group="view"] > .app-menu-grouphead'); await page.waitForTimeout(400)
    const b = await look(page)
    ok(b.viewRow && b.layout && b.layoutText === 'Board layout' && b.partyOnly, 'View unrolls: the three screen views first, then Board layout, then Party only', JSON.stringify(b))
    ok(b.selfBottom && b.maxSeg && b.skin === 'ring16', 'Round Table shows You at bottom and Max on ring', JSON.stringify(b))
    ok(b.w === a.w, 'the menu kept its width while View unrolled', `${a.w} → ${b.w}`)
    ok(b.inMenu.every(x => !x), 'Pickable, Advanced signing and Allow tickets are no longer in the board menu', JSON.stringify(b.inMenu))
    ok(!b.labHead, 'normal mode: no Lab group', JSON.stringify(b))
    await page.click('[data-menu-group="view.chips"] > .app-menu-grouphead'); await page.waitForTimeout(400)
    const c = await look(page)
    ok(c.chips.every(Boolean), 'Chips: auto-arrange, size, layout, shape, style, net, sticky, trail after-glow', JSON.stringify(c.chips))
    ok(c.w === a.w, 'still the same width with Chips open too', `${a.w} → ${c.w}`)
    await page.selectOption('#boardPrefChipStyle', 'dark'); await page.waitForTimeout(700)
    const d = await look(page)
    ok(d.safeTop === closedTop, 'changing a chip setting with the menu open does not push the board down (header reserve ignores the open menu)', `${closedTop} → ${d.safeTop}`)
    await page.selectOption('#boardSkinSelect', 'carousel'); await page.waitForTimeout(700)
    const e = await look(page)
    ok(e.skin === 'carousel' && !e.selfBottom && !e.maxSeg && e.layout, 'Carousel: You at bottom and Max on ring step out of the way', JSON.stringify(e))
    await page.selectOption('#boardSkinSelect', 'ring16'); await page.waitForTimeout(500)
    const f = await look(page)
    ok(f.skin === 'ring16' && f.selfBottom && f.maxSeg, 'back to Round Table, they come back', JSON.stringify(f))
    // You → Preferences on a board: the three gameplay switches, live
    await page.click('#appMenuBtn'); await page.waitForTimeout(150)
    await page.evaluate(() => { document.getElementById('appMenu').classList.remove('hidden'); document.querySelector('[data-menu-profile]').click() })
    await page.waitForTimeout(500)
    const p = await page.evaluate(() => { const pk = document.getElementById('boardPrefPickable'); return { inModal: !!pk?.closest('#profileModal'), disabled: pk?.disabled,
      ext: !!document.getElementById('boardPrefExtSign')?.closest('#profileModal'), tix: !!document.getElementById('boardPrefTickets')?.closest('#profileModal'),
      uiSizeInModal: !!document.querySelector('#profileModal #boardPrefUiSize') } })
    ok(p.inModal && p.disabled === false && p.ext && p.tix && !p.uiSizeInModal, 'You → Preferences holds Pickable (live on a board), Advanced signing and Allow tickets; Size is gone from it', JSON.stringify(p))
    ok(!errs.length, 'no page errors', JSON.stringify(errs))
    await ctx.close()
  }
  {
    const { ctx, page, errs } = await visit({ nerd: true })
    await page.click('#appMenuBtn'); await page.waitForTimeout(200)
    const st = await page.evaluate(() => ({ view: document.querySelector('[data-menu-group="view"]').classList.contains('is-open'), chips: document.querySelector('[data-menu-group="view.chips"]').classList.contains('is-open') }))
    if (!st.view) { await page.click('[data-menu-group="view"] > .app-menu-grouphead'); await page.waitForTimeout(400) }
    await page.click('[data-menu-group="view.lab"] > .app-menu-grouphead'); await page.waitForTimeout(400)
    const g = await look(page)
    ok(g.labHead && g.lab.every(Boolean), 'developer mode: a 🧪 Lab group with chip scale, anim speed, hug ring, classic counter, avatar spoke, zone walls', JSON.stringify(g.lab))
    ok(g.top.some(t => /Developer/.test(t)), 'and the 🧪 Developer group at the foot of the menu', JSON.stringify(g.top))
    ok(!errs.length, 'no page errors (developer mode)', JSON.stringify(errs))
    await ctx.close()
  }
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } })
    const page = await ctx.newPage()
    await page.goto(`${BASE}/index.html`, { waitUntil: 'load' }); await page.waitForTimeout(800)
    await page.evaluate(() => document.querySelector('[data-menu-profile]').click()); await page.waitForTimeout(500)
    const p = await page.evaluate(() => ({ disabled: document.getElementById('boardPrefPickable')?.disabled, note: document.getElementById('kprefPickableScope')?.textContent }))
    ok(p.disabled === true && /inside a circle/.test(p.note), 'off a board Pickable shows disabled and says it is set inside a circle', JSON.stringify(p))
    await ctx.close()
  }
}

console.log('13. MENU-YOU1: the You modal — Reputation / Commit, one intent key, Fees and rewards, Preferences, Tech')
{
  const youModal = async nerd => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } })
    await ctx.addInitScript(n => localStorage.setItem('katomia.nerd.v1', n ? '1' : '0'), nerd)
    const page = await ctx.newPage()
    const errs = []; page.on('pageerror', e => errs.push(e.message.slice(0, 160)))
    await page.goto(`${BASE}/index.html`, { waitUntil: 'load' }); await page.waitForTimeout(800)
    await page.evaluate(() => { document.querySelector('[data-menu-profile]').click(); document.querySelectorAll('#profileModal details.profile-section').forEach(d => { d.open = true }) })
    await page.waitForTimeout(500)
    // the Reputation fold shows once a signable wallet account is chosen (kauthRenderLadder) — no wallet here, so show it
    await page.evaluate(() => document.getElementById('profileCommitSection').classList.remove('hidden'))
    const r = await page.evaluate(() => {
      const M = document.getElementById('profileModal')
      const shown = el => !!el && el.getClientRects().length > 0
      const sec = cls => M.querySelector('details.' + cls)
      const has = (d, id) => !!d?.querySelector('#' + id) && shown(d.querySelector('#' + id).closest('label, div, button'))
      return {
        titles: [...M.querySelectorAll('details.profile-section > summary, .profile-section > .profile-section-title, details.profile-commit > summary')].filter(shown).map(e => e.textContent.replace(/\s+/g, ' ').trim()),
        commitBtn: document.getElementById('authBtn')?.textContent.trim(),
        keys: [...M.querySelectorAll('#profilePubkey, #profileCommitPubkey')].map(e => e.id),
        scopeInFold: !!document.getElementById('profileScope')?.closest('#profileCommitSection'),
        kvacInFees: !!document.getElementById('profileKvac')?.closest('details.profile-fees'),
        prefs: ['kprefAutoAdd', 'kprefAutoSignReq', 'boardPrefPickable', 'boardPrefExtSign', 'boardPrefTickets'].map(id => has(sec('profile-prefs'), id)),
        tech: ['katomia-nerd-toggle', 'kdiagRemoteToggle', 'profileCopyDiagBtn', 'profileBuildStamp'].map(id => has(sec('profile-tech'), id)),
        prefWords: (sec('profile-prefs')?.textContent || '').replace(/\s+/g, ' ')
      }
    })
    await page.evaluate(() => { document.getElementById('profileCommitSection').open = true })
    const more0 = await page.evaluate(() => document.getElementById('authCommitMore').hidden)
    await page.click('#profileCommitSection .profile-info'); await page.waitForTimeout(150)
    const more1 = await page.evaluate(() => document.getElementById('authCommitMore').hidden)
    r.more = [more0, more1]; r.errs = errs
    // AUTH-NETSTATEMENT1: the statements name the network (feedback zulu-november-92)
    r.statements = await page.evaluate(() => {
      window.__kauthActive = '0.0.1879'; window.__kauthWcSet = new Set(['0.0.1879']); window.__kamActive = '0.0.1879'
      const sel = document.getElementById('authAccount'); if (sel) sel.innerHTML = '<option value="0.0.1879">0.0.1879</option>'
      const ksel = document.getElementById('kamAccount'); if (ksel) ksel.innerHTML = '<option value="0.0.1879">0.0.1879</option>'
      updateAuthStatement(); kamUpdateStatement()
      return [document.getElementById('authStatement').textContent, document.getElementById('kamStatement').textContent]
    })
    await ctx.close(); return r
  }
  const a = await youModal(false)
  ok(a.titles.join('|') === 'Wallet connection|🔗 Reputation optional|Preferences|Tech', 'normal mode: Wallet connection, 🔗 Reputation, Preferences, Tech — no Fees and rewards', JSON.stringify(a.titles))
  ok(a.commitBtn === '◈ Commit', 'the button is just "Commit"', a.commitBtn)
  ok(a.more[0] === true && a.more[1] === false, 'the short line\'s ⓘ unrolls the longer explanation on a tap', JSON.stringify(a.more))
  ok(a.prefs.join() === 'true,true,true,false,false' && !/Size/.test(a.prefWords), 'Preferences: auto-add, auto-request signatures, Pickable — the two lab switches only in developer mode, no Size', JSON.stringify(a.prefs))
  ok(a.tech.every(Boolean), 'Tech: nerd mode, remote logging, copy diagnostics, build stamp', JSON.stringify(a.tech))
  ok(a.statements.every(t => /control Hedera Testnet account 0\.0\.1879/.test(t)), 'both statements say "I control Hedera Testnet account 0.0.1879"', JSON.stringify(a.statements))
  ok(!a.errs.length, 'no page errors', JSON.stringify(a.errs))
  const b = await youModal(true)
  ok(b.titles.join('|') === 'Wallet connection|🔗 Reputation optional|Fees and rewards|Preferences|Tech', 'developer mode adds Fees and rewards', JSON.stringify(b.titles))
  ok(b.keys.join() === 'profileCommitPubkey' && b.scopeInFold && b.kvacInFees, 'the intent key appears once (in Reputation, with its scope); the access token sits in Fees and rewards', JSON.stringify(b))
  ok(b.prefs.every(Boolean), 'developer mode: Advanced signing and Allow tickets join Preferences', JSON.stringify(b.prefs))
}

console.log('14. LANDING-NET1 + RECENT-VISITS1 + LIVE-NOW1 + LIST-MINE1: Home by network, your way back, who is here now; Circles "Mine" and ▶ ⏸ 👁')
{
  const A = (playing, waiting, watching) => ({ accounts: 2, pending: 0, playing, waiting, watching, lastActivity: Date.now() })
  const G = (id, net, name, act, you) => ({ id, config: { tradingMode: 'proposal', network: net }, profile: { name }, activity: act, ...(you ? { you: { accounts: you } } : {}) })
  const GAMES = { ok: true, games: {
    't-prop': G('t-prop', 'testnet', '🐫 proposal', A(0, 1, 0), 1), 'm-prop': G('m-prop', 'mainnet', '🐫 Silk Road', A(0, 0, 0)),
    't-busy': G('t-busy', 'testnet', 'Busy', A(4, 1, 2)), 't-bench': G('t-bench', 'testnet', 'Bench', A(0, 3, 0)), 't-stands': G('t-stands', 'testnet', 'Stands', A(0, 0, 5)),
    't-quiet': G('t-quiet', 'testnet', 'Quiet', A(0, 0, 0)), 't-a': G('t-a', 'testnet', 'Alpha', A(1, 0, 0)), 't-b': G('t-b', 'testnet', 'Bravo', A(0, 1, 1)),
    't-c': G('t-c', 'testnet', 'Charlie', A(0, 0, 1)), 'm-live': G('m-live', 'mainnet', 'Main live', A(2, 0, 0)),
    't-prop~3': G('t-prop~3', 'testnet', 'side room', A(2, 0, 0), 1) } }
  const visit = async (path, { net = 'testnet', nerd = false, recent = null } = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } })
    // seed the TOP page only — the bubble entry's hidden preview frames run init scripts too
    await ctx.addInitScript(([v, n, r]) => { if (window.top !== window) return; localStorage.setItem('katomiaNetwork', v); localStorage.setItem('katomia.nerd.v1', n ? '1' : '0'); if (r) localStorage.setItem('katomiaRecent', JSON.stringify(r)) }, [net, nerd, recent])
    let token = null
    await ctx.route('**/hapi/katomia/games*', r => { token = r.request().headers()['x-player-token']; r.fulfill({ contentType: 'application/json', body: JSON.stringify(GAMES) }) })
    const page = await ctx.newPage()
    const errs = []; page.on('pageerror', e => errs.push(e.message.slice(0, 160)))
    await page.goto(`${BASE}/${path}`, { waitUntil: 'load' }); await page.waitForTimeout(900)
    return { ctx, page, errs, token: () => token }
  }
  const home = page => page.evaluate(() => ({
    doors: [...document.querySelectorAll('.landing-list .landing-card')].filter(c => !c.hidden && c.getClientRects().length).map(c => c.querySelector('.landing-card-label').textContent.trim().split('\n')[0]),
    recent: [...document.querySelectorAll('#landingRecent .landing-row')].map(r => r.dataset.id), recentShown: !document.getElementById('landingRecent').hidden,
    live: [...document.querySelectorAll('#landingLive .landing-row')].map(r => r.dataset.id),
    more: document.querySelector('#landingRecent [data-more]')?.textContent.trim() || null,
    aud: document.querySelector('#landingLive .landing-row[data-id="t-busy"] .katomia-aud')?.textContent.replace(/\s+/g, ' ').trim() || '',
    sideHref: document.querySelector('#landingRecent .landing-row[data-id="t-prop~3"] a')?.getAttribute('href') || null }))
  {
    const { ctx, page, errs, token } = await visit('index.html', { net: 'testnet', recent: [
      { id: 't-prop~3', view: 'board', net: 'testnet', name: '', at: 5 }, { id: 't-busy', view: 'board', net: 'testnet', at: 4 },
      { id: 'm-prop', view: 'board', net: 'mainnet', at: 3 }, { id: 't-quiet', view: 'board', net: 'testnet', at: 2 }, { id: 'kqa-x', view: 'game', net: 'testnet', name: 'Old order book', at: 1 }] })
    const h = await home(page)
    ok(h.doors.some(t => /Testnet/.test(t)) && !h.doors.some(t => /Mainnet|Playnet/.test(t)) && h.doors.some(t => /Watch/.test(t)), 'Home on Testnet: the Testnet door (and the watch-only demo), not Mainnet or Playnet', JSON.stringify(h.doors))
    ok(h.recentShown && h.recent.join() === 't-prop~3,t-busy,t-quiet' && /Show all \(4\)/.test(h.more || ''), 'Recently visited: newest first, the last three, "Show all (4)" — and the mainnet visit is not shown on Testnet (NETWORK-PAGE1)', JSON.stringify(h))
    ok(h.sideHref === '/board/t-prop~3', 'side circles are in your history (unlike the Circles list) and link straight back', String(h.sideHref))
    ok(!h.live.includes('t-busy') && h.live.join() === 't-a,t-bench,t-b,t-prop,t-stands', 'Live now: top five on Testnet by playing, then waiting, then watching — minus what Recent already shows, no side circles, no mainnet', JSON.stringify(h.live))
    ok(typeof token() === 'string' && token().length > 8, 'Home asks the games list with this browser\'s player token (so `you` can come back)', String(token()))
    await page.click('#landingRecent [data-more]'); await page.waitForTimeout(100)
    const all = await home(page)
    ok(all.recent.length === 4 && !all.recent.includes('m-prop') && /Show fewer/.test(all.more || ''), 'Show all lists the whole history on this network', JSON.stringify(all.recent))
    await page.click('#landingRecent [data-forget="t-quiet"]'); await page.waitForTimeout(400)
    const forgot = await page.evaluate(() => ({ rows: [...document.querySelectorAll('#landingRecent .landing-row')].map(r => r.dataset.id), stored: JSON.parse(localStorage.getItem('katomiaRecent')).map(x => x.id), url: location.pathname }))
    ok(!forgot.rows.includes('t-quiet') && !forgot.stored.includes('t-quiet') && forgot.url.endsWith('/index.html'), '× forgets one visit, here and in storage, without navigating (the row\'s bubble entry never fires)', JSON.stringify(forgot))
    const dressed = await page.evaluate(() => [...document.querySelectorAll('#landingRecent .landing-row, #landingLive .landing-row')].every(r => r.dataset.kbDressed === '1'))
    ok(dressed, 'every Recent and Live row is dressed with the Circles bubble (BUBBLE-LINKS1)', String(dressed))
    await page.click('#landingRecent [data-clear]'); await page.waitForTimeout(100)
    const cleared = await home(page)
    const stored = await page.evaluate(() => localStorage.getItem('katomiaRecent'))
    ok(!cleared.recentShown && stored === null && cleared.live.includes('t-busy'), 'Clear history empties it (section hidden), and Live now can show what Recent was hiding', JSON.stringify({ cleared, stored }))
    await page.click('#appMenuBtn'); await page.waitForTimeout(150)
    await page.click('#appMenu [data-net="mainnet"]'); await page.waitForTimeout(120)
    // MENU-NETCLOSE1: applied at once, the pick blinks, and the menu then closes by itself
    const mid = await page.evaluate(() => ({ open: !document.getElementById('appMenu').classList.contains('hidden'), blink: document.querySelector('#appMenu [data-net="mainnet"]').classList.contains('is-picked'), net: localStorage.getItem('katomiaNetwork') }))
    await page.waitForTimeout(400)
    const closed = await page.evaluate(() => document.getElementById('appMenu').classList.contains('hidden'))
    ok(mid.open && mid.blink && mid.net === 'mainnet' && closed, 'picking a network applies it at once, blinks the pick, then closes the menu', JSON.stringify({ mid, closed }))
    const m = await home(page)
    ok(m.doors.some(t => /Mainnet/.test(t)) && !m.doors.some(t => /Testnet/.test(t)) && m.live.join() === 'm-live', 'switching to Mainnet swaps the door and Live now with it', JSON.stringify(m))
    const nerdRow = await page.evaluate(() => ({ home: !!document.querySelector('.landing-skin-picker, #landingSkinSel, .landing-tuner'), pref: !!document.querySelector('#profileModal .kpref-design #kprefHomeSkin'), shown: (e => !!e && e.getClientRects().length > 0)(document.querySelector('.kpref-design')) }))
    ok(!nerdRow.home && nerdRow.pref, 'HOME-NERDPREFS1: no skin picker / theme test / tuner on Home — they live in You → Preferences', JSON.stringify(nerdRow))
    ok(!errs.length, 'no page errors on Home', JSON.stringify(errs))
    await ctx.close()
  }
  {
    const { ctx, page } = await visit('index.html', { net: 'playnet', nerd: true })
    const h = await home(page)
    ok(h.doors.some(t => /Playnet/.test(t)) && !h.doors.some(t => /Testnet|Mainnet/.test(t)), 'developer mode on Playnet: the Playnet door (p-prop)', JSON.stringify(h.doors))
    ok(!h.recentShown, 'no history yet: no Recently visited section at all', JSON.stringify(h))
    // HOME-NERDPREFS1: in nerd mode the moved row shows in You → Preferences, and the skin pick still reloads Home with ?skin=
    await page.evaluate(() => { openKatomiaProfile(); const d = document.querySelector('#profileModal .profile-prefs'); if (d) d.open = true })
    await page.waitForTimeout(300)
    const pr = await page.evaluate(() => ({ shown: (e => !!e && e.getClientRects().length > 0)(document.querySelector('#profileModal .kpref-design')), skin: document.getElementById('kprefHomeSkin')?.value, dark: !!document.querySelector('#profileModal .kpref-design [data-kdark-btn]'), tuner: !!document.getElementById('kprefTuneBox') }))
    ok(pr.shown && pr.skin === 'paper' && pr.dark && pr.tuner, 'nerd mode: Home page skin, the 🌗 theme test and the entry tuning are in You → Preferences', JSON.stringify(pr))
    await Promise.all([page.waitForNavigation({ waitUntil: 'load' }), page.selectOption('#kprefHomeSkin', 'clay')])
    const sk = await page.evaluate(() => ({ q: location.search, body: document.body.className.match(/lskin-\w+/)?.[0] }))
    ok(/skin=clay/.test(sk.q), 'picking a skin there reloads Home with ?skin= (the URL still carries it)', JSON.stringify(sk))
    await ctx.close()
  }
  // a visit is recorded from the board, under the circle's own id
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } })
    const page = await ctx.newPage()
    await page.goto(`${BASE}/board.html?demo=1`, { waitUntil: 'networkidle' }); await page.waitForTimeout(1200)
    // the sandbox sets its first state directly; a real board gets every state through the frame handler
    const r = await page.evaluate(() => {
      katomiaHandleFrame({ data: JSON.stringify({ type: 'game_state', meta: { id: 'QA-VISIT~2', network: 'testnet', profile: { name: 'Visit me' } }, state, myPlayerId: currentPlayerId }) })
      return JSON.parse(localStorage.getItem('katomiaRecent') || '[]')
    })
    ok(r.length === 1 && r[0].id === 'QA-VISIT~2' && r[0].view === 'board' && r[0].net === 'testnet' && r[0].name === 'Visit me', 'a board state records the visit under the circle it names — side circles included', JSON.stringify(r))
    await ctx.close()
  }
  // PREVIEW-FRAME1: a board pre-loaded in the bubble entry's hidden frame paints, but records
  // no visit (and, live, seats nothing and lets its socket go)
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } })
    const page = await ctx.newPage()
    await page.goto(`${BASE}/index.html`, { waitUntil: 'load' }); await page.waitForTimeout(500)
    await page.evaluate(b => { localStorage.removeItem('katomiaRecent'); const f = document.createElement('iframe'); f.dataset.kboWarm = b; f.src = b; f.id = 'qaWarm'; document.body.appendChild(f) }, `${BASE}/board.html?demo=1`)
    await page.waitForTimeout(2500)
    const r = await page.evaluate(() => { const w = document.getElementById('qaWarm').contentWindow
      w.katomiaHandleFrame({ data: JSON.stringify({ type: 'game_state', meta: { id: 'QA-PREVIEW', network: 'testnet' }, state: w.state, myPlayerId: w.currentPlayerId }) })
      return { preview: w.KATOMIA_PREVIEW, recent: localStorage.getItem('katomiaRecent'), top: window.KATOMIA_PREVIEW || false } })
    ok(r.preview === true && r.top === false && r.recent === null, 'a hover pre-load knows it is a preview and records no visit', JSON.stringify(r))
    await ctx.close()
  }
  // Circles: Mine row + the audience on each card
  {
    const { ctx, page, errs } = await visit('circles.html', { net: 'testnet' })
    const c = await page.evaluate(() => ({ rows: [...document.querySelectorAll('.circles-filterrow')].map(r => r.textContent.replace(/\s+/g, ' ').trim()),
      mine: !!document.querySelector('.circle-card .circle-chip--mine'), aud: [...document.querySelectorAll('.circle-card')].find(c => /Busy/.test(c.textContent))?.querySelector('.katomia-aud')?.textContent.replace(/\s+/g, ' ').trim() }))
    ok(c.rows.some(r => /^Mine ?I'm in ?1 ?Others ?\d+/.test(r)) && c.mine, 'Circles: a "Mine" row (I\'m in / Others) and a "you\'re in" chip on the circle you are seated at', JSON.stringify(c))
    ok(/▶.?4/.test(c.aud || '') && /⏸.?1/.test(c.aud || '') && /👁.?2/.test(c.aud || ''), 'each card carries ▶ playing ⏸ waiting 👁 watching', JSON.stringify(c.aud))
    await page.click('.circles-filterrow:has(.circles-filterlabel:text-is("Mine")) .circles-filter >> nth=1'); await page.waitForTimeout(200)
    const only = await page.evaluate(() => ({ names: [...document.querySelectorAll('#circlesList .circle-name')].map(e => e.textContent), url: location.search }))
    ok(only.names.join() === '🐫 proposal' && /mine=in/.test(only.url), 'untick Others: only the circles you are in, and ?mine=in in the URL', JSON.stringify(only))
    ok(!errs.length, 'no page errors on Circles', JSON.stringify(errs))
    await ctx.close()
  }
}

console.log('15. VIEW-MSGS1/2 + VIEW-SNAP1 + HUB-PREVIEW1: messages is a view, the menu stays open, the bar drags between all three views, the K is the preview')
{
  const { page, errs } = await open('')
  const view = () => page.evaluate(() => ({ v: boardCurrentView(), menuOpen: !document.getElementById('appMenu').classList.contains('hidden'),
    dock: !!document.getElementById('boardChatDock'), close: !!document.getElementById('boardChatFullClose'),
    bar: (r => r && [Math.round(r.top), Math.round(r.bottom)])(document.querySelector('.ring-footer')?.getBoundingClientRect()),
    menuBtnOnTop: (b => { const r = b.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === b })(document.getElementById('appMenuBtn')),
    listTop: Math.round(document.querySelector('#boardChatDock .kchat-dock-list')?.getBoundingClientRect().top || 0),
    // VIEW-MSGS2: the messages view is the dock itself — full height, the split's own look
    dockBox: (d => d && d.getClientRects().length ? [Math.round(d.getBoundingClientRect().top), Math.round(d.getBoundingClientRect().bottom), innerHeight] : null)(document.getElementById('boardChatDock')),
    look: (d => d && { bg: getComputedStyle(d).backgroundColor, font: getComputedStyle(d.querySelector('.kchat-row') || d.querySelector('.kchat-dock-list')).fontSize })(document.getElementById('boardChatDock')),
    sendOk: (i => { if (!i || !i.getClientRects().length) return null; const r = i.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === i })(document.querySelector('#boardChatDock .kchat-send input')),
    play: !!document.querySelector('.ring-footer .ring-footer-play'), focus: typeof boardFocusMode !== 'undefined' && boardFocusMode }))
  // drag the bar's blank grip area (its top-centre, where the two lines are) by dy
  const dragBar = async dy => {
    const r = await page.evaluate(() => { const b = document.querySelector('.ring-footer').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + 3 } })
    await page.mouse.move(r.x, r.y); await page.mouse.down()
    for (let i = 1; i <= 12; i++) await page.mouse.move(r.x, r.y + dy * i / 12)
    await page.mouse.up(); await page.waitForTimeout(500)
  }
  await page.click('#appMenuBtn'); await page.waitForTimeout(200)
  if (!(await page.evaluate(() => document.querySelector('[data-menu-group="view"]').classList.contains('is-open')))) { await page.click('[data-menu-group="view"] > .app-menu-grouphead'); await page.waitForTimeout(350) }
  await page.click('[data-menu-view="split"]'); await page.waitForTimeout(400)
  const a = await view()
  ok(a.v === 'split' && a.menuOpen && a.dock, 'Split from ☰ → View: the menu stays open', JSON.stringify(a))
  await page.click('[data-menu-view="messages"]'); await page.waitForTimeout(400)
  const b = await view()
  ok(b.v === 'messages' && b.menuOpen && !b.close && b.menuBtnOnTop, 'Messages: a view — no Close, the menu still open, the ☰ on top of it', JSON.stringify(b))
  ok(b.bar && b.bar[0] < 90 && b.listTop >= b.bar[1] - 1 && b.sendOk === true, 'the bar sits under the ☰ row, the transcript starts below it, and the send box is reachable', JSON.stringify(b))
  ok(b.dockBox && Math.abs(b.dockBox[0] - b.bar[1]) <= 2 && b.dockBox[1] >= b.dockBox[2] - 1, 'VIEW-MSGS2: the transcript runs from under the bar to the foot of the screen (it was cropped at ~44vh)', JSON.stringify(b.dockBox))
  ok(a.look && b.look && a.look.bg === b.look.bg && a.look.font === b.look.font, 'VIEW-MSGS2: messages alone looks exactly like the split\'s messages (same background, same font size)', JSON.stringify({ split: a.look, messages: b.look }))
  await page.click('[data-menu-view="board"]'); await page.waitForTimeout(400)
  const c = await view()
  ok(c.v === 'board' && c.menuOpen, 'Board alone from the menu, menu still open', JSON.stringify(c))
  await page.click('#appMenuBtn'); await page.waitForTimeout(200)
  const lim = await page.evaluate(() => { const b = document.querySelector('.ring-footer').getBoundingClientRect(); return { barH: Math.round(b.height) } })
  // VIEW-SNAP2: from the board alone the drag FOLLOWS the finger; too short and it snaps closed again
  await dragBar(-40)
  const d0 = await view()
  ok(d0.v === 'board', 'board alone: a short drag up (under the dock\'s floor) snaps closed again', JSON.stringify(d0))
  await dragBar(-200)
  const d = await view()
  const dH = await page.evaluate(() => parseInt(getComputedStyle(document.documentElement).getPropertyValue('--kchat-clear-b')))
  ok(d.v === 'split' && Math.abs(dH - 200) <= 12, 'board alone: dragging the bar UP opens the split where the finger lets go (no jump)', JSON.stringify({ d: d.v, dH }))
  // split → drag way down → board alone (snap)
  await dragBar(600)
  const e = await view()
  ok(e.v === 'board', 'split: dragging the bar all the way DOWN snaps to the board alone', JSON.stringify(e))
  await dragBar(-200)
  const e2 = await view()
  // split → drag way up → messages (snap)
  await dragBar(-700)
  const f = await view()
  ok(e2.v === 'split' && f.v === 'messages', 'split: dragging the bar all the way UP snaps to messages alone', JSON.stringify({ e2: e2.v, f }))
  ok(f.bar && f.bar[0] <= 1 && f.menuBtnOnTop && f.listTop >= f.bar[1] - 1, 'messages alone: the bar is right at the top, the ☰ sits on it, the transcript starts below it', JSON.stringify(f))
  // messages → a short drag down snaps back; a longer one follows into a split
  await dragBar(60)
  const g0 = await view()
  ok(g0.v === 'messages', 'messages alone: a short drag down snaps back to messages', JSON.stringify(g0))
  await dragBar(320)
  const g = await view()
  ok(g.v === 'split', 'messages alone: dragging the bar further DOWN follows the finger into a split', JSON.stringify(g))
  // a small drag inside the limits stays a split (no sliver, no snap)
  await dragBar(-30)
  const h = await view()
  ok(h.v === 'split', 'a small drag inside the limits stays a split', JSON.stringify(h))
  const one = await page.evaluate(() => ({ dockGrip: (g => !!g && g.getClientRects().length > 0)(document.querySelector('#boardChatDock .kchat-drag')),
    grip: (g => g && (r => ({ mid: Math.abs((r.top + r.height / 2) - (b => b.top + b.height / 2)(document.querySelector('.ring-footer').getBoundingClientRect())) < 3 }))(g.getBoundingClientRect()))(document.querySelector('.ring-footer .ring-footer-grip')) }))
  ok(!one.dockGrip && one.grip && one.grip.mid, 'one handle: the bar\'s grip lines sit in its middle, and the dock\'s own line is gone', JSON.stringify(one))
  // K hub = preview
  ok(!h.play, 'the ring\'s bar has no ▶ any more', JSON.stringify(h))
  const hubPt = await page.evaluate(() => { const r = document.querySelector('.ring-hub').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })
  await page.mouse.click(hubPt.x, hubPt.y); await page.waitForTimeout(500)
  const i1 = await view()
  const shade = await page.evaluate(() => !!document.querySelector('.ring-focusshade'))
  await page.mouse.click(hubPt.x, hubPt.y); await page.waitForTimeout(900)
  const i2 = await view()
  ok(i1.focus && shade && !i2.focus, 'tapping the K toggles the preview on (spotlight) and off', JSON.stringify({ on: i1.focus, shade, off: !i2.focus }))
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()
  const cr = await open('skin=carousel')
  const cp = await cr.page.evaluate(() => !!document.querySelector('.ring-footer .ring-footer-play'))
  ok(cp, 'the Carousel (no K hub) keeps its ▶', String(cp))
  await cr.page.close()
  // a spectator's "You're watching" ribbon is the grip too
  const sp = await open('')
  await sp.page.evaluate(() => { document.body.classList.add('spectating'); boardSetView('board') }); await sp.page.waitForTimeout(400)
  const rib = await sp.page.evaluate(() => { const r = document.querySelector('.kspec-ribbon').getBoundingClientRect(); return { x: r.left + 20, y: r.top + r.height / 2, shown: r.height > 0 } })
  await sp.page.mouse.move(rib.x, rib.y); await sp.page.mouse.down()
  for (let i = 1; i <= 12; i++) await sp.page.mouse.move(rib.x, rib.y - 220 * i / 12)
  await sp.page.mouse.up(); await sp.page.waitForTimeout(500)
  const sv = await sp.page.evaluate(() => boardCurrentView())
  ok(rib.shown && sv === 'split', 'watching only: dragging the "You\'re watching" ribbon up opens the split, like the players\' bar', JSON.stringify({ rib, sv }))
  await sp.page.close()
}

console.log('16. BAR-ACTONLY1: the bar lists only the accounts that need to lock or sign, and has no button when there is nothing to do')
{
  const { page, errs } = await open('')
  const bar = () => page.evaluate(() => ({
    opts: [...document.querySelectorAll('.ring-footer .ring-footer-accsel option')].map(o => o.value).filter(v => v !== '__add'),
    btn: document.querySelector('.ring-footer [data-testid="lock"], .ring-footer [data-testid="sign"]')?.textContent.trim() || null,
    sel: document.querySelector('.ring-footer .ring-footer-accsel')?.value,
    mine: getAccounts().filter(a => isMyAccount(a)).map(a => a.id),
    party: getAccounts().filter(a => isMyAccount(a) && boardInMyParty(a, getAccounts())).map(a => a.id) }))
  const a = await bar()
  ok(a.party.length >= 1 && a.party.length < a.mine.length, 'fixture: some of my accounts are in a deal and some are not', JSON.stringify(a))
  ok(a.opts.join() === a.party.join() && /Lock/.test(a.btn || ''), 'in a deal: the list holds only my accounts in it, and Lock is there', JSON.stringify(a))
  // no deal anywhere → no button, every account listed (the list is also how you add one)
  // a NEW state object — lock progress is cached per state (as each broadcast is a new one)
  await page.evaluate(() => { window.__dealState = state; state = JSON.parse(JSON.stringify(state)); Object.values(state.accounts).forEach(x => { x.basket = [] }); render() }); await page.waitForTimeout(300)
  const b = await bar()
  ok(b.btn === null && b.opts.join() === b.mine.join(), 'nothing in a deal: no Lock button, all my accounts in the list', JSON.stringify(b))
  // signing: party accounts that have not signed, the next one already selected
  await page.evaluate(() => {
    const mine = getAccounts().filter(a => isMyAccount(a)).map(a => a.id.split(':')[1])
    window.__realDetect = boardDetectSigning
    window.boardDetectSigning = () => ({ tx: { txid: 'QA-TX' }, legs: { [mine[0]]: { recv: [], send: [] }, [mine[1]]: { recv: [], send: [] } }, status: 'pending', expiry: Date.now() + 60000 })
    boardSignStatus = { txid: 'QA-TX', byAccount: { [mine[0]]: 'signed', [mine[1]]: 'pending' } }
    render()
  }); await page.waitForTimeout(300)
  const c = await bar()
  ok(c.opts.length === 1 && c.opts[0] === c.mine[1] && c.sel === c.mine[1] && /Sign/.test(c.btn || ''), 'signing: only the party account still to sign is listed — selected, Sign ready', JSON.stringify(c))
  await page.evaluate(() => { const m = getAccounts().filter(a => isMyAccount(a)).map(a => a.id.split(':')[1]); boardSignStatus.byAccount[m[1]] = 'signed'; render() }); await page.waitForTimeout(300)
  const d = await bar()
  ok(d.btn === null, 'everyone of mine has signed: no Sign button', JSON.stringify(d))
  // SIGN-SENDFIRST1: before the async signer read lands, senders come first (and are selected);
  // once it lands, an account that need not sign ("none") leaves the list
  await page.evaluate(() => {
    const mine = getAccounts().filter(a => isMyAccount(a)).map(a => a.id.split(':')[1])
    window.boardDetectSigning = () => ({ tx: { txid: 'QA-TX2' }, legs: { [mine[0]]: { recv: [{ assetId: 'HBAR', amount: 1 }], send: [] }, [mine[1]]: { recv: [], send: [{ assetId: 'HBAR', amount: 1 }] } }, status: 'pending', expiry: Date.now() + 60000 })
    boardSelectedAccount = null; render()
  }); await page.waitForTimeout(300)
  const s1 = await bar()
  ok(s1.opts.join() === [s1.mine[1], s1.mine[0]].join() && s1.sel === s1.mine[1] && /Sign/.test(s1.btn || ''), 'signing, signers not known yet: the sending account is listed first and selected (the stale last-tx status is ignored)', JSON.stringify(s1))
  await page.evaluate(() => { const m = getAccounts().filter(a => isMyAccount(a)).map(a => a.id.split(':')[1]); boardSignStatus = { txid: 'QA-TX2', byAccount: { [m[0]]: 'none', [m[1]]: 'pending' } }; render() }); await page.waitForTimeout(300)
  const s2 = await bar()
  ok(s2.opts.join() === s2.mine[1] && /Sign/.test(s2.btn || ''), 'the signer read lands: the receive-only account that need not sign drops off the list', JSON.stringify(s2))
  // the preference off = the old bar
  await page.evaluate(() => { localStorage.setItem('katomiaBarActOnly', '0'); render() }); await page.waitForTimeout(300)
  const e = await bar()
  ok(e.opts.join() === e.mine.join() && /Sign/.test(e.btn || ''), 'You → Preferences off: every account and the button, as before', JSON.stringify(e))
  await page.evaluate(() => { localStorage.removeItem('katomiaBarActOnly'); window.boardDetectSigning = window.__realDetect; boardSignStatus = null; state = window.__dealState; render() })
  const pref = await page.evaluate(() => ({ el: !!document.querySelector('#profileModal .profile-prefs #kprefBarActOnly') }))
  ok(pref.el, 'the switch lives in You → Preferences', JSON.stringify(pref))
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()
}

console.log('17. LOCKPROG-STALE1: a deal that arrives as an INCREMENTAL update (the live default) brings the Lock button')
{
  const { page, errs } = await open('')
  const frame = f => page.evaluate(f => katomiaHandleFrame({ data: JSON.stringify(f) }), f)
  // a full state with no deal, seq 5 (as a fresh join gets) …
  await page.evaluate(() => { const s = JSON.parse(JSON.stringify(state)); Object.values(s.accounts).forEach(x => { x.basket = [] }); window.__qaS = s })
  await page.evaluate(() => katomiaHandleFrame({ data: JSON.stringify({ type: 'game_state', seq: 5, meta: gameMeta, state: window.__qaS, myPlayerId: currentPlayerId }) }))
  await page.waitForTimeout(400)
  const a = await page.evaluate(() => ({ btn: document.querySelector('.ring-footer [data-testid="lock"]')?.textContent || null }))
  // … then the drop arrives as a game_delta that patches the SAME state object in place
  await frame({ type: 'game_delta', baseSeq: 5, seq: 6, myPlayerId: 'p1', patch: [{ op: 'set', path: ['accounts', 'p2:0.0.2002', 'basket'], value: [{ assetId: 'HBAR', amount: 1000000, fromId: 'p1:0.0.1111' }] }] })
  await page.waitForTimeout(500)
  const b = await page.evaluate(() => ({ btn: document.querySelector('.ring-footer [data-testid="lock"]')?.textContent || null, seq: window.__stateSeq,
    opts: [...document.querySelectorAll('.ring-footer .ring-footer-accsel option')].map(o => o.value).filter(v => v !== '__add') }))
  ok(a.btn === null && b.seq === 6 && /Lock/.test(b.btn || '') && b.opts.join() === 'p1:0.0.1111', 'no deal → no Lock; the drop arrives as a delta → Lock appears for the account in the deal', JSON.stringify({ a, b }))
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()
}

console.log('18. ASSETHIDE1: your own asset card hides the asset with the eye, in one tap, no confirm')
{
  const { page, errs } = await open('')
  let dialogs = 0; page.on('dialog', () => { dialogs++ })
  const pick = await page.evaluate(() => {
    const res = boardReserved(getAccounts())
    for (const a of getAccounts()) {
      if (!isMyAccount(a)) continue
      const out = new Set((res[a.id] || []).map(i => String(i.assetId)))
      const id = Object.keys(a.assets || {}).find(k => !out.has(String(k)))
      if (id) { boardAssetDetail(id, a, a.assets[id]); return { acc: a.id, id } }
    }
    return null
  })
  await page.waitForTimeout(300)
  const btn = await page.evaluate(() => { const b = document.querySelector('#boardAssetDetail [data-testid="asset-hide"]')
    return b && { text: b.textContent.trim(), eye: !!b.querySelector('svg line'), red: b.classList.contains('kbtn-red'), trash: /🗑/.test(document.getElementById('boardAssetDetail').textContent) } })
  ok(pick && btn && btn.text === 'Hide from table' && btn.eye && !btn.red && !btn.trash, 'the card offers "Hide from table" with the slashed eye, in a plain button — no red 🗑', JSON.stringify({ pick, btn }))
  // the demo's local reducer has no game_removeAsset, so the proof is the message the tap sends
  await page.evaluate(() => { window.__sent = []; const s0 = socket.send.bind(socket); socket.send = m => { window.__sent.push(JSON.parse(m)); return s0(m) } })
  await page.click('#boardAssetDetail [data-testid="asset-hide"]'); await page.waitForTimeout(400)
  const after = await page.evaluate(() => ({ open: !!document.getElementById('boardAssetDetail'), sent: window.__sent.filter(m => m.type === 'game_removeAsset') }))
  ok(dialogs === 0 && !after.open && after.sent.length === 1 && after.sent[0].assetId === pick.id && after.sent[0].accountId === pick.acc, 'one tap: no confirm, the card closes and the asset is taken off the table', JSON.stringify({ dialogs, after }))
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()
}

console.log('19. CAROUSEL-FIT1 + SIM-NOBUNCH1: the carousel uses the full width with no nested scrollbars; moving one chip does not squeeze the rest')
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } })
  const errs = []; page.on('pageerror', e => errs.push(e.message.slice(0, 160)))
  await page.goto(`${BASE}/board.html?demo=1&skin=carousel`, { waitUntil: 'networkidle' })
  await page.evaluate(() => { document.getElementById('preloader')?.remove(); document.getElementById('cookieNotice')?.remove(); boardSetView('board') }); await page.waitForTimeout(800)
  const car = () => page.evaluate(() => ({
    rows: [...document.querySelectorAll('.carousel-row')].map(r => { const t = r.querySelector('.carousel-track'); const used = [...t.querySelectorAll('.carousel-card')].reduce((w, c) => w + c.getBoundingClientRect().width, 0); return { fill: Math.round(100 * used / t.clientWidth), fits: r.classList.contains('carousel-row--fits'), arrows: [...r.querySelectorAll('.carousel-arrow')].some(a => getComputedStyle(a).visibility !== 'hidden') } }),
    scrollers: [...document.querySelectorAll('.carousel-card .board-band')].filter(b => ['auto', 'scroll'].includes(getComputedStyle(b).overflowY)).length,
    overflowing: [...document.querySelectorAll('.carousel-card .board-band')].filter(b => b.scrollHeight > b.clientHeight + 1 && getComputedStyle(b).overflowY !== 'visible').length }))
  const a = await car()
  ok(a.rows.every(r => r.fill >= 98 && r.fits && !r.arrows) && a.scrollers === 0, 'desktop: every row\'s stalls share the full width (was a fixed 260px each), no arrows when they fit, no scrolling store', JSON.stringify(a))
  // B95-NFTPILE1 caps a store's chips (16 here); this crowd is made on purpose, so lift the cap for it
  await page.evaluate(() => { window.__boardStoreCap = 1000; const x = Object.values(state.accounts).find(q => isMyAccount(q)); for (let i = 0; i < 200; i++) x.assets['0.0.7' + (700 + i)] = 100 + i; state = JSON.parse(JSON.stringify(state)); render() }); await page.waitForTimeout(600)
  const b = await car()
  const cz = await page.evaluate(() => [...document.querySelectorAll('.carousel-card .board-band')].some(x => parseFloat(x.style.getPropertyValue('--cz')) > 0))
  ok(b.scrollers === 0 && cz, 'a crowded store compresses its chips (overlap) instead of growing a scrollbar', JSON.stringify({ b, cz }))
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()
  // SIM-NOBUNCH1: a settled crowd keeps its soft spring when one chip is moved by hand
  const { page: rp, errs: rerrs } = await open('')
  await rp.setViewportSize({ width: 1278, height: 1270 })
  await rp.evaluate(() => { window.__boardStoreCap = 1000; boardSetView('board'); const x = Object.values(state.accounts).find(q => isMyAccount(q)); for (let i = 0; i < 24; i++) x.assets['0.0.7' + (700 + i)] = 100 + i; state = JSON.parse(JSON.stringify(state)); render() })
  await rp.waitForTimeout(6000)
  const spread = () => rp.evaluate(() => { const zk = [..._boardSimBodies.values()].find(b => b.el && b.el.dataset.assetId === '0.0.7705').zoneKey; const bs = [..._boardSimBodies.values()].filter(b => b.zoneKey === zk && b.el && !b.inner); const cx = bs.reduce((t, b) => t + b.x, 0) / bs.length, cy = bs.reduce((t, b) => t + b.y, 0) / bs.length; return bs.reduce((t, b) => t + Math.hypot(b.x - cx, b.y - cy), 0) / bs.length })
  const d0 = await spread()
  const moved = await rp.evaluate(() => { const b = [..._boardSimBodies.values()].find(b => b.el && b.el.dataset.assetId === '0.0.7703'); const r = b.el.getBoundingClientRect(); for (const [dx, dy] of [[0, 120], [-120, 0], [120, 0], [0, -120]]) if (boardArrangeAt(b.el, r.left + r.width / 2 + dx, r.top + r.height / 2 + dy)) return true; return false })
  let min = 1e9; for (let i = 0; i < 20; i++) { await rp.waitForTimeout(100); min = Math.min(min, await spread()) }
  ok(moved && min >= d0 - 0.5, 'moving one chip by hand: the rest of a 26-chip store does not get pulled together (mean radius never dips)', JSON.stringify({ moved, d0: Math.round(d0), min: Math.round(min) }))
  ok(!rerrs.length, 'no page errors', JSON.stringify(rerrs))
  await rp.close()
}

console.log('20. LOCKBAR1 + CAROUSEL-FLIGHT1: the carousel locks like the ring (a 14px bar, hover, tap, the Lock preview), and an own→own offer flies straight from the chip')
{
  const { page, errs } = await open('skin=carousel')
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.evaluate(() => boardSetView('board')); await page.waitForTimeout(600)
  const bar = id => page.evaluate(id => { const r = document.querySelector(`.carousel-rim[data-account-id="${id}"]`); return r && { h: Math.round(r.getBoundingClientRect().height), bg: getComputedStyle(r).backgroundColor, locked: r.classList.contains('ring-lockarc--locked') } }, id)
  const me = await page.evaluate(() => { const r = document.querySelector('.carousel-rim.ring-lockarc--mine:not(.ring-lockarc--locked)'); const b = r.getBoundingClientRect(); return { id: r.dataset.accountId, x: b.left + b.width / 2, y: b.top + b.height / 2, all: [...document.querySelectorAll('.carousel-rim')].every(x => Math.round(x.getBoundingClientRect().height) === 14) } })
  ok(me.all, 'every stall\'s rim is the ring\'s 14px tube, laid flat', JSON.stringify(me))
  await page.mouse.move(me.x, me.y); await page.waitForTimeout(150)
  const hv = await bar(me.id)
  ok(hv.bg === 'rgb(248, 213, 165)', 'hovering your bar previews the lock in the ring\'s pale orange', JSON.stringify(hv))
  await page.mouse.click(me.x, me.y); await page.waitForTimeout(700)
  const lk = await bar(me.id)
  const mode = await page.evaluate(id => state.accounts[id].mode, me.id)
  ok(mode === 'lock' && lk.locked && lk.bg === 'rgb(245, 166, 35)', 'tapping your bar locks the account — solid lock orange, as on the ring', JSON.stringify({ mode, lk }))
  await page.mouse.click(me.x, me.y); await page.waitForTimeout(700)
  ok(await page.evaluate(id => state.accounts[id].mode !== 'lock', me.id), 'tapping it again unlocks', '')
  // the footer Lock button previews the selected account's bar, like an arc
  await page.evaluate(id => { boardSelectedAccount = id; render() }, me.id); await page.waitForTimeout(300)
  await page.hover('.ring-footer [data-testid="lock"]'); await page.waitForTimeout(150)
  const pv = await page.evaluate(id => document.querySelector(`.carousel-rim[data-account-id="${id}"]`).classList.contains('ring-lockpreview'), me.id)
  ok(pv, 'hovering the footer Lock button lights the bar it would lock', String(pv))
  await page.mouse.move(5, 5)
  // CAROUSEL-FLIGHT1: plant a stale ring-era launch point (as a ring session leaves behind), then
  // offer between my own two accounts — the clone must start at the dragged chip, not there
  const src = await page.evaluate(() => {
    const mine = getAccounts().filter(a => isMyAccount(a))
    const chip = document.querySelector(`.carousel-card[data-account-id="${mine[0].id}"] .carousel-store .asset:not(.reserved)`)
    _boardChipPrevPosOld.set(`${mine[0].id}|store|${chip.dataset.assetId}|s#1`, { left: 1100, top: 50 })
    window.__flyStart = null
    new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (!window.__flyStart && n.classList?.contains('board-fly')) { const t = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(n.style.transform) || [0, 0, 0]; window.__flyStart = [(parseFloat(n.style.left) || 0) + +t[1], (parseFloat(n.style.top) || 0) + +t[2]] } }))).observe(document.body, { childList: true })
    chip.id = 'qaOwnChip'; document.querySelector(`.carousel-card[data-account-id="${mine[1].id}"]`).id = 'qaOwnDest'
    const r = chip.getBoundingClientRect(); return { x: r.left, y: r.top }
  })
  await page.locator('#qaOwnChip').dragTo(page.locator('#qaOwnDest'))
  const offer = page.locator('.board-amount-btn', { hasText: /^Offer$/ })
  if (await offer.count()) { await page.locator('input[type=number], input[inputmode=decimal]').last().fill('1'); await offer.click() }
  await page.waitForTimeout(400)
  const fs = await page.evaluate(() => window.__flyStart)
  ok(fs && Math.hypot(fs[0] - src.x, fs[1] - src.y) < 120, 'an own→own offer on the carousel flies from the dragged chip (not from a stale ring-era spot)', JSON.stringify({ fs, src }))
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()
}

console.log('21. SIGN-TRAILS2 + SIGN-HOVER1: in signing, the legs keep their dotted lines (carousel too) and the basket-side leg highlights the trade on hover')
{
for (const skin of ['carousel', '']) {
  const { page, errs } = await open(skin ? 'skin=' + skin : '')
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.evaluate(() => boardSetView('board')); await page.waitForTimeout(800)
  const lines = () => page.evaluate(() => [...document.querySelectorAll('#boardRoot .board-trailline')].filter(l => getComputedStyle(l).opacity !== '0').length)
  const pre = await lines()
  const active = await page.evaluate(() => { const s = new Set(); Object.values(state.accounts).forEach(x => { if (x.basket.length) s.add(x.id); x.basket.forEach(i => i.fromId && s.add(i.fromId)) }); return [...s] })
  for (const id of active) { await page.evaluate(id => socket.send(JSON.stringify({ type: 'game_toggleLock', accountId: id })), id); await page.waitForTimeout(150) }
  await page.waitForTimeout(2500)
  await page.evaluate(() => render()); await page.waitForTimeout(800)   // a later repaint must keep them
  const post = await page.evaluate(() => ({ signing: !!boardSigning, tx: document.querySelectorAll('.board-txchip').length, lines: [...document.querySelectorAll('#boardRoot .board-trailline[data-seg="tx"]')].length }))
  ok(post.signing && post.tx > 0 && post.lines > 0, `${skin || 'ring'}: in signing, the legs keep their dotted lines across repaints`, JSON.stringify({ pre, post }))
  // hover the basket-side leg chip: the trade line appears and both ends light
  const hv = await page.evaluate(() => { const c = [...document.querySelectorAll('.board-txchip')].find(e => e.onmouseenter); if (!c) return { handler: false }; c.onmouseenter(); const n = document.querySelectorAll('.trade-line-layer line, .trade-line-layer path').length; c.onmouseleave(); return { handler: true, drawn: n } })
  ok(hv.handler && hv.drawn > 0, `${skin || 'ring'}: in signing, hovering the basket-side leg draws the trade line (as the counter side does)`, JSON.stringify(hv))
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()
}
}

console.log('22. CAROUSEL-TRAILS3 + CAROUSEL-WHEEL1 + CAROUSEL-DRAG1: the dotted lines follow a scroll; rows are a wheel with a seam; the felt drags on desktop; the conveyor never jumps back; party-only keeps the lines on the ring')
{
  const { page, errs } = await open('skin=carousel')
  await page.evaluate(() => boardSetView('board')); await page.waitForTimeout(600)
  // an offer with no counter-flow (USDC 1001 → 2002), so it lands as its own basket chip and line
  await page.locator('.carousel-card--mine .carousel-store .asset[data-asset-id="0.0.456"]').first().dragTo(page.locator('.carousel-card--other[data-account-id="p2:0.0.2002"]'))
  const offerBtn = page.locator('.board-amount-btn', { hasText: /^Offer$/ })
  await offerBtn.waitFor({ timeout: 8000 })
  await page.locator('input[type=number], input[inputmode=decimal]').last().fill('1')
  await offerBtn.click(); await page.waitForTimeout(2500)
  const line = () => page.evaluate(() => { const l = boardTrailLines('.board-trailline[data-seg]').find(l => l.dataset.pairKey === 'p2:0.0.2002|p1:0.0.1001|0.0.456'); if (!l) return null; const b = document.querySelector('.asset.basket[data-owner-account="p1:0.0.1001"][data-asset-id="0.0.456"][data-to-account="p2:0.0.2002"]').getBoundingClientRect(); return { off: Math.round(Math.hypot(b.left + b.width / 2 - l.getAttribute('x2'), b.top + b.height / 2 - l.getAttribute('y2'))), shown: getComputedStyle(l).visibility !== 'hidden', inView: b.right > 30 && b.left < 360 } })
  const step = n => page.evaluate(n => { const t = document.querySelector('.carousel-row--others .carousel-track'); t.scrollBy({ left: n * (t._wheel ? t._wheel.W : 274), behavior: 'instant' }) }, n)
  const l0 = await line()
  await step(1); await page.waitForTimeout(250); const l1 = await line()
  await step(1); await page.waitForTimeout(250); const l2 = await line()
  ok(l0 && l0.shown && l0.off <= 2, 'the offer leaves a dotted line on its chips', JSON.stringify(l0))
  ok(l1 && l2 && [l1, l2].every(l => l.shown ? l.inView && l.off <= 2 : !l.inView), 'scrolling the row re-aims the line at its chip, or hides it while that chip is out of view — never left where it was drawn', JSON.stringify({ l1, l2 }))
  // the wheel: stepping right goes round past the last player back to the first
  const lefts = []
  for (let i = 0; i < 4; i++) { lefts.push(await page.evaluate(() => { const t = document.querySelector('.carousel-row--others .carousel-track'), b = t.getBoundingClientRect(); return [...t.querySelectorAll('.carousel-card')].find(c => Math.abs(c.getBoundingClientRect().left - b.left) < 2)?.dataset.accountId.split(':')[1] || null })); await step(1); await page.waitForTimeout(200) }
  const seam = await page.evaluate(() => { const c = document.querySelector('.carousel-row--others .carousel-card--seam'); return c ? { id: c.dataset.accountId, w: getComputedStyle(c).borderLeftWidth, others: [...document.querySelectorAll('.carousel-row--others .carousel-card:not(.carousel-card--seam)')].map(x => getComputedStyle(x).borderLeftWidth) } : null })
  ok(lefts.every(Boolean) && new Set(lefts).size === 3 && lefts[3] === lefts[0], 'the top row is a wheel: after the last player the first comes round again', JSON.stringify(lefts))
  ok(seam && seam.id === 'p2:0.0.2002' && parseFloat(seam.w) === 2 && seam.others.every(w => parseFloat(w) === 0), 'a thicker seam line marks where the last player meets the first', JSON.stringify(seam))
  // a real touch swipe past the end keeps going (native scroll, the stalls wrap)
  const cdp = await page.context().newCDPSession(page)
  const swipe = async kind => { const r = await page.evaluate(k => { const t = document.querySelector(`.carousel-row--${k} .carousel-track`), b = t.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height * 0.85 } }, kind); const x0 = Math.round(r.x + 120), y = Math.round(r.y)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] })
    for (let i = 1; i <= 8; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 - 25 * i, y }] }); await page.waitForTimeout(8) }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(1200) }
  const seen = new Set()
  for (let i = 0; i < 4; i++) { await swipe('mine'); seen.add(await page.evaluate(() => { const t = document.querySelector('.carousel-row--mine .carousel-track'), b = t.getBoundingClientRect(); return [...t.querySelectorAll('.carousel-card')].find(c => Math.abs(c.getBoundingClientRect().left - b.left) < 2)?.dataset.accountId || null })) }
  ok(seen.size === 2 && !seen.has(null), 'swiping on and on goes round my accounts (no end to hit)', JSON.stringify([...seen]))
  // the conveyor: a centred icon in a true circle; running, it never jumps back to the start
  const btn = await page.evaluate(() => { const b = document.querySelector('.carousel-conveyor'), r = b.getBoundingClientRect(), s = b.querySelector('svg')?.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), pad: getComputedStyle(b).padding, svg: !!s, dx: s ? Math.round(Math.abs(s.left + s.width / 2 - r.left - r.width / 2)) : 99, dy: s ? Math.round(Math.abs(s.top + s.height / 2 - r.top - r.height / 2)) : 99 } })
  ok(btn.w === btn.h && btn.pad === '0px' && btn.svg && btn.dx <= 1 && btn.dy <= 1, 'the conveyor button is a drawn icon centred in a true circle', JSON.stringify(btn))
  // belt on; hold it (a finger on the row), park the row 4px from its far end, let go — the
  // belt carries on from there (the old belt snapped back to the first player at the end)
  await page.locator('.carousel-conveyor').click(); await page.waitForTimeout(300)
  await page.evaluate(() => { const t = document.querySelector('.carousel-row--others .carousel-track'); t.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true })); t.scrollLeft = t.scrollWidth - t.clientWidth - 4 })
  await page.waitForTimeout(200)
  await page.evaluate(() => document.querySelector('.carousel-row--others .carousel-track').dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', bubbles: true })))
  const trace = await page.evaluate(() => new Promise(res => { const out = []; const tick = () => { const t = document.querySelector('.carousel-row--others .carousel-track'), b = t.getBoundingClientRect(); const c = [...t.querySelectorAll('.carousel-card')].map(c => c.getBoundingClientRect().left - b.left).filter(x => x > -400 && x < 400).sort((a, b) => Math.abs(a) - Math.abs(b))[0]; out.push(c); if (out.length < 90) requestAnimationFrame(tick); else res(out) }; requestAnimationFrame(tick) }))
  // a frame-to-frame move of more than 20px is a jump — except the reading switching to the
  // neighbouring stall (one stall width), which is just which edge is nearest
  const jumps = trace.slice(1).filter((x, i) => Math.abs(x - trace[i]) > 20 && Math.abs(Math.abs(x - trace[i]) - 274) > 20).length
  const drift = Math.round(trace[0] - trace[trace.length - 1])
  ok(drift > 5 && jumps === 0, 'the conveyor drifts on past the end of the row without jumping back to the start', JSON.stringify({ drift, jumps }))
  await page.locator('.carousel-conveyor').click()
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()
}
{
  // desktop: everyone fits → a plain row and no conveyor; eight others → a wheel the mouse can drag
  const { page, errs } = await open('skin=carousel')
  await page.setViewportSize({ width: 1280, height: 900 }); await page.evaluate(() => boardSetView('board')); await page.waitForTimeout(600)
  const fit = await page.evaluate(() => ({ wheel: !!document.querySelector('.carousel-track--wheel'), conveyor: getComputedStyle(document.querySelector('.carousel-conveyor')).display }))
  ok(!fit.wheel && fit.conveyor === 'none', 'desktop, everyone in view: plain rows, no wheel and no conveyor button (nothing to drift)', JSON.stringify(fit))
  await page.evaluate(() => { const src = state.accounts['p4:0.0.4004']; for (let i = 0; i < 5; i++) { const id = `p${5 + i}:0.0.${5005 + i}`; state.accounts[id] = { ...JSON.parse(JSON.stringify(src)), id, playerId: `p${5 + i}`, basket: [] } } state = JSON.parse(JSON.stringify(state)); render() })
  await page.waitForTimeout(600)
  const at = () => page.evaluate(() => { const t = document.querySelector('.carousel-row--others .carousel-track'); return { s: t.scrollLeft, W: t._wheel?.W || 0 } })
  const p = await page.evaluate(() => { const r = document.querySelector('.carousel-row--others .carousel-card .carousel-store').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.bottom - 12 } })
  const a0 = await at()
  await page.mouse.click(p.x, p.y); await page.waitForTimeout(300)
  const a1 = await at()
  await page.mouse.move(p.x, p.y); await page.mouse.down()
  for (let i = 1; i <= 10; i++) { await page.mouse.move(p.x - i * 45, p.y); await page.waitForTimeout(16) }
  await page.mouse.up(); await page.waitForTimeout(900)
  const a2 = await at()
  ok(a0.W > 0 && a1.s === a0.s, 'a plain click on the felt does not move the row', JSON.stringify({ a0, a1 }))
  ok(a2.s - a0.s >= a0.W && (a2.s % a2.W) === 0, 'dragging the felt with the mouse scrolls the row and settles on a stall', JSON.stringify({ a0, a2 }))
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()
}
{
  // Round Table: "party only" keeps the dotted line and re-aims it (it used to wipe it)
  const { page, errs } = await open('')
  await page.setViewportSize({ width: 1280, height: 900 }); await page.evaluate(() => boardSetView('board')); await page.waitForTimeout(800)
  await page.evaluate(() => socket.send(JSON.stringify({ type: 'game_offer', gameId, fromId: 'p1:0.0.1001', toId: 'p2:0.0.2002', assetId: '0.0.456', amount: 1000000 })))
  await page.waitForTimeout(2500)
  const look = () => page.evaluate(() => { const l = boardTrailLines('.board-trailline[data-seg]').find(l => l.dataset.pairKey === 'p2:0.0.2002|p1:0.0.1001|0.0.456'); if (!l) return null; const c = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] }; const a = c(boardTrailAnchorEl('p1:0.0.1001', '0.0.456', 'p2:0.0.2002')), b = c(document.querySelector('.asset.basket[data-owner-account="p1:0.0.1001"][data-asset-id="0.0.456"][data-to-account="p2:0.0.2002"]')); return Math.round(Math.max(Math.hypot(a[0] - l.getAttribute('x1'), a[1] - l.getAttribute('y1')), Math.hypot(b[0] - l.getAttribute('x2'), b[1] - l.getAttribute('y2')))) })
  const r0 = await look()
  await page.evaluate(() => boardTogglePartyOnly(true)); await page.waitForTimeout(1200); const r1 = await look()
  await page.evaluate(() => boardTogglePartyOnly(false)); await page.waitForTimeout(1200); const r2 = await look()
  ok(r0 !== null && r0 <= 2 && r1 !== null && r1 <= 2 && r2 !== null && r2 <= 2, 'ring: party only on and off keeps the dotted line, on its chips', JSON.stringify([r0, r1, r2]))
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()
}

console.log('23. CAROUSEL-ARRANGE1: chips can be arranged by hand on the carousel and stay put; Sticky chips works there; a stacked chip\'s drag clone follows the finger')
{
  const { page, errs } = await open('skin=carousel')
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.evaluate(() => { localStorage.removeItem('katomiaCarouselPins:demo'); boardSetView('board') }); await page.waitForTimeout(700)
  const store = '.carousel-card[data-account-id="p1:0.0.1001"] .carousel-store'
  const pos = () => page.evaluate(s => { const b = document.querySelector(s); const r = b.getBoundingClientRect(); return Object.fromEntries([...b.querySelectorAll('.asset')].map(c => { const q = c.getBoundingClientRect(); return [c.dataset.assetId + (c.classList.contains('reserved') ? 'g' : ''), [Math.round(q.left - r.left + q.width / 2), Math.round(q.top - r.top + q.height / 2)]] })) }, store)
  const p0 = await pos()
  const st = await page.locator(store).boundingBox()
  const tgt = [Math.round(st.width - 80), Math.round(st.height - 60)]
  await page.locator(store + ' .asset[data-asset-id="0.0.456"]').dragTo(page.locator(store), { targetPosition: { x: tgt[0], y: tgt[1] } })
  await page.waitForTimeout(800)
  const p1 = await pos()
  const near = (a, b) => a && Math.hypot(a[0] - b[0], a[1] - b[1]) <= 3
  ok(near(p1['0.0.456'], tgt) && near(p1.HBAR, p0.HBAR) && near(p1['0.0.555'], p0['0.0.555']), 'desktop: a chip dropped inside its own store stays exactly where it was let go; with Sticky on the others keep their places', JSON.stringify({ p0, p1, tgt }))
  const b1 = await page.evaluate(() => Object.values(state.accounts).reduce((n, a) => n + a.basket.length, 0))
  await page.evaluate(() => render()); await page.waitForTimeout(400)
  ok(JSON.stringify(await pos()) === JSON.stringify(p1) && b1 === 5, 'the arrangement survives a repaint, and arranging made no offer', JSON.stringify(await pos()))
  await page.reload({ waitUntil: 'networkidle' }); await page.evaluate(() => { document.getElementById('preloader')?.remove(); document.getElementById('cookieNotice')?.remove(); boardSetView('board') }); await page.waitForTimeout(1000)
  const p2 = await pos()
  ok(near(p2['0.0.456'], tgt), 'a hand-placed chip is still there after a reload (kept per circle, like the ring\'s)', JSON.stringify(p2))
  // sticky: a chip leaves — the rest hold their places; off — they close up
  await page.evaluate(() => { delete state.accounts['p1:0.0.1001'].assets['HBAR']; state = JSON.parse(JSON.stringify(state)); render() }); await page.waitForTimeout(500)
  const p3 = await pos()
  ok(!p3.HBAR && near(p3['0.0.555'], p2['0.0.555']), 'Sticky chips on: a chip leaving the store leaves its gap, the others do not move', JSON.stringify({ p2, p3 }))
  await page.evaluate(() => { const c = document.getElementById('boardPrefSticky'); c.checked = false; c.onchange() }); await page.waitForTimeout(500)
  const p4 = await pos()
  ok(p4['0.0.555'][0] < p3['0.0.555'][0] - 20 && near(p4['0.0.456'], tgt), 'Sticky chips off: the rest close up; the hand-placed chip stays', JSON.stringify(p4))
  await page.evaluate(() => { const c = document.getElementById('boardPrefSticky'); c.checked = true; c.onchange() })
  // someone else's chip: slid with the mouse, fenced inside their store
  const their = '.carousel-card[data-account-id="p2:0.0.2002"] .carousel-store'
  const g = await page.evaluate(s => { const e = document.querySelector(s + ' .asset').getBoundingClientRect(); return { x: e.left + e.width / 2, y: e.top + e.height / 2 } }, their)
  await page.mouse.move(g.x, g.y); await page.mouse.down()
  for (let i = 1; i <= 10; i++) { await page.mouse.move(g.x + 40 * i, g.y + 80 * i); await page.waitForTimeout(16) }
  await page.mouse.up(); await page.waitForTimeout(500)
  const fence = await page.evaluate(s => { const b = document.querySelector(s); const q = b.getBoundingClientRect(); const r = b.querySelector('.asset').getBoundingClientRect(); return { moved: r.top - q.top > 100, inside: r.left >= q.left - 1 && r.right <= q.right + 1 && r.bottom <= q.bottom + 1 } }, their)
  ok(fence.moved && fence.inside, 'someone else\'s chip can be slid about their store, and stops at its edge', JSON.stringify(fence))
  // dropping on another stall is still an offer
  await page.locator(store + ' .asset[data-asset-id="0.0.555"]').dragTo(page.locator('.carousel-card[data-account-id="p3:0.0.3003"]'))
  ok(await page.locator('.board-amount-btn', { hasText: /^Offer$/ }).count() === 1, 'a drop on another stall still offers (the amount modal opens)')
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()
}
for (const skin of ['carousel', '']) {
  // phone, the touch path: a stacked chip (GOLD ×3) — its drag clone must follow the finger
  const { page, errs } = await open(skin ? 'skin=' + skin : '')
  await page.evaluate(() => { localStorage.removeItem('katomiaCarouselPins:demo'); boardSetView('board') }); await page.waitForTimeout(800)
  const r = await page.evaluate(async () => {
    const el = [...document.querySelectorAll('.asset[data-owner-account="p1:0.0.1001"][data-asset-id="0.0.555"]:not(.reserved):not(.basket)')][0]
    const band = el.closest('.carousel-store')
    const e = el.getBoundingClientRect(), x0 = e.left + e.width / 2, y0 = e.top + e.height / 2
    const b = band ? band.getBoundingClientRect() : null
    const tx = b ? b.left + b.width / 2 : x0, ty = b ? b.bottom - 50 : y0 + 40
    const fr = () => new Promise(r => requestAnimationFrame(r))
    el.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', pointerId: 7, clientX: x0, clientY: y0, bubbles: true, isPrimary: true }))
    let lag = 0
    for (let i = 1; i <= 10; i++) { const x = x0 + (tx - x0) * i / 10, y = y0 + (ty - y0) * i / 10; window.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'touch', pointerId: 7, clientX: x, clientY: y, bubbles: true })); await fr(); await fr(); const f = document.querySelector('.board-touchfly')?.getBoundingClientRect(); if (f) lag = Math.max(lag, Math.hypot(f.left + f.width / 2 - x, f.top + f.height / 2 - y)) }
    window.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', pointerId: 7, clientX: tx, clientY: ty, bubbles: true }))
    await new Promise(r => setTimeout(r, 500))
    const now = document.querySelector('.carousel-card[data-account-id="p1:0.0.1001"] .carousel-store .asset[data-asset-id="0.0.555"]')?.getBoundingClientRect()
    return { lag: Math.round(lag), landed: now ? Math.round(Math.hypot(now.left + now.width / 2 - tx, now.top + now.height / 2 - ty)) : null }
  })
  ok(r.lag <= 3, `${skin || 'ring'}: a stacked chip's touch-drag clone stays under the finger`, JSON.stringify(r))
  if (skin) ok(r.landed !== null && r.landed <= 3, 'carousel, touch: the chip lands where the finger let go, inside its own store', JSON.stringify(r))
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()
}

console.log('24. LOCKBEVEL1: your lock bars are drawn raised (ring arc and carousel bar), others stay flat; Lab → Raised lock bars turns it off; not while signing')
{
  // pixels from a screenshot, decoded by the page itself (no image library here)
  const pixels = async (page, clip) => {
    const b64 = (await page.screenshot({ clip })).toString('base64')
    return page.evaluate(async b64 => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode()
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
      const x = c.getContext('2d'); x.drawImage(img, 0, 0)
      return { w: img.width, h: img.height, d: [...x.getImageData(0, 0, img.width, img.height).data] }
    }, b64)
  }
  const at = (p, x, y) => p.d.slice((y * p.w + x) * 4, (y * p.w + x) * 4 + 3)
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
  for (const skin of ['', 'carousel']) {
    const { page, errs } = await open(skin ? 'skin=' + skin : '')
    await page.setViewportSize({ width: 1000, height: 900 }); await page.evaluate(() => boardSetView('board')); await page.waitForTimeout(1200)
    const st = await page.evaluate(() => {
      const mine = [...document.querySelectorAll('.ring-lockarc--mine')], other = [...document.querySelectorAll('.ring-lockarc--wall')]
      const raised = el => getComputedStyle(el).filter.includes('kLockBevel') || getComputedStyle(el).boxShadow.includes('inset')
      return { mine: mine.length, mineRaised: mine.every(raised), otherFlat: other.length > 0 && !other.some(raised), def: !!document.getElementById('kLockBevel'), on: typeof boardLockBevel !== 'undefined' && boardLockBevel }
    })
    ok(st.on && st.def && st.mine > 0 && st.mineRaised && st.otherFlat, `${skin || 'ring'}: by default your lock bars are raised, other players' bars stay flat`, JSON.stringify(st))
    // the arc/bar must still be PAINTED with the bevel on (a bad filter region once made the
    // ring arcs vanish): the middle of the bar keeps its colour, and its edge changes
    const geo = await page.evaluate(() => {
      const el = document.querySelector('.ring-lockarc--mine[data-account-id="p1:0.0.1001"]')
      if (el instanceof SVGPathElement) { const L = el.getTotalLength(), p = el.getPointAtLength(L / 2), m = el.getScreenCTM(); return { x: p.x * m.a + p.y * m.c + m.e, y: p.x * m.b + p.y * m.d + m.f } }
      const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })
    const clip = { x: Math.round(geo.x) - 15, y: Math.round(geo.y) - 15, width: 30, height: 30 }
    const set = v => page.evaluate(v => { const c = document.getElementById('boardPrefLockBevel'); if (c) { c.checked = v; c.onchange() } }, v)
    await set(false); await page.waitForTimeout(150); const off = await pixels(page, clip)
    await set(true); await page.waitForTimeout(150); const on = await pixels(page, clip)
    const centreSame = dist(at(off, 15, 15), at(on, 15, 15)) <= 12
    let changed = 0; for (let i = 0; i < on.d.length; i += 4) if (Math.hypot(on.d[i] - off.d[i], on.d[i + 1] - off.d[i + 1], on.d[i + 2] - off.d[i + 2]) > 6) changed++
    ok(centreSame && changed > 20, `${skin || 'ring'}: with the bevel on the bar is still painted (its middle unchanged) and its edges are shaded`, JSON.stringify({ centreOff: at(off, 15, 15), centreOn: at(on, 15, 15), changed }))
    await set(false); await page.waitForTimeout(100)
    const offNow = await page.evaluate(() => { const el = document.querySelector('.ring-lockarc--mine'); return { f: getComputedStyle(el).filter, s: getComputedStyle(el).boxShadow, saved: JSON.parse(localStorage.getItem(BOARD_PREFS_KEY) || '{}').lockBevel } })
    // BARV2 (owner 2026-11-10): a bar that is ON (in play, locked) glows — a drop-shadow, not a bevel —
    // so "flat" means no bevel filter and no inset shadow, not "no filter at all"
    ok(!offNow.f.includes('kLockBevel') && !offNow.s.includes('inset') && offNow.saved === false, `${skin || 'ring'}: Lab → Raised lock bars off flattens them, and the choice is kept`, JSON.stringify(offNow))
    await set(true)
    // signing: not tappable, not raised
    const active = await page.evaluate(() => { const s = new Set(); Object.values(state.accounts).forEach(x => { if (x.basket.length) s.add(x.id); x.basket.forEach(i => i.fromId && s.add(i.fromId)) }); return [...s] })
    for (const id of active) { await page.evaluate(id => socket.send(JSON.stringify({ type: 'game_toggleLock', accountId: id })), id); await page.waitForTimeout(150) }
    await page.waitForTimeout(1200)
    const sg = await page.evaluate(() => ({ signing: !!boardSigning, raised: [...document.querySelectorAll('.ring-lockarc--mine')].filter(el => getComputedStyle(el).filter.includes('kLockBevel') || getComputedStyle(el).boxShadow.includes('inset')).length }))
    ok(sg.signing && sg.raised === 0, `${skin || 'ring'}: while signing no bar is drawn raised`, JSON.stringify(sg))
    ok(!errs.length, 'no page errors', JSON.stringify(errs))
    await page.close()
  }
}

// ── FELT-NUMBER1 + XPROOF-FELTDOMAIN1 + XPROOF-IDN1 (owner 2026-11-06) ───────────────────
console.log('FELT-NUMBER1: the account number set into the felt — upright 2×4 blocks under the chips; the felt shows the attested domain only')
{
  const { page, errs } = await open('skin=ring16')
  const felt = () => page.evaluate(() => {
    const banner = (() => { let b = 0; for (const el of document.querySelectorAll('body.board-page .app-banner .app-banner-inner *')) { const r = el.getBoundingClientRect(); if (r.height > 0 && el.getClientRects().length) b = Math.max(b, r.bottom) } return b })()
    const foot = document.querySelector('.ring-footer')?.getBoundingClientRect().top ?? innerHeight
    return [...document.querySelectorAll('.ring-feltnum')].map(g => {
      const r = g.getBoundingClientRect()
      let rotated = false
      for (let n = g; n && n.tagName !== 'svg'; n = n.parentNode) if ((n.getAttribute && n.getAttribute('transform') || '').includes('rotate')) rotated = true
      return { acct: g.dataset.feltAcct, fs: +g.dataset.feltFs, cls: g.getAttribute('class'), layer: g.ownerSVGElement?.getAttribute('class'),
        rows: [...g.querySelectorAll('.ring-feltnum-row')].map(t => t.textContent), pads: g.querySelectorAll('.ring-feltnum-pad').length,
        tail: g.querySelector('.ring-feltnum-tail')?.textContent || '', rotated,
        box: { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }, banner: Math.round(banner), foot: Math.round(foot) }
    })
  })
  const a = await felt()
  const ring = await page.evaluate(() => document.querySelectorAll('.ring-lockarc[data-account-id], .ring-wedge[data-account-id]').length ? new Set([...document.querySelectorAll('[data-account-id]')].filter(e => e.closest('svg')).map(e => e.dataset.accountId)).size : Object.keys(state.accounts).length)
  const spoke = await page.evaluate(() => document.querySelectorAll('text.ring-etchlabel:not(.ring-etchsub):not(.ring-etchlock)').length)
  ok(a.length >= 4 && a.length + spoke === ring, 'on a phone, by default, every account on the ring has its number on the felt (or, where no readable block fits, the spoke id)', JSON.stringify({ felt: a.length, spoke, ring }))
  ok(a.every(f => f.cls.includes('ring-feltnum--subtle')), 'FELT-DEFAULT2: the default is "faint" (subtle)', JSON.stringify(a.map(f => f.cls)))
  const ada = a.find(f => f.acct === '0.0.2002')
  ok(ada && ada.rows.join('/') === '0000/2002' && ada.pads === 4, '0.0.2002 reads 0000 / 2002, its four padding zeros marked softer', JSON.stringify(ada))
  ok(a.every(f => f.rows.length === 2 && f.rows.every(r => r.length === 4) && f.fs >= 16), 'every block is two rows of four digits, at 16px or more', JSON.stringify(a.map(f => [f.acct, f.rows, f.fs])))
  ok(a.every(f => !f.rotated), 'every block is upright — no rotation anywhere above it', JSON.stringify(a.map(f => f.rotated)))
  ok(a.every(f => f.box.l >= 0 && f.box.r <= 390 && f.box.t >= f.banner - 2 && f.box.b <= f.foot + 2), 'every block stays on screen, under the banner and above the footer', JSON.stringify(a.map(f => [f.acct, f.box, f.banner, f.foot])))
  const z = await page.evaluate(() => ({ labels: +getComputedStyle(document.querySelector('.ring-felt--labels')).zIndex, chips: +getComputedStyle(document.querySelector('.ring-organic') || document.body).zIndex }))
  ok(a.every(f => (f.layer || '').includes('ring-felt--labels')) && z.labels < z.chips, 'the blocks are written ON the felt — the labels layer, under the chips', JSON.stringify({ layers: [...new Set(a.map(f => f.layer))], z }))
  ok(ada && ada.tail.includes('ada.kpay.id'), "the demo's attested domain sits under its block", JSON.stringify(ada && ada.tail))

  // sticky: a repaint with nothing changed puts every block exactly where it was
  await page.evaluate(() => { render(); render() }); await page.waitForTimeout(150)
  const b = await felt()
  ok(JSON.stringify(a.map(f => [f.acct, f.box, f.fs])) === JSON.stringify(b.map(f => [f.acct, f.box, f.fs])), 'a repaint does not move a block (sticky, like the etched id)', JSON.stringify({ before: a.map(f => f.box), after: b.map(f => f.box) }))

  // XPROOF-FELTDOMAIN1: the holder's own label never reaches the felt; the card shows it with an ⓘ
  await page.evaluate(() => { window.accountXProofCache = { ...(window.accountXProofCache || {}), '0.0.2002': { domain: 'ada.kpay.id', idn: false, idnNote: '', name: 'Ada Treasury' } }; render() })
  await page.waitForTimeout(150)
  const onFelt = await page.evaluate(() => [...document.querySelectorAll('#boardRoot svg text')].map(t => t.textContent).join(' | '))
  ok(onFelt.includes('ada.kpay.id') && !onFelt.includes('Ada Treasury'), 'the felt shows the domain and never the self-chosen label', onFelt.slice(0, 300))
  await page.evaluate(() => boardPlayerModal('p2', 'p2:0.0.2002')); await page.waitForTimeout(250)
  const card = await page.evaluate(() => {
    const row = document.querySelector('.board-playercard-xproof'); const info = row?.querySelector('.board-playercard-xpinfo'); const note = row?.querySelector('.board-playercard-xpnote')
    const before = note ? note.hidden : null; info?.click(); const after = note ? note.hidden : null
    return { domain: row?.querySelector('.board-playercard-xpdomain')?.textContent, name: row?.querySelector('.board-playercard-xpname')?.textContent, info: !!info, before, after, note: note?.textContent || '' }
  })
  ok(card.domain === 'ada.kpay.id' && card.name === 'Ada Treasury', "the player card still shows the holder's label, after the verified domain", JSON.stringify(card))
  ok(card.info && card.before === true && card.after === false && /not checked/.test(card.note), 'its ⓘ opens a note saying xproof verifies the domain only and the label is not checked', JSON.stringify(card))
  await page.evaluate(() => document.querySelectorAll('.board-modal, .modal, [class*="playercard"]').forEach(m => m.closest('.board-modal-backdrop, .modal-backdrop')?.remove()))

  // XPROOF-IDN1: a lookalike domain shows encoded
  const idn = await page.evaluate(() => [katomiaDomainDisplay('exаmple.org'), katomiaDomainDisplay('example.org'), katomiaDomainDisplay('xn--exmple-4nf.org')])
  ok(idn[0].text === 'xn--exmple-4nf.org' && idn[0].idn && /outside the Latin alphabet/.test(idn[0].note) && idn[1].text === 'example.org' && !idn[1].idn && idn[2].idn,
    'a domain with a Cyrillic letter shows in its xn-- form with a note; a plain domain shows as it is', JSON.stringify(idn))
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()

  // the choice: the URL overrides for one visit; the View menu's choice is kept
  {
    const { page, errs } = await open('skin=ring16&felt=off')
    const r = await page.evaluate(() => ({ felt: document.querySelectorAll('.ring-feltnum').length, spoke: document.querySelectorAll('text.ring-etchlabel:not(.ring-etchsub):not(.ring-etchlock)').length, saved: JSON.parse(localStorage.getItem(BOARD_PREFS_KEY) || '{}').feltNumber ?? null }))
    ok(r.felt === 0 && r.spoke >= 4 && r.saved === null, '?felt=off brings the spoke ids back for this visit without saving anything', JSON.stringify(r))
    await page.close()
  }
  {
    const { page, errs } = await open('skin=ring16&felt=subtle')
    const cls = await page.evaluate(() => [...new Set([...document.querySelectorAll('.ring-feltnum')].map(g => g.getAttribute('class')))])
    ok(cls.length === 1 && cls[0].includes('--subtle'), '?felt=subtle draws the faint style', JSON.stringify(cls))
    await page.evaluate(() => { const s = document.getElementById('boardPrefFeltNumber'); s.value = 'off'; s.onchange() }); await page.waitForTimeout(200)
    const r = await page.evaluate(() => ({ felt: document.querySelectorAll('.ring-feltnum').length, saved: JSON.parse(localStorage.getItem(BOARD_PREFS_KEY) || '{}').feltNumber }))
    ok(r.felt === 0 && r.saved === 'off', 'View → Account numbers → Along the spoke switches it off at once, and the choice is kept', JSON.stringify(r))
    await page.goto(`${BASE}/board.html?demo=1&skin=ring16`, { waitUntil: 'networkidle' }); await page.waitForTimeout(800)
    const after = await page.evaluate(() => ({ felt: document.querySelectorAll('.ring-feltnum').length, select: document.getElementById('boardPrefFeltNumber')?.value }))
    ok(after.felt === 0 && after.select === 'off', 'and it holds on the next visit', JSON.stringify(after))
    await page.evaluate(() => localStorage.removeItem(BOARD_PREFS_KEY))
    ok(!errs.length, 'no page errors', JSON.stringify(errs))
    await page.close()
  }
  {
    // FELT-DEFAULT2 (owner 2026-11-07): faint on the felt is the default on a desktop too (it
    // used to keep the spoke id there)
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
    await page.goto(`${BASE}/board.html?demo=1&skin=ring16`, { waitUntil: 'networkidle' }); await page.waitForTimeout(800)
    const r = await page.evaluate(() => ({ felt: document.querySelectorAll('.ring-feltnum--subtle').length, select: document.getElementById('boardPrefFeltNumber')?.value }))
    ok(r.felt >= 4 && r.select === 'subtle', 'on a desktop the default is faint on the felt too', JSON.stringify(r))
    // FELT-PLACE2: once the chips have settled, the numbers sit mostly clear of each account's own chips
    await page.waitForTimeout(2500)
    const cover = await page.evaluate(() => [...document.querySelectorAll('.ring-feltnum')].map(g => {
      const b = g.getBoundingClientRect(), acct = g.dataset.feltAcct; let a = 0
      for (const [k, body] of _boardSimBodies) { if (!k.includes(':' + acct + '|')) continue
        const c = body.el.getBoundingClientRect(), x = Math.min(b.right, c.right) - Math.max(b.left, c.left), y = Math.min(b.bottom, c.bottom) - Math.max(b.top, c.top); if (x > 0 && y > 0) a += x * y }
      return Math.round(100 * a / (b.width * b.height)) }))
    ok(cover.length >= 4 && cover.every(c => c <= 25) && cover.reduce((t, c) => t + c, 0) / cover.length <= 12, 'FELT-PLACE2: each number is at most a quarter under its own chips, ~a tenth on average', JSON.stringify(cover))
    await page.close()
  }
}

// ── VIEW-API1 (owner 2026-11-06): window.katomiaView drives the menu's own controls ──────────
console.log('VIEW-API1: katomiaView reads and changes this browser\'s view through the menu\'s own controls — and nothing else')
{
  const { page, errs } = await open('skin=ring16')
  const sent = []
  await page.evaluate(() => { const s = socket.send; window.__qaSent = []; socket.send = m => { window.__qaSent.push(JSON.parse(m).type); return s(m) } })
  const r = await page.evaluate(() => {
    const k = katomiaView.keys().map(x => x.key)
    const before = katomiaView.get()
    const res = katomiaView.set({ feltNumber: 'off', chipStyle: 'dark', selfBottom: false, bogus: 1, skin: 'nope' })
    const after = { felt: document.querySelectorAll('.ring-feltnum').length, saved: JSON.parse(localStorage.getItem(BOARD_PREFS_KEY) || '{}') }
    return { k, before, res, after }
  })
  ok(['feltNumber', 'skin', 'uiSize', 'chipStyle', 'selfBottom', 'view'].every(x => r.k.includes(x)), 'keys() lists what can be set', JSON.stringify(r.k))
  ok(r.res.applied.feltNumber === 'off' && r.res.applied.chipStyle === 'dark' && r.res.applied.selfBottom === false, 'set() applies through the controls…', JSON.stringify(r.res))
  ok(r.after.felt === 0 && r.after.saved.feltNumber === 'off' && r.after.saved.chipStyle === 'dark' && r.after.saved.selfBottom === false, '…with the same effect as a tap: re-rendered and saved', JSON.stringify(r.after))
  ok(r.res.refused.bogus && /one of/.test(r.res.refused.skin || ''), 'unknown keys and values not on the menu are refused, with the reason', JSON.stringify(r.res.refused))
  const ev = await page.evaluate(() => new Promise(res => { document.addEventListener('katomia:view', e => res(e.detail), { once: true }); katomiaView.set({ feltNumber: 'clear' }) }))
  ok(ev.changed.feltNumber === 'clear' && ev.now.feltNumber === 'clear', 'a change fires katomia:view with what changed', JSON.stringify(ev))
  const v = await page.evaluate(() => { const a = katomiaView.set({ view: 'split' }); const b = katomiaView.get().view; katomiaView.set({ view: 'board' }); return { a: a.applied.view, b } })
  ok(v.a === 'split' && v.b === 'split', 'view: board / split / messages', JSON.stringify(v))
  const m = await page.evaluate(() => { const o = katomiaView.openMenu(); const shown = !document.getElementById('appMenu').classList.contains('hidden'); katomiaView.closeMenu(); return { o, shown, closed: document.getElementById('appMenu').classList.contains('hidden') } })
  ok(m.o && m.shown && m.closed, 'openMenu() / closeMenu()', JSON.stringify(m))
  const p = await page.evaluate(() => { const ok = katomiaView.openPlayer('0.0.2002'); return { ok, card: !!document.querySelector('.board-playercard-xproof, .board-playercard-acctid, [class*="board-playercard"]'), none: katomiaView.openPlayer('0.0.999999') } })
  ok(p.ok && p.card && p.none === false, "openPlayer('0.0.2002') opens that account's card; an unknown account is false", JSON.stringify(p))
  const l = await page.evaluate(() => katomiaView.link({ felt: 'subtle', skin: 'carousel' }))
  ok(/[?&]felt=subtle/.test(l) && /[?&]skin=carousel/.test(l), 'link() gives this circle\'s address with view switches', l)
  const types = await page.evaluate(() => window.__qaSent)
  ok(!types.length, 'none of it sent anything to the table', JSON.stringify(types))
  ok(await page.evaluate(() => Object.isFrozen(katomiaView)), 'katomiaView itself cannot be rewritten by a page script', '')
  await page.evaluate(() => localStorage.removeItem(BOARD_PREFS_KEY))
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()
}

// ── INTENTKEY-SAFE1 (owner 2026-11-06): the intent key can sign but cannot be read out ──────────
console.log('INTENTKEY-SAFE1: the private intent key lives in IndexedDB, non-extractable; an old browser\'s JWK is moved and deleted')
{
  const { generateKeyPairSync, createPublicKey, verify } = await import('node:crypto')
  const probe = () => page => page.evaluate(async () => {
    const kp = await getOrCreatePlayerKeypair()
    const again = await getOrCreatePlayerKeypair()
    const raw = JSON.parse(localStorage.getItem('katomiaPlayerKeypair') || 'null')
    const sig = await signOrder({ specVersion: 'qa', n: 1 }, kp.privateKey, kp.publicKeyJwk)
    let exported = 'refused'
    try { await crypto.subtle.exportKey('jwk', kp.privateKey); exported = 'EXPORTED' } catch {}
    const inDb = await new Promise(res => { const r = indexedDB.open('katomia-keys'); r.onsuccess = () => { const g = r.result.transaction('keys').objectStore('keys').get('intent'); g.onsuccess = () => res(!!g.result); g.onerror = () => res(false) }; r.onerror = () => res(false) })
    return { x: kp.publicKeyJwk.x, same: again.publicKeyJwk.x === kp.publicKeyJwk.x, extractable: kp.privateKey.extractable, exported,
      storedKeys: raw ? Object.keys(raw) : null, inDb, sig, myHex: katomiaMyIntentKeyHex() }
  })
  const verifies = r => verify(null, Buffer.from(JSON.stringify({ specVersion: 'qa', n: 1 })), createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: r.x }, format: 'jwk' }), Buffer.from(r.sig.sig, 'base64'))

  // a new browser: minted non-extractable, public half only in localStorage
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } })
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message))
    await page.goto(`${BASE}/board.html?demo=1`, { waitUntil: 'networkidle' })
    const r = await probe()(page)
    ok(r.extractable === false && r.exported === 'refused' && r.inDb, 'a new key is born non-extractable and kept in IndexedDB', JSON.stringify(r))
    ok(JSON.stringify(r.storedKeys) === '["publicKeyJwk"]' && r.myHex.length === 64, 'localStorage holds the public half only, and the host check still reads it', JSON.stringify(r.storedKeys))
    ok(r.same && verifies(r), 'it signs, the signature verifies against the public half, and a second call returns the same key', '')
    await page.reload({ waitUntil: 'networkidle' })
    const r2 = await probe()(page)
    ok(r2.x === r.x && r2.extractable === false && verifies(r2), 'after a reload it is the same key, still non-extractable', JSON.stringify({ a: r.x, b: r2.x }))
    ok(!errs.length, 'no page errors', JSON.stringify(errs))
    await ctx.close()
  }
  // an older browser: the JWK pair it already has is moved over, same identity, and deleted
  {
    const { privateKey, publicKey } = generateKeyPairSync('ed25519')
    const legacy = { publicKeyJwk: publicKey.export({ format: 'jwk' }), privateKeyJwk: privateKey.export({ format: 'jwk' }) }
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } })
    await ctx.addInitScript(l => { if (!sessionStorage.getItem('qaSeeded')) { localStorage.setItem('katomiaPlayerKeypair', JSON.stringify(l)); sessionStorage.setItem('qaSeeded', '1') } }, legacy)
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message))
    await page.goto(`${BASE}/board.html?demo=1`, { waitUntil: 'networkidle' })
    const r = await probe()(page)
    ok(r.x === legacy.publicKeyJwk.x && verifies(r), "an old browser keeps its identity: the same public key, and it still signs", JSON.stringify({ want: legacy.publicKeyJwk.x, got: r.x }))
    ok(JSON.stringify(r.storedKeys) === '["publicKeyJwk"]' && r.inDb && r.extractable === false, 'and its readable private JWK is gone from localStorage', JSON.stringify(r.storedKeys))
    await page.reload({ waitUntil: 'networkidle' })
    const r2 = await probe()(page)
    ok(r2.x === legacy.publicKeyJwk.x && r2.extractable === false && verifies(r2), 'after a reload it signs from IndexedDB with the same identity', JSON.stringify({ got: r2.x }))
    ok(!errs.length, 'no page errors', JSON.stringify(errs))
    await ctx.close()
  }
}

// ── INTENTKEY-TIMEOUT1 (owner 2026-11-07): a key store that never answers must not blank a circle ──
console.log('INTENTKEY-TIMEOUT1: with an IndexedDB that never answers, the join still gets its key and nothing waits forever')
{
  const { generateKeyPairSync } = await import('node:crypto')
  const hang = () => { indexedDB.open = () => ({ set onsuccess(f){}, set onerror(f){}, set onupgradeneeded(f){}, set onblocked(f){} }) }
  // a browser that already has a key (public half in localStorage, private half in the stalled store)
  {
    const pub = { publicKeyJwk: generateKeyPairSync('ed25519').publicKey.export({ format: 'jwk' }) }
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } })
    await ctx.addInitScript(([p, h]) => { localStorage.setItem('katomiaPlayerKeypair', JSON.stringify(p)); eval('(' + h + ')()') }, [pub, hang.toString()])
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message))
    await page.goto(`${BASE}/board.html?demo=1`, { waitUntil: 'networkidle' })
    const r = await page.evaluate(async () => {
      const t0 = performance.now()
      const hex = await getKatomiaOrderPubkeyHex()
      const fast = performance.now() - t0
      const t1 = performance.now()
      let err = ''; try { await getOrCreatePlayerKeypair() } catch (e) { err = e.message }
      return { hex, fast: Math.round(fast), slow: Math.round(performance.now() - t1), err, stored: JSON.parse(localStorage.getItem('katomiaPlayerKeypair')) }
    })
    const wantHex = Buffer.from(pub.publicKeyJwk.x, 'base64url').toString('hex')
    ok(r.hex === wantHex && r.fast < 50, 'the join\'s public key comes straight from localStorage, without touching the stalled store', JSON.stringify({ fast: r.fast, same: r.hex === wantHex }))
    ok(/did not answer/.test(r.err) && r.slow < 3500, 'signing gives up after ~2s with a clear error instead of hanging', JSON.stringify({ err: r.err, ms: r.slow }))
    ok(r.stored.publicKeyJwk.x === pub.publicKeyJwk.x && !r.stored.privateKeyJwk, 'and a stall is not mistaken for a lost key: the identity is untouched', JSON.stringify(r.stored))
    ok(!errs.length, 'no page errors', JSON.stringify(errs))
    await ctx.close()
  }
  // a brand-new browser whose store never answers: it still gets a key, the old way
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } })
    await ctx.addInitScript(h => eval('(' + h + ')()'), hang.toString())
    const page = await ctx.newPage()
    await page.goto(`${BASE}/board.html?demo=1`, { waitUntil: 'networkidle' })
    const r = await page.evaluate(async () => { const t = performance.now(); const kp = await getOrCreatePlayerKeypair(); return { ms: Math.round(performance.now() - t), keys: Object.keys(JSON.parse(localStorage.getItem('katomiaPlayerKeypair'))), x: !!kp.publicKeyJwk.x } })
    ok(r.x && r.ms < 3500 && r.keys.includes('privateKeyJwk'), 'a new browser with a stalled store falls back to localStorage within ~2s and can sign', JSON.stringify(r))
    await ctx.close()
  }
}

// ── SIGN-PICK1 + SIGN-WHY2 + SIGN-TOASTCLEAR1 (owner 2026-11-07, m-prop~15 14:22Z) ──
// Tapped Sign 1s after the strike; the bar still had the account selected while locking (it need
// not sign), so that signed as a witness → "will NOT count"; the right account then signed and was
// told the same (the pool lists every stray key so far); the tx succeeded with the warning still up.
console.log('SIGN-PICK1/WHY2/TOASTCLEAR1: the payer is picked the instant the deal is struck; a later right signature is not told it will not count; success clears that tx\'s warnings')
{
  const { page, errs } = await open('')
  const bar = () => page.evaluate(() => ({
    opts: [...document.querySelectorAll('.ring-footer .ring-footer-accsel option')].map(o => o.value).filter(v => v !== '__add'),
    sel: document.querySelector('.ring-footer .ring-footer-accsel')?.value || null,
    btn: document.querySelector('.ring-footer [data-testid="sign"]')?.textContent.trim() || null,
    title: document.querySelector('.ring-footer [data-testid="sign"]')?.title || null,
    mine: getAccounts().filter(a => isMyAccount(a)).map(a => a.id) }))
  // the strike: mine[1] is the PAYER (the account in the txid) and neither account sends; the
  // selection left over from locking is mine[0], the signer read has not landed
  await page.evaluate(() => {
    const m = getAccounts().filter(a => isMyAccount(a)).map(a => a.id.split(':')[1])
    window.__realDetect = boardDetectSigning
    window.__qaTx = `${m[1]}@1794061350.316000000`
    window.boardDetectSigning = () => ({ tx: { txid: window.__qaTx, txhex: '00' }, legs: { [m[0]]: { recv: [{ assetId: 'HBAR', amount: 1 }], send: [] }, [m[1]]: { recv: [{ assetId: 'HBAR', amount: 1 }], send: [] } }, status: 'pending', expiry: Date.now() + 60000 })
    boardSignStatus = null
    boardSelectedAccount = getAccounts().filter(a => isMyAccount(a))[0].id
    render()
  }); await page.waitForTimeout(300)
  const a = await bar()
  ok(a.sel === a.mine[1] && a.opts[0] === a.mine[1] && /Sign/.test(a.btn || ''), 'struck: the payer is selected at once — the account selected while locking does not carry over', JSON.stringify(a))
  // a hand pick for this strike stands
  await page.evaluate(() => { const s = document.querySelector('.ring-footer .ring-footer-accsel'); s.value = getAccounts().filter(a => isMyAccount(a))[0].id; s.dispatchEvent(new Event('change')) }); await page.waitForTimeout(300)
  const b = await bar()
  ok(b.sel === b.mine[0], 'a pick made by hand for this strike is kept', JSON.stringify(b))
  // the next strike picks again
  await page.evaluate(() => { window.__qaTx = window.__qaTx.replace('.316', '.999'); render() }); await page.waitForTimeout(300)
  const c = await bar()
  ok(c.sel === c.mine[1], 'the next strike picks the payer again', JSON.stringify(c))
  // the payer has no legs at all: still listed, still first, and its Sign is not "as witness"
  await page.evaluate(() => { const m = getAccounts().filter(a => isMyAccount(a)).map(a => a.id.split(':')[1]); const d = window.boardDetectSigning(); delete d.legs[m[1]]; window.__qaTx = window.__qaTx.replace('.999', '.555'); window.boardDetectSigning = () => ({ ...d, tx: { ...d.tx, txid: window.__qaTx } }); render() }); await page.waitForTimeout(300)
  const d = await bar()
  ok(d.sel === d.mine[1] && d.opts.includes(d.mine[1]) && !/witness/i.test(d.title || ''), 'a payer with no legs is still listed, picked, and not called a witness', JSON.stringify(d))
  // SIGN-WHY2: wrong account first (a stray key), then the right one; the pool reports the
  // stray key both times. Stubbed wallet and save endpoint.
  await page.route('**/future/?action=txSave', r => r.fulfill({ status: 200, contentType: 'application/json',
    body: JSON.stringify({ result: { signingReadiness: { ready: false, unexplained: ['302a300506032b6570032100e81f0882'], hint: 'a key this transaction does not need signed it', accountKeys: {} } } }) }))
  const sign = i => page.evaluate(async i => {
    const acc = getAccounts().filter(a => isMyAccount(a))[i]
    const hac = acc.id.split(':')[1]
    window.WC = { getAccount: async () => hac, setActiveAccount: async () => {}, ensureNetwork: async () => {}, signTx: async () => ({ signedTransactionHex: '00' }) }
    await boardDirectSign(acc)
    await new Promise(r => setTimeout(r, 300))
    return [...document.querySelectorAll('#notifications .notice')].filter(n => !n.classList.contains('fade-out')).map(n => ({ type: [...n.classList].find(c => c !== 'notice'), text: n.textContent, txid: n.dataset.txid || null }))
  }, i)
  const w1 = await sign(0)
  ok(w1.some(n => n.type === 'warning' && /will NOT count/.test(n.text) && n.txid !== null), 'the stray signature is told it will NOT count — and the toast names its transaction', JSON.stringify(w1))
  const w2 = await sign(1)
  const after = w2.filter(n => !w1.some(o => o.text === n.text))
  ok(!after.some(n => /will NOT count/.test(n.text)) && !after.some(n => /Signed as/.test(n.text)), 'the right account signing next is not told "will NOT count" about the earlier stray key (and a good signature makes no toast — TOAST-POLICY1)', JSON.stringify({ w1, w2 }))
  // an unrelated warning, and the success
  const r = await page.evaluate(() => {
    notify('unrelated warning', 'warning', { timeout: 0, key: 'qa-unrelated' })
    boardShowResult(window.__qaTx, true, 'stale', 'socket')
    return new Promise(res => setTimeout(() => res([...document.querySelectorAll('#notifications .notice')].filter(n => !n.classList.contains('fade-out')).map(n => ({ type: [...n.classList].find(c => c !== 'notice'), text: n.textContent }))), 700))
  })
  ok(!r.some(n => /will NOT count/.test(n.text)) && r.some(n => /unrelated warning/.test(n.text)), 'the success takes down that transaction\'s warnings; an unrelated warning stays', JSON.stringify(r))
  await page.evaluate(() => { window.boardDetectSigning = window.__realDetect; boardSignStatus = null; render() })
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()
}

// ── ASSET-AUTO1 (owner 2026-11-07): show all · none · AUTO — what moved in the last 14 days, six at most ──
console.log('ASSET-AUTO1: auto = the assets that moved in the last 14 days (six most active), worked out in this browser; adding an account starts from last time, else auto')
{
  const { page, errs } = await open('')
  // a stand-in mirror node: 0.0.1001 and 0.0.7777 each have a fortnight of activity
  const T = s => `${Math.floor(Date.now() / 1000) - s}.000000000`
  const mirrorTx = acct => [
    ...[1, 2, 3].map(i => ({ transaction_id: `0.0.9-${i}`, consensus_timestamp: T(i * 3600), charged_tx_fee: 10, transfers: [], token_transfers: [{ token_id: '0.0.555', account: acct, amount: -5 }, { token_id: '0.0.555', account: '0.0.9', amount: 5 }] })),
    { transaction_id: '0.0.9-4', consensus_timestamp: T(7200), charged_tx_fee: 10, transfers: [], token_transfers: [], nft_transfers: [{ token_id: '0.0.789', serial_number: 12, sender_account_id: '0.0.9', receiver_account_id: acct }] },
    { transaction_id: '0.0.9-5', consensus_timestamp: T(9000), charged_tx_fee: 10, transfers: [{ account: acct, amount: 250000000 }, { account: '0.0.9', amount: -250000000 }], token_transfers: [] },
    // the account only PAYING a fee, and only COLLECTING a staking reward: not movement
    { transaction_id: `${acct}-6`, consensus_timestamp: T(100), charged_tx_fee: 80000, transfers: [{ account: acct, amount: -80000 }, { account: '0.0.3', amount: 80000 }], token_transfers: [{ token_id: '0.0.456', account: acct, amount: 0 }] },
    { transaction_id: '0.0.9-7', consensus_timestamp: T(200), charged_tx_fee: 10, transfers: [{ account: acct, amount: 1234 }, { account: '0.0.800', amount: -1234 }], staking_reward_transfers: [{ account: acct, amount: 1234 }], token_transfers: [] },
  ]
  await page.route('**/testnet.mirrornode.hedera.com/api/v1/transactions?**', r => {
    const acct = new URL(r.request().url()).searchParams.get('account.id')
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ transactions: mirrorTx(acct), links: { next: null } }) })
  })
  const held = { HBAR: 500000000, '0.0.456': 10, '0.0.555': 30, '0.0.789#12': 1, '0.0.901': 1, '0.0.902': 1, '0.0.903': 1, '0.0.904': 1, '0.0.905': 1 }
  await page.route('**/hapi.php?action=assets', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, assets: held }) }))

  // 1. the arithmetic
  const u = await page.evaluate(() => {
    const A = window.katomiaAssetAuto
    const m = tx => [...A.moved(tx, '0.0.1')].sort().join()
    const many = { n: { a: 9, b: 8, c: 7, d: 6, e: 5, f: 4, g: 3, h: 2 }, last: {} }
    return {
      fee: m({ transaction_id: '0.0.1-1', charged_tx_fee: 50, transfers: [{ account: '0.0.1', amount: -50 }] }),
      stake: m({ transaction_id: '0.0.2-1', charged_tx_fee: 5, transfers: [{ account: '0.0.1', amount: 7 }], staking_reward_transfers: [{ account: '0.0.1', amount: 7 }] }),
      real: m({ transaction_id: '0.0.1-1', charged_tx_fee: 50, transfers: [{ account: '0.0.1', amount: -1050 }], token_transfers: [{ token_id: '0.0.5', account: '0.0.1', amount: 3 }], nft_transfers: [{ token_id: '0.0.6', serial_number: 2, sender_account_id: '0.0.1', receiver_account_id: '0.0.2' }] }),
      cap: A.pick(many, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']).join(),
      heldOnly: A.pick(many, ['h', 'b', 'zz']).join(),
      none: A.pick({ n: {} }, ['HBAR', '0.0.5']).join(),
    }
  })
  ok(u.fee === '' && u.stake === '' && u.real === '0.0.5,0.0.6#2,HBAR', 'movement = tokens and NFT serials in or out, and HBAR beyond the fee and staking rewards', JSON.stringify(u))
  ok(u.cap === 'a,b,c,d,e,f' && u.heldOnly === 'b,h' && u.none === 'HBAR', 'auto = held assets, most active first, six at most; nothing moved → HBAR', JSON.stringify(u))

  // 2. your own account's modal, on a real network: show all · none · auto · ↻ refresh
  const calls = await page.evaluate(async () => {
    gameMeta.network = 'testnet'
    const me = getAccounts().find(a => isMyAccount(a) && a.id.endsWith('0.0.1001'))
    window.__qa = { add: [], rm: [] }
    window.addAssetsToTable = (id, ids) => window.__qa.add.push(...ids)
    window.removeAssetFromTable = (id, aid) => window.__qa.rm.push(aid)
    boardPlayerModal(me.playerId, me.id)
    await new Promise(r => setTimeout(r, 600))
    const btns = [...document.querySelectorAll('#boardPlayerModal .board-playercard-visbtns button')].map(b => b.textContent)
    const auto = [...document.querySelectorAll('#boardPlayerModal .board-playercard-visbtns button')].find(b => b.textContent === 'auto')
    auto?.click()
    await new Promise(r => setTimeout(r, 1500))
    const shown = [...document.querySelectorAll('#boardPlayerModal .board-playercard-asset')].filter(r => !r.classList.contains('board-playercard-asset--hidden')).map(r => r.dataset.assetId).sort()
    const onTable = Object.keys(me.assets).sort()
    document.getElementById('boardPlayerModal')?.remove()
    return { btns, add: window.__qa.add.sort(), rm: window.__qa.rm.sort(), shown, onTable, cached: !!katomiaAssetAuto.cached('testnet', '0.0.1001') }
  })
  // B79-REFRESH1 added "↻ refresh" after auto (owner, Monty B79: refresh the cached balances)
  ok(calls.btns.join('|') === 'show all|none|auto|↻ refresh', 'your account\'s modal says "show all · none · auto · ↻ refresh"', JSON.stringify(calls.btns))
  ok(calls.shown.join() === '0.0.555,0.0.789#12,HBAR' && calls.cached, 'auto shows exactly what moved (0.0.555 ×3, the NFT, HBAR) and caches the read', JSON.stringify(calls))
  ok(calls.add.every(id => ['0.0.555', '0.0.789#12', 'HBAR'].includes(id)) && calls.rm.every(id => !['0.0.555', '0.0.789#12', 'HBAR'].includes(id)) && calls.rm.length >= 1,
    'it adds what is missing from that set and takes the rest off the table', JSON.stringify(calls))

  // 2b. B79-REFRESH1: ↻ refresh. First refresh: what moved in 14 days and is off the table comes
  // on; the plain re-add (the backend's reconcile trigger) is sent; its "already added" error is
  // quiet. Second refresh: only what is new since the first (a token that just arrived) comes on.
  const rf = await page.evaluate(async () => {
    const me = getAccounts().find(a => isMyAccount(a) && a.id.endsWith('0.0.1001'))
    try { localStorage.removeItem('katomia.assetKnown.testnet.0.0.1001') } catch {}
    window.__qa = { add: [], sent: [] }
    window.addAssetsToTable = (id, ids) => window.__qa.add.push(ids.slice().sort().join())
    window.connect = fn => fn()
    const realSend = socket?.send?.bind(socket)
    if(socket) socket.send = m => { window.__qa.sent.push(JSON.parse(m)) }
    const click = async () => {
      boardPlayerModal(me.playerId, me.id)
      await new Promise(r => setTimeout(r, 400))
      ;[...document.querySelectorAll('#boardPlayerModal .board-playercard-visbtns button')].find(b => b.textContent === '↻ refresh')?.click()
      await new Promise(r => setTimeout(r, 1200))
      document.getElementById('boardPlayerModal')?.remove()
    }
    await click()
    const first = window.__qa.add.slice(), firstSent = window.__qa.sent.map(m => m.type + ':' + m.label)
    window.__qa.add = []
    const second = await (async () => { await click(); return window.__qa.add.slice() })()
    window.__qa.add = []
    if(socket && realSend) socket.send = realSend
    return { first, firstSent, second, onTable: Object.keys(me.assets).sort() }
  })
  const firstWant = ['0.0.555', '0.0.789#12', 'HBAR'].filter(id => !rf.onTable.includes(id)).sort().join()
  ok((firstWant ? rf.first[0] === firstWant : rf.first.length === 0) && rf.firstSent.includes('game_addAccount:0.0.1001'),
    '↻ refresh: recently moved holdings off the table come on, and the account is re-added so the backend re-reads it', JSON.stringify(rf))
  ok(rf.second.length === 0, '↻ refresh again with nothing new: nothing added (a hidden asset stays hidden)', JSON.stringify(rf))
  held['0.0.11732726'] = 1   // B79: 1 COCONUT arrives from outside the circle
  const rf3 = await page.evaluate(async () => {
    const me = getAccounts().find(a => isMyAccount(a) && a.id.endsWith('0.0.1001'))
    const r = await refreshAccountFromChain(me.id)
    return r
  })
  delete held['0.0.11732726']
  ok(rf3.ok && rf3.added.join() === '0.0.11732726', '↻ refresh after a token arrives: just that token comes onto the table', JSON.stringify(rf3))

  // 3. adding an account: first time → auto; again → as last time
  const add1 = await page.evaluate(async () => {
    openAddAccountModal(); await chooseAddAcct('0.0.7777', 'typed')
    return { sel: [...addAcctSel].sort(), how: document.getElementById('addAcctSelHow')?.textContent || '', autoLink: !document.getElementById('addAcctSelAutoWrap')?.hidden, label: document.getElementById('addAcctJoinLabel')?.textContent }
  })
  ok(add1.sel.join() === '0.0.555,0.0.789#12,HBAR' && /^Auto/.test(add1.how) && add1.autoLink && /3 assets/.test(add1.label), 'a first add of 0.0.7777 starts from auto (3 of 9), and says so', JSON.stringify(add1))
  const add2 = await page.evaluate(async () => {
    closeAddAccountModal()
    katomiaAssetAuto.remember('testnet', '0.0.7777', ['0.0.901', 'HBAR'])
    openAddAccountModal(); await chooseAddAcct('0.0.7777', 'typed')
    const a = { sel: [...addAcctSel].sort(), how: document.getElementById('addAcctSelHow')?.textContent || '' }
    document.getElementById('addAcctSelAll').click()
    const all = addAcctSel.size
    await addAcctSelectAuto()
    const b = [...addAcctSel].sort()
    closeAddAccountModal()
    return { ...a, all, auto: b }
  })
  ok(add2.sel.join() === '0.0.901,HBAR' && /last time/.test(add2.how), 'adding it again starts from what it showed last time', JSON.stringify(add2))
  ok(add2.all === 9 && add2.auto.join() === '0.0.555,0.0.789#12,HBAR', 'show all, then auto, on the add screen too', JSON.stringify(add2))
  // 4. the board remembers what your accounts show, as it renders
  const mem = await page.evaluate(() => { gameMeta.network = 'playnet'; render(); const me = getAccounts().find(a => isMyAccount(a)); const acct = me.label || me.id.split(':')[1]; return { got: katomiaAssetAuto.recall('playnet', acct), want: Object.keys(me.assets).sort() } })
  ok(JSON.stringify(mem.got) === JSON.stringify(mem.want), 'the board remembers what each of your accounts shows', JSON.stringify(mem))
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()
}

// ── NAV-NET1 + KNAV-SWITCH1 (owner 2026-11-10, navigation pass part 2) ──
console.log('NAV-NET1 + KNAV-SWITCH1: the pill names the network and opens your tables')
{
  const { page, errs } = await open('')
  const r = await page.evaluate(async () => {
    window.__katomiaNetwork = 'testnet'
    window.boardRenderChat?.()
    await new Promise(res => setTimeout(res, 50))
    const p = document.getElementById('boardAudience')
    const tag = p?.querySelector('.kaud-net')
    const before = { hidden: !!p?.hidden, role: p?.getAttribute('role'), tag: tag?.textContent || '', net: tag?.dataset.net || '', bg: tag ? getComputedStyle(tag).backgroundColor : '' }
    p?.click()
    await new Promise(res => setTimeout(res, 400))
    const sh = document.getElementById('knavSheet')
    const open = { shown: !!sh && !sh.hidden, expanded: p?.getAttribute('aria-expanded'), foot: sh?.querySelector('.knav-foot')?.textContent || '' }
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await new Promise(res => setTimeout(res, 50))
    return { before, open, closed: !!sh?.hidden }
  })
  ok(!r.before.hidden && r.before.role === 'button' && r.before.tag === 'TESTNET' && r.before.net === 'testnet' && r.before.bg === 'rgb(232, 115, 26)',
    'the pill leads with TESTNET in testnet orange, and is a button', JSON.stringify(r.before))
  ok(r.open.shown && r.open.expanded === 'true' && /TESTNET tables only/.test(r.open.foot), 'tapping the pill opens your tables, this network only', JSON.stringify(r.open))
  ok(r.closed, 'Escape closes it', JSON.stringify(r))
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()
}

// ── MSG-CONCISE1 (owner 2026-11-10: "the message stream is quite verbose … once a transaction is
// settled successfully, you don't really care about the deal struck information … we need a way of
// just sort of clearing the deck") ──
console.log('MSG-CONCISE1: a settled or failed deal is one line; Everything shows every row; 🧹 clears, Show brings back')
{
  const { page, errs } = await open('')
  const r = await page.evaluate(async () => {
    document.body.dataset.kchatMode = 'panel'; boardChatMode = 'panel'
    try { localStorage.removeItem('katomiaChatClear:' + window.katomiaCircleSlug()) } catch {}
    const T = Date.now() - 600000, a = '0.0.1001@1794000000.100000000', f = '0.0.1001@1794000100.200000000'
    state.chat = [
      { id: 9001, ts: T, system: true, text: `🔒 Deal struck — transaction ${a} is awaiting signatures. 40s signing window.` },
      { id: 9002, ts: T + 5000, system: true, text: '✅ Transaction settled successfully.', link: `https://hashscan.io/testnet/transaction/${encodeURIComponent(a)}`, linkText: a },
      { id: 9003, ts: T + 10000, system: true, text: `🔒 Deal struck — transaction ${f} is awaiting signatures. 40s signing window.` },
      { id: 9004, ts: T + 50000, system: true, text: `⌛ Transaction failed or expired — ${f}` },
      { id: 9005, ts: T + 50100, system: true, text: '⚠️ Why it did not settle: still unsigned by 0.0.1001 (0 of 1)' },
      { id: 9006, ts: T + 50200, system: true, text: '🔁 Deal reloaded — the failed transaction\'s offers are back on the table.' },
      { id: 9007, ts: T + 51000, system: true, text: 'Welcome to qa.' },
      { id: 9008, ts: T + 52000, system: true, text: 'Welcome to qa.' },
      { id: 9009, ts: T + 60000, playerId: Object.keys(state.players || {})[0] || 'p1', text: 'hello table' },
    ]
    const list = () => document.querySelector('#boardChatDock .kchat-dock-list') || document.querySelector('.kchat-panel-list')
    const snap = () => {
      const rows = [...list().querySelectorAll('.kchat-row')].map(x => ({ t: x.querySelector('.kchat-row-text')?.textContent || '', fold: x.querySelector('.kchat-fold')?.textContent || '', rep: x.querySelector('.kchat-rep')?.textContent || '', href: x.querySelector('a[href*="kpay.uk"], a[href*="hashscan"]')?.href || '' }))
      return { rows, cleared: list().querySelector('.kchat-cleared')?.textContent || '' }
    }
    const tick = () => new Promise(res => setTimeout(res, 60))
    document.body.dataset.msgDetail = 'full'; window.katomiaChat.render(); await tick()
    const full = snap()
    document.body.dataset.msgDetail = 'concise'; window.katomiaChat.render(); await tick()
    const concise = snap()
    ;[...list().querySelectorAll('.kchat-fold')].find(b => b.textContent === '+3')?.click(); await tick()
    const opened = snap()
    window.katomiaChat.clear(); await tick()
    const cleared = snap()
    list().querySelector('.kchat-cleared button')?.click(); await tick()
    const shown = snap()
    return { full, concise, opened, cleared, shown }
  })
  const has = (s, re) => s.rows.some(x => re.test(x.t))
  const ok1 = r.concise.rows.find(x => /^✅/.test(x.t)), bad = r.concise.rows.find(x => /^⌛/.test(x.t))
  ok(has(r.full, /Deal struck/) && has(r.full, /Deal reloaded/) && r.full.rows.filter(x => /^Welcome to qa/.test(x.t)).length === 2, 'Everything: every row shows, as before', JSON.stringify(r.full.rows.map(x => x.t.slice(0, 30))))
  ok(!has(r.concise, /Deal struck/) && !has(r.concise, /Deal reloaded|Why it did not settle/) && ok1?.fold === '+1' && bad?.fold === '+3',
    'Concise: each deal is one line — the ✅ folds its deal-struck row (+1), the ⌛ folds struck, why and reloaded (+3)', JSON.stringify(r.concise.rows.map(x => [x.t.slice(0, 40), x.fold])))
  ok(/still unsigned by 0\.0\.1001 \(0 of 1\)$/.test(bad?.t || ''), 'Concise: a failed deal keeps its reason on its one line', bad?.t)
  ok(/^https:\/\/kpay\.uk\/tx\/testnet\/0\.0\.1001-1794000000-100000000$/.test(ok1?.href || ''), 'the settled line still opens the kpay.uk receipt', ok1?.href)
  ok(r.concise.rows.filter(x => /^Welcome to qa/.test(x.t)).length === 1 && r.concise.rows.find(x => /^Welcome to qa/.test(x.t))?.rep === '×2' && has(r.concise, /hello table/),
    'Concise: a line said twice shows once with ×2; what people say is never folded', JSON.stringify(r.concise.rows.map(x => [x.t.slice(0, 20), x.rep])))
  ok(has(r.opened, /Why it did not settle/) && has(r.opened, /Deal reloaded/) && r.opened.rows.find(x => /^⌛/.test(x.t))?.fold === '−', '+3 opens that deal\'s rows; − folds them again', JSON.stringify(r.opened.rows.map(x => [x.t.slice(0, 30), x.fold])))
  ok(!has(r.cleared, /Transaction|hello table/) && /cleared/.test(r.cleared.cleared) && has(r.shown, /hello table/) && !r.shown.cleared, '🧹 clears the stream on this device; Show brings it back', JSON.stringify({ c: r.cleared, s: r.shown.rows.length }))
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()
}

// ── B82-PINKIND1 (owner, Monty B82): a ring placement saved while a chip was on offer must
// never pin the plain store chip once the offer is gone (COCONUT ×499 stuck on the ring edge) ──
console.log('B82-PINKIND1: a saved ring place never pins a store chip; a real store place still does')
{
  const { page, errs } = await open('')
  const r = await page.evaluate(async () => {
    const wait = ms => new Promise(res => setTimeout(res, ms))
    await wait(800)
    // a store chip (not inner) in a store zone
    let pick = null
    _boardSimBodies.forEach(b => { if(!pick && !b.inner && !/\|basket$/.test(b.zoneKey) && b.x != null) pick = b })
    if(!pick) return { none: true }
    const z = _boardSimZones.get(pick.zoneKey)
    const ident = pick.ident
    const respawn = async pin => {
      boardPins()[ident] = pin; boardPinsSave()
      _boardSimBodies.delete(ident)          // as on a fresh page load: the body is new
      render(); await wait(500)
      const b = _boardSimBodies.get(ident)
      return { pinned: !!b?.pin, kept: !!boardPins()[ident], x: b?.x, rMin: z.rMin }
    }
    // the ring edge, in zone-local coords: the radius the rim pile is drawn at
    const ringX = z.rMin - 30
    const marked = await respawn({ lx: ringX, ly: 0, rim: true })
    const legacy = await respawn({ lx: ringX, ly: 0 })
    const store = await respawn({ lx: pick.x, ly: pick.y, rim: false })
    const legacyStore = await respawn({ lx: pick.x, ly: pick.y })
    delete boardPins()[ident]; boardPinsSave()
    return { ident, marked, legacy, store, legacyStore }
  })
  ok(!r.none && !r.marked.pinned && !r.marked.kept, 'a marked ring place is dropped, the store chip is free', JSON.stringify(r))
  ok(!r.legacy.pinned && !r.legacy.kept, 'an older unmarked place on the ring edge is dropped too (the B82 case)', JSON.stringify(r))
  ok(r.store.pinned && r.store.kept && r.legacyStore.pinned && r.legacyStore.kept, 'a place inside the store, marked or older, still pins the chip there', JSON.stringify(r))
  ok(!errs.length, 'no page errors', errs.join(' | '))
}

// ── B82-PINKIND1 R2 (owner, Monty S13 2026-12-06: COCONUT "jumped inside" the ring on a brand-new
// circle). A limited-edition chip (0-decimal token held ×2+, .asset.asset-le) was drawn away from
// its physics body: katomia.css gave it position: relative + margin-left: 20px !important. Every
// chip must be painted exactly where the board's physics holds it. The demo's GOLD ×3 is LE. ──
console.log('B82-PINKIND1 R2: every chip, limited-edition ones included, is painted where the physics holds it')
{
  const { page, errs } = await open('')
  const r = await page.evaluate(async () => {
    await new Promise(res => setTimeout(res, 800))
    const env = _boardSimEnv, rows = []
    _boardSimBodies.forEach(b => {
      if(!b.el || b.inner || b.x == null) return
      const z = _boardSimZones.get(b.zoneKey), rc = b.el.getBoundingClientRect()
      const want = { x: env.cx + b.x * z.cos - b.y * z.sin, y: env.cy + b.x * z.sin + b.y * z.cos }
      rows.push({ id: b.ident.split('|').slice(2).join('|'), le: b.el.classList.contains('asset-le'), pos: getComputedStyle(b.el).position,
        off: Math.round(Math.hypot(rc.left + rc.width / 2 - want.x, rc.top + rc.height / 2 - want.y)) })
    })
    return rows
  })
  const le = r.filter(x => x.le), bad = r.filter(x => x.off > 6 || x.pos !== 'absolute')
  ok(le.length >= 1, 'the demo has a limited-edition chip to check (GOLD ×3)', JSON.stringify(r))
  ok(!bad.length, 'no chip is drawn more than 6px from its place (LE chips were 20-100px off: COCONUT on the ring)', JSON.stringify(bad))
  ok(!errs.length, 'no page errors', errs.join(' | '))
  await page.close()
}

// ── B82-PINKIND1 R3 (Monty S13 27:41): a chip hand-placed in a circle came up in the same place in
// its side circle (VLGXN6 → VLGXN6~1), because the in-place switch kept the parent's saved places
// and every circle names the same chips alike. Places now belong to the circle they were saved in. ──
console.log('B82-PINKIND1 R3: a hand-placed chip keeps its place in its own circle only, not in a side circle')
{
  const page = await browser.newPage({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true })
  const errs = []; page.on('pageerror', e => errs.push(e.message.slice(0, 160)))
  await page.goto(`${BASE}/board/DEMO?demo=1&skin=ring16`, { waitUntil: 'networkidle' })
  await page.evaluate(() => { document.getElementById('preloader')?.remove(); document.getElementById('cookieNotice')?.remove() })
  await page.waitForTimeout(1000)
  const r = await page.evaluate(async () => {
    const wait = ms => new Promise(res => setTimeout(res, ms))
    let b = null
    _boardSimBodies.forEach(x => { if(!b && x.el && !x.inner && /^p1:0\.0\.1001\|store\|/.test(x.ident) && x.x != null) b = x })
    if(!b) return { none: true }
    const ident = b.ident, start = window.katomiaGameId()
    b.pin = true; boardPinRecord(b)                      // as a hand-placement does
    const saved = (k) => !!JSON.parse(localStorage.getItem('katomiaBoardPins:' + k) || '{}')[ident]
    const inParent = saved(start)
    switchGame(start + '~9'); render(); await wait(600)   // the in-place move into a side circle
    const child = { pinned: !!_boardSimBodies.get(ident)?.pin, inMemory: !!boardPins()[ident], savedChild: saved(start + '~9'), parentKept: saved(start) }
    boardPinRecord({ ident: 'probe|x|s#1', x: 1, y: 1 })  // any save in the child writes the child's own places
    const childSave = { probe: !!JSON.parse(localStorage.getItem('katomiaBoardPins:' + start + '~9') || '{}')['probe|x|s#1'], leaked: saved(start + '~9') }
    switchGame(start); render(); await wait(300)
    return { ident, start, inParent, child, childSave, backInMemory: !!boardPins()[ident] }
  })
  ok(!r.none && r.inParent, 'the hand-placed chip is saved under its own circle', JSON.stringify(r))
  ok(r.child && !r.child.pinned && !r.child.inMemory && !r.child.savedChild, 'in the side circle the chip is free: no place carried over (the VLGXN6~1 COCONUT)', JSON.stringify(r.child))
  ok(r.child?.parentKept && r.childSave?.probe && !r.childSave?.leaked, 'the parent keeps its places, and the side circle saves only its own', JSON.stringify(r.childSave))
  ok(r.backInMemory, 'back in the parent, its saved places are read again', JSON.stringify(r))
  ok(!errs.length, 'no page errors', errs.join(' | '))
  await page.close()
}

// ── TOAST-LOOK1 + HUB-COUNTFIT1 + CAROUSEL-GLASS1 + MENU-GROUPIDLE1 (owner 2026-11-07, UX pass) ──
console.log('UX pass: toasts, the hub countdown, the carousel\'s glass bars, the menu folding after a while')
{
  const { page, errs } = await open('')
  const t = await page.evaluate(async () => {
    document.body.dataset.kchatMode = 'bubbles'; boardChatMode = 'bubbles'; window.__katomiaNetwork = 'testnet'   // a toast with its HashScan link
    boardShowResult('0.0.7428530@1794061350.316000000', true, 'stale', 'socket')
    notify('✍ Signed as 0.0.1', 'success', { key: 'qa-s' })
    await new Promise(r => setTimeout(r, 200))
    const n = [...document.querySelectorAll('#notifications .notice')].map(n => ({ icon: n.querySelector('.notice-icon')?.textContent, msg: n.querySelector('.notice-msg')?.textContent, link: n.querySelector('.notice-link')?.textContent || null,
      linkTop: n.querySelector('.notice-link')?.getBoundingClientRect().top, msgTop: n.querySelector('.notice-msg')?.getBoundingClientRect().top, linkLines: (() => { const l = n.querySelector('.notice-link'); return l ? Math.round(l.getBoundingClientRect().height / parseFloat(getComputedStyle(l).lineHeight || 16)) : 0 })(),
      close: !!n.querySelector('button.notice-close') }))
    return n
  })
  const ok1 = t.find(n => /Transaction successful/.test(n.msg || ''))
  ok(ok1 && ok1.icon === '✅' && ok1.msg === 'Transaction successful' && / ↗$/.test(ok1.link || '') && ok1.linkTop > ok1.msgTop && ok1.close, 'success: one ✅, no 🟩 or ⚡, the txid and ↗ together on the second line, a real close button', JSON.stringify(ok1))
  const s1 = t.find(n => /Signed as/.test(n.msg || ''))
  ok(s1 && s1.icon === '✍' && s1.msg === 'Signed as 0.0.1', 'a message with its own emoji uses it as the icon (no "✅ ✍")', JSON.stringify(s1))
  // the hub countdown is a disc inside the hub, centred
  const h = await page.evaluate(async () => {
    const m = getAccounts().filter(a => isMyAccount(a)).map(a => a.id.split(':')[1])
    window.__rd = boardDetectSigning
    window.boardDetectSigning = () => ({ tx: { txid: `${m[0]}@1794061350.316000000` }, legs: { [m[0]]: { recv: [], send: [] } }, status: 'pending', expiry: Date.now() + 30000 })
    render(); await new Promise(r => setTimeout(r, 400))
    const hub = document.querySelector('.ring-hub').getBoundingClientRect(), c = document.querySelector('.ring-hub > .ring-hub-count').getBoundingClientRect()
    window.boardDetectSigning = window.__rd; render()
    return { dx: Math.abs((c.left + c.width / 2) - (hub.left + hub.width / 2)), dy: Math.abs((c.top + c.height / 2) - (hub.top + hub.height / 2)), inside: c.width <= hub.width - 6 && c.height <= hub.height - 6, round: Math.abs(c.width - c.height) < 1 }
  })
  ok(h.dx < 1.5 && h.dy < 1.5 && h.inside && h.round, 'the signing countdown is a disc centred inside the hub, clear of its rim', JSON.stringify(h))
  await page.close()
  // carousel: the ‹ › bars lie over the track as glass
  const c = await open('skin=carousel')
  const g = await c.page.evaluate(() => {
    const row = document.querySelector('.carousel-row'), tr = row.querySelector('.carousel-track').getBoundingClientRect(), a = row.querySelector('.carousel-arrow--prev'), ar = a.getBoundingClientRect(), cs = getComputedStyle(a)
    return { trackFull: Math.abs(tr.width - row.getBoundingClientRect().width) < 1, over: ar.left <= tr.left + 1 && ar.right > tr.left, glass: /blur/.test(cs.backdropFilter || cs.webkitBackdropFilter || ''), abs: cs.position === 'absolute' }
  })
  ok(g.trackFull && g.over && g.glass && g.abs, 'carousel: the track runs the full width and the ‹ › bars are frosted glass over its edges', JSON.stringify(g))
  ok(!c.errs.length, 'no page errors', JSON.stringify(c.errs))
  await c.page.close()
  // the menu: an open group stays open during a run of changes, folds after a while away or on another page
  const m = await open('')
  const fold = await m.page.evaluate(async () => {
    const g = document.querySelector('.app-menu-group[data-menu-group]'), name = g.dataset.menuGroup
    localStorage.setItem('katomiaMenuGroup:' + name, '1')
    localStorage.setItem('katomiaMenuUsed', JSON.stringify({ at: Date.now(), path: location.pathname }))
    return name
  })
  await m.page.reload({ waitUntil: 'networkidle' })
  const st = () => m.page.evaluate(n => document.querySelector(`.app-menu-group[data-menu-group="${n}"]`).classList.contains('is-open'), fold)
  const inRun = await st()
  await m.page.evaluate(() => localStorage.setItem('katomiaMenuUsed', JSON.stringify({ at: Date.now() - 5 * 60 * 1000, path: location.pathname })))
  await m.page.reload({ waitUntil: 'networkidle' })
  const stale = await st()
  await m.page.evaluate(n => { localStorage.setItem('katomiaMenuGroup:' + n, '1'); localStorage.setItem('katomiaMenuUsed', JSON.stringify({ at: Date.now(), path: '/board/elsewhere' })) }, fold)
  await m.page.reload({ waitUntil: 'networkidle' })
  const other = await st()
  // open now, then let it go idle: the next ☰ opens folded
  const idle = await m.page.evaluate(n => {
    const g = document.querySelector(`.app-menu-group[data-menu-group="${n}"]`); g.querySelector(':scope > .app-menu-grouphead').click()
    const opened = g.classList.contains('is-open')
    localStorage.setItem('katomiaMenuUsed', JSON.stringify({ at: Date.now() - 3 * 60 * 1000, path: location.pathname }))
    document.getElementById('appMenuBtn').click()
    return { opened, after: g.classList.contains('is-open') }
  }, fold)
  ok(inRun && !stale && !other && idle.opened && !idle.after, 'menu: a group left open comes back open during a run of changes; after 2 minutes away or on another page it is folded', JSON.stringify({ inRun, stale, other, idle }))
  ok(!m.errs.length, 'no page errors', JSON.stringify(m.errs))
  await m.page.close()
}

// ── TOAST-POLICY1 + CELEBRATE-RETURN1 (owner 2026-11-08: success toasts piled up; toasts for every move) ──
console.log('TOAST-POLICY1: one verdict toast that times out and steps aside for your next move; other players\' moves make no toast; CELEBRATE-RETURN1')
{
  const { page, errs } = await open('')
  const toasts = () => page.evaluate(() => [...document.querySelectorAll('#notifications .notice')].filter(n => !n.classList.contains('fade-out')).map(n => ({ type: [...n.classList].find(c => c !== 'notice'), key: n.dataset.key, msg: n.querySelector('.notice-msg')?.textContent, timed: !!n._timer })))
  await page.evaluate(() => { document.querySelectorAll('#notifications .notice').forEach(n => n.remove()); document.body.dataset.kchatMode = 'bubbles'; boardChatMode = 'bubbles'; window.__katomiaNetwork = 'testnet'
    window.__cel = []; window.boardCelebrate = ok => window.__cel.push(ok) })
  await page.evaluate(() => { boardShowResult('0.0.1@1.1', true, 'live', 'socket'); boardShowResult('0.0.1@2.2', true, 'live', 'socket') })
  const a = await toasts()
  const v = a.filter(t => t.key === 'txresult')
  ok(v.length === 1 && v[0].timed && v[0].type === 'success', 'two successes in a row: ONE verdict toast, and it times out', JSON.stringify(a))
  await page.evaluate(() => document.dispatchEvent(new CustomEvent('katomia:myaction', { detail: { type: 'game_offer' } })))
  await page.waitForTimeout(600)
  const b = await toasts()
  ok(!b.some(t => t.key === 'txresult'), 'your next move at the table takes the verdict toast down', JSON.stringify(b))
  // backend notices: another player's move → no toast; one about your account → a toast without the "p1:" prefix; errors time out
  const r = await page.evaluate(async () => {
    const mine = getAccounts().find(a => isMyAccount(a)).id.split(':')[1]
    const send = messages => katomiaHandleFrame({ data: JSON.stringify({ type: 'game_error', gameId, messages }) })
    document.querySelectorAll('#notifications .notice').forEach(n => n.remove())
    await send([{ type: 'info', message: 'p133:0.0.9999 placed 0.0.5301020' }])
    await send([{ type: 'info', message: 'p4:0.0.8888 offered HBAR', action: { v: 1, kind: 'offer' } }])
    const others = [...document.querySelectorAll('#notifications .notice')].length
    await send([{ type: 'info', message: `p1:${mine} received 0.0.5301020` }])
    await send([{ type: 'error', message: 'That account is not yours to lock' }])
    await new Promise(r => setTimeout(r, 300))
    return { others, now: [...document.querySelectorAll('#notifications .notice')].filter(n => !n.classList.contains('fade-out')).map(n => ({ msg: n.querySelector('.notice-msg')?.textContent, timed: !!n._timer })), mine }
  })
  ok(r.others === 0, 'another player\'s move (prose or an action) makes no toast — it is on the board already', JSON.stringify(r))
  ok(r.now.some(t => t.msg === `${r.mine} received 0.0.5301020`) && r.now.every(t => t.timed), 'a notice about your own account still toasts, without the "p1:" prefix; and errors no longer stay forever', JSON.stringify(r))
  // CELEBRATE-RETURN1: your deal settles while you are in the wallet → the confetti waits for you
  const c = await page.evaluate(async () => {
    let hidden = true
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => hidden ? 'hidden' : 'visible' })
    boardMySignedTx.set('0.0.1@3.3', Date.now())
    window.__cel.length = 0
    boardShowResult('0.0.1@3.3', true, 'stale', 'socket')
    const whileAway = window.__cel.length
    hidden = false; document.dispatchEvent(new Event('visibilitychange'))
    await new Promise(r => setTimeout(r, 600))
    const onReturn = window.__cel.length
    // a verdict processed just after coming back (a frozen page) plays even though it is "stale"
    boardMySignedTx.set('0.0.1@4.4', Date.now())
    boardShowResult('0.0.1@4.4', true, 'stale', 'socket')
    const justBack = window.__cel.length
    // someone else's stale verdict still plays nothing
    boardShowResult('0.0.1@5.5', true, 'stale', 'socket')
    return { whileAway, onReturn, justBack, other: window.__cel.length }
  })
  ok(c.whileAway === 0 && c.onReturn === 1 && c.justBack === 2 && c.other === 2, 'CELEBRATE-RETURN1: away in the wallet → the celebration plays when you come back; just back → it plays; not yours and stale → nothing', JSON.stringify(c))
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()
}

// ── WC-ANDROIDLINK3 (owner 2026-11-07): HashPack's own link for each request's redirect, and the repair ──
// Sessions are seeded the way WalletConnect's storage HOLDS them ("wc@2:client:0.3:session"), not
// as the sign client names them ("…//session"): WC-ANDROIDLINK1's test seeded the named form and
// passed while the phones got no redirect at all. The real bundle + real relay version of this is
// qa/wc-android (CI job wc-android), with a wallet simulator on the other end.
console.log('WC-ANDROIDLINK3: on Android a request\'s redirect goes to hashpack://, a broken stored link is repaired, nothing else changes')
{
  const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Mobile Safari/537.36'
  const WEBVIEW = 'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/157.0.0.0 Mobile Safari/537.36'
  const recorder = () => { window.__opened = []; window.open = function(url, target){ window.__opened.push([String(url), target || null]); return null } }
  const open = async (ua, q = '') => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, userAgent: ua })
    await ctx.addInitScript(recorder)
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message))
    await page.goto(`${BASE}/board.html?demo=1${q}`, { waitUntil: 'networkidle' })
    await page.evaluate(() => { window.__diag = []; window.kdiag = (m, d) => window.__diag.push([m, d]) })
    return { ctx, page, errs }
  }
  const seed = (page, meta) => page.evaluate(m => new Promise(res => {
    const sessions = [{ topic: 'old', pairingTopic: 'p-old', expiry: 1, peer: { metadata: { name: 'Old', redirect: { native: 'old://' } } } },
                      { topic: 't1', pairingTopic: 'p1', expiry: 2e9, peer: { metadata: m } }]
    const q = indexedDB.open('WALLET_CONNECT_V2_INDEXED_DB')
    q.onupgradeneeded = () => q.result.createObjectStore('keyvaluestorage')
    q.onsuccess = () => { const tx = q.result.transaction('keyvaluestorage', 'readwrite'); tx.objectStore('keyvaluestorage').put(JSON.stringify(sessions), 'wc@2:client:0.3:session'); tx.oncomplete = () => { q.result.close(); res() } }
  }), meta)
  const REQ = 'wc:p1@2/wc?requestId=1762500000000001&sessionTopic=t1'   // what the sign client opens from the Android choice
  const redirect = (page, u = REQ) => page.evaluate(async x => {
    window.__opened.length = 0
    await window.katomiaFixWcDeepLink('qa')
    window.open(x, '_self', 'noreferrer noopener')
    await new Promise(r => setTimeout(r, 2200))   // nothing may follow later: no check, no fallback
    return window.__opened.slice()
  }, u)
  // HashPack's real session metadata, from the diag log of 7 Nov: no redirect, url https://localhost
  const HASHPACK = { name: 'HashPack', url: 'https://localhost', description: 'HashPack', icons: [] }

  {
    const { ctx, page, errs } = await open(ANDROID)
    await seed(page, HASHPACK)
    const a = await redirect(page)
    ok(a.length === 1 && a[0][0] === 'hashpack://wc?requestId=1762500000000001&sessionTopic=t1' && a[0][1] === '_self',
      'Android, HashPack: the request\'s redirect goes to hashpack:// — once, nothing opened after it — found under the storage\'s own session key', JSON.stringify(a))
    const h = await page.evaluate(async () => {
      localStorage.setItem('WALLETCONNECT_DEEPLINK_CHOICE', JSON.stringify({ href: null, name: 'HashPack', note: 'redirect skipped' }))
      await window.katomiaFixWcDeepLink('qa')
      const healed = JSON.parse(localStorage.getItem('WALLETCONNECT_DEEPLINK_CHOICE'))
      localStorage.removeItem('WALLETCONNECT_DEEPLINK_CHOICE')
      await window.katomiaFixWcDeepLink('qa')
      return { healed, absent: localStorage.getItem('WALLETCONNECT_DEEPLINK_CHOICE') }
    })
    ok(h.healed?.href === 'wc:p1@2' && h.healed?.name === 'Android', 'the href:null WC-ANDROIDLINK1 left on the phones is rebuilt the way the modal writes it, so the redirect happens at all', JSON.stringify(h))
    ok(h.absent === null, 'no stored choice (desktop flow, or not connected) is left alone — the shim never invents one', JSON.stringify(h))
    const pair = await page.evaluate(() => { window.__opened.length = 0; window.open('wc:p9@2?relay-protocol=irn&symKey=ab12&expiryTimestamp=1', '_self'); return window.__opened })
    ok(pair.length === 1 && pair[0][0].includes('relay-protocol=irn'), 'the pairing link the modal opens passes through untouched', JSON.stringify(pair))
    const other = await redirect(page, 'wc:p1@2/wc?requestId=1762500000000002&sessionTopic=nosuchtopic')
    ok(other.length === 1 && other[0][0].startsWith('wc:p1@2/wc?requestId=1762500000000002'), 'a request on a session it cannot find keeps the wc: link', JSON.stringify(other))
    await seed(page, { ...HASHPACK, redirect: { native: 'hashpack-x://', universal: 'https://link.hashpack.app' } })
    const d = await redirect(page)
    ok(d[0]?.[0] === 'hashpack-x://wc?requestId=1762500000000001&sessionTopic=t1', 'a link the wallet publishes itself comes first', JSON.stringify(d))
    await seed(page, { name: 'Example', url: 'https://example.app', redirect: { universal: 'https://link.example.app/' } })
    const e = await redirect(page)
    ok(e.length === 1 && e[0][0] === 'https://link.example.app/wc?requestId=1762500000000001&sessionTopic=t1' && e[0][1] === '_blank', 'a published universal link opens in a new tab', JSON.stringify(e))
    await seed(page, { name: 'Unknown', url: 'https://unknown.example' })
    const f = await redirect(page)
    ok(f.length === 1 && f[0][0] === REQ, 'a wallet with no link of its own keeps the wc: link (it wakes the wallet; that matters more than the error)', JSON.stringify(f))
    const dg = await page.evaluate(() => window.__diag.map(x => x[0] + ':' + (x[1]?.via || x[1]?.to || '')))
    ok(dg.includes('wc:redirect:hashpack-scheme') && dg.includes('wc:redirect:wc') && dg.includes('wc:deeplink:healed:wc'), 'each redirect and each repair is one diag line', JSON.stringify(dg))
    const w = await page.evaluate(() => ({ has: !!window.WC, wrapped: window.WC?.__katomiaDeeplinkFix || 0 }))
    ok(!w.has || w.wrapped >= 3, "the wallet's request functions are wrapped so the sessions are read before each request", JSON.stringify(w))
    const n = await page.evaluate(() => {
      const sent = []; window.katomiaDiagSend = (k, d) => sent.push([k, d?.msg])
      window.dispatchEvent(new ErrorEvent('error', { message: 'Uncaught Error: emitting session_ping:1762500000000001 without any listeners 2176' }))
      window.dispatchEvent(new ErrorEvent('error', { message: 'Uncaught TypeError: real fault' }))
      return sent
    })
    ok(n.length === 1 && /real fault/.test(n[0][1]), 'JS-ERRORS1: a late WalletConnect ping is not reported as a page error; a real error still is', JSON.stringify(n))
    const nudge = await page.evaluate(() => typeof window.katomiaWalletLink)
    ok(nudge === 'undefined', 'no "open your wallet" nudge machinery is left (WC-ANDROIDLINK2\'s nudge fired on dead connections)', nudge)
    ok(!errs.length, 'no page errors', JSON.stringify(errs))
    await ctx.close()
  }
  {
    // the per-phone switch back to the baseline: ?wclink=wc, then ?wclink=auto
    const { ctx, page, errs } = await open(ANDROID, '&wclink=wc')
    await seed(page, HASHPACK)
    const a = await redirect(page)
    await page.goto(`${BASE}/board.html?demo=1&wclink=auto`, { waitUntil: 'networkidle' })
    const b = await redirect(page)
    ok(a.length === 1 && a[0][0] === REQ && b[0]?.[0].startsWith('hashpack://'), '?wclink=wc puts one phone back on the baseline wc: redirect; ?wclink=auto undoes it', JSON.stringify({ a, b }))
    ok(!errs.length, 'no page errors', JSON.stringify(errs))
    await ctx.close()
  }
  for(const [label, ua] of [['desktop', undefined], ['a wallet\'s in-app browser (Android WebView)', WEBVIEW]]){
    const { ctx, page, errs } = await open(ua)
    await seed(page, HASHPACK)
    const r = await redirect(page)
    const choice = await page.evaluate(async () => { localStorage.setItem('WALLETCONNECT_DEEPLINK_CHOICE', JSON.stringify({ href: null })); await window.katomiaFixWcDeepLink('qa'); return JSON.parse(localStorage.getItem('WALLETCONNECT_DEEPLINK_CHOICE')) })
    ok(r.length === 1 && r[0][0] === REQ && choice.href === null && !errs.length, `${label}: nothing is changed`, JSON.stringify({ r, choice, errs }))
    await ctx.close()
  }
}

console.log('25. S13-NEWCIRCLE1: ☰ ➕ New circle makes a circle in one tap on this circle\'s network, with no form; Back lands on the form')
{
  const page = await browser.newPage({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true })
  const errs = []; page.on('pageerror', e => errs.push(e.message.slice(0, 160)))
  let sent = null, formSeen = null
  await page.route('**/hapi/katomia/create', async route => {
    sent = route.request().postDataJSON()
    // what the user sees while the create call is out: only the status line
    formSeen = await page.evaluate(() => ({ quick: document.querySelector('.form').classList.contains('is-quick'), btn: !!document.getElementById('createBtn').offsetParent, status: document.getElementById('status').textContent }))
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, gameId: 'NEWQ1' }) })
  })
  await page.goto(`${BASE}/board/DEMO?demo=1`, { waitUntil: 'networkidle' })
  await page.evaluate(() => { document.getElementById('preloader')?.remove(); document.getElementById('cookieNotice')?.remove() })
  await page.waitForTimeout(800)
  const net = await page.evaluate(() => window.__katomiaNetwork || gameMeta?.network)
  await page.click('#appMenuBtn')
  const item = page.locator('#appMenu a[data-menu-newcircle]')
  ok(await item.isVisible() && /New circle/.test(await item.textContent()), 'the ☰ on a board has ➕ New circle', await item.textContent().catch(() => ''))
  await item.click()
  await page.waitForURL(/\/board\/NEWQ1/, { timeout: 8000 }).catch(() => {})
  ok(sent && sent.network === net && sent.visibility === 'unlisted' && sent.adminAccount, 'it creates straight away: this circle\'s network, unlisted, with your admin key', JSON.stringify({ net, sent: sent && { network: sent.network, visibility: sent.visibility, admin: !!sent.adminAccount } }))
  ok(formSeen && formSeen.quick && !formSeen.btn && /Creating your circle/.test(formSeen.status), 'no form on the way — only "Creating your circle…"', JSON.stringify(formSeen))
  ok(/\/board\/NEWQ1/.test(page.url()), 'lands on the new board', page.url())
  await page.goBack({ waitUntil: 'networkidle' })
  const back = await page.evaluate(() => ({ url: location.pathname + location.search, btn: !!document.getElementById('createBtn')?.offsetParent }))
  ok(/^\/create\?/.test(back.url) && !/quick/.test(back.url) && back.btn, 'Back lands on the options form, not another create', JSON.stringify(back))
  await page.click('#appMenuBtn')
  ok(!(await page.locator('#appMenu a[data-menu-newcircle]').count()), 'the create page\'s own ☰ has no New circle')
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()
}

console.log('26. S13-NEWCIRCLE1 part 2: Home\'s "Create your own circle" opens the short form in a box over the page; Create takes the whole window to the new board')
{
  const page = await browser.newPage({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true })
  const errs = []; page.on('pageerror', e => errs.push(e.message.slice(0, 160)))
  let sent = null
  await page.route('**/hapi/katomia/create', route => { sent = route.request().postDataJSON(); route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, gameId: 'NEWM1' }) }) })
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' })
  await page.evaluate(() => { document.getElementById('preloader')?.remove(); document.getElementById('cookieNotice')?.remove() })
  await page.locator('a[data-create-modal]').first().click()
  const frameEl = page.locator('.kcm-scrim iframe')
  await frameEl.waitFor({ timeout: 5000 })
  await page.waitForTimeout(1500)
  const f = page.frameLocator('.kcm-scrim iframe')
  const inBox = await (await frameEl.elementHandle()).contentFrame().then(fr => fr.evaluate(() => ({ embed: document.documentElement.classList.contains('k-embed'), banner: !!document.querySelector('.app-banner')?.offsetParent, btn: !!document.getElementById('createBtn')?.offsetParent, path: location.pathname })))
  const home = await page.evaluate(() => location.pathname)
  ok(home === '/' && inBox.embed && !inBox.banner && inBox.btn, 'the form opens in a box over Home — no second banner, Home still underneath', JSON.stringify({ home, inBox }))
  await page.keyboard.press('Escape'); await page.waitForTimeout(200)
  ok(!(await page.locator('.kcm-scrim').count()) && (await page.evaluate(() => location.pathname)) === '/', 'Escape closes it and you are still on Home')
  await page.locator('a[data-create-modal]').first().click()
  await frameEl.waitFor({ timeout: 5000 }); await page.waitForTimeout(1500)
  await f.locator('#gameName').fill('box test')
  await f.locator('#createBtn').click()
  await page.waitForURL(/\/board\/NEWM1/, { timeout: 8000 }).catch(() => {})
  ok(sent && sent.profile?.name === 'box test' && sent.visibility === 'unlisted' && /\/board\/NEWM1/.test(page.url()), 'Create makes it and the whole window lands on the new board', JSON.stringify({ url: page.url(), name: sent?.profile?.name }))
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()
}

console.log('27. B101-FORMS1: both create forms start on Testnet, Unlisted, delay 0 and 45 s to sign; the short form opens network-first; the switcher offers a way back')
{
  for (const [label, url] of [['short', '/create?skin=basic'], ['full', '/create']]) {
    const page = await browser.newPage({ viewport: { width: 900, height: 900 } })
    const errs = []; page.on('pageerror', e => errs.push(e.message.slice(0, 160)))
    let sent = null
    await page.route('**/hapi/katomia/create', route => { sent = route.request().postDataJSON(); route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, gameId: 'DEF1' }) }) })
    await page.goto(BASE + url, { waitUntil: 'networkidle' })
    const first = await page.evaluate(() => [...document.querySelectorAll('.kf-sec .kf-field')].filter(f => f.offsetParent).map(f => f.querySelector('.kf-label')?.textContent.trim().split(' ')[0]).slice(0, 4))
    await page.click('#createBtn')
    await page.waitForURL(/\/board\/DEF1/, { timeout: 8000 }).catch(() => {})
    ok(sent && sent.network === 'testnet' && sent.visibility === 'unlisted' && sent.config.txDelaySeconds === 0 && sent.config.validDurationSeconds === 45,
      `${label} form: Testnet, Unlisted, delay 0, 45 s`, JSON.stringify(sent && { n: sent.network, v: sent.visibility, d: sent.config.txDelaySeconds, s: sent.config.validDurationSeconds }))
    ok(first.join('|') === 'Network|Name|Visibility|Theme', `${label} form opens Network, Name, Visibility, Theme`, JSON.stringify(first))
    ok(!errs.length, `${label} form: no page errors`, JSON.stringify(errs))
    await page.close()
  }
  // #8: the switcher's first row goes back to the circle you were at before this one
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } })
  const errs = []; page.on('pageerror', e => errs.push(e.message.slice(0, 160)))
  await page.route('**/hapi/katomia/games', route => route.fulfill({ status: 200, contentType: 'application/json',
    body: JSON.stringify({ games: [{ id: 'DEMO', network: 'playnet' }, { id: 'PREV1', network: 'playnet', profile: { name: 'the last one' } }, { id: 'OTHER', network: 'playnet' }] }) }))
  await page.goto(`${BASE}/board/DEMO?demo=1`, { waitUntil: 'networkidle' })
  await page.evaluate(() => { document.getElementById('preloader')?.remove(); document.getElementById('cookieNotice')?.remove()
    localStorage.setItem('katomiaRecent', JSON.stringify([{ id: 'DEMO', at: Date.now() }, { id: 'PREV1', at: Date.now() - 60000 }, { id: 'OTHER', at: Date.now() - 120000 }])) })
  await page.waitForTimeout(800)
  await page.evaluate(() => window.katomiaSwitcher.open()); await page.waitForTimeout(800)
  const sw = await page.evaluate(() => { const s = document.getElementById('knavSheet'); return { first: s?.querySelector('.knav-h')?.textContent, row: s?.querySelector('.knav-row')?.dataset.id, net: window.katomiaCircleNet?.() } })
  ok(sw.first === 'Back' && sw.row === 'PREV1', 'the switcher opens with "Back" to the circle you were at before', JSON.stringify(sw))
  ok(!errs.length, 'switcher: no page errors', JSON.stringify(errs))
  await page.close()
}

await browser.close(); server.close()
console.log(`\n${total - failed}/${total} passed` + (failed ? ` — ${failed} FAILED` : ' — both board shapes hold'))
process.exit(failed ? 1 : 0)
