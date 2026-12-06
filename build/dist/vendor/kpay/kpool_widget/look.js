// look.js — how the signing modal looks, chosen by the person reading it (S13-SIGNMODAL1).
//
// Owner, Monty S13 and chat (6 Dec 2026): a fresh look at the modal, with "a default that works
// across the board" for many kinds of user, plus "a skins drop-down … on the modal" that "just
// gets remembered locally", presets or your own settings, and the experimental ones "hidden
// behind nerd mode" so the whole thing can be deployed and played with "without creating noise".
// Review and options: https://claude.ai/artifact/2Sq3QhR6rsapSTpEopdeme
//
// Everything here is cosmetic. Four settings, each a data-* attribute on <body> so the CSS in
// view.js (LOOK1) and the trail in txflow.js can follow them live, without a re-render:
//   data-kp-line    chev | arc | still | crayon   how a transfer travels from before to after
//   data-kp-halves  neutral | texture | trader | legacy
//                                                 how the before and after halves are drawn
//   data-kp-ground  blue | open | tinge           what sits behind the account cards
//                   (LOOK3: the grey tray is gone, owner 6 Dec 2026: "too fussy")
//   data-kp-link    glow | warm | wash | none
//                                                 what pointing at BEFORE or AFTER does to that
//                                                 half of every card (LOOK4, view.js)
// plus data-kp-contrast="hi" for the Calm preset. Body-scoped for the same reason nerd mode is.
//
// Saved per browser in localStorage (kpool.look.v1): { preset } or { preset:'custom', line,
// halves, ground, link }. Nothing leaves the device. A missing or broken value means Everyday,
// and a value no longer offered (sandsky, columns, accent, tray, pinstripe, dim, light, outline,
// glass, lab-glass) falls back to Everyday's.

import { tip } from './utils.js'

const KEY = 'kpool.look.v1'

export const PRESETS = [
	// LOOK3 (owner, 6 Dec 2026): Clean "is better … get rid of the tray on all of them … clean can
	// become the new default". So Everyday IS Clean now (cards straight on the window) and the
	// Clean preset is gone; a saved 'clean' or 'tray' falls back to these defaults in read().
	// LOOK6 (owner, Monty B111, 6 Dec 2026): the soft blue tinge "brings up the foreground … the
	// blue is fairly neutral … let's stick with that. It's the default", and pointing at a side
	// gets a subtle glow by default ("make a version of this the default … a bit more subtle …
	// a glow … a lighting up of those boxes"). Every preset but Legacy takes both. The Lab
	// glassy sheen is gone ("looks dirty … streaky … too much noise"), and with the dashed
	// outline gone ("we certainly don't need the dotted lines") Auditor is just no motion again.
	{ id: 'everyday', name: 'Everyday', note: 'The default', line: 'chev', halves: 'neutral', ground: 'blue', link: 'glow' },
	{ id: 'trader', name: 'Trader', note: 'Red and green amounts', line: 'arc', halves: 'trader', ground: 'blue', link: 'glow' },
	{ id: 'auditor', name: 'Auditor', note: 'No motion', line: 'still', halves: 'neutral', ground: 'blue', link: 'glow' },
	{ id: 'calm', name: 'Calm', note: 'No motion, stronger edges', line: 'still', halves: 'neutral', ground: 'blue', link: 'glow', contrast: 'hi' },
	{ id: 'legacy', name: 'Legacy', note: 'Red and green halves, as before', line: 'crayon', halves: 'legacy', ground: 'tinge' },
]

export const SETTINGS = [
	{ key: 'line', name: 'The line', opts: [['chev', 'Arc with chevrons'], ['arc', 'Arc'], ['still', 'Still arc (no motion)'], ['crayon', 'Dotted line (legacy)']] },
	// LOOK3 offered four ways to tie each card's halves to the BEFORE / AFTER legend. Owner, Monty
	// B104 (6 Dec 2026): "rule out sand and sky … rule out two columns … quite muddy … coloured
	// edges, get rid of that as well"; grey texture "is interesting … it links to what I had before,
	// but without the colouring … leave that in for reference". Trader and Legacy stay.
	{ key: 'halves', name: 'Before and after', opts: [['neutral', 'Grey shades, − and +'], ['texture', 'Grey texture'], ['trader', 'Trader colours'], ['legacy', 'Red and green (legacy)']] },
	// LOOK4, the owner's idea in B104: "when you hover on before or after … the texture just
	// changes subtly … more pinstripe … and they all become more pinstripe in that column, so you
	// get a visual connection". Not a border: "we've already got a border around the account that
	// represents the signing status". Plus "a couple more … other effects … it's all just
	// experimentation". On a phone a tap on BEFORE or AFTER shows it for a moment.
	// Owner, Monty B108: fade the other side and pinstripes out; shade that side "pretty good".
	// Monty B111: Light up that side "messes up the default view"; the dashed outline isn't
	// needed; shade is near the favourite but "it's the fact that it's a shadow" — so a glow
	// instead, "a bit more subtle … maybe blue … or even yellow … a lighting up of those boxes".
	// Glow (blue) is the default, Warm glow the yellow take, Shade kept to compare.
	{ key: 'link', name: 'Pointing at before or after', opts: [['glow', 'Glow on that side'], ['warm', 'Warm glow on that side (trial)'], ['wash', 'Shade that side'], ['none', 'Nothing']] },
	// Owner, Monty B108: "a graduated diagonal tinge … a neutral hue like a blue … very, very
	// subtle" (Soft blue tinge); B111: that is the default, and the glassy sheen goes.
	{ key: 'ground', name: 'Behind the accounts', opts: [['blue', 'Soft blue tinge'], ['open', 'Nothing: plain window'], ['tinge', 'Light tinge (legacy)']] },
]

const DEFAULT = PRESETS[0]
const OK = Object.fromEntries(SETTINGS.map(s => [s.key, s.opts.map(o => o[0])]))
// a preset sets every setting; link is 'none' unless the preset names one
const fromPreset = p => ({ preset: p.id, line: p.line, halves: p.halves, ground: p.ground, link: p.link || 'none', contrast: p.contrast || '' })

const isNerd = () => {
	try { return document.body.classList.contains('nerd') || localStorage.getItem('katomia.nerd.v1') === '1' } catch { return false }
}

function read() {
	let saved = null
	try { saved = JSON.parse(localStorage.getItem(KEY) || 'null') } catch {}
	if (saved?.preset && saved.preset !== 'custom') {
		const p = PRESETS.find(x => x.id === saved.preset)
		if (p) return fromPreset(p)
	}
	if (saved?.preset === 'custom') {
		const def = fromPreset(DEFAULT)
		const pick = k => OK[k].includes(saved[k]) ? saved[k] : def[k]
		return { preset: 'custom', line: pick('line'), halves: pick('halves'), ground: pick('ground'), link: pick('link'), contrast: '' }
	}
	return fromPreset(DEFAULT)
}

let current = null
export function getLook() { return current || (current = read()) }

export function applyLook(look = getLook()) {
	current = look
	const b = document.body
	if (!b) return look
	b.dataset.kpLine = look.line
	b.dataset.kpHalves = look.halves
	b.dataset.kpGround = look.ground
	b.dataset.kpLink = look.link || 'none'
	if (look.contrast) b.dataset.kpContrast = look.contrast
	else delete b.dataset.kpContrast
	return look
}

export function setLook(look) {
	const save = look.preset === 'custom' ? { preset: 'custom', line: look.line, halves: look.halves, ground: look.ground, link: look.link } : { preset: look.preset }
	try { localStorage.setItem(KEY, JSON.stringify(save)) } catch {}
	applyLook(look)
	// view.js listens and redraws a settled flow, so a line change shows at once
	try { window.dispatchEvent(new CustomEvent('kpool:look', { detail: look })) } catch {}
}

// The line mode the trail engine should draw now. Reduced motion turns every moving line still;
// the legacy dotted line has no still form, so it keeps its own reduced-motion pulse.
export function lineMode() {
	const m = getLook().line
	let reduce = false
	try { reduce = matchMedia('(prefers-reduced-motion: reduce)').matches } catch {}
	return reduce && m !== 'crayon' ? 'still' : m
}

// ── the panel ────────────────────────────────────────────────────────────────
// A small button (three sliders) beside the ✕, opening a panel of presets and the three
// settings. Fixed-positioned on <body> so the modal's own scroll and overflow never clip it.

const ICON = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 4h7M12 4h2M2 8h2M7 8h7M2 12h8M13 12h1" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="10.5" cy="4" r="1.6" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="5.5" cy="8" r="1.6" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="11.5" cy="12" r="1.6" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>'

function injectCSS() {
	if (document.getElementById('kplook-css')) return
	const s = document.createElement('style')
	s.id = 'kplook-css'
	s.textContent = `
		.kplook-btn { display:inline-flex; align-items:center; justify-content:center; width:32px; height:32px; padding:0; border:0; border-radius:50%; background:transparent; color:inherit; opacity:.7; cursor:pointer; transition:background .12s, opacity .12s; }
		/* hover only where there is a real pointer: a tap latches :hover on phones, which left the
		   circle filled after the panel closed (owner's lab1 screenshots, 6 Dec 2026) */
		.kplook-btn:focus-visible, .kplook-btn[aria-expanded="true"] { opacity:1; background:color-mix(in srgb, currentColor 13%, transparent); }
		@media (hover: hover) { .kplook-btn:hover { opacity:1; background:color-mix(in srgb, currentColor 13%, transparent); } }
		.kplook-btn:focus-visible { outline:2px solid currentColor; outline-offset:1px; }
		.txread-wrapper > .kplook-btn { position:absolute; top:0; right:34px; z-index:5; width:26px; height:26px; color:#52525b; }
		.kplook-panel { position:fixed; z-index:2147482000; width:min(300px, calc(100vw - 24px)); max-height:min(520px, calc(100vh - 24px)); overflow:auto;
			background:#fff; color:#1f2933; border:1px solid rgba(0,0,0,.12); border-radius:12px; box-shadow:0 14px 34px -10px rgba(0,0,0,.35);
			padding:12px 14px 14px; font:14px/1.35 system-ui,-apple-system,"Segoe UI",sans-serif; text-align:left; }
		.kplook-panel h4 { margin:0 0 8px; font-size:14px; font-weight:700; }
		.kplook-panel h5 { margin:12px 0 6px; font-size:12.5px; font-weight:600; color:#6b7280; }
		.kplook-opt { display:flex; align-items:baseline; gap:8px; padding:5px 6px; border-radius:7px; cursor:pointer; }
		.kplook-opt:hover { background:#f2f4f7; }
		.kplook-opt input { margin:0; accent-color:#2f9e44; flex:0 0 auto; }
		.kplook-opt small { color:#6b7280; font-size:12.5px; }
		.kplook-opt.lab { color:#7c3aed; }
		.kplook-panel select { width:100%; font:inherit; padding:6px 8px; border:1px solid #cfd5dd; border-radius:7px; background:#fff; color:inherit; }
		.kplook-row { margin-top:6px; } .kplook-row label { display:block; font-size:12.5px; color:#6b7280; margin-bottom:3px; }
		.kplook-foot { margin-top:12px; display:flex; justify-content:space-between; align-items:center; gap:8px; font-size:12.5px; color:#6b7280; }
		.kplook-foot button { font:inherit; border:1px solid #cfd5dd; background:transparent; color:inherit; border-radius:7px; padding:4px 10px; cursor:pointer; }
		@media (prefers-color-scheme: dark) {
			.kplook-panel { background:#1f232a; color:#e7ecf4; border-color:rgba(255,255,255,.12); }
			.kplook-opt:hover { background:#2a3038; }
			.kplook-panel h5, .kplook-opt small, .kplook-row label, .kplook-foot { color:#9aa3b2; }
			.kplook-panel select { background:#262b33; border-color:#3a414c; }
			.kplook-foot button { border-color:#3a414c; }
			.kplook-opt.lab { color:#c4b5fd; }
			.txread-wrapper > .kplook-btn { color:#c3cde0; }
		}
	`
	document.head.appendChild(s)
}

export function buildLookButton() {
	injectCSS()
	applyLook()
	const btn = document.createElement('button')
	btn.type = 'button'
	btn.className = 'kplook-btn'
	btn.innerHTML = ICON
	btn.title = tip('Look: how this window is drawn (remembered on this device)')
	btn.setAttribute('aria-label', 'Look')
	btn.setAttribute('aria-expanded', 'false')
	let panel = null
	const close = () => {
		panel?.remove(); panel = null
		btn.setAttribute('aria-expanded', 'false')
		document.removeEventListener('pointerdown', outside, true)
		document.removeEventListener('keydown', esc, true)
	}
	const outside = e => { if (panel && !panel.contains(e.target) && !btn.contains(e.target)) close() }
	// Escape closes the panel only, not the modal behind it
	const esc = e => { if (e.key === 'Escape' && panel) { e.stopPropagation(); close(); btn.focus() } }
	btn.addEventListener('click', e => {
		e.stopPropagation()
		if (panel) return close()
		panel = renderPanel(close)
		document.body.appendChild(panel)
		const r = btn.getBoundingClientRect(), w = panel.offsetWidth
		panel.style.top = Math.min(r.bottom + 6, window.innerHeight - panel.offsetHeight - 12) + 'px'
		panel.style.left = Math.max(12, Math.min(r.right - w, window.innerWidth - w - 12)) + 'px'
		btn.setAttribute('aria-expanded', 'true')
		document.addEventListener('pointerdown', outside, true)
		document.addEventListener('keydown', esc, true)
		panel.querySelector('input:checked, input')?.focus()
	})
	return btn
}

function renderPanel(close) {
	const look = getLook(), nerd = isNerd()
	const p = document.createElement('div')
	p.className = 'kplook-panel'
	p.setAttribute('role', 'dialog')
	p.setAttribute('aria-label', 'Look')
	const presets = PRESETS.filter(x => !x.nerd || nerd || look.preset === x.id)
	const opt = (val, name, note, lab) => {
		const l = document.createElement('label')
		l.className = 'kplook-opt' + (lab ? ' lab' : '')
		const i = document.createElement('input')
		i.type = 'radio'; i.name = 'kplook-preset'; i.value = val; i.checked = look.preset === val
		const t = document.createElement('span')
		t.textContent = name + ' '
		if (note) { const s = document.createElement('small'); s.textContent = note; t.appendChild(s) }
		l.append(i, t)
		return l
	}
	const h = document.createElement('h4'); h.textContent = 'Look'
	p.appendChild(h)
	presets.forEach(x => p.appendChild(opt(x.id, x.name, x.note, x.nerd)))
	p.appendChild(opt('custom', 'Your own', 'Set below'))

	const h5 = document.createElement('h5'); h5.textContent = 'Settings'
	p.appendChild(h5)
	const selects = {}
	SETTINGS.forEach(s => {
		const row = document.createElement('div'); row.className = 'kplook-row'
		const lab = document.createElement('label'); lab.textContent = s.name
		const sel = document.createElement('select'); sel.dataset.key = s.key
		lab.htmlFor = sel.id = 'kplook-' + s.key
		s.opts.filter(([v, , n]) => !n || nerd || look[s.key] === v).forEach(([v, t]) => {
			const o = document.createElement('option'); o.value = v; o.textContent = t; o.selected = look[s.key] === v
			sel.appendChild(o)
		})
		selects[s.key] = sel
		row.append(lab, sel)
		p.appendChild(row)
	})

	const sync = l => {
		Object.entries(selects).forEach(([k, sel]) => { sel.value = l[k] })
		p.querySelectorAll('input[name="kplook-preset"]').forEach(i => { i.checked = i.value === l.preset })
	}
	p.addEventListener('change', e => {
		const t = e.target
		let next
		if (t.name === 'kplook-preset') {
			if (t.value === 'custom') next = { ...getLook(), preset: 'custom', contrast: '' }
			else next = fromPreset(PRESETS.find(y => y.id === t.value))
		} else if (t.dataset.key) {
			next = { ...getLook(), preset: 'custom', contrast: '', [t.dataset.key]: t.value }
		}
		if (next) { setLook(next); sync(next) }
	})

	const foot = document.createElement('div'); foot.className = 'kplook-foot'
	const note = document.createElement('span'); note.textContent = 'Remembered on this device.'
	const reset = document.createElement('button'); reset.type = 'button'; reset.textContent = 'Default'
	reset.onclick = () => { const d = fromPreset(DEFAULT); setLook(d); sync(d) }
	foot.append(note, reset)
	p.appendChild(foot)
	return p
}
