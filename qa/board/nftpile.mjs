// qa/board/nftpile.mjs — B95-NFTPILE1 (owner, Monty B95, 2026-12-06): a big NFT store must never
// lock the page. On labs, 0.0.10987 (2,000+ serials, dozens of collections × 100) put every serial
// on the board after "Select all": the chips spilled everywhere, the page ground for minutes, and
// Done / None didn't take. Measured before the fix in this same sandbox: 2,000 serials took 4.8 s
// to paint, the page then ran at 0.5 frames a second, and "none" cost ~1.1 s per asset.
//
// Over the BUILT bundle and the demo fixture (?demo=1, no backend), like run.mjs:
//   1. 2,000 serials on my store paint fast, as one chip per collection, and the page keeps moving
//   2. a collection chip opens to its serials in NUMBER order, 8 at a time (12 at most on the
//      felt, then the card's list), and folds back
//   3. a store with hundreds of separate assets paints at most BOARD_STORE_CAP chips + "+N more"
//   4. the player card lists a collection as one row; opened, its serials run #1, #2, #3 … #10
//   5. "none" on 2,000 shown assets takes them all off and repaints the board a handful of times
//   R2 (owner, Monty B99): the collection is a stack of cards; its serials unroll out of it and
//   fly back in; hovering links them with faint lines; the stack can be moved; the Add account
//   list groups a collection into one row too
//   6. desktop: hover lines, and the stack slides like any arranged chip (and stays folded)
//   7. Add account: 2,000 serials list as one row per collection, opened in number order
//
//   node qa/board/nftpile.mjs      (PW_CHROME=<chromium> if the installed Playwright's own is missing)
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
  const read = q => { const f = join(DIST, q); if (!f.startsWith(DIST)) throw 0; return readFileSync(f) }
  let body, file = p; try { body = read(p) } catch { try { file = '/m/katomia' + p; body = read(file) } catch { res.writeHead(404); return res.end() } }
  res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' }); res.end(body)
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const BASE = `http://127.0.0.1:${server.address().port}`
const browser = await chromium.launch(process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME } : {})

const ME = 'p1:0.0.1001'
const COLS = 20, PER = 100   // 2,000 serials, the shape of 0.0.10987's wallet

async function open() {
  const page = await browser.newPage({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true })
  const errs = []; page.on('pageerror', e => errs.push(e.message.slice(0, 160)))
  await page.goto(`${BASE}/board.html?demo=1`, { waitUntil: 'networkidle' })
  await page.evaluate(() => { document.getElementById('preloader')?.remove(); document.getElementById('cookieNotice')?.remove() })
  await page.waitForTimeout(800)
  return { page, errs }
}
// serials go in in STRING order (#1, #10, #100, #11 …), the order a wallet listing hands them over
const pile = (page, acct = ME) => page.evaluate(({ acct, COLS, PER }) => {
  const a = state.accounts[acct], ids = []
  for (let c = 0; c < COLS; c++) for (let s = 1; s <= PER; s++) ids.push(`0.0.${4436000 + c}#${s}`)
  ids.sort().forEach(id => { a.assets[id] = 1 })
  return ids.length
}, { acct, COLS, PER })
const fps = page => page.evaluate(() => new Promise(res => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 1500) requestAnimationFrame(f); else res(n / 1.5) }; requestAnimationFrame(f) }))
const storeChips = (page, acct) => page.evaluate(acct => [...document.querySelectorAll(`.board-chip[data-owner-account="${acct}"]`)]
  .filter(c => !c.classList.contains('basket') && !c.classList.contains('board-ghost')).map(c => c.dataset.assetId), acct)

console.log('1. 2,000 serials on my store: one chip per collection, painted fast, page still moving')
{
  const { page, errs } = await open()
  const n = await pile(page)
  const ms = await page.evaluate(async () => { const t = performance.now(); await render(); return Math.round(performance.now() - t) })
  const chips = await storeChips(page, ME)
  const folds = chips.filter(id => id.endsWith('#*'))
  ok(n === COLS * PER, `fixture: ${n} serials in ${COLS} collections`)
  ok(ms < 1500, `the board paints in ${ms} ms (was 4,800 ms)`, ms)
  const capTxt = await page.locator(`.board-chip.board-fold--cap[data-owner-account="${ME}"]`).textContent().catch(() => '')
  ok(folds.length >= 4 && chips.every(id => !/#\d+$/.test(id)), `serials come one chip per collection (${folds.length} on screen)`, JSON.stringify(chips))
  ok(/^\+\d+ more$/.test(capTxt.trim()), `the rest wait behind "${capTxt.trim()}"`, capTxt)
  ok(chips.length <= 8, `my store paints ${chips.length} chips on a phone, not 2,000+`, chips.length)
  await page.waitForTimeout(500)
  const f = await fps(page)
  ok(f >= 15, `the page keeps moving after the paint: ${f.toFixed(0)} frames a second (was 0.5)`, f)
  ok(!errs.length, 'no page errors', JSON.stringify(errs))

  console.log('2. A collection chip opens to its serials in number order, 8 at a time, and folds back')
  const tok = folds[0].slice(0, -2)
  const sel = `.board-chip.board-fold[data-fold-token="${tok}"]`
  const look = await page.locator(sel).evaluate(el => ({ stack: el.classList.contains('board-fold--stack'), badge: el.querySelector('.board-fold-n')?.textContent,
    face: [...el.childNodes].filter(n => !n.classList?.contains('board-fold-n')).map(n => n.textContent).join('') }))
  ok(look.stack && look.badge === '100' && !/×/.test(look.face), `drawn as a stack of cards with "100" on its badge, no "×100" on its face ("${look.face}")`, JSON.stringify(look))
  // the unroll: on the first frame the serials sit on the stack; then the sim carries them out
  const unroll = await page.evaluate(async ({ sel, tok }) => {
    const centre = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] }
    const spread = () => { const st = document.querySelector(sel); if (!st) return null; const [sx, sy] = centre(st)
      const ks = [...document.querySelectorAll(`.board-chip[data-fold-of="${tok}"]`)]; return ks.length ? Math.round(ks.reduce((t, k) => { const [x, y] = centre(k); return t + Math.hypot(x - sx, y - sy) }, 0) / ks.length) : null }
    document.querySelector(sel).click()
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
    const first = spread()
    // R3: opening animates on the phone too: watch the serials grow out of the stack, then settle
    let grew = 0
    for (let f = 0; f < 30 && !grew; f++) {
      await new Promise(r => requestAnimationFrame(r))
      grew = [...document.querySelectorAll(`.board-chip[data-fold-of="${tok}"]`)].filter(k => { const cs = getComputedStyle(k); return cs.transform !== 'none' && parseFloat(cs.opacity) < 0.95 }).length
    }
    await new Promise(r => setTimeout(r, 1500))
    const still = [...document.querySelectorAll(`.board-chip[data-fold-of="${tok}"]`)].filter(k => getComputedStyle(k).transform !== 'none' || k.style.opacity).length
    const st = document.querySelector(sel), cs = getComputedStyle(st)
    return { first, later: spread(), grew, still, openLook: { badge: st.querySelector('.board-fold-n')?.textContent, shadow: cs.boxShadow, outline: cs.outlineStyle } }
  }, { sel, tok })
  ok(unroll.grew === 8 && unroll.still === 0, `opening animates (phone): ${unroll.grew} serials grow out of the stack, then come to rest`, JSON.stringify(unroll))
  ok(unroll.openLook.badge === '▴' && unroll.openLook.shadow === 'none' && unroll.openLook.outline === 'dashed', 'open, the stack is an emptied card: no cards behind it, a dashed edge, and ▴ to pack back up (not a thick black ring)', JSON.stringify(unroll.openLook))
  const spawned = await page.evaluate(tok => [..._boardSimBodies.values()].filter(b => b.unroll && b.el?.dataset.foldOf === tok).length, tok)
  ok(spawned === 8, `the 8 serials are born on the stack and carried out by the sim (${spawned}; on a packed phone wedge ${unroll.first}px → ${unroll.later}px)`, JSON.stringify(unroll))
  let shown = (await storeChips(page, ME)).filter(id => id.startsWith(tok + '#') && !id.endsWith('#*') && !id.endsWith('#more'))
  ok(JSON.stringify(shown) === JSON.stringify(Array.from({ length: 8 }, (_, i) => `${tok}#${i + 1}`)),
    'first 8 serials, #1 … #8 in number order (not #1, #10, #100, #11)', JSON.stringify(shown))
  ok(await page.locator(`.board-chip.board-fold--more[data-asset-id="${tok}#more"]`).count() === 1, 'a "+8 more" chip follows them')
  ok(await page.locator(sel).evaluate(el => el.classList.contains('board-fold--open')), 'the collection chip shows it is open')
  await page.locator(`.board-chip.board-fold--more[data-asset-id="${tok}#more"]`).dispatchEvent('click'); await page.waitForTimeout(300)
  shown = (await storeChips(page, ME)).filter(id => id.startsWith(tok + '#') && /#\d+$/.test(id))
  ok(shown.length === 12 && shown[8] === `${tok}#9` && shown[11] === `${tok}#12`, '"more" brings #9 … #12, the most the felt shows of one collection', JSON.stringify(shown.slice(6, 12)))
  const inList = await page.locator(`.board-chip.board-fold--more[data-asset-id="${tok}#more"]`).textContent()
  ok(/^\+88 in list$/.test(inList.trim()), `then "${inList.trim()}", which opens the card on this collection`, inList)
  const chipsOpen = await storeChips(page, ME)
  ok(chipsOpen.length <= 18, `with a collection open my store paints ${chipsOpen.length} chips`, chipsOpen.length)
  await page.locator(`.board-chip.board-fold--more[data-asset-id="${tok}#more"]`).dispatchEvent('click'); await page.waitForTimeout(300)
  const card = await page.evaluate(tok => { const g = document.querySelector(`#boardPlayerModal .board-playercard-group[data-token-id="${tok}"]`); return !!g && !g.querySelector('.board-playercard-groupbody').hidden }, tok)
  ok(card, 'the card opened with that collection open')
  await page.evaluate(() => document.getElementById('boardPlayerModal')?.remove())
  const flying = await page.evaluate(async sel => { document.querySelector(sel).click(); await new Promise(r => setTimeout(r, 60))
    return [...document.querySelectorAll('.board-chip[data-fold-of]')].filter(k => k.style.opacity === '0' && /translate/.test(k.style.transform)).length }, sel)
  ok(flying === 12, `folding: the ${flying} open serials fly back into the stack before the repaint`, flying)
  await page.waitForTimeout(500)
  shown = (await storeChips(page, ME)).filter(id => id.startsWith(tok + '#') && /#\d+$/.test(id))
  ok(shown.length === 0, 'tapping the collection chip again folds them back', shown.length)
  const deferred = await page.evaluate(({ ME, tok }) => {
    const a = state.accounts[ME]
    return { first: window.katomiaEnrichDefer(a, tok + '#1'), later: window.katomiaEnrichDefer(a, tok + '#57') }
  }, { ME, tok })
  ok(deferred.first === false && deferred.later === true, 'only the first serial of a folded collection is fetched (its picture is the chip\'s)', JSON.stringify(deferred))
  await page.close()
}

console.log('3. Hundreds of separate assets in one store: at most the cap, then "+N more"')
{
  const { page, errs } = await open()
  const other = 'p2:0.0.2002'
  await page.evaluate(acct => { const a = state.accounts[acct]; for (let i = 0; i < 300; i++) a.assets[`0.0.${7000000 + i}`] = 5 }, other)
  const ms = await page.evaluate(async () => { const t = performance.now(); await render(); return Math.round(performance.now() - t) })
  const chips = await storeChips(page, other)
  const cap = await page.locator(`.board-chip.board-fold--cap[data-owner-account="${other}"]`).textContent().catch(() => '')
  ok(chips.length <= 8, `their store paints ${chips.length} chips of 302`, chips.length)
  ok(/^\+\d+ more$/.test(cap.trim()) && Number(cap.match(/\d+/)[0]) + chips.length - 1 === 302, `the rest wait behind "${cap.trim()}"`, cap)
  ok(ms < 1500, `painted in ${ms} ms`, ms)
  await page.locator(`.board-chip.board-fold--cap[data-owner-account="${other}"]`).dispatchEvent('click'); await page.waitForTimeout(300)
  ok(await page.locator('#boardPlayerModal').count() === 1, '"+N more" opens the full list on the player card')
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()
}

console.log('4. The player card: one row per collection; opened, serials in number order')
{
  const { page, errs } = await open()
  await pile(page)
  await page.evaluate(() => render())
  const t0 = Date.now()
  await page.evaluate(ME => boardPlayerModal('p1', ME), ME)
  await page.waitForSelector('#boardPlayerModal .board-playercard-group')
  const openMs = Date.now() - t0
  const r = await page.evaluate(() => {
    const m = document.getElementById('boardPlayerModal')
    const groups = [...m.querySelectorAll('.board-playercard-group')]
    const vis = el => !!(el.offsetWidth || el.offsetHeight)
    return { groups: groups.length, visibleSerials: [...m.querySelectorAll('.board-playercard-groupbody .board-playercard-asset')].filter(vis).length,
      head: groups[0]?.querySelector('.board-playercard-grouplabel')?.textContent || '' }
  })
  ok(openMs < 3000, `the card opens in ${openMs} ms`, openMs)
  ok(r.groups === COLS, `${r.groups} collection rows`, r.groups)
  ok(r.visibleSerials === 0, 'collections start closed: no serial rows on screen', r.visibleSerials)
  ok(/· 100 NFTs/.test(r.head) && /100 of 100 shown/.test(r.head), `a collection row says what it holds: "${r.head}"`)
  await page.locator('#boardPlayerModal .board-playercard-grouplabel').first().click(); await page.waitForTimeout(200)
  const rows = await page.evaluate(() => {
    const g = document.querySelector('#boardPlayerModal .board-playercard-group')
    const vis = el => !!(el.offsetWidth || el.offsetHeight)
    const rs = [...g.querySelectorAll('.board-playercard-asset')].filter(vis).map(r => r.dataset.assetId.split('#')[1])
    return { rs, more: g.querySelector('.board-playercard-groupmore')?.textContent || '' }
  })
  ok(rows.rs.length === 50 && rows.rs.slice(0, 4).join() === '1,2,3,4' && rows.rs[28] === '29' && rows.rs[29] === '30', 'opened: 50 serials, #1 #2 #3 … #29 #30 (not #29, #3)', rows.rs.slice(0, 5).join() + ' … ' + rows.rs.slice(27, 31).join())
  ok(/more \(50 left\)/.test(rows.more), `"${rows.more}" for the rest`)

  console.log('5. "none" on 2,000 shown assets: all off the table, a handful of repaints, page responsive')
  // count real paints: render() calls the hold turns away paint nothing
  await page.evaluate(() => { window.__renders = 0; const r0 = renderBoard; window.renderBoard = renderBoard = function () { window.__renders++; return r0.apply(this, arguments) } })
  const t1 = Date.now()
  await page.locator('#boardPlayerModal .board-playercard-visbtns button', { hasText: /^none$/ }).click()
  const clickMs = Date.now() - t1
  const ping = await page.evaluate(() => new Promise(res => { const t = performance.now(); setTimeout(() => res(Math.round(performance.now() - t)), 0) }))
  await page.waitForFunction(ME => Object.keys(state.accounts[ME].assets).filter(id => id.includes('#')).length === 0, ME, { timeout: 20000 }).catch(() => {})
  await page.waitForTimeout(2000)
  const after = await page.evaluate(ME => ({ left: Object.keys(state.accounts[ME].assets).filter(id => id.includes('#')).length, renders: window.__renders,
    head: document.querySelector('#boardPlayerModal .board-playercard-grouplabel')?.textContent || '' }), ME)
  ok(clickMs < 1500 && ping < 500, `"none" answers at once (${clickMs} ms; the page answers in ${ping} ms)`, `${clickMs}/${ping}`)
  ok(after.left === 0, 'every serial came off the table', after.left)
  ok(after.renders <= 10, `the board repainted ${after.renders} times for 2,000 removals (was once per removal)`, after.renders)
  ok(/0 of 100 shown/.test(after.head), `the collection row follows: "${after.head}"`)
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()
}

console.log('6. Desktop: hovering a collection links its serials; the stack slides like an arranged chip')
{
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } })
  const errs = []; page.on('pageerror', e => errs.push(e.message.slice(0, 160)))
  await page.goto(`${BASE}/board.html?demo=1`, { waitUntil: 'networkidle' })
  await page.evaluate(() => { document.getElementById('preloader')?.remove(); document.getElementById('cookieNotice')?.remove(); boardSetView('board') })
  await page.waitForTimeout(800)
  await page.evaluate(({ ME }) => { const a = state.accounts[ME]; for (let c = 0; c < 3; c++) for (let s = 1; s <= 100; s++) a.assets[`0.0.${4436000 + c}#${s}`] = 1 }, { ME })
  await page.evaluate(() => render()); await page.waitForTimeout(2500)
  const tok = '0.0.4436000', sel = `.board-chip.board-fold[data-fold-token="${tok}"]`
  const where = await page.locator(sel).boundingBox()
  ok(where && where.x + where.width < 1400 && where.y + where.height < 900, 'the stack is on screen', JSON.stringify(where))
  const unroll = await page.evaluate(async ({ sel, tok }) => {
    const centre = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] }
    const spread = () => { const [sx, sy] = centre(document.querySelector(sel))
      const ks = [...document.querySelectorAll(`.board-chip[data-fold-of="${tok}"]`)]; return ks.length ? Math.round(ks.reduce((t, k) => { const [x, y] = centre(k); return t + Math.hypot(x - sx, y - sy) }, 0) / ks.length) : null }
    document.querySelector(sel).click()
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
    const first = spread()
    await new Promise(r => setTimeout(r, 2500))
    return { first, later: spread() }
  }, { sel, tok })
  // how far they spread depends on the room in the store band (a crowd may overlap, by design:
  // BOARD-CROWDFAIR1), so the check is that they are BORN on the stack, i.e. unroll from it
  const born = await page.evaluate(tok => [..._boardSimBodies.values()].filter(b => b.unroll && b.el?.dataset.foldOf === tok).length, tok)
  ok(born === 8 && unroll.first != null, `the serials unroll out of the stack (${born} born on it; ${unroll.first}px → ${unroll.later}px from it)`, JSON.stringify(unroll))
  const at = async el => { const b = await page.locator(el).first().boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2) }
  await at(sel); await page.waitForTimeout(200)
  const lines = await page.evaluate(() => document.querySelectorAll('#boardFoldLinks line').length)
  ok(lines === 8, `hovering the stack draws a faint line to each of its ${lines} open serials`, lines)
  await page.mouse.move(5, 5); await page.waitForTimeout(150)
  ok(!(await page.locator('#boardFoldLinks').count()), 'the lines go when the pointer leaves')
  await at(`.board-chip[data-fold-of="${tok}"]`); await page.waitForTimeout(200)
  ok(await page.evaluate(() => document.querySelectorAll('#boardFoldLinks line').length) === 8, 'hovering one of the serials links the whole collection too')
  await page.mouse.move(5, 5)
  // fold, then slide the stack by mouse: it moves, and the drag is not taken as a tap
  await page.evaluate(sel => document.querySelector(sel).click(), sel); await page.waitForTimeout(800)
  const b0 = await page.locator(sel).boundingBox()
  await page.mouse.move(b0.x + b0.width / 2, b0.y + b0.height / 2); await page.mouse.down()
  for (let i = 1; i <= 8; i++) { await page.mouse.move(b0.x + b0.width / 2 - 8 * i, b0.y + b0.height / 2 - 4 * i); await page.waitForTimeout(16) }
  await page.mouse.up(); await page.waitForTimeout(800)
  const b1 = await page.locator(sel).boundingBox()
  const open = await page.locator(sel).evaluate(el => el.classList.contains('board-fold--open'))
  ok(Math.hypot(b1.x - b0.x, b1.y - b0.y) > 20, `the stack slid ${Math.round(Math.hypot(b1.x - b0.x, b1.y - b0.y))}px with the mouse`, JSON.stringify({ b0, b1 }))
  ok(!open, 'and the drag did not open it')
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()
}

console.log('7. Add account: 2,000 serials list as one row per collection, opened in number order')
{
  const { page, errs } = await open()
  const t0 = Date.now()
  const r = await page.evaluate(({ COLS, PER }) => {
    const assets = { HBAR: 100000000 }
    for (let c = 0; c < COLS; c++) for (let s = 1; s <= PER; s++) assets[`0.0.${4436000 + c}#${s}`] = 1
    openAddAccountModal()
    addAcctList = Object.keys(assets).sort()   // string order, as a wallet hands them over
    addAcctSel = new Set()
    renderAddAcctAssets(assets)
    updateAddAcctJoinCount()
    const box = document.getElementById('addAcctAssets')
    return { groups: box.querySelectorAll('.addacct-group').length, rows: box.querySelectorAll('.addacct-row[data-asset-id]').length,
      head: box.querySelector('.addacct-grouphead')?.textContent || '' }
  }, { COLS, PER })
  ok(Date.now() - t0 < 3000, `the list draws in ${Date.now() - t0} ms`)
  ok(r.groups === COLS && r.rows === 1, `${r.groups} collection rows and ${r.rows} single row (HBAR), not 2,001 rows`, JSON.stringify(r))
  ok(/· 100 NFTs/.test(r.head) && /0 of 100 chosen/.test(r.head), `a collection row: "${r.head}"`)
  await page.evaluate(() => document.querySelector('#addAcctAssets .addacct-grouphead .addacct-rowname').click()); await page.waitForTimeout(200)
  const opened = await page.evaluate(() => { const g = document.querySelector('#addAcctAssets .addacct-group')
    return { serials: [...g.querySelectorAll('.addacct-row[data-asset-id]')].map(x => x.dataset.assetId.split('#')[1]), more: g.querySelector('.addacct-groupmore')?.textContent || '' } })
  ok(opened.serials.length === 50 && opened.serials.slice(0, 3).join() === '1,2,3' && opened.serials[28] === '29' && opened.serials[29] === '30', 'opened: 50 serials, #1 #2 #3 … #29 #30', opened.serials.slice(0, 4).join() + ' … ' + opened.serials.slice(27, 31).join())
  ok(/more \(50 left\)/.test(opened.more), `"${opened.more}"`)
  await page.evaluate(() => document.querySelector('#addAcctAssets .addacct-grouphead .kvis').click()); await page.waitForTimeout(150)
  const chose = await page.evaluate(() => ({ sel: addAcctSel.size, head: document.querySelector('#addAcctAssets .addacct-grouphead')?.textContent || '',
    rowsOn: [...document.querySelectorAll('#addAcctAssets .addacct-group .addacct-row[data-asset-id]')].filter(x => !x.classList.contains('addacct-row--off')).length,
    btn: document.getElementById('addAcctJoinLabel')?.textContent || '' }))
  ok(chose.sel === 100 && /100 of 100 chosen/.test(chose.head) && chose.rowsOn === 50, `the collection's eye chooses all 100 (${chose.sel}), and its open rows follow`, JSON.stringify(chose))
  ok(/100 assets/.test(chose.btn), `the button counts them: "${chose.btn}"`)
  ok(!errs.length, 'no page errors', JSON.stringify(errs))
  await page.close()
}

await browser.close(); server.close()
console.log(`\n${total - failed}/${total} passed` + (failed ? ` — ${failed} FAILED` : ' — a big store never locks the page'))
process.exit(failed ? 1 : 0)
