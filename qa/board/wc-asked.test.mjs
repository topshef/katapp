// qa/board/wc-asked.test.mjs — WC-STACK1 B (KIX #5288), 2026-12-11.
//
//   node qa/board/wc-asked.test.mjs
//
// The order book's auto-sign asks the wallet once per transaction, across reloads and tabs. On
// 10 Dec 22:25 a phone's tab reloaded twice while the owner was in HashPack and sent three requests
// for one transaction; they stacked in HashPack (each lives 5 min there). These checks run the
// helpers exactly as katomia-render-orders.js has them (the wc-asked:begin/end block), against a
// stand-in localStorage shared by two "tabs", and check maybeAutoSignTx consults them before it asks.
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const file = path.resolve(here, '../../public_html/m/katomia/katomia-render-orders.js')
const src = fs.readFileSync(file, 'utf8')
const block = src.slice(src.indexOf('// wc-asked:begin'), src.indexOf('// wc-asked:end'))

let pass = 0, fail = 0
const ok = (c, name, extra = '') => { if (c) { pass++; console.log('  ok  ', name) } else { fail++; console.log('  FAIL', name, extra) } }

const store = {}
const localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v) } }
const tab = () => { const ctx = vm.createContext({ localStorage, Date, JSON, Number, Object }); vm.runInContext(block, ctx); return ctx }

ok(block.includes('function wcMarkAsked'), 'the helper block is found in the page code')
const a = tab(), b = tab()
const T = 1_800_000_000_000
const tx = '0.0.1879@1796941485.976000001'
ok(!a.wcAskedBefore(tx, T), 'a new transaction has not been asked')
a.wcMarkAsked(tx, T + 50_000, T)
ok(a.wcAskedBefore(tx, T + 1_000), 'the same tab sees it as asked')
ok(b.wcAskedBefore(tx, T + 1_000), 'a reload or another tab sees it as asked (shared storage)')
ok(!b.wcAskedBefore('0.0.1879@1796941486.000000000', T + 1_000), 'another transaction is still asked for')
ok(!b.wcAskedBefore(tx, T + 50_001), 'forgotten once its window has closed')
b.wcMarkAsked('0.0.1879@1796941999.000000000', T + 60_000, T + 50_001)
ok(!(tx in JSON.parse(store['katomia.wc.asked'])), 'closed windows are pruned on the next write')
a.wcMarkAsked('x@1', 0, T)
ok(a.wcAskedBefore('x@1', T + 179_000) && !a.wcAskedBefore('x@1', T + 180_001), 'an unknown window is kept 180 s')
localStorage.getItem = () => { throw new Error('blocked') }
ok(a.wcAskedBefore(tx, T) === false, 'blocked storage: asks as before, no throw')

// the order of the checks inside maybeAutoSignTx: skip before the request is marked and sent
const fn = src.slice(src.indexOf('async function maybeAutoSignTx'), src.indexOf('async function renderTransactions'))
const iSkip = fn.indexOf('wcAskedBefore(txid)'), iMark = fn.indexOf('wcMarkAsked('), iSign = fn.indexOf('wc.signTx(')
ok(iSkip > 0 && iMark > iSkip && iSign > iMark, 'maybeAutoSignTx checks, then marks, then asks the wallet')
ok(!/reload this page to ask again/.test(src), 'the quiet-wallet hint no longer says a reload asks again')

console.log(`\nwc asked-once: ${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
