// qa/trade/trade-box.test.mjs — TRADE-BOX1 rung 1 (owner 2026-12-08, Monty B139).
//
//   node qa/trade/trade-box.test.mjs
//
// The simple trade view (/trade/<id>) answers "I give this, I want that, what would I get?" from the
// order book. These checks hold the two promises of rung 1:
//   1. THE NUMBERS ARE THE BOOK'S. Run against a real public view of t-fx-brlgbp (30 bot orders, read
//      8 Dec 2026), and against hand-made books for the cases a live snapshot rarely holds: an order
//      partly filled, a fill waiting for signatures, an expired order, an order for an account that
//      is not seated, an NFT, a three-line bundle.
//   2. THE PAGE IS LOOK ONLY. The script must not be able to place an order, open the game socket or
//      sign anything. Rung 2 will change that check on purpose; until then a slip fails here.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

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
eq([T.toRaw('0.05', 6), T.toRaw('1,000.5', 2), T.toRaw(' 2 ', 8)], [50000, 100050, 200000000], 'typed amounts become raw units')
eq([T.toRaw('abc', 6), T.toRaw('-1', 6), T.toRaw('', 6), T.toRaw('0', 6)], [0, 0, 0, 0], 'nonsense, negatives and nothing are zero')
eq([T.fmtAmount(6772, 6), T.fmtAmount(1040000950, 5), T.fmtAmount(100000000, 8)], ['0.006772', '10,400.0095', '1'], 'raw units become readable amounts, no padding zeros')
eq([T.roundDown1(0.0148), T.roundDown1(250), T.roundDown1(0)], [0.01, 200, 0], 'the opening amount is one figure, rounded down')
eq([T.plainNumber(1e-7, 8), T.plainNumber(0.002, 6), T.plainNumber(200, 6), T.plainNumber(0, 6)], ['0.0000001', '0.002', '200', ''], 'the box never shows an exponent')
ok(T.isFungibleId('HBAR') && T.isFungibleId('0.0.2340890') && !T.isFungibleId('0.0.3626892#26') && !T.isFungibleId('x'), 'HBAR and token ids are tradeable here; an NFT serial is not')

// ── 3. look only ────────────────────────────────────────────────────────────────────────────────
console.log('look only (rung 1)')
const code = fs.readFileSync(SRC, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1')   // comments may name what the code must not do
for (const word of ['WebSocket', 'socket.send', 'game_join', 'game_orderCreate', 'game_orderFill', 'game_addAccount', 'signOrder', 'signTx', 'txSave', 'addSig', "method: 'POST'", 'method: "POST"', 'method:"POST"'])
  ok(!code.includes(word), `the script never says ${word}`)
const page = fs.readFileSync(path.join(root, 'public_html/m/katomia/trade.php'), 'utf8')
ok(/id="tbCta" type="button" disabled/.test(page), 'Trade now is in the page and switched off')
for (const js of ['katomia-network.js', 'katomia-render-orders.js', 'katomia-auth.js', 'kwcScriptTag.php', 'kpay-embed.js'])
  ok(!page.includes(js), `the page does not load ${js}`)
ok(!/alert\(|confirm\(|prompt\(/.test(code), 'no blocking popups')
ok(!/innerHTML|insertAdjacentHTML|document\.write/.test(code), 'names and symbols from the network are written as text, never as markup')

console.log(`\ntrade box: ${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
