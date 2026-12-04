// katomia-tokenready.js — B78 (owner's Monty recording B78, 2026-12-04): can this
// account RECEIVE this token, and what did the network say when a send failed?
//
// What happened: three tokens with a KYC key were sent from 0.0.1879 to three fresh
// accounts with 10 free automatic association slots each. Katomia's offer row said
// "(not yet associated)" (true, but the network would have associated on arrival), and
// nothing said that the receivers had no KYC grant. All three sends failed on chain with
// ACCOUNT_KYC_NOT_GRANTED_FOR_TOKEN, and the board said only "failed or expired".
//
// Two things here, both pure apart from fetch, both readable from node for the tests:
//   resultWords(code)       the network's result code in plain words (or "" if unknown)
//   receiverReadiness(...)  association, automatic slots and KYC for one account+token,
//                           read from the public mirror node; describe() turns it into
//                           one short line. Unknown stays unknown: we never claim what we
//                           did not read.
//
// Facts the wording relies on (checked 2026-12-04):
//  - an account with free automatic association slots (max_automatic_token_associations
//    > used, or -1 = unlimited) is associated by the network when a token arrives, and
//    "the sender covers the maxAutoAssociations fee and the first auto-renewal rent"
//    (docs.hedera.com account-properties + tokens/airdrops; TokenAssociate is listed at
//    $0.05 on docs.hedera.com/networks/fees, paid in HBAR). UNCERTAIN: when the payer is
//    not the sender, the docs say "sender" and do not say which of the two is charged.
//  - a token with a KYC key needs KYC GRANTED on the receiver. An account associated
//    automatically on arrival is not granted, so the transfer fails: observed on chain
//    three times in B78 (ACCOUNT_KYC_NOT_GRANTED_FOR_TOKEN); the docs pages read did not
//    state it.
//  - TokenGrantKyc on an account not associated with the token resolves to
//    TOKEN_NOT_ASSOCIATED_TO_ACCOUNT (docs enable-kyc-account-flag), so for a KYC token
//    the receiver has to associate first: automatic slots don't help.
(function (root) {
  "use strict"

  const WORDS = {
    ACCOUNT_KYC_NOT_GRANTED_FOR_TOKEN: "the receiver has no KYC grant for this token. The token's KYC key must grant it (and the receiver must be associated first)",
    TOKEN_NOT_ASSOCIATED_TO_ACCOUNT: "an account in the transfer is not associated with the token",
    NO_REMAINING_AUTOMATIC_ASSOCIATIONS: "the receiver has no free automatic association slots left",
    ACCOUNT_FROZEN_FOR_TOKEN: "an account is frozen for this token",
    TOKEN_IS_PAUSED: "the token is paused",
    INSUFFICIENT_TOKEN_BALANCE: "the sender does not hold enough of the token",
    INSUFFICIENT_ACCOUNT_BALANCE: "an account does not have enough HBAR",
    INSUFFICIENT_PAYER_BALANCE: "the payer does not have enough HBAR for the fee",
    INVALID_SIGNATURE: "a required signature is missing or from the wrong key",
    TRANSACTION_EXPIRED: "the signing window closed before it reached the network",
    SENDER_DOES_NOT_OWN_NFT_SERIAL_NO: "the sender does not hold that NFT serial",
    ACCOUNT_DELETED: "an account in the transfer has been deleted",
    TOKEN_WAS_DELETED: "the token has been deleted",
  }
  function resultWords(code) {
    return WORDS[String(code || "").toUpperCase()] || ""
  }
  // "ACCOUNT_KYC_NOT_GRANTED_FOR_TOKEN — the receiver has no KYC …". The raw code always
  // stays visible: it is what you search for, and what the docs and HashScan show.
  function describeResult(code) {
    if (!code || code === "SUCCESS") return ""
    const w = resultWords(code)
    return w ? `${code}: ${w}` : String(code)
  }

  function mirrorBase(net) {
    return net === "mainnet" ? "https://mainnet-public.mirrornode.hedera.com" : `https://${net}.mirrornode.hedera.com`
  }
  async function getJson(fetchFn, url) {
    try {
      const r = await fetchFn(url)
      return r && r.ok ? await r.json() : null
    } catch (e) { return null }
  }

  // Pure: the verdict from the three mirror answers (any may be null = not read).
  //   rel     /accounts/{acct}/tokens?token.id={token}  → tokens[0] or undefined if none
  //   account /accounts/{acct}                          → max_automatic_token_associations
  //   token   /tokens/{token}                           → kyc_key
  //   autoUsed  how many of the account's associations were automatic (null = unknown)
  function readiness({ relRead, rel, account, token, autoUsed }) {
    const out = { associated: null, kycNeeded: null, kycGranted: null, slotsMax: null, slotsFree: null }
    if (relRead) out.associated = !!rel
    if (token) out.kycNeeded = !!token.kyc_key
    if (rel && rel.kyc_status) out.kycGranted = rel.kyc_status === "GRANTED"
    if (account && account.max_automatic_token_associations != null) {
      const max = Number(account.max_automatic_token_associations)
      out.slotsMax = max
      if (max === -1) out.slotsFree = Infinity
      else if (autoUsed != null) out.slotsFree = Math.max(0, max - autoUsed)
    }
    // can a plain transfer land right now?
    if (out.associated === true) {
      out.canReceive = out.kycNeeded === true ? out.kycGranted === true
        : out.kycNeeded === false ? true : null
    } else if (out.associated === false) {
      if (out.kycNeeded === true) out.canReceive = false     // auto-association leaves KYC not granted
      else if (out.slotsFree == null) out.canReceive = null
      else out.canReceive = out.slotsFree > 0 && out.kycNeeded === false ? true
        : out.slotsFree > 0 ? null : false
    } else out.canReceive = null
    return out
  }

  // One short line, or "" when there is nothing worth saying (ready, or unknown).
  function describe(r) {
    if (!r) return ""
    if (r.associated === true) {
      if (r.kycNeeded && r.kycGranted === false) return "KYC not granted yet: the token's KYC key must grant it before this can arrive"
      return ""
    }
    if (r.associated !== false) return ""
    if (r.kycNeeded === true) return "not associated, and this token needs KYC: the receiver must associate it first, then the token's KYC key grants KYC"
    if (r.slotsFree === Infinity) return "not associated yet, will associate automatically on arrival, the sender pays the association fee (unlimited automatic slots)"
    if (r.slotsFree > 0) return `not associated yet, will associate automatically on arrival, the sender pays the association fee (${r.slotsFree} of ${r.slotsMax} automatic slots free)`
    if (r.slotsFree === 0) return "not associated, and no free automatic association slots: the receiver must associate it first"
    return "not yet associated"
  }

  const _cache = {}
  const CACHE_MS = 20000   // short: a KYC grant or an association made mid-signing shows up
  // Reads the mirror (cached 20s per network|account|token). Returns the readiness object;
  // never throws.
  // From the backend's precheck lines, the receiver/token pairs a transfer would credit:
  // "has receiver 0.0.x associated 0.0.t …" (pass, fail) and "receiver 0.0.x will
  // auto-associate 0.0.t …" (untested). Pairs are "acct|token".
  function receiverPairs(precheck) {
    const t = (precheck && precheck.tests) || {}
    const lines = [].concat(t.pass || [], t.fail || [], t.untested || [])
    const out = new Set()
    for (const line of lines) {
      const m = /has receiver (0\.0\.\d+) associated (0\.0\.\d+)/.exec(line)
        || /receiver (0\.0\.\d+) will auto-associate (0\.0\.\d+)/.exec(line)
      if (m) out.add(m[1] + "|" + m[2])
    }
    return [...out]
  }
  function receiverReadiness({ net, account, token, fetchFn }) {
    const f = fetchFn || (typeof fetch === "function" ? fetch.bind(root) : null)
    if (!f || (net !== "testnet" && net !== "mainnet")) return Promise.resolve(null)
    if (!/^0\.0\.\d+$/.test(account) || !/^0\.0\.\d+$/.test(token)) return Promise.resolve(null)
    const key = `${net}|${account}|${token}`
    if (_cache[key] && !fetchFn && Date.now() - _cache[key].at < CACHE_MS) return _cache[key].p
    const m = mirrorBase(net) + "/api/v1"
    const p = (async () => {
      const [relJ, acctJ, tokJ] = await Promise.all([
        getJson(f, `${m}/accounts/${account}/tokens?token.id=${token}&limit=1`),
        getJson(f, `${m}/accounts/${account}`),
        getJson(f, `${m}/tokens/${token}`),
      ])
      const rel = relJ && relJ.tokens ? relJ.tokens[0] : undefined
      let autoUsed = null
      const max = acctJ && Number(acctJ.max_automatic_token_associations)
      if (relJ && !rel && max > 0) {
        // count the automatic associations already used; one page of 100 is enough for
        // the slot counts people set, and more pages than that stays "unknown"
        const all = await getJson(f, `${m}/accounts/${account}/tokens?limit=100`)
        if (all && all.tokens && !(all.links && all.links.next))
          autoUsed = all.tokens.filter(t => t.automatic_association).length
      }
      return readiness({ relRead: !!relJ, rel, account: acctJ, token: tokJ, autoUsed })
    })()
    if (!fetchFn) _cache[key] = { at: Date.now(), p }
    return p
  }

  const api = { resultWords, describeResult, readiness, describe, receiverReadiness, receiverPairs }
  if (typeof module === "object" && module.exports) module.exports = api
  else root.katomiaTokenReady = api
})(typeof window !== "undefined" ? window : globalThis)
