// katomia-kdiag-lite.js — WC-STACK1 A (owner green light 2026-12-11, KIX #5288): give the trade page
// (/trade/<id>, Handshake) a window.kdiag, so the WalletConnect bundle's own events (wc:sign:cap,
// wc:redirect, wc:session:ping, wc:deaf:*, wc:relay:*) reach /diag as they do on the order-book page.
//
// WHY: the KWC bundle and kwc-deeplink.js report only through window.kdiag?.(…). On the order-book
// page katomia-modals.js defines it; the trade page deliberately loads none of that page's code
// (trade.php header), so every wallet event there was silently dropped. On 11 Dec 00:34–00:36 the
// owner's phone signed two Handshake trades and left no trace in the diag log at all.
//
// WHAT IT IS: the same wire shape as katomia-modals.js (POST /diag {events,page,ua}), batched the
// same way (KDIAG-BATCH1: one request per 250 ms or 25 events, never one per event — mod_evasive
// 403s a burst), flushed when the page is hidden, the same on/off switch (?kdiag=0 /
// localStorage kdiag_remote = "0" turns it off; on by default, as there). Diagnostics only:
// nothing here changes what the page does. Defined only when no kdiag exists yet.
// Loaded by trade.php only, before the WalletConnect script tag.
//
// LOOKING STILL LEAVES NO TRACE (TRADE-BOX1; qa/board/tradebox.mjs scenarios 1 and 2 caught the
// first cut breaking it): until the page asks the wallet to sign, events are only kept in memory
// (the last KEEP of them). The first sign event (wc:sign:*, wc:redirect, the advisory ping,
// wc:deaf:*) arms the sender, and the kept events go out with it as context. A visit that never
// signs sends nothing, whatever it connected.
;(() => {
  if(typeof window.kdiag === "function") return
  const FLUSH_MS = 250, MAX_BATCH = 25, KEEP = 60
  // HAGGLE-NFT4 (owner 2026-12-11: presses that never reached the wallet left no trace): a press of a trade or game
  // button (trade:press) arms it too; looking still sends nothing
  const ARMS = /^wc:(sign:|redirect$|session:ping$|deaf:)|^trade:press$/
  let queue = [], timer = null, armed = false

  function remoteOn(){
    try {
      const p = new URLSearchParams(location.search).get("kdiag")
      if(p === "1"){ try { localStorage.setItem("kdiag_remote", "1") } catch {} return true }
      if(p === "0"){ try { localStorage.setItem("kdiag_remote", "0") } catch {} return false }
      return localStorage.getItem("kdiag_remote") !== "0"
    } catch { return true }
  }

  function flush(){
    if(timer){ clearTimeout(timer); timer = null }
    if(!armed || !queue.length) return
    const batch = queue; queue = []
    try {
      const blob = new Blob([JSON.stringify({ events: batch, page: location.pathname, ua: navigator.userAgent.slice(0, 200) })], { type: "application/json" })
      if(navigator.sendBeacon?.("/diag", blob)) return
      fetch("/diag", { method: "POST", body: blob, keepalive: true }).catch(() => {})
    } catch {}
  }

  function kdiag(msg, data){
    try { console.debug("[kdiag]", msg, data ?? "") } catch {}
    if(!remoteOn()) return
    queue.push({ t: new Date().toISOString(), msg, data })
    if(!armed){
      if(!ARMS.test(String(msg))){ if(queue.length > KEEP) queue.shift(); return }
      armed = true
    }
    if(queue.length >= MAX_BATCH) return flush()
    if(!timer) timer = setTimeout(flush, FLUSH_MS)
  }

  window.kdiag = kdiag
  try {
    addEventListener("pagehide", flush)
    document.addEventListener("visibilitychange", () => { if(document.visibilityState === "hidden") flush() })
  } catch {}
})()
