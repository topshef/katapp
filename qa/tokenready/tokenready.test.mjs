// B78 (owner's Monty recording B78, 2026-12-04): katomia-tokenready.js against the real
// record of a failed send and, with --live, the testnet mirror for the same accounts.
//   node qa/tokenready/tokenready.test.mjs          offline (fixtures + synthetic mirror)
//   node qa/tokenready/tokenready.test.mjs --live   also reads testnet.mirrornode.hedera.com
import { createRequire } from "node:module"
import { readFileSync } from "node:fs"
const require = createRequire(import.meta.url)
const tr = require("../../public_html/m/katomia/katomia-tokenready.js")
const fx = JSON.parse(readFileSync(new URL("./fixtures/b78-acai-precheck.json", import.meta.url)))
let fails = 0
const ok = (cond, name) => { console.log(`${cond ? "ok  " : "FAIL"} ${name}`); if (!cond) fails++ }

// 1. result codes
ok(/KYC/.test(tr.describeResult("ACCOUNT_KYC_NOT_GRANTED_FOR_TOKEN")), "KYC result code has plain words")
ok(tr.describeResult("ACCOUNT_KYC_NOT_GRANTED_FOR_TOKEN").startsWith("ACCOUNT_KYC_NOT_GRANTED_FOR_TOKEN:"), "raw code stays visible")
ok(tr.describeResult("SOME_NEW_CODE") === "SOME_NEW_CODE", "unknown code shown as-is")
ok(tr.describeResult("SUCCESS") === "", "SUCCESS says nothing")
ok(fx.comboStatus === "ACCOUNT_KYC_NOT_GRANTED_FOR_TOKEN", "fixture: the record holds the network's code")

// 2. the precheck names the receiver; the sender-only KYC test is the gap
ok(JSON.stringify(tr.receiverPairs(fx.precheck)) === JSON.stringify(["0.0.11732809|0.0.11732682"]), "receiver pair read from precheck lines")
ok(!!fx.precheck.tokenInfos["0.0.11732682"].kyc_key, "fixture: ACAI has a KYC key")
ok(fx.precheck.status === "pass" && !fx.precheck.tests.pass.some(l => /0\.0\.11732809.*kyc|kyc.*0\.0\.11732809/i.test(l)),
   "fixture: backend precheck passed without testing receiver KYC (the gap this covers)")

// 3. readiness verdicts (synthetic mirror answers)
const kycTok = { kyc_key: { key: "ab" } }, plainTok = { kyc_key: null }
const acct10 = { max_automatic_token_associations: 10 }
let r = tr.readiness({ relRead: true, rel: undefined, account: acct10, token: kycTok, autoUsed: 0 })
ok(r.canReceive === false && /needs KYC/.test(tr.describe(r)), "B78 case: unassociated + KYC token + free slots → cannot receive, says KYC")
r = tr.readiness({ relRead: true, rel: undefined, account: acct10, token: plainTok, autoUsed: 3 })
ok(r.canReceive === true && /7 of 10/.test(tr.describe(r)) && /sender pays/.test(tr.describe(r)), "no KYC key + free slots → auto-associates, sender pays")
r = tr.readiness({ relRead: true, rel: undefined, account: { max_automatic_token_associations: -1 }, token: plainTok, autoUsed: null })
ok(r.canReceive === true && /unlimited/.test(tr.describe(r)), "-1 = unlimited slots")
r = tr.readiness({ relRead: true, rel: undefined, account: { max_automatic_token_associations: 2 }, token: plainTok, autoUsed: 2 })
ok(r.canReceive === false && /no free automatic/.test(tr.describe(r)), "slots all used → must associate")
r = tr.readiness({ relRead: true, rel: { kyc_status: "REVOKED" }, account: acct10, token: kycTok, autoUsed: null })
ok(r.canReceive === false && /KYC not granted/.test(tr.describe(r)), "associated, KYC revoked → not granted")
r = tr.readiness({ relRead: true, rel: { kyc_status: "GRANTED" }, account: acct10, token: kycTok, autoUsed: null })
ok(r.canReceive === true && tr.describe(r) === "", "associated + granted → silent")
r = tr.readiness({ relRead: false, rel: undefined, account: null, token: null, autoUsed: null })
ok(r.canReceive === null && tr.describe(r) === "", "nothing read → silent, never a guess")

// 4. live: the real B78 accounts on testnet (read only)
if (process.argv.includes("--live")) {
  // ACAI and BANANA carry a KYC key; COCONUT does not (mirror, 2026-12-04), so COCONUT
  // reaches these accounts by automatic association and the other two cannot until
  // the receiver associates and is granted KYC. If the owner grants KYC later the
  // KYC rows flip to canReceive true, which this still accepts.
  for (const [acct, tok, name, kyc] of [["0.0.11732809", "0.0.11732682", "ACAI", true], ["0.0.11732788", "0.0.11732720", "BANANA", true], ["0.0.11732768", "0.0.11732726", "COCONUT", false]]) {
    const r = await tr.receiverReadiness({ net: "testnet", account: acct, token: tok, fetchFn: fetch })
    console.log(`     ${acct} ${name}: ${JSON.stringify(r)} → "${tr.describe(r)}"`)
    ok(r && r.kycNeeded === kyc && (kyc ? (r.canReceive === false || r.kycGranted === true) : r.canReceive === true),
       `live ${acct} ${name}: ${kyc ? "KYC token, blocked until granted" : "no KYC key, auto-associates"}`)
  }
  const r2 = await tr.receiverReadiness({ net: "testnet", account: "0.0.1879", token: "0.0.11732682", fetchFn: fetch })
  ok(r2 && r2.associated === true && r2.kycGranted === true && r2.canReceive === true, "live 0.0.1879 (treasury) ACAI: associated, KYC granted")
}
console.log(fails ? `${fails} FAILED` : "all passed")
process.exit(fails ? 1 : 0)
