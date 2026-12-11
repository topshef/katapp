/* katomia-bell.js — NOONBELL1 (owner 2026-12-11, DECIDE "Notes + one-price fills"; KIX klab-2 #6655). The Noon Bell,
 * game 2 of The Fun Pair (design: https://claude.ai/artifact/MQhwghMdm5HhV3oHX2khYN).
 *
 * WHAT IT IS
 *   A game skin on the simple trade page, switched on by ?play=bell (/trade/t-bell?play=bell: ℏ and KUSD on testnet).
 *   You pin a ticket ("buy 10 ℏ, paying up to 0.04660 each"). It goes privately to the bell keeper as one chat line
 *   (only the keeper sees it), and nothing is on the order book, so tickets can never fill each other early.
 *   Every 10 minutes on testnet the bell rings: the keeper (hbarlive_hts kbot/bell/keeper.js) works out ONE price
 *   from the tickets and the house stall's own, and the house stall stands at exactly that price for the tickets
 *   that crossed. If yours crossed, this page asks you to trade at that price: one fill-or-kill, your wallet signs
 *   once, both sides move in one transaction or nothing moves. You trade with the house stall, not the other
 *   ticket holders; everyone who crossed gets the same price.
 *
 * HOW IT HOOKS IN
 *   As katomia-haggle.js: window.tbSkin.label / hint / render / plan. The page's own button only shows when there is
 *   something to sign (connect your wallet first; then "Trade at <price>" in the minutes after a bell). The ticket is
 *   sent with window.tbSay (katomia-trade.js), which places and signs nothing.
 *
 * Not yet: Keaton signing a ticket for you (so you need not be here when it rings); tickets held by the backend, sealed
 * from the book too; a daily bell at 12:00 UTC.
 */
(function(root){
  "use strict"
  let on = false
  try { on = new URLSearchParams(location.search).get("play") === "bell" } catch(_){}
  if(!on) return

  const HBAR = "HBAR", KUSD = "0.0.2341021", KEEPER = "🔔 bell keeper"
  const TICK = 100_000, RING_MS = 10 * 60_000, BAND = 0.02, SIZES = [5, 10, 25]
  const KEY = "katomia.bell.ticket.v1"
  const $ = id => document.getElementById(id)
  const el = (tag, cls, text) => { const e = document.createElement(tag); if(cls) e.className = cls; if(text != null) e.textContent = text; return e }
  const px = t => (t / TICK).toFixed(5)
  const nextBell = now => Math.floor(now / RING_MS) * RING_MS + RING_MS

  function loadTicket(){ try { const t = JSON.parse(localStorage.getItem(KEY) || "null"); return t && t.side ? t : null } catch(_){ return null } }
  function keepTicket(t){ try { if(t) localStorage.setItem(KEY, JSON.stringify(t)); else localStorage.removeItem(KEY) } catch(_){} }
  // the line the keeper reads (kbot/bell/bell-rule.js parseTicket)
  const ticketText = t => `🔔 ticket ${t.side} ${t.qty} ℏ ${t.side === "buy" ? "up to" : "at least"} ${px(t.tick)}`

  const B = { side: "buy", qty: 10, tick: null, ref: null, mine: loadTicket(), sending: false, note: "" }
  if(B.mine){ B.side = B.mine.side; B.qty = B.mine.qty; B.tick = B.mine.tick }   // the form shows the ticket that is up
  let V = null, built = false

  async function readRef(){
    try {
      const r = await fetch("/hapi/fx/?from=HBAR&to=KUSD&format=json", { cache: "no-store" })
      const x = Number((await r.json()).rate)
      if(x > 0){ B.ref = Math.round(x * TICK); if(B.tick == null) B.tick = B.ref; paint() }
    } catch(_){}
  }

  // the house stall's order at the bell price, on the side that meets a ticket of this side
  function bellOrder(side){
    if(!V) return null
    for(const o of V.offers || []){
      if(o.playerName !== KEEPER) continue
      if(side === "buy" && o.give.asset === HBAR) return { o, tick: Math.round(o.want.orig * 1e8 / (o.give.orig * 10)) }
      if(side === "sell" && o.want.asset === HBAR) return { o, tick: Math.round(o.give.orig * 1e8 / (o.want.orig * 10)) }
    }
    return null
  }
  const crosses = (t, tick) => t.side === "buy" ? t.tick >= tick : t.tick <= tick
  // your ticket's moment: a bell has rung since you pinned it and the house stands at a price your ticket meets
  function myCall(){
    const t = B.mine
    if(!t || Date.now() < t.bellAt) return null
    const b = bellOrder(t.side)
    return b && crosses(t, b.tick) ? b : null
  }

  function build(){
    if(built || !$("tradeBox")) return
    built = true
    document.body.classList.add("bell")
    const head = el("div", "nb-head")
    head.appendChild(el("p", "nb-kicker", "🔔 The Fun Pair · game 2 · play money on testnet"))
    head.appendChild(el("h2", "nb-title", "The Noon Bell"))
    head.appendChild(el("p", "nb-lede", "When the bell rings, every ticket that crosses trades at one price. Pin yours, and be here when it rings to sign."))
    $("tradeBox").parentNode.insertBefore(head, $("tradeBox"))

    const bell = el("div", "nb-bell")
    bell.appendChild(el("span", "nb-ico", "🔔"))
    const c = el("div", "nb-count")
    c.appendChild(el("span", "nb-eyebrow", "The bell rings in"))
    const clock = el("span", "nb-clock"); clock.id = "nbClock"; c.appendChild(clock)
    c.appendChild(el("span", "nb-small", "Testnet: every 10 minutes. The real one: 12:00 UTC, once a day."))
    bell.appendChild(c)

    const card = el("div", "nb-card"); card.id = "nbCard"
    card.appendChild(el("h3", "nb-h", "Your ticket"))
    const seg = el("div", "nb-seg"); seg.setAttribute("role", "group"); seg.setAttribute("aria-label", "Buy or sell")
    for(const side of ["buy", "sell"]){
      const b = el("button", null, side === "buy" ? "Buy ℏ" : "Sell ℏ"); b.type = "button"; b.id = "nbSide-" + side
      b.addEventListener("click", () => { if(B.side === side) return; B.side = side; if(B.ref) B.tick = 2 * B.ref - B.tick; B.tick = clamp(B.tick); paint() })
      seg.appendChild(b)
    }
    card.appendChild(seg)
    const chips = el("div", "nb-chips"); chips.setAttribute("role", "group"); chips.setAttribute("aria-label", "How much")
    for(const q of SIZES){
      const b = el("button", null, q + " ℏ"); b.type = "button"; b.dataset.q = q
      b.addEventListener("click", () => { B.qty = q; paint() })
      chips.appendChild(b)
    }
    card.appendChild(chips)
    const lim = el("label", "nb-lim"); lim.htmlFor = "nbLimit"
    const word = el("span"); word.id = "nbLimWord"; lim.appendChild(word)
    const val = el("b"); val.id = "nbLimVal"; lim.appendChild(val)
    lim.appendChild(el("span", null, "KUSD per ℏ"))
    card.appendChild(lim)
    const range = el("input"); range.type = "range"; range.id = "nbLimit"; range.step = "1"
    range.addEventListener("input", () => { B.tick = clamp(Number(range.value)); paint() })
    card.appendChild(range)
    const ends = el("div", "nb-ends"); ends.appendChild(el("span")); ends.appendChild(el("span")); ends.id = "nbEnds"; card.appendChild(ends)
    const sentence = el("p", "nb-sentence"); sentence.id = "nbSentence"; card.appendChild(sentence)
    const odds = el("p", "nb-odds"); odds.id = "nbOdds"; card.appendChild(odds)
    const acts = el("div", "nb-acts")
    const pin = el("button", "nb-pin"); pin.type = "button"; pin.id = "nbPin"; pin.addEventListener("click", pinIt); acts.appendChild(pin)
    const down = el("button", "nb-down", "Take it down"); down.type = "button"; down.id = "nbDown"; down.addEventListener("click", takeDown); acts.appendChild(down)
    card.appendChild(acts)
    const note = el("p", "nb-note"); note.id = "nbNote"; note.setAttribute("role", "status"); card.appendChild(note)

    const form = $("tbForm")
    form.parentNode.insertBefore(bell, form)
    form.parentNode.insertBefore(card, form)
    readRef(); setInterval(readRef, 60_000)
    setInterval(paintClock, 1000)
  }

  function clamp(t){ if(!B.ref) return t; const lo = Math.ceil(B.ref * (1 - BAND)), hi = Math.floor(B.ref * (1 + BAND)); return Math.max(lo, Math.min(hi, Math.round(t))) }

  function paintClock(){
    const c = $("nbClock"); if(!c) return
    const left = Math.max(0, nextBell(Date.now()) - Date.now()), s = Math.ceil(left / 1000)
    c.textContent = Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0")
  }

  async function pinIt(){
    if(B.sending || !B.ref || !V || !V.account) return
    const t = { side: B.side, qty: B.qty, tick: B.tick }
    B.sending = true; B.note = "Pinning your ticket…"; paint()
    const r = await root.tbSay(ticketText(t), KEEPER)
    B.sending = false
    if(r === "ok"){ B.mine = { ...t, at: Date.now(), bellAt: nextBell(Date.now()) }; keepTicket(B.mine); B.note = "" }
    else if(r === "chat-identity"){
      B.note = "Pinning a ticket needs your account verified once (one wallet signature). Nothing was pinned."
      if(root.katomiaAuthenticateModal) root.katomiaAuthenticateModal.open({ message: "Your ticket wasn't pinned: tickets go to the bell keeper as a private message, and messages need a verified account. Authenticate with one wallet signature, then press Pin my ticket again." })
    }
    else if(r === "absent") B.note = "The bell keeper isn't at the bell right now, so nothing was pinned. Try again in a minute."
    else B.note = "Your ticket didn't reach the bell keeper. Nothing was pinned; try again."
    paint()
  }
  async function takeDown(){
    if(B.sending || !B.mine) return
    B.sending = true; paint()
    const r = await root.tbSay("🔔 ticket off", KEEPER)
    B.sending = false
    if(r === "ok"){ B.mine = null; keepTicket(null); B.note = "Your ticket is down." }
    else B.note = "Couldn't reach the bell keeper; your ticket is still up."
    paint()
  }

  // set the trade page the way the ticket trades, and type what it pays, so the page's button can place it
  function setPage(t, tick){
    if(!V || V.busy) return
    const wantPay = t.side === "buy" ? KUSD : HBAR
    const payIsHbar = V.pay === HBAR
    if((wantPay === HBAR) !== payIsHbar){ $("tbFlip").click(); return }
    const input = $("tbPayAmt"), text = t.side === "buy" ? String(Number((t.qty * tick / TICK).toFixed(5))) : String(t.qty)
    if(input && input.value !== text){ input.value = text; input.dispatchEvent(new Event("input", { bubbles: true })) }
  }

  function paint(){
    if(!built) return
    paintClock()
    const t = B.mine, call = myCall()
    document.body.classList.toggle("bell-call", !!call || !!(V && V.busy))
    // the page's own button only when there is something to sign: connecting a wallet, or trading at the bell price
    document.body.classList.toggle("bell-wait", !!(V && V.account) && !call && !(V && V.busy))
    for(const s of ["buy", "sell"]) $("nbSide-" + s).setAttribute("aria-pressed", String(s === B.side))
    for(const b of document.querySelectorAll(".nb-chips button")) b.setAttribute("aria-pressed", String(Number(b.dataset.q) === B.qty))
    const ready = B.ref != null && B.tick != null
    const r = $("nbLimit")
    if(ready){ r.min = Math.ceil(B.ref * (1 - BAND)); r.max = Math.floor(B.ref * (1 + BAND)); r.value = B.tick }
    $("nbLimWord").textContent = B.side === "buy" ? "Pay up to" : "Take at least"
    $("nbLimVal").textContent = ready ? px(B.tick) : "…"
    const ends = $("nbEnds").children
    if(ready){ ends[0].textContent = px(Math.ceil(B.ref * (1 - BAND))); ends[1].textContent = px(Math.floor(B.ref * (1 + BAND))) }
    const cost = ready ? (B.qty * B.tick / TICK).toFixed(4) : "…"
    $("nbSentence").textContent = B.side === "buy" ? `Buy ${B.qty} ℏ, paying up to ${ready ? px(B.tick) : "…"} each: at most ${cost} KUSD.`
                                                  : `Sell ${B.qty} ℏ, taking at least ${ready ? px(B.tick) : "…"} each: at least ${cost} KUSD.`
    // how it sits next to the outside price (the house stands 0.2% either side of it)
    let odds = ""
    if(ready){
      const room = (B.tick - B.ref) / B.ref * (B.side === "buy" ? 1 : -1)
      odds = "Outside price now " + px(B.ref) + ". " + (room >= 0.002 ? "That's generous next to it, so it should cross." : room >= -0.001 ? "That's close to it. It may or may not cross." : "That's tight next to it. It will probably wait for a later bell.")
    }
    $("nbOdds").textContent = odds
    const pin = $("nbPin"), down = $("nbDown")
    pin.textContent = t ? "Replace my ticket" : "Pin my ticket"
    pin.disabled = B.sending || !ready || !(V && V.account) || !!call || !!(V && V.busy)
    down.hidden = !t; down.disabled = B.sending
    let note = B.note
    if(!note){
      if(!(V && V.account)) note = "Connect your wallet first, so you can sign when it rings."
      else if(call) note = "The bell rang at " + px(call.tick) + ". Your ticket crosses: trade at that price now, before the house stall's order closes."
      else if(t && Date.now() >= t.bellAt) note = "Your ticket is up: " + ticketText(t).replace(/^🔔 ticket /, "") + ". It didn't trade at the last bell, so it waits for the next one."
      else if(t) note = "Your ticket is up: " + ticketText(t).replace(/^🔔 ticket /, "") + ". Only the bell keeper sees it. Be here when it rings."
      else note = "Only the bell keeper sees your ticket. Nothing is on the order book until the bell."
    }
    $("nbNote").textContent = note
    if(call) setPage(t, call.tick)
  }

  root.tbSkin = {
    pair: [HBAR, KUSD],   // the bell's pair, shown even while the book is empty (katomia-trade.js choosePair)
    label(label, phase){
      const call = myCall()
      if(call && (label === "Trade now" || label === "Trade again" || label === "Try again")) return "Trade at " + px(call.tick) + " now"
      if(label === "Check your wallet") return "Rang! Check your wallet"
      return label
    },
    hint(text, phase){
      const call = myCall()
      if(call && phase !== "sign") return "One price for everyone who crossed. Your wallet asks you to sign once; both sides move together or nothing does."
      return text
    },
    plan({ pay, get, account }){
      const call = myCall(), t = B.mine
      if(!call || !t) return false          // nothing rang for you: send nothing
      const kusd = t.qty * call.tick * 10, hbar = t.qty * 1e8   // µKUSD at 0.00001 a tick, and tinybar
      const bundle = t.side === "buy"
        ? [{ accountId: account, asset: pay, amount: -kusd }, { accountId: account, asset: get, amount: hbar }]
        : [{ accountId: account, asset: pay, amount: -hbar }, { accountId: account, asset: get, amount: kusd }]
      B.mine = null; keepTicket(null)        // the keeper used it up at the bell, whatever happens next
      return { bundle }
    },
    render(v){
      build()
      if(!built) return
      V = v
      paint()
    }
  }
})(typeof window !== "undefined" ? window : globalThis)
