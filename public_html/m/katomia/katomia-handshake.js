/* katomia-handshake.js — HANDSHAKE1 (owner 2026-12-11: "Go ahead with the first of 3 games whichever is simplest
 * for a user to understand"; KIX klab-2 #7058). Handshake, game 1 of The Fun Pair
 * (https://claude.ai/artifact/WcD74QehSp1izcyyBeYQZc; the three games: https://claude.ai/artifact/7SEDcoQKSVtNF2c5JCSs8t).
 *
 * WHAT IT IS
 *   A game skin on the simple trade page, switched on by ?play=handshake (/trade/t-order?play=handshake: ℏ and KUSD
 *   with the house stall, whose two accounts are signed by Keaton on the Dell). The trade itself is exactly
 *   "Trade now": one fill-or-kill order, your wallet signs once, both sides move in one transaction or nothing
 *   moves. This file only frames it as a game:
 *     · a heading and one line on what happens;
 *     · Buy ℏ / Sell ℏ instead of the ⇅ button, and a few amounts to tap;
 *     · "Shake on it" on the button;
 *     · two seats, you and the other side, lighting up as each one signs;
 *     · a stamp card for firsts (first handshake, both ways, five handshakes), kept in this browser only.
 *   No backend change, no change to what is signed or sent. Without ?play=handshake this file does nothing. (?game= is taken: it names the market, as on the order book).
 *
 * HOW IT HOOKS IN
 *   katomia-trade.js calls window.tbSkin.label(label, phase) for the button and window.tbSkin.render(view) after
 *   every render, with a read-only view of its state. This file never touches the trade's state: it presses the
 *   page's own ⇅ button and types into the page's own amount box, as a person would.
 *
 * Not yet (each a later step): a record per counterparty (who signs how often), named counterparties beyond the
 * house stall, stamps kept anywhere but this browser.
 */
(function(root){
  "use strict"
  let on = false
  try { on = new URLSearchParams(location.search).get("play") === "handshake" } catch(_){}
  if(!on) return

  const KEY = "katomia.handshake.v1"
  const HBAR = "HBAR"
  const STAMPS = [
    ["found", "HERE", "Found the stall"],
    ["first", "1ST", "First handshake"],
    ["both", "⇄", "Bought and sold"],
    ["five", "×5", "Five handshakes"]
  ]
  const $ = id => document.getElementById(id)
  const el = (tag, cls, text) => { const e = document.createElement(tag); if(cls) e.className = cls; if(text != null) e.textContent = text; return e }

  function load(){
    let w = null
    try { w = JSON.parse(localStorage.getItem(KEY) || "null") } catch(_){}
    if(!w || typeof w !== "object") w = {}
    w.txids = Array.isArray(w.txids) ? w.txids : []
    w.ways = w.ways && typeof w.ways === "object" ? w.ways : {}
    w.st = w.st && typeof w.st === "object" ? w.st : {}
    return w
  }
  function keep(w){ try { localStorage.setItem(KEY, JSON.stringify(w)) } catch(_){} }
  const W = load()
  let fresh = {}   // stamps earned while this page is open, to mark them new

  function stamp(k){ if(W.st[k]) return; W.st[k] = Date.now(); fresh[k] = true }
  stamp("found"); fresh = {}; keep(W)   // finding the stall is the first stamp; not worth a fanfare

  // ── the frame, built once the trade page's own elements exist ──────────────────────────
  let built = false, V = null
  function build(){
    if(built || !$("tradeBox")) return
    built = true
    document.body.classList.add("hs")

    const head = el("div", "hs-head")
    head.appendChild(el("p", "hs-kicker", "🎡 The Fun Pair · game 1 · play money on testnet"))
    head.appendChild(el("h2", "hs-title", "Handshake"))
    head.appendChild(el("p", "hs-lede", "Swap with the house stall at a firm price. You both sign, and both sides move in one transaction, or nothing moves at all."))
    $("tradeBox").parentNode.insertBefore(head, $("tradeBox"))

    const seg = el("div", "hs-seg"); seg.id = "hsSeg"; seg.setAttribute("role", "group"); seg.setAttribute("aria-label", "Which way")
    for(const way of ["buy", "sell"]){
      const b = el("button"); b.type = "button"; b.id = "hsWay-" + way; b.dataset.way = way
      b.addEventListener("click", () => { if(V && wayOf(V) !== way && !V.busy) $("tbFlip").click() })
      seg.appendChild(b)
    }
    const form = $("tbForm").firstElementChild
    form.insertBefore(seg, form.firstChild)

    const chips = el("div", "hs-chips"); chips.id = "hsChips"
    $("tbPayAmt").closest(".tb-leg").appendChild(chips)

    const seats = el("div", "hs-seats"); seats.id = "hsSeats"; seats.hidden = true
    for(const who of ["you", "them"]){
      const s = el("div", "hs-seat"); s.id = "hsSeat-" + who
      s.appendChild(el("span", "hs-seat-nm")); s.appendChild(el("span", "hs-lamp"))
      seats.appendChild(s)
    }
    $("tbCta").parentNode.insertBefore(seats, $("tbCta"))

    const card = el("div", "hs-card"); card.id = "hsCard"
    card.appendChild(el("div", "hs-card-h", "Your stamp card"))
    const grid = el("div", "hs-stamps"); grid.id = "hsStamps"; card.appendChild(grid)
    const line = el("p", "hs-card-n"); line.id = "hsCount"; card.appendChild(line)
    card.appendChild(el("p", "hs-card-note", "Stamps are for firsts. They live in this browser only."))
    $("tradeBox").appendChild(card)
    paintCard()
  }

  // which way the page is set: buying the base asset (ℏ when it is in the pair) or selling it
  function baseOf(v){ return v.pay === HBAR || v.get === HBAR ? HBAR : v.pair && v.pair[0] }
  function wayOf(v){ return v.pay === baseOf(v) ? "sell" : "buy" }

  function paintCard(){
    const grid = $("hsStamps"); if(!grid) return
    grid.textContent = ""
    for(const [k, mark, words] of STAMPS){
      const s = el("div", "hs-stamp" + (W.st[k] ? " on" : "") + (fresh[k] ? " new" : "")); s.id = "hsStamp-" + k
      s.appendChild(el("i", null, mark)); s.appendChild(el("span", null, words))
      grid.appendChild(s)
    }
    const n = W.txids.length
    $("hsCount").textContent = n ? "Handshakes so far: " + n : "No handshakes yet."
  }

  // a settled receipt the card has not counted yet: count it once, by its transaction id
  function count(v){
    let changed = false
    for(const r of v.receipts){
      if(!r.txid || W.txids.indexOf(r.txid) >= 0) continue
      W.txids.push(r.txid); W.ways[v.wayAtTrade || wayOf(v)] = 1; changed = true
    }
    if(!changed) return
    if(W.txids.length >= 1) stamp("first")
    if(W.ways.buy && W.ways.sell) stamp("both")
    if(W.txids.length >= 5) stamp("five")
    if(W.txids.length > 200) W.txids = W.txids.slice(-200)
    keep(W); paintCard()
  }

  function paintSeats(v){
    const box = $("hsSeats")
    const live = v.busy || v.phase === "done" || (v.phase === "failed" && v.reachedSign)
    box.hidden = !live
    if(!live) return
    const you = $("hsSeat-you"), them = $("hsSeat-them")
    you.querySelector(".hs-seat-nm").textContent = "You"
    them.querySelector(".hs-seat-nm").textContent = v.otherName || "The other side"
    let a = "getting ready", b = "waiting", aOn = false, bOn = false, fail = false
    if(v.phase === "sign"){ a = "your turn" + (v.signLeft != null ? " · " + v.signLeft + " s" : ""); b = "Keaton checks its deal" }
    else if(v.phase === "settle"){ a = "signed"; aOn = true; b = "signing…" }
    else if(v.phase === "done"){ a = "signed"; b = "signed"; aOn = bOn = true }
    else if(v.phase === "failed"){ a = "no handshake"; b = "nothing moved"; fail = true }
    you.querySelector(".hs-lamp").textContent = a; them.querySelector(".hs-lamp").textContent = b
    you.classList.toggle("signed", aOn); them.classList.toggle("signed", bOn)
    box.classList.toggle("done", v.phase === "done"); box.classList.toggle("failed", fail)
  }

  function paintChips(v){
    const box = $("hsChips"); if(!box) return
    const sym = v.paySym || ""
    const list = v.pay === HBAR ? [10, 25, 50] : [0.5, 1, 2]
    const key = sym + "|" + list.join(",") + "|" + (v.busy ? 1 : 0)
    if(box.dataset.key === key) return
    box.dataset.key = key; box.textContent = ""
    for(const n of list){
      const b = el("button", null, n + " " + sym); b.type = "button"; b.disabled = !!v.busy
      b.addEventListener("click", () => {
        const input = $("tbPayAmt"); input.value = String(n)
        input.dispatchEvent(new Event("input", { bubbles: true }))
      })
      box.appendChild(b)
    }
  }

  let lastPhase = "idle", reachedSign = false, wayAtTrade = null
  root.tbSkin = {
    label(label, phase){
      if(label === "Trade now") return "Shake on it"
      if(label === "Trade again") return "Shake again"
      if(label === "Check your wallet") return "Your turn: check your wallet"
      return label
    },
    render(v){
      build()
      if(!built) return
      if(v.phase === "sign" || v.phase === "settle") reachedSign = true
      if(v.phase === "order" && lastPhase !== "order"){ reachedSign = false; wayAtTrade = wayOf(v) }
      lastPhase = v.phase
      V = Object.assign({}, v, { reachedSign, wayAtTrade })
      const base = baseOf(V), sym = (V.symbols && V.symbols[base]) || base || ""
      const way = wayOf(V)
      for(const w of ["buy", "sell"]){
        const b = $("hsWay-" + w)
        b.textContent = (w === "buy" ? "Buy " : "Sell ") + sym
        b.setAttribute("aria-pressed", String(w === way))
        b.disabled = !!V.busy
      }
      paintChips(V)
      paintSeats(V)
      if(V.phase === "done") count(V)
    }
  }
})(typeof window !== "undefined" ? window : globalThis)
