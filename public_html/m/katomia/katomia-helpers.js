/* =========================
       HELPERS / ADAPTERS
    ========================= */

// KPAYLINK1 (owner 2026-11-10: "update all the links so that they go to kpay.uk instead of HashScan"):
// a transaction id for a kpay.uk receipt URL, in the HYPHEN form (0.0.x-secs-nanos). kpay.uk answers
// the @ and %40 forms with a 307 to itself in browsers (a redirect loop, seen 2026-11-10); the receipt
// page (kpayuk tx-static) parses the hyphen form natively. An id already in hyphen form is unchanged.
function kpayTxPath(txid){
  return String(txid ?? "").replace("@", "-").replace(/\.(\d+)$/, "-$1")
}




		// Cap on how many toasts can be on screen at once. Bursts (e.g. a big
		// multi-fill firing many "order filled" events, or a run of errors) used to
		// stack unbounded and cover the page — now the oldest are flushed past the cap.
		const NOTICE_MAX = 4

		// markup → the text a human would read. Parsed, not regexed, so a malformed
		// or nested tag can't survive by slipping past a pattern. Used only on the
		// chat mirror below; the toast itself has always been textContent.
		function stripTags(s){
			const t = String(s ?? "")
			if(!/[<>]/.test(t)) return t
			const d = document.createElement("div")
			d.innerHTML = t
			return (d.textContent || "").replace(/\s+/g, " ").trim()
		}

		function notify(message, type="info", opts={}){

			let { timeout=4000 } = opts

			// DEMO-SPECTATE1 R2 (user 2026-07-30, watching the demo): a "transaction failed
			// or expired" toast is raised with no timeout so a PLAYER can read it in their
			// own time and dismiss it deliberately — correct for someone acting, wrong for
			// someone watching. A passive spectator never clears it, so it sat on the board
			// permanently. Sticky toasts get a generous life for spectators rather than an
			// infinite one; players keep the existing behaviour untouched.
			if(window.katomiaSpectator && !timeout) timeout = 12000

			const icons = {
				info:"ℹ️",
				warning:"⚠️",
				error:"❗",   // TOAST-LOOK1: was 🤔
				success:"✅",
				failed:"❌"
			}

			const container = document.getElementById("notifications")
			if(!container) return

			// TOAST-LOOK1 (owner 2026-11-07, "just give an esthetic pass to the toast messages"): a
			// message that STARTS with its own emoji ("✍ Signed as …", "⌛ Transaction failed")
			// uses that emoji as the icon instead of stacking the type's icon in front of it
			// (it read "✅ ✍ Signed as …").
			const lead = /^\s*((?:\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}]{2})(?:\uFE0F|\u200D\p{Extended_Pictographic}\uFE0F?)*)\s*/u.exec(String(message))
			const icon = lead ? lead[1] : (icons[type] || "")
			const msg = lead ? String(message).slice(lead[0].length) : String(message)

			// Coalesce: repeated fills of the SAME order ("183/5000" → "4817/5000" → …)
			// collapse into ONE toast that updates in place, instead of stacking dozens.
			// A caller can force grouping via opts.key; otherwise identical text dedupes.
			const om = /Order #(\d+)/.exec(message)
			const key = opts.key || (om ? `${type}:order#${om[1]}` : `${type}:${message}:${opts.detail || ""}`)

			// TOAST-LOOK1 layout: [icon] [message, then the detail or the link on a line of their
			// own] [×]. Detail (user 2026-08-03): long ids (tx ids) ride in their own span on the
			// second line instead of being glued into the message.
			const fill = (body) => {
				body.textContent = ""
				const m = document.createElement("span")
				m.className = "notice-msg"
				m.textContent = msg
				body.appendChild(m)
				if(opts.detail && !opts.link?.href){
					const d = document.createElement("span")
					d.className = "notice-detail"
					d.textContent = opts.detail
					body.appendChild(d)
				}
				// BOARD-TOASTLINK1: an optional link, {href, text}. A real element, never markup in
				// `message` (toast text includes server-supplied ids). TOAST-LOOK1: the arrow is glued
				// to the text with a no-break space, so "txid ↗" never wraps onto a third line.
				if(opts.link?.href){
					const link = document.createElement("a")
					link.className = "notice-link"
					link.href = opts.link.href
					link.target = "_blank"
					link.rel = "noopener noreferrer"
					link.textContent = String(opts.link.text || "View").replace(/\s+([↗→])$/u, "\u00A0$1")
					body.appendChild(link)
				}
			}

			const dupe = [...container.children].find(n => !n.classList.contains("fade-out") && n.dataset.key === key)
			if(dupe){
				const body = dupe.querySelector(".notice-body")
				if(body) fill(body)   // show the latest state
				const ic = dupe.querySelector(".notice-icon")
				if(ic) ic.textContent = icon
				clearTimeout(dupe._timer)
				if(timeout) dupe._timer = setTimeout(()=>removeNotice(dupe), timeout)
				if(opts.txid) dupe.dataset.txid = opts.txid
				return
			}

			// BOARD-CHATMODE1 R3 (user 2026-08-03): with the message panel on, every toast
			// ALSO lands in the stream as a 🤖 Katomia entry — "so and so joined", refusals,
			// all system talk in one place. New toasts only (this sits below the dupe path,
			// so coalescing bursts can't spam the stream). Toasts themselves stay for now —
			// they're still the only surface in bubbles mode — cull later.
			try {
				if(document.body.dataset.kchatMode === "panel" && window.katomiaChat?.system && !opts.noStream)
					// linkText forwarded too (2026-08-04) so the panel shows the caller's own
					// wording ("Inspect it") instead of the bare ↗ fallback. stripTags is a
					// belt-and-braces sweep: a caller that puts markup in the MESSAGE (as the
					// binding notice used to) should degrade to clean prose in the stream, not
					// print a literal tag — links belong in opts.link, which renders properly.
					window.katomiaChat.system(stripTags(`${icon} ${msg}`.trim() + (opts.detail ? ` · ${opts.detail}` : "")),
						{ link: opts.link?.href || null, linkText: opts.link?.text || null })
			} catch {}

			const el = document.createElement("div")
			el.className = `notice ${type}`
			el.dataset.key = key
			el.setAttribute("role", type === "error" || type === "failed" ? "alert" : "status")
			// SIGN-TOASTCLEAR1: a toast about one transaction says so, so that transaction's
			// success can take it down (katomiaClearNotices)
			if(opts.txid) el.dataset.txid = opts.txid

			const ic = document.createElement("span")
			ic.className = "notice-icon"
			ic.setAttribute("aria-hidden", "true")
			ic.textContent = icon

			const body = document.createElement("span")
			body.className = "notice-body"
			fill(body)

			const close = document.createElement("button")
			close.className = "notice-close"
			close.type = "button"
			close.setAttribute("aria-label", "Dismiss")
			close.textContent = "×"
			close.onclick = () => removeNotice(el)

			el.append(ic, body, close)
			container.appendChild(el)

			if(timeout){
				el._timer = setTimeout(()=>removeNotice(el), timeout)
			}

			// Flush the oldest once we exceed the cap, so a burst can never bury the UI
			// (persistent timeout:0 notices are evicted this way too).
			const live = [...container.children].filter(n => !n.classList.contains("fade-out"))
			if(live.length > NOTICE_MAX)
				live.slice(0, live.length - NOTICE_MAX).forEach(removeNotice)
		}

		// SIGN-TOASTCLEAR1 (owner 2026-11-07): take down the toasts about one transaction, of the
		// given types — a success clears that tx's stale warnings. The message stream keeps them.
		// Returns how many went.
		// TOAST-POLICY1: or the toasts whose key starts with keyPrefix (the verdict, "txresult").
		function clearNotices({ txid, keyPrefix, types = ["warning", "error"] } = {}){
			const container = document.getElementById("notifications")
			if(!container || (!txid && !keyPrefix)) return 0
			let n = 0
			for(const el of [...container.children]){
				if(el.classList.contains("fade-out")) continue
				if(txid && el.dataset.txid !== String(txid)) continue
				if(keyPrefix && !String(el.dataset.key || "").startsWith(keyPrefix)) continue
				if(types && !types.some(t => el.classList.contains(t))) continue
				removeNotice(el); n++
			}
			return n
		}
		window.katomiaClearNotices = clearNotices
		// TOAST-POLICY1 (owner 2026-11-08: the success toast "should also get wiped if the user carries
		// on and does something that effectively begins a new game, like dropping another asset"):
		// your next action at the table (katomia-network.js fires katomia:myaction on every game
		// action this tab sends) takes down the last verdict and any passing info toasts. Warnings
		// and errors stay: they may be about the very thing you are doing.
		document.addEventListener("katomia:myaction", () => {
			clearNotices({ keyPrefix: "txresult", types: null })
			const container = document.getElementById("notifications")
			for(const el of [...(container?.children || [])])
				if(!el.classList.contains("fade-out") && (el.classList.contains("info") || el.classList.contains("event") || el.classList.contains("success"))) removeNotice(el)
		})

		function removeNotice(el){
			if(!el || el.classList.contains("fade-out")) return
			clearTimeout(el._timer)
			el.classList.add("fade-out")
			setTimeout(()=>el.remove(), 400)
		}



		function getPlayerColour(playerId){
			if(!state || !state.players || !state.players[playerId]){
				return "#999"
			}

			return state.players[playerId].colour || "#999"
		}

    function applyOwnerSleeve(el, playerId, pubkeyHex){
      const colour = (pubkeyHex && typeof kemojiSleeveColor === "function")
        ? kemojiSleeveColor(pubkeyHex)
        : getPlayerColour(playerId)
      el.style.borderLeft = "4px solid " + colour
    }

    function applyHoverHighlight(el, on){
      el.style.outline = on ? "2px solid #000" : "none"
    }

    function clearSelection(){
      selectedAssetId = null
      selectedFromAccountId = null
      selectedFromBasketToAccountId = null
    }

    function isSelected(assetId, fromAccountId, fromBasketToAccountId){
      return (
        selectedAssetId === assetId &&
        selectedFromAccountId === fromAccountId &&
        (selectedFromBasketToAccountId || null) === (fromBasketToAccountId || null)
      )
    }

    function setSelectedAsset(assetId, fromAccountId, fromBasketToAccountId){
      selectedAssetId = assetId
      selectedFromAccountId = fromAccountId
      selectedFromBasketToAccountId = fromBasketToAccountId
      render()
    }

		function getTransferAmount(assetId, available){

			if(available <= 1) return 1

			const input = modalAmountOverride ?? prompt("Move how much?", "1")
			if(input === null) return null

			const n = parseFloat(input)
			if(!Number.isFinite(n) || n <= 0) return null

			// lookup decimals from metadata cache
			const meta = window.assetDisplayCache?.[assetId]
			const isHbar = String(assetId).toUpperCase() == "HBAR"
			const isNft = String(assetId).includes("#")

			// AMOUNT-SCALE1 (2026-07-07 incident): without meta the old code fell back to
			// decimals 0 and let a DISPLAY amount (0.01 USDC) into game state as raw units
			// — the store went fractional and the strike tx truncated the leg to 0. Never
			// scale a token with UNKNOWN decimals: kick the enrichment and ask to retry.
			if(!isHbar && !isNft && !meta){
				try { if(typeof enrichAsset === "function" && gameMeta?.network) enrichAsset(gameMeta.network, assetId, available).then(e => { (window.assetDisplayCache ||= {})[assetId] = e.meta }).catch(() => {}) } catch(e){}
				notify?.("Still loading this asset's details — try again in a second", "warning", { timeout: 4000 })
				return null
			}

			const decimals = isHbar ? 8 : Number(meta?.token_class?.decimals || 0)

			let scaled = n

			if(decimals){
				scaled = Math.round(n * (10 ** decimals))
			}

			// raw units are integers by definition — a fractional result here means the
			// input was finer than the token's decimals (e.g. 0.5 of a 0-decimal LE token)
			if(!Number.isInteger(scaled)){
				notify?.(`Amount too fine — this asset has ${decimals} decimal places`, "warning", { timeout: 4000 })
				return null
			}

			// input-side audit trail (user 2026-07-07: log the input so mis-scaling is
			// traceable): what was typed, what meta said, what raw amount goes to the game.
			try { window.kdiag?.("offer:amount", { assetId, input: String(input), decimals, scaled, available }) } catch(e){}

			// B194-OFFERAMT1: this used to return null with nothing said, so a typed amount above
			// the store just vanished on these routes (the asset card's offer sheet, game.php's drop).
			// Never send less than was typed, and never say nothing: name both numbers.
			if(scaled > available){
				const shown = decimals ? available / (10 ** decimals) : available
				notify?.(`Katomia sees ${shown}${isHbar ? " ℏ" : ""} of ${isHbar ? "HBAR" : assetId}; you typed ${n}. Nothing was offered — top up and ↻ refresh, or offer less.`, "warning", { timeout: 8000 })
				return null
			}

			return scaled
		}

		function getAccounts(){
			if(!state || !state.accounts) return []

			return Object.values(state.accounts).map(account => ({
				id: account.id,
				label: account.label,
				accountId: account.accountId || account.label,
				playerId: account.playerId,
				assets: account.assets || [],
				basket: account.basket || [],
				mode: account.mode || "shop",
				// PROFILE-AUTH3/PROP-LOCKSIGN1: this whitelist silently DROPPED the auth
				// fields the backend stamps on broadcast, so the 💠/△ row marker always
				// saw undefined and showed △ even with a valid verified binding (order
				// badges read state.accounts directly, which is why THEY showed 💠).
				authenticated: !!account.authenticated,
				authBound: !!account.authBound,
				authWeight: account.authWeight || 0,
				authThreshold: account.authThreshold ?? null,
				authIntentKeys: account.authIntentKeys || [],
			}))
		}


    function getAcceptedPairs(){
      const pairs = [...(gameMeta?.config?.allowedPairs || [])]
      pairs.sort((a, b) => a.label.localeCompare(b.label))
      return pairs.map(pair => ({
        ...pair,
        value: `${pair.base}/${pair.quote}`
      }))
    }



    function getAllowedPairLabels(){

      return getAcceptedPairs()
        .map(pair => pair.label.split("/"))
    }



    function getAllOrders(){

      if(!state?.players) return []

      const out = []

      Object.entries(state.players).forEach(([playerId, player]) => {

        Object.entries(player?.orders || {}).forEach(([orderId, order]) => {
          out.push({ orderId, order, playerId })
        })

      })

      return out
    }




    function shouldAutoLock(accountId){

      return state?.config?.tradingMode == "orderBook"
    }


    function requestLock(accountId){

      const account =
        state?.accounts?.[accountId]

      if(!account) return
      if(account.mode === "lock") return

      socket.send(JSON.stringify({
        type: "game_toggleLock",
        gameId,
        accountId
      }))
    }


    function getTradeAccountsForFills(fills){

      const accounts = new Set()

      fills.forEach(fill => {

        const orderRec =
          getAllOrders()
          .find(x => x.orderId == fill.orderId)

        if(!orderRec?.order?.bundle)
          return

        orderRec.order.bundle.forEach(line => {

          const accountId =
            `${orderRec.playerId}:${line.accountId}`

          accounts.add(accountId)
        })
      })

      return [...accounts]
    }



    function getAccountMap(){
      const map = {}

      getAccounts().forEach(account => {
        map[account.id] = account
      })

      return map
    }


    function getFromAccountId(item){
      return item.fromAccountId || item.fromId || item.from || null
    }

		// function isMyAccount(account){

			// if(!state || !state.accounts) return false

			// const player = state.players?.[account.playerId]
			// if(!player) return false

			// const myName = currentPlayer
			// if(!myName) return false

			// return player.name === myName
		// }


		function isMyAccount(account){

				if(!account) return false
				if(!currentPlayerId) return false

				return account.playerId === currentPlayerId
		}

		function buildReservedByAccount(accounts){
			const reservedByAccount = {}

			accounts.forEach(account => {
				account.basket.forEach(item => {
					const fromAccountId = getFromAccountId(item)
					if(!fromAccountId) return

					if(!reservedByAccount[fromAccountId]){
						reservedByAccount[fromAccountId] = []
					}

					reservedByAccount[fromAccountId].push({
						assetId: item.assetId,
						amount: item.amount || 1,
						toAccountId: account.id
					})
				})
			})

			return reservedByAccount
		}


    function highlightAssetsForAccount(accountId, on){
      document.querySelectorAll(".asset.basket").forEach(asset => {
        if(asset.dataset.ownerAccount === accountId){
          applyHoverHighlight(asset, on)
        }
      })
    }


		// BOARD-PHYSICS1 (2026-07-15): the pair currently on show, so the board's
		// chip sim can re-aim the line as chips move — the drawn line used to be
		// a one-time rect snapshot and went stale the moment a chip shifted.
		let _activeTradePair = null

		function highlightTradePair(assetId, fromAccountId, toAccountId, on){

			const selector =
				`[data-owner-account="${CSS.escape(fromAccountId)}"]` +
				`[data-asset-id="${CSS.escape(assetId)}"]` +
				`[data-to-account="${CSS.escape(toAccountId)}"]`

			const reservedEl = document.querySelector(`.asset.reserved${selector}`)
			const basketEl = document.querySelector(`.asset.basket${selector}`)
			// BOARD-CHIPLINE1 (user 2026-07-14): third point on the line — the store
			// pile the reservation came from. Absent for NFTs/whole-pile offers.
			const pileEl = document.querySelector(
				`.asset:not(.basket):not(.reserved)` +
				`[data-owner-account="${CSS.escape(fromAccountId)}"]` +
				`[data-asset-id="${CSS.escape(assetId)}"]`)
			// BOARD-COUNTERMODE1 (2026-08-04): the board's simple counter mode has
			// no ghost for a partial fungible offer — the rim-pinned remainder pile
			// anchors the line instead (window seam: absent on the legacy grid page,
			// where reservedEl always exists and nothing changes)
			const anchorEl = reservedEl ||
				(window.boardCounterSimple?.() ? pileEl : null)

			if(anchorEl) applyHoverHighlight(anchorEl, on)
			if(basketEl) applyHoverHighlight(basketEl, on)

			if(on && anchorEl && basketEl){
				_activeTradePair = { assetId, fromAccountId, toAccountId }
				drawTradeLine(anchorEl, basketEl)
				if(pileEl && pileEl !== anchorEl) drawTradeLine(anchorEl, pileEl, true)
			}
			else{
				_activeTradePair = null
				clearTradeLine()
			}
		}

		// called by the board sim every painted frame something moved: redraw the
		// active line from the chips' CURRENT rects (re-queried by selector, so it
		// also survives the chips being rebuilt by a re-render mid-hover). If an
		// endpoint is gone (offer withdrawn), highlightTradePair clears the line.
		window.__boardRefreshTradeLine = () => {
			if(!_activeTradePair) return
			highlightTradePair(_activeTradePair.assetId,
				_activeTradePair.fromAccountId, _activeTradePair.toAccountId, true)
		}

		// BOARD-TRADELINESTALE1 (user 2026-08-04): dragging a chip left its hover
		// line drawn from the OLD position and stranded there — the pointer never
		// fires mouseleave on an element the drag replaces, so _activeTradePair
		// stayed set and every paint faithfully redrew the stale pair (only ▶,
		// which wipes the layer, cleared it). Any drag start now drops the pair.
		window.__boardDropTradeLine = () => {
			_activeTradePair = null
			clearTradeLine()
		}


		// BOARD-LINEZ1 (user 2026-08-04: the line ran UNDER the lock ring — "the
		// asset chips and their dotted lines are primary"). #game and #boardRoot
		// are separate stacking contexts (#game z4, #boardRoot z5), so nothing
		// drawn inside #game can ever rise above ANY part of the board — z-index
		// on the layer itself was inert. Hosting the layer INSIDE #boardRoot puts
		// it in the same context as the felt and the chips, where its own z4 lands
		// it above the base felt + resting lock arcs (z3) and still below the
		// chips (z5), which is the read the user wants: line emerges from behind
		// the chips, over the ring. Board pages only — the legacy grid keeps #game.
		function tradeLineHost(){
			return document.getElementById("boardRoot") || gameEl
		}

		function getTradeLineLayer(){
			const host = tradeLineHost()
			let svg = host.querySelector(":scope > .trade-line-layer")

			if(!svg){
				svg = document.createElementNS("http://www.w3.org/2000/svg", "svg")
				svg.classList.add("trade-line-layer")
				host.appendChild(svg)
			}

			return svg
		}

		function clearTradeLine(){
			document.querySelectorAll(".trade-line-layer").forEach(svg => { svg.innerHTML = "" })
		}

		function drawTradeLine(elA, elB, append){
			if(!elA || !elB) return

			const svg = getTradeLineLayer()
			if(!append) svg.innerHTML = ""

			const gameRect = (svg.parentElement || gameEl).getBoundingClientRect()
			const a = elA.getBoundingClientRect()
			const b = elB.getBoundingClientRect()

			const x1 = a.left + a.width / 2 - gameRect.left
			const y1 = a.top + a.height / 2 - gameRect.top
			const x2 = b.left + b.width / 2 - gameRect.left
			const y2 = b.top + b.height / 2 - gameRect.top

			svg.setAttribute("viewBox", `0 0 ${gameRect.width} ${gameRect.height}`)

			const line = document.createElementNS("http://www.w3.org/2000/svg", "line")
			line.setAttribute("x1", x1)
			line.setAttribute("y1", y1)
			line.setAttribute("x2", x2)
			line.setAttribute("y2", y2)

			svg.appendChild(line)
		}


    function getVisibleAccounts(accounts){
      let visible = [...accounts]

      if(showActiveOnly){
        const activeSet = new Set()

        accounts.forEach(account => {
          account.basket.forEach(item => {
            activeSet.add(account.id)

            const fromAccountId = getFromAccountId(item)
            if(fromAccountId) activeSet.add(fromAccountId)
          })
        })

				visible = visible.filter(account =>
					isMyAccount(account) || activeSet.has(account.id)
				)
				
      }

      visible.sort((a, b) => {
        const aMine = isMyAccount(a)
        const bMine = isMyAccount(b)

        if(aMine && !bMine) return -1
        if(!aMine && bMine) return 1

        return a.id.localeCompare(b.id)
      })

      return visible
    }


let modalAmountOverride = null

function openAssetModal(assetId, fromAccountId, available){

  const modal = document.getElementById("assetModal")
  const preview = document.getElementById("assetModalPreview")
  const nameEl = document.getElementById("assetModalName")
  const amountInput = document.getElementById("assetModalAmount")
  const targetsEl = document.getElementById("assetModalTargets")
  const availableEl = document.getElementById("assetModalAvailable")

  const meta = getAssetMeta(assetId)
  const thumb = meta && getAssetThumb(meta)

  // const decimals = Number(meta?.token_class?.decimals || 0)
  const decimals = String(assetId).toUpperCase() == "HBAR" ? 8 : Number(meta?.token_class?.decimals || 0)
  const displayAvailable = decimals
    ? available / (10 ** decimals)
    : available

  preview.innerHTML = ""
  if(thumb){
    const img = document.createElement("img")
    img.src = thumb
    preview.appendChild(img)
  }
  
 
  const displayTokenLabel = assetId.replace('#', ' #')
  const tokenSerial = assetId.replace('#', '-')
  const network = gameMeta.network || ""

  if(String(assetId).toUpperCase() == "HBAR"){
    nameEl.textContent = `${getAssetDisplay(assetId, available)} 🪙 HBAR`
  } else {
    // const url = `/m/?productId=${network};${tokenSerial}`
    // nameEl.innerHTML = `
      // <a href="${url}" target="_blank" style="text-decoration:none;color:inherit;">
        // ${getAssetDisplay(assetId, available)} 🪙 ${displayTokenLabel}
      // </a>
    // `
    //HBAR1
    
    if(String(assetId).toUpperCase() == "HBAR"){
      nameEl.textContent = `${getAssetDisplay(assetId, available)} 🪙 HBAR`
    } else {
      const url = `/m/?productId=${network};${tokenSerial}`
      nameEl.innerHTML = `
        <a href="${url}" target="_blank" style="text-decoration:none;color:inherit;">
          ${getAssetDisplay(assetId, available)} 🪙 ${displayTokenLabel}
        </a>
      `
    }
  
  }

  if(availableEl)
    availableEl.textContent = displayAvailable

  amountInput.value = 1
  amountInput.min = 0
  amountInput.max = displayAvailable || 1
  amountInput.step = decimals ? (1 / (10 ** decimals)) : 1

  targetsEl.innerHTML = ""


	const accounts = getVisibleAccounts(getAccounts())

	accounts.forEach(acc => {

		// if(acc.id === fromAccountId) return

		const el = document.createElement("div")
		el.className = "asset-modal-target"
		// QA-TESTHOOKS1 (2026-08-07): stable address for the harness. The
		// account id is the only thing here that is stable across renders —
		// labels, colours and xproof lines all move. Paired with
		// data-testid="asset-offer" on the asset card, this is the whole
		// non-gestural offer route: open card → offer → set amount → pick target.
		el.dataset.testid = "offer-target"
		el.dataset.targetAccount = acc.id

		const locked = acc.mode === "lock"
		const self = acc.id === fromAccountId
         
        const baseLabel =
          (acc.label || acc.id) +
          (self ? " (you)" : "") +
          (locked ? " 🔒" : "")
        
        const id = acc.id.split(":")[1] || acc.id
        const xLabel = window.accountLabelCache?.[id]
        
        if(xLabel){
          el.innerHTML = `
            <div>${baseLabel}</div>
            <div class="account-xproof-label">${xLabel}</div>
          `
        } else {
          el.textContent = baseLabel
        }  
  

		const colour = getPlayerColour(acc.playerId)
		el.style.borderLeftColor = colour

		if(locked || self){
			el.style.opacity = 0.45
			el.style.pointerEvents = "none"
		}else{
			el.onclick = () => {

				const n = parseFloat(amountInput.value)
				if(!Number.isFinite(n) || n <= 0) return

				modalAmountOverride = n

				selectedAssetId = assetId
				selectedFromAccountId = fromAccountId
				selectedFromBasketToAccountId = null

				offerSelectedToAccount(acc.id)

				modalAmountOverride = null

				closeAssetModal()
			}
		}

		targetsEl.appendChild(el)
	})

  modal.classList.remove("hidden")
}


function closeAssetModal(){
  document.getElementById("assetModal").classList.add("hidden")
}

document.addEventListener("click", e=>{

  if(e.target.id === "assetModalClose"){
    closeAssetModal()
    return
  }

  if(e.target.id === "assetModal"){
    closeAssetModal()
  }

})


function getPendingTxAccountMap(){

	if(!state?.tx?.pending) return {}

	const map = {}

	state.tx.pending.forEach(tx => {

		const enrichedTx = {
			...tx,
			network: tx.network || gameMeta.network || null
		}

		const txid = enrichedTx.txid
		if(!txid) return

		// track accounts already added for THIS tx
		const seen = new Set()

		const add = (acc, asset = null) => {
			if(!acc) return
			if(seen.has(acc)) return   // 🔴 prevent duplicate tx per account

			seen.add(acc)

			map[acc] ||= {
				txs: [],
				assets: new Set()
			}

			map[acc].txs.push(enrichedTx)

			if(asset)
				map[acc].assets.add(asset)
		}

		// 1️⃣ operator
		const operator = txid.split("@")[0]
		add(operator)

		// 2️⃣ parse basis
		try{
			const raw = enrichedTx.pchbasis
			const basis = !raw ? {} : typeof raw === 'object' ? raw : JSON.parse(raw)

			const scan = (arr, getAsset) => {
				if(!Array.isArray(arr)) return

				arr.forEach(x => {
					const asset = getAsset ? getAsset(x) : null
					add(x.accountId, asset)
				})
			}

			// pchbasis' REAL shape is transfers.{hbar,token,nft}Transfers (computePch,
			// kpoolHelpers) — the add* names below never existed in it, so this map
			// only ever caught the operator (BOARD-UI1 review-15 find). add* kept as
			// a fallback for any older records.
			const t = basis.transfers || {}
			scan(t.tokenTransfers || basis.addTokenTransfer, x => x.tokenId)
			scan(t.hbarTransfers || basis.addHbarTransfer, () => "HBAR")
			;(t.nftTransfers || basis.addNftTransfer || []).forEach(x => {
				const asset = `${x.tokenId}#${x.serialNumber ?? x.serial}`
				add(x.senderAccountId || x.sender || x.accountId, asset)
				add(x.receiverAccountId || x.receiver, asset)
			})

		}catch(e){
			console.warn("pchbasis parse failed", tx)
		}

	})

	// optional: convert Sets → arrays (cleaner for later use)
	Object.values(map).forEach(v => {
		v.assets = [...v.assets]
	})

	return map
}





// ╔═╗╔═╗╔╦╗
// ║ ╦║   ║║
// ╚═╝╚═╝═╩╝
// GCD
function gcd(a, b){ // ref BASK1
  a = Math.abs(a)
  b = Math.abs(b)

  while(b){
    const t = b
    b = a % b
    a = t
  }

  return a || 1
}

// ┬─┐┌─┐┌┬┐┬ ┬┌─┐┌─┐  ╔═╗┬─┐┌─┐┌─┐┌┬┐┬┌─┐┌┐┌
// ├┬┘├┤  │││ ││  ├┤   ╠╣ ├┬┘├─┤│   │ ││ ││││
// ┴└─└─┘─┴┘└─┘└─┘└─┘  ╚  ┴└─┴ ┴└─┘ ┴ ┴└─┘┘└┘
// reduce Fraction
function reduceFraction(numerator, denominator){  // ref BASK1

  if(!denominator)
    return { numerator: 0, denominator: 1 }

  const d = gcd(numerator, denominator)

  return {
    numerator: numerator / d,
    denominator: denominator / d
  }
}

// Normalise any fill-shaped object to legs: [{orderId, numerator, denominator}].
// Mirror of the backend helper — accepts the leg-native shape (`.legs`), the
// legacy pairwise maker/taker shape, and single-leg records. The fill-ratio
// accounting below has no maker/taker concept; legs are the only notion.
function fillLegs(f){
  if(!f) return []

  if(Array.isArray(f.legs))
    return f.legs
      .filter(l => l && l.orderId != null)
      .map(l => ({ orderId:String(l.orderId), numerator:Number(l.numerator || 0), denominator:Number(l.denominator || 0) }))

  const legs = []
  if(f.orderId != null)
    legs.push({ orderId:String(f.orderId), numerator:Number(f.numerator || 0), denominator:Number(f.denominator || 0) })
  if(f.takerOrderId != null)
    legs.push({ orderId:String(f.takerOrderId), numerator:Number(f.takerNumerator || 0), denominator:Number(f.takerDenominator || 0) })

  return legs
}

// ┌┐ ┬ ┬┬┬  ┌┬┐  ╔═╗┬─┐┌┬┐┌─┐┬─┐  ╔═╗┬┬  ┬    ╔╦╗┌─┐┌─┐
// ├┴┐│ │││   ││  ║ ║├┬┘ ││├┤ ├┬┘  ╠╣ ││  │    ║║║├─┤├─┘
// └─┘└─┘┴┴─┘─┴┘  ╚═╝┴└──┴┘└─┘┴└─  ╚  ┴┴─┘┴─┘  ╩ ╩┴ ┴┴  
// build Order Fill Map
function buildOrderFillMap(){ // ref BASK1

  const out = {}

  if(!state?.accounts)
    return out

  const seen = new Set()

  function addFill(orderId, fillId, numerator, denominator){
    if(!orderId || !fillId) return

    numerator = Number(numerator || 0)
    denominator = Number(denominator || 0)

    if(!numerator || !denominator) return

    const key = `${orderId}|${fillId}`
    if(seen.has(key)) return

    seen.add(key)

    if(!out[orderId])
      out[orderId] = { numerator: 0, denominator: 1 }

    const current = out[orderId]

    out[orderId] = reduceFraction(
      current.numerator * denominator + numerator * current.denominator,
      current.denominator * denominator
    )
  }

  Object.values(state.accounts).forEach(account => {
    ;(account.basket || []).forEach(item => {
      for(const leg of fillLegs(item))
        addFill(leg.orderId, item.fillId, leg.numerator, leg.denominator)
    })
  })

  return out
}



// ┌─┐┌─┐┌┬┐  ╔═╗┬─┐┌┬┐┌─┐┬─┐  ╔═╗┬┬  ┬    ╦═╗┌─┐┌┬┐┬┌─┐
// │ ┬├┤  │   ║ ║├┬┘ ││├┤ ├┬┘  ╠╣ ││  │    ╠╦╝├─┤ │ ││ │
// └─┘└─┘ ┴   ╚═╝┴└──┴┘└─┘┴└─  ╚  ┴┴─┘┴─┘  ╩╚═┴ ┴ ┴ ┴└─┘
// get Order Fill Ratio
function getOrderFillRatio(orderId){  //ref BASK1

  window.orderFillMap ||= buildOrderFillMap()

  return window.orderFillMap[orderId] || {
    numerator: 0,
    denominator: 1
  }
}




function getPendingOrderFillRatio(orderId){ // BASK1

  const target = String(orderId)
  const seen = new Set()
  let numerator = 0
  let denominator = 1

  function addFill(scope, fillId, n, d){
    n = Number(n || 0)
    d = Number(d || 0)

    if(!fillId || !n || !d) return

    const key = `${scope}:${fillId}`
    if(seen.has(key)) return

    seen.add(key)

    const reduced = reduceFraction(
      numerator * d + n * denominator,
      denominator * d
    )

    numerator = reduced.numerator
    denominator = reduced.denominator
  }

  ;(state.tx?.pending || []).forEach(tx => {
    const txKey = tx.pch || tx.txid || "pending"

    ;(tx.source?.fills || []).forEach(fill => {
      for(const leg of fillLegs(fill))
        if(leg.orderId === target)
          addFill(txKey, fill.fillId, leg.numerator, leg.denominator)
    })
  })

  return { numerator, denominator }
}


function getSettledOrderFillRatio(orderId){

  const rec =
    getAllOrders().find(x => String(x.orderId) === String(orderId))

  if(!rec?.order?.settled?.length)
    return { numerator:0, denominator:1 }

  let numerator = 0
  let denominator = 1

  const seen = new Set()

  rec.order.settled.forEach(item => {

    for(const leg of fillLegs(item)){
      if(leg.orderId !== String(orderId)) continue

      const key = `${item.fillId}|${item.txid || ""}`
      if(seen.has(key)) continue
      seen.add(key)

      const n = leg.numerator
      const d = leg.denominator || 1

      const reduced = reduceFraction(
        numerator * d + n * denominator,
        denominator * d
      )

      numerator = reduced.numerator
      denominator = reduced.denominator
    }
  })

  return { numerator, denominator }
}



// ┌─┐┌─┐┌┬┐  ╔═╗┌─┐┌─┐┌─┐┌┬┐  ╔╦╗┬ ┬┌─┐┌─┐
// │ ┬├┤  │   ╠═╣└─┐└─┐├┤  │    ║ └┬┘├─┘├┤ 
// └─┘└─┘ ┴   ╩ ╩└─┘└─┘└─┘ ┴    ╩  ┴ ┴  └─┘
// get Asset Type
function getAssetType(assetId, amount=1){
    
  if(String(assetId).toUpperCase() == "HBAR") return "FT"

  const meta = getAssetMeta(assetId)

  // fallback while metadata loading
  if(!meta){

    if(String(assetId).includes("#"))
      return "NFT"

    if(getAcceptedPairs().some(pair => pair.base == assetId || pair.quote == assetId))
      return "FT"

    return "UNKNOWN"
  }

  const tokenClass = meta.token_class || {}

  // canonical Hedera NFT
  if(tokenClass.type === "NON_FUNGIBLE_UNIQUE")
    return "NFT"

  const decimals = Number(tokenClass.decimals || 0)

  // zero-decimal fungible
  if(decimals === 0){

    // future:
    // inspect supply / treasury / metadata / whitelist
    // to determine collectible semantics

    if(amount <= 10000)
      return "LE"

    return "FT0"
  }

  return "FT"
}


// ┌─┐┌─┐┌┬┐  ╔═╗┬─┐┌┬┐┌─┐┬─┐  ╔╦╗┬ ┬┌─┐┌─┐
// │ ┬├┤  │   ║ ║├┬┘ ││├┤ ├┬┘   ║ └┬┘├─┘├┤ 
// └─┘└─┘ ┴   ╚═╝┴└──┴┘└─┘┴└─   ╩  ┴ ┴  └─┘
// get Order Type

function getOrderType(order){

  const bundle = order?.bundle || []
  if(!bundle.length) return null

  const types = bundle.map(x =>
    getAssetType(x.asset, Math.abs(x.amount))
  )

  const unique = [...new Set(types)]

  const hasPositive = bundle.some(x => x.amount > 0)
  const hasNegative = bundle.some(x => x.amount < 0)

  if(hasNegative && !hasPositive)
    return "offer"

  if(hasPositive && !hasNegative)
    return "request"

  if(unique.every(x => x === "FT"))
    return bundle.length === 2 ? "simple-ft" : "basket-ft"

  if(unique.every(x => x === "NFT" || x === "LE"))
    return bundle.length === 2 ? "simple-collectible" : "basket-collectible"

  if(bundle.length === 2 && types.includes("FT") && types.includes("NFT"))
    return "simple-nft"

  if(bundle.length === 2 && types.includes("FT") && types.includes("LE"))
    return "simple-le"

  return "exotic"
}

// TODO order type taxonomy / UX strategy
//
// Order classification is currently DERIVED from:
//
//   1. directionality
//      - offer      (all negative)
//      - request    (all positive)
//      - mixed      (contains both)
//
//   2. asset composition
//      - FT   = fungible with decimals
//      - LE   = limited-edition / zero-decimal collectible fungible
//      - NFT  = non-fungible unique
//
//   3. structure
//      - pairwise (2 line items)
//      - basket   (2+ line items)
//
// ------------------------------------------------------------
// CURRENT ORDER TYPES
// ------------------------------------------------------------
//
// offer
// request
//
// simple-ft
// basket-ft
//
// simple-nft
// simple-le
//
// simple-collectible
// basket-collectible
//
// exotic
//
// ------------------------------------------------------------
// IMPORTANT CONCEPTUAL DISTINCTIONS
// ------------------------------------------------------------
//
// FX-like orders:
//   - can imply prices/rates
//   - support charts/orderbooks/depth
//   - may derive synthetic pairs
//   - may support routing/cycle matching
//
// Collectible orders:
//   - negotiated/barter-like
//   - usually subjective pricing
//   - less suitable for charts/orderbooks
//   - more card/trade style UX
//
// Therefore:
//   simple-vs-basket matters MORE for FX
//   than for collectibles.
//
// ------------------------------------------------------------
// POSSIBLE FUTURE UX BY TYPE
// ------------------------------------------------------------
//
// simple-ft
//   - bid/ask style
//   - orderbook
//   - depth/cliff charts
//   - spread/rate display
//   - implied/synthetic markets
//
// basket-ft
//   - graph/routing view
//   - cycle detection
//   - clearing optimisation
//   - portfolio rebalance style UI
//
// collectible / nft / le
//   - side-by-side card comparison
//   - swipe/trade UX
//   - marketplace style presentation
//   - bundle negotiation
//
// offer / request
//   - gifting
//   - bounty
//   - RFQ / inquiry
//   - open listing
//
// exotic
//   - fallback/raw bundle renderer
//   - debugging/prototyping category
//
// ------------------------------------------------------------
// IMPORTANT ARCHITECTURAL RULE
// ------------------------------------------------------------
//
// Order type is DERIVED VIEW LOGIC only.
//
// Do NOT mutate/store canonical order.type.
//
// Classification rules will evolve over time.
// Rendering should depend on helpers:
//
//   getAssetType()
//   getOrderType()
//
// rather than persisted state.
//