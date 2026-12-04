// B79-REFRESH1: which held assets the ↻ refresh brings onto the table. The pure rule is read
// straight out of katomia-network.js (the file itself needs a browser), so this tests the
// shipped code, not a copy.
import { readFileSync } from "node:fs"
const src = readFileSync(new URL("../../public_html/m/katomia/katomia-network.js", import.meta.url), "utf8")
const m = /function refreshNewHoldings\([\s\S]*?\n}\n/.exec(src)
if (!m) { console.log("FAIL refreshNewHoldings not found"); process.exit(1) }
const refreshNewHoldings = new Function(m[0] + "; return refreshNewHoldings")()
let fails = 0
const eq = (a, b, name) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` got ${JSON.stringify(a)}`}`); if (!ok) fails++ }

// B79: 0.0.11732768 had nothing of COCONUT 0.0.11732726 on the table; 1 COCONUT arrived
eq(refreshNewHoldings({ held: ["HBAR", "0.0.11732726"], onTable: ["HBAR"], known: ["HBAR"], recentlyMoved: [] }),
   ["0.0.11732726"], "new token since last look comes onto the table")
eq(refreshNewHoldings({ held: ["HBAR", "0.0.5", "0.0.11732726"], onTable: ["HBAR"], known: ["HBAR", "0.0.5"], recentlyMoved: [] }),
   ["0.0.11732726"], "a holding you hid on purpose (known, off table) stays hidden")
eq(refreshNewHoldings({ held: ["HBAR", "0.0.11732726"], onTable: ["HBAR", "0.0.11732726"], known: ["HBAR"], recentlyMoved: [] }),
   [], "already on the table: nothing to add (balance is the reconcile's job)")
eq(refreshNewHoldings({ held: ["HBAR", "0.0.5", "0.0.11732726"], onTable: ["HBAR"], known: null, recentlyMoved: ["0.0.11732726", "HBAR"] }),
   ["0.0.11732726"], "first look: only what moved in the last 14 days counts as new")
eq(refreshNewHoldings({ held: ["HBAR", "0.0.7#3"], onTable: ["HBAR"], known: ["HBAR"], recentlyMoved: [] }),
   ["0.0.7#3"], "NFT serial received is new")
eq(refreshNewHoldings({ held: [], onTable: [], known: [], recentlyMoved: [] }), [], "empty wallet")
console.log(fails ? `${fails} FAILED` : "all passed"); process.exit(fails ? 1 : 0)
