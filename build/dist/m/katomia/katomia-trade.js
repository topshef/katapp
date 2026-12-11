/* katomia-trade.js — TRADE-BOX1 (owner 2026-12-08, Monty B139): the simple trade view.
 * Rung 1: look only. Rung 2 (same day, green light): "Trade now".
 *
 * WHAT IT IS
 *   One question, answered from the live order book: "I give this, I want that, what would I get?"
 *   The Order Book Field Guide's trade box (8 Nov), first rung of the Simple Trade Ladder
 *   (https://claude.ai/artifact/VFyPKRhNAeeyHfPp7n3dmH). KIX klab-2 #9132 and #2726.
 *
 * WHY A SEPARATE PAGE AND SCRIPT
 *   kmigrate DIRECTION.md §3a (owner 2026-11-08): new ideas arrive as new views; the order-book page
 *   (game.php) stays as the reference and is not edited. So this file shares nothing with
 *   katomia-render-orders.js, and loads on trade.php only.
 *
 * LOOKING READS OVER HTTP AND NEVER THE SOCKET
 *   Looking must not seat anyone. The shared socket code (katomia-network.js) joins the circle as a
 *   player and auto-adds a connected wallet's accounts (ENTRY-AUTOADD1). On a book the demo bots and
 *   other sessions share, a page that only shows a rate should leave no trace. GET /game/<id> is the
 *   public view the backend built for this (RECENT-TRADES2, owner 2026-11-09: "the API can do it rather
 *   than load the websocket").
 *
 * TRADING STARTS ONLY AT A PRESS OF "Trade now"
 *   That press, and nothing before it, opens the game socket, seats the chosen wallet account, sends
 *   ONE order that fills in full now or is dropped (FOK, fill or kill; TRADE-FOK1, owner 2026-12-09: the
 *   page's "Fills now or not at all" is FOK; it was IOC, which may fill part), and asks the wallet to sign the matched
 *   transaction. The messages are the ones the order-book page sends (game_join, game_addAccount,
 *   game_orderCreate; /future txRead and txSave), written out again here rather than shared, so
 *   game.php and its scripts stay untouched (DIRECTION.md §3a). katomia-tickets.js set that precedent.
 *   The order is signed by the browser's intent key in the existing format 049f1b69; no backend change.
 *
 * The first half is pure maths (no DOM), exported for qa/trade/trade-box.test.mjs. The browser flow
 * is driven end to end, with a stand-in socket and wallet, by qa/board/tradebox.mjs.
 *
 * BRAND-NOTE (owner 2026-12-09): this two-party order view may be branded as something other than
 * Katomia and branched off later; the header and naming may change. Nothing to do yet; keep it in mind
 * while tweaking, and keep this view's code self-contained so it can move.
 */
(function(root){
  "use strict"

  // ── pure maths ─────────────────────────────────────────────────────────────────────────────────

  const HBAR = "HBAR"
  // a fungible token id or HBAR. An NFT ("0.0.x#serial") has no rate, so it is not a trade-box asset.
  function isFungibleId(a){ return a === HBAR || /^\d+\.\d+\.\d+$/.test(String(a)) }
  // HAGGLE-NFT1 (owner 2026-12-11, KIX klab-2 #4674): an NFT is "<token>#<serial>". The page only takes NFT offers in
  // when a game skin asks for that token (window.tbSkin.nft, Haggle with &nft=<token>); without it, nothing changes.
  function isNftId(a){ return /^\d+\.\d+\.\d+#\d+$/.test(String(a)) }
  function nftWanted(a){ try { const t = root.tbSkin && root.tbSkin.nft; return !!t && isNftId(a) && String(a).split("#")[0] === String(t) } catch(_){ return false } }

  // the (orderId, ratio) legs of one fill: same three shapes katomia-helpers.js fillLegs() reads
  function fillLegs(f){
    if(!f) return []
    if(Array.isArray(f.legs))
      return f.legs.filter(l => l && l.orderId != null)
        .map(l => ({ orderId: String(l.orderId), numerator: Number(l.numerator || 0), denominator: Number(l.denominator || 0) }))
    const legs = []
    if(f.orderId != null) legs.push({ orderId: String(f.orderId), numerator: Number(f.numerator || 0), denominator: Number(f.denominator || 0) })
    if(f.takerOrderId != null) legs.push({ orderId: String(f.takerOrderId), numerator: Number(f.takerNumerator || 0), denominator: Number(f.takerDenominator || 0) })
    return legs
  }

  // How much of an order is already spoken for, 0..1: fills that settled (kept on the order) plus
  // fills waiting for signatures (txPending). The order-book page subtracts the same two
  // (getSettledOrderFillRatio + getPendingOrderFillRatio), so both pages show the same size.
  function usedRatio(orderId, order, txPending){
    const id = String(orderId), seen = new Set()
    let used = 0
    const add = (key, fill) => {
      if(seen.has(key)) return
      seen.add(key)
      for(const leg of fillLegs(fill)) if(leg.orderId === id && leg.denominator > 0) used += leg.numerator / leg.denominator
    }
    for(const item of (order && order.settled) || []) add("s|" + item.fillId + "|" + (item.txid || ""), item)
    for(const [pch, tx] of Object.entries(txPending || {}))
      for(const fill of (tx && tx.source && tx.source.fills) || []) add("p|" + pch + "|" + fill.fillId, fill)
    return Math.min(1, Math.max(0, used))
  }

  // Every resting offer that is a plain swap of two fungible assets: one line the maker gives
  // (negative), one it wants (positive), both for the same account. Sizes are what is LEFT.
  // Left out, each for a reason:
  //   - expired orders (the book may still list one for a moment);
  //   - orders naming an account that is not seated in the circle. The backend accepts those with a
  //     warning (ZOMBIE-MATCH1) and nobody can sign for them, so a rate built on one would be false.
  function restingOffers(game, now){
    const out = []
    const seated = new Set(Object.values((game && game.accounts) || {}).map(a => String(a.accountId || a.label || "")))
    for(const [playerId, player] of Object.entries((game && game.players) || {})){
      for(const [orderId, order] of Object.entries((player && player.orders) || {})){
        const b = order && order.bundle
        if(!Array.isArray(b) || b.length !== 2) continue
        const give = b.find(l => Number(l.amount) < 0), want = b.find(l => Number(l.amount) > 0)
        if(!give || !want || String(give.accountId) !== String(want.accountId)) continue
        const ga = String(give.asset), wa = String(want.asset)
        if(!(isFungibleId(ga) || nftWanted(ga)) || !(isFungibleId(wa) || nftWanted(wa)) || ga === wa) continue
        if(order.expiresAt && Number(order.expiresAt) <= now) continue
        if(!seated.has(String(give.accountId))) continue
        const giveOrig = -Number(give.amount), wantOrig = Number(want.amount)
        if(!Number.isSafeInteger(giveOrig) || !Number.isSafeInteger(wantOrig)) continue   // raw units are whole numbers; anything else is not a real order
        const left = 1 - usedRatio(orderId, order, game.txPending)
        // round against the taker: a little less on offer, a little more asked
        const giveRaw = Math.floor(giveOrig * left), wantRaw = Math.ceil(wantOrig * left)
        if(giveRaw <= 0 || wantRaw <= 0) continue
        out.push({
          orderId: String(orderId), playerId, playerName: String((player && player.name) || ""),
          accountId: String(give.accountId),
          // raw = what is left; orig = the order as signed (the matcher compares prices on the originals)
          give: { asset: ga, raw: giveRaw, orig: giveOrig }, want: { asset: wa, raw: wantRaw, orig: wantOrig },
          price: wantOrig / giveOrig,   // raw units wanted per raw unit given
          tif: String(order.timeInForce || "")   // HAGGLE6: a fill-or-kill on the book is someone taking, not a price to rest on
        })
      }
    }
    return out
  }

  // the asset pairs that have offers, busiest first (a testnet book can hold several pairs)
  function pairsIn(offers){
    const m = new Map()
    for(const o of offers){
      const k = [o.give.asset, o.want.asset].sort().join("|")
      m.set(k, (m.get(k) || 0) + 1)
    }
    return [...m.entries()].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))
      .map(([k, n]) => ({ assets: k.split("|"), offers: n }))
  }

  // What someone giving `payRaw` of `payAsset` would get of `getAsset` from the offers resting now,
  // cheapest first. AN ESTIMATE, and the page says so: the engine fills at the resting order's
  // price in whole units and honours each order's minimum fill, which this does not model.
  function quote(offers, payAsset, getAsset, payRaw){
    const side = offers.filter(o => o.give.asset === getAsset && o.want.asset === payAsset)
      .sort((a, b) => a.price - b.price || (a.orderId < b.orderId ? -1 : 1))
    let left = Math.max(0, Math.floor(Number(payRaw) || 0)), got = 0
    const fills = []
    for(const o of side){
      if(left <= 0) break
      const pay = Math.min(left, o.want.raw)
      const get = Math.floor(o.give.raw * (pay / o.want.raw))   // rounded down: never promise a unit that may not come
      if(get <= 0) continue
      fills.push({ orderId: o.orderId, accountId: o.accountId, playerName: o.playerName, payRaw: pay, getRaw: get })
      left -= pay; got += get
    }
    return {
      getRaw: got, paidRaw: Math.max(0, Math.floor(Number(payRaw) || 0)) - left, unfilledRaw: left, fills,
      offers: side.length, best: side[0] || null,
      depthPayRaw: side.reduce((s, o) => s + o.want.raw, 0), depthGetRaw: side.reduce((s, o) => s + o.give.raw, 0)
    }
  }

  // raw units ⇄ what a person reads. Never more places than the token has; trailing zeros dropped.
  function toDisplay(raw, decimals){ return Number(raw) / Math.pow(10, decimals) }
  function toRaw(text, decimals){
    const v = Number(String(text).replace(/,/g, "").trim())
    return Number.isFinite(v) && v > 0 ? Math.round(v * Math.pow(10, decimals)) : 0
  }
  function fmtAmount(raw, decimals){
    return toDisplay(raw, decimals).toLocaleString("en-GB", { maximumFractionDigits: Math.min(decimals, 8), useGrouping: true })
  }
  // rates to four significant figures (Field Guide: "0.135446295544" is unreadable)
  function fmtRate(x){
    if(!Number.isFinite(x) || x <= 0) return "–"
    return Number(x.toPrecision(4)).toLocaleString("en-GB", { maximumSignificantDigits: 4 })
  }
  // TRADE-BOX1 R2a (owner, Monty B140: "why does it say 'about'?"). The rate an order will not go
  // below, to four figures ROUNDED DOWN. The page says "never at a worse rate than this", so the
  // figure shown must never be better than the order's real limit. The 1e-9 only stops a value that
  // is exactly on a four-figure step (0.1354) from slipping a step down through floating point.
  function fmtRateFloor(x){
    if(!Number.isFinite(x) || x <= 0) return "–"
    const p = Math.pow(10, Math.floor(Math.log10(x)) - 3)
    return Number((Math.floor(x / p + 1e-9) * p).toPrecision(4)).toLocaleString("en-GB", { maximumSignificantDigits: 4 })
  }
  // the limit an order from takerOrder() carries: what it wants for each one it gives, in display units
  function limitRate(order, payDecimals, getDecimals){
    if(!order || !(order.payRaw > 0)) return 0
    return toDisplay(order.wantRaw, getDecimals) / toDisplay(order.payRaw, payDecimals)
  }
  // one significant figure, rounded down: the opening amount, sized so the best offer can fill it
  function roundDown1(x){
    if(!(x > 0)) return 0
    const p = Math.pow(10, Math.floor(Math.log10(x)))
    return Math.floor(x / p) * p
  }
  // a plain decimal for the input box: no exponent (1e-7), no trailing zeros, no grouping commas
  function plainNumber(x, decimals){
    if(!(x > 0)) return ""
    return x.toFixed(Math.min(decimals, 18)).replace(/\.?0+$/, "")
  }

  // ── rung 2: the one order "Trade now" sends, and how to follow it ───────────────────────────────

  // The order signature format in use on the order book (backend katomiaOrderSig.js, the first of
  // its two registered lists). The id is the first 8 hex of sha256 of this list; the test recomputes it.
  const SIG_FIELDS = ["specVersion", "gameId", "network", "clientOrderId", "issuedAt", "bundleHash", "timeInForce", "minFill"]
  const SIG_SPEC = "049f1b69"
  // exactly what the intent key signs: these fields, in this order, JSON.stringify'd. The backend
  // rebuilds the same object from the stored order, so a field out of place is a failed signature.
  function sigPayload(f){
    const full = { specVersion: SIG_SPEC, gameId: f.gameId, network: f.network, clientOrderId: f.clientOrderId, issuedAt: f.issuedAt,
      bundleHash: f.bundleHash, timeInForce: f.timeInForce, minFill: f.minFill === undefined ? null : f.minFill }
    const out = {}
    for(const k of SIG_FIELDS) out[k] = full[k]
    return out
  }

  // The taker's order: GIVE AT MOST what the quote would spend, WANT AT LEAST what the WORST offer
  // the quote reached would pay for that. Why the worst and not the average: the matcher lets two
  // orders meet only if the taker's price is as good as the maker's (katomiaMarket.js priceCrosses),
  // so an order priced at the average would be refused by the last, dearer maker and under-fill.
  // Each fill still happens at that maker's own price, so cheaper makers give more than this minimum.
  // Whole-number maths (BigInt), rounded down: the order never asks for a unit the maker did not offer.
  // My own resting offers are left out: the matcher never crosses an account with itself.
  function takerOrder(offers, payAsset, getAsset, payRaw, accountId){
    const mine = String(accountId)
    const q = quote(offers.filter(o => o.accountId !== mine), payAsset, getAsset, payRaw)
    if(!q.fills.length || q.paidRaw <= 0) return null
    const worst = offers.find(o => o.orderId === q.fills[q.fills.length - 1].orderId)
    const want = (BigInt(q.paidRaw) * BigInt(worst.give.orig)) / BigInt(worst.want.orig)
    if(want <= 0n) return null
    return {
      // give line first, then want line, keys in this order: the signature covers this exact JSON
      bundle: [{ accountId: mine, asset: payAsset, amount: -q.paidRaw }, { accountId: mine, asset: getAsset, amount: Number(want) }],
      payRaw: q.paidRaw, wantRaw: Number(want), estimateRaw: q.getRaw, makers: q.fills.length, worstOrderId: worst.orderId
    }
  }

  // TRADE-OWNRATE1 (owner 2026-12-10, B174 9:42 "own rate, yes, one step at a time"; KIX klab-2 #7540): your own
  // worst rate, typed as "1 <give> = R <get>". A plain positive number only ("7.4", "0.1353"); anything else is no
  // rate, and the box uses its own, as with Advanced folded.
  function parseRate(text){
    const m = /^(\d+)(?:\.(\d+))?$/.exec(String(text == null ? "" : text).trim())
    if(!m) return null
    const n = BigInt(m[1] + (m[2] || ""))
    return n > 0n ? { n, k: (m[2] || "").length } : null
  }
  // the same order as takerOrder() (same give), wanting at least give × R. Whole numbers from the typed digits,
  // rounded UP, so the order's own rate is never worse than the one typed. Still fill or kill: if the book cannot
  // fill all of it at that rate or better, nothing fills and nothing rests.
  function withOwnRate(order, rateText, payDecimals, getDecimals){
    const r = parseRate(rateText)
    if(!order || !r) return null
    const num = BigInt(order.payRaw) * r.n * (10n ** BigInt(getDecimals))
    const den = (10n ** BigInt(r.k)) * (10n ** BigInt(payDecimals))
    const want = (num + den - 1n) / den
    if(want <= 0n || want > BigInt(Number.MAX_SAFE_INTEGER)) return null
    return { ...order, bundle: [order.bundle[0], { ...order.bundle[1], amount: Number(want) }], wantRaw: Number(want), ownRate: String(rateText).trim() }
  }

  // following the order in the circle's state (the socket's game_state)
  function myOrderIn(state, playerId, clientOrderId){
    const orders = (state && state.players && state.players[playerId] && state.players[playerId].orders) || {}
    for(const [id, o] of Object.entries(orders)) if(o && o.clientOrderId === clientOrderId) return { orderId: String(id), order: o }
    return null
  }
  // transactions waiting for signatures that this order is part of
  function myPending(state, clientOrderId){
    return ((state && state.tx && state.tx.pending) || []).filter(tx =>
      Object.values((tx && tx.source && tx.source.orders) || {}).some(o => o && o.clientOrderId === clientOrderId))
  }
  function settledTx(state, txid){
    return ((state && state.tx && state.tx.recent) || []).find(r => r && r.txid === txid && r.lifecycle && r.lifecycle.status === "SUCCESS") || null
  }
  // what one account gives (negative) and gets (positive) in a transaction, per asset, in raw units
  function myLegs(pchbasis, accountId){
    const acct = String(accountId), out = {}, t = (pchbasis && pchbasis.transfers) || {}
    for(const h of t.hbarTransfers || []) if(String(h.accountId) === acct) out[HBAR] = (out[HBAR] || 0) + Number(h.amount)
    for(const k of t.tokenTransfers || []) if(String(k.accountId) === acct) out[String(k.tokenId)] = (out[String(k.tokenId)] || 0) + Number(k.amount)
    for(const n of t.nftTransfers || []){   // HAGGLE-NFT1: one NFT is one unit of "<token>#<serial>"
      const a = String(n.tokenId) + "#" + String(n.serialNumber)
      if(String(n.senderAccountId) === acct) out[a] = (out[a] || 0) - 1
      if(String(n.receiverAccountId) === acct) out[a] = (out[a] || 0) + 1
    }
    return out
  }
  // when a transaction's signing window closes (ms since 1970), read from its id "payer@seconds.nanos"
  function txWindowEnd(tx){
    const m = /@(\d+)\.\d+$/.exec(String((tx && tx.txid) || ""))
    const secs = Number(tx && tx.validDurationSeconds)
    return m && secs > 0 ? (Number(m[1]) + secs) * 1000 : null
  }
  function hexToBytes(hex){
    const h = String(hex || "").replace(/^0x/, "")
    if(!h || h.length % 2 || /[^0-9a-f]/i.test(h)) return null
    const out = new Uint8Array(h.length / 2)
    for(let i = 0; i < out.length; i++) out[i] = parseInt(h.substr(i * 2, 2), 16)
    return out
  }

  // KEA-ORDERS1 (owner 2026-12-09: visibility first): which published ORDER deal each account trades under.
  // A deal catalogue (<site>/deals/index.json) lists deals; an order deal names its account in the constant
  // its transaction's `side` points at. → { "0.0.x": { dealId, name } }. Only rows of the given network and
  // role "order", only whole 64-hex ids, only an account that looks like one, and the first deal per account.
  function orderDealsByAccount(index, bodies, network){
    const out = {}
    for(const row of (index && index.deals) || []){
      const id = String((row && row.dealId) || "").toLowerCase()
      if(!row || row.role !== "order" || row.network !== network || !/^[0-9a-f]{64}$/.test(id)) continue
      const env = bodies && bodies[id], deal = env && env.deal
      if(!deal || String(env.dealId || id).toLowerCase() !== id) continue
      const side = deal.transaction && deal.transaction.side
      const acct = typeof side === "string" && deal.constants ? deal.constants[side] : null
      if(typeof acct !== "string" || !/^\d+\.\d+\.\d+$/.test(acct) || out[acct]) continue
      out[acct] = { dealId: id, name: String(row.name || deal.name || "") }
    }
    return out
  }

  // DEEPLINK1 (owner 2026-12-09, Monty B161): /trade/<circle>?give=<symbol or token id>&amount=<number> fills in
  // what you give and how much, so a test can be handed over as one link. It only fills the form: nothing trades
  // until "Trade now" is pressed. A malformed amount is ignored (the page's own opening amount stays).
  function deepLink(search){
    const q = new URLSearchParams(String(search || ""))
    const give = String(q.get("give") || "").trim(), amount = String(q.get("amount") || "").trim()
    if(!give && !amount) return null
    return { give: /^[A-Za-z0-9.ℏ_-]{1,32}$/.test(give) ? give : "", amount }
  }
  // a plain positive decimal, no more places than the token has, nothing absurd; "" otherwise
  function deepLinkAmount(text, decimals){
    const s = String(text || "").trim()
    if(!/^\d{1,12}(\.\d+)?$/.test(s)) return ""
    const places = (s.split(".")[1] || "").length
    if(places > (Number.isInteger(decimals) ? decimals : 0) || !(Number(s) > 0)) return ""
    return s
  }

  // VIS-ORDERS1 (owner 2026-12-09): the orders from these accounts still resting on this book, newest first. From the
  // public view of the book (no socket): an order is one account's lines; a fully settled or expired one is not open.
  function myOpenOrders(game, accounts, now){
    const mine = new Set((accounts || []).map(String)), out = []
    if(!mine.size || !game) return out
    for(const p of Object.values(game.players || {})) for(const [id, o] of Object.entries((p && p.orders) || {})){
      const b = (o && o.bundle) || []
      const acct = b.length ? String(b[0].accountId) : ""
      if(!b.length || !b.every(l => String(l.accountId) === acct) || !mine.has(acct)) continue
      if(o.expiresAt && Number(o.expiresAt) <= now) continue
      const filled = (o.settled || []).reduce((s, x) => s + ((Number(x.numerator) / Number(x.denominator)) || 0), 0)
      if(filled >= 1 - 1e-9) continue
      const give = b.find(l => Number(l.amount) < 0), want = b.find(l => Number(l.amount) > 0)
      if(!give || !want) continue
      out.push({ orderId: String(id), account: acct, tif: String(o.timeInForce || "GTC"), filled,
        give: { asset: String(give.asset), raw: -Number(give.amount) }, want: { asset: String(want.asset), raw: Number(want.amount) } })
    }
    return out.sort((a, b) => Number(b.orderId) - Number(a.orderId))
  }

  // SETTLED-AGO2 (owner 2026-12-09: "the ticking of seconds is distracting"): three plain bands, only to say the
  // result is recent. Under 10 s "just now", under a minute "moments ago", after that nothing: plain "Settled".
  function settledWhen(settledAt, now){
    const s = (now - settledAt) / 1000
    if(!(settledAt > 0) || !(s < 60)) return ""
    return s < 10 ? "just now" : "moments ago"
  }

  // NET-RATE1 (owner 2026-12-09): the rate the trade actually got, and how it compares with the quote the
  // person saw ("You get, at least": the order's own minimum). The order cannot fill worse, so it reads
  // "as quoted" or "N% better than quoted"; a worse figure is said plainly all the same, never hidden.
  function netRate(gaveRaw, gotRaw, payDecimals, getDecimals, quotedPayRaw, quotedWantRaw){
    const gave = toDisplay(gaveRaw, payDecimals), got = toDisplay(gotRaw, getDecimals)
    if(!(gave > 0) || !(got > 0)) return null
    const rate = got / gave
    const quoted = quotedPayRaw > 0 && quotedWantRaw > 0 ? toDisplay(quotedWantRaw, getDecimals) / toDisplay(quotedPayRaw, payDecimals) : 0
    if(!(quoted > 0)) return { rate, vs: "" }
    const pct = (rate / quoted - 1) * 100
    const vs = Math.abs(pct) < 0.05 ? "as quoted"
      : pct > 0 ? pct.toFixed(1) + "% better than quoted" : (-pct).toFixed(1) + "% worse than quoted"
    return { rate, vs }
  }

  // TX-TIMING1 (owner 2026-12-09, KIX klab-2 #2278): "Consensus reached in 1.2 s", from the pool's own clock:
  // when it handed the transaction to the network to when the network's receipt came back. Nothing when that
  // is unknown, or 10 s or more (the owner's call: real trades take about a second).
  function consensusText(timing){
    const ms = timing ? Number(timing.submitToReceiptMs) : NaN
    if(!(ms > 0 && ms < 10000)) return ""
    return "Consensus reached in " + (ms / 1000).toFixed(1) + " s"
  }

  const pure = { HBAR, isFungibleId, orderDealsByAccount, consensusText, netRate, ago, settledWhen, deepLink, deepLinkAmount, myOpenOrders, fillLegs, usedRatio, restingOffers, pairsIn, quote, toDisplay, toRaw, fmtAmount, fmtRate, fmtRateFloor, limitRate, roundDown1, plainNumber,
    SIG_FIELDS, SIG_SPEC, sigPayload, takerOrder, parseRate, withOwnRate, myOrderIn, myPending, settledTx, myLegs, txWindowEnd, hexToBytes }
  if(typeof module !== "undefined" && module.exports){ module.exports = pure; return }   // node: the test loads the maths only
  root.katomiaTrade = pure

  // ── the page ───────────────────────────────────────────────────────────────────────────────────

  const $ = id => document.getElementById(id)
  if(!$("tradeBox")) return   // loaded on a page that is not trade.php: do nothing

  const API = root.KAPI || "/hapi/katomia"
  const POLL_MS = 4000          // the bots re-quote every few seconds; faster buys nothing
  const SLOW_MS = 15000         // after three failed reads in a row
  const TRADES_EVERY = 3        // read the last settled trade on every third tick

  // /trade/<id> (router.js IDPAGE), or ?game=<id> like the other id pages
  function circleId(){
    const q = new URLSearchParams(location.search).get("game")
    if(q) return q
    const parts = location.pathname.split("/").filter(Boolean)
    const i = parts.indexOf("trade")
    return i >= 0 && parts[i + 1] ? decodeURIComponent(parts[i + 1]) : null
  }

  const S = {
    id: circleId(), game: null, offers: [], pairs: [], pair: null,   // pair: [assetA, assetB]
    pay: null, get: null,           // asset ids, the direction on screen
    typed: false,                   // true once the person has typed an amount: never overwrite it
    meta: {},                       // asset id → { symbol, name, decimals }
    lastOk: 0, fails: 0, tick: 0, lastTrade: null, timer: null,
    // rung 2
    accounts: [], account: null,    // wallet accounts on this circle's network, and the one trading
    balances: {}, balancesAt: 0,    // account's holdings (raw), from the backend's read-only preview
    walletTried: false,
    phase: "idle",                  // idle | wallet | seat | order | sign | settle | done | failed
    said: "", saidKind: "", receipts: [], saidAbove: false
  }
  const BUSY = new Set(["wallet", "seat", "order", "sign", "settle"])
  const LINK = deepLink(location.search)   // DEEPLINK1: applied once, when the page first shows the pair
  const CLOSED = Symbol("the signing window closed")   // SIGN-WINDOW1

  // RECEIPT-KEEP1 (owner 2026-12-11: "a receipt card still remains on the page after a transaction has gone through,
  // rather than just wiping the whole page"): on a phone the tab often reloads while you sign in the wallet, and the
  // receipt lived only in this page's memory. The cards are kept in this browser, per market, for 30 minutes after
  // they settle, and come back on a reload. × on a card, or the next trade, replaces them. Only what the card shows.
  const RC_KEY = "katomia.trade.receipts.v1", RC_KEEP_MS = 30 * 60_000
  function keepReceipts(){
    try {
      const all = JSON.parse(localStorage.getItem(RC_KEY) || "{}") || {}, now = Date.now()
      for(const k of Object.keys(all)) if(!(all[k] && now - all[k].at < RC_KEEP_MS)) delete all[k]
      const open = (S.receipts || []).filter(r => !r.closed)
      if(open.length) all[S.id] = { at: Math.max(...open.map(r => Number(r.settledAt) || now)), receipts: open }
      else delete all[S.id]
      localStorage.setItem(RC_KEY, JSON.stringify(all))
    } catch(_){}
  }
  // RECEIPT-KEEP2: a trade signed and handed in, until this page knows how it ended (10 minutes at most)
  const IF_KEY = "katomia.trade.inflight.v1", IF_KEEP_MS = 10 * 60_000
  function inflightAll(){ try { return JSON.parse(localStorage.getItem(IF_KEY) || "{}") || {} } catch(_){ return {} } }
  function keepInflight(f){ try { const all = inflightAll(); all[S.id] = { ...f, at: Date.now() }; localStorage.setItem(IF_KEY, JSON.stringify(all)) } catch(_){} }
  function dropInflight(){ try { const all = inflightAll(); delete all[S.id]; localStorage.setItem(IF_KEY, JSON.stringify(all)) } catch(_){} }
  function inflight(){
    const f = inflightAll()[S.id]
    return f && Date.now() - Number(f.at) < IF_KEEP_MS && Array.isArray(f.txids) && f.txids.length && f.acct && f.pay && f.get && f.net ? f : null
  }
  // RECEIPT-DIAG1 (owner 2026-12-11: "add front-end diagnostics the backend can receive"): each step of a trade
  // says what happened to window.kdiag (katomia-kdiag-lite.js sends them to /diag once the wallet is asked to sign,
  // with "send diagnostics" on). Ids and outcomes only; never a key or a signature.
  const diag = (msg, data) => { try { if(typeof root.kdiag === "function") root.kdiag(msg, data) } catch(_){} }
  // RECEIPT-KEEP3: transactions this browser has already shown a receipt for (an hour), so the backstop below never
  // shows one twice, nor one you closed
  const SEEN_KEY = "katomia.trade.seen.v1"
  function seenAll(){ try { return JSON.parse(localStorage.getItem(SEEN_KEY) || "{}") || {} } catch(_){ return {} } }
  function markSeen(txids){
    try {
      const all = seenAll(), now = Date.now()
      for(const k of Object.keys(all)) if(now - Number(all[k]) > 3600e3) delete all[k]
      for(const t of txids) all[t] = now
      localStorage.setItem(SEEN_KEY, JSON.stringify(all))
    } catch(_){}
  }
  function keptReceipts(){
    try {
      const k = (JSON.parse(localStorage.getItem(RC_KEY) || "{}") || {})[S.id]
      if(!k || !(Date.now() - Number(k.at) < RC_KEEP_MS) || !Array.isArray(k.receipts)) return []
      return k.receipts.filter(r => r && typeof r.txid === "string" && Array.isArray(r.txs) && !r.closed)
    } catch(_){ return [] }
  }

  // token details. HBAR is fixed; the rest come from the backend's cached mirror read. Names on
  // Hedera are not unique, so the page always shows the id beside the symbol.
  S.meta[HBAR] = { symbol: "ℏ", name: "HBAR", decimals: 8 }

  // KEA-ORDERS1: the published order deals, read once from this site's catalogue (the /deals/ pages are
  // the same on lab1 and labs). Never in the way of a trade: any failure is simply no line on the receipt.
  let ORDER_DEALS = null
  function loadOrderDeals(network){
    if(ORDER_DEALS) return ORDER_DEALS
    ORDER_DEALS = (async () => {
      try {
        const r = await fetch("/deals/index.json", { headers: { accept: "application/json" } })
        if(!r.ok) return {}
        const index = await r.json(), bodies = {}
        const rows = ((index && index.deals) || []).filter(d => d && d.role === "order" && d.network === network && /^[0-9a-f]{64}$/.test(String(d.dealId || "")))
        await Promise.all(rows.slice(0, 20).map(async d => {
          try { const b = await fetch("/deals/" + d.dealId + ".json"); if(b.ok) bodies[d.dealId] = await b.json() } catch(_){}
        }))
        return orderDealsByAccount(index, bodies, network)
      } catch(_){ return {} }
    })()
    return ORDER_DEALS
  }
  async function loadMeta(asset, network){
    if(S.meta[asset]) return S.meta[asset]
    if(isNftId(asset)){   // HAGGLE-NFT1: the token's details, and this one's serial; whole units
      const [tok, serial] = String(asset).split("#"), base = await loadMeta(tok, network)
      return (S.meta[asset] = { symbol: base.symbol + " #" + serial, name: base.name, decimals: 0, nft: true, token: tok, serial: Number(serial) })
    }
    const key = "ktradeMeta:" + network + ":" + asset
    try { const c = JSON.parse(sessionStorage.getItem(key) || "null"); if(c && Number.isInteger(c.decimals)){ S.meta[asset] = c; return c } } catch(_){}
    const r = await fetch(API + "/enrich?network=" + encodeURIComponent(network) + "&tokenId=" + encodeURIComponent(asset))
    if(!r.ok) throw new Error("token details " + r.status)
    const t = (await r.json()).token_class || {}
    const decimals = Number(t.decimals)
    if(!Number.isInteger(decimals) || decimals < 0 || decimals > 18) throw new Error("token details: no decimals for " + asset)
    const m = { symbol: String(t.symbol || asset), name: String(t.name || ""), decimals }
    S.meta[asset] = m
    try { sessionStorage.setItem(key, JSON.stringify(m)) } catch(_){}
    return m
  }

  function show(el, on){ el.hidden = !on }
  function status(text, kind){
    const s = $("tbStatus")
    s.textContent = text || ""
    s.dataset.kind = kind || ""
    show(s, !!text)
  }
  function ago(ms){
    const s = Math.max(0, Math.round((Date.now() - ms) / 1000))
    if(s < 5) return "just now"
    if(s < 90) return s + " s ago"
    if(s < 5400) return Math.round(s / 60) + " min ago"
    return Math.round(s / 3600) + " h ago"
  }

  // pick the pair and direction to show. Keeps the person's choice while that pair still has offers.
  function choosePair(){
    const want = new URLSearchParams(location.search).get("pair")   // optional ?pair=0.0.a|0.0.b
    const has = p => S.pairs.some(x => x.assets.join("|") === p.join("|"))
    // NOONBELL1: a game skin may name its own pair (The Noon Bell's book is empty between bells); it stands with no offers
    let own = null
    try { const sp = root.tbSkin && root.tbSkin.pair; if(Array.isArray(sp) && sp.length === 2) own = sp.map(String).sort() } catch(_){}
    if(S.pair && (has(S.pair) || (own && S.pair.join("|") === own.join("|")))) return
    if(BUSY.has(S.phase)) return   // never swap the pair under a trade in flight
    const asked = want ? want.split("|").sort() : null
    S.pair = asked && has(asked) ? asked : own ? own : (S.pairs[0] ? S.pairs[0].assets : null)
    if(S.pair){ S.pay = S.pair[0]; S.get = S.pair[1]; S.typed = false }
  }

  function renderPairPicker(){
    const sel = $("tbPair")
    show($("tbPairRow"), S.pairs.length > 1)
    if(S.pairs.length < 2) return
    const cur = S.pair ? S.pair.join("|") : ""
    sel.textContent = ""
    for(const p of S.pairs){
      const o = document.createElement("option")
      o.value = p.assets.join("|")
      o.textContent = p.assets.map(a => (S.meta[a] && S.meta[a].symbol) || a).join(" ⇄ ") + " (" + p.offers + ")"
      if(o.value === cur) o.selected = true
      sel.appendChild(o)
    }
  }

  // the offers a trade from this account could meet (never the account's own)
  function offersForMe(){ return S.account ? S.offers.filter(o => o.accountId !== S.account) : S.offers }

  // TRADE-NAV1 (owner 2026-12-10, J17): the trade page wears the circle page's header: no wordmark, and the same
  // pill that drops down your tables (katomia-switcher.js). The switcher asks the page which table and network
  // it is on; here that is this space and its own network. Text only, built as nodes.
  root.katomiaCircleSlug = () => S.id || ""
  root.katomiaCircleNet = () => (S.game && S.game.network) || ""
  if(!root.katomiaNetLabel) root.katomiaNetLabel = n => ({ testnet: "TESTNET", mainnet: "MAINNET", playnet: "PLAYNET" }[n] || String(n || "").toUpperCase())
  function renderPill(){
    const el = $("boardAudience")
    if(!el || !S.game) return
    const net = S.game.network || "", key = net + "|" + S.id
    if(el.dataset.drawn === key){ el.hidden = false; return }
    el.textContent = ""
    if(net){
      const n = document.createElement("span"); n.className = "kaud-net"; n.dataset.net = net; n.textContent = root.katomiaNetLabel(net)
      el.appendChild(n); el.appendChild(document.createTextNode(" "))
    }
    const s = document.createElement("span"); s.className = "kaud-slug"; s.textContent = S.id
    const c = document.createElement("span"); c.className = "kaud-caret"; c.setAttribute("aria-hidden", "true"); c.textContent = "▾"
    el.appendChild(s); el.appendChild(c)
    const name = S.game.profile && S.game.profile.name
    if(name) el.title = name + " (" + S.id + ")"
    el.dataset.drawn = key
    el.hidden = false
  }

  function render(){
    const g = S.game
    if(!g) return
    renderPill()
    $("tbCircle").textContent = (g.profile && g.profile.name) || S.id
    $("tbBook").href = "/game/" + encodeURIComponent(S.id)
    $("tbBook").textContent = "Full order book"

    const isBook = g.config && g.config.tradingMode === "orderBook"
    // owner 2026-12-09: with the trade box showing, the full order book link is for nerd mode only. It stays
    // for everyone when it is the way on: a circle with no order book, or a book with nothing resting.
    $("tbBook").classList.toggle("nerd-only", !!(isBook && S.pair))
    show($("tbForm"), isBook && !!S.pair)
    if(!isBook){
      status("This circle trades by proposals, not an order book, so there is no rate to show.", "info")
      $("tbBook").href = "/board/" + encodeURIComponent(S.id)
      $("tbBook").textContent = "Open the circle"
      return
    }
    if(!S.pair){ status("Nobody has an offer resting here right now. Come back in a moment, or open the full order book.", "info"); return }

    // DEEPLINK1: the link's direction and amount, once, as soon as both tokens' details are known
    if(LINK && !LINK.done && S.meta[S.pay] && S.meta[S.get] && !BUSY.has(S.phase)){
      LINK.done = true
      const want = LINK.give.toLowerCase()
      const is = a => !!want && (a.toLowerCase() === want || String(S.meta[a].symbol || "").toLowerCase() === want)
      if(is(S.get) && !is(S.pay)){ const p = S.pay; S.pay = S.get; S.get = p }
      const amt = deepLinkAmount(LINK.amount, S.meta[S.pay].decimals)
      if(amt){ $("tbPayAmt").value = amt; S.typed = true }
    }

    const mp = S.meta[S.pay], mg = S.meta[S.get]
    if(!mp || !mg){ status("Reading token details…", "info"); show($("tbForm"), false); return }

    renderPairPicker()
    $("tbTitle").textContent = mp.symbol + " ⇄ " + mg.symbol
    $("tbPayAsset").textContent = mp.symbol;  $("tbPayId").textContent = S.pay === HBAR ? "HBAR" : S.pay
    $("tbGetAsset").textContent = mg.symbol;  $("tbGetId").textContent = S.get === HBAR ? "HBAR" : S.get

    const busy = BUSY.has(S.phase)
    const input = $("tbPayAmt")
    input.disabled = busy; $("tbFlip").disabled = busy; $("tbPair").disabled = busy; $("tbAcct").disabled = busy
    const offers = offersForMe()
    // opening amount: what the best offer can fill, to one figure, so the first number shown is real
    if(!S.typed && !busy && document.activeElement !== input){
      const first = quote(offers, S.pay, S.get, 0).best
      const open = first ? roundDown1(toDisplay(first.want.raw, mp.decimals)) : 0
      input.value = plainNumber(Number(open.toPrecision(1)), mp.decimals)
    }
    const payRaw = toRaw(input.value, mp.decimals)
    const q = quote(offers, S.pay, S.get, payRaw)

    // AT-LEAST1 (owner 2026-12-09): "You get, at least" shows the minimum the order itself asks for, worked out by
    // the same takerOrder() that "Trade now" sends, from the same book, so the page cannot promise more than the
    // order asks. The order fills at that or better, or not at all; with several makers it often gets more.
    // Before a wallet is connected there is no account of mine to leave out.
    const bookLim = payRaw > 0 ? takerOrder(S.offers, S.pay, S.get, payRaw, S.account || "") : null
    // TRADE-OWNRATE1: with Advanced open and a rate typed, the amount and the line below follow your rate
    const own = ownRateText()
    const lim = own && bookLim ? withOwnRate(bookLim, own, mp.decimals, mg.decimals) : bookLim
    $("tbGetAmt").textContent = lim && lim.wantRaw > 0 ? fmtAmount(lim.wantRaw, mg.decimals) : "–"
    const limEl = $("tbLimit")
    if(lim && lim.ownRate){
      limEl.textContent = "Your rate: never worse than 1 " + mp.symbol + " = " + lim.ownRate + " " + mg.symbol
        + ". If the book can't fill all of it at that rate or better, nothing fills."
      show(limEl, true)
    } else if(lim){
      limEl.textContent = "Never at a worse rate than 1 " + mp.symbol + " = " + fmtRateFloor(limitRate(lim, mp.decimals, mg.decimals)) + " " + mg.symbol
        + ". Anything that can't fill at that rate or better is dropped."
      show(limEl, true)
    } else show(limEl, false)
    renderAdvanced(mp, mg, bookLim)
    if(q.best){
      const rate = toDisplay(q.best.give.raw, mg.decimals) / toDisplay(q.best.want.raw, mp.decimals)   // get per pay
      $("tbRate").textContent = "1 " + mp.symbol + " = " + fmtRate(rate) + " " + mg.symbol
      $("tbRateInv").textContent = "1 " + mg.symbol + " = " + fmtRate(1 / rate) + " " + mp.symbol
      $("tbFrom").textContent = q.fills.length > 1 ? "from " + q.fills.length + " offers" : (q.offers === 1 ? "the only offer" : "best of " + q.offers + " offers")
    } else {
      $("tbRate").textContent = "Nobody is offering " + mg.symbol + " for " + mp.symbol + " right now"
      $("tbRateInv").textContent = ""
      $("tbFrom").textContent = ""
    }

    // who is on the other side: names come from the circle, ids from the order. Text only.
    const other = $("tbOther")
    other.textContent = ""
    const seen = new Set()
    for(const f of q.fills){
      if(seen.has(f.accountId)) continue
      seen.add(f.accountId)
      const row = document.createElement("div"), b = document.createElement("b"), id = document.createElement("span")
      row.className = "tb-party"
      b.textContent = f.playerName || "A trader"
      id.className = "tb-id"; id.textContent = f.accountId
      row.appendChild(b); row.appendChild(id)
      other.appendChild(row)
    }
    show($("tbOtherRow"), seen.size > 0)

    // say plainly when the book cannot fill the amount
    const note = $("tbNote")
    if(payRaw > 0 && q.offers > 0 && q.unfilledRaw > 0){
      note.textContent = "Only " + fmtAmount(q.depthGetRaw, mg.decimals) + " " + mg.symbol + " is on offer right now (for "
        + fmtAmount(q.depthPayRaw, mp.decimals) + " " + mp.symbol + "). The rest of your amount would not fill."
      show(note, true)
    } else show(note, false)

    renderAccount(mp)
    renderCta(mp, payRaw, q)
    status("", "")
    renderFresh()
    // HANDSHAKE1 (owner 2026-12-11): a game skin (katomia-handshake.js, only with ?play=handshake) frames this same
    // trade. It gets a read-only view after every render and can never stop a trade: any error in it is dropped.
    if(root.tbSkin && typeof root.tbSkin.render === "function"){
      const names = [...new Set(q.fills.map(f => f.playerName).filter(Boolean))]
      try {
        root.tbSkin.render(Object.freeze({
          phase: S.phase, busy: BUSY.has(S.phase), pay: S.pay, get: S.get, pair: S.pair ? S.pair.slice() : null,
          paySym: mp.symbol, symbols: { [S.pay]: mp.symbol, [S.get]: mg.symbol },
          signLeft: S.phase === "sign" && S.signEnd ? Math.max(0, Math.ceil((S.signEnd - Date.now()) / 1000)) : null,
          otherName: names.join(" + "), receipts: S.receipts.map(r => ({ txid: r.txid })),
          have: S.balances[S.pay] == null ? null : Number(S.balances[S.pay]),   // HAGGLE-NFT3: what the account holds of what it pays
          // HAGGLE1: the resting offers, as copies, and each token's decimals and symbol
          offers: S.offers.map(x => ({ orderId: x.orderId, playerName: x.playerName, accountId: x.accountId, give: { ...x.give }, want: { ...x.want } })),
          meta: { [S.pay]: { ...mp }, [S.get]: { ...mg } }, account: S.account
        }))
      } catch(_){}
    }
  }

  // the account that would trade, and what it holds of the asset being given
  function renderAccount(mp){
    const sel = $("tbAcct")
    show($("tbAcctRow"), S.accounts.length > 0)
    if(!S.accounts.length) return
    if(sel.options.length !== S.accounts.length || [...sel.options].some((o, i) => o.value !== S.accounts[i])){
      sel.textContent = ""
      for(const a of S.accounts){ const o = document.createElement("option"); o.value = a; o.textContent = a; sel.appendChild(o) }
    }
    sel.value = S.account || ""
    const have = S.balances[S.pay]
    $("tbBal").textContent = have == null ? "" : "has " + fmtAmount(have, mp.decimals) + " " + mp.symbol
  }

  // SIGN-WINDOW1 (owner, B160): while the wallet is asked, the seconds left before the matched
  // transaction's window closes; after that nothing can settle, so the page stops waiting.
  function signText(){
    const left = S.signEnd ? Math.max(0, Math.ceil((S.signEnd - Date.now()) / 1000)) : null
    return "Matched. Sign the transaction in your wallet; nothing moves until you do." + (left != null ? " " + left + " s left." : "")
  }

  // one button, whose label is the next step (Order Book Field Guide). It is never left looking
  // pressable when a press would do nothing, and never shows a step that is not really happening.
  function renderCta(mp, payRaw, q){
    const b = $("tbCta"), hint = $("tbHint")
    const have = S.balances[S.pay]
    let label = "Trade now", on = true, text = "Fills now or not at all. Your wallet will ask you to sign once."
    if(S.phase === "wallet"){ label = "Opening your wallet…"; on = false; text = "Approve the connection in your wallet." }
    else if(S.phase === "seat"){ label = "Taking a seat…"; on = false; text = "Adding " + (S.account || "your account") + " to this circle." }
    else if(S.phase === "order"){ label = "Placing your order…"; on = false; text = "Waiting for the book to match it." }
    else if(S.phase === "sign"){ label = "Check your wallet"; on = false; text = signText() }
    else if(S.phase === "settle"){ label = "Signed. Settling…"; on = false; text = "Waiting for the other side's signature and the network." }
    else if(!root.WC){ label = "Wallet not available"; on = false; text = "The wallet connector did not load on this page. Reload, or trade from the full order book." }
    else if(!S.account){ label = "Connect wallet"; text = "Looking needs no wallet. Connect one to trade." }
    else if(!(payRaw > 0)){ on = false; text = "Type the amount you want to give." }
    // HAGGLE-NFT3: a skin that plans its own orders (Haggle's offers rest for the keeper to take) is not judged by what
    // fills now: an offer under an NFT's ask never fills at once, and the skin sends nothing without a ticket
    else if(!q.fills.length && !(root.tbSkin && typeof root.tbSkin.plan === "function")){ on = false; text = "Nothing on offer for that right now." }
    else if(have != null && payRaw > have){ on = false; text = S.account + " has " + fmtAmount(have, mp.decimals) + " " + mp.symbol + ", which is less than this amount." }
    else if(S.phase === "done") label = "Trade again"
    else if(S.phase === "failed") label = "Try again"
    // HANDSHAKE1: a game skin may word the button its own way ("Shake on it"); what a press does is unchanged
    if(root.tbSkin && typeof root.tbSkin.label === "function"){ try { label = root.tbSkin.label(label, S.phase) || label } catch(_){} }
    b.textContent = label
    b.disabled = !on
    // HAGGLE1: and the line under it, where a game's step is not "fill now or not at all"
    if(root.tbSkin && typeof root.tbSkin.hint === "function"){ try { text = root.tbSkin.hint(text, S.phase) || text } catch(_){} }
    // while a step is running the hint is the step; otherwise the last outcome (if any) stays readable
    hint.textContent = text
    const out = $("tbSaid")
    out.textContent = S.said
    out.dataset.kind = S.saidKind
    // RESULT-CARD1: with a receipt, the card's header says it; RECEIPT-PERTX1: unless only part of it settled,
    // which the cards (one per settled transaction) cannot say on their own
    show(out, !!S.said && !BUSY.has(S.phase) && (!S.receipts.length || S.saidAbove))
    renderReceipt()
    renderMine()
  }

  // VIS-ORDERS1: your open orders on this book, only while a wallet is connected. Text only, never markup.
  function renderMine(){
    const box = $("tbMine"), list = $("tbMineList"), head = $("tbMineH")
    show(box, S.accounts.length > 0)
    if(!S.accounts.length) return
    const rows = myOpenOrders(S.game, S.accounts, Date.now())
    const amt = (a) => { const m = S.meta[a.asset]; return m ? fmtAmount(a.raw, m.decimals) + " " + m.symbol : a.raw + " (" + a.asset + ")" }
    head.textContent = rows.length ? "Your open orders on this book" : "Your open orders on this book: none"
    const key = rows.map(r => r.orderId + ":" + r.filled.toFixed(4)).join(",")
    if(list.dataset.key === key) return
    list.dataset.key = key
    while(list.firstChild) list.removeChild(list.firstChild)
    for(const r of rows){
      const li = document.createElement("li")
      li.appendChild(document.createTextNode("Gives " + amt(r.give) + " · wants " + amt(r.want) + " · "))
      const c = document.createElement("code"); c.textContent = r.tif; c.title = TIF_WORDS[r.tif] || r.tif; li.appendChild(c)
      if(r.filled > 0) li.appendChild(document.createTextNode(" · " + Math.round(r.filled * 100) + "% filled"))
      li.appendChild(document.createTextNode(" · " + r.account + " · "))
      const a = document.createElement("a")
      a.href = "/game/" + encodeURIComponent(S.id); a.textContent = "order " + r.orderId + " on the full order book"
      li.appendChild(a)
      list.appendChild(li)
    }
  }
  const TIF_WORDS = { GTC: "Good till cancelled", GTD: "Good till date", IOC: "Immediate or cancel", FOK: "Fill or kill" }

  // RESULT-CARD1: the outcome is the card's header, "✓ Settled", with the details under it.
  // SETTLED-AGO1/2 (owner 2026-12-09): and whether it is recent, so coming back from the wallet app it is plain
  // this is the trade just made: "Settled just now", "Settled moments ago", then plain "Settled" (settledWhen).
  // TRADE-OWNRATE1: your rate counts only while Advanced is open and holds a plain number; folded, the box is as before
  function ownRateText(){
    const d = $("tbAdv"), v = String(($("tbAdvRate") || {}).value || "").trim()
    return d && d.open && parseRate(v) ? v : ""
  }
  function renderAdvanced(mp, mg, bookLim){
    const d = $("tbAdv")
    if(!d) return
    $("tbAdvPay").textContent = mp.symbol; $("tbAdvGet").textContent = mg.symbol
    const input = $("tbAdvRate"), v = input.value.trim()
    input.disabled = BUSY.has(S.phase)
    input.placeholder = bookLim ? fmtRateFloor(limitRate(bookLim, mp.decimals, mg.decimals)) : ""
    $("tbAdvNote").textContent = v && !parseRate(v)
      ? "Type a plain number, like 7.4. Until then the book's rate above is used."
      : "Empty: the book's rate. Fill or kill: all of it at your rate or better, or nothing. Nothing waits on the book."
  }

  // RECEIPT-PERTX1 (owner 2026-12-10, KIX klab-2 #8534; B174 "one receipt per transaction … a card, you can X
  // close them"): one card per settled transaction, each with its own numbers, so every card matches one
  // transaction on HashScan. The page's own card (#tbReceipt, its ids kept) is the first; a trade that settled
  // in more (rare: more than nine parties) takes a copy of it per further transaction. Every card has an ×.
  function receiptCards(){
    const first = $("tbReceipt"), list = S.receipts || []
    const copies = [...first.parentNode.querySelectorAll(".tb-result[data-rc-copy]")]
    while(copies.length > Math.max(0, list.length - 1)) copies.pop().remove()
    while(copies.length < list.length - 1){
      const c = first.cloneNode(true)
      c.removeAttribute("id"); c.dataset.rcCopy = "1"
      c.querySelectorAll("[id]").forEach(e => e.removeAttribute("id"))
      c.querySelectorAll("[aria-live]").forEach(e => e.removeAttribute("aria-live"))   // the first card speaks for them
      ;(copies[copies.length - 1] || first).after(c)
      copies.push(c)
    }
    return [first, ...copies]
  }
  const part = (card, name) => card.querySelector('[data-rc="' + name + '"]')

  // this is the trade just made: "Settled just now", "Settled moments ago", then plain "Settled" (settledWhen);
  // with several transactions each card says which it is ("1 of 2")
  function fillHead(card, r, i, n){
    const head = part(card, "head"), said = String(S.said || "")
    const when = settledWhen(r.settledAt, Date.now())
    const text = "✓ Settled" + (when ? " " + when : "") + (n > 1 ? " · " + (i + 1) + " of " + n : "")
    if(head.textContent !== text) head.textContent = text
    head.dataset.kind = "good"
    head.dataset.said = said
  }
  function renderHead(){
    const list = S.receipts || []
    if(!list.length) return
    receiptCards().forEach((card, i) => fillHead(card, list[i], i, list.length))
  }

  function renderReceipt(){
    const list = S.receipts || [], cards = receiptCards()
    show($("tbReceipt"), list.length > 0 && !list[0].closed)
    list.forEach((r, i) => fillCard(cards[i], r, i, list.length))
  }

  function fillCard(card, r, i, n){
    card.dataset.rcI = String(i)
    show(card, !r.closed)
    if(r.closed) return
    fillHead(card, r, i, n)
    const rt = part(card, "rate")   // NET-RATE1
    rt.textContent = r.rate || ""
    show(rt, !!r.rate); show(part(card, "rateT"), !!r.rate)
    part(card, "gave").textContent = r.gave
    part(card, "got").textContent = r.got
    part(card, "with").textContent = r.withWhom
    // KEA-ORDERS1: the deal each other account signs under, when it is published; a link, written as text
    const dd = part(card, "deal"), dt = part(card, "dealT"), deals = r.deals || []
    while(dd.firstChild) dd.removeChild(dd.firstChild)
    deals.forEach((d, j) => {
      if(j) dd.appendChild(document.createElement("br"))
      dd.appendChild(document.createTextNode(d.account + " signs under "))
      const l = document.createElement("a")
      l.href = "/deal/?id=" + encodeURIComponent(d.dealId); l.target = "_blank"; l.rel = "noopener"
      l.textContent = "deal " + d.dealId.slice(0, 8) + "…"
      l.title = d.name || "the published deal"
      dd.appendChild(l)
    })
    show(dt, deals.length > 0); show(dd, deals.length > 0)
    const ct = part(card, "time")   // TX-TIMING1
    ct.textContent = r.consensus || ""
    show(ct, !!r.consensus)
    // RECEIPT-ROW1 (owner 2026-12-09): a "Receipt" row whose link is the word KPay (kpay.uk), and under it the
    // transaction id itself, linked to HashScan: both links, nothing said twice, and the id stays on screen
    // for anyone recording it. Only our own links (kpay.uk, hashscan.io), written as text.
    const tx = part(card, "tx"), kp = part(card, "kpay")
    const txs = (r.txs || []).filter(t => /^https:\/\/hashscan\.io\//.test(t.link))
    const link = (href, text, title) => {
      const l = document.createElement("a")
      l.href = href; l.target = "_blank"; l.rel = "noopener"; l.title = title; l.textContent = text
      return l
    }
    while(tx.firstChild) tx.removeChild(tx.firstChild)
    while(kp.firstChild) kp.removeChild(kp.firstChild)
    let kpays = 0
    txs.forEach((t, j) => {
      if(j) tx.appendChild(document.createElement("br"))
      const a = link(t.link, t.txid, "The transaction on HashScan"); a.className = "tb-id"
      tx.appendChild(a)
      if(/^https:\/\/kpay\.uk\/tx\//.test(t.kpay || "")){
        if(kpays++) kp.appendChild(document.createTextNode(" · "))
        kp.appendChild(link(t.kpay, txs.length > 1 ? "KPay " + (j + 1) : "KPay", "The receipt on kpay.uk"))
      }
    })
    show(tx, txs.length > 0)
    show(kp, kpays > 0); show(part(card, "kpayT"), kpays > 0)
  }

  // TX-TIMING1: the pool's timing for a settled transaction; its receipt may take a moment to be readable
  async function readConsensus(net, txid){
    for(let i = 0; i < 4; i++){
      try {
        const r = await fetch("/future/?action=txRead&network=" + encodeURIComponent(net) + "&txid=" + encodeURIComponent(txid))
        const j = await r.json()
        const t = (j && j.result && j.result.timing) || (j && j.timing) || null
        if(t && t.submitToReceiptMs != null) return consensusText(t)
      } catch(_){}
      await new Promise(res => setTimeout(res, 1500))
    }
    return ""
  }

  function renderFresh(){
    const f = $("tbFresh")
    const parts = []
    if(S.lastOk) parts.push("Book read " + ago(S.lastOk))
    if(S.lastTrade && S.lastTrade.settledAt) parts.push("last trade settled " + ago(S.lastTrade.settledAt))
    f.textContent = parts.join(" · ")
    const a = $("tbLastTx")
    const ok = S.lastTrade && /^https:\/\/hashscan\.io\//.test(String(S.lastTrade.hashscan || ""))   // only our own explorer links
    if(ok) a.href = S.lastTrade.hashscan
    show(a, !!ok)
  }

  async function readBook(){
    const r = await fetch(API + "/game/" + encodeURIComponent(S.id), { headers: { accept: "application/json" } })
    if(r.status === 404) throw Object.assign(new Error("There is no circle called " + S.id + "."), { final: true })
    if(r.status === 403) throw Object.assign(new Error("That circle is private, so its book cannot be shown here."), { final: true })
    if(!r.ok) throw new Error("book " + r.status)
    const d = await r.json()
    // belt and braces: a proxy that flattens the status still carries the backend's own refusal
    if(d && d.ok === false && /not found/i.test(String(d.error || ""))) throw Object.assign(new Error("There is no circle called " + S.id + "."), { final: true })
    if(d && d.ok === false && /private/i.test(String(d.error || ""))) throw Object.assign(new Error("That circle is private, so its book cannot be shown here."), { final: true })
    if(!d || !d.game) throw new Error("book: empty answer")
    S.game = d.game
    S.offers = restingOffers(d.game, Date.now())
    S.pairs = pairsIn(S.offers)
    choosePair()
    if(S.pair) await Promise.all(S.pair.map(a => loadMeta(a, d.game.network)))
    S.lastOk = Date.now(); S.fails = 0
  }

  async function readLastTrade(){
    try {
      const r = await fetch(API + "/game/" + encodeURIComponent(S.id) + "/trades?limit=5")
      if(!r.ok) return
      const d = await r.json()
      S.lastTrade = (d.trades && d.trades[0]) || null
      await backstopReceipts(d.trades || [])
    } catch(_){ /* a nicety: the page works without it */ }
  }
  // RECEIPT-KEEP3 (owner 2026-12-11, twice on a phone: the deal settled, "last trade settled just now", no receipt):
  // whatever happened to this page's own trade on the way to the wallet and back, the market's public trade list
  // says what settled. A trade of your account in this market, settled in the last 10 minutes, that this browser
  // has not shown yet, gets its receipt from that list (the transfers as settled, your own order as the quote).
  async function backstopReceipts(trades){
    const f = inflight(), acct = String(S.account || (f && f.acct) || "")
    const net = S.game && S.game.network
    if(!acct || !net) return
    const seen = seenAll(), shown = new Set((S.receipts || []).map(r => r.txid))
    const t = trades.find(x => x && x.txid && x.lifecycle && x.lifecycle.status === "SUCCESS" && Date.now() - Number(x.settledAt) < 10 * 60e3
      && !seen[x.txid] && !shown.has(x.txid) && Object.keys(myLegs(x.pchbasis, acct)).length)
    if(!t) return
    const legs = myLegs(t.pchbasis, acct)
    const pay = Object.keys(legs).find(a => legs[a] < 0), get = Object.keys(legs).find(a => legs[a] > 0)
    if(!pay || !get) return
    await Promise.all([loadMeta(pay, net), loadMeta(get, net)])
    const mine = Object.values((t.source && t.source.orders) || {}).find(o => o && Array.isArray(o.bundle) && o.bundle.length && o.bundle.every(l => String(l.accountId) === acct))
    const g = mine && mine.bundle.find(l => Number(l.amount) < 0), w = mine && mine.bundle.find(l => Number(l.amount) > 0)
    showReceipts([{ txid: t.txid, ok: { settledAt: Number(t.settledAt), pchbasis: t.pchbasis } }], { net, acct, pay, get, payRaw: g ? -Number(g.amount) : 0, wantRaw: w ? Number(w.amount) : 0 })
    diag("trade:receipt:backstop", { txid: t.txid, phase: S.phase })
    if(f && f.txids.includes(t.txid)) dropInflight()
    if(!BUSY.has(S.phase)){ S.phase = "done"; S.saidAbove = false; S.said = "Settled."; S.saidKind = "good" }
    render()
  }

  async function tick(){
    clearTimeout(S.timer)
    if(document.visibilityState === "hidden" && !BUSY.has(S.phase)) return   // a hidden tab reads nothing; it resumes on return
    try {
      await readBook()
      if(S.tick++ % TRADES_EVERY === 0 || inflight() || BUSY.has(S.phase)) await readLastTrade()   // RECEIPT-KEEP3
      if(!S.walletTried && S.game && root.WC){ S.walletTried = true; findWallet() }   // once the network is known; never blocks the page
      render()
    } catch(e){
      if(e && e.final){ show($("tbForm"), false); status(e.message, "error"); return }   // no retry: the id is wrong or private
      S.fails++
      // keep the last numbers on screen and say they are going stale; never a blocking popup
      status(S.game ? "Can't reach the book just now. Showing the last numbers; trying again." : "Can't reach the book just now. Trying again.", "warn")
      renderFresh()
    }
    S.timer = setTimeout(tick, S.fails >= 3 ? SLOW_MS : POLL_MS)
  }

  // ── rung 2: wallet ─────────────────────────────────────────────────────────────────────────────
  // window.WC is the shared WalletConnect bundle (vendor/walletconnect, loaded by trade.php as
  // circles.php loads it). It starts on its config network, so the circle's network is set first.

  // A wallet session this browser already has is picked up quietly, so a returning trader sees
  // "Trade now" and a balance straight away. Nothing is asked of the wallet here.
  async function findWallet(){
    const wc = root.WC, net = S.game && S.game.network
    if(!wc || !net || BUSY.has(S.phase)) return
    try {
      await wc.ensureNetwork(net)
      const ids = (await wc.getAccounts()) || []
      if(!ids.length) return
      let active = null
      try { active = await wc.getAccount() } catch(_){}
      setAccounts(ids, active)
    } catch(_){ /* no session, or the connector is not ready: the button says Connect wallet */ }
  }

  function setAccounts(ids, preferred){
    S.accounts = ids.map(String)
    const keep = S.account && S.accounts.includes(S.account) ? S.account : null
    S.account = keep || (preferred && S.accounts.includes(String(preferred)) ? String(preferred) : S.accounts[S.accounts.length - 1] || null)
    loadBalances()
    render()
  }

  // What the account holds: the backend's read-only preview of an account (the same list the
  // add-account box shows). It is a POST because the old proxy dropped query strings; it changes nothing.
  async function loadBalances(force){
    const acct = S.account, net = S.game && S.game.network
    if(!acct || !net) return
    if(!force && S.balancesFor === acct && Date.now() - S.balancesAt < 30000) return
    try {
      const r = await fetch(API + "/assets", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ network: net, account: acct }) })
      const d = await r.json()
      if(S.account !== acct) return          // the person switched account while this was in flight
      S.balances = (d && d.ok && d.assets) || {}
      S.balancesFor = acct; S.balancesAt = Date.now()
      render()
    } catch(_){ S.balances = {} }             // unknown balance: the trade is not blocked, the network decides
  }

  async function connectWallet(){
    const wc = root.WC, net = S.game.network
    S.phase = "wallet"; S.said = ""; render()
    try {
      await wc.ensureNetwork(net)
      let ids = (await wc.getAccounts()) || []
      if(!ids.length){
        // the WalletConnect modal must sit above the page chrome (same line the profile panel uses)
        document.documentElement.style.setProperty("--wcm-z-index", "2147483000")
        try { root.kauthPruneWcModals && root.kauthPruneWcModals() } catch(_){}
        await wc.connect()
        ids = (await wc.getAccounts()) || []
      }
      if(!ids.length) throw new Error("no account")
      let active = null
      try { active = await wc.getAccount() } catch(_){}
      S.phase = "idle"
      setAccounts(ids, active)
    } catch(e){
      S.phase = "idle"
      say("The wallet did not connect. Nothing was placed.", "warn")
    }
  }

  function say(text, kind){ S.said = text || ""; S.saidKind = kind || ""; render() }

  // ── rung 2: the circle's socket, opened only by a trade ────────────────────────────────────────
  const K = { ws: null, open: null, state: null, meta: null, me: null, spectator: false, reason: "", refused: null, keep: null, wake: new Set() }

  function wsUrl(){
    const base = root.CONFIG && root.CONFIG.HAPI_BASE
    return base ? "wss://" + base + "/ws" : "wss://" + location.host + "/hapi/ws"
  }
  function wsSend(o){ K.ws.send(JSON.stringify(o)) }
  function playerToken(){ return root.getOrCreatePlayerToken() }   // katomia-core.js: the same seat the order-book page uses

  function joinCircle(){
    if(K.open) return K.open
    K.open = new Promise((resolve, reject) => {
      let settled = false
      const fail = msg => { if(!settled){ settled = true; K.open = null; reject(new Error(msg)) } }
      const ws = K.ws = new WebSocket(wsUrl())
      const t = setTimeout(() => { fail("The circle did not answer."); try { ws.close() } catch(_){} }, 15000)
      ws.onopen = async () => {
        let key = null
        try { key = root.getKatomiaOrderPubkeyHex ? await root.getKatomiaOrderPubkeyHex() : null } catch(_){}
        const join = { type: "game_join", gameId: S.id, playerToken: playerToken(), playerName: "anon" }
        if(key) join.intentPublicKey = key
        try { wsSend(join) } catch(_){ fail("The circle did not answer.") }
      }
      ws.onmessage = ev => {
        let d
        try { d = JSON.parse(ev.data) } catch(_){ return }
        if(!d || (d.gameId && d.gameId !== S.id)) return
        if(d.type === "game_error"){
          const m = (d.messages || []).find(x => x && x.message)
          K.lastCode = (m && m.code) || null   // NOONBELL1: tbSay reads a chat refusal ("chat-identity") from here
          K.refused = String((m && m.message) || "The circle refused that.")
          if(!settled){ clearTimeout(t); fail(K.refused) }
        } else if(d.type === "game_state"){
          K.state = d.state || null; K.meta = d.meta || null; K.me = d.myPlayerId || null; K.stateAt = Date.now()
          K.spectator = !!d.spectator; K.reason = String(d.spectatorReason || "")
          if(!settled){ settled = true; clearTimeout(t); resolve() }
        } else return
        for(const w of [...K.wake]) w()
      }
      ws.onclose = () => {
        clearTimeout(t); clearInterval(K.keep)
        K.ws = null; K.open = null
        fail("The circle did not answer.")
        for(const w of [...K.wake]) w()
      }
      ws.onerror = () => {}   // onclose follows and carries the outcome
      // the order-book page sends this every 45 s so proxies keep an idle socket open
      K.keep = setInterval(() => { try { if(ws.readyState === 1) wsSend({ type: "keepalive" }) } catch(_){} }, 45000)
    })
    return K.open
  }

  // NOONBELL1 (owner 2026-12-11; KIX klab-2 #6655): a game skin may say one line in this market's chat to one player
  // only, found by name (The Noon Bell's ticket goes privately to "🔔 bell keeper"). It never places or signs anything.
  // → "ok" (the line is in the chat), "chat-identity" (the backend wants this player verified first), "absent" (no player
  // of that name here), or "error".
  root.tbSay = async function(text, toName){
    try { await joinCircle() } catch(_){ return "error" }
    const players = (K.state && K.state.players) || {}
    const to = Object.keys(players).find(id => players[id] && players[id].name === toName)
    if(!to) return "absent"
    const line = String(text).slice(0, 500), sentAt = Date.now()
    K.lastCode = null
    try { wsSend({ type: "game_chat", gameId: S.id, text: line, to: [to] }) } catch(_){ return "error" }
    while(Date.now() - sentAt < 6000){
      await new Promise(r => setTimeout(r, 250))
      if(K.lastCode === "chat-identity") return "chat-identity"
      const said = ((K.state && K.state.chat) || []).some(m => m && m.playerId === K.me && m.text === line && Number(m.ts) >= sentAt - 2000)
      if(said) return "ok"
    }
    return "error"
  }

  // Wait until test() is true on some later state. Rejects on a refusal from the circle, a lost
  // socket, or the time limit: each with a code, so the caller can say exactly what happened.
  function until(test, ms){
    return new Promise((resolve, reject) => {
      const t0 = Date.now()
      K.refused = null
      const done = (fn, v) => { K.wake.delete(check); clearInterval(iv); fn(v) }
      const check = () => {
        let v
        try { v = test() } catch(e){ return done(reject, e) }
        if(v) return done(resolve, v)
        if(K.refused) return done(reject, Object.assign(new Error(K.refused), { code: "refused" }))
        if(!K.ws) return done(reject, Object.assign(new Error("lost"), { code: "lost" }))
        if(Date.now() - t0 > ms) return done(reject, Object.assign(new Error("timeout"), { code: "timeout" }))
      }
      const iv = setInterval(check, 500)
      K.wake.add(check)
      check()
    })
  }

  async function sha256Hex(text){
    const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))
    return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, "0")).join("")
  }

  // ── rung 2: one trade, start to finish ─────────────────────────────────────────────────────────
  // Every way out says, in plain words, whether anything was placed and whether anything moved.
  async function trade(){
    const net = S.game.network, acct = S.account, pay = S.pay, get = S.get
    const mp = S.meta[pay], mg = S.meta[get]
    const typedRaw = toRaw($("tbPayAmt").value, mp.decimals)
    S.receipts = []; S.saidAbove = false; S.said = ""
    keepReceipts()   // RECEIPT-KEEP1: a new trade replaces the kept cards, as it replaces the ones on screen
    let placed = false, signed = false
    const stop = (text, kind) => { diag("trade:stop", { phase: S.phase, text: String(text).slice(0, 120) }); S.phase = "failed"; say(text, kind || "warn") }
    try {
      // 1. a seat. Joining is what the order-book page does on load; here it waits for this press.
      S.phase = "seat"; render()
      try { await joinCircle() } catch(e){ return stop((e && e.message || "The circle did not answer.") + " Nothing was placed.") }
      if(K.spectator) return stop("This circle only lets listed accounts trade" + (K.reason ? " (" + K.reason + ")" : "") + ". Nothing was placed.")
      const seatKey = () => K.me && K.state && K.state.accounts && K.state.accounts[K.me + ":" + acct]
      if(!seatKey()){
        wsSend({ type: "game_addAccount", gameId: S.id, playerToken: playerToken(), label: acct })
        try { await until(seatKey, 20000) }
        catch(e){ return stop(e.code === "refused" ? e.message + " Nothing was placed." : "Could not add " + acct + " to this circle. Nothing was placed.") }
      }
      // the matcher only books pairs on the network's list; say so now rather than send an order that cannot match
      const allowed = (K.meta && K.meta.config && K.meta.config.allowedPairs) || null
      // HAGGLE-NFT2 (owner 2026-12-11, phone, Purple Chicken #10: "This pair cannot be matched"): when a market has no
      // list of its own the socket sends the network's list of currency pairs, and the matcher never checks it; an NFT
      // is never on it, so an NFT pair is not refused here
      if(allowed && !isNftId(pay) && !isNftId(get) && !allowed.some(p => (p.base === pay && p.quote === get) || (p.base === get && p.quote === pay)))
        return stop("This pair cannot be matched in this circle. Nothing was placed.")

      // 2. the order, priced from the freshest book this page has
      S.phase = "order"; render()
      const bookO = takerOrder(S.offers, pay, get, typedRaw, acct)
      const skinPlans = !!(root.tbSkin && typeof root.tbSkin.plan === "function")
      if(!bookO && !skinPlans) return stop("The offers moved and nothing is on offer for that amount now. Nothing was placed.")
      // TRADE-OWNRATE1: with your rate, the same give, wanting at least give × your rate (fill or kill as ever)
      const own = ownRateText()
      let o = own && bookO ? withOwnRate(bookO, own, mp.decimals, mg.decimals) : bookO
      // HAGGLE1 (owner 2026-12-11): a game skin may send its own order instead: a priced offer that rests for a few
      // seconds (GTD) so a stall keeper can take it, or a fill-or-kill at the keeper's ticket. The rest of the trade
      // (sign once, one transaction or nothing) is unchanged. No skin, or a skin with no plan: exactly as before.
      let plan = null
      if(root.tbSkin && typeof root.tbSkin.plan === "function"){
        try { plan = root.tbSkin.plan({ pay, get, account: acct, bookOrder: o }) } catch(_){ plan = false }
        // HAGGLE2 (owner 2026-12-11: "Haggle again triggered a trade"): a skin that has nothing to send says false, and
        // then nothing is sent; only a skin with no opinion (undefined/null) leaves the page's own Trade now
        if(plan === false) return stop("Nothing was sent.", "")
        if(plan && !(Array.isArray(plan.bundle) && plan.bundle.length === 2)) return stop("Nothing was sent.", "")
        plan = plan || null
        if(plan){
          const g = plan.bundle.find(l => l.amount < 0), w = plan.bundle.find(l => l.amount > 0)
          if(!g || !w || g.accountId !== acct || w.accountId !== acct || g.asset !== pay || w.asset !== get || !Number.isSafeInteger(g.amount) || !Number.isSafeInteger(w.amount)) plan = null
          else o = { bundle: [g, w], payRaw: -g.amount, wantRaw: w.amount }
        }
      }
      if(!o) return stop("At your rate that amount asks for nothing, or too much to send. Nothing was placed.")
      if(!root.WC) return stop("The wallet connector is not available. Nothing was placed.")
      try { await root.WC.ensureNetwork(net); root.WC.setActiveAccount(acct) }
      catch(_){ return stop("Your wallet is not connected as " + acct + " on " + net + ". Nothing was placed.") }
      const clientOrderId = crypto.randomUUID(), issuedAt = Date.now()
      const kp = await root.getOrCreatePlayerKeypair()   // katomia-core.js: this browser's intent key (it cannot be copied out)
      const tif = plan && plan.timeInForce === "GTD" ? "GTD" : "FOK"
      const expiresAt = tif === "GTD" ? Date.now() + Math.max(5000, Math.min(120000, Number(plan.restMs) || 45000)) : null
      const payload = sigPayload({ gameId: S.id, network: net, clientOrderId, issuedAt, bundleHash: await sha256Hex(JSON.stringify(o.bundle)), timeInForce: tif, minFill: null })
      const intentSignature = await root.signOrder(payload, kp.privateKey, kp.publicKeyJwk)
      // TRADE-FOK1: FOK, the whole amount now at the order's minimum or better, or nothing (the backend's
      // katomiaMarket step 3 cancels an FOK it cannot fill in full; IOC-REST1 cancels one whose transaction
      // fails). minFill null: several makers may share the fill. expiresAt null: an FOK never rests.
      wsSend({ type: "game_orderCreate", gameId: S.id, order: { bundle: o.bundle, minFill: null, timeInForce: tif, expiresAt,
        clientOrderId, issuedAt, matchConditions: null, intentSignature, orderType: isNftId(pay) || isNftId(get) ? "simple-nft" : "simple-ft" } })
      placed = true
      const sentAt = Date.now()

      // 3. matched? The backend cancels an FOK it cannot fill in full and builds no transaction, so
      //    "my order is gone and no transaction names it" means nothing filled. Normally the order
      //    is seen resting for one state first; if that state never reaches this page, eight quiet
      //    seconds with fresh states and no transaction say the same thing.
      let seen = false
      const handled = new Set()
      // HAGGLE1: a resting offer is also over when the skin says so (the keeper answered with a new price)
      // it is handed the offers resting in the socket's latest state (fresher than the page's last read of the book)
      const stopped = () => { if(!plan || typeof plan.stopWhen !== "function") return false; try { return !!plan.stopWhen({ offers: restingOffers(K.state || {}, Date.now()) }) } catch(_){ return false } }
      const next = () => {
        const txs = myPending(K.state, clientOrderId).filter(tx => !handled.has(tx.txid))
        if(txs.length) return { tx: txs[0] }
        const mine = myOrderIn(K.state, K.me, clientOrderId)
        if(mine) seen = true
        else if(seen) return { gone: true }
        else if(tif === "FOK" && K.stateAt > sentAt && Date.now() - sentAt > 8000) return { gone: true }
        if(tif === "GTD" && Date.now() > expiresAt) return { gone: true }
        if(mine && stopped()) return { stopped: mine.orderId }
        return null
      }
      // HAGGLE1: an offer that was not taken is withdrawn, so it never rests on after the page has moved on
      const withdraw = () => { const mine = myOrderIn(K.state, K.me, clientOrderId); if(mine) wsSend({ type: "game_orderCancel", gameId: S.id, orderId: mine.orderId }) }
      let step
      try { step = await until(next, tif === "GTD" ? Math.max(0, expiresAt - Date.now()) + 8000 : 25000) }
      catch(e){
        if(tif === "GTD"){ withdraw(); if(e.code !== "refused") return stop((plan && plan.goneText) || "Nobody took your offer. Nothing moved.") }
        if(e.code === "refused") return stop("The circle refused the order: " + e.message + " Nothing moved.")
        return stop("This page lost sight of your order, so it cannot say if it matched. Nothing is signed, so nothing has moved; check the full order book.", "error")
      }
      // a skin that tells the outcome itself (Haggle's conversation) passes stoppedText "" so no banner repeats it
      if(step.stopped){ withdraw(); return stop(plan && typeof plan.stoppedText === "string" ? plan.stoppedText : "Your offer was withdrawn. Nothing moved.", "") }
      if(step.gone && tif === "GTD"){ withdraw(); return stop((plan && plan.goneText) || "Nobody took your offer. Nothing moved.") }
      if(step.gone) return stop(o.ownRate ? "Nothing filled at your rate: the book can't fill all of it at " + o.ownRate + " or better. Nothing moved."
        : "Nothing filled: the offers moved before your order arrived. The numbers above are fresh; nothing moved.")

      // 4. sign. One prompt per transaction; almost always there is exactly one.
      const txids = []
      while(step && step.tx){
        const tx = step.tx
        handled.add(tx.txid)
        const end = txWindowEnd(tx)
        S.signEnd = end; S.phase = "sign"; render()
        diag("trade:sign:ask", { txid: tx.txid, windowLeftMs: end ? end - Date.now() : null, ws: !!K.ws })
        if(end && Date.now() > end) return stop("The signing window closed before your wallet was asked. Nothing moved.")
        let bytes = hexToBytes(tx.txhex)
        if(!bytes){
          const r = await fetch("/future/?action=txRead&network=" + encodeURIComponent(net) + "&txid=" + encodeURIComponent(tx.txid))
          const j = await r.json()
          bytes = hexToBytes((j && j.result && j.result.hex2) || (j && j.hex2))
        }
        if(!bytes) return stop("Could not read the matched transaction, so there was nothing to sign. Nothing moved.", "error")
        // SIGN-WINDOW1: wait for the wallet only until the window closes. A wallet on the wrong account or
        // network may never answer (B160); a signature that comes later is never handed in.
        let signedHex, closed = false, timer = null
        const tick = end ? setInterval(() => { if(S.phase === "sign") $("tbHint").textContent = signText() }, 1000) : null
        try {
          const ask = root.WC.signTx({ accountId: acct, transactionBytes: bytes })
          const closes = end ? new Promise(res => { timer = setTimeout(() => res(CLOSED), Math.max(0, end - Date.now())) }) : null
          const got = closes ? await Promise.race([ask, closes]) : await ask
          if(got === CLOSED){ closed = true; ask.catch(() => {}) }
          else ({ signedTransactionHex: signedHex } = got)
        }
        catch(_){ return stop(signed ? "The wallet did not sign the second part. The first part may still settle; check the full order book." : "The wallet did not sign, so nothing moved. The matched offer goes back on the book when its window closes.") }
        finally { if(tick) clearInterval(tick); if(timer) clearTimeout(timer); S.signEnd = null }
        if(closed) return stop(signed ? "The signing window for the second part closed before your wallet signed. The first part may still settle; check the full order book." : "The signing window closed before your wallet signed. Nothing moved.")
        diag("trade:sign:back", { txid: tx.txid, closed, ws: !!K.ws, hidden: document.visibilityState === "hidden" })
        const out = hexToBytes(signedHex)
        if(!out) return stop("The wallet returned nothing to send. Nothing moved.", "error")
        if(end && Date.now() > end) return stop("The signing window closed while your wallet was open. Nothing moved.")
        const save = await fetch("/future/?action=txSave", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ network: net, comment: "trade page", response: { signedTransaction: Array.from(out) } }) })
        diag("trade:save", { txid: tx.txid, status: save.status })
        if(!save.ok) return stop("Your signature could not be handed in (" + save.status + "). Nothing moved.", "error")
        signed = true
        txids.push(tx.txid)
        // RECEIPT-KEEP2: noted as soon as it is handed in, so a reload of this page can still find out how it ended
        keepInflight({ net, acct, pay, get, payRaw: o.payRaw, wantRaw: o.wantRaw, txids: txids.slice() })
        // another transaction for the same order (rare: more than nine parties) or done signing
        step = myPending(K.state, clientOrderId).filter(t => !handled.has(t.txid)).map(t => ({ tx: t }))[0] || null
      }

      // 5. settled? RECEIPT-KEEP2 (owner 2026-12-11, on a phone: "a trade definitely went through" but no receipt):
      //    the socket says so when it can, but a phone drops the socket while you are in the wallet, and this step
      //    used to give up the moment it had gone. The pool is asked too, over plain HTTP (outcomeOf).
      S.phase = "settle"; render()
      const results = []
      for(const txid of txids){
        const v = await outcomeOf(net, txid, 150000)
        diag("trade:outcome", { txid, ok: !!(v && v.ok), failed: !!(v && v.failed), ws: !!K.ws })
        if(!v) return stop("You signed, but this page lost sight of the transaction before it settled. Check it on the full order book.", "error")
        results.push({ txid, ...v })
      }
      dropInflight()
      const good = results.filter(r => r.ok)
      if(!good.length) return stop("You signed, but it did not settle: the other side did not sign in time, or the network refused it. Nothing moved.")

      // 6. the receipts, from the transactions themselves, not from the estimate (showReceipts)
      showReceipts(good, { net, acct, pay, get, payRaw: o.payRaw, wantRaw: o.wantRaw })
      S.phase = "done"; S.typed = false
      S.saidAbove = good.length < results.length
      say(S.saidAbove ? "Part of it settled; the rest did not. Each card below is one that settled." : "Settled.", S.saidAbove ? "" : "good")
      loadBalances(true)
    } catch(e){
      diag("trade:error", { message: String(e && e.message || e).slice(0, 160), phase: S.phase })
      // anything unforeseen: say what is known for certain and no more
      stop(signed ? "Something went wrong after you signed. Check the full order book to see if it settled."
        : placed ? "Something went wrong after your order was placed. Nothing is signed, so nothing has moved."
        : "Something went wrong before any order was placed. Nothing moved.", "error")
      try { console.error("[trade]", e) } catch(_){}
    }
  }

  // RECEIPT-KEEP2: how a transaction ended. The socket's state answers when it is alive ("recent" on success, gone
  // from "pending" on failure); the pool is asked every few seconds as well, over plain HTTP, and its final answer is
  // enough on its own. null: nobody could tell within `ms`.
  async function outcomeOf(net, txid, ms){
    const t0 = Date.now()
    let asked = 0
    while(Date.now() - t0 < ms){
      if(K.ws && K.state){
        const ok = settledTx(K.state, txid)
        if(ok) return { ok }
        if(!((K.state.tx && K.state.tx.pending) || []).some(t => t.txid === txid)) return { failed: true }
      }
      if(Date.now() - asked >= 2500){
        asked = Date.now()
        const p = await poolOutcome(net, txid)
        if(p){ diag("trade:outcome:pool", { txid, ok: !!p.ok }); return p }
      }
      await new Promise(r => setTimeout(r, 500))
    }
    return null
  }
  // the pool's record (the same read as "Consensus reached in"): final and SUCCESS, with the transfers as the mirror
  // node recorded them; final otherwise is a failure; anything else is "not yet"
  const isSystemAccount = a => { const m = /^0\.0\.(\d+)$/.exec(String(a)); return !!m && Number(m[1]) <= 1000 }   // fee and node accounts
  async function poolOutcome(net, txid){
    try {
      const r = await fetch("/future/?action=txRead&network=" + encodeURIComponent(net) + "&txid=" + encodeURIComponent(txid), { cache: "no-store" })
      if(!r.ok) return null
      const j = await r.json(), x = (j && j.result) || {}
      if(!x.isStatusFinal) return null
      if(String(x.comboStatus || x.mirrorStatus || "") !== "SUCCESS") return { failed: true }
      const m = ((x.mirror && x.mirror.transactions) || []).find(t => t && t.result === "SUCCESS")
      if(!m) return null
      // the payer's ℏ line includes the network fee, which is not part of the trade
      const payer = String(txid).split("@")[0], fee = Number(m.charged_tx_fee) || 0
      const hbarTransfers = (m.transfers || []).filter(t => !isSystemAccount(t.account))
        .map(t => ({ accountId: String(t.account), amount: Number(t.amount) + (String(t.account) === payer ? fee : 0) }))
      const tokenTransfers = (m.token_transfers || []).map(t => ({ accountId: String(t.account), tokenId: String(t.token_id), amount: Number(t.amount) }))
      const nftTransfers = (m.nft_transfers || []).map(t => ({ tokenId: String(t.token_id), serialNumber: Number(t.serial_number), senderAccountId: String(t.sender_account_id), receiverAccountId: String(t.receiver_account_id) }))
      const [sec, nano] = String(m.consensus_timestamp || "").split(".")
      return { ok: { settledAt: Number(sec) ? Number(sec) * 1000 + Math.floor(Number(nano || 0) / 1e6) : Date.now(), pchbasis: { transfers: { hbarTransfers, tokenTransfers, nftTransfers } } } }
    } catch(_){ return null }
  }

  // RECEIPT-PERTX1: one card per settled transaction, each with its own numbers, so a card never sums two
  // transactions into one. f: { net, acct, pay, get, payRaw, wantRaw } (the order as sent)
  function showReceipts(good, f){
    const net = f.net, acct = String(f.acct), mp = S.meta[f.pay], mg = S.meta[f.get]
    const hashscan = txid => "https://hashscan.io/" + encodeURIComponent(net) + "/transaction/" + encodeURIComponent(txid)
    S.receipts = good.map(r => {
      const legs = myLegs(r.ok.pchbasis, acct)
      const gave = -(legs[f.pay] || 0), got = legs[f.get] || 0
      const others = new Set()
      const t = (r.ok.pchbasis && r.ok.pchbasis.transfers) || {}
      for(const x of [...(t.hbarTransfers || []), ...(t.tokenTransfers || [])]) if(String(x.accountId) !== acct) others.add(String(x.accountId))
      // NET-RATE1: a rate is a ratio, so each transaction's compares with the same quote (the order as sent)
      // HAGGLE-NFT5: a rate means nothing for one NFT ("1 ℏ = 0.05 PCHICK #3"); the receipt says what you gave and got
      const nr = isNftId(f.pay) || isNftId(f.get) ? null : netRate(gave, got, mp.decimals, mg.decimals, f.payRaw, f.wantRaw)
      return {
        txid: r.txid,
        // SETTLED-AGO1: when it settled, by the circle's record if it gives one, else when this page saw it
        settledAt: Number(r.ok && r.ok.settledAt) || Date.now(),
        rate: nr ? "1 " + mp.symbol + " = " + fmtRate(nr.rate) + " " + mg.symbol + (nr.vs ? " (" + nr.vs + ")" : "") : "",
        gave: fmtAmount(gave, mp.decimals) + " " + mp.symbol, got: fmtAmount(got, mg.decimals) + " " + mg.symbol,
        others: [...others], withWhom: [...others].join(", "),
        // KPAYLINK1: kpay.uk's receipt takes the hyphen form of the id (katomia-helpers.js kpayTxPath)
        txs: [{ txid: r.txid, link: hashscan(r.txid), kpay: (net === "mainnet" || net === "testnet") ? "https://kpay.uk/tx/" + net + "/" + kpayTxPath(r.txid) : "" }],
        deals: [], closed: false
      }
    })
    const receipts = S.receipts
    keepReceipts()   // RECEIPT-KEEP1
    markSeen(receipts.map(r => r.txid))   // RECEIPT-KEEP3
    diag("trade:receipt:shown", { txids: receipts.map(r => r.txid) })
    // RECEIPT-SCROLL1 (owner 2026-12-11, diag log 14:30:24 "trade:receipt:shown", yet "no receipt card"): the card
    // was there, below the fold of a phone under Haggle's box. A new receipt is brought into view.
    render()
    setTimeout(() => { try { const c = $("tbReceipt"); if(c && !c.hidden) c.scrollIntoView({ behavior: "smooth", block: "center" }) } catch(_){} }, 50)
    // TX-TIMING1: after the fact, and only to show: how long consensus took, as the pool timed it
    for(const receipt of receipts) readConsensus(net, receipt.txid).then(text => {
      if(S.receipts !== receipts || !text) return
      receipt.consensus = text
      keepReceipts()
      render()
    })
    // KEA-ORDERS1: after the fact, and only to show: which published deal the other side signs under
    loadOrderDeals(net).then(map => {
      if(S.receipts !== receipts) return
      let any = false
      for(const receipt of receipts){
        receipt.deals = receipt.others.filter(a => map[a]).map(a => ({ account: a, dealId: map[a].dealId, name: map[a].name }))
        if(receipt.deals.length) any = true
      }
      if(any){ keepReceipts(); render() }
    })
  }

  // RECEIPT-KEEP2: this page reloaded after a trade was signed and handed in (a phone does that while you are in the
  // wallet): finish it here. Ask the pool how it ended and show the receipt, or say plainly that it did not settle.
  async function resumeInflight(){
    const f = inflight()
    if(!f) return
    if((S.receipts || []).some(r => f.txids.includes(r.txid))){ dropInflight(); return }
    for(let i = 0; i < 40 && !S.game; i++) await new Promise(r => setTimeout(r, 500))   // the book first, so the words show
    if(BUSY.has(S.phase)) return
    diag("trade:resume", { txids: f.txids })
    S.phase = "settle"; say("Checking how your last trade ended…", "")
    try {
      await Promise.all([loadMeta(f.pay, f.net), loadMeta(f.get, f.net)])
      const results = []
      for(const txid of f.txids){
        const v = await outcomeOf(f.net, txid, 120000)
        if(!v) throw new Error("no answer")
        results.push({ txid, ...v })
      }
      dropInflight()
      const good = results.filter(r => r.ok)
      if(!good.length){ S.phase = "failed"; return say("Your last trade did not settle: the other side did not sign in time, or the network refused it. Nothing moved.", "warn") }
      showReceipts(good, f)
      S.phase = "done"; S.saidAbove = good.length < results.length
      say(S.saidAbove ? "Part of it settled; the rest did not. Each card below is one that settled." : "Settled.", S.saidAbove ? "" : "good")
      loadBalances(true)
    } catch(_){
      dropInflight(); S.phase = "failed"
      say("This page could not tell how your last trade ended. Check it on the full order book.", "warn")
    }
  }

  function onCta(){
    const b = $("tbCta")
    diag("trade:press", { label: b && b.textContent, phase: S.phase, account: S.account, pay: S.pay, get: S.get, amount: $("tbPayAmt").value, have: S.balances[S.pay] ?? null, hint: ($("tbHint") || {}).textContent })
    if(BUSY.has(S.phase) || !S.game) return
    if(!S.account) return connectWallet()
    trade()
  }

  function start(){
    if(!S.id){
      show($("tbForm"), false)
      status("No market named. Add a circle to the address, for example /trade/t-fx-brlgbp.", "info")
      return
    }
    $("tbPayAmt").addEventListener("input", () => { S.typed = true; render() })
    // RECEIPT-PERTX1: the × on a result card closes that card only (copies included, so listen on their parent)
    $("tbReceipt").parentNode.addEventListener("click", e => {
      const x = e.target && e.target.closest ? e.target.closest(".tb-rc-x") : null
      if(!x) return
      const card = x.closest(".tb-result"), r = (S.receipts || [])[Number(card && card.dataset.rcI)]
      if(!r) return
      r.closed = true
      keepReceipts()
      render()
    })
    $("tbFlip").addEventListener("click", () => { const p = S.pay; S.pay = S.get; S.get = p; S.typed = false; $("tbAdvRate").value = ""; render() })
    // TRADE-OWNRATE1: a rate typed for one direction means nothing the other way round, so a flip or a new pair clears it
    $("tbAdvRate").addEventListener("input", () => render())
    $("tbAdv").addEventListener("toggle", () => render())
    $("tbPair").addEventListener("change", e => {
      S.pair = String(e.target.value).split("|"); S.pay = S.pair[0]; S.get = S.pair[1]; S.typed = false; $("tbAdvRate").value = ""
      const net = S.game && S.game.network
      Promise.all(S.pair.map(a => loadMeta(a, net))).then(render, () => status("Can't read those token details just now.", "warn"))
    })
    $("tbAcct").addEventListener("change", e => { S.account = String(e.target.value); S.balances = {}; S.balancesFor = null; loadBalances(true); render() })
    $("tbCta").addEventListener("click", onCta)
    const kept = keptReceipts()   // RECEIPT-KEEP1: the cards come back after a reload
    if(kept.length) S.receipts = kept
    if(typeof root.loadNerdMode === "function") root.loadNerdMode()   // the saved nerd mode (katomia-profile.js), for nerd-only bits
    document.addEventListener("visibilitychange", () => { if(document.visibilityState === "visible") tick() })
    setInterval(renderFresh, 5000)   // keeps "read 12 s ago" honest between reads
    // SETTLED-AGO2: the header moves between its bands while the page is in view (it changes twice at most);
    // coming back to the page updates it at once
    setInterval(() => { if(S.receipts.length && document.visibilityState === "visible") renderHead() }, 5000)
    document.addEventListener("visibilitychange", () => { if(document.visibilityState === "visible") renderHead() })
    status("Reading the book…", "info")
    tick()
    resumeInflight()   // RECEIPT-KEEP2
  }

  if(document.readyState === "loading") document.addEventListener("DOMContentLoaded", start)
  else start()
})(typeof window !== "undefined" ? window : globalThis)
