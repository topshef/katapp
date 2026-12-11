<?php
require_once __DIR__ . '/kasset.php';
require_once __DIR__ . '/site-config.php';
require_once __DIR__ . '/config.php';
// trade.php — TRADE-BOX1 (owner 2026-12-08, Monty B139): the simple trade view.
// Rung 1 made it look only; rung 2 (same day) turned on "Trade now".
//
// One pair, two numbers, one button: "I give this, I want that, what would I get?", worked out from
// the live order book of the circle named in the address (/trade/<id>, router.js IDPAGE). It is the
// Order Book Field Guide's trade box and the first rung of the Simple Trade Ladder
// (https://claude.ai/artifact/VFyPKRhNAeeyHfPp7n3dmH; KIX klab-2 #9132, #2726).
//
// A NEW PAGE, NOT A CHANGE TO THE ORDER BOOK. kmigrate DIRECTION.md §3a (owner 2026-11-08): new ideas
// arrive as new views; game.php stays as the reference and is not edited. Both pages read one book.
//
// LOOKING LEAVES NO TRACE. Until "Trade now" is pressed, katomia-trade.js only reads the public view
// over HTTP: no game socket, no seat (its header says why). The press is what joins the circle, seats
// the wallet account, places one fill-now-or-drop order and asks the wallet to sign.
//
// THE WALLET SCRIPTS are loaded the way circles.php loads them (katomia-auth.js + kwcScriptTag.php),
// so ☰ → You can connect, switch and disconnect here too. katomia-network.js and
// katomia-render-orders.js are NOT loaded: this page shares no code with the order-book page.
//
// A STATIC SHELL like every Katomia page: build/build-static.sh renders it once, and the script
// reads the circle id from the address.
//
// DARK MODE IS HAND-WRITTEN HERE (the tokens below), so this page is deliberately NOT in
// build/dark-css.mjs PAGES: that generator is for the older pages that were written light-only.
//
// BRAND-NOTE (owner 2026-12-09): this two-party order view may be branded as something other than
// Katomia and branched off later; the header may change. Nothing to do yet.
$siteConfig = katomiaSiteConfig();
$brand = $siteConfig['landing']['title'] ?? 'Katomia';
?>
<!DOCTYPE html>
<html data-kfb-product="katomia">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<script src="<?= kasset('kfade.js') ?>"></script>
<link rel="stylesheet" href="<?= kasset('katomia.css') ?>">
<meta name="color-scheme" content="light dark">
<link rel="stylesheet" href="<?= kasset('katomia-dark.css') ?>">
<?= kicon() ?>
<title><?= htmlspecialchars($brand, ENT_QUOTES, 'UTF-8') ?> — trade</title>
<style>
  /* every colour is a token, light first, dark under the media query: no rule below names a colour */
  .tb-page{
    --tb-bg:#f7f9fc; --tb-card:#ffffff; --tb-ink:#2b3038; --tb-muted:#667080; --tb-line:#dfe4ec;
    --tb-well:#f1f4f9; --tb-accent:#4a55b8; --tb-accent-soft:#e8eafb; --tb-testnet:#c2410c;
    --tb-good:#1f7a4d; --tb-warn:#8a5a00; --tb-warn-soft:#fff3d6; --tb-bad:#b3372c; --tb-bad-soft:#fde8e6;
    --tb-off:#c9cfda; --tb-off-ink:#5b6472; --tb-go:#4a55b8; --tb-go-ink:#ffffff; --tb-good-soft:#e3f4ea;
  }
  @media (prefers-color-scheme: dark){
    .tb-page{
      --tb-bg:#171717; --tb-card:#1e1e1e; --tb-ink:#c5ccd6; --tb-muted:#9aa4b4; --tb-line:#383b41;
      --tb-well:#252629; --tb-accent:#a9b1ff; --tb-accent-soft:#272c4a; --tb-testnet:#ff8a4d;
      --tb-good:#62c794; --tb-warn:#f2c35b; --tb-warn-soft:#3a2f12; --tb-bad:#ff8f87; --tb-bad-soft:#3d1b19;
      --tb-off:#3a3d44; --tb-off-ink:#9aa4b4; --tb-go:#a9b1ff; --tb-go-ink:#14162b; --tb-good-soft:#173326;
    }
  }
  /* owner 2026-11-16: no tap flash, on any site */
  html, *, *::before, *::after{ -webkit-tap-highlight-color: transparent; }
  body.tb-page{ background:var(--tb-bg); color:var(--tb-ink); }
  /* TRADE-NAV1 (owner 2026-12-10, J17): like inside a circle, no wordmark in the banner, only the pill that drops
     down your tables (katomia-switcher.js) and the ☰. Here the page scrolls, so the pill and its list scroll
     with it instead of floating over the trade box. */
  body.tb-page .app-banner h2{ display:none; }
  body.tb-page .app-banner-inner{ min-height:40px; }
  body.tb-page .kaud, body.tb-page .knav-sheet{ position:absolute; }
  .tb-wrap{ max-width: 440px; margin: 22px auto 60px; padding: 0 16px; line-height: 1.5; }
  .tb-kicker{ font-size: 12.5px; letter-spacing:.06em; text-transform:uppercase; color:var(--tb-muted); margin:0 0 6px; overflow-wrap:anywhere; }
  /* DECLUTTER1 (owner 2026-12-09: "I absolutely hate nested cards, especially on mobile"): no outer card. The page
     is the surface; only the things that are a unit (each leg, the other side, the result) keep a box of their own. */
  .tb-card{ display:flex; flex-direction:column; gap:12px; }
  .tb-top{ display:flex; justify-content:space-between; align-items:baseline; gap:10px; }
  .tb-top h1{ font-size: 22px; margin:0; letter-spacing:-.2px; }
  .tb-leg{ border:1px solid var(--tb-line); border-radius:12px; padding:10px 12px; background:var(--tb-well); display:flex; flex-direction:column; gap:2px; }
  .tb-leg label, .tb-leg .tb-lab{ font-size:11.5px; letter-spacing:.07em; text-transform:uppercase; color:var(--tb-muted); }
  .tb-row{ display:flex; justify-content:space-between; align-items:center; gap:10px; }
  .tb-amt{ font:600 24px/1.25 ui-monospace,Menlo,Consolas,monospace; font-variant-numeric:tabular-nums; color:var(--tb-ink); min-width:0; overflow-wrap:anywhere; }
  input.tb-amt{ width:100%; background:transparent; border:0; border-bottom:1.5px dashed var(--tb-line); border-radius:0; padding:0 0 2px; }
  input.tb-amt:focus-visible{ outline:none; border-bottom-color:var(--tb-accent); }
  .tb-asset{ font-weight:700; font-size:14px; background:var(--tb-accent-soft); color:var(--tb-accent); padding:4px 11px; border-radius:999px; white-space:nowrap; }
  .tb-id{ font:12px/1.3 ui-monospace,Menlo,Consolas,monospace; color:var(--tb-muted); }
  .tb-leg .tb-id{ align-self:flex-end; }
  .tb-flip{ align-self:center; width:36px; height:36px; border-radius:50%; border:1px solid var(--tb-line); background:var(--tb-card); color:var(--tb-ink); font-size:16px; margin:-16px 0; z-index:1; cursor:pointer; justify-content:center; padding:0; }
  .tb-flip:hover, .tb-flip:active{ background:var(--tb-well); color:var(--tb-ink); border-color:var(--tb-accent); }
  .tb-flip:focus-visible, .tb-links a:focus-visible, .tb-pair select:focus-visible{ outline:2px solid var(--tb-accent); outline-offset:2px; }
  .tb-rate{ display:flex; justify-content:space-between; flex-wrap:wrap; gap:2px 10px; font-size:13.5px; color:var(--tb-muted); }
  .tb-rate b{ color:var(--tb-ink); font-weight:600; }
  #tbRateInv{ flex-basis:100%; }   /* the rate the other way round always sits on its own line */
  .tb-other{ border:1px dashed var(--tb-line); border-radius:10px; padding:8px 10px; font-size:13.5px; display:flex; flex-direction:column; gap:4px; }
  .tb-other .tb-lab{ font-size:11.5px; letter-spacing:.07em; text-transform:uppercase; color:var(--tb-muted); }
  .tb-party{ display:flex; justify-content:space-between; flex-wrap:wrap; gap:2px 10px; align-items:baseline; }
  .tb-party b{ font-weight:600; overflow-wrap:anywhere; min-width:0; }
  .tb-note{ font-size:13.5px; background:var(--tb-warn-soft); color:var(--tb-warn); border-radius:10px; padding:8px 10px; }
  .tb-cta{ border:0; border-radius:12px; padding:13px 16px; font-weight:700; font-size:16px; min-height:46px; justify-content:center; background:var(--tb-go); color:var(--tb-go-ink); cursor:pointer; }
  .tb-cta:hover, .tb-cta:active{ background:var(--tb-go); color:var(--tb-go-ink); border:0; }
  .tb-cta:focus-visible{ outline:2px solid var(--tb-ink); outline-offset:2px; }
  /* katomia.css styles every button (inline-flex, a hover lift): a switched-off button must not look pressable */
  .tb-cta:disabled, .tb-cta:disabled:hover, .tb-cta:disabled:active{ background:var(--tb-off); color:var(--tb-off-ink); cursor:not-allowed; transform:none; box-shadow:none; }
  .tb-acct{ display:flex; flex-wrap:wrap; align-items:center; gap:4px 8px; font-size:13.5px; color:var(--tb-muted); }
  .tb-acct select{ font:13px/1.3 ui-monospace,Menlo,Consolas,monospace; color:var(--tb-ink); background:var(--tb-well); border:1px solid var(--tb-line); border-radius:8px; padding:4px 8px; min-width:0; max-width:100%; }
  .tb-said{ font-size:14px; border-radius:10px; padding:9px 11px; background:var(--tb-warn-soft); color:var(--tb-warn); }
  .tb-said[data-kind="good"]{ background:var(--tb-good-soft); color:var(--tb-good); font-weight:600; }
  .tb-said[data-kind="error"]{ background:var(--tb-bad-soft); color:var(--tb-bad); }
  .tb-result{ border:1px solid var(--tb-line); border-radius:12px; overflow:hidden; position:relative; }
  .tb-rc-head{ font-size:15px; font-weight:600; padding:9px 48px 9px 12px; background:var(--tb-warn-soft); color:var(--tb-warn); border-bottom:1px solid var(--tb-line); }
  .tb-rc-head[data-kind="good"]{ background:var(--tb-good-soft); color:var(--tb-good); }
  .tb-rc-head[data-kind="error"]{ background:var(--tb-bad-soft); color:var(--tb-bad); }
  .tb-receipt{ padding:10px 12px; display:grid; grid-template-columns:auto minmax(0,1fr); gap:4px 12px; font-size:14px; margin:0; }
  .tb-receipt dt{ font-size:11.5px; letter-spacing:.07em; text-transform:uppercase; color:var(--tb-muted); padding-top:2px; }
  .tb-receipt dd{ margin:0; font-variant-numeric:tabular-nums; overflow-wrap:anywhere; }
  .tb-receipt a{ color:var(--tb-accent); }
  .tb-receipt .tb-rc-tx{ grid-column:1 / -1; font-size:13px; }
  .tb-receipt .tb-rc-tx .tb-id{ color:var(--tb-accent); }
  /* RECEIPT-PERTX1 (owner 2026-12-10): every result card closes with its own ×; a finger-sized target */
  .tb-rc-x{ position:absolute; top:0; right:0; width:44px; height:40px; border:0; background:none; color:var(--tb-muted); font-size:22px; line-height:1; cursor:pointer; }
  .tb-rc-x:hover, .tb-rc-x:focus-visible{ color:var(--tb-ink); }
  .tb-mine{ font-size:13.5px; color:var(--tb-muted); }
  .tb-mine-h{ font-weight:600; color:var(--tb-ink); }
  .tb-mine-list{ list-style:none; margin:4px 0 0; padding:0; display:flex; flex-direction:column; gap:4px; }
  .tb-mine-list li{ border:1px solid var(--tb-line); border-radius:8px; padding:6px 8px; overflow-wrap:anywhere; }
  .tb-mine-list a{ color:var(--tb-accent); }
  .tb-mine-list code{ font:12px/1.3 ui-monospace,Menlo,Consolas,monospace; color:var(--tb-ink); }
  .tb-soon{ font-size:12.5px; color:var(--tb-muted); text-align:center; margin:-4px 0 0; }
  .tb-links{ display:flex; flex-wrap:wrap; gap:4px 16px; font-size:13.5px; }
  .tb-links a{ color:var(--tb-accent); }
  .tb-status{ font-size:14px; border-radius:10px; padding:10px 12px; background:var(--tb-well); color:var(--tb-ink); }
  .tb-status[data-kind="warn"]{ background:var(--tb-warn-soft); color:var(--tb-warn); }
  .tb-status[data-kind="error"]{ background:var(--tb-bad-soft); color:var(--tb-bad); }
  .tb-fresh{ font-size:12.5px; color:var(--tb-muted); margin:14px 2px 0; display:flex; flex-wrap:wrap; gap:2px 10px; }
  /* DECLUTTER1: feedback well clear of any link above it, and its buttons clear of each other (fat fingers).
     FEEDBACK-LEAD1 (owner 2026-12-09): a few words say what the buttons are for. */
  .tb-fb{ display:flex; align-items:center; flex-wrap:wrap; gap:8px 14px; margin-top:32px; }
  .tb-fb-lead{ font-size:14px; color:var(--tb-muted); }
  .tb-build{ margin:22px 0 0; font:12px/1.4 ui-monospace,Menlo,Consolas,monospace; color:var(--tb-muted); }
  .tb-page .kfb-item{ display:flex; align-items:center; gap:14px; }
  .tb-fresh a{ color:var(--tb-accent); }
  .tb-pair{ display:flex; align-items:center; gap:8px; font-size:13.5px; color:var(--tb-muted); }
  .tb-pair select{ font:inherit; color:var(--tb-ink); background:var(--tb-well); border:1px solid var(--tb-line); border-radius:8px; padding:4px 8px; min-width:0; max-width:100%; }
  .tb-limit{ font-size:12.5px; line-height:1.4; color:var(--tb-muted); margin-top:6px; }
  /* TRADE-OWNRATE1 (owner 2026-12-10): a folded Advanced line; open, one field: your worst rate */
  .tb-adv{ font-size:13.5px; color:var(--tb-muted); }
  .tb-adv summary{ cursor:pointer; padding:4px 0; width:max-content; }
  .tb-adv-body{ display:flex; flex-direction:column; gap:6px; padding:6px 0 2px; }
  .tb-adv-row{ display:flex; align-items:center; flex-wrap:wrap; gap:6px; color:var(--tb-ink); }
  .tb-adv-row input{ font:15px/1.3 ui-monospace,Menlo,Consolas,monospace; color:var(--tb-ink); background:var(--tb-well); border:1px solid var(--tb-line); border-radius:8px; padding:6px 8px; width:9em; min-width:0; }
  .tb-adv-note{ font-size:12.5px; line-height:1.4; margin:0; }
  /* HANDSHAKE1 (owner 2026-12-11): the Handshake game skin (katomia-handshake.js, only with ?play=handshake).
     Colours come from the page's own tokens, so light and dark follow the page. */
  .hs-head{ display:flex; flex-direction:column; gap:4px; margin:0 0 12px; }
  .hs-kicker{ font-size:12px; letter-spacing:.06em; text-transform:uppercase; color:var(--tb-muted); margin:0; }
  .hs-title{ font-size:28px; line-height:1.1; margin:0; }
  .hs-lede{ font-size:14.5px; line-height:1.45; color:var(--tb-muted); margin:0; }
  body.hs .tb-flip, body.hs .tb-kicker{ display:none; }   /* the pill names the market; the game's heading leads */
  .hs-seg{ display:grid; grid-template-columns:1fr 1fr; border:1px solid var(--tb-line); border-radius:12px; overflow:hidden; }
  .hs-seg button{ border:0; background:var(--tb-card); color:var(--tb-ink); font:inherit; font-weight:700; padding:10px; min-height:44px; cursor:pointer; }
  .hs-seg button[aria-pressed="true"]{ background:var(--tb-accent-soft); color:var(--tb-accent); }
  .hs-seg button:disabled{ cursor:default; }
  .hs-chips{ display:flex; flex-wrap:wrap; gap:6px; margin-top:8px; }
  .hs-chips button{ border:1px solid var(--tb-line); background:var(--tb-card); color:var(--tb-ink); border-radius:999px; padding:4px 12px; font:inherit; font-size:13px; font-weight:600; min-height:34px; cursor:pointer; }
  .hs-seats{ display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:8px; }
  .hs-seat{ border:1.5px dashed var(--tb-line); border-radius:12px; padding:8px 10px; display:flex; flex-direction:column; gap:2px; min-width:0; }
  .hs-seat-nm{ font-weight:700; overflow-wrap:anywhere; }
  .hs-lamp{ font-size:12px; letter-spacing:.04em; text-transform:uppercase; color:var(--tb-muted); }
  .hs-seat.signed{ border-style:solid; border-color:var(--tb-good); background:var(--tb-good-soft); }
  .hs-seat.signed .hs-lamp{ color:var(--tb-good); }
  .hs-seat.signed .hs-lamp::before{ content:"✓ "; }
  .hs-seats.failed .hs-seat{ opacity:.7; }
  .hs-card{ border:1px solid var(--tb-line); border-radius:12px; padding:12px; display:flex; flex-direction:column; gap:8px; }
  .hs-card-h{ font-size:11.5px; letter-spacing:.07em; text-transform:uppercase; color:var(--tb-muted); }
  .hs-stamps{ display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:8px 4px; }
  .hs-stamp{ display:flex; flex-direction:column; align-items:center; gap:4px; text-align:center; font-size:11.5px; line-height:1.25; color:var(--tb-muted); }
  .hs-stamp i{ width:48px; height:48px; border-radius:50%; border:2px dashed var(--tb-line); display:grid; place-items:center; font-style:normal; font-weight:800; font-size:14px; color:var(--tb-line); }
  .hs-stamp.on{ color:var(--tb-ink); }
  .hs-stamp.on i{ border:2.5px solid var(--tb-accent); color:var(--tb-accent); transform:rotate(-8deg); }
  .hs-stamp.new i{ animation:hs-pop .6s ease-out; }
  @keyframes hs-pop{ 0%{ transform:scale(.6) rotate(-8deg); } 70%{ transform:scale(1.15) rotate(-8deg); } 100%{ transform:scale(1) rotate(-8deg); } }
  .hs-card-n, .hs-card-note{ margin:0; font-size:12.5px; color:var(--tb-muted); }
  /* NOONBELL1 (owner 2026-12-11; KIX klab-2 #6655): The Noon Bell skin (katomia-bell.js, only with ?play=bell). Its own
     ticket card replaces the page's amount legs; the page's button shows only when there is something to sign. */
  body.bell .tb-leg, body.bell #tbFlip, body.bell .tb-rate, body.bell .tb-other, body.bell .tb-pair, body.bell .tb-note{ display:none; }
  body.bell.bell-wait #tbCta, body.bell.bell-wait #tbHint, body.bell .tb-adv{ display:none; }
  .nb-head{ display:flex; flex-direction:column; gap:4px; margin:0 0 12px; }
  .nb-kicker{ margin:0; font-size:12.5px; color:var(--tb-muted); }
  .nb-title{ margin:0; font-size:26px; }
  .nb-lede{ margin:0; font-size:14.5px; }
  .nb-bell{ display:flex; align-items:center; gap:12px; border:1px solid var(--tb-line); border-radius:12px; padding:10px 12px; background:var(--tb-well); margin:0 0 12px; }
  .nb-ico{ font-size:34px; line-height:1; }
  .nb-count{ display:flex; flex-direction:column; min-width:0; }
  .nb-eyebrow{ font-size:12px; text-transform:uppercase; letter-spacing:.05em; color:var(--tb-muted); }
  .nb-clock{ font-size:32px; font-weight:800; font-variant-numeric:tabular-nums; line-height:1.1; }
  .nb-small{ font-size:12.5px; color:var(--tb-muted); }
  .nb-card{ display:flex; flex-direction:column; gap:10px; margin:0 0 12px; }
  .nb-h{ margin:0; font-size:17px; }
  .nb-seg{ display:grid; grid-template-columns:1fr 1fr; gap:6px; }
  .nb-chips{ display:grid; grid-template-columns:repeat(3,1fr); gap:6px; }
  .nb-seg button, .nb-chips button{ min-height:42px; border:1.5px solid var(--tb-line); border-radius:10px; background:transparent; color:inherit; font:inherit; font-weight:700; cursor:pointer; }
  .nb-seg button[aria-pressed="true"], .nb-chips button[aria-pressed="true"]{ background:var(--tb-ink); border-color:var(--tb-ink); color:var(--tb-bg, #fff); }
  .nb-lim{ display:flex; align-items:baseline; flex-wrap:wrap; gap:4px 8px; font-size:14px; }
  .nb-lim b{ font-size:24px; font-variant-numeric:tabular-nums; }
  #nbLimit{ width:100%; min-height:32px; margin:0; }
  .nb-ends{ display:flex; justify-content:space-between; font-size:12px; color:var(--tb-muted); font-variant-numeric:tabular-nums; }
  .nb-sentence{ margin:0; font-weight:600; }
  .nb-odds, .nb-note{ margin:0; font-size:13.5px; color:var(--tb-muted); }
  .nb-acts{ display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
  .nb-pin{ flex:1 1 180px; min-height:46px; border:0; border-radius:12px; background:var(--tb-ink); color:var(--tb-bg, #fff); font:inherit; font-weight:700; cursor:pointer; }
  .nb-pin:disabled{ opacity:.45; cursor:default; }
  .nb-down{ min-height:40px; border:1.5px solid var(--tb-line); border-radius:10px; background:transparent; color:inherit; font:inherit; cursor:pointer; padding:0 14px; }
  body.bell-call .nb-note{ color:var(--tb-ink); font-weight:600; }
  /* HAGGLE1 (owner 2026-12-11): the Haggle game skin (katomia-haggle.js, only with ?play=haggle). The lot is fixed and
     the skin carries the offer, so the give/get boxes, ⇅, Advanced and the rate line step aside. Page tokens only. */
  body.hg .tb-kicker, body.hg .tb-flip, body.hg .tb-leg, body.hg .tb-adv, body.hg .tb-rate, body.hg .tb-top{ display:none; }
  .hg-tag-price{ font-size:15px; color:var(--tb-ink); }
  /* HAGGLE7: their current ask, under the price tag that stays put; "Settle at" answers; Walk away as a plain link */
  .hg-ask{ font-size:15px; font-weight:700; color:var(--tb-accent); }
  body.hg .tb-other{ display:none; }
  .hg-quick{ display:flex; flex-direction:column; gap:6px; }
  .hg-q{ display:flex; flex-direction:column; align-items:center; gap:1px; }
  .hg-q-why{ font-weight:500; font-size:12.5px; color:var(--tb-muted); }
  .hg-own{ margin-top:6px; }
  /* HAGGLE9: the slider's distance from their ask, and presets that only move the slider: both muted */
  .hg-pct{ margin:-2px 0 0; text-align:center; font-size:13px; color:var(--tb-muted); }
  /* HAGGLE-NFT5: not enough to pay is its own red line; the page's
     fill-now note does not apply to a haggle */
  .hg-short{ margin:0; text-align:center; font-size:14px; font-weight:600; color:var(--tb-bad); background:var(--tb-bad-soft); border-radius:10px; padding:8px 10px; }
  body.hg .tb-note{ display:none; }

  .hg-presets{ display:flex; flex-wrap:wrap; justify-content:center; gap:8px; }
  .hg-preset{ border:1px solid var(--tb-line); background:transparent; color:var(--tb-muted); border-radius:999px; padding:6px 12px; min-height:34px; font:inherit; font-size:13px; cursor:pointer; }
  .hg-preset:disabled{ cursor:default; opacity:.5; }
  /* HAGGLE-NFT1: the lots on offer, the picture of the one you haggle over, a typed price, and the association note */
  body.hg .tb-pair{ display:none; }
  .hg-lots{ display:flex; gap:8px; overflow-x:auto; padding-bottom:4px; }
  .hg-lot{ flex:none; display:flex; flex-direction:column; align-items:center; gap:2px; border:1px solid var(--tb-line); background:var(--tb-card); color:var(--tb-ink); border-radius:12px; padding:6px 8px; font:inherit; font-size:12.5px; cursor:pointer; min-width:72px; }
  .hg-lot.on{ border-color:var(--tb-accent); box-shadow:0 0 0 2px var(--tb-accent-soft); }
  .hg-lot img{ width:56px; height:56px; border-radius:8px; }
  .hg-lot-n{ font-weight:700; }
  .hg-lot-p{ color:var(--tb-muted); }
  .hg-lots-none{ margin:0; font-size:13px; color:var(--tb-muted); }
  .hg-pic{ align-self:center; width:min(220px,60vw); height:auto; border-radius:14px; margin:4px 0 6px; }
  .hg-assoc{ margin:0; font-size:13.5px; border:1px solid var(--tb-line); border-left:4px solid var(--tb-accent); border-radius:10px; padding:8px 10px; color:var(--tb-ink); background:var(--tb-well); }
  .hg-typed{ display:flex; gap:8px; justify-content:center; }
  .hg-typed input{ width:9em; font:inherit; padding:6px 8px; border:1px solid var(--tb-line); border-radius:8px; background:var(--tb-card); color:var(--tb-ink); }
  .hg-link{ align-self:center; background:none; border:0; padding:8px 12px; min-height:40px; font:inherit; font-size:14px; color:var(--tb-muted); text-decoration:underline; cursor:pointer; }
  .hg-link:disabled{ cursor:default; opacity:.5; }
  .hg-box{ display:flex; flex-direction:column; gap:10px; }
  .hg-keeper{ display:flex; align-items:center; justify-content:space-between; gap:8px; }
  .hg-kname{ font-weight:700; overflow-wrap:anywhere; min-width:0; }
  .hg-pips{ display:flex; gap:5px; flex:none; }
  .hg-pips i{ width:12px; height:12px; border-radius:50%; border:2px solid var(--tb-accent); display:block; }
  .hg-pips i.on{ background:var(--tb-accent); }
  .hg-tag{ border:1px dashed var(--tb-line); border-radius:12px; padding:10px 12px; display:flex; flex-direction:column; gap:2px; background:var(--tb-well); }
  .hg-tag-h, .hg-lab{ font-size:11.5px; letter-spacing:.07em; text-transform:uppercase; color:var(--tb-muted); }
  .hg-tag-big{ font:600 20px/1.25 ui-monospace,Menlo,Consolas,monospace; color:var(--tb-ink); overflow-wrap:anywhere; }
  .hg-log{ display:flex; flex-direction:column; gap:6px; }
  .hg-line{ display:flex; }
  .hg-line.you{ justify-content:flex-end; }
  .hg-bub{ max-width:85%; border-radius:12px; padding:6px 10px; font-size:14px; background:var(--tb-well); color:var(--tb-ink); border:1px solid var(--tb-line); overflow-wrap:anywhere; }
  .hg-line.you .hg-bub{ background:var(--tb-accent-soft); color:var(--tb-accent); border-color:var(--tb-accent-soft); }
  .hg-pad{ display:flex; flex-direction:column; gap:6px; border-top:1px dashed var(--tb-line); padding-top:10px; }
  #hgOffer{ width:100%; accent-color:var(--tb-accent); }
  .hg-ends{ display:flex; justify-content:space-between; align-items:flex-start; gap:8px; font-size:12px; color:var(--tb-muted); }
  .hg-ends > span:last-child{ display:flex; flex-direction:column; align-items:flex-end; text-align:right; }
  .hg-ends b{ font-weight:600; }
  .hg-acts{ display:flex; flex-wrap:wrap; gap:6px; }
  .hg-btn{ flex:1 1 auto; border:1px solid var(--tb-line); background:var(--tb-card); color:var(--tb-ink); border-radius:10px; padding:9px 12px; font:inherit; font-weight:700; min-height:42px; cursor:pointer; }
  .hg-btn.ghost{ background:transparent; color:var(--tb-muted); }
  .hg-btn:disabled{ cursor:default; opacity:.5; }
  .tb-wrap [hidden]{ display:none !important; }   /* scoped: the shared header and profile modal keep their own rules */
  @media (prefers-reduced-motion: reduce){ .tb-page *{ transition:none !important; animation:none !important; } }
</style>
</head>
<body class="tb-page">
<?php
  define('KATOMIA_PAGE', 'trade');   // MENU-SPEC1: header.php shapes the ☰ by page (not a circle page: no seat here)
  require __DIR__ . '/header.php';
  require __DIR__ . '/profile-modal.php';
?>

<!-- TRADE-NAV1: the same pill as inside a circle (katomia-trade.js renderPill fills it; katomia-switcher.js opens it) -->
<div id="boardAudience" class="kaud" hidden></div>

<div class="tb-wrap">
  <p class="tb-kicker" id="tbCircle"></p>

  <div class="tb-card" id="tradeBox">
    <div class="tb-top">
      <h1 id="tbTitle">Trade</h1>
      <!-- TRADE-NAV2 (owner 2026-12-10): no network badge here; the pill at the top names the network -->
    </div>

    <!-- every message lands here: never an alert(), never a toast over a control -->
    <div class="tb-status" id="tbStatus" role="status" aria-live="polite" hidden></div>

    <div id="tbForm" hidden>
      <div style="display:flex;flex-direction:column;gap:10px">
        <div class="tb-pair" id="tbPairRow" hidden>
          <label for="tbPair">Pair</label>
          <select id="tbPair"></select>
        </div>

        <div class="tb-leg">
          <label for="tbPayAmt">You give</label>
          <div class="tb-row">
            <input class="tb-amt" id="tbPayAmt" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" aria-describedby="tbPayId">
            <span class="tb-asset" id="tbPayAsset"></span>
          </div>
          <span class="tb-id" id="tbPayId"></span>
        </div>

        <button class="tb-flip" id="tbFlip" type="button" aria-label="Swap what you give and what you get">⇅</button>

        <div class="tb-leg">
          <!-- AT-LEAST1 (owner 2026-12-09: "about" reads like slippage): the amount is the order's own minimum, a hard
               line it can only beat, never "about" -->
          <span class="tb-lab">You get, at least</span>
          <div class="tb-row">
            <span class="tb-amt" id="tbGetAmt" aria-live="polite">–</span>
            <span class="tb-asset" id="tbGetAsset"></span>
          </div>
          <span class="tb-id" id="tbGetId"></span>
          <!-- TRADE-BOX1 R2a: that minimum as a rate, in the order's own terms (owner, Monty B140) -->
          <span class="tb-limit" id="tbLimit" hidden></span>
        </div>

        <!-- TRADE-OWNRATE1 (owner 2026-12-10, B174 9:42; KIX klab-2 #7540): your own worst rate. Folded, or left empty,
             the box works exactly as without it. The order stays fill or kill: nothing ever waits on the book. -->
        <details class="tb-adv" id="tbAdv">
          <summary>Advanced</summary>
          <div class="tb-adv-body">
            <label for="tbAdvRate">Your worst rate</label>
            <div class="tb-adv-row">1 <span id="tbAdvPay"></span> = <input id="tbAdvRate" type="text" inputmode="decimal" autocomplete="off" spellcheck="false"> <span id="tbAdvGet"></span></div>
            <p class="tb-adv-note" id="tbAdvNote"></p>
          </div>
        </details>

        <div class="tb-rate">
          <b id="tbRate"></b>
          <span id="tbFrom"></span>
          <span id="tbRateInv"></span>
        </div>

        <div class="tb-other" id="tbOtherRow" hidden>
          <span class="tb-lab">Other side</span>
          <div id="tbOther"></div>
        </div>

        <div class="tb-note" id="tbNote" hidden></div>

        <!-- the account that would trade: shown once a wallet is connected -->
        <div class="tb-acct" id="tbAcctRow" hidden>
          <label for="tbAcct">From</label>
          <select id="tbAcct"></select>
          <span id="tbBal"></span>
        </div>

        <!-- one button; its label is the next step. Nothing joins the circle until it is pressed. -->
        <button class="tb-cta" id="tbCta" type="button" disabled aria-describedby="tbHint">Trade now</button>
        <p class="tb-soon" id="tbHint" aria-live="polite"></p>

        <!-- the outcome of the last trade, in words, and its receipt from the transaction itself.
             RESULT-CARD1 (owner 2026-12-09): once there is a receipt, the outcome is the card's header ("✓ Settled")
             and the details sit under it, as the signing modal does; the separate banner is for outcomes with none. -->
        <div class="tb-said" id="tbSaid" role="status" aria-live="polite" hidden></div>
        <!-- RECEIPT-PERTX1 (owner 2026-12-10, B174 "one receipt per transaction … a card, you can X close them"):
             this is the card for the first transaction; a trade that settles in more takes a copy of it per
             transaction (katomia-trade.js renderReceipt), each filled through its data-rc names -->
        <div class="tb-result" id="tbReceipt" hidden>
        <div class="tb-rc-head" id="tbRcHead" data-rc="head" role="status" aria-live="polite"></div>
        <button class="tb-rc-x" type="button" data-rc="x" aria-label="Close this receipt" title="Close">×</button>
        <dl class="tb-receipt">
          <dt>You gave</dt><dd id="tbRcGave" data-rc="gave"></dd>
          <dt>You got</dt><dd id="tbRcGot" data-rc="got"></dd>
          <!-- NET-RATE1: the rate the trade got, and how it compares with the quote -->
          <dt id="tbRcRateT" data-rc="rateT" hidden>Net rate</dt><dd id="tbRcRate" data-rc="rate" hidden></dd>
          <dt>With</dt><dd class="tb-id" id="tbRcWith" data-rc="with"></dd>
          <!-- KEA-ORDERS1: the published deal the other side signs under, when there is one -->
          <dt id="tbRcDealT" data-rc="dealT" hidden>Their deal</dt><dd class="tb-id" id="tbRcDeal" data-rc="deal" hidden></dd>
          <!-- "See receipt <txid>": the id opens its kpay.uk receipt, with HashScan beside it (owner, B160 and 9 Dec:
               "see receipt [txid] … link both kpay and hashscan") -->
          <!-- TX-TIMING1: "Consensus reached in 1.2 s", from the pool's submit to the network's receipt -->
          <dd class="tb-rc-tx" id="tbRcTime" data-rc="time" hidden></dd>
          <!-- RECEIPT-ROW1: "Receipt: KPay", and the transaction id under it, linked to HashScan -->
          <dt id="tbRcKpayT" data-rc="kpayT" hidden>Receipt</dt><dd id="tbRcKpay" data-rc="kpay" hidden></dd>
          <dd class="tb-rc-tx" id="tbRcTx" data-rc="tx" hidden></dd>
        </dl>
        </div>

        <!-- VIS-ORDERS1 (owner 2026-12-09, B165 "I can't even see where my order is"): any order from the connected
             wallet's accounts still resting on this book, each linking to the full order book to cancel it -->
        <div class="tb-mine" id="tbMine" hidden>
          <div class="tb-mine-h" id="tbMineH">Your open orders on this book</div>
          <ul class="tb-mine-list" id="tbMineList"></ul>
        </div>
      </div>
    </div>

    <div class="tb-links">
      <a id="tbBook" href="/markets">All markets</a>   <!-- becomes this circle's order book once the circle is known -->
    </div>
  </div>

  <!-- DECLUTTER1: when the book was read and the circle's last trade (anyone's, not yours): nerd mode only -->
  <p class="tb-fresh nerd-only"><span id="tbFresh"></span> <a id="tbLastTx" href="#" target="_blank" rel="noopener" hidden>see it on HashScan</a></p>

  <!-- owner 2026-12-09: 👍 and 💬 are enough here, no 👎; FEEDBACK-LEAD1: and a few words to say what they are for -->
  <div class="tb-fb">
    <span class="tb-fb-lead">How did we do?</span>
    <div data-kfb="trade-page" data-kfb-scope="page" data-kfb-label="Simple trade view" data-kfb-down="off" class="kfb-item"></div>
  </div>
  <?php /* TRADE-BUILD1 (owner's B177, 11 Dec 2026: "a version number somewhere on the screen so for testing you can see
     what I'm working with … down the bottom"): the build this page came from, read from the file the deploy writes */ ?>
  <p class="tb-build" id="tbBuild"></p>
</div>
<script>
  fetch((window.KBASE || "") + "/build-info.json?_=" + Date.now(), { cache: "no-store" })
    .then(r => r.ok ? r.json() : Promise.reject(new Error(String(r.status))))
    .then(b => { const e = document.getElementById("tbBuild"); if(e) e.textContent = "build " + (b.source_sha || "?") + " · " + String(b.built || "").replace("T", " ").replace("Z", " UTC") })
    .catch(() => { const e = document.getElementById("tbBuild"); if(e) e.textContent = "build: unbundled (dev / lab)" })
</script>

<script><?php require_once('config.php'); ?>
  window.CONFIG = {
    HAPI_BASE: "<?= htmlspecialchars($hapi_base, ENT_QUOTES, 'UTF-8') ?>"
  }
</script>

<script src="/vendor/kpay/kpool_widget/qrcode.min.js"></script>
<script src="<?= kasset('katomia-core.js') ?>"></script>
<script src="<?= kasset('katomia-helpers.js') ?>"></script>
<script src="<?= kasset('kemoji.js') ?>"></script>
<script src="<?= kasset('katomia-profile.js') ?>"></script>
<script src="<?= kasset('katomia-auth.js') ?>"></script>
<script src="<?= kasset('katomia-kdiag-lite.js') ?>"></script>   <!-- WC-STACK1 A: the wallet bundle's events reach /diag here too (KIX #5288) -->
<!-- WalletConnect (window.WC), as circles.php loads it: needed before katomia-trade.js runs -->
<?php require_once($_SERVER['DOCUMENT_ROOT'] . "/vendor/walletconnect/kwcScriptTag.php"); ?>
<script src="<?= kasset('katomia-trade.js') ?>"></script>   <!-- TRADE-BOX1: looks over HTTP; the socket opens only at "Trade now" -->
<script src="<?= kasset('katomia-switcher.js') ?>"></script>   <!-- TRADE-NAV1: the pill drops down your tables, as inside a circle -->
<script src="<?= kasset('katomia-handshake.js') ?>"></script>   <!-- HANDSHAKE1: the game skin; does nothing without ?play=handshake -->
<script src="<?= kasset('katomia-haggle.js') ?>"></script>   <!-- HAGGLE1: the game skin; does nothing without ?play=haggle -->
<script src="<?= kasset('katomia-bell.js') ?>"></script>   <!-- NOONBELL1: the game skin; does nothing without ?play=bell -->
<!-- FEEDBACK-HARMONY1 (owner 2026-12-09): the feedback box set as the newer sites set it (KARDS, kpayuk
     cards-static/src/fb/kards-feedback.js, the widget's FEEDBACK-NORM1 switches): basic (text only, so no
     Advanced/session, no screenshot, no diagnostics; page context still rides along), the four chips
     question / problem / idea / comment ("default"), and the whole screen on a phone. The wallet line is
     unchanged. Only this page; the other Katomia pages keep their settings. -->
<script src="<?= htmlspecialchars($hapi_widget_src, ENT_QUOTES, 'UTF-8') ?>"
        data-product="katomia"
        data-mode="basic"
        data-screenshot="0"
        data-kinds="default"
        data-fullscreen="phone"></script>
<script src="<?= kasset('kfeedbits.js') ?>"></script>
</body>
</html>
