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
  // HAGGLE-NFT1 (owner 2026-12-11, KIX klab-2 #4674: "NFT is probably where the primary use case would be"):
  // ?play=haggle&nft=<token>[&serial=<n>] haggles over that token's NFTs, one lot each. Purple Chickens (testnet) has its
  // pictures on this site; any other token shows its name only.
  let NFT = null, SERIAL0 = null
  try { const q = new URLSearchParams(location.search); const t = q.get("nft"); if(/^\d+\.\d+\.\d+$/.test(t || "")) NFT = t; SERIAL0 = Number(q.get("serial")) || null } catch(_){}
  const CHICKENS = "0.0.11834785"
  const isNft = a => /#\d+$/.test(String(a || ""))
  const serialOf = a => Number(String(a).split("#")[1]) || null
  const picOf = a => NFT === CHICKENS && serialOf(a) ? "/nft/purple-chickens/" + serialOf(a) + ".svg" : ""
  const names = {}   // asset → "Purple Chicken #3: Plum", from the token's own metadata on this site
  function nameOf(a){
    if(!isNft(a)) return ""
    if(names[a] == null && NFT === CHICKENS){
      names[a] = ""
      fetch("/nft/purple-chickens/" + serialOf(a) + ".json").then(r => r.ok ? r.json() : null).then(j => { if(j && j.name){ names[a] = String(j.name); try { paintAll() } catch(_){} } }).catch(() => {})
    }
    return names[a] || ((V && V.meta[a] && V.meta[a].symbol) || a)
  }
  // HAGGLE-NFT1 (owner: "for an NFT … you could go full Morocco style market"): the slider reaches far further under an
  // NFT's ask than a currency's, starts further under it, and a price can be typed (both kinds)
  const BOTTOM = NFT ? 50 : 2, START = NFT ? 10 : 1
  const OFFERS = 3            // the keeper hears three offers (its rule says the same; the page only mirrors it)
  const REST_MS = 30000       // an offer rests this long at most; the keeper answers in seconds
  const $ = id => document.getElementById(id)
  // the page's own button words while a step runs: those are never replaced by "Haggle again"
  const BUSY_LABELS = new Set(["Taking a seat…", "Placing your order…", "Check your wallet", "Signed. Settling…"])
  const el = (tag, cls, text) => { const e = document.createElement(tag); if(cls) e.className = cls; if(text != null) e.textContent = text; return e }

  let built = false, recalled = false, V = null, mode = null, H = fresh()
  function fresh(){ return { offers: 0, last: null, pending: null, log: [], final: false, done: false, lastPhase: "idle", lo: null } }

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
    // HAGGLE-NFT1: the lots on offer (one chip per NFT, its picture and ask), and a note when your account cannot
    // receive this token yet
    const lots = el("div", "hg-lots"); lots.id = "hgLots"; lots.hidden = !NFT; box.appendChild(lots)
    const tag = el("div", "hg-tag"); tag.id = "hgTag"
    const pic = el("img", "hg-pic"); pic.id = "hgPic"; pic.hidden = true; pic.width = 220; pic.height = 220; tag.appendChild(pic)
    tag.appendChild(el("span", "hg-tag-h", "For sale"))
    const tb = el("span", "hg-tag-big"); tb.id = "hgTagBig"; tag.appendChild(tb)
    const tp = el("span", "hg-tag-price"); tp.id = "hgTagPrice"; tag.appendChild(tp)
    const ask = el("span", "hg-ask"); ask.id = "hgAsk"; ask.hidden = true; tag.appendChild(ask)
    box.appendChild(tag)
    const assoc = el("p", "hg-assoc"); assoc.id = "hgAssoc"; assoc.hidden = true; box.appendChild(assoc)
    const log = el("div", "hg-log"); log.id = "hgLog"; log.setAttribute("aria-live", "polite"); box.appendChild(log)
    // HAGGLE7 (owner 2026-12-11: "the button presses should be basically like quick links for how you want to respond …
    // the text for the slider could actually be inside the button … we'll just say settle at and put the price in the
    // button"): every way to answer is a "Settle at <price>" button. Fixed prices first (their ask; 1% under it, or
    // halfway once you have offered), then the slider, whose price is on the page's own button under it.
    const pad = el("div", "hg-pad"); pad.id = "hgPad"
    pad.appendChild(el("span", "hg-lab", "Your move"))
    // HAGGLE-NFT6 (owner 2026-12-11): the account row stays where the page has it, under the buttons (HAGGLE-NFT5 moved it
    // into "Your move", where it read as the chicken's seller and as a box around the Settle button); its label says
    // whose it is
    try { const l = $("tbAcctRow").querySelector("label"); if(l) l.textContent = "Your account" } catch(_){}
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
    // HAGGLE-NFT5 (owner: "make it clearer and more obvious when there's not enough balance"): its own line, in red
    const short = el("p", "hg-short"); short.id = "hgShort"; short.setAttribute("role", "alert"); short.hidden = true; pad.appendChild(short)
    pad.appendChild(range)
    const ends = el("div", "hg-ends"); ends.appendChild(el("span", null, "")); ends.appendChild(el("span", null, "")); ends.id = "hgEnds"; pad.appendChild(ends)
    // presets only move the slider (nothing is sent): each turn stays one choice, settle at their ask or offer the slider's price
    const presets = el("div", "hg-presets"); presets.id = "hgPresets"
    const preset = (id, text, at) => {
      const b = el("button", "hg-preset", text); b.type = "button"; b.id = id
      b.addEventListener("click", () => { const p = at(); if(!p) return; range.value = String(p); paintPad(); try { range.focus() } catch(_){} })
      presets.appendChild(b)
    }
    preset("hgP1", START + "% under", () => { const t = ticket(); return t ? underBy(t.priceRaw, START) : 0 })
    if(NFT) preset("hgP2", "25% under", () => { const t = ticket(); return t ? underBy(t.priceRaw, 25) : 0 })
    preset("hgPHalf", "Meet halfway", () => { const n = near(); return n ? n.price : 0 })
    // HAGGLE-NFT1 (owner 2026-12-11: "you might well have a button … enter price … and it recalibrates the slider"):
    // type a price; one under the slider's bottom redraws the slider down to it. Nothing is sent until you press Offer.
    const typeBtn = el("button", "hg-preset", "Enter a price"); typeBtn.type = "button"; typeBtn.id = "hgType"; presets.appendChild(typeBtn)
    pad.appendChild(presets)
    const typed = el("div", "hg-typed"); typed.id = "hgTyped"; typed.hidden = true
    const tin = el("input"); tin.type = "number"; tin.id = "hgTypeIn"; tin.min = "0"; tin.step = "any"; tin.inputMode = "decimal"; tin.setAttribute("aria-label", "Your price")
    const tset = el("button", "hg-preset", "Set"); tset.type = "button"; tset.id = "hgTypeSet"
    typed.appendChild(tin); typed.appendChild(tset); pad.appendChild(typed)
    typeBtn.addEventListener("click", () => { typed.hidden = !typed.hidden; if(!typed.hidden) try { tin.focus() } catch(_){} })
    const setTyped = () => {
      const t = ticket(); if(!t || !V) return
      const m = V.meta[V.pay], g = gridOf(t.priceRaw)
      let p = Math.round(Number(tin.value) * Math.pow(10, m.decimals) / g) * g
      if(!(p > 0)) return
      p = Math.min(p, Math.floor(t.priceRaw / g) * g)
      H.lo = Math.min(p, H.lo == null ? p : H.lo)
      paintPad(); range.value = String(p); paintPad()
      typed.hidden = true; try { range.focus() } catch(_){}
    }
    tset.addEventListener("click", setTyped)
    tin.addEventListener("keydown", e => { if(e.key === "Enter"){ e.preventDefault(); setTyped() } })
    pad.appendChild($("tbHint"))
    const walk = el("button", "hg-link", "Walk away"); walk.type = "button"; walk.id = "hgWalk"
    walk.addEventListener("click", () => { if(V && V.busy) return; restart() })
    pad.appendChild(walk)
    box.appendChild(pad)
    const form = $("tbForm").firstElementChild
    form.insertBefore(box, form.firstChild)
    // HAGGLE-NFT4: a press anywhere on Haggle's buttons is reported (a switched-off button does nothing, and said nothing)
    box.addEventListener("pointerup", e => {
      const b = e.target && e.target.closest ? e.target.closest("button") : null
      if(!b) return
      try { if(typeof root.kdiag === "function") root.kdiag("trade:press", { haggle: b.id || b.className, label: b.textContent.slice(0, 60), off: b.disabled, get: V && V.get, have: V && V.have, offer: ($("hgOffer") || {}).value }) } catch(_){}
    }, true)
    // HAGGLE2: after a deal, or with the offers used up, the main button starts again and the page's own trade never runs
    $("tbCta").addEventListener("click", e => {
      if(!V || V.busy || !(H.done || H.final)) return
      if(!V.account) return                  // "Connect wallet" stays the page's own
      e.stopImmediatePropagation(); e.preventDefault()
      if(H.final && !H.done && spentOf(V.get)) return   // HAGGLE-NFT8: the keeper still counts your offers on this one
      restart()
    }, true)
  }
  // HAGGLE-NFT8 (owner 2026-12-11, #2: three offers above its floor all "Still 120.0 ℏ"): the keeper remembers your offers
  // on a lot (the chicken keeper locks you out for 10 minutes once they are used; the currency keeper holds its last word
  // for 5). The page remembers them as long, per lot, so "start again" never shows offers the keeper will not hear.
  const MEMORY_MS = (NFT ? 10 : 5) * 60_000, SPENT_KEY = "katomia.haggle.spent.v1"
  function spentAll(){ try { return JSON.parse(localStorage.getItem(SPENT_KEY) || "{}") || {} } catch(_){ return {} } }
  function spentOf(asset){ const s = spentAll()[asset]; return s && Date.now() - Number(s.at) < MEMORY_MS ? s : null }
  function keepSpent(asset, s){ try { const all = spentAll(), now = Date.now(); for(const k of Object.keys(all)) if(now - Number(all[k].at) >= MEMORY_MS) delete all[k]; if(s) all[asset] = s; else delete all[asset]; localStorage.setItem(SPENT_KEY, JSON.stringify(all)) } catch(_){} }
  function recall(){ const s = V && spentOf(V.get); if(s){ H.offers = Math.min(OFFERS, Number(s.offers) || 0); H.final = !!s.final || H.offers >= OFFERS; H.finalAt = Number(s.at) } }
  const backIn = () => Math.max(1, Math.ceil((Number(H.finalAt || Date.now()) + MEMORY_MS - Date.now()) / 60_000))
  // a fresh haggle: a new conversation, the offers the keeper will still hear, the slider back near the tag; nothing is sent
  function restart(){
    const flipped = H.flipped
    H = fresh(); H.flipped = flipped; recall()
    const r = $("hgOffer"); if(r) r.dataset.ask = ""
    paintAll()
    try { offering = true; $("tbCta").textContent = offerLabel() } catch(_){}
  }

  function ticket(){ return V ? ticketIn(V.offers, V.pay, V.get) : null }
  const lotText = t => isNft(V.get) ? nameOf(V.get) : amt(t.lotRaw, V.meta[V.get])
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
  // what the account holds, rounded DOWN to four figures (31.40175197 ℏ reads "31.40 ℏ"), so it never reads as more
  function haveText(){ const mp = V.meta[V.pay], g = gridOf(V.have || 1); return amt(Math.floor(V.have / g) * g, mp) }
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
    // HAGGLE-NFT1: an NFT's slider reaches 50% under their ask and starts 10% under; a typed price lower than the
    // slider's bottom redraws the slider down to it (H.lo), until their ask changes
    const g = gridOf(t.priceRaw), hi = Math.floor(t.priceRaw / g) * g
    if(r.dataset.ask !== String(t.priceRaw)) H.lo = null
    const lo = H.lo != null ? Math.min(H.lo, Math.ceil(t.priceRaw * (1 - BOTTOM / 100) / g) * g) : Math.ceil(t.priceRaw * (1 - BOTTOM / 100) / g) * g
    r.step = String(g); r.min = String(lo); r.max = String(hi)
    if(r.dataset.ask !== String(t.priceRaw) || Number(r.value) > hi || Number(r.value) < lo || Number(r.value) % g){
      let v = underBy(t.priceRaw, START)
      // HAGGLE-NFT4: never start above what you can pay (31.40 ℏ against a 54 ℏ start left the button switched off)
      if(V.have != null && v > V.have) v = Math.max(lo, Math.floor(V.have / g) * g)
      r.value = String(v); r.dataset.ask = String(t.priceRaw)
    }
    const under = (t.priceRaw - Number(r.value)) / t.priceRaw * 100
    const over = V.have != null && Number(r.value) > V.have
    $("hgPct").textContent = under <= 0.005 ? "Their ask: this settles" : under.toFixed(1) + "% under their ask"
    $("hgShort").hidden = !over
    $("hgShort").textContent = over ? "Not enough " + mp.symbol + ": " + V.account + " has " + haveText() + ". Offer less, or choose another account below." : ""
    const ends = $("hgEnds").children; ends[0].textContent = amt(lo, mp); // HAGGLE-UI10 (owner B179: "put the 52 right at the end"): their ask's price sits right under the slider's end,
    // "their ask" on its own line below it, so the price is not read as the middle of the scale
    ends[1].textContent = ""; ends[1].appendChild(el("b", null, amt(t.priceRaw, mp))); ends[1].appendChild(el("span", null, "their ask"))
    if(offering && !V.busy && !H.done && !H.final) $("tbCta").textContent = offerLabel()
    // the page's own amount box carries the price you would pay with the main button, so the page's own balance check
    // judges your offer, not their ask. HAGGLE-NFT3 (owner 2026-12-11: "#10 worked. Can't get any more tho, nothing on
    // button press"): it carried their ask, so with 31.40 ℏ left every chicken (asks from 40 ℏ) switched the button off,
    // even for an offer the account could pay.
    const input = $("tbPayAmt"), want = String(Number(r.value) / Math.pow(10, mp.decimals))
    if(input.value !== want && !V.busy){ input.value = want; input.dispatchEvent(new Event("input", { bubbles: true })) }
  }
  function paintAll(){
    const t = ticket()
    if(V){   // HAGGLE3: the pair in words (on t-haggle: "selling ℏ. You pay in KUSD, the testnet dollar.")
      const sell = isNft(V.get) ? nameOf(V.get) : V.meta[V.get].symbol, pay = V.meta[V.pay].symbol
      const who = t ? t.name.replace(/^\W+/, "").replace(/ · .*$/, "") : ""
      $("hgLede").textContent = (!who ? "The keeper" : /^[a-z]/.test(who) ? "The " + who : who) + " is selling " + sell + ". You pay in " + pay
        + (pay === "KUSD" ? ", the testnet dollar" : "") + ". The price tag is where it starts: settle at their ask, or offer less (up to three offers)"
        + " and see how far they come down. If they take yours, you both sign and both sides move in one transaction."
    }
    $("hgKeeper").textContent = t ? t.name : "The keeper"
    const pips = $("hgPips"); pips.textContent = ""
    for(let i = 0; i < OFFERS; i++) pips.appendChild(el("i", i < OFFERS - H.offers ? "on" : ""))
    pips.setAttribute("aria-label", "Offers left: " + Math.max(0, OFFERS - H.offers) + " of " + OFFERS)
    $("hgTagBig").textContent = t && V ? lotText(t) : "Nothing for sale right now"
    const pic = t && V ? picOf(V.get) : ""
    $("hgPic").hidden = !pic; if(pic && $("hgPic").getAttribute("src") !== pic){ $("hgPic").src = pic; $("hgPic").alt = nameOf(V.get) }
    paintLots(); paintAssoc()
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
    const short = !!(t && V && V.have != null && t.priceRaw > V.have)
    take.children[1].textContent = short ? "more than you have" : down ? "their ask now" : "the price tag"
    take.disabled = busy || !t || !V.account || H.done || short
    const off = busy || H.final || H.done || !t
    $("hgP1").disabled = off; if($("hgP2")) $("hgP2").disabled = off; $("hgType").disabled = off
    $("hgPHalf").hidden = !near(); $("hgPHalf").disabled = off
    $("hgWalk").disabled = busy
    $("hgOffer").disabled = busy || H.final || H.done || !t
    paintPad(); paintLog()
  }

  // HAGGLE-NFT1: one chip per NFT of the token on offer, cheapest ask shown; choosing one switches the page's pair
  function lotsIn(){
    const out = new Map()
    for(const o of (V && V.offers) || []){
      if(!isNft(o.give.asset) || String(o.give.asset).split("#")[0] !== NFT || o.want.asset !== HBAR) continue
      const p = o.want.raw, a = o.give.asset
      if(!out.has(a) || p < out.get(a)) out.set(a, p)
    }
    return [...out.entries()].sort((x, y) => serialOf(x[0]) - serialOf(y[0]))
  }
  function chooseLot(a){
    if(!V || V.busy || a === V.get) return
    const sel = $("tbPair"), want = [HBAR, a].sort().join("|")
    if(![...sel.options].some(o => o.value === want)) return
    sel.value = want; sel.dispatchEvent(new Event("change", { bubbles: true }))
    H = fresh(); const r = $("hgOffer"); if(r) r.dataset.ask = ""
    setTimeout(() => { recall(); try { paintAll() } catch(_){} }, 0)   // HAGGLE-NFT8: what the keeper remembers of this lot
  }
  function paintLots(){
    const box = $("hgLots"); if(!box || !NFT || !V) return
    const lots = lotsIn(), key = lots.map(x => x.join(":")).join(",") + "|" + V.get
    if(box.dataset.key === key) return
    box.dataset.key = key; box.textContent = ""
    if(!lots.length){ box.appendChild(el("p", "hg-lots-none", "Nothing of this token is on offer right now.")); return }
    if(SERIAL0 && !box.dataset.picked){ box.dataset.picked = "1"; const a = NFT + "#" + SERIAL0; if(lots.some(x => x[0] === a) && a !== V.get) setTimeout(() => chooseLot(a), 0) }
    for(const [a, p] of lots){
      const b = el("button", "hg-lot" + (a === V.get ? " on" : "")); b.type = "button"; b.dataset.asset = a
      b.setAttribute("aria-pressed", a === V.get ? "true" : "false")
      const src = picOf(a); if(src){ const i = el("img"); i.src = src; i.alt = ""; i.width = 56; i.height = 56; b.appendChild(i) }
      b.appendChild(el("span", "hg-lot-n", "#" + serialOf(a)))
      b.appendChild(el("span", "hg-lot-p", amt(p, V.meta[HBAR])))
      b.addEventListener("click", () => chooseLot(a))
      box.appendChild(b)
    }
  }
  const assocSeen = {}   // account → true (can receive) / false / undefined (not known yet)
  function paintAssoc(){
    const n = $("hgAssoc"); if(!n) return
    const acct = V && V.account
    if(!NFT || !acct){ n.hidden = true; return }
    if(!(acct in assocSeen)){
      assocSeen[acct] = undefined
      const net = (V.network || "testnet") === "mainnet" ? "mainnet-public" : "testnet"
      const base = "https://" + net + ".mirrornode.hedera.com/api/v1/accounts/" + encodeURIComponent(acct)
      Promise.all([fetch(base + "/tokens?token.id=" + NFT).then(r => r.json()), fetch(base + "?transactions=false").then(r => r.json())])
        .then(([tk, ac]) => { const has = (tk.tokens || []).length > 0, auto = Number(ac.max_automatic_token_associations); assocSeen[acct] = has || auto !== 0; try { paintAll() } catch(_){} })
        .catch(() => { assocSeen[acct] = true })
    }
    n.hidden = assocSeen[acct] !== false
    n.textContent = assocSeen[acct] === false ? acct + " can't receive this token yet. In your wallet, associate token " + NFT + " (HashPack: add token), then come back: until then a deal cannot settle." : ""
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
    if(v.phase === "done"){ H.done = true; keepSpent(v.get, null); say("them", "Inside the rule. Done: it's yours."); return }
    if(was.mode === "take") return
    const now = H.seen || ticketIn(v.offers, v.pay, v.get)
    H.seen = null
    const mp = v.meta[v.pay]
    if(now && now.orderId !== was.ticketId && now.priceRaw < was.priceRaw){
      say("them", (H.offers >= OFFERS ? "Last word: I'll sell for " : "Not that low. I'll sell for ") + amt(now.priceRaw, mp) + ".")
    } else if(now && now.orderId !== was.ticketId){
      say("them", H.offers >= OFFERS ? "Still " + amt(now.priceRaw, mp) + ". The rule stops here." : "That is outside my rule. Still " + amt(now.priceRaw, mp) + ".")
    } else say("them", "No answer. Your offer lapsed; nothing moved.")
    if(H.offers >= OFFERS){ H.final = true; H.finalAt = Date.now() }
    keepSpent(v.get, { offers: H.offers, final: H.final, at: Date.now() })   // HAGGLE-NFT8
  }

  root.tbSkin = {
    nft: NFT,   // HAGGLE-NFT1: the trade page takes this token's NFT offers in (katomia-trade.js nftWanted)
    // HAGGLE2 (owner 2026-12-11: "Haggle again triggered a trade"): after a deal, or once the three offers are used,
    // the main button starts a fresh haggle and sends nothing (the capture listener in build()); it never re-offers
    label(label, phase){
      offering = false
      if(H.done && !BUSY_LABELS.has(label) && label !== "Connect wallet" && label !== "Opening your wallet…") return "Haggle again"
      if(H.final && !BUSY_LABELS.has(label) && label !== "Connect wallet" && label !== "Opening your wallet…") return V && spentOf(V.get) ? "Offers used: back in " + backIn() + " min" : "Start again"
      if(label === "Trade now" || label === "Trade again" || label === "Try again"){ offering = true; return offerLabel() }   // HAGGLE7
      if(label === "Placing your order…") return mode === "take" ? "Taking it…" : "Your offer is on the counter…"
      if(label === "Check your wallet") return "Deal! Check your wallet"
      return label
    },
    hint(text, phase){
      if(/which is less than this amount\.$/.test(text)) return "An offer stands for a few seconds. If they take it, or you settle at their ask, your wallet asks you to sign once; if not, nothing moves."   // HAGGLE-NFT5: the red line says it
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
        say("you", "I'll settle at " + amt(t.priceRaw, V.meta[pay]) + " for " + lotText(t) + ".")
        return { bundle: [{ accountId: account, asset: pay, amount: -t.priceRaw }, { accountId: account, asset: get, amount: t.lotRaw }] }
      }
      if(H.done || H.final || H.offers >= OFFERS) return false
      const offer = Math.max(1, Math.min(t.priceRaw, Number($("hgOffer").value) || 0))
      H.offers += 1; H.last = offer
      H.pending = { mode: "offer", ticketId: t.orderId, priceRaw: t.priceRaw }
      // HAGGLE5 (owner's B176: "That's not a question, that's an offer"): a statement, not a question
      say("you", "I'll offer " + amt(offer, V.meta[pay]) + " for " + lotText(t) + ".")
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
      const base = NFT ? (isNft(v.pay) ? v.pay : v.get) : v.pay === HBAR || v.get === HBAR ? HBAR : v.pair && v.pair[0]
      const pairKey = (v.pair || []).join("|")
      if(v.get !== base && !v.busy && H.flipped !== pairKey){ H.flipped = pairKey; $("tbFlip").click(); return }
      if(v.phase !== H.lastPhase){
        if((v.phase === "done" || v.phase === "failed") && H.lastPhase !== "idle") settle(v)
        H.lastPhase = v.phase
      }
      paintAll()
      if(v.account && v.have != null) $("tbBal").textContent = "has " + haveText()   // HAGGLE-NFT5: four figures
      // HAGGLE2: the page words its button before this paint, so a deal or a used-up haggle is said here at once
      if(!v.busy && v.account && (H.done || H.final)) $("tbCta").textContent = H.done ? "Haggle again" : spentOf(v.get) ? "Offers used: back in " + backIn() + " min" : "Start again"
      if(!recalled && v.get){ recalled = true; recall(); paintAll() }   // HAGGLE-NFT8: a reload remembers too
    }
  }
})(typeof window !== "undefined" ? window : globalThis)
