// qa/board/offeramt.mjs — B194-OFFERAMT1 (owner, Monty B194, 16 Dec 2026; KIX klab-2 #9227).
//
// "If I manually type in something that's more than what's here … it sends the maximum instead.
// I think it shouldn't do that." And: refresh didn't show a top-up that was already on the chain.
// This drives the board's own amount box in a real browser over the built bundle (?demo=1, the
// local stand-in for the backend), with Hedera's mirror stood in for by page.route, and checks:
//   1. typing more than the circle shows never sends the whole store — nothing goes in, and the
//      box says in plain words what Katomia sees and what was typed (chain still short);
//   2. when the chain has the funds, the box asks the circle to re-read and places EXACTLY the
//      typed amount once the circle catches up;
//   3. All, the displayed maximum and an amount within the store still work as before;
//   4. the take path, the asset-card / legacy route (getTransferAmount) and the demo stand-in
//      never cap either;
//   5. ↻ refresh reads the mirror from the browser with no cache, says when, and says plainly
//      when the circle is behind;
//   6. the popup rule — nothing covers a control (elementFromPoint at each control's centre, phone
//      and desktop widths), the status line sits clear of the buttons — and no tap flash.
//
//   node qa/board/offeramt.mjs            DIST=<another dist> node qa/board/offeramt.mjs
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const DIST = resolve(ROOT, process.env.DIST || 'build/dist')
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' }
let failed = 0, total = 0
const ok = (c, m, x) => { total++; if (c) console.log('  PASS ' + m); else { failed++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + x : '')) } }

const server = createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html'
  p = p.replace(/^\/(game|board)\/[^/.]+\/?$/, '/$1.html')
  const read = q => { const f = join(DIST, q); if (!f.startsWith(DIST)) throw 0; return readFileSync(f) }
  let body, file = p; try { body = read(p) } catch { try { file = '/m/katomia' + p; body = read(file) } catch { res.writeHead(404); return res.end() } }
  res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' }); res.end(body)
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const BASE = `http://127.0.0.1:${server.address().port}`
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {})

const ME = 'p1:0.0.1001', THEM = 'p2:0.0.2002'
const STORE = 1234500000            // the demo fixture: 12.345 ℏ in 0.0.1001

// chain: what the stand-in mirror says 0.0.1001 holds, raw (tinybar)
async function open({ width = 390, height = 800, mobile = true } = {}) {
  const page = await browser.newPage({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile })
  const errs = []; page.on('pageerror', e => errs.push(e.message.slice(0, 160)))
  page.on('dialog', d => d.dismiss())
  const chain = { hbar: STORE, t456: 300000000, reads: 0 }   // 0.0.456: 250 in the store + 50 already offered in the demo
  await page.route(/mirrornode\.hedera\.com/, route => {
    const u = new URL(route.request().url())
    if (/^\/api\/v1\/accounts\/0\.0\.1001$/.test(u.pathname)) {
      chain.reads++
      return route.fulfill({ json: { account: '0.0.1001', balance: { balance: chain.hbar, tokens: [{ token_id: '0.0.456', balance: chain.t456 }] } } })
    }
    return route.fulfill({ json: { transactions: [], tokens: [], nfts: [], links: { next: null } } })
  })
  await page.route(/action=assets|\/hapi\/katomia\/assets/, route => route.fulfill({ json: { ok: true, assets: { HBAR: chain.hbar, '0.0.456': chain.t456 } } }))
  // record how the page fetched the mirror (the owner: refresh must really re-read, bypassing any cache)
  await page.addInitScript(() => {
    const f = window.fetch; window.__mirrorFetches = []
    window.fetch = (u, init) => { if (/mirrornode/.test(String(u))) window.__mirrorFetches.push({ u: String(u), cache: init?.cache || 'default' }); return f(u, init) }
  })
  await page.goto(`${BASE}/board.html?demo=1`, { waitUntil: 'networkidle' })
  await page.evaluate(() => {
    document.getElementById('preloader')?.remove(); document.getElementById('cookieNotice')?.remove()
    gameMeta.network = 'testnet'     // the chain checks run on testnet/mainnet only
    window.__sent = []; const s = socket.send.bind(socket); socket.send = m => { window.__sent.push(JSON.parse(m)); return s(m) }
  })
  await page.waitForTimeout(800)
  return { page, errs, chain }
}
const dropHbar = page => page.evaluate(([me, them]) => { boardExecuteDrop({ assetId: 'HBAR', fromAccountId: me, available: getAccountMap()[me].assets.HBAR }, getAccountMap()[them]) }, [ME, THEM])
const box = page => page.locator('#boardAmountModal')
const offerBtn = page => page.locator('#boardAmountModal .board-amount-btn', { hasText: /^Offer$/ })
const say = page => page.locator('[data-testid=amount-say]')
const myHbar = page => page.evaluate(me => getAccountMap()[me].assets.HBAR || 0, ME)
const hbarOffers = page => page.evaluate(me => Object.values(state.accounts).flatMap(a => (a.basket || []).filter(i => i.fromId === me && i.assetId === 'HBAR').map(i => i.amount)), ME)
const offersSent = page => page.evaluate(() => window.__sent.filter(m => m.type === 'game_offer').map(m => m.amount))

// the popup rule: every control in the box is what a tap at its centre lands on
async function controlsClear(page) {
  return page.evaluate(() => {
    const m = document.getElementById('boardAmountModal'); if (!m) return ['no box']
    const bad = []
    for (const el of m.querySelectorAll('input, button')) {
      const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue
      const x = r.left + r.width / 2, y = r.top + r.height / 2
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) { bad.push((el.textContent || el.className) + ' off screen'); continue }
      const hit = document.elementFromPoint(x, y)
      if (!(hit === el || el.contains(hit))) bad.push(`${(el.textContent || el.className).trim()} covered by ${hit?.className || hit?.tagName}`)
    }
    const s = m.querySelector('[data-testid=amount-say]'), row = m.querySelector('.board-amount-actions')
    if (s && !s.hidden && row) { const a = s.getBoundingClientRect(), b = row.getBoundingClientRect(); if (a.bottom > b.top + 0.5) bad.push('status line overlaps the buttons') }
    return bad
  })
}

console.log('1. Typed above the circle, still short on the chain: nothing goes in, the box says why')
{
  const { page, errs, chain } = await open()
  await dropHbar(page); await offerBtn(page).waitFor({ timeout: 5000 })
  await page.locator('.board-amount-input').fill('900')
  const before = await myHbar(page)
  await offerBtn(page).click()
  await page.waitForFunction(() => document.querySelector('[data-testid=amount-say]')?.dataset.tone === 'short', null, { timeout: 5000 })
  const text = await say(page).textContent()
  ok(chain.reads >= 1, 'the box read the chain first (the owner: "trigger a mirror node refresh first")', chain.reads)
  ok(/Katomia sees 12\.3\d ℏ in 0\.0\.1001/.test(text) && /You typed 900 ℏ/.test(text) && /Nothing was offered/.test(text) && /until the funds are there/.test(text),
    'plain words: what Katomia sees, what was typed, nothing offered, why', text)
  ok((await offersSent(page)).length === 0 && (await hbarOffers(page)).length === 0 && (await myHbar(page)) === before, 'no offer was sent — not the max, not anything', JSON.stringify(await offersSent(page)))
  ok(await box(page).isVisible() && (await page.locator('.board-amount-input').inputValue()) === '900', 'the box stays open with 900 still typed')
  ok(await page.locator('.board-amount-input').evaluate(e => e === document.activeElement), 'the cursor goes back to the amount')
  const clear = await controlsClear(page)
  ok(!clear.length, 'phone 390: every control in the box is clear, warning showing (elementFromPoint)', JSON.stringify(clear))
  const tap = await page.evaluate(() => [...document.querySelectorAll('#boardAmountModal button, #boardAmountModal input')].map(e => getComputedStyle(e).webkitTapHighlightColor).filter(c => c !== 'rgba(0, 0, 0, 0)'))
  ok(!tap.length, 'no tap flash on the box\'s buttons and inputs', JSON.stringify(tap))
  await page.locator('#boardAmountModal .board-amount-btn', { hasText: /^Cancel$/ }).click(); await page.waitForTimeout(300)
  ok(!(await box(page).count()) && (await myHbar(page)) === before && !(await offersSent(page)).length, 'Cancel changes nothing')
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()
}

console.log('2. The same at desktop width')
{
  const { page, errs } = await open({ width: 1280, height: 800, mobile: false })
  await dropHbar(page); await offerBtn(page).waitFor({ timeout: 5000 })
  await page.locator('.board-amount-input').fill('900'); await offerBtn(page).click()
  await page.waitForFunction(() => document.querySelector('[data-testid=amount-say]')?.dataset.tone === 'short', null, { timeout: 5000 })
  const clear = await controlsClear(page)
  ok(!clear.length, 'desktop 1280: every control in the box is clear, warning showing (elementFromPoint)', JSON.stringify(clear))
  ok(!(await offersSent(page)).length, 'nothing sent')
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()
}

console.log('3. The chain has the funds (a top-up the circle has not re-read): exactly the typed amount goes in')
{
  const { page, errs, chain } = await open()
  chain.hbar = 100000000000                    // 1000 ℏ on the chain, as on 16 Dec at 11:50:50
  await dropHbar(page); await offerBtn(page).waitFor({ timeout: 5000 })
  await page.locator('.board-amount-input').fill('900'); await offerBtn(page).click()
  await page.waitForFunction(() => /Waiting for this circle to catch up/.test(document.querySelector('[data-testid=amount-say]')?.textContent || ''), null, { timeout: 5000 })
  const waiting = await say(page).textContent()
  ok(/0\.0\.1001 has 1000 ℏ on the chain \(read from the chain at \d\d:\d\d:\d\d\)/.test(waiting) && /900 ℏ goes in/.test(waiting), 'it says what the chain has, when it read it, and what will go in', waiting)
  ok(await page.evaluate(() => window.__sent.some(m => m.type === 'game_addAccount' && m.label === '0.0.1001')), 'it asked the circle to re-read the account')
  ok(await offerBtn(page).isDisabled() && !(await offersSent(page)).length, 'Offer is held (no double send) and nothing is sent while the circle is behind')
  // the backend's re-read lands: the store becomes the chain's
  await page.waitForTimeout(1200)
  await page.evaluate(me => { state.accounts[me].assets.HBAR = 100000000000; render() }, ME)
  await page.waitForFunction(() => !document.getElementById('boardAmountModal'), null, { timeout: 5000 })
  await page.waitForTimeout(300)
  ok(JSON.stringify(await offersSent(page)) === '[90000000000]', 'one offer of exactly 900 ℏ (90000000000 tinybar) — what was typed', JSON.stringify(await offersSent(page)))
  ok((await hbarOffers(page)).includes(90000000000) && (await myHbar(page)) === 10000000000, 'the basket holds 900 ℏ, the store keeps 100 ℏ', String(await myHbar(page)))
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()
}

console.log('4. Within the store, All and the displayed maximum work as before')
{
  const { page, errs } = await open()
  await dropHbar(page); await offerBtn(page).waitFor({ timeout: 5000 })
  await page.locator('.board-amount-input').fill('5'); await offerBtn(page).click(); await page.waitForTimeout(400)
  ok(JSON.stringify(await offersSent(page)) === '[500000000]', '5 ℏ typed → 5 ℏ offered', JSON.stringify(await offersSent(page)))
  const left = await myHbar(page)
  await dropHbar(page); await offerBtn(page).waitFor({ timeout: 5000 })
  await page.locator('.board-amount-chip', { hasText: 'All' }).click(); await offerBtn(page).click(); await page.waitForTimeout(400)
  ok((await offersSent(page))[1] === left, 'All sends the exact store (BOARD-AMOUNTMAX1)', `${(await offersSent(page))[1]} vs ${left}`)
  await page.evaluate(me => { state.accounts[me].assets.HBAR = 660387826651; render() }, ME)   // 6603.87826651 ℏ
  await dropHbar(page); await offerBtn(page).waitFor({ timeout: 5000 })
  await page.locator('.board-amount-input').fill('6603.88'); await offerBtn(page).click(); await page.waitForTimeout(400)
  ok((await offersSent(page))[2] === 660387826651, 'the displayed maximum typed back ("6603.88") still means All — no false "too much"', String((await offersSent(page))[2]))
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()
}

console.log('5. The other routes never cap either')
{
  const { page, errs } = await open()
  // take: someone else's store
  const took = page.evaluate(() => boardAskAmount('HBAR', 42000000, 'take', { storeOf: 'p4:0.0.4004' }).then(v => (window.__took = v)))
  await page.locator('.board-amount-input').waitFor({ timeout: 5000 })
  await page.locator('.board-amount-input').fill('5'); await page.locator('#boardAmountModal .board-amount-btn', { hasText: /^Take$/ }).click(); await page.waitForTimeout(300)
  const t = await say(page).textContent()
  ok(/0\.42 ℏ is all their store shows/.test(t) && /Nothing was taken/.test(t) && await box(page).isVisible(), 'take above their store: nothing taken, the box says so', t)
  await page.locator('#boardAmountModal .board-amount-btn', { hasText: /^Cancel$/ }).click(); await took
  ok(await page.evaluate(() => window.__took) === null, 'Cancel resolves to nothing')
  // the asset card / game.php route
  const r = await page.evaluate(() => { modalAmountOverride = 900; const v = getTransferAmount('HBAR', 1234500000); modalAmountOverride = null; return v })
  await page.waitForTimeout(200)
  const note = await page.evaluate(() => document.body.innerText)
  ok(r === null && /you typed 900\. Nothing was offered/.test(note), 'getTransferAmount: above the store → null and a plain notice (it used to say nothing)', String(r))
  // the demo stand-in, like the backend, refuses an offer above the store
  const b0 = (await hbarOffers(page)).length
  await page.evaluate(([me, them]) => socket.send(JSON.stringify({ type: 'game_offer', gameId, fromId: me, toId: them, assetId: 'HBAR', amount: 90000000000 })), [ME, THEM])
  await page.waitForTimeout(300)
  ok((await hbarOffers(page)).length === b0 && (await myHbar(page)) === STORE, 'the demo stand-in refuses an over-store offer instead of capping it')
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()
}

console.log('6. ↻ refresh reads the chain itself, with no cache, and says when')
{
  const { page, errs, chain } = await open()
  chain.hbar = 100000000000
  const r = await page.evaluate(me => refreshAccountFromChain(me).then(x => ({ ok: x.ok, at: x.read?.at, behind: x.behind })), ME)
  ok(r.ok && r.at > 0, 'refresh returns the chain read and its time', JSON.stringify(r))
  ok(JSON.stringify(r.behind) === JSON.stringify([{ assetId: 'HBAR', chain: 100000000000, circle: STORE }]), 'it knows the circle is behind on HBAR', JSON.stringify(r.behind))
  const f = await page.evaluate(() => window.__mirrorFetches.filter(x => /accounts\/0\.0\.1001\?/.test(x.u)))
  ok(f.length >= 1 && f.every(x => x.cache === 'no-store'), 'the mirror is read from this browser with cache: no-store', JSON.stringify(f))
  await page.evaluate(me => boardPlayerModal('p1', me), ME); await page.waitForTimeout(400)
  const line = await page.locator('[data-testid=chain-read]').textContent().catch(() => '')
  ok(/^Last read from the chain \d\d:\d\d:\d\d/.test(line) && /catching up \(1000 ℏ on the chain\)$/.test(line), 'the card shows when it last read, and that the circle is catching up', line)
  // an offer in a basket is not "behind": the circle's store is the chain minus what it holds in baskets
  await page.evaluate(me => { state.accounts[me].assets.HBAR = 100000000000 - 30000000; state.accounts['p2:0.0.2002'].basket.push({ assetId: 'HBAR', amount: 30000000, fromId: me }) }, ME)
  ok(await page.evaluate(me => chainBehind(state.accounts[me], { HBAR: 100000000000 }, me).length === 0, ME), 'store + offered-out = chain counts as caught up (no false alarm)')
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()
}

await browser.close(); server.close()
console.log(`\n${total - failed}/${total} passed`)
process.exit(failed ? 1 : 0)
