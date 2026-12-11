// qa/board/tradebox.mjs — TRADE-BOX1 rung 2 (owner 2026-12-08, Monty B139): "Trade now", in a real browser.
//
//   node qa/board/tradebox.mjs          PW_CHROMIUM=/path/to/chromium node qa/board/tradebox.mjs
//
// The simple trade view (/trade/<id>) over the BUILT bundle (build/dist), served through the real
// route map (build/router.js). Nothing here touches the network or the live testnet:
//   - the Katomia API is answered by this file, from a REAL snapshot of t-fx-brlgbp (8 Dec 2026)
//     with its expiry times moved forward;
//   - the game socket is a stand-in that plays the backend's part and CHECKS what the page sends:
//     the order's shape, that the signature verifies exactly as backend katomiaOrderSig.js verifies
//     it (format 049f1b69), and that every offer the page counted on would meet the order;
//   - the wallet is a stand-in window.WC that records what it is asked to sign.
// It lives in qa/board to share that suite's Playwright (the katui workflow runs it as its own job, `tradebox`).
//
// What it holds:
//   1. looking leaves no trace: no game socket, nothing sent but reads, until Trade now is pressed;
//   2. Connect wallet → Trade now → sign → Settled, with a receipt read from the transaction;
//   3. nothing filled, a wallet that refuses, and an amount above the balance each end in plain
//      words that say whether anything moved, and never hand in a signature.
import { chromium } from 'playwright'
import { readFileSync, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import crypto from 'node:crypto'
import { route } from '../../build/router.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const DIST = resolve(ROOT, process.env.DIST || 'build/dist')
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' }
let failed = 0, total = 0
const ok = (c, m, x) => { total++; if (c) console.log('  PASS ' + m); else { failed++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')) } }

const ID = 'qa-trade', ME = '0.0.4242', KBRL = '0.0.2340890', KGBP = '0.0.2335968'
// TRADE-NAV1: the games list the switcher and the circles / Markets list read: this book, a second book, a circle
const GAMES = () => [
  { id: ID, network: 'testnet', config: { tradingMode: 'orderBook', network: 'testnet' }, profile: { name: 'BRL GBP (stand-in)' }, you: { accounts: 1 } },
  { id: 'qa-book2', network: 'testnet', config: { tradingMode: 'orderBook', network: 'testnet' }, profile: { name: 'Second book' }, you: { accounts: 1 } },
  { id: 'qa-circle', network: 'testnet', config: { tradingMode: 'proposal', network: 'testnet' }, profile: { name: 'A circle' }, you: { accounts: 1 } }]
const CHICK = '0.0.11834785', STALL = '0.0.11834784', KUSD = '0.0.2341021', HOUSE = '0.0.11820857'
const TOKENS = { [KUSD]: { decimals: '6', symbol: 'KUSD', name: 'KUSD' }, [KBRL]: { decimals: '6', symbol: 'KBRL', name: 'K-BRL-24' }, [KGBP]: { decimals: '6', symbol: 'KGBP', name: 'KGBP-24' }, [CHICK]: { decimals: '0', symbol: 'PCHICK', name: 'Purple Chickens (testnet)' } }

// the book: the real snapshot, renamed, with every order alive for the length of the run
function freshGame() {
  const g = JSON.parse(readFileSync(join(ROOT, 'qa/trade/fixtures/t-fx-brlgbp.2026-12-08.json'), 'utf8')).game
  g.id = ID
  for (const p of Object.values(g.players)) for (const o of Object.values(p.orders)) { o.expiresAt = Date.now() + 3600e3; o.issuedAt = Date.now() - 60e3 }
  return g
}

// ── one scenario's world: the API, the socket's backend part, and what the page did ─────────────
function world(scenario) {
  const w = { scenario, game: freshGame(), http: [], ws: [], sockets: 0, saved: [], checks: [], route: null, seq: 0, myOrders: {}, pending: [], recent: [] }
  w.balances = { HBAR: 5_000_000_000, [KGBP]: 5_000_000, [KBRL]: 9_000_000 }
  // VIS-ORDERS1: in 'mine', this account already has an order resting on the book (placed on the full order book)
  if (scenario === 'mine') w.game.players.p77 = { id: 'p77', name: 'me elsewhere', orders: { 999001: { bundle: [{ accountId: ME, asset: KGBP, amount: -1000 }, { accountId: ME, asset: KBRL, amount: 7400 }], timeInForce: 'GTC', expiresAt: null, issuedAt: Date.now() - 5000, settled: [{ numerator: 1, denominator: 4 }] }, 999000: { bundle: [{ accountId: ME, asset: KGBP, amount: -500 }, { accountId: ME, asset: KBRL, amount: 3700 }], timeInForce: 'IOC', settled: [{ numerator: 1, denominator: 1 }] } } }
  // HAGGLE-NFT1: the chicken stall rests two tickets: Purple Chicken #2 at 120 ℏ and #3 at 60 ℏ
  if (scenario === 'haggle-nft') {
    w.balances.HBAR = 50_000_000_000
    w.game.players.pchick = { id: 'pchick', name: '🟣 chicken stall · Haggle keeper', orders: {
      880002: { bundle: [{ accountId: STALL, asset: CHICK + '#2', amount: -1 }, { accountId: STALL, asset: 'HBAR', amount: 12_000_000_000 }], timeInForce: 'GTD', expiresAt: Date.now() + 3600e3, issuedAt: Date.now() - 1000 },
      880003: { bundle: [{ accountId: STALL, asset: CHICK + '#3', amount: -1 }, { accountId: STALL, asset: 'HBAR', amount: 6_000_000_000 }], timeInForce: 'GTD', expiresAt: Date.now() + 3600e3, issuedAt: Date.now() - 1000 } } }
    w.game.accounts = { ...w.game.accounts, ['pchick:' + STALL]: { id: 'pchick:' + STALL, accountId: STALL, label: STALL, playerId: 'pchick', assets: {}, basket: [], mode: 'shop' } }
  }
  // NOONBELL1: t-bell's book is empty between bells; the bell keeper sits there with the house stall's account
  if (scenario.startsWith('bell')) {
    w.game.players = { pbell: { id: 'pbell', name: '🔔 bell keeper', orders: {} } }
    w.game.accounts = { ['pbell:' + HOUSE]: { id: 'pbell:' + HOUSE, accountId: HOUSE, label: HOUSE, playerId: 'pbell', assets: {}, basket: [], mode: 'shop' } }
    w.balances = { HBAR: 5_000_000_000, [KUSD]: 50_000_000 }
    w.chat = []
  }
  w.state = () => ({
    players: { ...w.game.players, p9: { id: 'p9', name: 'anon', orders: w.myOrders } },
    accounts: w.seated ? { ...w.game.accounts, ['p9:' + ME]: { id: 'p9:' + ME, accountId: ME, label: ME, playerId: 'p9', assets: w.balances, basket: [], mode: 'shop' } } : w.game.accounts,
    tx: { pending: w.pending, recent: w.recent }, chat: w.chat || [] })
  w.push = () => w.route && w.route.send(JSON.stringify({ type: 'game_state', gameId: ID, seq: ++w.seq, myPlayerId: 'p9', spectator: false,
    meta: { id: ID, network: 'testnet', config: { tradingMode: 'orderBook', allowedPairs: [{ base: KBRL, quote: KGBP, label: 'KBRL/KGBP', baseDecimals: 6, quoteDecimals: 6 },
      // ORDERBOOK-DEFAULTS1: a pair that sorts first and has no orders, as HBAR did when the form opened on it (B161)
      ...(w.hbarPair ? [{ base: 'HBAR', quote: KGBP, label: 'HBAR/KGBP', baseDecimals: 8, quoteDecimals: 6 }] : []),
      // NOONBELL1: t-bell trades ℏ and KUSD, which the live socket lists among the network's pairs, as for t-order
      ...(scenario.startsWith('bell') ? [{ base: 'HBAR', quote: KUSD, label: 'HBAR/KUSD', baseDecimals: 8, quoteDecimals: 6 }] : [])],
 } }, state: w.state() }))
      // HAGGLE-NFT2: the NFT scenario keeps this list too, as the live socket sends the network's currency pairs for t-haggle

  // the backend's part on the socket
  w.onSocket = ws => {
    w.sockets++; w.route = ws
    ws.onMessage(raw => {
      let m; try { m = JSON.parse(raw) } catch { return }
      w.ws.push(m)
      if (m.type === 'game_join') return w.push()
      if (m.type === 'game_addAccount') { w.seated = true; return w.push() }
      // NOONBELL1: a ticket is one private chat line to the bell keeper; 'bell-noid' plays the backend's refusal for an
      // unverified player (CHAT-IDENTITY1)
      if (m.type === 'game_chat') {
        if (scenario === 'bell-noid') return w.route.send(JSON.stringify({ type: 'game_error', gameId: ID, messages: [{ type: 'error', code: 'chat-identity', message: '💬 Messaging is for verified players' }] }))
        w.chat.push({ id: w.chat.length + 1, ts: Date.now(), playerId: 'p9', playerName: 'anon', text: m.text, to: m.to || null })
        return w.push()
      }
      // HAGGLE1: the page withdraws its own resting offer once the keeper has answered
      if (m.type === 'game_orderCancel') { delete w.myOrders[m.orderId]; return w.push() }
      if (m.type !== 'game_orderCreate') return
      const o = m.order
      // 1. the signature, verified the way katomiaOrderSig.js does: rebuild the payload from the
      //    stored order and the game's own id and network, then Ed25519 over JSON.stringify of it
      const payload = { specVersion: o.intentSignature.spec, gameId: ID, network: 'testnet', clientOrderId: o.clientOrderId, issuedAt: o.issuedAt,
        bundleHash: crypto.createHash('sha256').update(JSON.stringify(o.bundle)).digest('hex'), timeInForce: o.timeInForce, minFill: o.minFill }
      let sigOk = false
      try {
        const key = crypto.createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: Buffer.from(o.intentSignature.pubkeyHex, 'hex').toString('base64url') }, format: 'jwk' })
        sigOk = crypto.verify(null, Buffer.from(JSON.stringify(payload)), key, Buffer.from(o.intentSignature.sig, 'base64'))
      } catch {}
      w.checks.push(['the order is signed by the intent key in format 049f1b69 and the signature verifies', sigOk && o.intentSignature.spec === '049f1b69' && o.intentSignature.alg === 'Ed25519'])
      // 2. the shape: two lines, one account, give then want, whole numbers, fill now or drop, no minimum
      const [give, want] = o.bundle
      // HAGGLE1: an offer rests (GTD) for the keeper; the stand-in keeper takes it, or answers with a new ticket
      if (o.timeInForce === 'GTD' && scenario.startsWith('haggle')) {
        w.offer = o
        w.myOrders = { 900: { ...o, createdAt: Date.now() } }
        w.push()
        const ticket = Object.entries(w.game.players).flatMap(([pid, p]) => Object.entries(p.orders).map(([id, mo]) => ({ id, pid, mo })))
          .map(x => ({ ...x, g: x.mo.bundle.find(l => l.amount < 0), wnt: x.mo.bundle.find(l => l.amount > 0) }))
          .filter(x => x.g.asset === want.asset && x.wnt.asset === give.asset)
          .sort((a, b) => a.wnt.amount / -a.g.amount - b.wnt.amount / -b.g.amount)[0]
        w.ticket = ticket
        if (scenario === 'haggle-counter') {   // a new ticket a little lower: the keeper's counter
          setTimeout(() => {
            const p = w.game.players[ticket.pid]
            delete p.orders[ticket.id]
            w.newPrice = Math.round(ticket.wnt.amount * 0.997)
            p.orders['777001'] = { ...ticket.mo, bundle: [ticket.g, { ...ticket.wnt, amount: w.newPrice }], issuedAt: Date.now(), expiresAt: Date.now() + 3600e3 }
            w.push()
          }, 400)
          return
        }
        // 'haggle-offer': the keeper takes the offer as it stands, at your price, for the whole lot. Like the real one
        // (HAGGLE6, B177) its fill-or-kill at your price shows on the book first, cheaper than the tag, then the deal
        const kp = w.game.players[ticket.pid]
        kp.orders['777002'] = { ...ticket.mo, bundle: [ticket.g, { ...ticket.wnt, amount: -give.amount }], timeInForce: 'FOK', expiresAt: null, issuedAt: Date.now() }
        w.push()
        setTimeout(() => { delete kp.orders['777002'] }, 400)
        const secs = Math.floor(Date.now() / 1000)
        w.paid = -give.amount; w.got = want.amount; w.maker = ticket.g.accountId
        w.tx = { txid: `${ME}@${secs}.000000001`, pch: 'c0ffee'.repeat(10) + 'c0ff', createdAt: Date.now(), validDurationSeconds: 60, lifecycle: { status: 'pending', isFinalStatus: false },
          pchbasis: { network: 'testnet', type: 'TransferTransaction', transfers: { hbarTransfers: [], nftTransfers: [], tokenTransfers: [
            { accountId: ME, tokenId: give.asset, amount: give.amount }, { accountId: w.maker, tokenId: give.asset, amount: -give.amount },
            { accountId: w.maker, tokenId: want.asset, amount: -want.amount }, { accountId: ME, tokenId: want.asset, amount: want.amount }] } },
          source: { fills: [{ fillId: 1, orderId: '900', takerOrderId: '777002', numerator: 1, denominator: 1, takerNumerator: 1, takerDenominator: 1 }],
            orders: { 900: w.myOrders[900] }, offers: [], context: { gameId: ID, network: 'testnet' } } }
        setTimeout(() => { w.pending = [w.tx]; w.push() }, 400)
        return
      }
      w.checks.push(['the order is a two-line swap for the connected account, fill or kill (FOK, TRADE-FOK1), with no minimum',
        o.bundle.length === 2 && give.accountId === ME && want.accountId === ME && give.amount < 0 && want.amount > 0 && Number.isInteger(give.amount) && Number.isInteger(want.amount)
        && JSON.stringify(Object.keys(give)) === '["accountId","asset","amount"]' && o.timeInForce === 'FOK' && o.minFill === null && o.expiresAt === null && o.matchConditions === null, o])
      // 3. the matcher's rule (katomiaMarket.js priceCrosses, on original amounts): the best maker on
      //    the other side must meet this order, or it could never fill
      const makers = Object.entries(w.game.players).flatMap(([pid, p]) => Object.entries(p.orders).map(([id, mo]) => ({ id, pid, mo })))
        .map(x => ({ ...x, g: x.mo.bundle.find(l => l.amount < 0), wnt: x.mo.bundle.find(l => l.amount > 0) }))
        .filter(x => x.g.asset === want.asset && x.wnt.asset === give.asset)
        .sort((a, b) => a.wnt.amount / -a.g.amount - b.wnt.amount / -b.g.amount)
      const best = makers[0]
      const meets = best && BigInt(-give.amount) * BigInt(-best.g.amount) >= BigInt(best.wnt.amount) * BigInt(want.amount)
      w.checks.push(['the best resting offer on the other side meets the order (the matcher would cross them)', !!meets])
      w.order = o
      // TRADE-OWNRATE1: as the matcher does, a fill-or-kill order the book cannot meet is cancelled, with no transaction
      if (!meets) { w.myOrders = { 900: { ...o, createdAt: Date.now() } }; w.push(); setTimeout(() => { w.myOrders = {}; w.push() }, 300); return }
      // the order rests for one state, as the backend broadcasts it before clearing
      w.myOrders = { 900: { ...o, createdAt: Date.now(), sigOk, sigSpec: o.intentSignature.spec } }
      w.push()
      if (scenario === 'nofill') { setTimeout(() => { w.myOrders = {}; w.push() }, 300); return }   // an FOK it cannot fill in full is cancelled: no transaction
      // a fill at the maker's price for the whole of the taker's give: the maker's bundle scaled, truncated
      const pay = -give.amount, get = Math.trunc(-best.g.amount * pay / best.wnt.amount)
      const secs = Math.floor(Date.now() / 1000)
      w.tx = { txid: `${ME}@${secs}.000000001`, pch: 'c0ffee'.repeat(10) + 'c0ff', createdAt: Date.now(), validDurationSeconds: scenario === 'shortwindow' ? 6 : 60, lifecycle: { status: 'pending', isFinalStatus: false },
        pchbasis: { network: 'testnet', type: 'TransferTransaction', transfers: { hbarTransfers: [], nftTransfers: [], tokenTransfers: [
          { accountId: ME, tokenId: give.asset, amount: -pay }, { accountId: best.g.accountId, tokenId: give.asset, amount: pay },
          { accountId: best.g.accountId, tokenId: want.asset, amount: -get }, { accountId: ME, tokenId: want.asset, amount: get }] } },
        source: { fills: [{ fillId: 1, orderId: best.id, takerOrderId: '900', numerator: pay, denominator: best.wnt.amount, takerNumerator: 1, takerDenominator: 1 }],
          orders: { [best.id]: best.mo, 900: w.myOrders[900] }, offers: [], context: { gameId: ID, network: 'testnet' } } }
      w.got = get; w.paid = pay; w.maker = best.g.accountId
      // RECEIPT-PERTX1: 'twotx' settles the same fill as two transactions, as the matcher does past nine parties
      if (scenario === 'twotx') {
        const p1 = Math.floor(pay / 2)
        w.parts = [[p1, Math.trunc(-best.g.amount * p1 / best.wnt.amount)], [pay - p1, Math.trunc(-best.g.amount * (pay - p1) / best.wnt.amount)]]
        w.txs = w.parts.map(([p, g], i) => ({ ...w.tx, txid: `${ME}@${secs}.00000000${i + 1}`, pch: w.tx.pch.slice(0, -1) + (i + 1),
          pchbasis: { network: 'testnet', type: 'TransferTransaction', transfers: { hbarTransfers: [], nftTransfers: [], tokenTransfers: [
            { accountId: ME, tokenId: give.asset, amount: -p }, { accountId: best.g.accountId, tokenId: give.asset, amount: p },
            { accountId: best.g.accountId, tokenId: want.asset, amount: -g }, { accountId: ME, tokenId: want.asset, amount: g }] } } }))
        setTimeout(() => { w.pending = w.txs.slice(); w.push() }, 300)
        return
      }
      setTimeout(() => { w.pending = [w.tx]; w.push() }, 300)
    })
  }
  // the signature handed in: the transaction settles (or, in 'expire', leaves pending and goes nowhere)
  w.onSave = body => {
    w.saved.push(body)
    // RECEIPT-KEEP2 (owner 2026-12-11, a phone): the socket is gone by the time the signature is handed in. Only the
    // pool can say it settled: at once ('dropsocket'), or once the test has reloaded the page ('reloadmid')
    if (scenario === 'dropsocket' || scenario === 'reloadmid') {
      try { w.route.close() } catch {}
      if (scenario === 'dropsocket') setTimeout(() => { w.poolFinal = true }, 1500)
      return
    }
    if (scenario === 'twotx') {   // each signature settles its own transaction
      const t = w.txs[w.saved.length - 1]
      setTimeout(() => { w.pending = w.pending.filter(x => x.txid !== t.txid); w.recent = [...w.recent, { ...t, lifecycle: { status: 'SUCCESS', isFinalStatus: true }, settledAt: Date.now() }]; w.push() }, 300)
      return
    }
    setTimeout(() => {
      w.pending = []
      if (scenario !== 'expire') w.recent = [{ ...w.tx, lifecycle: { status: 'SUCCESS', isFinalStatus: true }, settledAt: Date.now() }]
      w.push()
    }, 300)
  }
  return w
}

// ── the server: build/dist through the real route map; the API answered here ────────────────────
let W = null
const body = req => new Promise(r => { let b = ''; req.on('data', c => b += c); req.on('end', () => r(b)) })
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1')
  const json = (o, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)) }
  const file = p => { const f = join(DIST, p); if (!f.startsWith(DIST) || !existsSync(f) || statSync(f).isDirectory()) return false
    res.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream' }); res.end(readFileSync(f)); return true }
  // the wallet bundle and its deep-link helper are replaced by the stand-in window.WC (below)
  if (/\/vendor\/walletconnect\/|kwc-deeplink\.js/.test(url.pathname)) { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end('/* stand-in wallet in this test */') }
  // ORDERBOOK-DEFAULTS1: the full order book reads token details through hapi.php?action=enrich&productId=<net>;<token>
  // (katomia-enrich.js getTokenMeta); without them its BRL/GBP orders would not read as an FX market
  if (/\/hapi\.php$/.test(url.pathname) && url.searchParams.get('action') === 'enrich')
    return json({ token_class: TOKENS[String(url.searchParams.get('productId') || '').split(';')[1]] || {} })
  // KEA-ORDERS1: a stand-in deal catalogue with one order deal naming the maker's account. On the real site
  // the /deals/ pages are handed through to the deal pages (router handThrough); here they are answered here.
  const HOUSE_DEAL = 'ab'.repeat(32)
  if (url.pathname === '/deals/index.json' && W) return json({ deals: [{ dealId: HOUSE_DEAL, role: 'order', network: 'testnet', name: 'Vanilla order deal (stand-in)', file: HOUSE_DEAL + '.json' }] })
  if (url.pathname === '/deals/' + HOUSE_DEAL + '.json' && W) return json({ dealId: HOUSE_DEAL, role: 'order', network: 'testnet', v: 2,
    deal: { v: 2, name: 'Vanilla order deal (stand-in)', network: 'testnet', constants: { ACCOUNT: W.maker || '0.0.0' }, transaction: { type: 'TransferTransaction', side: 'ACCOUNT' } } })
  // NOONBELL1: the outside HBAR price the bell page reads (the backend's /fx, through /hapi)
  if (url.pathname === '/hapi/fx/' || url.pathname === '/hapi/fx') return json({ ok: true, rate: 0.0465, from: 'HBAR', to: 'USD', source: 'hedera' })
  const r = route(url)
  if (r && r.kind === 'alias') {
    const b = req.method === 'GET' ? '' : await body(req)
    W && W.http.push(req.method + ' ' + r.path + (url.searchParams.get('txid') ? ' txid' : ''))
    if (r.path === '/hapi/katomia/game/' + ID) return json({ ok: true, eligible: true, game: { ...W.game, txPending: {} } })
    if (r.path === '/hapi/katomia/game/' + ID + '/trades') return json({ ok: true, trades: W.trades || [] })
    if (r.path === '/hapi/katomia/enrich') return json({ token_class: TOKENS[url.searchParams.get('tokenId')] || {} })
    // TRADE-NAV1: the games list the switcher and the circles / Markets list read: this book, a second book, a circle
    if (r.path === '/hapi/katomia/games') return json({ ok: true, games: GAMES() })
    if (r.path === '/hapi/katomia/assets' && req.method === 'POST') return json({ ok: true, assets: W.balances })
    // TX-TIMING1: the pool's timing, as it returns it once a transaction has settled
    if (r.path === '/hapi/kpool/txRead') return json({ result: { hex2: '0a02abcd', timing: { lastSigAt: 1, submitAt: 1000, receiptAt: 2234, submitToReceiptMs: 1234, lastSigToSubmitMs: 999 },
      // RECEIPT-KEEP2: once final, the pool's record of the settled transaction as the mirror node has it: this account
      // pays the network fee (to a node and the fee account), which is not part of the trade
      ...(W.poolFinal && W.tx ? { isStatusFinal: true, mirrorStatus: 'SUCCESS', comboStatus: 'SUCCESS', mirror: { transactions: [{ result: 'SUCCESS',
        consensus_timestamp: Math.floor(Date.now() / 1000) + '.000000123', charged_tx_fee: 5000,
        transfers: [{ account: ME, amount: -5000 }, { account: '0.0.3', amount: 4000 }, { account: '0.0.98', amount: 1000 }],
        token_transfers: W.tx.pchbasis.transfers.tokenTransfers.map(t => ({ token_id: t.tokenId, account: t.accountId, amount: t.amount })) }] } } : {}) } })
    if (r.path === '/hapi/kpool/txSave' && req.method === 'POST') { W.onSave(JSON.parse(b)); return json({ ok: true }) }
    return json({ ok: false, error: 'not in this test' }, 404)
  }
  if (r && r.kind === 'asset' && file(r.path)) return
  if (r && r.kind === 'empty') { res.writeHead(204); return res.end() }
  if (!r && (file(url.pathname) || file('/m/katomia' + url.pathname))) return
  res.writeHead(404); res.end()
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const BASE = `http://127.0.0.1:${server.address().port}`
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {})

// the stand-in wallet: records what it is asked, signs unless told to refuse
const walletStub = ({ connected, refuse, hang }) => {
  const st = window.__wc = { calls: [], accounts: connected ? ['0.0.4242'] : [], net: 'mainnet', refuse, hang }
  const real = {
    ensureNetwork: async n => { if (n) st.net = n; return st.net },
    getAccounts: async () => st.accounts.slice(), getAccount: async () => st.accounts[st.accounts.length - 1] || null,
    getActiveAccount: () => st.accounts[st.accounts.length - 1] || null,
    connect: async () => { st.calls.push('connect'); st.accounts = ['0.0.4242']; return '0.0.4242' },
    setActiveAccount: id => { if (!st.accounts.includes(id)) throw new Error('not connected'); st.active = id },
    signTx: async ({ accountId, transactionBytes }) => {
      st.calls.push('signTx ' + accountId + ' ' + Array.from(transactionBytes).map(b => b.toString(16).padStart(2, '0')).join(''))
      if (st.refuse) throw new Error('User rejected')
      if (st.hang) return new Promise(() => {})   // a wallet on the wrong account or network: never answers (B160)
      return { signedTransactionHex: 'beef' + Array.from(transactionBytes).map(b => b.toString(16).padStart(2, '0')).join('') }
    }
  }
  // anything else the shared scripts ask of the wallet answers "nothing", quietly
  window.WC = new Proxy(real, { get: (t, k) => k in t ? t[k] : (typeof k === 'string' ? async () => null : undefined) })
}

async function open(scenario, wallet, qs = '') {
  W = world(scenario)
  const ctx = await browser.newContext({ viewport: { width: 400, height: 900 } })
  const page = await ctx.newPage()
  const errs = []; page.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 600)))
  await page.addInitScript(walletStub, wallet)
  await page.routeWebSocket(/\/ws$/, ws => W.onSocket(ws))   // wss://<alias>/ws, never reaching the real one
  await page.goto(`${BASE}/trade/${ID}${qs}`, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => !document.getElementById('tbForm').hidden && document.getElementById('tbCta').textContent, null, { timeout: 20000 })
  return { page, ctx, errs, w: W }
}
const ui = page => page.evaluate(() => ({ cta: tbCta.textContent, off: tbCta.disabled, hint: tbHint.textContent, said: !tbSaid.hidden ? tbSaid.textContent : (!tbReceipt.hidden ? tbRcHead.dataset.said || '' : ''), saidShown: !tbSaid.hidden, head: tbReceipt.hidden ? '' : tbRcHead.textContent, kind: tbSaid.dataset.kind || '',
  acct: tbAcctRow.hidden ? '' : tbAcct.value, bal: tbBal.textContent, pay: tbPayAmt.value, payAsset: tbPayAsset.textContent, getAsset: tbGetAsset.textContent,
  receipt: tbReceipt.hidden ? null : { gave: tbRcGave.textContent, got: tbRcGot.textContent, withWhom: tbRcWith.textContent, link: tbRcTx.hidden ? '' : ([...tbRcTx.querySelectorAll('a')].find(a => /hashscan\.io/.test(a.href)) || {}).href || '', kpay: tbRcKpay.hidden ? '' : ([...tbRcKpay.querySelectorAll('a')].find(a => /kpay\.uk/.test(a.href)) || {}).href || '', kpayText: tbRcKpay.hidden ? '' : tbRcKpay.textContent, kpayLabel: tbRcKpayT.hidden ? '' : tbRcKpayT.textContent, rate: tbRcRate.hidden ? '' : tbRcRate.textContent, rateLabel: tbRcRateT.hidden ? '' : tbRcRateT.textContent, txText: tbRcTx.hidden ? '' : tbRcTx.textContent, consensus: tbRcTime.hidden ? '' : tbRcTime.textContent,
    deal: tbRcDeal.hidden ? null : { text: tbRcDeal.textContent, href: (tbRcDeal.querySelector('a') || {}).href || '', label: tbRcDealT.hidden ? '' : tbRcDealT.textContent } },
  wc: window.__wc.calls.slice(), inputOff: tbPayAmt.disabled }))
const label = (page, re, ms = 20000) => page.waitForFunction(s => new RegExp(s).test(document.getElementById('tbCta').textContent), re.source, { timeout: ms })
const writes = w => w.http.filter(h => !h.startsWith('GET '))
// SHOT=<dir> saves pictures of the states a person would see, for a look by eye
const shot = async (page, name) => { if (!process.env.SHOT) return; await page.mouse.move(5, 5); await page.waitForTimeout(400); await page.screenshot({ path: join(process.env.SHOT, name + '.png'), fullPage: true }) }

// ── 1. looking leaves no trace ───────────────────────────────────────────────
console.log('1. looking leaves no trace')
{
  const { page, ctx, errs, w } = await open('fill', { connected: false })
  // long enough to see the book read a second time (a fixed sleep was flaky on a busy machine)
  for (let i = 0; i < 40 && w.http.filter(h => h === 'GET /hapi/katomia/game/' + ID).length < 2; i++) await page.waitForTimeout(500)
  const u = await ui(page)
  ok(u.cta === 'Connect wallet' && !u.off, 'with no wallet the button says Connect wallet', u)
  ok(w.sockets === 0 && w.ws.length === 0, 'no game socket was opened', { sockets: w.sockets })
  ok(writes(w).length === 0, 'nothing was sent but reads', writes(w))
  ok(w.http.filter(h => h === 'GET /hapi/katomia/game/' + ID).length >= 2, 'the book was read again while looking')
  ok(u.pay !== '' && u.payAsset && u.getAsset && !u.acct, 'the rate and amounts show without an account')
  // TRADE-BOX1 R2a (owner, Monty B140: "why does it say 'about'?"): the box names the worst rate the order would accept
  const limitLine = () => page.evaluate(() => ({ hidden: tbLimit.hidden, text: tbLimit.textContent, rate: tbRate.textContent, about: !!document.querySelector('.tb-about') }))
  const LIMIT = /^Never at a worse rate than 1 (\S+) = ([\d.,]+) (\S+)\. Anything that can't fill at that rate or better is dropped\.$/
  const num = s => Number(String(s).replace(/,/g, ''))
  const lim = await limitLine(), lm = LIMIT.exec(lim.text), hm = /^1 (\S+) = ([\d.,]+) (\S+)$/.exec(lim.rate)
  ok(!lim.hidden && lm && hm && lm[1] === hm[1] && lm[3] === hm[3] && lm[1] === u.payAsset && lm[3] === u.getAsset, 'under "You get, at least" the page names the worst rate the order would accept', lim)
  ok(lm && hm && num(lm[2]) > 0 && num(lm[2]) <= num(hm[2]), 'and that rate is never better than the headline rate', lim)
  ok(!lim.about, 'the old explanation at the foot of the page is gone')
  // AT-LEAST1 (owner 2026-12-09): "at least", and the amount is the line's own rate times what you give
  const least = await page.evaluate(() => ({ label: document.querySelector('#tbGetAmt').closest('.tb-leg').querySelector('.tb-lab').textContent, amt: tbGetAmt.textContent, pay: tbPayAmt.value }))
  ok(least.label === 'You get, at least', 'the box says "You get, at least", not "about"', least.label)
  ok(lm && num(least.amt) > 0 && num(least.amt) <= num(least.pay) * num(lm[2]) * 1.001 + 1e-6, 'and the amount is no more than what you give at the worst rate the order accepts', { least, rate: lm && lm[2] })
  await page.fill('#tbPayAmt', '')
  ok((await limitLine()).hidden, 'with no amount typed there is no order, so the line is hidden')

  console.log('2. connect, then trade, sign and settle')
  await page.click('#tbCta'); await label(page, /^Trade now$/)
  // the balance arrives a moment after the label changes: wait for it rather than race it
  await page.waitForFunction(() => document.getElementById('tbBal').textContent !== '', null, { timeout: 10000 })
  let v = await ui(page)
  ok(v.wc.includes('connect') && v.acct === ME, 'Connect wallet asked the wallet and shows the account', v)
  ok(/has 5 KGBP|has 9 KBRL/.test(v.bal), 'and what that account holds of the asset given', v.bal)
  ok(w.sockets === 0 && JSON.stringify(writes(w)) === '["POST /hapi/katomia/assets"]', 'connecting opened no game socket; the one POST is the read-only balance preview', writes(w))
  await shot(page, 'connected')
  const typed = v.payAsset === 'KGBP' ? '0.001' : '0.01'
  await page.fill('#tbPayAmt', typed)
  const shown = LIMIT.exec((await limitLine()).text)
  await page.click('#tbCta'); await label(page, /^Trade again$/, 30000)
  v = await ui(page)
  // both stand-in tokens have six decimals, so the order's limit is simply what it wants over what it gives
  ok(shown && w.order && num(shown[2]) <= w.order.bundle[1].amount / -w.order.bundle[0].amount + 1e-12, 'the rate shown before pressing was not better than the limit of the order that was sent', { shown: shown && shown[2], order: w.order && w.order.bundle })
  ok(w.sockets === 1, 'Trade now opened the game socket, once')
  ok(JSON.stringify(w.ws.map(m => m.type)) === '["game_join","game_addAccount","game_orderCreate"]', 'it joined, seated the account, and sent one order', w.ws.map(m => m.type))
  ok(w.ws[0].gameId === ID && typeof w.ws[0].playerToken === 'string' && w.ws[0].playerToken.length > 10 && !('wantDelta' in w.ws[0]), 'the join names this circle and asks for whole states')
  ok(w.ws[1].label === ME && w.ws[1].gameId === ID, 'the seat is for the connected account')
  for (const [name, pass, extra] of w.checks) ok(pass, name, extra)
  ok(-w.order.bundle[0].amount === Math.round(Number(typed) * 1e6), 'the order gives exactly the amount typed', w.order.bundle)
  ok(v.wc.some(c => c === 'signTx ' + ME + ' 0a02abcd'), 'the wallet was asked once, for the bytes the pool returned', v.wc)
  ok(w.saved.length === 1 && w.saved[0].network === 'testnet' && JSON.stringify(w.saved[0].response.signedTransaction) === JSON.stringify([0xbe, 0xef, 0x0a, 0x02, 0xab, 0xcd]), 'the signature was handed in once, as the wallet returned it', w.saved)
  ok(v.said === 'Settled.' && v.kind === 'good', 'the page says Settled', v)
  // RESULT-CARD1 (owner 2026-12-09): one card, its header the outcome, the details under it
  ok(v.head === '✓ Settled just now' && !v.saidShown, 'the result card\'s header says "✓ Settled just now", and there is no separate banner', { head: v.head, banner: v.saidShown })
  // NET-RATE1: the rate the trade got, against the quote (here the maker's price, so as quoted)
  ok(v.receipt && v.receipt.rateLabel === 'Net rate' && /^1 \S+ = [\d.,]+ \S+ \((as quoted|[\d.]+% better than quoted)\)$/.test(v.receipt.rate), 'the receipt gives the net rate and how it compares with the quote', v.receipt && v.receipt.rate)
  // SETTLED-AGO2: no ticking seconds; a few seconds on it still says "just now"
  await page.waitForTimeout(6000)
  const later = await page.evaluate(() => tbRcHead.textContent)
  ok(later === '✓ Settled just now', 'a few seconds on, the header still says "just now", with no seconds counting', later)
  const lead = await page.evaluate(() => (document.querySelector('.tb-fb-lead') || {}).textContent || '')
  ok(lead === 'How did we do?', 'a few words point to the feedback buttons', lead)
  const sym = id => TOKENS[id].symbol, amt = n => (n / 1e6).toLocaleString('en-GB', { maximumFractionDigits: 6 })
  ok(v.receipt && v.receipt.gave === `${amt(w.paid)} ${sym(w.order.bundle[0].asset)}` && v.receipt.got === `${amt(w.got)} ${sym(w.order.bundle[1].asset)}`, 'the receipt shows what the transaction moved, not the estimate', v.receipt)
  ok(v.receipt && v.receipt.withWhom === w.maker && v.receipt.link === 'https://hashscan.io/testnet/transaction/' + encodeURIComponent(w.tx.txid)
    && v.receipt.txText === w.tx.txid && v.receipt.kpayLabel === 'Receipt' && v.receipt.kpayText === 'KPay'
    && v.receipt.kpay === 'https://kpay.uk/tx/testnet/' + w.tx.txid.replace('@', '-').replace(/\.(\d+)$/, '-$1'), 'with whom; "Receipt: KPay" opens the kpay.uk receipt, and the transaction id under it opens HashScan (RECEIPT-ROW1)', v.receipt)
  // KEA-ORDERS1 (owner 2026-12-09, visibility): the receipt names the published deal the other side signs under
  await page.waitForFunction(() => !document.getElementById('tbRcDeal').hidden, null, { timeout: 10000 }).catch(() => {})
  v = await ui(page)
  ok(v.receipt && v.receipt.deal && v.receipt.deal.label === 'Their deal' && v.receipt.deal.text === `${w.maker} signs under deal abababab…`
    && v.receipt.deal.href.endsWith('/deal/?id=' + 'ab'.repeat(32)), "and the published deal the other side signs under, linked to the deal page", v.receipt)
  // TX-TIMING1 (owner 2026-12-09): how long consensus took, from the pool's own timing
  await page.waitForFunction(() => !document.getElementById('tbRcTime').hidden, null, { timeout: 10000 }).catch(() => {})
  v = await ui(page)
  ok(v.receipt && v.receipt.consensus === 'Consensus reached in 1.2 s', 'and how long consensus took, from the pool\'s timing (1234 ms)', v.receipt)
  ok(!v.inputOff && !v.off, 'the box is ready for another trade')
  // owner 2026-12-09: the full order book link only in nerd mode; 👍 and 💬 only, no 👎
  const look = await page.evaluate(() => ({ book: getComputedStyle(tbBook).display, kfb: [...document.querySelectorAll('.kfb-item .kfb-btn')].map(b => b.textContent),
    fresh: getComputedStyle(document.querySelector('.tb-fresh')).display, cardBorder: getComputedStyle(tradeBox).borderTopWidth, cardBg: getComputedStyle(tradeBox).backgroundColor }))
  // DECLUTTER1 (owner 2026-12-09): no outer card; the circle's last-trade line is for nerds
  ok(look.cardBorder === '0px' && /rgba\(0, 0, 0, 0\)|transparent/.test(look.cardBg), 'no outer card around the trade box', look)
  ok(look.fresh === 'none', 'the book-read / last-trade line is hidden outside nerd mode', look.fresh)
  ok(look.book === 'none', 'the full order book link is hidden outside nerd mode', look.book)
  ok(JSON.stringify(look.kfb) === JSON.stringify(['👍', '💬']), 'feedback offers 👍 and 💬, no 👎', look.kfb)
  const nerdBook = await page.evaluate(() => { localStorage.setItem('katomia.nerd.v1', '1'); loadNerdMode(); const d = getComputedStyle(tbBook).display; localStorage.removeItem('katomia.nerd.v1'); loadNerdMode(); return d })
  ok(nerdBook !== 'none', 'and shown in nerd mode', nerdBook)
  await shot(page, 'settled')
  // RECEIPT-PERTX1 (owner 2026-12-10): the card's × closes it, and no banner takes its place
  const x1 = await page.evaluate(() => ({ x: !!tbReceipt.querySelector('.tb-rc-x'), label: (tbReceipt.querySelector('.tb-rc-x') || {}).ariaLabel || (tbReceipt.querySelector('.tb-rc-x') || { getAttribute: () => '' }).getAttribute('aria-label') }))
  await page.click('#tbReceipt .tb-rc-x')
  const x2 = await page.evaluate(() => ({ card: !tbReceipt.hidden, banner: !tbSaid.hidden, cta: tbCta.textContent }))
  ok(x1.x && x1.label === 'Close this receipt' && !x2.card && !x2.banner, 'the result card has an × ("Close this receipt"); pressing it closes the card and nothing takes its place', { x1, x2 })
  ok(errs.length === 0, 'no page errors', errs)
  await ctx.close()
}

// ── 3. the ways it can end without a trade ───────────────────────────────────
console.log('3. nothing filled')
{
  const { page, ctx, errs, w } = await open('nofill', { connected: true })
  await label(page, /^Trade now$/)
  ok(w.sockets === 0, 'a wallet already connected is picked up without opening the game socket')
  await page.click('#tbCta'); await label(page, /^Try again$/, 30000)
  const v = await ui(page)
  ok(/^Nothing filled/.test(v.said) && /nothing moved/.test(v.said), 'it says nothing filled and nothing moved', v.said)
  await shot(page, 'nofill')
  ok(!v.wc.some(c => c.startsWith('signTx')) && w.saved.length === 0 && !v.receipt, 'the wallet was never asked and nothing was handed in')
  ok(errs.length === 0, 'no page errors', errs)
  await ctx.close()
}
console.log('4. the wallet refuses')
{
  const { page, ctx, errs, w } = await open('fill', { connected: true, refuse: true })
  await label(page, /^Trade now$/)
  await page.click('#tbCta'); await label(page, /^Try again$/, 30000)
  const v = await ui(page)
  ok(/did not sign, so nothing moved/.test(v.said), 'it says the wallet did not sign and nothing moved', v.said)
  ok(v.wc.some(c => c.startsWith('signTx')) && w.saved.length === 0 && !v.receipt, 'the wallet was asked, and no signature was handed in')
  ok(errs.length === 0, 'no page errors', errs)
  await ctx.close()
}
console.log('4b. the wallet never answers, and the signing window closes (SIGN-WINDOW1)')
{
  const { page, ctx, errs, w } = await open('shortwindow', { connected: true, hang: true })
  await label(page, /^Trade now$/)
  await page.click('#tbCta'); await label(page, /^Check your wallet$/, 30000)
  const hint = await page.evaluate(() => tbHint.textContent)
  ok(/ \d+ s left\.$/.test(hint), 'while the wallet is asked, it shows the seconds left to sign', hint)
  await label(page, /^Try again$/, 15000)
  const v = await ui(page)
  ok(v.said === 'The signing window closed before your wallet signed. Nothing moved.', 'when the window closes it stops waiting and says nothing moved', v.said)
  ok(v.wc.some(c => c.startsWith('signTx')) && w.saved.length === 0 && !v.receipt, 'the wallet was asked, and nothing was handed in')
  ok(!v.inputOff && !v.off, 'the box is ready to try again')
  ok(errs.length === 0, 'no page errors', errs)
  await ctx.close()
}
console.log('5. signed, but it does not settle')
{
  const { page, ctx, errs, w } = await open('expire', { connected: true })
  await label(page, /^Trade now$/)
  await page.click('#tbCta'); await label(page, /^Try again$/, 30000)
  const v = await ui(page)
  ok(/^You signed, but it did not settle/.test(v.said) && /Nothing moved/.test(v.said), 'it says it did not settle and nothing moved', v.said)
  ok(w.saved.length === 1 && !v.receipt, 'no receipt is shown for a trade that did not happen')
  ok(errs.length === 0, 'no page errors', errs)
  await ctx.close()
}
console.log('6. more than the account holds')
{
  const { page, ctx, errs, w } = await open('fill', { connected: true })
  await label(page, /^Trade now$/)
  await page.fill('#tbPayAmt', '50')
  await page.waitForFunction(() => document.getElementById('tbCta').disabled, null, { timeout: 10000 })
  const v = await ui(page)
  ok(v.off && /less than this amount/.test(v.hint), 'the button is off and says the account holds less', v.hint)
  ok(w.sockets === 0 && w.ws.length === 0, 'and nothing was opened or sent')
  ok(errs.length === 0, 'no page errors', errs)
  await ctx.close()
}

console.log('7. a deep link fills in the box, and only that (DEEPLINK1)')
{
  let { page, ctx } = await open('fill', { connected: false })
  await label(page, /^Connect wallet$/)
  const before = await ui(page)
  await ctx.close()
  ;({ page, ctx } = await open('fill', { connected: false }, `?give=${encodeURIComponent(before.getAsset)}&amount=0.003`))
  const errs = []; page.on('pageerror', e => errs.push(e.message))
  await label(page, /^Connect wallet$/)
  await page.waitForTimeout(1500)
  let v = await ui(page)
  ok(v.payAsset === before.getAsset && v.getAsset === before.payAsset, 'give=<symbol> turns the box round to give that token', { before: [before.payAsset, before.getAsset], now: [v.payAsset, v.getAsset] })
  ok(v.pay === '0.003', 'amount= fills in how much you give', v.pay)
  ok(W.sockets === 0 && !v.wc.some(c => c.startsWith('signTx') || c === 'connect'), 'and nothing else: no socket, no wallet asked, nothing placed', { sockets: W.sockets, wc: v.wc })
  await ctx.close()
  ;({ page, ctx } = await open('fill', { connected: false }, '?give=NOPE&amount=abc'))
  await label(page, /^Connect wallet$/)
  await page.waitForTimeout(1500)
  v = await ui(page)
  ok(v.payAsset === before.payAsset && v.pay === before.pay, 'a link it cannot read leaves the box as it would be', { pay: v.pay, before: before.pay })
  ok(errs.length === 0, 'no page errors', errs)
  await ctx.close()
}

console.log('8. your open orders on this book (VIS-ORDERS1)')
{
  let { page, ctx } = await open('fill', { connected: true })
  await label(page, /^Trade now$/)
  await page.waitForTimeout(800)
  let m = await page.evaluate(() => ({ shown: !tbMine.hidden, head: tbMineH.textContent, rows: tbMineList.children.length }))
  ok(m.shown && m.head === 'Your open orders on this book: none' && m.rows === 0, 'with a wallet connected and nothing resting, it says none', m)
  await ctx.close()
  ;({ page, ctx } = await open('mine', { connected: true }))
  const errs = []; page.on('pageerror', e => errs.push(e.message))
  await label(page, /^Trade now$/)
  await page.waitForTimeout(800)
  m = await page.evaluate(() => ({ head: tbMineH.textContent, rows: [...tbMineList.children].map(li => li.textContent), href: (tbMineList.querySelector('a') || {}).href || '' }))
  ok(m.head === 'Your open orders on this book' && m.rows.length === 1 && /^Gives 0\.001 \S+ · wants 0\.0074 \S+ · GTC · 25% filled · 0\.0\.4242 · order 999001 on the full order book$/.test(m.rows[0]), 'an order of yours resting on the book is listed: what it gives and wants, its type, how much is filled', m.rows)
  ok(m.href.endsWith('/game/' + ID), 'and it links to the full order book, where it can be cancelled', m.href)
  ok(!m.rows.some(r => /999000/.test(r)), 'a fully settled order is not listed as open', m.rows)
  ok(errs.length === 0, 'no page errors', errs)
  await ctx.close()
  ;({ page, ctx } = await open('mine', { connected: false }))
  await label(page, /^Connect wallet$/)
  m = await page.evaluate(() => ({ shown: !tbMine.hidden }))
  ok(!m.shown, 'with no wallet connected the section is not shown', m)
  await ctx.close()
}

console.log('9. a trade that settles in two transactions: one card each, each closable (RECEIPT-PERTX1)')
{
  const { page, ctx, errs, w } = await open('twotx', { connected: true })
  await label(page, /^Trade now$/)
  const v0 = await ui(page)
  await page.fill('#tbPayAmt', v0.payAsset === 'KGBP' ? '0.001' : '0.01')
  await page.click('#tbCta'); await label(page, /^Trade again$/, 40000)
  await page.waitForFunction(() => [...document.querySelectorAll('.tb-result')].filter(c => !c.hidden && c.querySelector('[data-rc="time"]:not([hidden])')).length === 2, null, { timeout: 15000 }).catch(() => {})
  const cards = () => page.evaluate(() => [...document.querySelectorAll('.tb-result')].map(c => ({ shown: !c.hidden, id: c.id || '',
    head: c.querySelector('[data-rc="head"]').textContent, gave: c.querySelector('[data-rc="gave"]').textContent, got: c.querySelector('[data-rc="got"]').textContent,
    tx: [...c.querySelectorAll('[data-rc="tx"] a')].map(a => a.textContent), kpay: [...c.querySelectorAll('[data-rc="kpay"] a')].map(a => a.textContent),
    time: c.querySelector('[data-rc="time"]').hidden ? '' : c.querySelector('[data-rc="time"]').textContent, x: !!c.querySelector('.tb-rc-x'),
    ids: c.querySelectorAll('[id]').length })))
  let cs = await cards()
  const sym = id => TOKENS[id].symbol, amt = n => (n / 1e6).toLocaleString('en-GB', { maximumFractionDigits: 6 })
  const give = w.order.bundle[0].asset, want = w.order.bundle[1].asset
  ok(w.saved.length === 2, 'the wallet signed both transactions, one prompt each', w.saved.length)
  ok(cs.length === 2 && cs.every(c => c.shown), 'two result cards, one per transaction', cs)
  ok(cs.length === 2 && cs[0].head === '✓ Settled just now · 1 of 2' && cs[1].head === '✓ Settled just now · 2 of 2', 'each header says which of the two it is', cs.map(c => c.head))
  ok(cs.length === 2 && cs.every((c, i) => c.gave === `${amt(w.parts[i][0])} ${sym(give)}` && c.got === `${amt(w.parts[i][1])} ${sym(want)}`), 'each card shows what its own transaction moved, not the sum', { cs, parts: w.parts })
  ok(cs.length === 2 && cs.every((c, i) => c.tx.length === 1 && c.tx[0] === w.txs[i].txid && JSON.stringify(c.kpay) === '["KPay"]'), 'each card names its own transaction id (HashScan) and its own KPay receipt', cs.map(c => [c.tx, c.kpay]))
  ok(cs.length === 2 && cs.every(c => c.time === 'Consensus reached in 1.2 s'), 'each card gives its own consensus time', cs.map(c => c.time))
  ok(cs.length === 2 && cs[0].id === 'tbReceipt' && cs[1].id === '' && cs[1].ids === 0, 'the copy carries no ids of its own, so the page\'s ids stay unique', cs.map(c => [c.id, c.ids]))
  ok(!(await ui(page)).saidShown, 'all of it settled, so there is no banner above the cards')
  await shot(page, 'twotx')
  await page.click('.tb-result[data-rc-copy] .tb-rc-x')
  cs = await cards()
  ok(cs.length === 2 && cs[0].shown && !cs[1].shown, 'the × on the second card closes that card only', cs.map(c => c.shown))
  await page.click('#tbReceipt .tb-rc-x')
  cs = await cards()
  ok(cs.every(c => !c.shown), 'and the first card\'s × closes the first', cs.map(c => c.shown))
  await page.waitForTimeout(5500)   // the 5 s header tick must not bring a closed card back
  cs = await cards()
  ok(cs.every(c => !c.shown), 'closed cards stay closed', cs.map(c => c.shown))
  ok(errs.length === 0, 'no page errors', errs)
  await ctx.close()
}

console.log('10. the full order book: ＋ New order opens on the market\'s pair at the market price (ORDERBOOK-DEFAULTS1)')
{
  // owner 2026-12-10 (B174 10:17; B161 8:01 the form opened on HBAR): the same stand-in book, on /game/<id>,
  // with an HBAR pair listed first in the form, so "the first in the list" would be the wrong one
  W = world('fill'); W.hbarPair = true
  const ctx = await browser.newContext({ viewport: { width: 400, height: 900 } })
  const page = await ctx.newPage()
  const errs = []; page.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 600)))
  page.on('dialog', d => d.dismiss().catch(() => {}))
  await page.addInitScript(walletStub, { connected: true })
  await page.routeWebSocket(/\/ws$/, ws => W.onSocket(ws))
  await page.goto(`${BASE}/game/${ID}`, { waitUntil: 'domcontentloaded' })
  const btn = await page.waitForSelector('.market-neworder-btn', { timeout: 20000 }).catch(() => null)
  ok(!!btn, 'the BRL/GBP market on the full order book has its ＋ New order button')
  // the book's own best bid and ask for KBRL/KGBP, in KGBP per KBRL (both six decimals, so raw ratios)
  const rows = Object.values(W.game.players).flatMap(p => Object.values(p.orders || {})).filter(o => o.bundle && o.bundle.length === 2)
  const rate = o => { const g = o.bundle.find(l => l.amount < 0), r = o.bundle.find(l => l.amount > 0); if (!g || !r) return null
    if (g.asset === KBRL && r.asset === KGBP) return { side: 'sell', rate: r.amount / -g.amount }
    if (g.asset === KGBP && r.asset === KBRL) return { side: 'buy', rate: -g.amount / r.amount }
    return null }
  const rs = rows.map(rate).filter(Boolean)
  const bid = Math.max(...rs.filter(x => x.side === 'buy').map(x => x.rate)), ask = Math.min(...rs.filter(x => x.side === 'sell').map(x => x.rate))
  const shown = n => String(parseFloat(Number(n).toPrecision(10)))
  if (btn) {
    await page.waitForTimeout(1500)   // the header is redrawn as the book's states arrive; click the one on screen
    await page.locator('.market-neworder-btn').first().click()
    await page.waitForFunction(() => !document.getElementById('createOrderModal').classList.contains('hidden'), null, { timeout: 5000 }).catch(() => {})
    const form = () => page.evaluate(() => ({ pair: createOrderPair.value, pairLabel: createOrderPair.selectedOptions[0] && createOrderPair.selectedOptions[0].textContent,
      side: (document.querySelector('[name="createOrderSide"]:checked') || {}).value, rate: createOrderRate.value, sent: false }))
    let f = await form()
    ok(f.pair === `${KBRL}/${KGBP}` && f.pairLabel === 'KBRL/KGBP', 'the form opens on this market\'s pair, not the first in the list', f)
    ok(f.side === 'sell' && f.rate === shown(bid), `a sell starts at the best bid (${shown(bid)} KGBP per KBRL), the price that trades now`, { f, bid })
    await page.click('[name="createOrderSide"][value="buy"]')
    f = await form()
    ok(f.side === 'buy' && f.rate === shown(ask), `switched to buy, it moves to the best ask (${shown(ask)})`, { f, ask })
    await page.fill('#createOrderRate', '0.1234')
    await page.click('[name="createOrderSide"][value="sell"]')
    f = await form()
    ok(f.side === 'sell' && f.rate === '0.1234', 'once a rate is typed, switching side leaves it alone', f)
    ok(!W.ws.some(m => m.type === 'game_orderCreate'), 'opening and editing the form sent nothing', W.ws.map(m => m.type))
    // ORDERBOOK-DEFAULTS1 R2 (owner 2026-12-10: "I wasn't experiencing … new orders landing on the market price"):
    // the Orders toolbar's round "+" opens the same way
    await page.evaluate(() => { document.getElementById('createOrderModal').classList.add('hidden'); document.getElementById('createOrderBtn').click() })
    await page.waitForFunction(() => !document.getElementById('createOrderModal').classList.contains('hidden'), null, { timeout: 5000 }).catch(() => {})
    f = await form()
    ok(f.pair === `${KBRL}/${KGBP}` && f.side === 'sell' && f.rate === shown(bid), 'the Orders toolbar\'s "+" opens on this market too, a sell at the best bid', { f, bid })
  }
  await shot(page, 'neworder')
  ok(errs.length === 0, 'no page errors', errs)
  await ctx.close()
}

console.log('11. a create-order deep link opens the form filled in, and sends nothing (ORDERBOOK-DEFAULTS1 part 2)')
{
  // owner 2026-12-10 (B174 10:52 "the create order deep link, yes")
  const openBook = async qs => {
    W = world('fill'); W.hbarPair = true
    const ctx = await browser.newContext({ viewport: { width: 400, height: 900 } })
    const page = await ctx.newPage()
    const errs = []; page.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 600)))
    page.on('dialog', d => d.dismiss().catch(() => {}))
    await page.addInitScript(walletStub, { connected: true })
    await page.routeWebSocket(/\/ws$/, ws => W.onSocket(ws))
    await page.goto(`${BASE}/game/${ID}${qs}`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.market-neworder-btn', { timeout: 20000 }).catch(() => {})
    await page.waitForTimeout(2500)
    const f = await page.evaluate(() => ({ open: !document.getElementById('createOrderModal').classList.contains('hidden'),
      pair: createOrderPair.selectedOptions[0] && createOrderPair.selectedOptions[0].textContent, side: (document.querySelector('[name="createOrderSide"]:checked') || {}).value,
      rate: createOrderRate.value, volume: createOrderVolume.value }))
    return { page, ctx, errs, f }
  }
  const rows = Object.values(freshGame().players).flatMap(p => Object.values(p.orders || {})).filter(o => o.bundle && o.bundle.length === 2)
  const ask = Math.min(...rows.map(o => { const g = o.bundle.find(l => l.amount < 0), r = o.bundle.find(l => l.amount > 0); return g && r && g.asset === KBRL && r.asset === KGBP ? r.amount / -g.amount : Infinity }))
  let b = await openBook('?pair=' + encodeURIComponent('KBRL/KGBP') + '&order=sell&rate=0.1353&volume=10')
  ok(b.f.open && b.f.pair === 'KBRL/KGBP' && b.f.side === 'sell' && b.f.rate === '0.1353' && b.f.volume === '10', 'the link opens the form on its pair with side, rate and volume filled in', b.f)
  ok(!W.ws.some(m => m.type === 'game_orderCreate'), 'and sends nothing', W.ws.map(m => m.type))
  ok(b.errs.length === 0, 'no page errors', b.errs)
  await b.ctx.close()
  b = await openBook('?order=buy')
  ok(b.f.open && b.f.pair === 'KBRL/KGBP' && b.f.side === 'buy' && b.f.rate === String(parseFloat(ask.toPrecision(10))) && b.f.volume === '', 'with only ?order=buy, the one market\'s form opens as a buy at the best ask, volume left to you', { f: b.f, ask })
  await b.ctx.close()
  b = await openBook('?pair=' + encodeURIComponent('KBRL/KGBP') + '&order=sell&rate=0.13x')
  ok(!b.f.open, 'a link with a mistyped number opens nothing, rather than a form with a number nobody meant', b.f)
  await b.ctx.close()
  b = await openBook('?pair=' + encodeURIComponent('KBRL/KGBP') + '&order=swap')
  ok(!b.f.open, 'an order that is neither buy nor sell opens nothing', b.f)
  await b.ctx.close()
}

console.log('12. your own worst rate, under Advanced (TRADE-OWNRATE1)')
{
  // owner 2026-12-10 (B174 9:42 "own rate, yes, one step at a time")
  const adv = page => page.evaluate(() => ({ open: tbAdv.open, get: tbGetAmt.textContent, limit: tbLimit.textContent, ph: tbAdvRate.placeholder, note: tbAdvNote.textContent, pay: tbPayAmt.value }))
  const numOf = s => Number(String(s).replace(/,/g, ''))
  let { page, ctx, errs, w } = await open('fill', { connected: true })
  await label(page, /^Trade now$/)
  const before = await adv(page)
  ok(!before.open, 'Advanced starts folded', before)
  await page.click('#tbAdv summary')
  let a = await adv(page)
  ok(a.open && a.get === before.get && a.limit === before.limit && /^[\d.]+$/.test(a.ph), 'opened and left empty, nothing changes: same amount, same line; the field shows the book\'s rate as a hint', { before, a })
  await page.fill('#tbAdvRate', '7,4')
  a = await adv(page)
  ok(a.get === before.get && /plain number/.test(a.note), 'a rate that is not a plain number is not used, and the note says how to write one', a)
  // a better rate than the book can meet: nothing fills, and the wallet is never asked
  const better = (numOf(a.ph) * 1.5).toFixed(4)
  await page.fill('#tbAdvRate', better)
  a = await adv(page)
  ok(a.limit === `Your rate: never worse than 1 KGBP = ${better} KBRL. If the book can't fill all of it at that rate or better, nothing fills.` || a.limit === `Your rate: never worse than 1 KBRL = ${better} KGBP. If the book can't fill all of it at that rate or better, nothing fills.`, 'the line under the amount names your rate', a.limit)
  ok(numOf(a.get) > numOf(before.get) * 1.4, 'and "You get, at least" follows it', { before: before.get, now: a.get })
  await shot(page, 'ownrate')
  await page.click('#tbCta'); await label(page, /^Try again$/, 30000)
  let v = await ui(page)
  const want = o => o && o.bundle[1].amount, give = o => o && -o.bundle[0].amount
  const ceilAt = (g, r) => { const [i, f = ''] = r.split('.'); const n = BigInt(i + f), d = 10n ** BigInt(f.length); return Number((BigInt(g) * n + d - 1n) / d) }
  ok(w.order && w.order.timeInForce === 'FOK' && want(w.order) === ceilAt(give(w.order), better), 'the order sent wants give × your rate, rounded up, and is still fill or kill', { order: w.order && w.order.bundle, better })
  ok(/^Nothing filled at your rate: the book can't fill all of it at [\d.]+ or better\. Nothing moved\.$/.test(v.said) && !v.wc.some(c => c.startsWith('signTx')), 'the book could not meet it: the page says so, and the wallet was never asked', { said: v.said, wc: v.wc })
  ok(errs.length === 0, 'no page errors', errs)
  await ctx.close()
  // a little worse than the book: it trades, and the order asks exactly give × your rate
  ;({ page, ctx, errs, w } = await open('fill', { connected: true }))
  await label(page, /^Trade now$/)
  await page.click('#tbAdv summary')
  a = await adv(page)
  const worse = (numOf(a.ph) * 0.95).toFixed(4)
  await page.fill('#tbAdvRate', worse)
  await page.click('#tbCta'); await label(page, /^Trade again$/, 30000)
  v = await ui(page)
  ok(want(w.order) === ceilAt(give(w.order), worse) && v.head === '✓ Settled just now', 'a rate a little worse than the book trades, and the order asked give × your rate', { order: w.order && w.order.bundle, worse, head: v.head })
  await page.click('#tbFlip')
  a = await adv(page)
  ok(a.open && (await page.evaluate(() => tbAdvRate.value)) === '', 'flipping the direction clears your rate (it meant the other way round)', a)
  ok(errs.length === 0, 'no page errors', errs)
  await ctx.close()
}

console.log('13. the trade page wears the circle header: the switcher pill, no wordmark, a Markets menu (TRADE-NAV1)')
{
  // owner 2026-12-10 (J17): "/trade is the default for order mode … get rid of the Katomia logo … the drop down …
  // make the hamburger menu context aware … replace the circles item with the equivalent, but just showing trades"
  let { page, ctx, errs } = await open('fill', { connected: false })
  await page.waitForFunction(() => !document.getElementById('boardAudience').hidden, null, { timeout: 10000 }).catch(() => {})
  const head = await page.evaluate(() => {
    const items = [...document.querySelectorAll('#appMenu a.app-menu-item')]
    return { h2: getComputedStyle(document.querySelector('.app-banner h2')).display, menuBtn: !!document.getElementById('appMenuBtn'),
      pill: boardAudience.hidden ? '' : boardAudience.textContent.replace(/\s+/g, ' ').trim(),
      newCircle: !!document.querySelector('#appMenu [data-menu-newcircle]'),
      markets: items.filter(a => /\/circles\?markets=1$/.test(a.getAttribute('href'))).map(a => a.textContent.trim()),
      circles: items.some(a => /\/circles$/.test(a.getAttribute('href'))) }
  })
  ok(head.h2 === 'none' && head.menuBtn, 'no Katomia wordmark in the banner; the ☰ stays', head)
  // TRADE-NAV2 (owner 2026-12-10): the network is named once, by the pill; the pair title stands alone
  const badges = await page.evaluate(() => [...document.querySelectorAll('.tb-wrap *')].filter(e => e.children.length === 0 && /^(TESTNET|MAINNET|PLAYNET)$/i.test(e.textContent.trim()) && e.offsetParent).length)
  ok(badges === 0 && /TESTNET/.test(head.pill), 'the network is named once, by the pill: no badge beside the pair', { badges, pill: head.pill })
  ok(head.pill === `TESTNET ${ID}▾`, 'the pill names the network and this space, with the drop-down caret', head.pill)
  ok(!head.newCircle && !head.circles && JSON.stringify(head.markets) === '["📊 Markets"]', 'the menu: no New circle, no Circles; 📊 Markets in their place', head)
  await shot(page, 'tradenav')
  // GAMES-MENU1 (owner 2026-12-10): the three drafted games sit in the ☰ under 🎲 Games; one not built yet says so
  await page.click('#appMenuBtn')
  await page.click('[data-menu-group="games"] > .app-menu-grouphead')
  const games = await page.evaluate(() => ({ rows: [...document.querySelectorAll('[data-menu-game]')].map(b => b.textContent.trim()),
    built: [...document.querySelectorAll('[data-menu-gamelink]')].map(a => [a.textContent.trim(), a.getAttribute('href')]),
    note: (document.querySelector('[data-menu-gamenote="noon-bell"]:not([hidden])') || {}).textContent || '', menuOpen: !document.getElementById('appMenu').classList.contains('hidden') }))
  // HANDSHAKE1 (owner 2026-12-11): Handshake is built, so its row is a link to it; the other two stay placeholders
  // HAGGLE1: Haggle is built too. NOONBELL1: and The Noon Bell, so no placeholder is left
  ok(JSON.stringify(games.built) === '[["🎡 Handshake","/trade/t-order?play=handshake"],["🤝 Haggle","/trade/t-haggle?play=haggle"],["🐔 Haggle a chicken","/trade/t-haggle?play=haggle&nft=0.0.11834785"],["🔔 The Noon Bell","/trade/t-bell?play=bell"]]' && JSON.stringify(games.rows) === '[]' && games.menuOpen,
    'the ☰ has 🎲 Games: 🎡 Handshake, 🤝 Haggle, 🐔 Haggle a chicken and 🔔 The Noon Bell (NOONBELL1) open their games; no placeholder is left', games)
  await shot(page, 'games-menu')
  await page.click('#appMenuBtn')
  await page.click('#boardAudience')
  await page.waitForSelector('#knavSheet:not([hidden]) .knav-row', { timeout: 10000 }).catch(() => {})
  const rows = await page.evaluate(() => [...document.querySelectorAll('#knavSheet .knav-row')].map(b => b.dataset.id))
  ok(rows.includes('qa-book2') && rows.includes('qa-circle'), 'tapping it drops down your tables, as inside a circle', rows)
  const foot = await page.evaluate(() => { const a = document.querySelector('#knavSheet .knav-foot a'); return a ? { path: new URL(a.href).pathname + new URL(a.href).search, text: a.textContent } : {} })
  ok(foot.path === '/circles?markets=1' && foot.text === 'All markets ›', 'from a trade page its footer link is "All markets", opening the Markets list (not a path under /trade/<id>)', foot)
  await shot(page, 'tradenav-open')
  await Promise.all([page.waitForURL(/\/trade\/qa-book2$/, { timeout: 10000 }).catch(() => {}), page.click('#knavSheet .knav-row[data-id="qa-book2"]')])
  ok(/\/trade\/qa-book2$/.test(page.url()), 'another order book opens at its trade page, /trade/<id>', page.url())
  ok(errs.length === 0, 'no page errors', errs)
  await ctx.close()
  ;({ page, ctx, errs } = await open('fill', { connected: false }))
  await page.waitForFunction(() => !document.getElementById('boardAudience').hidden, null, { timeout: 10000 }).catch(() => {})
  await page.click('#boardAudience')
  await page.waitForSelector('#knavSheet:not([hidden]) .knav-row', { timeout: 10000 }).catch(() => {})
  await Promise.all([page.waitForURL(/\/board\/qa-circle$/, { timeout: 10000 }).catch(() => {}), page.click('#knavSheet .knav-row[data-id="qa-circle"]')])
  ok(/\/board\/qa-circle$/.test(page.url()), 'a circle opens at its board, /board/<id>', page.url())
  await ctx.close()
  // the Markets list: the order books only, each opening its trade page; the Circles list is unchanged
  const list = async qs => {
    const c = await browser.newContext({ viewport: { width: 400, height: 900 } })
    const p = await c.newPage()
    const e = []; p.on('pageerror', x => e.push(x.message.slice(0, 200)))
    // the list reads the games at the API's full address (the alias host), answered here with the same three
    await p.route(/\/hapi\/katomia\/games(\?.*)?$/, rt => rt.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, games: GAMES() }) }))
    await p.goto(`${BASE}/circles${qs}`, { waitUntil: 'domcontentloaded' })
    await p.waitForSelector('.circle-card', { timeout: 15000 }).catch(() => {})
    const r = await p.evaluate(() => ({ head: (document.querySelector('.circles-head') || {}).textContent, title: document.title,
      cards: [...document.querySelectorAll('.circle-card')].map(a => a.getAttribute('href').replace(/^.*?\/(trade|board)\//, '$1/')) }))
    await c.close()
    return { ...r, errs: e }
  }
  const mk = await list('?markets=1'), ci = await list('')
  ok(mk.head === 'Markets' && /Markets$/.test(mk.title) && JSON.stringify(mk.cards.sort()) === JSON.stringify([`trade/${ID}`, 'trade/qa-book2'].sort()), 'Markets lists the order books only, each opening its trade page', mk)
  ok(JSON.stringify(ci.cards) === '["board/qa-circle"]' && ci.head !== 'Markets', 'the Circles list is unchanged: circles only, opening their boards', ci)
  ok(mk.errs.length === 0 && ci.errs.length === 0, 'no page errors on either list', [mk.errs, ci.errs])
  // TRADE-NAV4 (owner 2026-12-10: "Default order pages still full order not the simple trade page"): Home's
  // "Recently visited" reopens an order book on its trade page even when the last visit was the full order book
  {
    const c = await browser.newContext({ viewport: { width: 400, height: 900 } })
    await c.addInitScript(() => { try { localStorage.setItem('katomiaRecent', JSON.stringify([
      { id: 'qa-trade', view: 'game', net: 'testnet', at: Date.now() }, { id: 'qa-circle', view: 'board', net: 'testnet', at: Date.now() - 1000 }])) } catch {} })
    const p = await c.newPage()
    const e = []; p.on('pageerror', x => e.push(x.message.slice(0, 200)))
    // Home reads the games as the API sends them, keyed by id
    await p.route(/\/hapi\/katomia\/games(\?.*)?$/, rt => rt.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, games: Object.fromEntries(GAMES().map(g => [g.id, g])) }) }))
    await p.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' })
    await p.waitForFunction(() => /\/trade\/qa-trade$/.test(document.querySelector('#landingRecent .landing-row[data-id="qa-trade"] a')?.getAttribute('href') || ''), null, { timeout: 15000 }).catch(() => {})
    const r = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#landingRecent .landing-row')].map(x => [x.dataset.id, x.querySelector('a').getAttribute('href').replace(/^.*?\/(trade|board|game)\//, '$1/')])))
    await c.close()
    ok(r['qa-trade'] === `trade/${ID}` && r['qa-circle'] === 'board/qa-circle', 'Home\'s Recently visited: an order book seen last on its full order book reopens on its trade page; a circle on its board', r)
    ok(e.length === 0, 'no page errors on Home', e)
  }
}

console.log('14. Handshake, game 1 of The Fun Pair: the same trade, framed as a game (HANDSHAKE1)')
{
  // without ?play=handshake the page is the plain trade page: nothing of the game shows
  let { page, ctx, errs } = await open('fill', { connected: false })
  const plain = await page.evaluate(() => ({ head: !!document.querySelector('.hs-head'), seg: !!document.getElementById('hsSeg'), cta: tbCta.textContent, flip: getComputedStyle(tbFlip).display }))
  ok(!plain.head && !plain.seg && plain.flip !== 'none' && /^(Trade now|Connect wallet)$/.test(plain.cta), 'without ?play=handshake the trade page is unchanged', plain)
  await ctx.close()

  let w
  ;({ page, ctx, errs, w } = await open('fill', { connected: true }, '?play=handshake'))
  await page.evaluate(() => { try { localStorage.removeItem('katomia.handshake.v1') } catch {} })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await label(page, /^Shake on it$/)
  const look = () => page.evaluate(() => ({
    title: (document.querySelector('.hs-title') || {}).textContent, kicker: (document.querySelector('.hs-kicker') || {}).textContent,
    ways: [...document.querySelectorAll('#hsSeg button')].map(b => [b.textContent, b.getAttribute('aria-pressed')]),
    flip: getComputedStyle(tbFlip).display, chips: [...document.querySelectorAll('#hsChips button')].map(b => b.textContent),
    pay: tbPayAsset.textContent, get: tbGetAsset.textContent, cta: tbCta.textContent,
    stamps: Object.fromEntries([...document.querySelectorAll('.hs-stamp')].map(s => [s.id.replace('hsStamp-', ''), s.classList.contains('on')])),
    count: (document.getElementById('hsCount') || {}).textContent, seats: document.getElementById('hsSeats').hidden ? null :
      { you: document.querySelector('#hsSeat-you .hs-lamp').textContent, them: document.querySelector('#hsSeat-them .hs-lamp').textContent,
        signed: [...document.querySelectorAll('.hs-seat.signed')].length, failed: document.getElementById('hsSeats').classList.contains('failed') },
    saved: (() => { try { return JSON.parse(localStorage.getItem('katomia.handshake.v1') || 'null') } catch { return null } })() }))
  let h = await look()
  const base = h.ways[0][0].replace(/^Buy /, '')
  ok(h.title === 'Handshake' && /The Fun Pair/.test(h.kicker) && h.cta === 'Shake on it', 'Handshake: its heading, and "Shake on it" on the button', h)
  ok(h.ways.length === 2 && h.ways[1][0] === 'Sell ' + base && h.ways.filter(x => x[1] === 'true').length === 1 && h.flip === 'none', 'Buy / Sell of one asset, one pressed, in place of the ⇅ button', h.ways)
  ok(h.chips.length === 3 && h.chips.every(c => c.endsWith(' ' + h.pay)), 'three amounts to tap, in the asset you give', h.chips)
  ok(h.stamps.found === true && h.stamps.first === false && h.stamps.both === false && h.stamps.five === false && h.count === 'No handshakes yet.', 'the stamp card: "Found the stall" on arrival, the rest still to earn', h)
  // the other way round: the page's own ⇅ is pressed, so what is given and got swap
  const other = h.ways.find(x => x[1] === 'false')[0]
  await page.click(`#hsSeg button:text-is("${other}")`)
  const h2 = await look()
  ok(h2.pay === h.get && h2.get === h.pay && h2.ways.find(x => x[0] === other)[1] === 'true', 'pressing the other way swaps what you give and get', { before: [h.pay, h.get], after: [h2.pay, h2.get] })
  await page.click('#hsChips button')
  const tapped = await page.evaluate(() => tbPayAmt.value)
  ok(tapped === h2.chips[0].split(' ')[0], 'an amount chip types that amount into the box', { tapped, chip: h2.chips[0] })
  await page.fill('#tbPayAmt', h2.pay === 'KGBP' ? '0.001' : '0.01')
  await page.click('#tbCta'); await label(page, /^Shake again$/, 30000)
  h = await look()
  ok(w.order && w.order.timeInForce === 'FOK' && JSON.stringify(w.ws.map(m => m.type)) === '["game_join","game_addAccount","game_orderCreate"]', 'the trade is the same as Trade now: one fill-or-kill order', { order: w.order && w.order.timeInForce, ws: w.ws.map(m => m.type) })
  ok(h.seats && h.seats.signed === 2 && h.seats.you === 'signed' && h.seats.them === 'signed', 'both seats light up once it settles', h.seats)
  ok(h.stamps.first === true && h.count === 'Handshakes so far: 1' && h.saved && h.saved.txids.length === 1 && h.saved.txids[0] === w.tx.txid, 'the first handshake earns its stamp, counted once by its transaction id, in this browser', { stamps: h.stamps, count: h.count, saved: h.saved })
  await shot(page, 'handshake-done')
  await page.reload({ waitUntil: 'domcontentloaded' }); await label(page, /^Shake on it$/)
  h = await look()
  ok(h.stamps.first === true && h.count === 'Handshakes so far: 1', 'the card is still there after a reload, and a reload counts nothing twice', h)
  ok(errs.length === 0, 'no page errors', errs)
  await ctx.close()

  // a wallet that does not sign: nothing moves and the card earns nothing
  ;({ page, ctx, errs, w } = await open('fill', { connected: true, refuse: true }, '?play=handshake'))
  await page.evaluate(() => { try { localStorage.removeItem('katomia.handshake.v1') } catch {} })
  await page.reload({ waitUntil: 'domcontentloaded' }); await label(page, /^Shake on it$/)
  await page.click('#tbCta'); await label(page, /^Try again$/, 30000)
  h = await look()
  ok(h.seats && h.seats.failed && h.seats.signed === 0 && /nothing moved/.test(h.seats.them) && h.stamps.first === false && w.saved.length === 0, 'a handshake you do not sign: no seat lights, nothing moved, no stamp', h)
  await shot(page, 'handshake-refused')
  ok(errs.length === 0, 'no page errors', errs)
  await ctx.close()
}

console.log('15. Haggle, game 2 of The Fun Pair: offers to a keeper, read off the book (HAGGLE1)')
{
  const hg = page => page.evaluate(() => ({
    title: (document.querySelector('.hs-title') || {}).textContent, tag: (document.getElementById('hgTagBig') || {}).textContent,
    price: (document.getElementById('hgTagPrice') || {}).textContent, ask: (document.getElementById('hgAsk') || {}).hidden ? '' : (document.getElementById('hgAsk') || {}).textContent,
    keeper: (document.getElementById('hgKeeper') || {}).textContent, pips: document.querySelectorAll('#hgPips i.on').length,
    log: [...document.querySelectorAll('#hgLog .hg-line')].map(l => (l.classList.contains('you') ? 'you: ' : 'them: ') + l.textContent),
    quick: [...document.querySelectorAll('#hgQuick .hg-q')].filter(b => !b.hidden).map(b => b.children[0].textContent + ' | ' + b.children[1].textContent),
    ctaInPad: !!tbCta.closest('#hgPad'), pct: (document.getElementById('hgPct') || {}).textContent,
    presets: [...document.querySelectorAll('#hgPresets .hg-preset')].filter(b => !b.hidden).map(b => b.textContent), other: !!(document.getElementById('tbOtherRow') || {}).offsetParent,
    cta: tbCta.textContent, legs: [...document.querySelectorAll('.tb-leg')].filter(e => e.offsetParent).length,
    offer: (document.getElementById('hgOffer') || {}).value, said: tbSaid.hidden ? '' : tbSaid.textContent }))
  const raw = text => Math.round(Number(String(text).replace(/^Settle at /, '').split(' ')[0]) * 1e6)   // both stand-in tokens have six decimals
  const answered = page => page.waitForFunction(() => document.querySelector('#hgLog .hg-line:not(.you)') && !/…|Check your wallet/.test(tbCta.textContent), null, { timeout: 40000 }).catch(() => {})
  const SETTLE = /^(Offer|Settle at) \S+ \S+$/
  const raw2 = text => Math.round(Number(String(text).replace(/^(Settle at|Offer) /, '').split(' ')[0]) * 1e6)
  // an offer the keeper takes: it rests (GTD) and becomes one transaction you sign
  let { page, ctx, errs, w } = await open('haggle-offer', { connected: true }, '?play=haggle')
  await label(page, SETTLE)
  // TRADE-BUILD1 (owner's B177): the build the page came from, at the bottom
  const stamp = await page.waitForFunction(() => document.getElementById('tbBuild').textContent, null, { timeout: 8000 }).then(x => x.jsonValue()).catch(() => '')
  ok(/^build \S+ · \S+ \S+ UTC$|^build: unbundled \(dev \/ lab\)$/.test(stamp), 'the trade page shows its build at the bottom', stamp)
  let h = await hg(page)
  ok(h.title === 'Haggle' && h.legs === 0 && /^\S+ \S+$/.test(h.tag) && /^Price tag: \S+ \S+$/.test(h.price) && !h.ask && h.pips === 3 && !h.other, 'Haggle: its heading, what is for sale and its price tag, three offers; the give/get boxes and the repeated other side step aside', h)
  // HAGGLE7 (owner 2026-12-11: "quick links for how you want to respond … say settle at and put the price in the button")
  const tag0 = h.price.replace('Price tag: ', '')
  // HAGGLE9 (owner 2026-12-11): each turn is one choice: settle at their ask, or offer what the slider says
  const g1 = Math.pow(10, Math.max(0, Math.floor(Math.log10(raw(tag0))) - 3)), under1 = Math.round(raw(tag0) * 0.99 / g1) * g1
  ok(h.quick.length === 1 && h.quick[0] === `Settle at ${tag0} | the price tag` && Number(h.offer) === under1 && h.pct === '1.0% under their ask' && JSON.stringify(h.presets) === '["1% under","Enter a price"]',
    'one "Settle at <the price tag>", and the slider starting 1% under it, saying so in a muted line; presets: "1% under" only, before any offer', { quick: h.quick, offer: h.offer, under1, pct: h.pct, presets: h.presets })
  const order = await page.evaluate(() => { const r = document.getElementById('hgOffer'); return !!(tbCta.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_FOLLOWING) })
  ok(h.ctaInPad && /^Offer \S+ \S+$/.test(h.cta) && raw2(h.cta) === Number(h.offer) && order, 'then the main button with the slider\'s price ("Offer <price>"), and the slider under it, so a thumb never hides the price', { cta: h.cta, offer: h.offer, order })
  // HAGGLE4 (owner 2026-12-11: "4 sig fig"): the slider moves in the price's fourth significant figure, and so does the offer
  const grid = await page.evaluate(() => { const r = document.getElementById('hgOffer'); return { step: Number(r.step), min: Number(r.min), max: Number(r.max), value: Number(r.value) } })
  ok(grid.step === Math.pow(10, Math.max(0, Math.floor(Math.log10(grid.max)) - 3)) && grid.min % grid.step === 0 && grid.max % grid.step === 0 && grid.value % grid.step === 0, 'the offer slider moves in the price\'s fourth significant figure', grid)
  await page.evaluate(g => { const r = document.getElementById('hgOffer'); r.value = String(g.min + g.step); r.dispatchEvent(new Event('input', { bubbles: true })) }, grid)
  h = await hg(page)
  ok(raw2(h.cta) === grid.min + grid.step && /^Offer /.test(h.cta) && /^\d+\.\d% under their ask$/.test(h.pct), 'moving the slider changes the price on the button, and the muted % under it, at once', { cta: h.cta, pct: h.pct })
  const sent0 = w.ws.filter(m => m.type === 'game_orderCreate').length
  await page.click('#hgP1'); h = await hg(page)
  ok(Number(h.offer) === under1 && raw2(h.cta) === under1 && w.ws.filter(m => m.type === 'game_orderCreate').length === sent0, 'the "1% under" preset only moves the slider back; nothing is sent', { offer: h.offer, cta: h.cta })
  await page.evaluate(g => { const r = document.getElementById('hgOffer'); r.value = String(g.max); r.dispatchEvent(new Event('input', { bubbles: true })) }, grid)
  h = await hg(page)
  ok(h.cta === 'Settle at ' + tag0 && h.pct === 'Their ask: this settles', 'at the top of the slider (their ask) the button reads "Settle at <their ask>"', { cta: h.cta, pct: h.pct })
  await page.evaluate(g => { const r = document.getElementById('hgOffer'); r.value = String(g.value); r.dispatchEvent(new Event('input', { bubbles: true })) }, grid)
  await page.click('#tbCta'); await answered(page); await label(page, /^Haggle again$/, 30000)
  h = await hg(page)
  const give = w.offer && w.offer.bundle[0], want = w.offer && w.offer.bundle[1]
  ok(w.offer && w.offer.timeInForce === 'GTD' && w.offer.expiresAt > Date.now() - 60000 && w.offer.expiresAt - w.offer.issuedAt >= 5000 && w.offer.expiresAt - w.offer.issuedAt <= 120000
    && give.accountId === ME && want.accountId === ME && want.amount === -w.ticket.g.amount && -give.amount < w.ticket.wnt.amount && -give.amount === Number(h.offer),
    'the offer sent rests for a few seconds (GTD), for the whole lot on the tag, at the price on the slider (below the tag)', w.offer)
  await page.waitForTimeout(1200)
  const inView = await page.evaluate(() => { const r = tbReceipt.getBoundingClientRect(); return !tbReceipt.hidden && r.top >= 0 && r.top < innerHeight })
  ok(inView, 'RECEIPT-SCROLL1: the new receipt card is brought into view (it was below the fold on a phone)', inView)
  ok(w.saved.length === 1 && h.log.some(l => /^you: I'll offer \S+ \S+ for \S+ \S+\.$/.test(l)) && h.log.some(l => /^them: Inside the rule\. Done: it's yours\.$/.test(l)) && /✓ Settled/.test(await page.evaluate(() => tbRcHead.textContent)), 'the keeper took it: you signed once, it settled, and the keeper says so', h)
  // HAGGLE2 (owner 2026-12-11: "Haggle again triggered a trade"): after a deal the main button starts afresh and sends nothing
  ok(h.cta === 'Haggle again', 'after a deal the main button reads "Haggle again"', h.cta)
  const sentBefore = w.ws.filter(m => m.type === 'game_orderCreate').length
  await page.click('#tbCta'); await page.waitForTimeout(2500)
  h = await hg(page)
  ok(w.ws.filter(m => m.type === 'game_orderCreate').length === sentBefore && w.saved.length === 1 && h.log.length === 0 && h.pips === 3 && SETTLE.test(h.cta),
    '"Haggle again" sends nothing: a fresh haggle, three offers, an empty conversation, and "Settle at …" again', { sent: w.ws.filter(m => m.type === 'game_orderCreate').length - sentBefore, log: h.log, pips: h.pips, cta: h.cta })
  // RECEIPT-KEEP1 (owner 2026-12-11: "when it came back to the page, it was all blank"): a phone often reloads the tab
  // while you sign; the receipt card comes back after a reload
  await page.reload(); await label(page, SETTLE, 30000)
  const kept = await page.waitForFunction(() => { const c = document.getElementById('tbReceipt'); return c && !c.hidden && c.offsetParent !== null && c.textContent }, null, { timeout: 8000 }).then(x => x.jsonValue()).catch(() => '')
  ok(kept.includes(w.tx.txid) && /✓ Settled/.test(kept) && w.ws.filter(m => m.type === 'game_orderCreate').length === sentBefore,
    'after a reload the receipt card is still there, with its transaction, and nothing was sent', kept.slice(0, 200))
  ok(errs.length === 0, 'no page errors', errs)
  await shot(page, 'haggle-deal')
  await ctx.close()

  // an offer the keeper answers with a new ticket: the page withdraws its offer and shows the new price
  ;({ page, ctx, errs, w } = await open('haggle-counter', { connected: true }, '?play=haggle'))
  await label(page, SETTLE)
  const before = (await hg(page)).price
  await page.click('#tbCta'); await answered(page); await label(page, SETTLE, 30000)
  h = await hg(page)
  const cancel = w.ws.find(m => m.type === 'game_orderCancel')
  ok(cancel && cancel.orderId === '900' && Object.keys(w.myOrders).length === 0, 'once the keeper answers, the page withdraws its own offer (and only that)', cancel)
  ok(h.log.some(l => /^you: I'll offer \S+ \S+ for \S+ \S+\.$/.test(l)) && h.log.some(l => /^them: Not that low\. I'll sell for \S+ \S+\.$/.test(l)) && h.pips === 2 && w.saved.length === 0, 'you said your price; the keeper\'s new ticket shows as its answer; one offer used; nothing signed, nothing moved', h)
  await page.waitForFunction(() => !document.getElementById('hgAsk').hidden, null, { timeout: 8000 }).catch(() => {})
  h = await hg(page)
  const ask = h.ask.replace('They ask now: ', '')
  // HAGGLE7 (owner 2026-12-11: "in a haggling situation, the price tag doesn't change … it's the current ask")
  ok(h.price === before && /^They ask now: \S+ \S+$/.test(h.ask) && raw(ask) < raw(before.replace('Price tag: ', '')), 'the price tag stays as it was; their lower ask is its own line under it', { price: h.price, ask: h.ask })
  const sentC = w.ws.filter(m => m.type === 'game_orderCreate').length
  ok(h.quick.length === 1 && h.quick[0] === `Settle at ${ask} | their ask now` && JSON.stringify(h.presets) === '["1% under","Meet halfway","Enter a price"]', 'the answer follows their ask now; "Meet halfway" joins the presets', { quick: h.quick, presets: h.presets })
  await page.click('#hgPHalf'); h = await hg(page)
  ok(Number(h.offer) < raw(ask) && Number(h.offer) > -Number(w.offer.bundle[0].amount) && raw2(h.cta) === Number(h.offer) && w.ws.filter(m => m.type === 'game_orderCreate').length === sentC,
    '"Meet halfway" moves the slider between your offer and their ask, and sends nothing', { offer: h.offer, cta: h.cta })
  ok(errs.length === 0, 'no page errors', errs)
  await shot(page, 'haggle-counter')
  await ctx.close()

  // settling at their ask is a fill or kill at the ticket, as Trade now
  ;({ page, ctx, errs, w } = await open('fill', { connected: true }, '?play=haggle'))
  await label(page, SETTLE)
  await page.click('#hgTake'); await answered(page); await label(page, /^Haggle again$/, 30000)
  h = await hg(page)
  ok(w.order && w.order.timeInForce === 'FOK' && w.saved.length === 1 && h.log.some(l => /^you: I'll settle at /.test(l)) && h.log.some(l => /Done: it's yours\.$/.test(l)), '"Settle at <their ask>": a fill-or-kill at the ticket, signed once, settled', { tif: w.order && w.order.timeInForce, log: h.log })
  ok(errs.length === 0, 'no page errors', errs)
  await ctx.close()
}

// ── 15b. HAGGLE-NFT1: haggling over an NFT (owner 2026-12-11, KIX klab-2 #4674) ──────────────────────
{
  const hn = page => page.evaluate(() => ({
    lots: [...document.querySelectorAll('#hgLots .hg-lot')].map(b => ({ a: b.dataset.asset, on: b.getAttribute('aria-pressed'), img: !!b.querySelector('img'), text: b.textContent })),
    pic: (document.getElementById('hgPic') || {}).getAttribute ? document.getElementById('hgPic').getAttribute('src') : '', picShown: !document.getElementById('hgPic').hidden,
    tag: document.getElementById('hgTagBig').textContent, price: document.getElementById('hgTagPrice').textContent, cta: tbCta.textContent,
    r: (() => { const r = document.getElementById('hgOffer'); return { min: Number(r.min), max: Number(r.max), value: Number(r.value) } })(),
    endsR: [...document.getElementById('hgEnds').lastElementChild.children].map(e => e.textContent),
    assoc: document.getElementById('hgAssoc').hidden ? '' : document.getElementById('hgAssoc').textContent, lede: document.getElementById('hgLede').textContent }))
  let { page, ctx, errs, w } = await open('haggle-nft', { connected: true }, '?play=haggle&nft=' + CHICK + '&serial=3')
  await page.waitForFunction(() => /^Offer /.test(tbCta.textContent) && /#3/.test(document.getElementById('hgTagBig').textContent + (document.querySelector('#hgLots .hg-lot.on') || {}).textContent), null, { timeout: 30000 }).catch(() => {})
  await page.waitForTimeout(800)
  let n = await hn(page)
  ok(n.lots.length === 2 && n.lots.every(l => l.img) && n.lots.find(l => l.a === CHICK + '#3').on === 'true' && /#2/.test(n.lots[0].text) && /120/.test(n.lots[0].text),
    'the chickens on offer show as chips with their pictures and asks; &serial=3 picks #3', n.lots)
  ok(n.picShown && n.pic === '/nft/purple-chickens/3.svg' && n.tag === 'Purple Chicken #3: Lavender' && n.price === 'Price tag: 60.00 ℏ' && /selling Purple Chicken #3: Lavender\. You pay in ℏ/.test(n.lede),
    'the lot is the chicken: its picture, its name from its metadata, its price tag in ℏ', { pic: n.pic, tag: n.tag, price: n.price })
  ok(n.r.max === 6_000_000_000 && n.r.min === 3_000_000_000 && n.r.value === 5_400_000_000 && n.cta === 'Offer 54.00 ℏ',
    'an NFT\'s slider reaches 50% under the ask and starts 10% under it', { r: n.r, cta: n.cta })
  ok(JSON.stringify(n.endsR) === '["60.00 ℏ","their ask"]', 'HAGGLE-UI10: under the slider\'s end, their ask\'s price, and "their ask" on the line below', n.endsR)
  // Enter a price: lower than the slider's bottom, the slider redraws down to it; nothing is sent
  const sent0 = w.ws.filter(m => m.type === 'game_orderCreate').length
  await page.click('#hgType'); await page.fill('#hgTypeIn', '20'); await page.click('#hgTypeSet')
  n = await hn(page)
  ok(n.r.min === 2_000_000_000 && n.r.value === 2_000_000_000 && n.cta === 'Offer 20.00 ℏ' && w.ws.filter(m => m.type === 'game_orderCreate').length === sent0,
    '"Enter a price" 20 ℏ: the slider redraws down to it and the button says "Offer 20.00 ℏ"; nothing is sent', { r: n.r, cta: n.cta })
  w.balances.HBAR = 10_000_000_000   // what the account holds after the deal (the page re-reads it once settled)
  await page.click('#tbCta'); await page.waitForFunction(() => document.querySelector('#hgLog .hg-line:not(.you)'), null, { timeout: 40000 }).catch(() => {})
  await page.waitForFunction(() => !tbReceipt.hidden, null, { timeout: 20000 }).catch(() => {})
  const v = await ui(page)
  const give = w.offer && w.offer.bundle[0], want = w.offer && w.offer.bundle[1]
  ok(w.offer && w.offer.timeInForce === 'GTD' && give.asset === 'HBAR' && give.amount === -2_000_000_000 && want.asset === CHICK + '#3' && want.amount === 1,
    'the offer sent: 20 ℏ for Purple Chicken #3, resting for a few seconds', w.offer && w.offer.bundle)
  ok(w.saved.length === 1 && v.receipt && /PCHICK #3$/.test(v.receipt.got) && /20 ℏ$/.test(v.receipt.gave) && !v.receipt.rate, 'the keeper took it: one signature, and the receipt says you got PCHICK #3 for 20 ℏ (no "rate" for one NFT)', v.receipt)
  // HAGGLE-NFT3 (owner 2026-12-11: "#10 worked. Can't get any more tho, nothing on button press"): #3 is sold and leaves
  // the book, and the account has less ℏ left than the next chicken's ask (as the owner's 31.40 ℏ against 40 ℏ):
  // another chicken can still be haggled with an offer it can pay; settling at the ask says it is more than you have
  delete w.game.players.pchick.orders[880003]; w.pending = []; w.push()
  await page.waitForTimeout(1500)
  const sentA = w.ws.filter(m => m.type === 'game_orderCreate').length
  n = await hn(page)
  await page.click('#tbCta').catch(() => {}); await page.waitForTimeout(800)          // "Haggle again", if it says so
  await page.click('#hgLots .hg-lot[data-asset="' + CHICK + '#2"]').catch(() => {}); await page.waitForTimeout(1500)
  const after = await hn(page)
  const takeNow = await page.evaluate(() => ({ off: document.getElementById('hgTake').disabled, why: document.querySelector('#hgTake .hg-q-why').textContent }))
  ok(takeNow.off && takeNow.why === 'more than you have', '"Settle at 120.0 ℏ" is off and says "more than you have" with 100 ℏ', takeNow)
  // HAGGLE-NFT4: the slider starts at what you can pay (100 ℏ, not 10% under 120 ℏ = 108 ℏ), so the button is on
  const start = await page.evaluate(() => ({ cta: tbCta.textContent, off: tbCta.disabled, pct: document.getElementById('hgPct').textContent }))
  ok(start.cta === 'Offer 100.0 ℏ' && !start.off && !/more than your/.test(start.pct), 'with 100 ℏ against a 120 ℏ ask the slider starts at 100 ℏ and the button is on', start)
  // HAGGLE-NFT5 (owner: "make it clearer … when there's not enough balance"; "not at all obvious which account"): slid above
  // what you have, a red line says so plainly; the account and its balance sit at the top of your move
  await page.evaluate(() => { const r = document.getElementById('hgOffer'); r.value = r.max; r.dispatchEvent(new Event('input', { bubbles: true })) })
  await page.evaluate(() => { const r = document.getElementById('hgOffer'); r.value = String(Number(r.max) - Number(r.step) * 50); r.dispatchEvent(new Event('input', { bubbles: true })) })
  const shortNow = await page.evaluate(() => ({ short: document.getElementById('hgShort').hidden ? '' : document.getElementById('hgShort').textContent,
    acctInPad: !!document.getElementById('tbAcctRow').closest('#hgPad'), acctLab: document.querySelector('#tbAcctRow label').textContent, bal: tbBal.textContent, pct: document.getElementById('hgPct').textContent, note: tbNote.offsetParent ? tbNote.textContent : '' }))
  ok(/^Not enough ℏ: 0\.0\.4242 has 100\.0 ℏ\. Offer less, or choose another account below\.$/.test(shortNow.short) && /% under their ask$/.test(shortNow.pct) && !shortNow.acctInPad && shortNow.acctLab === 'Your account' && shortNow.bal === 'has 100.0 ℏ' && !shortNow.note,
    'an offer above the balance: a red line "Not enough ℏ: … has 100.0 ℏ"; the % line stays information; the account row stays below, labelled "Your account" (HAGGLE-NFT6)', shortNow)
  await page.evaluate(() => document.getElementById('hgPad').scrollIntoView())
  await shot(page, 'haggle-nft-short')
  await page.evaluate(() => { const r = document.getElementById('hgOffer'); r.value = '10000000000'; r.dispatchEvent(new Event('input', { bubbles: true })) })
  await page.click('#hgType'); await page.fill('#hgTypeIn', '90'); await page.click('#hgTypeSet'); await page.waitForTimeout(500)
  await page.click('#tbCta'); await page.waitForTimeout(3000)
  const sentB = w.ws.filter(m => m.type === 'game_orderCreate').slice(sentA)
  ok(sentB.length === 1 && sentB[0].order.bundle[1].asset === CHICK + '#2' && sentB[0].order.bundle[0].amount === -9_000_000_000, 'after a chicken is sold, another can be haggled: an offer of 90 ℏ with 100 ℏ left is sent, though their ask is 120 ℏ', { before: n.cta, lots: after.lots.map(l => l.a + ':' + l.on), tag: after.tag, cta: after.cta, sent: sentB.map(m => m.order.bundle) , said: (await ui(page)).said })
  ok(errs.length === 0, 'no page errors', errs)
  await shot(page, 'haggle-nft')
  await ctx.close()

  // HAGGLE-NFT8 (owner 2026-12-11, #2: "Still 120.0 ℏ" three times): offers used on a chicken stay used as long as the
  // keeper remembers them, across "start again" and a reload; the button says when you can haggle again
  ;({ page, ctx, errs, w } = await open('haggle-nft', { connected: true }, '?play=haggle&nft=' + CHICK + '&serial=3'))
  await page.evaluate(a => localStorage.setItem('katomia.haggle.spent.v1', JSON.stringify({ [a]: { offers: 3, final: true, at: Date.now() - 60_000 } })), CHICK + '#3')
  await page.reload(); await page.waitForFunction(() => /^Offers used: back in \d+ min$/.test(tbCta.textContent), null, { timeout: 30000 }).catch(() => {})
  const sentU = w.ws.filter(m => m.type === 'game_orderCreate').length
  const used = await page.evaluate(() => ({ cta: tbCta.textContent, pips: document.querySelectorAll('#hgPips i.on').length }))
  await page.click('#tbCta').catch(() => {}); await page.waitForTimeout(1500)
  const usedAfter = await page.evaluate(() => tbCta.textContent)
  ok(/^Offers used: back in (9|10) min$/.test(used.cta) && used.pips === 0 && usedAfter === used.cta && w.ws.filter(m => m.type === 'game_orderCreate').length === sentU,
    'offers used on #3 a minute ago: "Offers used: back in 9 min", no offers left, and a press sends nothing nor restarts', { used, usedAfter })
  ok(errs.length === 0, 'no page errors', errs)
  await ctx.close()

  // an account that cannot receive the token is told so (the mirror, stood in here)
  ;({ page, ctx, errs, w } = await open('haggle-nft', { connected: true }, '?play=haggle&nft=' + CHICK))
  await page.route('**/api/v1/accounts/**', r => r.fulfill({ contentType: 'application/json', body: /tokens/.test(r.request().url()) ? '{"tokens":[]}' : '{"max_automatic_token_associations":0}' }))
  await page.reload(); await page.waitForFunction(() => { const n = document.getElementById('hgAssoc'); return !!n && !n.hidden }, null, { timeout: 20000 }).catch(() => {})
  n = await hn(page)
  ok(/^0\.0\.4242 can't receive this token yet\. In your wallet, associate token 0\.0\.11834785/.test(n.assoc), 'an account that cannot receive the chicken is told to associate the token first', n.assoc)
  ok(errs.length === 0, 'no page errors', errs)
  await ctx.close()
}

// ── 16. RECEIPT-KEEP2: the socket drops while you are in the wallet, or the page reloads ──────────────
// (owner 2026-12-11, on a phone: "I didn't get to see any receipt, but a trade definitely went through")
{
  let { page, ctx, errs, w } = await open('dropsocket', { connected: true })
  await page.fill('#tbPayAmt', '0.01')
  await page.click('#tbCta'); await label(page, /^Trade again$|^Try again$/, 40000)
  let v = await ui(page)
  ok(w.saved.length === 1 && v.said === 'Settled.' && /^✓ Settled/.test(v.head), 'the socket closed after the signature was handed in: the pool says it settled, and the page says so', { said: v.said, head: v.head })
  ok(v.receipt && v.receipt.gave === `${(w.paid / 1e6).toLocaleString('en-GB', { maximumFractionDigits: 6 })} ${TOKENS[w.order.bundle[0].asset].symbol}` && v.receipt.withWhom === w.maker && v.receipt.txText === w.tx.txid,
    'the receipt comes from the pool\'s record: what moved, with whom (not the network\'s fee accounts), and the transaction', v.receipt)
  ok(errs.length === 0, 'no page errors', errs)
  await ctx.close()

  ;({ page, ctx, errs, w } = await open('reloadmid', { connected: true }))
  await page.fill('#tbPayAmt', '0.01')
  await page.click('#tbCta')
  await page.waitForFunction(() => /Settling/.test(tbCta.textContent) || tbCta.textContent === 'Signed. Settling…', null, { timeout: 30000 }).catch(() => {})
  await page.waitForTimeout(800)
  ok(w.saved.length === 1, 'the signature was handed in before the page went away', w.saved.length)
  await page.reload(); W.poolFinal = true
  await page.waitForFunction(() => !tbReceipt.hidden && /✓ Settled/.test(tbRcHead.textContent), null, { timeout: 30000 }).catch(() => {})
  v = await ui(page)
  ok(/^✓ Settled/.test(v.head) && v.receipt && v.receipt.txText === w.tx.txid && w.ws.filter(m => m.type === 'game_orderCreate').length === 1 && w.saved.length === 1,
    'after a reload mid-trade the page finds out how it ended and shows the receipt; nothing is sent again', { head: v.head, said: v.said })
  await page.reload()
  await page.waitForFunction(() => !tbReceipt.hidden, null, { timeout: 15000 }).catch(() => {})
  v = await ui(page)
  ok(/^✓ Settled/.test(v.head) && !/Checking how your last trade ended/.test(v.said), 'reloading again shows the kept card and does not check the trade again', { head: v.head, said: v.said })
  ok(errs.length === 0, 'no page errors', errs)
  await ctx.close()
}

// ── 17. RECEIPT-KEEP3: the market's trade list as the backstop ─────────────────────────────────────
// (owner 2026-12-11, twice on a phone: settled, "last trade settled just now", no receipt card)
{
  const MAKER = '0.0.5555', secs = Math.floor(Date.now() / 1000)
  const tradeOf = (n, ago) => ({ txid: `${MAKER}@${secs - ago}.00000000${n}`, lifecycle: { status: 'SUCCESS', isFinalStatus: true }, settledAt: Date.now() - ago * 1000,
    pchbasis: { network: 'testnet', transfers: { hbarTransfers: [], nftTransfers: [], tokenTransfers: [
      { accountId: ME, tokenId: KBRL, amount: -10000 }, { accountId: MAKER, tokenId: KBRL, amount: 10000 },
      { accountId: MAKER, tokenId: KGBP, amount: -1350 }, { accountId: ME, tokenId: KGBP, amount: 1350 }] } },
    source: { orders: { 1: { bundle: [{ accountId: ME, asset: KBRL, amount: -10000 }, { accountId: ME, asset: KGBP, amount: 1350 }] },
      2: { bundle: [{ accountId: MAKER, asset: KGBP, amount: -1350 }, { accountId: MAKER, asset: KBRL, amount: 10000 }] } } } })
  let { page, ctx, errs, w } = await open('fill', { connected: true })
  W.trades = [tradeOf(1, 20), tradeOf(2, 15 * 60)]   // one of yours 20 s ago; one a quarter of an hour ago (too old)
  await page.waitForFunction(() => !tbReceipt.hidden, null, { timeout: 30000 }).catch(() => {})
  let v = await ui(page)
  ok(v.receipt && v.receipt.txText === W.trades[0].txid && /^✓ Settled/.test(v.head) && v.receipt.withWhom === MAKER && w.ws.length === 0 && w.saved.length === 0,
    'a trade of yours that settled moments ago shows its receipt from the market\'s trade list, without this page sending anything', { head: v.head, receipt: v.receipt && v.receipt.txText })
  await page.click('#tbReceipt .tb-rc-x'); await page.waitForTimeout(300)
  await page.reload()
  await page.waitForTimeout(6000)
  v = await ui(page)
  ok(!v.head && !v.receipt, 'closed with ×, it does not come back after a reload (and the old one never shows)', { head: v.head })
  ok(errs.length === 0, 'no page errors', errs)
  await ctx.close()
  W.trades = []
}

// ── NOONBELL1: The Noon Bell (owner 2026-12-11, KIX klab-2 #6655) ────────────────
console.log('NOONBELL1. The Noon Bell: a private ticket, one price at the bell, a trade at exactly that price')
{
  let { page, ctx, errs, w } = await open('bell', { connected: true }, '?play=bell')
  await page.waitForFunction(() => document.getElementById('nbLimVal') && /^0\.0\d{4}$/.test(nbLimVal.textContent), null, { timeout: 20000 })
  let b = await page.evaluate(() => ({ title: (document.querySelector('.nb-title') || {}).textContent, clock: nbClock.textContent, ctaShown: getComputedStyle(tbCta).display !== 'none',
    lim: nbLimVal.textContent, pin: nbPin.textContent, pinOff: nbPin.disabled, note: nbNote.textContent, legs: getComputedStyle(document.querySelector('.tb-leg')).display }))
  ok(b.title === 'The Noon Bell' && /^\d+:\d\d$/.test(b.clock), 'the bell page: a heading and a clock counting to the next bell', b)
  ok(b.lim === '0.04650' && b.legs === 'none', 'the limit starts at the outside price, to five decimals (four figures); the page\'s own amount boxes are hidden', b)
  ok(!b.ctaShown && b.pin === 'Pin my ticket' && !b.pinOff, 'before a bell there is nothing to sign: the page\'s button is hidden and "Pin my ticket" is ready', b)
  ok(w.sockets === 0 || !w.ws.some(m => m.type === 'game_orderCreate'), 'looking places nothing')
  // a generous ticket: buy 10 ℏ, paying up to the top of the band
  await page.click('.nb-chips button[data-q="10"]')
  await page.evaluate(() => { const r = nbLimit; r.value = r.max; r.dispatchEvent(new Event('input', { bubbles: true })) })
  b = await page.evaluate(() => ({ lim: nbLimVal.textContent, sentence: nbSentence.textContent, odds: nbOdds.textContent }))
  ok(b.lim === '0.04743' && /^Buy 10 ℏ, paying up to 0\.04743 each: at most 0\.4743 KUSD\.$/.test(b.sentence) && /generous/.test(b.odds), 'the ticket reads as a sentence, and says how it sits next to the outside price', b)
  await page.click('#nbPin')
  await page.waitForFunction(() => /^Your ticket is up/.test(nbNote.textContent), null, { timeout: 15000 })
  const said = w.ws.filter(m => m.type === 'game_chat')
  ok(said.length === 1 && said[0].text === '🔔 ticket buy 10 ℏ up to 0.04743' && JSON.stringify(said[0].to) === '["pbell"]',
    'the ticket goes as ONE chat line to the bell keeper alone, in the words the keeper reads (kbot/bell/bell-rule.js)', said)
  ok(!w.ws.some(m => m.type === 'game_orderCreate') && !(await page.evaluate(() => window.__wc.calls.some(c => /^signTx/.test(c)))), 'pinning a ticket places no order and asks the wallet nothing')
  await shot(page, 'bell-pinned')
  // the bell rings at 0.04660: the keeper's house stall order stands at exactly that price for 10 ℏ
  await page.evaluate(() => { const k = 'katomia.bell.ticket.v1', t = JSON.parse(localStorage.getItem(k)); t.bellAt = Date.now() - 1000; localStorage.setItem(k, JSON.stringify(t)) })
  w.game.players.pbell.orders = { 555001: { bundle: [{ accountId: HOUSE, asset: 'HBAR', amount: -1_000_000_000 }, { accountId: HOUSE, asset: KUSD, amount: 10 * 4660 * 10 }],
    timeInForce: 'GTD', expiresAt: Date.now() + 90e3, issuedAt: Date.now() } }
  await page.reload()
  await label(page, /^Trade at 0\.04660 now$/)
  b = await page.evaluate(() => ({ note: nbNote.textContent, ctaShown: getComputedStyle(tbCta).display !== 'none', pinOff: nbPin.disabled, hint: tbHint.textContent, lim: nbLimVal.textContent, adv: getComputedStyle(tbAdv).display }))
  ok(b.ctaShown && /^The bell rang at 0\.04660\. Your ticket crosses/.test(b.note) && b.pinOff, 'after the bell, a crossing ticket gets the page\'s button: "Trade at 0.04660 now"', b)
  ok(b.lim === '0.04743' && b.adv === 'none', 'after a reload the form still shows the ticket that is up (0.04743), and the page\'s Advanced rate is hidden', b)
  await shot(page, 'bell-rang')
  await page.click('#tbCta')
  await label(page, /^(Trade again|Rang! Check your wallet)$/, 25000).catch(() => {})
  await page.waitForFunction(() => !document.getElementById('tbReceipt').hidden, null, { timeout: 25000 }).catch(() => {})
  const o = w.order
  ok(o && o.timeInForce === 'FOK' && JSON.stringify(o.bundle) === JSON.stringify([{ accountId: ME, asset: KUSD, amount: -466000 }, { accountId: ME, asset: 'HBAR', amount: 1_000_000_000 }]),
    'the trade is one fill-or-kill at exactly the bell price: 0.466 KUSD for 10 ℏ (10 × 0.04660), not the ticket\'s 0.04743', { bundle: o && o.bundle, ui: await ui(page), sent: w.ws.map(m => m.type) })
  ok(w.checks.every(c => c[1]), 'the order is signed and the house stall\'s order meets it', w.checks.filter(c => !c[1]).map(c => c[0]))
  ok(w.saved.length === 1, 'the wallet signed once and the signature was handed in')
  ok(await page.evaluate(() => !document.getElementById('tbReceipt').hidden), 'a receipt shows when it settles')
  ok(await page.evaluate(() => localStorage.getItem('katomia.bell.ticket.v1') === null), 'the ticket is used up')
  await page.waitForTimeout(500)
  ok(await page.evaluate(() => getComputedStyle(tbCta).display === 'none' && nbPin.textContent === 'Pin my ticket'), 'afterwards nothing is left to sign: the page\'s button is hidden again and the next ticket can be pinned')
  await shot(page, 'bell-done')
  ok(errs.length === 0, 'no page errors', errs)
  await ctx.close()
  // an unverified player: the backend refuses the chat line, and the page says why and offers to verify
  ;({ page, ctx, errs, w } = await open('bell-noid', { connected: true }, '?play=bell'))
  await page.waitForFunction(() => document.getElementById('nbLimVal') && /^0\.0\d{4}$/.test(nbLimVal.textContent), null, { timeout: 20000 })
  await page.click('#nbPin')
  await page.waitForFunction(() => /verified/.test(nbNote.textContent), null, { timeout: 15000 })
  b = await page.evaluate(() => ({ note: nbNote.textContent, kept: localStorage.getItem('katomia.bell.ticket.v1'), pin: nbPin.textContent }))
  ok(/needs your account verified once/.test(b.note) && /Nothing was pinned/.test(b.note) && b.kept === null && b.pin === 'Pin my ticket', 'refused for an unverified account: it says so, keeps nothing, and the button stays "Pin my ticket"', b)
  ok(errs.length === 0, 'no page errors', errs)
  await ctx.close()
}

await browser.close(); server.close()
console.log(`\ntrade box in the browser: ${total - failed}/${total} passed`)
process.exit(failed ? 1 : 0)
