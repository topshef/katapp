<?php
require_once __DIR__ . '/kasset.php';
require_once __DIR__ . '/site-config.php';
// learn.php — ENTRY-LEARN1 (user 2026-07-30): the explainer + FAQ page.
//
// "What is a circle?" needed somewhere to point. This is that page, and it also
// carries the pitch: what peer-to-peer multi-party exchange is, why Katomia exists,
// what the areas on the board are called and how they interact, then an FAQ.
//
// TWO THINGS TO KEEP TRUE AS THIS GROWS:
//  1. The concepts are PRESENTATION-INDEPENDENT. The user was explicit: "the concepts
//     carried regardless of whether you're in a circle or a grid mode ... we can
//     substitute in boardroom or whatever". So every user-facing name for the space
//     comes from katomiaTerms() and the copy talks about the space, the areas and the
//     flow — never about a particular skin's geometry as if it were the concept.
//  2. Anything not yet decided says TBC, out loud. The user asked for that directly
//     ("Many items might be tbc as we develop the app"), and a confident invented
//     answer on a page like this is worse than an honest gap.
//
// SOURCES: the pitch deck (katomia.com/h26), and the canonical hbarlive-backend docs
// katomia-readme.md + katomia-FAQ.md — those two are the authority for the narrative,
// the swap-mode/lock mechanics, external signing, RWA-as-tokenised-commitment, and the
// "not a marketplace" line. Reconcile against them before rewriting answers here.
//
// Later (user, same day, explicitly deferred): a short video walking through the
// layouts, and a first-run in-game coach pointing at each area on the real board.
// Both tracked on ENTRY-LEARN1 — this page is the text version that comes first.
$T = katomiaTerms();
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
<!-- DARK-PAGES1 (owner 2026-11-10): this page has its own dark mode — katomia-dark.css here, and the
     generated block after this page's own style block (build/dark-css.mjs). Declaring it stops Chrome repainting the page. -->
<meta name="color-scheme" content="light dark">
<link rel="stylesheet" href="<?= kasset('katomia-dark.css') ?>">
<?= kicon() ?>
<title><?= htmlspecialchars($brand, ENT_QUOTES, 'UTF-8') ?> — what is a <?= htmlspecialchars($T['one'], ENT_QUOTES, 'UTF-8') ?>?</title>
<style>
  body{ background:#f7f9fc; color:#2b3038; }
  .learn{ max-width: 720px; margin: 26px auto 60px; padding: 0 18px; line-height: 1.62; }
  .learn h1{ font-size: 27px; margin: 0 0 6px; letter-spacing:-.3px; }
  .learn .lede{ font-size: 16.5px; color:#525b68; margin: 0 0 8px; }
  .learn h2{ font-size: 20px; margin: 38px 0 10px; letter-spacing:-.2px; scroll-margin-top: 18px; }
  .learn h3{ font-size: 15.5px; margin: 22px 0 4px; }
  .learn p{ margin: 0 0 13px; }
  .learn a{ color:#2f6fed; }
  .learn ul{ margin: 0 0 13px; padding-left: 20px; }
  .learn li{ margin-bottom: 6px; }
  .muted{ color:#6b7482; }
  .small{ font-size: 13.5px; }

  /* Table of contents — the "what is a circle?" link lands at the top of the page,
     so the reader can see the shape of the whole thing before diving in. */
  .toc{ background:#fff; border:1px solid #e3e7ee; border-radius:12px; padding:14px 18px; margin: 22px 0 6px; }
  .toc ol{ margin:0; padding-left: 20px; }
  .toc li{ margin: 3px 0; }

  section{ scroll-margin-top: 14px; }
  .card{ background:#fff; border:1px solid #e3e7ee; border-radius:12px; padding: 16px 18px; margin: 14px 0; }
  .card h3{ margin-top: 0; }
  .tbc{ display:inline-block; padding:1px 7px; border-radius:999px; background:#fff4e0; color:#8a5a12;
        font-size:11.5px; font-weight:600; vertical-align:middle; margin-left:6px; }
  .term{ font-weight:600; }
  .pull{ margin: 14px 0 0; padding-left: 13px; border-left: 3px solid #b9c8e6;
         font-size: 15px; font-style: italic; color:#3a5680; }

  /* Zone diagram — deliberately schematic, not a screenshot of one skin: the areas
     are the concept, the ring geometry is just today's clearest way to draw them. */
  .zonefig{ background:#fff; border:1px solid #e3e7ee; border-radius:12px; padding:14px; margin:16px 0; }
  .zonefig svg{ display:block; width:100%; height:auto; max-width:520px; margin:0 auto; }
  .zonefig figcaption{ font-size:13px; color:#6b7482; text-align:center; margin-top:8px; }

  .faq details{ background:#fff; border:1px solid #e3e7ee; border-radius:10px; padding: 11px 14px; margin-bottom: 9px; }
  .faq summary{ cursor:pointer; font-weight:600; font-size:15px; }
  .faq details[open] summary{ margin-bottom: 8px; }
  .faq p:last-child{ margin-bottom: 0; }

  /* CTA */
  .cta{ margin-top: 42px; padding-top: 22px; border-top:1px solid #e3e7ee;
        display:flex; gap:12px; flex-wrap:wrap; align-items:center; }
  .cta .kbtn{ text-decoration:none; }
  .cta-note{ font-size:13px; color:#6b7482; width:100%; margin: 0 0 4px; }

  /* ── kfeedbits (ENTRY-VARIANTS1) ──────────────────────────────────────────
     User's rule: per-ITEM controls in nerd mode, and in normal mode "just to the
     bottom of the page or larger per section". So section-scope bits are always on
     and read as a proper prompt; item-scope bits are compact and nerd-only. */
  .kfb{ display:flex; align-items:center; gap:6px; flex-wrap:wrap; }
  .kfb-btn{ border:1px solid #dde3ec; background:#fff; border-radius:999px; cursor:pointer;
            line-height:1; padding:4px 9px; font-size:13px; }
  .kfb-btn:hover{ border-color:#2f6fed; }
  .kfb-btn.on{ border-color:#2f6fed; background:#eaf1fe; }
  .kfb-btn:disabled{ opacity:.5; cursor:default; }
  .kfb-msg{ font-size:12.5px; color:#2f6fed; }
  .kfb-msg-warn{ color:#b4690e; }
  .kfb-lead{ font-size:13px; color:#6b7482; margin-right:2px; }
  .kfb-section{ margin: 14px 0 2px; padding: 9px 12px; background:#fff;
                border:1px dashed #dde3ec; border-radius:10px; }
  /* per-item: nerd mode only, and quiet enough not to fight the prose */
  .kfb-item{ display:none; margin-top:7px; }
  body.nerd .kfb-item{ display:flex; }
  .kfb-item .kfb-btn{ padding:2px 7px; font-size:12px; }
  .kfb-inline{ float:right; margin-left:10px; }
  .nerdnote{ display:none; font-size:12.5px; color:#6b7482; margin: 6px 0 0; }
  body.nerd .nerdnote{ display:block; }
</style>
<!-- DARK-PAGES1 generated by build/dark-css.mjs from the <style> above — do not edit; re-run it -->
<style>
@media (prefers-color-scheme: dark){
body{ background-color: rgb(24, 26, 28); color: rgb(197, 204, 214); }
.learn .lede{ color: rgb(175, 185, 200); }
.learn a{ color: rgb(114, 169, 255); }
.muted{ color: rgb(164, 174, 189); }
.toc{ background-color: rgb(30, 30, 30); border-top-color: rgb(56, 59, 65); border-right-color: rgb(56, 59, 65); border-bottom-color: rgb(56, 59, 65); border-left-color: rgb(56, 59, 65); }
.card{ background-color: rgb(30, 30, 30); border-top-color: rgb(56, 59, 65); border-right-color: rgb(56, 59, 65); border-bottom-color: rgb(56, 59, 65); border-left-color: rgb(56, 59, 65); }
.tbc{ background-color: rgb(31, 22, 6); color: rgb(221, 168, 104); }
.pull{ border-left-color: rgb(42, 52, 73); color: rgb(156, 188, 236); }
.zonefig{ background-color: rgb(30, 30, 30); border-top-color: rgb(56, 59, 65); border-right-color: rgb(56, 59, 65); border-bottom-color: rgb(56, 59, 65); border-left-color: rgb(56, 59, 65); }
.zonefig figcaption{ color: rgb(164, 174, 189); }
.faq details{ background-color: rgb(30, 30, 30); border-top-color: rgb(56, 59, 65); border-right-color: rgb(56, 59, 65); border-bottom-color: rgb(56, 59, 65); border-left-color: rgb(56, 59, 65); }
.cta{ border-top-color: rgb(56, 59, 65); }
.cta-note{ color: rgb(164, 174, 189); }
.kfb-btn{ border-top-color: rgb(54, 59, 66); border-right-color: rgb(54, 59, 66); border-bottom-color: rgb(54, 59, 66); border-left-color: rgb(54, 59, 66); background-color: rgb(30, 30, 30); }
.kfb-btn.on{ background-color: rgb(16, 21, 30); }
.kfb-msg{ color: rgb(114, 169, 255); }
.kfb-msg-warn{ color: rgb(229, 150, 74); }
.kfb-lead{ color: rgb(164, 174, 189); }
.kfb-section{ background-color: rgb(30, 30, 30); border-top-color: rgb(54, 59, 66); border-right-color: rgb(54, 59, 66); border-bottom-color: rgb(54, 59, 66); border-left-color: rgb(54, 59, 66); }
.nerdnote{ color: rgb(164, 174, 189); }
}
</style>
<!-- /DARK-PAGES1 generated -->
</head>
<body>
<?php
  require __DIR__ . '/header.php';
  require __DIR__ . '/profile-modal.php';
?>

<div class="learn">

  <h1 id="what-is-it">What is a <?= htmlspecialchars($T['one'], ENT_QUOTES, 'UTF-8') ?>?</h1>
  <p class="lede">Several people swapping directly with each other.</p>

  <!-- FEWER-WORDS1 (owner 2026-12-24, KIX klab-2 #8003): "People are not going to read the text. They're just going to
       look at pictures and they're going to click through", and explaining atomic swaps to a Web3 crowd is patronising.
       This page was about 2,000 words; the long version is in git before this commit. Keep it short: what someone needs
       in order to act, one or two lines an answer. -->
  <section id="p2p">
    <p>You have apples and want a chair. The person with the chair doesn't want apples. A third person closes the
       loop.</p>
    <div data-kfb="sec-p2p" data-kfb-scope="section" data-kfb-target="#p2p" data-kfb-label="Learn section: Why this exists" class="kfb-section"></div>
  </section>

  <!-- ═══ AREAS ═══ -->
  <section id="areas">
    <h2>Your side of the table</h2>

    <figure class="zonefig">
      <svg viewBox="0 0 520 300" role="img" aria-label="Diagram: the store is the outer band, the counter is the dashed band at its inner edge, the basket sits inside that, and the shared table is in the centre.">
        <defs>
          <linearGradient id="lgStore" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#f4f7fc"/><stop offset="100%" stop-color="#e9eef7"/>
          </linearGradient>
        </defs>
        <!-- your space: outer store band -->
        <rect x="14" y="14" width="492" height="272" rx="16" fill="url(#lgStore)" stroke="#d8e0ec"/>
        <text x="30" y="38" font-size="13" font-weight="600" fill="#4a5462">YOUR STORE — what you hold here</text>
        <g fill="#fff" stroke="#c6d0e0">
          <rect x="30" y="50" width="52" height="34" rx="6"/><rect x="90" y="50" width="52" height="34" rx="6"/>
          <rect x="150" y="50" width="52" height="34" rx="6"/><rect x="210" y="50" width="52" height="34" rx="6"/>
        </g>
        <!-- reserved / ghosted -->
        <rect x="270" y="50" width="52" height="34" rx="6" fill="#fff" stroke="#c6d0e0"
              stroke-dasharray="4 3" opacity=".55"/>
        <text x="330" y="72" font-size="11.5" fill="#8a5a12">← reserved (promised, ghosted)</text>

        <!-- counter band -->
        <rect x="30" y="104" width="460" height="30" rx="8" fill="#fffaf2" stroke="#e8c99a" stroke-dasharray="5 4"/>
        <text x="42" y="123" font-size="12.5" font-weight="600" fill="#8a5a12">THE COUNTER — deal-adjacent, about to move</text>

        <!-- basket -->
        <rect x="30" y="146" width="460" height="60" rx="10" fill="#fff" stroke="#b9c8e6"/>
        <text x="42" y="166" font-size="12.5" font-weight="600" fill="#3a5680">YOUR BASKET — what others have offered you</text>
        <g fill="#eaf1fe" stroke="#9fb8e8">
          <rect x="42" y="172" width="46" height="26" rx="5"/><rect x="96" y="172" width="46" height="26" rx="5"/>
          <rect x="150" y="172" width="46" height="26" rx="5"/>
        </g>
        <text x="212" y="190" font-size="11.5" fill="#6b7482">coloured by who put them there</text>

        <!-- table -->
        <ellipse cx="260" cy="248" rx="150" ry="30" fill="#f3f6fb" stroke="#c6d0e0"/>
        <text x="260" y="245" font-size="12.5" font-weight="600" fill="#4a5462" text-anchor="middle">THE TABLE — shared centre</text>
        <text x="260" y="261" font-size="11" fill="#6b7482" text-anchor="middle">lock ring · whole-deal progress</text>
      </svg>
      <figcaption>A sketch. Every view draws these four areas its own way.</figcaption>
    </figure>

    <ul>
      <li><span class="term">Your store</span>: what you hold here. Promised to nobody.</li>
      <li><span class="term">The counter</span>: things in a deal that's forming. Promised items go ghosted.</li>
      <li><span class="term">Your basket</span>: what others are offering you.</li>
      <li><span class="term">The table</span>: who has locked, and how close the deal is.</li>
    </ul>

    <p class="nerdnote">Nerd note: internally a
       <?= htmlspecialchars($T['one'], ENT_QUOTES, 'UTF-8') ?> is a <code>proposal</code>-mode game, and
       the display word comes from <code>site-config.json</code> → <code>terms.space</code>.</p>

    <div data-kfb="sec-areas" data-kfb-scope="section" data-kfb-target="#areas" data-kfb-label="Learn section: The areas" class="kfb-section"></div>
  </section>

  <!-- ═══ HOW ═══ -->
  <section id="how">
    <h2>How a deal happens</h2>
    <ol>
      <li><b>Join</b> with your Hedera account. Agents can too.</li>
      <li><b>Offer</b>: put something in someone's basket. They accept, reject or counter.</li>
      <li><b>Lock</b> when you're happy. If anything moves after that, the locks come off.</li>
      <li><b>Sign</b> in your own wallet. <?= htmlspecialchars($brand, ENT_QUOTES, 'UTF-8') ?> never holds your keys.</li>
      <li><b>Strike</b>: it goes to Hedera. If it fails, you're back to making offers.</li>
    </ol>

    <div class="card">
      <h3>Who has to lock?</h3>
      <!-- ENTRY-LEARN1 (feedback fbbc961b, 2026-08-17): readers took the three rules for a choice made while playing.
           Say it is set at creation, before the list. -->
      <p>Set when the <?= htmlspecialchars($T['one'], ENT_QUOTES, 'UTF-8') ?> is created, not while playing. One of:</p>
      <ul>
        <li><span class="term">Any connected cluster</span> (usual): any group whose swaps link up.</li>
        <li><span class="term">Active players</span>: everyone taking part.</li>
        <li><span class="term">All players</span>: everyone in the <?= htmlspecialchars($T['one'], ENT_QUOTES, 'UTF-8') ?>.</li>
      </ul>
      <div data-kfb="learn-lock" data-kfb-scope="item" data-kfb-label="Learn: locking and lock rules" class="kfb-item"></div>
    </div>

    <div class="card">
      <h3>Strike time</h3>
      <p>When the deal goes to Hedera: straight away, or after a set delay. What can still be done during the delay
         isn't settled. <span class="tbc">TBC</span></p>
      <div data-kfb="learn-strike" data-kfb-scope="item" data-kfb-label="Learn: strike time and delay" class="kfb-item"></div>
    </div>

    <div data-kfb="sec-how" data-kfb-scope="section" data-kfb-target="#how" data-kfb-label="Learn section: How a deal happens" class="kfb-section"></div>
  </section>

  <!-- ═══ FAQ ═══ -->
  <section id="faq" class="faq">
    <h2>FAQ</h2>
    <p class="small muted"><span class="tbc">TBC</span> means we haven't decided yet.</p>

    <details>
      <summary>Do I need a wallet to look around?</summary>
      <p>No, only to put something into a deal.</p>
      <div data-kfb="faq-wallet" data-kfb-scope="item" data-kfb-label="FAQ: do I need a wallet to look around" class="kfb-item"></div>
    </details>

    <details>
      <summary>Is my stuff held by anyone while a deal is forming?</summary>
      <p>No. It stays in your own account until the deal settles.</p>
      <div data-kfb="faq-custody" data-kfb-scope="item" data-kfb-label="FAQ: custody while a deal forms" class="kfb-item"></div>
    </details>

    <details>
      <summary>What if someone backs out?</summary>
      <p>The locks come off and you carry on negotiating.</p>
      <div data-kfb="faq-backout" data-kfb-scope="item" data-kfb-label="FAQ: someone backs out" class="kfb-item"></div>
    </details>

    <details>
      <summary>What if I've signed, but the assets aren't in my account at strike time?</summary>
      <p>The deal fails. Depending on the <?= htmlspecialchars($T['one'], ENT_QUOTES, 'UTF-8') ?>'s settings, reputation tools may pick that up. <span class="tbc">TBC</span></p>
      <div data-kfb="faq-missing-assets" data-kfb-scope="item" data-kfb-label="FAQ: assets missing at strike time" class="kfb-item"></div>
    </details>

    <details>
      <summary>What does it cost?</summary>
      <p>Hedera's network fees, which are small. Whether there's anything on top isn't decided. <span class="tbc">TBC</span></p>
      <div data-kfb="faq-cost" data-kfb-scope="item" data-kfb-label="FAQ: what does it cost" class="kfb-item"></div>
    </details>

    <details>
      <summary>Which wallets work?</summary>
      <p>Hedera wallets that support WalletConnect. There's no tested list yet. <span class="tbc">TBC</span></p>
      <div data-kfb="faq-wallets" data-kfb-scope="item" data-kfb-label="FAQ: which wallets" class="kfb-item"></div>
    </details>

    <details>
      <summary>Testnet or mainnet?</summary>
      <p>Testnet assets have no real value, so it's the place to learn. Mainnet is live value.</p>
      <div data-kfb="faq-networks" data-kfb-scope="item" data-kfb-label="FAQ: testnet vs mainnet" class="kfb-item"></div>
    </details>

    <details>
      <summary>What can I trade?</summary>
      <p>Whatever the <?= htmlspecialchars($T['one'], ENT_QUOTES, 'UTF-8') ?> allows: HBAR, tokens and NFTs. How creators choose is still settling. <span class="tbc">TBC</span></p>
      <div data-kfb="faq-assets" data-kfb-scope="item" data-kfb-label="FAQ: what can be traded" class="kfb-item"></div>
    </details>

    <details>
      <summary>Who can join a <?= htmlspecialchars($T['one'], ENT_QUOTES, 'UTF-8') ?>?</summary>
      <p>Depends how it was made: anyone, a list of accounts, or holders of something. Unlisted ones need the link; private ones need permission.</p>
      <div data-kfb="faq-join" data-kfb-scope="item" data-kfb-label="FAQ: who can join" class="kfb-item"></div>
    </details>

    <details>
      <summary>How many people can be in one?</summary>
      <p>No hard limit, but it gets crowded past about four on a phone. <span class="tbc">TBC</span></p>
      <div data-kfb="faq-size" data-kfb-scope="item" data-kfb-label="FAQ: how many people" class="kfb-item"></div>
    </details>

    <details>
      <summary>What about real-world things, like a house?</summary>
      <p>You swap a token that stands for a promise, such as "I will pay X by date Y". Keeping the promise happens in the world.</p>
      <div data-kfb="faq-rwa" data-kfb-scope="item" data-kfb-label="FAQ: real-world assets and commitments" class="kfb-item"></div>
    </details>

    <details>
      <summary>Is any of this legally binding?</summary>
      <p>Not by default. You can put a contract on top.</p>
      <div data-kfb="faq-legal" data-kfb-scope="item" data-kfb-label="FAQ: is it legally binding" class="kfb-item"></div>
    </details>

    <details>
      <summary>Is this a marketplace?</summary>
      <p>Not on its own. It's infrastructure for new kinds of markets.</p>
      <div data-kfb="faq-marketplace" data-kfb-scope="item" data-kfb-label="FAQ: is this a marketplace" class="kfb-item"></div>
    </details>

    <details>
      <summary>Is there a mobile app?</summary>
      <p>No, it runs in your phone's browser. A packaged app isn't ruled out. <span class="tbc">TBC</span></p>
      <div data-kfb="faq-mobile" data-kfb-scope="item" data-kfb-label="FAQ: mobile app" class="kfb-item"></div>
    </details>

    <details>
      <summary>Can an AI help me read a <?= htmlspecialchars($T['one'], ENT_QUOTES, 'UTF-8') ?>?</summary>
      <p>Yes: <a href="<?= $katomiaBase ?>/agents">connect the Katomia advisor</a> to Claude, ChatGPT or another AI app. It can look, but it can't act.</p>
      <div data-kfb="faq-advisor" data-kfb-scope="item" data-kfb-label="FAQ: the advisor" class="kfb-item"></div>
    </details>

    <!-- Side circles (KAT-BREAKOUT1 / KAT-SIDESCOPE1): nothing is ever auto-added or restored into a side circle (R3). -->
    <h3 id="faq-side">Side <?= htmlspecialchars($T['many'], ENT_QUOTES, 'UTF-8') ?></h3>

    <details>
      <summary>What is a side <?= htmlspecialchars($T['one'], ENT_QUOTES, 'UTF-8') ?>?</summary>
      <p>When a deal locks, it moves to its own small <?= htmlspecialchars($T['one'], ENT_QUOTES, 'UTF-8') ?> to be signed. The main one stays open for everyone else.</p>
      <div data-kfb="faq-side-what" data-kfb-scope="item" data-kfb-label="FAQ: what is a side circle" class="kfb-item"></div>
    </details>

    <details>
      <summary>Can I go back?</summary>
      <p>Any time. The link is in its first message, and your deal keeps settling without you watching.</p>
      <div data-kfb="faq-side-back" data-kfb-scope="item" data-kfb-label="FAQ: returning from a side circle" class="kfb-item"></div>
    </details>

    <details>
      <summary>Who can see it?</summary>
      <p>The same people as the <?= htmlspecialchars($T['one'], ENT_QUOTES, 'UTF-8') ?> it came from.</p>
      <div data-kfb="faq-side-visibility" data-kfb-scope="item" data-kfb-label="FAQ: side circle visibility" class="kfb-item"></div>
    </details>

    <details>
      <summary>The transaction failed. Now what?</summary>
      <p>Every offer goes back in its basket, unlocked. Fix what it flags, then lock again.</p>
      <div data-kfb="faq-side-failed" data-kfb-scope="item" data-kfb-label="FAQ: side circle transaction failed" class="kfb-item"></div>
    </details>

    <details>
      <summary>It worked. What do we do with the empty <?= htmlspecialchars($T['one'], ENT_QUOTES, 'UTF-8') ?>?</summary>
      <p>Trade again, or go back. It tidies itself away after a while.</p>
      <div data-kfb="faq-side-success" data-kfb-scope="item" data-kfb-label="FAQ: side circle after success" class="kfb-item"></div>
    </details>

    <details>
      <summary>Why didn't my other accounts follow me in?</summary>
      <p>It starts with only the accounts in the deal. You can add others yourself.</p>
      <div data-kfb="faq-side-accounts" data-kfb-scope="item" data-kfb-label="FAQ: side circle account membership" class="kfb-item"></div>
    </details>

    <!-- Alpha state model (user 2026-08-19). The answers must stay TRUE TO THE CODE: server games are memory-only; the
         invalid-game message is restart-aware within a 30-min window and house circles carry a 🔄 reset row at boot
         (GAME-RESTARTMSG1); the per-circle account cache never applies to side circles (KAT-BREAKOUT1 R3). -->
    <h3 id="faq-alpha">During alpha</h3>

    <details>
      <summary>It says the <?= htmlspecialchars($T['one'], ENT_QUOTES, 'UTF-8') ?> isn't running any more. What happened?</summary>
      <p>It sat idle and was tidied away, or we restarted the system, which we do often during alpha. Your assets aren't affected.</p>
      <div data-kfb="faq-alpha-notrunning" data-kfb-scope="item" data-kfb-label="FAQ: circle isn't running / restart" class="kfb-item"></div>
    </details>

    <details>
      <summary>Why did my accounts come back after a reset, with auto-add off?</summary>
      <p>Your browser remembers the accounts you added to that <?= htmlspecialchars($T['one'], ENT_QUOTES, 'UTF-8') ?> and puts them back. Remove one and it stays removed. Side <?= htmlspecialchars($T['many'], ENT_QUOTES, 'UTF-8') ?> never do this.</p>
      <div data-kfb="faq-alpha-restore" data-kfb-scope="item" data-kfb-label="FAQ: accounts reappearing after a reset" class="kfb-item"></div>
    </details>

    <details>
      <summary>What if I clear my browser data or switch device?</summary>
      <p>You start as a new participant, because who you are here lives in your browser. Your Hedera accounts are untouched: add them again. Carrying one identity across devices is on the list. <span class="tbc">TBC</span></p>
      <div data-kfb="faq-alpha-cleared" data-kfb-scope="item" data-kfb-label="FAQ: cleared local data / new device" class="kfb-item"></div>
    </details>

    <div data-kfb="sec-faq" data-kfb-scope="section" data-kfb-target="#faq" data-kfb-label="Learn section: FAQ" class="kfb-section"></div>
  </section>

  <!-- ═══ CTA ═══ -->
  <div class="cta">
    <p class="cta-note">Something unclear or missing?</p>
    <a class="kbtn kbtn-green" href="<?= $katomiaBase ?>/">← Back to home</a>
    <button type="button" class="kbtn kbtn-blue"
            onclick="if(window.KFeedbackWidget){KFeedbackWidget.open()}else{location.href='/m/feedback/?product=katomia'}">💬 Send feedback</button>
    <a class="kbtn" href="https://x.com/kpaylive" target="_blank" rel="noopener">Follow us on X ↗</a>
  </div>
</div>

<script>
window.KTERMS = <?= json_encode($T, JSON_UNESCAPED_UNICODE) ?>;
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
<!-- KAT-FEEDBACK1: the modal (long-press anywhere, or the buttons above). Served from
     the backend, its canonical home — the 💬 bits below hand off to it. -->
<script src="<?= htmlspecialchars($hapi_widget_src, ENT_QUOTES, 'UTF-8') ?>"
        data-product="katomia"
        data-screenshot="0"><!-- KAT-FEEDSHOT-BROKEN1 (user 2026-08-08): attach-screenshot never
     succeeds on these pages, so the checkbox is a control for a feature that does not
     work — offering it is worse than not having it. Turned OFF here rather than in the
     widget, which kPad also uses and where capture DOES work. Re-enable by deleting this
     attribute once the capture is fixed. --></script>
<!-- ENTRY-VARIANTS1: 👍/👎/💬 bits. Loaded AFTER the widget so 💬 finds it. -->
<script src="<?= kasset('kfeedbits.js') ?>"></script>
</body>
</html>
