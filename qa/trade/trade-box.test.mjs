// qa/trade/trade-box.test.mjs — TRADE-BOX1 (owner 2026-12-08, Monty B139), rungs 1 and 2.
//
//   node qa/trade/trade-box.test.mjs
//
// The simple trade view (/trade/<id>) answers "I give this, I want that, what would I get?" from the
// order book, and since rung 2 its button places that trade. These checks hold three promises:
//   1. THE NUMBERS ARE THE BOOK'S. Run against a real public view of t-fx-brlgbp (30 bot orders, read
//      8 Dec 2026), and against hand-made books for the cases a live snapshot rarely holds: an order
//      partly filled, a fill waiting for signatures, an expired order, an order for an account that
//      is not seated, an NFT, a three-line bundle.
//   2. THE ORDER IS ONE THE MATCHER WILL MEET, AND NO MORE THAN WAS SHOWN. It gives at most the amount
//      typed, wants at least what the dearest offer reached would pay, and is signed in the live
//      format 049f1b69. The matcher's own crossing rule (backend katomiaMarket.js priceCrosses) is
//      re-stated here and every offer the quote reached must pass it.
//   3. LOOKING STAYS TRACELESS. The game socket and every message on it are reachable only from the
//      press of "Trade now". (qa/board/tradebox.mjs proves the same in a real browser.)
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import crypto from 'node:crypto'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const SRC = path.join(root, 'public_html/m/katomia/katomia-trade.js')
// the file is a browser script; under node it exports its maths and stops before touching the page
const T = createRequire(import.meta.url)(SRC)

let pass = 0, fail = 0
const ok = (c, name, extra = '') => { if (c) { pass++; console.log('  ok  ', name) } else { fail++; console.log('  FAIL', name, extra) } }
const eq = (a, b, name) => ok(JSON.stringify(a) === JSON.stringify(b), name, `got ${JSON.stringify(a)} want ${JSON.stringify(b)}`)

const KBRL = '0.0.2340890', KGBP = '0.0.2335968'

// ── 1. the real book ────────────────────────────────────────────────────────────────────────────
const real = JSON.parse(fs.readFileSync(path.join(here, 'fixtures/t-fx-brlgbp.2026-12-08.json'), 'utf8')).game
const allOrders = Object.values(real.players).flatMap(p => Object.entries(p.orders))
const firstExpiry = Math.min(...allOrders.map(([, o]) => o.expiresAt)), lastExpiry = Math.max(...allOrders.map(([, o]) => o.expiresAt))

console.log('real book (t-fx-brlgbp, 8 Dec 2026)')
const offers = T.restingOffers(real, firstExpiry - 1)
eq(offers.length, 30, 'all 30 live orders are read as offers')
eq(T.pairsIn(offers), [{ assets: [KGBP, KBRL], offers: 30 }], 'they are one pair, KGBP and KBRL')
ok(offers.every(o => o.give.raw > 0 && o.want.raw > 0 && Number.isInteger(o.give.raw) && Number.isInteger(o.want.raw)), 'every size is a positive whole number of raw units')
ok(offers.every(o => ['0.0.10363020', '0.0.10363021'].includes(o.accountId)), 'every offer belongs to one of the two seated bot accounts')
eq(T.restingOffers(real, lastExpiry + 1).length, 0, 'once every order has expired, nothing is on offer')
{
  const now = firstExpiry - 1
  for (const [pay, get, label] of [[KGBP, KBRL, 'giving KGBP for KBRL'], [KBRL, KGBP, 'giving KBRL for KGBP']]) {
    const side = offers.filter(o => o.give.asset === get && o.want.asset === pay)
    ok(side.length > 0, `${label}: the book has offers on that side`)
    const cheapest = side.reduce((a, b) => (b.price < a.price ? b : a))
    const q1 = T.quote(offers, pay, get, cheapest.want.raw)
    eq([q1.best.orderId, q1.getRaw, q1.unfilledRaw, q1.fills.length], [cheapest.orderId, cheapest.give.raw, 0, 1], `${label}: paying exactly what the cheapest offer wants gets exactly what it gives`)
    const depthPay = side.reduce((s, o) => s + o.want.raw, 0), depthGet = side.reduce((s, o) => s + o.give.raw, 0)
    const qAll = T.quote(offers, pay, get, depthPay)
    eq([qAll.getRaw, qAll.unfilledRaw, qAll.fills.length], [depthGet, 0, side.length], `${label}: paying for the whole side takes every offer and no more`)
    const qOver = T.quote(offers, pay, get, depthPay + 1000)
    eq([qOver.getRaw, qOver.unfilledRaw, qOver.depthGetRaw, qOver.depthPayRaw], [depthGet, 1000, depthGet, depthPay], `${label}: paying more than the book holds leaves the extra unfilled`)
    // a small amount gets a little less than the best rate would give, never more (rounded down)
    const half = Math.floor(cheapest.want.raw / 2), qh = T.quote(offers, pay, get, half)
    ok(qh.getRaw <= cheapest.give.raw * half / cheapest.want.raw && qh.getRaw >= cheapest.give.raw * half / cheapest.want.raw - 1, `${label}: half the cheapest offer gets half, rounded down`)
    void now
  }
}
eq(T.quote(offers, KGBP, '0.0.2341021', 1000).offers, 0, 'an asset nobody offers here gives no quote')
eq(T.quote(offers, KGBP, KBRL, 0).getRaw, 0, 'giving nothing gets nothing')

// ── 2. hand-made books ──────────────────────────────────────────────────────────────────────────
console.log('hand-made books')
const NOW = 2_000_000_000_000
const order = (acct, giveAsset, giveAmt, wantAsset, wantAmt, extra = {}) => ({
  bundle: [{ accountId: acct, asset: giveAsset, amount: -giveAmt }, { accountId: acct, asset: wantAsset, amount: wantAmt }],
  timeInForce: 'GTC', expiresAt: 0, ...extra })
const book = (orders, extra = {}) => ({
  network: 'testnet', config: { tradingMode: 'orderBook' },
  players: { p1: { name: 'Maker', orders } },
  accounts: { 'p1:0.0.5': { accountId: '0.0.5' }, 'p1:0.0.6': { accountId: '0.0.6' } },
  txPending: {}, ...extra })

{ // two makers at different prices: the cheaper one is taken first, then the next
  const g = book({ 7: order('0.0.5', 'HBAR', 100, KGBP, 50), 8: order('0.0.6', 'HBAR', 100, KGBP, 40) })
  const o = T.restingOffers(g, NOW), q = T.quote(o, KGBP, 'HBAR', 60)
  eq(q.fills.map(f => [f.orderId, f.payRaw, f.getRaw]), [['8', 40, 100], ['7', 20, 40]], 'cheapest first, then the remainder from the next')
  eq([q.getRaw, q.paidRaw, q.unfilledRaw], [140, 60, 0], 'the totals add up')
}
{ // the real fill shape from /trades (legs + maker/taker pair): a settled part comes off the size
  const settled = [{ fillId: 2885, txid: '0.0.1@1.1', orderId: '7', takerOrderId: '99', numerator: 1, denominator: 4, takerNumerator: 1, takerDenominator: 1,
    legs: [{ orderId: '7', numerator: 1, denominator: 4 }, { orderId: '99', numerator: 1, denominator: 1 }] }]
  const g = book({ 7: order('0.0.5', 'HBAR', 1000, KGBP, 400, { settled }) })
  const [o] = T.restingOffers(g, NOW)
  eq([o.give.raw, o.want.raw], [750, 300], 'a quarter settled: three quarters left on both lines')
  eq(T.usedRatio('7', { settled: [...settled, ...settled] }, {}), 0.25, 'the same settled fill listed twice counts once')
}
{ // a fill waiting for signatures is spoken for too (the order-book page subtracts it as well)
  const g = book({ 7: order('0.0.5', 'HBAR', 1000, KGBP, 400) },
    { txPending: { abc: { source: { fills: [{ fillId: 1, orderId: '7', takerOrderId: '50', numerator: 1, denominator: 2, takerNumerator: 1, takerDenominator: 1 }] } } } })
  const [o] = T.restingOffers(g, NOW)
  eq([o.give.raw, o.want.raw], [500, 200], 'half pending: half left')
  const full = book({ 7: order('0.0.5', 'HBAR', 1000, KGBP, 400) },
    { txPending: { abc: { source: { fills: [{ fillId: 1, legs: [{ orderId: '7', numerator: 1, denominator: 1 }] }] } } } })
  eq(T.restingOffers(full, NOW).length, 0, 'wholly pending: no longer on offer')
}
{ // what must never become a rate
  const g = book({
    1: order('0.0.5', 'HBAR', 100, KGBP, 50, { expiresAt: NOW - 1 }),                       // expired
    2: order('0.0.77', 'HBAR', 100, KGBP, 1),                                               // account not seated (ZOMBIE-MATCH1)
    3: order('0.0.5', '0.0.3626892#26', 1, KGBP, 50),                                       // an NFT
    4: { bundle: [{ accountId: '0.0.5', asset: 'HBAR', amount: -1 }, { accountId: '0.0.5', asset: KGBP, amount: 1 }, { accountId: '0.0.5', asset: KBRL, amount: 1 }] },   // three lines
    5: { bundle: [{ accountId: '0.0.5', asset: 'HBAR', amount: -1 }, { accountId: '0.0.6', asset: KGBP, amount: 1 }] },   // two accounts
    6: order('0.0.5', 'HBAR', 100, 'HBAR', 50),                                             // the same asset both ways
    7: { bundle: null }, 8: {},
    9: order('0.0.5', 'HBAR', 100, KGBP, 50, { expiresAt: NOW + 1 }),                       // the only good one
  })
  eq(T.restingOffers(g, NOW).map(o => o.orderId), ['9'], 'expired, unseated, NFT, three-line, two-account, same-asset and broken orders are all left out')
  eq(T.restingOffers({}, NOW), [], 'an empty answer is an empty book, not a crash')
  eq(T.restingOffers(null, NOW), [], 'no answer is an empty book, not a crash')
}
{ // several pairs on one testnet book, busiest first
  const g = book({ 1: order('0.0.5', 'HBAR', 1, KGBP, 1), 2: order('0.0.5', KBRL, 1, KGBP, 1), 3: order('0.0.6', KGBP, 1, KBRL, 1) })
  eq(T.pairsIn(T.restingOffers(g, NOW)), [{ assets: [KGBP, KBRL], offers: 2 }, { assets: [KGBP, 'HBAR'], offers: 1 }], 'pairs are listed busiest first, each with a stable asset order')
}

// ── numbers as a person reads them ──────────────────────────────────────────────────────────────
console.log('numbers')
eq(T.fmtRate(0.135446295544), '0.1354', 'a twelve-digit rate reads as four figures')
eq(T.fmtRate(7.3956683), '7.396', 'and so does the rate the other way')
eq([T.fmtRate(0), T.fmtRate(NaN), T.fmtRate(Infinity)], ['–', '–', '–'], 'no rate reads as a dash, never NaN')
// TRADE-BOX1 R2a: the limit shown beside "You get, about" is rounded DOWN, so it never reads better than the order's real limit
eq([T.fmtRateFloor(0.13549), T.fmtRateFloor(7.3956683), T.fmtRateFloor(0.1354)], ['0.1354', '7.395', '0.1354'], 'a limit rate is cut to four figures, never rounded up, and an exact one stays put')
eq([T.fmtRateFloor(1999.99), T.fmtRateFloor(0.000012349)], ['1,999', '0.00001234'], 'large and tiny limits are cut the same way')
eq([T.fmtRateFloor(0), T.fmtRateFloor(NaN), T.fmtRateFloor(-1)], ['–', '–', '–'], 'no limit reads as a dash')
for (const x of [0.135446295544, 7.3956683, 0.1354, 42, 0.0099999, 123456.789])
  ok(Number(T.fmtRateFloor(x).replace(/,/g, '')) <= x, `the limit shown for ${x} is never above it`)
eq([T.toRaw('0.05', 6), T.toRaw('1,000.5', 2), T.toRaw(' 2 ', 8)], [50000, 100050, 200000000], 'typed amounts become raw units')
eq([T.toRaw('abc', 6), T.toRaw('-1', 6), T.toRaw('', 6), T.toRaw('0', 6)], [0, 0, 0, 0], 'nonsense, negatives and nothing are zero')
eq([T.fmtAmount(6772, 6), T.fmtAmount(1040000950, 5), T.fmtAmount(100000000, 8)], ['0.006772', '10,400.0095', '1'], 'raw units become readable amounts, no padding zeros')
eq([T.roundDown1(0.0148), T.roundDown1(250), T.roundDown1(0)], [0.01, 200, 0], 'the opening amount is one figure, rounded down')
eq([T.plainNumber(1e-7, 8), T.plainNumber(0.002, 6), T.plainNumber(200, 6), T.plainNumber(0, 6)], ['0.0000001', '0.002', '200', ''], 'the box never shows an exponent')
ok(T.isFungibleId('HBAR') && T.isFungibleId('0.0.2340890') && !T.isFungibleId('0.0.3626892#26') && !T.isFungibleId('x'), 'HBAR and token ids are tradeable here; an NFT serial is not')

// ── 3. the order "Trade now" sends ──────────────────────────────────────────────────────────────
console.log('the order')
// the matcher's rule, re-stated without sides: a taker giving p for g meets a maker giving mg for mp
// when p/g >= mp/mg, i.e. p*mg >= mp*g, on the orders' ORIGINAL amounts (katomiaMarket.js priceCrosses)
const meets = (o, maker) => BigInt(-o.bundle[0].amount) * BigInt(maker.give.orig) >= BigInt(maker.want.orig) * BigInt(o.bundle[1].amount)
{
  const g = book({ 7: order('0.0.5', 'HBAR', 100, KGBP, 50), 8: order('0.0.6', 'HBAR', 100, KGBP, 40) })
  const o = T.restingOffers(g, NOW)
  const t = T.takerOrder(o, KGBP, 'HBAR', 60, '0.0.9')
  eq(t.bundle, [{ accountId: '0.0.9', asset: KGBP, amount: -60 }, { accountId: '0.0.9', asset: 'HBAR', amount: 120 }], 'gives what was typed, wants what the dearest maker reached would pay for it')
  eq([t.payRaw, t.wantRaw, t.estimateRaw, t.makers, t.worstOrderId], [60, 120, 140, 2, '7'], 'the estimate (140) is above the minimum asked (120): cheaper makers give more')
  // R2a: the line under "You get, about" quotes the order's own limit (120 for 60 = 2 per 1), which is the dearest maker's price
  eq([T.limitRate(t, 0, 0), T.limitRate(null, 0, 0), T.limitRate({ payRaw: 0, wantRaw: 5 }, 0, 0)], [2, 0, 0], 'the limit rate is what the order wants for each one it gives; no order, no limit')
  ok(T.limitRate(t, 0, 0) <= t.estimateRaw / t.payRaw && T.limitRate(t, 0, 0) <= 100 / 40, 'and it is never better than the estimate or the best offer')
  eq(T.limitRate(T.takerOrder(o, KGBP, 'HBAR', 60, ''), 8, 8), 2, 'with no wallet connected there is no account to leave out, and decimals cancel when both sides have the same')
  ok(o.every(m => meets(t, m)), 'both makers meet that order')
  const avg = { bundle: [{ amount: -60 }, { amount: 140 }] }
  ok(!meets(avg, o.find(m => m.orderId === '7')), 'an order priced at the average would NOT meet the dearer maker (why the worst price is used)')
  eq(T.takerOrder(o, KGBP, 'HBAR', 60, '0.0.5').bundle.map(l => l.amount), [-40, 100], 'my own resting offer is left out: only the other maker is priced, and only for what it can take (40 for 100)')
  eq(T.takerOrder(o, KGBP, 'HBAR', 1000, '0.0.9').payRaw, 90, 'never asks to give more than the book can take')
  eq([T.takerOrder(o, KGBP, 'HBAR', 0, '0.0.9'), T.takerOrder(o, 'HBAR', KBRL, 50, '0.0.9'), T.takerOrder([], KGBP, 'HBAR', 50, '0.0.9')], [null, null, null], 'no amount, no offers on that side, or an empty book: no order')
  eq(T.takerOrder(T.restingOffers(book({ 1: order('0.0.5', 'HBAR', 1, KGBP, 1000) }), NOW), KGBP, 'HBAR', 5, '0.0.9'), null, 'an amount too small to buy one unit makes no order')
}
{ // the real book, both ways, at three depths
  for (const [pay, get, label] of [[KGBP, KBRL, 'KGBP for KBRL'], [KBRL, KGBP, 'KBRL for KGBP']]) {
    const side = offers.filter(o => o.give.asset === get && o.want.asset === pay).sort((a, b) => a.price - b.price)
    for (const n of [1, 3, side.length]) {
      const amount = side.slice(0, n).reduce((s, o) => s + o.want.raw, 0)
      const t = T.takerOrder(offers, pay, get, amount, '0.0.4242')
      const reached = t ? side.filter(o => T.quote(offers, pay, get, amount).fills.some(f => f.orderId === o.orderId)) : []
      ok(t && reached.length === n && reached.every(m => meets(t, m)), `real book, ${label}, ${n} offer${n > 1 ? 's' : ''} deep: every offer reached meets the order`)
      ok(t && -t.bundle[0].amount === amount && t.bundle[1].amount > 0 && t.bundle[1].amount <= t.estimateRaw, `real book, ${label}, ${n} deep: gives exactly the amount, asks no more than the estimate`)
      ok(t && Number.isSafeInteger(t.bundle[0].amount) && Number.isSafeInteger(t.bundle[1].amount) && t.bundle[0].accountId === t.bundle[1].accountId, `real book, ${label}, ${n} deep: whole raw units, one account`)
    }
  }
}
// the signature: these fields, this order, this id
eq(crypto.createHash('sha256').update(JSON.stringify(T.SIG_FIELDS)).digest('hex').slice(0, 8), T.SIG_SPEC, 'the format id is the hash of the field list (049f1b69, the live order-book format)')
eq(JSON.stringify(T.sigPayload({ minFill: null, timeInForce: 'FOK', bundleHash: 'h', issuedAt: 5, clientOrderId: 'c', network: 'testnet', gameId: 'g', extra: 1 })),
  '{"specVersion":"049f1b69","gameId":"g","network":"testnet","clientOrderId":"c","issuedAt":5,"bundleHash":"h","timeInForce":"FOK","minFill":null}', 'what is signed: exactly these fields in exactly this order, nothing extra')
ok(JSON.stringify(T.sigPayload({ gameId: 'g' })).includes('"minFill":null'), 'a missing minimum is signed as null, never dropped (the backend rebuilds it as null)')

// following the order: a real settled trade of t-fx-brlgbp (GET /trades, 8 Dec 2026)
console.log('following a trade')
const trade = JSON.parse(fs.readFileSync(path.join(here, 'fixtures/trade.2026-12-08.json'), 'utf8'))
eq(T.myLegs(trade.pchbasis, '0.0.10363020'), { [KGBP]: -754, [KBRL]: 5620 }, 'the buyer gave 754 KGBP units and got 5620 KBRL units')
eq(T.myLegs(trade.pchbasis, '0.0.10363021'), { [KGBP]: 754, [KBRL]: -5620 }, 'and the seller the reverse')
eq(T.myLegs(trade.pchbasis, '0.0.1'), {}, 'an account that is not in the transaction has no legs')
eq(T.myLegs({ transfers: { hbarTransfers: [{ accountId: '0.0.5', amount: -7 }, { accountId: '0.0.5', amount: 2 }] } }, '0.0.5'), { HBAR: -5 }, 'HBAR legs are netted too')
{
  const mine = { bundle: [], clientOrderId: 'cid-1' }
  const pending = { txid: '0.0.4242@1796731697.669000000', validDurationSeconds: 60, source: { orders: { 900: mine, 7: { bundle: [] } } } }
  const st = { players: { p9: { orders: { 900: mine } }, p1: { orders: { 7: { clientOrderId: 'x' } } } }, tx: { pending: [pending, { txid: 'other', source: { orders: { 8: { clientOrderId: 'y' } } } }], recent: [{ txid: 'done', lifecycle: { status: 'SUCCESS' } }, { txid: 'bad', lifecycle: { status: 'FAILED' } }] } }
  eq(T.myOrderIn(st, 'p9', 'cid-1').orderId, '900', 'my order is found by its client id among my own orders')
  eq([T.myOrderIn(st, 'p1', 'cid-1'), T.myOrderIn(st, 'p9', 'nope'), T.myOrderIn(null, 'p9', 'cid-1')], [null, null, null], 'not under another player, not under another id, not in an empty state')
  eq(T.myPending(st, 'cid-1').map(t => t.txid), ['0.0.4242@1796731697.669000000'], 'the transaction that names my order is mine to sign; the other is not')
  eq([!!T.settledTx(st, 'done'), T.settledTx(st, 'bad'), T.settledTx(st, 'missing'), T.settledTx({}, 'done')], [true, null, null, null], 'settled means listed as SUCCESS; failed or absent does not')
  eq(T.txWindowEnd(pending), (1796731697 + 60) * 1000, 'the signing window ends at the start in the id plus the valid seconds')
  eq([T.txWindowEnd({ txid: 'x' }), T.txWindowEnd({ txid: '0.0.1@5.1' })], [null, null], 'an unreadable id or no window gives no deadline, never a wrong one')
}
eq([[...T.hexToBytes('0aFF')], T.hexToBytes(''), T.hexToBytes('abc'), T.hexToBytes('zz'), T.hexToBytes(undefined)], [[10, 255], null, null, null, null], 'hex to bytes, and nothing for bad hex')

// ── 4. looking stays traceless; trading is one press ────────────────────────────────────────────
console.log('looking stays traceless')
const code = fs.readFileSync(SRC, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1')   // comments may name what the code must not do
const count = re => (code.match(re) || []).length
eq(count(/new WebSocket\(/g), 1, 'the script opens a socket in exactly one place')
// NOONBELL1: and once more in tbSay, which a game skin calls only on a press (The Noon Bell's "Pin my ticket")
eq(count(/\bjoinCircle\(\)/g), 3, 'that place (joinCircle) is defined once and called twice: by trade() and by tbSay')
ok(/async function trade\(\)\{[\s\S]*?await joinCircle\(\)/.test(code), 'and one call is inside trade()')
ok(/root\.tbSay = async function\(text, toName\)\{\s*try \{ await joinCircle\(\) \}/.test(code), 'and the other opens tbSay, which only a skin\'s button press calls')
ok(!/tbSay\(/.test(code.replace(/root\.tbSay = async function/, '')), 'the trade page itself never calls tbSay: looking stays traceless')
eq(count(/\btrade\(\)/g), 2, 'trade() is defined once and called once')
ok(/function onCta\(\)\{[\s\S]*?\btrade\(\)\s*\}/.test(code), 'and the one call is the button press')
eq(count(/addEventListener\("click", onCta\)/g), 1, 'the press is wired to the Trade now button only')
for (const verb of ['game_join', 'game_addAccount', 'game_orderCreate'])
  eq(count(new RegExp('"' + verb + '"', 'g')), 1, `${verb} is sent from one place`)
eq((code.match(/method: "POST"/g) || []).length, 2, 'two POSTs only: the read-only balance preview and handing in the signature')
ok(/\/assets", \{ method: "POST"/.test(code) && /action=txSave", \{ method: "POST"/.test(code), 'and they are those two')
for (const word of ['game_orderFill', 'game_removeAccount', 'wantDelta', 'executeDeal', 'authenticate('])
  ok(!code.includes(word), `the script never says ${word}`)
// HAGGLE1 (owner 2026-12-11): one cancel, and only of this page's own resting offer (found by its clientOrderId)
eq(count(/"game_orderCancel"/g), 1, 'game_orderCancel is sent from one place')
ok(/const withdraw = \(\) => \{ const mine = myOrderIn\(K\.state, K\.me, clientOrderId\); if\(mine\) wsSend\(\{ type: "game_orderCancel", gameId: S\.id, orderId: mine\.orderId \}\) \}/.test(code),
  'and it withdraws only this page\'s own offer, by the clientOrderId it just sent')
const page = fs.readFileSync(path.join(root, 'public_html/m/katomia/trade.php'), 'utf8')
ok(/id="tbCta" type="button" disabled/.test(page), 'the button starts switched off until the script knows what it would do')
ok(/<span class="tb-limit" id="tbLimit" hidden><\/span>/.test(page) && page.indexOf('id="tbLimit"') > page.indexOf('You get, at least') && page.indexOf('id="tbLimit"') < page.indexOf('class="tb-rate"'), 'the limit line sits inside the "You get, at least" box and starts hidden')
// AT-LEAST1 (owner 2026-12-09): no "about"; the amount shown is the order's own minimum
ok(!/You get, about/.test(page), 'the page never says "You get, about"')
ok(/\$\("tbGetAmt"\)\.textContent = lim && lim\.wantRaw > 0 \? fmtAmount\(lim\.wantRaw, mg\.decimals\)/.test(code), 'the amount under "You get, at least" is the minimum the order asks for (wantRaw), not the estimate')
ok(!/tb-about|An estimate from the offers/.test(page), 'the old explanation at the foot of the page is gone')
ok(/takerOrder\(S\.offers, S\.pay, S\.get, payRaw, S\.account \|\| ""\)/.test(code) && /takerOrder\(S\.offers, pay, get, typedRaw, acct\)/.test(code), 'the limit line and "Trade now" both come from takerOrder on the same book')
for (const js of ['katomia-network.js', 'katomia-render-orders.js', 'katomia-modals.js', 'kpay-embed.js'])
  ok(!new RegExp('<script[^>]*' + js.replace(/\./g, '\\.')).test(page), `the page does not load ${js}`)
ok(/kwcScriptTag\.php[\s\S]*katomia-trade\.js/.test(page), 'the wallet connector is loaded before the trade script')
ok(!/alert\(|confirm\(|prompt\(/.test(code), 'no blocking popups')
ok(!/innerHTML|insertAdjacentHTML|document\.write/.test(code), 'names and symbols from the network are written as text, never as markup')
ok(/Nothing was placed\./.test(code) && /nothing moved|Nothing moved/.test(code), 'every way out says whether anything was placed or moved')

console.log('KEA-ORDERS1: which published order deal the other side signs under')
{
  const A = 'ab'.repeat(32), B = 'cd'.repeat(32), C = 'ef'.repeat(32), D = '12'.repeat(32)
  const orderDeal = (acct, side = 'ACCOUNT') => ({ v: 2, name: 'Vanilla order deal', constants: { ACCOUNT: acct }, transaction: { type: 'TransferTransaction', side } })
  const index = { deals: [
    { dealId: A, role: 'order', network: 'testnet', name: 'buy' },
    { dealId: B, role: 'order', network: 'mainnet', name: 'elsewhere' },
    { dealId: C, role: 'sale', network: 'testnet', name: 'a shop' },
    { dealId: D, role: 'order', network: 'testnet', name: 'no side' },
  ] }
  const bodies = { [A]: { dealId: A, deal: orderDeal('0.0.11804059') }, [B]: { dealId: B, deal: orderDeal('0.0.7') },
    [C]: { dealId: C, deal: orderDeal('0.0.8') }, [D]: { dealId: D, deal: { v: 2, constants: { ACCOUNT: '0.0.9' }, transaction: {} } } }
  const m = T.orderDealsByAccount(index, bodies, 'testnet')
  ok(JSON.stringify(Object.keys(m)) === '["0.0.11804059"]' && m['0.0.11804059'].dealId === A, 'an order deal on this network is found by the account its side names, and nothing else is', JSON.stringify(m))
  ok(Object.keys(T.orderDealsByAccount(index, { [A]: { dealId: B, deal: orderDeal('0.0.11804059') } }, 'testnet')).length === 0, 'a body that says it is another deal is not used')
  ok(Object.keys(T.orderDealsByAccount(index, { [A]: { dealId: A, deal: orderDeal('<img src=x>') } }, 'testnet')).length === 0, 'an account that is not 0.0.N is not used')
  ok(Object.keys(T.orderDealsByAccount(null, null, 'testnet')).length === 0 && Object.keys(T.orderDealsByAccount({ deals: [{ dealId: 'zz', role: 'order', network: 'testnet' }] }, {}, 'testnet')).length === 0, 'no catalogue, or a bad id, is simply nothing')
  const page = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/m/katomia/trade.php'), 'utf8')
  ok(/id="tbRcDealT"[^>]*\shidden/.test(page) && /id="tbRcDeal"[^>]*\shidden/.test(page), 'the receipt row for it is hidden until there is a deal to show')
}

// NET-RATE1: the rate a trade got, against the quote ("You get, at least" = the order's own minimum)
{
  eq(T.netRate(2000, 14792, 6, 6, 2000, 14792), { rate: 7.396, vs: 'as quoted' }, 'net rate: exactly the quoted minimum reads "as quoted"')
  ok(T.netRate(2000, 14900, 6, 6, 2000, 14792).vs === '0.7% better than quoted', 'net rate: more than the minimum reads "N% better than quoted"')
  ok(T.netRate(2000, 14600, 6, 6, 2000, 14792).vs === '1.3% worse than quoted', 'net rate: a worse figure is said plainly, never hidden')
  ok(T.netRate(0, 5, 6, 6, 1, 1) === null && T.netRate(5, 0, 6, 6, 1, 1) === null, 'net rate: nothing given or got, no rate')
  ok(T.netRate(2000, 14792, 6, 6, 0, 0).vs === '', 'net rate: no quote, no comparison')
}
// SETTLED-AGO1: how long ago, as the page says it elsewhere
{
  const now = Date.now()
  ok(T.ago(now) === 'just now' && T.ago(now + 3000) === 'just now', 'ago: now, or a clock a little ahead, is "just now"')
  ok(T.ago(now - 20000) === '20 s ago' && T.ago(now - 5 * 60000) === '5 min ago' && T.ago(now - 3 * 3600000) === '3 h ago', 'ago: seconds, then minutes, then hours')
}

// VIS-ORDERS1 (owner 2026-12-09): your orders still open on this book
{
  const now = 1_000_000
  const line = (a, asset, amount) => ({ accountId: a, asset, amount })
  const game = { players: {
    p1: { orders: { 10: { bundle: [line('0.0.1', 'A', -100), line('0.0.1', 'B', 50)], timeInForce: 'GTC', settled: [{ numerator: 1, denominator: 2 }] },
                    11: { bundle: [line('0.0.1', 'A', -100), line('0.0.1', 'B', 50)], timeInForce: 'IOC', settled: [{ numerator: 1, denominator: 1 }] },
                    12: { bundle: [line('0.0.1', 'A', -100), line('0.0.1', 'B', 50)], timeInForce: 'GTD', expiresAt: now - 1 } } },
    p2: { orders: { 20: { bundle: [line('0.0.2', 'B', -50), line('0.0.2', 'A', 100)], timeInForce: 'GTD', expiresAt: now + 1000 } } } } }
  const mine = T.myOpenOrders(game, ['0.0.1'], now)
  ok(mine.length === 1 && mine[0].orderId === '10' && mine[0].tif === 'GTC' && mine[0].filled === 0.5 && mine[0].give.raw === 100 && mine[0].want.raw === 50, 'open orders: mine, half filled, listed; settled and expired ones are not', JSON.stringify(mine))
  ok(T.myOpenOrders(game, ['0.0.3'], now).length === 0 && T.myOpenOrders(game, [], now).length === 0 && T.myOpenOrders(null, ['0.0.1'], now).length === 0, 'open orders: someone else\'s, no accounts, or no book: none')
  ok(T.myOpenOrders(game, ['0.0.1', '0.0.2'], now).map(o => o.orderId).join() === '20,10', 'open orders: several accounts, newest first')
}

// DEEPLINK1 (owner 2026-12-09): ?give=&amount= fill in the box, nothing more
{
  eq(T.deepLink('?give=KGBP&amount=0.006'), { give: 'KGBP', amount: '0.006' }, 'deep link: give and amount are read')
  ok(T.deepLink('') === null && T.deepLink('?pair=a|b') === null, 'deep link: none given, none read')
  ok(T.deepLink('?give=<script>&amount=1').give === '', 'deep link: a give that is not a symbol or id is dropped')
  ok(T.deepLinkAmount('0.006', 6) === '0.006' && T.deepLinkAmount('12', 6) === '12', 'deep link: a plain amount is kept')
  ok(['abc', '-1', '0', '1e5', '0.0000001', '', '1234567890123'].every(x => T.deepLinkAmount(x, 6) === ''), 'deep link: junk, zero, negative, exponents, too many places or absurd sizes are ignored')
}

// SETTLED-AGO2 (owner 2026-12-09): three plain bands, no counting
{
  const t0 = 1_000_000
  ok(T.settledWhen(t0, t0) === 'just now' && T.settledWhen(t0, t0 + 9000) === 'just now' && T.settledWhen(t0, t0 - 2000) === 'just now', 'settled: under 10 s (or a clock a little behind) is "just now"')
  ok(T.settledWhen(t0, t0 + 10000) === 'moments ago' && T.settledWhen(t0, t0 + 59000) === 'moments ago', 'settled: under a minute is "moments ago"')
  ok(T.settledWhen(t0, t0 + 60000) === '' && T.settledWhen(t0, t0 + 3600000) === '' && T.settledWhen(0, t0) === '', 'settled: after a minute, or unknown, nothing: plain "Settled"')
}

// TX-TIMING1: the consensus line, from the pool's own clock
{
  ok(T.consensusText({ submitToReceiptMs: 1234 }) === 'Consensus reached in 1.2 s', 'consensus: 1234 ms reads "Consensus reached in 1.2 s"')
  ok(T.consensusText({ submitToReceiptMs: 9400 }) === 'Consensus reached in 9.4 s', 'consensus: under 10 s still shows')
  ok(T.consensusText({ submitToReceiptMs: 10000 }) === '' && T.consensusText({ submitToReceiptMs: 0 }) === '' && T.consensusText({ submitToReceiptMs: -5 }) === '', 'consensus: 10 s or more, zero or negative shows nothing')
  ok(T.consensusText(null) === '' && T.consensusText({ submitToReceiptMs: null }) === '' && T.consensusText({}) === '', 'consensus: unknown shows nothing')
  const page = fs.readFileSync(path.join(here, '../../public_html/m/katomia/trade.php'), 'utf8')
  ok(/id="tbRcTime"[^>]*\shidden/.test(page), 'consensus: the line is hidden until there is a time to show')
  // RECEIPT-PERTX1 (owner 2026-12-10): every result card can be closed, and every part a copy fills is named
  ok(/<button class="tb-rc-x" type="button" data-rc="x" aria-label="Close this receipt"/.test(page), 'receipt cards: an × button, labelled for screen readers')
  ok(['head', 'gave', 'got', 'rateT', 'rate', 'with', 'dealT', 'deal', 'time', 'kpayT', 'kpay', 'tx'].every(n => page.includes('data-rc="' + n + '"')), 'receipt cards: every part the page fills is named, so a copy per transaction can be filled the same way')
}

// FEEDBACK-HARMONY1 (owner 2026-12-09): the feedback box set as the newer sites set it
{
  const page = fs.readFileSync(path.join(here, '../../public_html/m/katomia/trade.php'), 'utf8')
  const tag = (page.match(/<script src="<\?= htmlspecialchars\(\$hapi_widget_src[\s\S]*?<\/script>/) || [''])[0]
  ok(/data-mode="basic"/.test(tag) && /data-kinds="default"/.test(tag) && /data-fullscreen="phone"/.test(tag), 'feedback: basic (no Advanced), the four chips, full screen on a phone', tag)
  ok(!/data-advanced="1"/.test(tag), 'feedback: Advanced is not switched back on')
}

// TRADE-FOK1 (owner 2026-12-09): the order Trade now sends is FOK, in what is signed and in what is sent
// HAGGLE1: a game skin may ask for a resting offer (GTD); anything else is FOK, and the same tif is signed and sent
ok(/const tif = plan && plan\.timeInForce === "GTD" \? "GTD" : "FOK"/.test(code) && (code.match(/timeInForce: tif/g) || []).length === 2 && !/"IOC"/.test(code),
  'Trade now sends FOK (fill or kill), signed and sent, never IOC; only a game\'s offer may rest (GTD)')

// TRADE-OWNRATE1 (owner 2026-12-10, B174 9:42; KIX klab-2 #7540): your own worst rate
{
  const P = s => T.parseRate(s)
  ok(P('7.4') && P('7.4').n === 74n && P('7.4').k === 1 && P('0.1353') && P('0.1353').k === 4 && P(' 12 ') && P(' 12 ').n === 12n, 'own rate: a plain positive number reads as digits and places')
  ok(['', '0', '0.000', '-1', '7,4', '7.4.1', '1e3', 'abc', '.5', '5.', null, undefined].every(s => P(s) === null), 'own rate: anything else (zero, negative, commas, exponents, words) is no rate')
  const KG = '0.0.2335968', KB = '0.0.2340890'
  const base = { bundle: [{ accountId: '0.0.4242', asset: KG, amount: -2000 }, { accountId: '0.0.4242', asset: KB, amount: 14700 }], payRaw: 2000, wantRaw: 14700, estimateRaw: 14800, makers: 1, worstOrderId: '5' }
  const o = T.withOwnRate(base, '7.4', 6, 6)
  ok(o && o.payRaw === 2000 && o.bundle[0] === base.bundle[0] && o.wantRaw === 14800 && o.bundle[1].amount === 14800 && o.ownRate === '7.4',
    'own rate: the same give, wanting give × your rate (0.002 KGBP at 7.4 = 0.0148 KBRL)', o)
  ok(o && JSON.stringify(Object.keys(o.bundle[1])) === '["accountId","asset","amount"]' && o.bundle[1].asset === KB && base.bundle[1].amount === 14700, 'own rate: the want line keeps its shape (the signature covers it) and the book order is left untouched')
  const up = T.withOwnRate({ ...base, payRaw: 3, bundle: [{ ...base.bundle[0], amount: -3 }, base.bundle[1]] }, '7.39999', 6, 6)
  ok(up && up.wantRaw === 23, 'own rate: rounded UP (3 × 7.39999 = 22.19997 asks 23), so the order is never worse than the rate typed', up && up.wantRaw)
  let worse = 0
  for (let i = 1; i < 400; i++) {
    const pay = 997 * i + 13, r = (1 + (i * 7919) % 99991 / 1000).toFixed(3), x = T.withOwnRate({ ...base, payRaw: pay }, r, 6, 6)
    if (!x || x.wantRaw / pay < Number(r) - 1e-12 || (x.wantRaw - 1) / pay >= Number(r)) worse++
  }
  ok(worse === 0, 'own rate: across 399 amounts and rates the order asks the least whole amount that is at least give × rate', worse)
  const dec = T.withOwnRate({ ...base, payRaw: 100000000 }, '0.5', 8, 6)
  ok(dec && dec.wantRaw === 500000, 'own rate: decimals of each side counted (1 HBAR at 0.5 = 0.5 of a six-decimal token)', dec && dec.wantRaw)
  ok(T.withOwnRate(base, 'abc', 6, 6) === null && T.withOwnRate(null, '7.4', 6, 6) === null && T.withOwnRate({ ...base, payRaw: 1 }, '0.0000001', 6, 6) !== null, 'own rate: no rate or no order gives no order')
  const page = fs.readFileSync(path.join(root, 'public_html/m/katomia/trade.php'), 'utf8')
  ok(/<details class="tb-adv" id="tbAdv">/.test(page) && !/<details class="tb-adv" id="tbAdv" open/.test(page) && /id="tbAdvRate"/.test(page), 'own rate: it lives in a folded "Advanced" section, closed by default')
  const code = fs.readFileSync(SRC, 'utf8')
  ok(/function ownRateText\(\)\{\s*const d = \$\("tbAdv"\)[\s\S]{0,120}d && d\.open && parseRate\(v\)/.test(code), 'own rate: counted only while Advanced is open and holds a plain number')
}

// TRADE-NAV1 (owner 2026-12-10, J17: "make it the default page for order mode"): every way into an order book lands
// on /trade/<id>: the circle page's first-state check, the switcher's flip, and its old-address forward
{
  const net = fs.readFileSync(path.join(root, 'public_html/m/katomia/katomia-network.js'), 'utf8')
  const sw = fs.readFileSync(path.join(root, 'public_html/m/katomia/katomia-switcher.js'), 'utf8')
  ok(/tradingMode === "orderBook" && document\.getElementById\("boardRoot"\)[\s\S]{0,900}"\/trade\/" \+ encodeURIComponent\(gameMeta\.id \|\| gameId\)/.test(net), 'nav: a circle page that turns out to be an order book forwards to /trade/<id>')
  ok(/if\(isBook\(g\)\)\{[\s\S]{0,200}"\/trade\/" \+ encodeURIComponent\(id\)/.test(sw), 'nav: the switcher opens an order book at /trade/<id>')
  ok(/function checkBookPath\(\)[\s\S]{0,800}"\/trade\/" \+ encodeURIComponent\(H\)/.test(sw), 'nav: an old /board/<id> address of an order book forwards to /trade/<id>')
  ok(!/location\.(assign|replace)\([^)]*"\/game\/"/.test(sw + net), 'nav: nothing in them sends a page to /game/<id> any more (the full order book is a link from the trade page)')
  const hdr = fs.readFileSync(path.join(root, 'public_html/m/katomia/header.php'), 'utf8')
  ok(/\$katomiaPage !== 'create' && \$katomiaPage !== 'trade'\):[^\n]*\?>[\s\S]{0,2000}data-menu-newcircle/.test(hdr) && /\/circles\?markets=1">📊 Markets</.test(hdr), 'nav: on a trade page the menu has 📊 Markets and no New circle')
}

console.log(`\ntrade box: ${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
