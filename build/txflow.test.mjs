// TRAILUTURN1 — the geometry, on the exact layout from the operator's screenshot: one sender at
// the bottom, four receivers stacked above. Every curve must be monotone along its own S→D
// axis (no U-turn), bow no more than the cap, and 1→1 must stay a straight line.
import { throughPoint, throwPoint, fanSides } from '../public_html/vendor/kpay/kpool_widget/txflow.js'
let failed = 0
const ok = (c, m, x) => { if (c) console.log('  PASS ' + m); else { failed++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + x : '')) } }
const centroid = pts => pts.reduce((a, p) => ({ x: a.x + p.x / pts.length, y: a.y + p.y / pts.length }), { x: 0, y: 0 })
const bez = (S, C, D, t) => ({ x: (1-t)*(1-t)*S.x + 2*(1-t)*t*C.x + t*t*D.x, y: (1-t)*(1-t)*S.y + 2*(1-t)*t*C.y + t*t*D.y })
const ctrlOf = (S, D, M) => ({ x: 2*M.x - (S.x+D.x)/2, y: 2*M.y - (S.y+D.y)/2 })
// project a point onto the S→D axis, as a fraction of its length
const along = (S, D, P) => { const vx=D.x-S.x, vy=D.y-S.y; return ((P.x-S.x)*vx + (P.y-S.y)*vy) / (vx*vx+vy*vy) }
const across = (S, D, P) => { const vx=D.x-S.x, vy=D.y-S.y, len=Math.hypot(vx,vy); return ((P.x-S.x)*(-vy) + (P.y-S.y)*vx) / len }

// the screenshot: sender chip at bottom-left, receiver chips at right, 4 rows above
const S = { x: 240, y: 1850 }
const Ds = [{ x: 660, y: 910 }, { x: 610, y: 1145 }, { x: 610, y: 1380 }, { x: 610, y: 1620 }]
const G = centroid([S, ...Ds])
console.log('the screenshot geometry (1→4)')
console.log('  centroid G at y=' + Math.round(G.y) + ' — above two of the four targets, which is what caused the loops')
const oldCtrl = (S, D) => ({ x: 2*G.x - (S.x+D.x)/2, y: 2*G.y - (S.y+D.y)/2 })
let oldLoops = 0
Ds.forEach(D => { let mx = -1; for (let t = 0; t <= 1; t += 0.02) mx = Math.max(mx, along(S, D, bez(S, oldCtrl(S, D), D, t))); if (mx > 1.01) oldLoops++ })
ok(oldLoops > 0, 'the OLD rule really did overshoot on this layout (reproduced: ' + oldLoops + ' of 4 curves went past their target)')

Ds.forEach((D, i) => {
  const M = throughPoint(S, D, G), C = ctrlOf(S, D, M)
  let prev = -1, mono = true, maxAlong = -1, maxAcross = 0
  for (let t = 0; t <= 1.0001; t += 0.01) {
    const P = bez(S, C, D, t), a = along(S, D, P)
    if (a < prev - 1e-9) mono = false
    prev = a; maxAlong = Math.max(maxAlong, a); maxAcross = Math.max(maxAcross, Math.abs(across(S, D, P)))
  }
  const len = Math.hypot(D.x-S.x, D.y-S.y)
  ok(mono, `curve ${i+1}: never turns back along its own axis`)
  ok(maxAlong <= 1.0001, `curve ${i+1}: never goes past its target`, maxAlong.toFixed(3))
  ok(maxAcross <= 0.35 * len + 1e-6, `curve ${i+1}: bows no more than 35% of its length`, (maxAcross/len).toFixed(3))
})

console.log('1→1 stays a straight line')
{
  const A = { x: 100, y: 500 }, B = { x: 400, y: 200 }, G1 = centroid([A, B])
  const M = throughPoint(A, B, G1), C = ctrlOf(A, B, M)
  let maxAcross = 0
  for (let t = 0; t <= 1; t += 0.05) maxAcross = Math.max(maxAcross, Math.abs(across(A, B, bez(A, C, B, t))))
  ok(maxAcross < 1e-6, 'zero sideways excursion — a straight glide, as before', maxAcross)
}

console.log('a split payment (2→3) — the other case you saw twist')
{
  const Ss = [{ x: 240, y: 1600 }, { x: 240, y: 1850 }]
  const Ds2 = [{ x: 640, y: 900 }, { x: 640, y: 1150 }, { x: 640, y: 1400 }]
  const G2 = centroid([...Ss, ...Ds2])
  let bad = 0
  for (let j = 0; j < 3; j++) {
    const s = Ss[j % 2], d = Ds2[j % 3], M = throughPoint(s, d, G2), C = ctrlOf(s, d, M)
    let prev = -1
    for (let t = 0; t <= 1.0001; t += 0.01) { const a = along(s, d, bez(s, C, d, t)); if (a < prev - 1e-9 || a > 1.0001) bad++; prev = a }
  }
  ok(bad === 0, 'no leg overshoots or reverses', bad)
}

// B142-SIGNARC1 (owner, Monty B142, 8 Dec 2026): "we might have slightly overdone it with the
// curving … now it's crossing … we don't need these to cross over." The new lines (chevrons,
// arc, still) use throwPoint + fanSides; these check the two layouts from that recording.
const segX = (p1, p2, p3, p4) => { const d = (p2.x-p1.x)*(p4.y-p3.y) - (p2.y-p1.y)*(p4.x-p3.x); if (Math.abs(d) < 1e-9) return false
  const t = ((p3.x-p1.x)*(p4.y-p3.y) - (p3.y-p1.y)*(p4.x-p3.x)) / d, u = ((p3.x-p1.x)*(p2.y-p1.y) - (p3.y-p1.y)*(p2.x-p1.x)) / d; return t > 0 && t < 1 && u > 0 && u < 1 }
const curve = (S, D, side, upto = 1) => { const M = throwPoint(S, D, side), C = ctrlOf(S, D, M), a = []; for (let i = 0; i <= 100 * upto; i++) a.push(bez(S, C, D, i / 100)); return a }
const crossings = (A, B) => { let n = 0; for (let i = 1; i < A.length; i++) for (let j = 1; j < B.length; j++) if (segX(A[i-1], A[i], B[j-1], B[j])) n++; return n }
function fanCase(name, src, dst) {
  const k = Math.max(src.length, dst.length), sides = fanSides(src, dst, k)
  // legs sharing an end meet there by design: compare them up to 90% of the way
  const cs = Array.from({ length: k }, (_, j) => curve(src[j % src.length], dst[j % dst.length], sides[j], 0.9))
  let n = 0; for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) n += crossings(cs[i], cs[j])
  ok(n === 0, `${name}: no two arcs cross (sides ${sides.join(' ')})`, n)
  const left = Math.min(...src.map(p => p.x), ...dst.map(p => p.x))
  const minX = Math.min(...cs.flat().map(p => p.x))
  ok(minX >= left - 1, `${name}: no arc swings out past the left of its chips`, Math.round(minX) + ' < ' + left)
}
console.log('B142: two senders into one pill, one above it and one below (as recorded)')
fanCase('2→1 above and below', [{ x: 185, y: 342 }, { x: 185, y: 498 }], [{ x: 520, y: 420 }])
console.log('B142 settled: three senders stacked below, into the fee collector above them')
fanCase('3→1 stacked', [{ x: 85, y: 223 }, { x: 85, y: 325 }, { x: 85, y: 428 }], [{ x: 390, y: 120 }])
console.log('one sender out to three receivers')
fanCase('1→3 fan-out', [{ x: 120, y: 300 }], [{ x: 480, y: 120 }, { x: 480, y: 300 }, { x: 480, y: 480 }])
console.log('the old rule crossed on the recorded layout (reproduced)')
{
  const src = [{ x: 185, y: 342 }, { x: 185, y: 498 }], D = { x: 520, y: 420 }, G3 = centroid([...src, D])
  const old = S => { const M0 = throughPoint(S, D, G3), vx = D.x-S.x, vy = D.y-S.y, len = Math.hypot(vx, vy); let nx = -vy/len, ny = vx/len; if (ny > 0) { nx = -nx; ny = -ny }
    const lift = Math.max(16, Math.min(70, len * 0.24)), M = { x: M0.x + nx*lift, y: M0.y + ny*lift }, C = ctrlOf(S, D, M), a = []; for (let i = 0; i <= 90; i++) a.push(bez(S, C, D, i/100)); return a }
  ok(crossings(old(src[0]), old(src[1])) > 0, 'the LOOK1 throw on top of the pool bow made the two arcs cross')
}
console.log('a single leg is a gentle throw, and a steep one rises almost straight')
{
  const lift = (S, D) => { const M = throwPoint(S, D, 1); return { up: M.y < (S.y + D.y) / 2, off: Math.hypot(M.x - (S.x+D.x)/2, M.y - (S.y+D.y)/2) } }
  const lvl = lift({ x: 100, y: 300 }, { x: 420, y: 300 }), steep = lift({ x: 200, y: 500 }, { x: 220, y: 300 })
  ok(lvl.up && lvl.off >= 8 && lvl.off <= 26, 'a level leg bows upward, 8 to 26px at its middle', lvl.off.toFixed(1))
  ok(steep.off <= 8, 'a steep leg bows no more than 8px: it rises almost straight', steep.off.toFixed(1))
  const M0 = throwPoint({ x: 0, y: 0 }, { x: 300, y: 0 }, 0)
  ok(M0.x === 150 && M0.y === 0, 'side 0 is a straight line through the midpoint')
}
console.log(failed ? `\n${failed} failed` : '\nall arc geometry checks passed')
process.exit(failed ? 1 : 0)
