# The Fun Pair: making the simple HBAR/USDC trade easy and fun (ideas, 2026-11-27)

Design work only. Nothing here is built into Katomia, nothing here deploys, and the demos touch no
wallet and no backend: the names, prices and balances are examples and the money is play money.

The owner's ask (2026-11-27): the traditional trading mode needs work; start with a plain HBAR/USDC
pair, P2P, with the owner's own liquidity; who makes this easy, and can the simple trade be fun?

## The pages (claude.ai artifacts, private to the owner)

| Page | What it is | Link |
|---|---|---|
| The Fun Pair | The hub: our earlier ideas, the landscape, what brings people back, a ladder, the questions | https://claude.ai/artifact/JUouAUSRyJCA1H7zE5D69V |
| Handshake | Demo 1: the plain swap with a named person, a receipt and a stamp card | https://claude.ai/artifact/WcD74QehSp1izcyyBeYQZc |
| The Noon Bell | Demo 2: a daily sealed call where everyone who crosses trades at one price | https://claude.ai/artifact/MQhwghMdm5HhV3oHX2khYN |
| Haggle | Demo 3: three offers against a stallholder's signed rule, with Meet halfway | https://claude.ai/artifact/7Vga7jAvQ8qGNtGCGZbLuq |

Each page ends in feedback slips (a thumbs-up and a comment) saved to that page's database,
collection `feedback`, one document per slip. Read them before building anything from this.

## What the demos map to in the engine

- The pair exists: `hbarlive_hts/katomiaMarket.js` allows HBAR/USDC on mainnet (USDC `0.0.456858`)
  and HBAR/KUSD on testnet.
- Handshake's "Shake on it" is an immediate-or-cancel order against the best resting tickets. The
  Field Guide (https://claude.ai/artifact/WwsTvvP8R2U42Qi3PnyB89) proposed the same with no backend
  change. It would be a new view; the order-book page (`game.php`) stays as it is (kmigrate
  DIRECTION.md §3a).
- The tier pill and "signs N times in 100" are the reputation scheme decided on 2026-11-09. The
  outcome log is live (OUTCOME-LOG1); the scorer is not built.
- The Bell needs the one new piece of engine work: a clearing run on a clock with one price for
  everyone. `MAX_PARTIES_PER_TX = 9` is the real cap the demo quotes.
- Haggle's counters are priced tickets (PROP-TICKETS1, dark behind `?tickets=1`), and the
  stallholder's rule is what Keaton order signing (KEA-ORDERS1, on hold) would enforce.
- UNCERTAIN: the landscape and regulation notes on the hub came from web-search summaries; the
  session's network could not open the source pages. Check a figure at its source before quoting it.

## Files

- `base.css`, `base.js`: the shared look (green baize, cloakroom tickets, brass), drawn faces,
  sounds, and the feedback slips.
- `pages/*.html`: one source file per page. `/*BASE_CSS*/`, `/*BASE_JS*/`, `<!--SIBS:name-->` and
  `{{link:name}}` are filled in by the build.
- `build.mjs`: `node build.mjs` writes `out/<page>.html` (not committed). `links.json` holds the
  four artifact links. To change a published page, rebuild and publish `out/<page>.html` to its link.
- In every demo script, `var REF = 0.2140; // example mid, $ per ℏ` is the one line that sets the
  example price.
