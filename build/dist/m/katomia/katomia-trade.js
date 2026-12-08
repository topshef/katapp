/* katomia-trade.js — TRADE-BOX1 rung 1 (owner 2026-12-08, Monty B139): the simple trade view, LOOK ONLY.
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
 * WHY IT READS OVER HTTP AND NOT THE SOCKET
 *   Looking must not seat anyone. The shared socket code (katomia-network.js) joins the circle as a
 *   player and auto-adds a connected wallet's accounts (ENTRY-AUTOADD1). On a book the demo bots and
 *   other sessions share, a page that only shows a rate should leave no trace. GET /game/<id> is the
 *   public view the backend built for this (RECENT-TRADES2, owner 2026-11-09: "the API can do it rather
 *   than load the websocket"). Rung 2 (Trade now) will need the socket; the maths below stays.
 *
 * NOTHING HERE CAN PLACE AN ORDER. The button is switched off on purpose until rung 2.
 *
 * The first half is pure maths (no DOM), exported for qa/trade/trade-box.test.mjs.
 */
(function(root){
  "use strict"

  // ── pure maths ─────────────────────────────────────────────────────────────────────────────────

  const HBAR = "HBAR"
  // a fungible token id or HBAR. An NFT ("0.0.x#serial") has no rate, so it is not a trade-box asset.
  function isFungibleId(a){ return a === HBAR || /^\d+\.\d+\.\d+$/.test(String(a)) }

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
        if(!isFungibleId(ga) || !isFungibleId(wa) || ga === wa) continue
        if(order.expiresAt && Number(order.expiresAt) <= now) continue
        if(!seated.has(String(give.accountId))) continue
        const left = 1 - usedRatio(orderId, order, game.txPending)
        // round against the taker: a little less on offer, a little more asked
        const giveRaw = Math.floor(-Number(give.amount) * left), wantRaw = Math.ceil(Number(want.amount) * left)
        if(giveRaw <= 0 || wantRaw <= 0) continue
        out.push({
          orderId: String(orderId), playerId, playerName: String((player && player.name) || ""),
          accountId: String(give.accountId),
          give: { asset: ga, raw: giveRaw }, want: { asset: wa, raw: wantRaw },
          price: Number(want.amount) / -Number(give.amount)   // raw units wanted per raw unit given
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

  const pure = { HBAR, isFungibleId, fillLegs, usedRatio, restingOffers, pairsIn, quote, toDisplay, toRaw, fmtAmount, fmtRate, roundDown1, plainNumber }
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
    lastOk: 0, fails: 0, tick: 0, lastTrade: null, timer: null
  }

  // token details. HBAR is fixed; the rest come from the backend's cached mirror read. Names on
  // Hedera are not unique, so the page always shows the id beside the symbol.
  S.meta[HBAR] = { symbol: "ℏ", name: "HBAR", decimals: 8 }
  async function loadMeta(asset, network){
    if(S.meta[asset]) return S.meta[asset]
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
    if(S.pair && has(S.pair)) return
    const asked = want ? want.split("|").sort() : null
    S.pair = asked && has(asked) ? asked : (S.pairs[0] ? S.pairs[0].assets : null)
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

  function render(){
    const g = S.game
    if(!g) return
    $("tbCircle").textContent = (g.profile && g.profile.name) || S.id
    $("tbNet").textContent = g.network || ""
    $("tbNet").dataset.net = g.network || ""
    $("tbBook").href = "/game/" + encodeURIComponent(S.id)
    $("tbBook").textContent = "Full order book"

    const isBook = g.config && g.config.tradingMode === "orderBook"
    show($("tbForm"), isBook && !!S.pair)
    if(!isBook){
      status("This circle trades by proposals, not an order book, so there is no rate to show.", "info")
      $("tbBook").href = "/board/" + encodeURIComponent(S.id)
      $("tbBook").textContent = "Open the circle"
      return
    }
    if(!S.pair){ status("Nobody has an offer resting here right now. Come back in a moment, or open the full order book.", "info"); return }

    const mp = S.meta[S.pay], mg = S.meta[S.get]
    if(!mp || !mg){ status("Reading token details…", "info"); show($("tbForm"), false); return }

    renderPairPicker()
    $("tbTitle").textContent = mp.symbol + " ⇄ " + mg.symbol
    $("tbPayAsset").textContent = mp.symbol;  $("tbPayId").textContent = S.pay === HBAR ? "HBAR" : S.pay
    $("tbGetAsset").textContent = mg.symbol;  $("tbGetId").textContent = S.get === HBAR ? "HBAR" : S.get

    const input = $("tbPayAmt")
    // opening amount: what the best offer can fill, to one figure, so the first number shown is real
    if(!S.typed && document.activeElement !== input){
      const first = quote(S.offers, S.pay, S.get, 0).best
      const open = first ? roundDown1(toDisplay(first.want.raw, mp.decimals)) : 0
      input.value = plainNumber(Number(open.toPrecision(1)), mp.decimals)
    }
    const payRaw = toRaw(input.value, mp.decimals)
    const q = quote(S.offers, S.pay, S.get, payRaw)

    $("tbGetAmt").textContent = q.getRaw > 0 ? fmtAmount(q.getRaw, mg.decimals) : "–"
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

    status("", "")
    renderFresh()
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
      const r = await fetch(API + "/game/" + encodeURIComponent(S.id) + "/trades?limit=1")
      if(!r.ok) return
      const d = await r.json()
      S.lastTrade = (d.trades && d.trades[0]) || null
    } catch(_){ /* a nicety: the page works without it */ }
  }

  async function tick(){
    clearTimeout(S.timer)
    if(document.visibilityState === "hidden") return          // a hidden tab reads nothing; it resumes on return
    try {
      await readBook()
      if(S.tick++ % TRADES_EVERY === 0) await readLastTrade()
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

  function start(){
    if(!S.id){
      show($("tbForm"), false)
      status("No market named. Add a circle to the address, for example /trade/t-fx-brlgbp.", "info")
      return
    }
    $("tbPayAmt").addEventListener("input", () => { S.typed = true; render() })
    $("tbFlip").addEventListener("click", () => { const p = S.pay; S.pay = S.get; S.get = p; S.typed = false; render() })
    $("tbPair").addEventListener("change", e => {
      S.pair = String(e.target.value).split("|"); S.pay = S.pair[0]; S.get = S.pair[1]; S.typed = false
      const net = S.game && S.game.network
      Promise.all(S.pair.map(a => loadMeta(a, net))).then(render, () => status("Can't read those token details just now.", "warn"))
    })
    document.addEventListener("visibilitychange", () => { if(document.visibilityState === "visible") tick() })
    setInterval(renderFresh, 5000)   // keeps "read 12 s ago" honest between reads
    status("Reading the book…", "info")
    tick()
  }

  if(document.readyState === "loading") document.addEventListener("DOMContentLoaded", start)
  else start()
})(typeof window !== "undefined" ? window : globalThis)
