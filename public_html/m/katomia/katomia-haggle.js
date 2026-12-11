/* katomia-haggle.js — HAGGLE1 (owner 2026-12-11: "Go ahead with Haggle next"; DECIDE "Own market, Firm keeper";
 * KIX klab-2 #7648). Haggle, game 2 of The Fun Pair (design https://claude.ai/artifact/7Vga7jAvQ8qGNtGCGZbLuq).
 *
 * WHAT IT IS
 *   A game skin on the simple trade page, switched on by ?play=haggle, for the market t-haggle where the house stall
 *   is the only keeper (hbarlive_hts kbot/haggle/keeper.js). The keeper has a price tag for a lot (10 ℏ, HAGGLE4) and a rule
 *   it keeps private: a floor, how far it gives each time, and three offers. You:
 *     · Settle at <their ask>: fill or kill at the keeper's ticket, exactly as Trade now.
 *     · Settle at <a lower price> (1% under their ask to open, then halfway between your last offer and their ask,
 *       or the slider's price on the page's own button, HAGGLE7): your price for the lot rests for a few seconds as a
 *       real offer (GTD). The keeper either takes it (then you sign once and both sides move in one transaction), or
 *       answers with a new ticket: a lower price, or the same price again, which means no.
 *     · Walk away: start again.
 *   The price tag stays as it was when you first offered; their current ask is its own line under it.
 *   The conversation is read off the book itself: what the keeper's ticket did after your offer. Nothing is
 *   guessed or played back from a script, and nothing moves unless both of you sign.
 *
 * HOW IT HOOKS IN
 *   Like katomia-handshake.js: window.tbSkin.label / render, plus plan(), which katomia-trade.js asks for the
 *   order to send. This file never touches the trade's state; it types into the page's own amount box (so the
 *   page's own checks of balance and book still apply) and presses the page's own button.
 */
(function(root){
  "use strict"
  let on = false
  try { on = new URLSearchParams(location.search).get("play") === "haggle" } catch(_){}
  if(!on) return

  const HBAR = "HBAR"
  const OFFERS = 3            // the keeper hears three offers (its rule says the same; the page only mirrors it)
  const REST_MS = 30000       // an offer rests this long at most; the keeper answers in seconds
  const $ = id => document.getElementById(id)
  // the page's own button words while a step runs: those are never replaced by "Haggle again"
  const BUSY_LABELS = new Set(["Taking a seat…", "Placing your order…", "Check your wallet", "Signed. Settling…"])
  const el = (tag, cls, text) => { const e = document.createElement(tag); if(cls) e.className = cls; if(text != null) e.textContent = text; return e }

  let built = false, V = null, mode = null, H = fresh()
  function fresh(){ return { offers: 0, last: null, pending: null, log: [], final: false, done: false, lastPhase: "idle" } }

  // the keeper's ticket: the cheapest offer that gives what you get for what you pay (in t-haggle, the keeper's)
  function ticketIn(offers, pay, get){
    let best = null
    for(const o of offers || []){
      if(o.give.asset !== get || o.want.asset !== pay) continue
      // HAGGLE6 (owner's B177, 11 Dec 2026, 10:34 UTC): when the keeper accepts, it sends a fill-or-kill at YOUR price.
      // For a moment that order sits on the book, cheaper than the tag; read as a ticket it looked like a counter
      // ("Last word: I'll sell for 0.4640", your own offer), the page withdrew, and the deal expired unsigned.
      // The keeper's price is only ever a resting (GTD) ticket.
      if(o.tif === "FOK" || o.tif === "IOC") continue
      const unit = o.want.orig / o.give.orig
      if(!best || unit < best.unit) best = { orderId: o.orderId, name: o.playerName || "The keeper", accountId: o.accountId, lotRaw: o.give.raw, priceRaw: o.want.raw, unit }
    }
    return best
  }
  // HAGGLE4: a price on the grid shows all four of its figures ("0.4640 KUSD", not "0.464"); anything else shows in full.
  // HAGGLE7: each price on its own grid, so the price tag reads the same however far their ask has come down
  const amt = (raw, m) => {
    if(!m) return String(raw)
    const pg = gridOf(Number(raw))
    const g = Number(raw) > 0 && Number(raw) % pg === 0 ? Math.max(0, m.decimals - Math.round(Math.log10(pg))) : null
    return (Number(raw) / Math.pow(10, m.decimals)).toLocaleString("en-GB", g != null && m === (V && V.meta[V.pay]) ? { minimumFractionDigits: g, maximumFractionDigits: g } : { maximumFractionDigits: m.decimals }) + " " + m.symbol
  }

  function build(){
    if(built || !$("tradeBox")) return
    built = true
    document.body.classList.add("hg")
    const head = el("div", "hs-head")
    head.appendChild(el("p", "hs-kicker", "🎡 The Fun Pair · game 2 · play money on testnet"))
    head.appendChild(el("h2", "hs-title", "Haggle"))
    // HAGGLE3 (owner 2026-12-11: "make the give get sides clear … 20h is the product for sale, right? How much USD will
    // I pay … I give USD I get hbar"): every line says what is for sale, what you pay, and what you give and get
    const lede = el("p", "hs-lede"); lede.id = "hgLede"; head.appendChild(lede)
    $("tradeBox").parentNode.insertBefore(head, $("tradeBox"))

    const box = el("div", "hg-box"); box.id = "hgBox"
    const keeper = el("div", "hg-keeper")
    const kn = el("b", "hg-kname"); kn.id = "hgKeeper"; keeper.appendChild(kn)
    const pips = el("span", "hg-pips"); pips.id = "hgPips"; pips.setAttribute("role", "img"); keeper.appendChild(pips)
    box.appendChild(keeper)
    const tag = el("div", "hg-tag"); tag.id = "hgTag"
    tag.appendChild(el("span", "hg-tag-h", "For sale"))
    const tb = el("span", "hg-tag-big"); tb.id = "hgTagBig"; tag.appendChild(tb)
    const tp = el("span", "hg-tag-price"); tp.id = "hgTagPrice"; tag.appendChild(tp)
    const ask = el("span", "hg-ask"); ask.id = "hgAsk"; ask.hidden = true; tag.appendChild(ask)
    box.appendChild(tag)
    const log = el("div", "hg-log"); log.id = "hgLog"; log.setAttribute("aria-live", "polite"); box.appendChild(log)
    // HAGGLE7 (owner 2026-12-11: "the button presses should be basically like quick links for how you want to respond …
    // the text for the slider could actually be inside the button … we'll just say settle at and put the price in the
    // button"): every way to answer is a "Settle at <price>" button. Fixed prices first (their ask; 1% under it, or
    // halfway once you have offered), then the slider, whose price is on the page's own button under it.
    const pad = el("div", "hg-pad"); pad.id = "hgPad"
    pad.appendChild(el("span", "hg-lab", "Your move"))
    const range = el("input"); range.type = "range"; range.id = "hgOffer"; range.step = "1"
    range.setAttribute("aria-label", "Your price")
    range.addEventListener("input", paintPad)
    const quick = el("div", "hg-quick"); quick.id = "hgQuick"
    const qbtn = (id, fn) => {
      const b = el("button", "hg-btn hg-q"); b.type = "button"; b.id = id
      b.appendChild(el("span", "hg-q-main")); b.appendChild(el("span", "hg-q-why"))
      b.addEventListener("click", fn); quick.appendChild(b); return b
    }
    qbtn("hgTake", () => go("take"))
    pad.appendChild(quick)
    pad.appendChild(el("span", "hg-lab hg-own", "Or make an offer"))
    // HAGGLE8 (owner 2026-12-11): "you cannot settle at three prices": only their ask is "Settle at"; every other
    // price is an offer. The page's own button carries the slider's price, and sits ABOVE the slider, so a thumb on
    // the slider never covers the price it is setting. At the top of the slider the button reads "Settle at" (their ask).
    pad.appendChild($("tbCta"))
    // HAGGLE9 (owner 2026-12-11): how far under their ask the slider is, muted, under the button, as you slide
    const pct = el("p", "hg-pct"); pct.id = "hgPct"; pct.setAttribute("aria-live", "polite"); pad.appendChild(pct)
    pad.appendChild(range)
    const ends = el("div", "hg-ends"); ends.appendChild(el("span", null, "")); ends.appendChild(el("span", null, "")); ends.id = "hgEnds"; pad.appendChild(ends)
    // presets only move the slider (nothing is sent): each turn stays one choice, settle at their ask or offer the slider's price
    const presets = el("div", "hg-presets"); presets.id = "hgPresets"
    const preset = (id, text, at) => {
      const b = el("button", "hg-preset", text); b.type = "button"; b.id = id
      b.addEventListener("click", () => { const p = at(); if(!p) return; range.value = String(p); paintPad(); try { range.focus() } catch(_){} })
      presets.appendChild(b)
    }
    preset("hgP1", "1% under", () => { const t = ticket(); return t ? underBy(t.priceRaw, 1) : 0 })
    preset("hgPHalf", "Meet halfway", () => { const n = near(); return n ? n.price : 0 })
    pad.appendChild(presets)
    pad.appendChild($("tbHint"))
    const walk = el("button", "hg-link", "Walk away"); walk.type = "button"; walk.id = "hgWalk"
    walk.addEventListener("click", () => { if(V && V.busy) return; restart() })
    pad.appendChild(walk)
    box.appendChild(pad)
    const form = $("tbForm").firstElementChild
    form.insertBefore(box, form.firstChild)
    // HAGGLE2: after a deal, or with the offers used up, the main button starts again and the page's own trade never runs
    $("tbCta").addEventListener("click", e => {
      if(!V || V.busy || !(H.done || H.final)) return
      if(!V.account) return                  // "Connect wallet" stays the page's own
      e.stopImmediatePropagation(); e.preventDefault()
      restart()
    }, true)
  }
  // a fresh haggle: a new conversation, three offers, the slider back near the tag; nothing is sent
  function restart(){
    const flipped = H.flipped
    H = fresh(); H.flipped = flipped
    const r = $("hgOffer"); if(r) r.dataset.ask = ""
    paintAll()
    try { offering = true; $("tbCta").textContent = offerLabel() } catch(_){}
  }

  function ticket(){ return V ? ticketIn(V.offers, V.pay, V.get) : null }
  // HAGGLE4 (owner 2026-12-11: "Reduce decimals to human level eg 4 sig fig"): offers move in steps of the price's
  // fourth significant figure (0.0001 KUSD at about 0.47 KUSD), the grid the keeper prices on, so every amount shown
  // is short and is exactly the amount sent
  function gridOf(priceRaw){ return Math.pow(10, Math.max(0, Math.floor(Math.log10(Math.max(1, priceRaw))) - 3)) }
  function halfway(){ const t = ticket(); if(!t || H.last == null) return 0; const g = gridOf(t.priceRaw); return Math.round((H.last + t.priceRaw) / 2 / g) * g }
  function say(who, text){ H.log.push({ who, text }); if(H.log.length > 12) H.log.shift(); paintLog() }

  function paintLog(){
    const log = $("hgLog"); if(!log) return
    log.textContent = ""
    for(const l of H.log){ const d = el("div", "hg-line " + l.who); d.appendChild(el("span", "hg-bub", l.text)); log.appendChild(d) }
  }
  // the fixed-price answer besides their ask: 1% under it to open, then halfway between your last offer and their ask
  function near(){
    const t = ticket(); if(!t || !V || H.final || H.done || H.offers >= OFFERS) return null
    const g = gridOf(t.priceRaw)
    if(H.last != null && H.last < t.priceRaw){
      const p = halfway()
      return p > H.last && p < t.priceRaw ? { price: p, why: "meet halfway" } : null
    }
    return null
  }
  // HAGGLE9: a price `pct` percent under their ask, on its grid
  function underBy(ask, pct){ const g = gridOf(ask); return Math.round(ask * (1 - pct / 100) / g) * g }
  let offering = false   // the page's button is showing the slider's "Settle at …" (not a step of its own)
  function offerLabel(){
    const r = $("hgOffer"), t = ticket()
    if(!(t && V && r && r.value)) return "Make an offer"
    const p = Number(r.value)
    return (p >= t.priceRaw ? "Settle at " : "Offer ") + amt(p, V.meta[V.pay])
  }
  function paintPad(){
    const t = ticket(), r = $("hgOffer"); if(!t || !r || !V) return
    const mp = V.meta[V.pay]
    // HAGGLE9 (owner 2026-12-11: "should feel consistent, so probably relative"): the slider runs from 2% under
    // their ask to their ask, and starts at 1% under it each time their ask changes
    const g = gridOf(t.priceRaw), lo = Math.ceil(t.priceRaw * 0.98 / g) * g, hi = Math.floor(t.priceRaw / g) * g
    r.step = String(g); r.min = String(lo); r.max = String(hi)
    if(r.dataset.ask !== String(t.priceRaw) || Number(r.value) > hi || Number(r.value) < lo || Number(r.value) % g){ r.value = String(underBy(t.priceRaw, 1)); r.dataset.ask = String(t.priceRaw) }
    const under = (t.priceRaw - Number(r.value)) / t.priceRaw * 100
    $("hgPct").textContent = under <= 0.005 ? "Their ask: this settles" : under.toFixed(1) + "% under their ask"
    const ends = $("hgEnds").children; ends[0].textContent = amt(lo, mp); ends[1].textContent = amt(t.priceRaw, mp) + " (their ask)"
    if(offering && !V.busy && !H.done && !H.final) $("tbCta").textContent = offerLabel()
    // the page's own amount box carries the ticket's price, so its own book and balance checks apply
    const input = $("tbPayAmt"), want = String(Number(t.priceRaw) / Math.pow(10, mp.decimals))
    if(input.value !== want && !V.busy){ input.value = want; input.dispatchEvent(new Event("input", { bubbles: true })) }
  }
  function paintAll(){
    const t = ticket()
    if(V){   // HAGGLE3: the pair in words (on t-haggle: "selling ℏ. You pay in KUSD, the testnet dollar.")
      const sell = V.meta[V.get].symbol, pay = V.meta[V.pay].symbol
      const who = t ? t.name.replace(/^\W+/, "").replace(/ · .*$/, "") : ""
      $("hgLede").textContent = (!who ? "The keeper" : /^[a-z]/.test(who) ? "The " + who : who) + " is selling " + sell + ". You pay in " + pay
        + (pay === "KUSD" ? ", the testnet dollar" : "") + ". The price tag is where it starts: settle at their ask, or offer less (up to three offers)"
        + " and see how far they come down. If they take yours, you both sign and both sides move in one transaction."
    }
    $("hgKeeper").textContent = t ? t.name : "The keeper"
    const pips = $("hgPips"); pips.textContent = ""
    for(let i = 0; i < OFFERS; i++) pips.appendChild(el("i", i < OFFERS - H.offers ? "on" : ""))
    pips.setAttribute("aria-label", "Offers left: " + Math.max(0, OFFERS - H.offers) + " of " + OFFERS)
    $("hgTagBig").textContent = t && V ? amt(t.lotRaw, V.meta[V.get]) : "Nothing for sale right now"
    // HAGGLE7 (owner 2026-12-11: "in a haggling situation, the price tag doesn't change … it's the current ask"): the
    // tag as it stood when you made your first offer stays as it is; their ask, once lower, is its own line under it
    if(t && (H.startTag == null || H.offers === 0)) H.startTag = t.priceRaw
    const mp = V && V.meta[V.pay], down = !!(t && H.startTag != null && t.priceRaw < H.startTag)
    $("hgTagPrice").textContent = t && V ? "Price tag: " + amt(H.startTag, mp) : ""
    $("hgAsk").hidden = !down
    $("hgAsk").textContent = down ? "They ask now: " + amt(t.priceRaw, mp) : ""
    const busy = !!(V && V.busy)
    const take = $("hgTake")
    take.children[0].textContent = t && V ? "Settle at " + amt(t.priceRaw, mp) : "Settle at their ask"
    take.children[1].textContent = down ? "their ask now" : "the price tag"
    take.disabled = busy || !t || !V.account || H.done
    const off = busy || H.final || H.done || !t
    $("hgP1").disabled = off
    $("hgPHalf").hidden = !near(); $("hgPHalf").disabled = off
    $("hgWalk").disabled = busy
    $("hgOffer").disabled = busy || H.final || H.done || !t
    paintPad(); paintLog()
  }

  // press the page's own button; plan() below tells the page what to send
  function go(m){
    if(!V || V.busy) return
    if(!V.account){ $("tbCta").click(); return }   // connect first; the answer is pressed again once connected
    if(m === "offer" && (H.final || H.offers >= OFFERS)) return
    mode = m
    $("tbCta").click()
  }

  // what an attempt came to, read off the book: the keeper's ticket after your offer
  function settle(v){
    const was = H.pending; H.pending = null
    if(!was) return
    if(v.phase === "done"){ H.done = true; say("them", "Inside the rule. Done: it's yours."); return }
    if(was.mode === "take") return
    const now = H.seen || ticketIn(v.offers, v.pay, v.get)
    H.seen = null
    const mp = v.meta[v.pay]
    if(now && now.orderId !== was.ticketId && now.priceRaw < was.priceRaw){
      say("them", (H.offers >= OFFERS ? "Last word: I'll sell for " : "Not that low. I'll sell for ") + amt(now.priceRaw, mp) + ".")
    } else if(now && now.orderId !== was.ticketId){
      say("them", H.offers >= OFFERS ? "Still " + amt(now.priceRaw, mp) + ". The rule stops here." : "That is outside my rule. Still " + amt(now.priceRaw, mp) + ".")
    } else say("them", "No answer. Your offer lapsed; nothing moved.")
    if(H.offers >= OFFERS) H.final = true
  }

  root.tbSkin = {
    // HAGGLE2 (owner 2026-12-11: "Haggle again triggered a trade"): after a deal, or once the three offers are used,
    // the main button starts a fresh haggle and sends nothing (the capture listener in build()); it never re-offers
    label(label, phase){
      offering = false
      if(H.done && !BUSY_LABELS.has(label) && label !== "Connect wallet" && label !== "Opening your wallet…") return "Haggle again"
      if(H.final && !BUSY_LABELS.has(label) && label !== "Connect wallet" && label !== "Opening your wallet…") return "Start again"
      if(label === "Trade now" || label === "Trade again" || label === "Try again"){ offering = true; return offerLabel() }   // HAGGLE7
      if(label === "Placing your order…") return mode === "take" ? "Taking it…" : "Your offer is on the counter…"
      if(label === "Check your wallet") return "Deal! Check your wallet"
      return label
    },
    hint(text, phase){
      if(/^Fills now or not at all/.test(text)) return "An offer stands for a few seconds. If they take it, or you settle at their ask, your wallet asks you to sign once; if not, nothing moves."
      if(phase === "order") return H.pending && H.pending.mode === "offer" ? "Waiting for the keeper's answer." : text
      return text
    },
    plan({ pay, get, account }){
      const t = ticket()
      let m = mode || "offer"; mode = null
      // HAGGLE8: the slider at the top is their ask: that is settling, exactly as the "Settle at" button
      if(m === "offer" && t && Number($("hgOffer").value) >= t.priceRaw) m = "take"
      if(!t || !V) return false            // nothing to haggle over: send nothing (never the page's own Trade now)
      if(m === "take"){
        H.pending = { mode: "take", ticketId: t.orderId, priceRaw: t.priceRaw }
        say("you", "I'll settle at " + amt(t.priceRaw, V.meta[pay]) + " for " + amt(t.lotRaw, V.meta[get]) + ".")
        return { bundle: [{ accountId: account, asset: pay, amount: -t.priceRaw }, { accountId: account, asset: get, amount: t.lotRaw }] }
      }
      if(H.done || H.final || H.offers >= OFFERS) return false
      const offer = Math.max(1, Math.min(t.priceRaw, Number($("hgOffer").value) || 0))
      H.offers += 1; H.last = offer
      H.pending = { mode: "offer", ticketId: t.orderId, priceRaw: t.priceRaw }
      // HAGGLE5 (owner's B176: "That's not a question, that's an offer"): a statement, not a question
      say("you", "I'll offer " + amt(offer, V.meta[pay]) + " for " + amt(t.lotRaw, V.meta[get]) + ".")
      const ticketId = t.orderId
      return {
        bundle: [{ accountId: account, asset: pay, amount: -offer }, { accountId: account, asset: get, amount: t.lotRaw }],
        timeInForce: "GTD", restMs: REST_MS,
        // the keeper answered: its ticket is a new one (a lower price, or the same price again: no)
        // (read off the socket's latest state, which is fresher than the page's last read of the book: kept for settle())
        stopWhen: ({ offers }) => { const now = ticketIn(offers, pay, get); if(now && now.orderId !== ticketId){ H.seen = now; return true } return false },
        stoppedText: "",   // the conversation says it ("The rule allows …"); no banner repeats it
        goneText: "The keeper did not take your offer. Nothing moved."
      }
    },
    render(v){
      build()
      if(!built) return
      V = v
      // Haggle buys the base asset (ℏ when it is in the pair): set the page's way round once
      const base = v.pay === HBAR || v.get === HBAR ? HBAR : v.pair && v.pair[0]
      if(v.get !== base && !v.busy && !H.flipped){ H.flipped = true; $("tbFlip").click(); return }
      if(v.phase !== H.lastPhase){
        if((v.phase === "done" || v.phase === "failed") && H.lastPhase !== "idle") settle(v)
        H.lastPhase = v.phase
      }
      paintAll()
      // HAGGLE2: the page words its button before this paint, so a deal or a used-up haggle is said here at once
      if(!v.busy && v.account && (H.done || H.final)) $("tbCta").textContent = H.done ? "Haggle again" : "Start again"
    }
  }
})(typeof window !== "undefined" ? window : globalThis)
