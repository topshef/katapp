/* katomia-createmodal.js — S13-NEWCIRCLE1 part 2 (owner, Monty S13 6 Dec 2026, on the
 * "Create your own circle" page: "Make it not a whole page, make it a modal. That will feel
 * less of a wall"; confirmed in chat the same day: "the create form — make it a modal").
 *
 * Any link marked data-create-modal (Home's and Circles' "➕ Create your own circle") opens
 * the short create form in a box over the page you're on instead of going to it. The box is
 * the real /create?skin=basic page in an iframe with &embed=1 (create-game.php then drops
 * its header and footer and, on success, takes the whole window to the new board), so the
 * form, its defaults, the admin key and the create call stay in ONE place.
 * ✕, Escape or a tap outside closes it and you are where you were. A modified click
 * (new tab) or no JavaScript still opens the page, as before.
 */
(function () {
  "use strict";
  var open = null;

  function close() {
    if (!open) return;
    open.box.remove();
    document.removeEventListener("keydown", onKey, true);
    document.documentElement.classList.remove("kcm-open");
    if (open.ro) open.ro.disconnect();
    var back = open.from; open = null;
    if (back && back.focus) back.focus();
  }
  function onKey(e) { if (e.key === "Escape") { e.preventDefault(); close(); } }

  function show(href, from) {
    if (open) return;
    var u = new URL(href, location.href);
    u.searchParams.set("embed", "1");
    // starts on the network chosen on Home (MENU-NET1), like ☰ ➕ New circle; the form can still change it
    try { if (!u.searchParams.has("network") && window.katomiaNet) u.searchParams.set("network", window.katomiaNet.get()); } catch (e) {}
    var box = document.createElement("div");
    box.className = "kcm-scrim";
    box.innerHTML =
      '<div class="kcm-dialog" role="dialog" aria-modal="true" aria-label="' + (from.textContent || "Create").replace(/[➕"<>&]/g, "").trim() + '">' +
      // B101 (owner: "the X and the hover is slightly offset"): an SVG cross, centred in its
      // circle by flex — the ✕ glyph sat on the text baseline, below the hover circle's middle.
      '<button type="button" class="kcm-x" aria-label="Close" title="Close"><svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true"><path d="M2 2L12 12M12 2L2 12" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>' +
      '<iframe class="kcm-frame" title="Create form"></iframe></div>';
    var frame = box.querySelector("iframe");
    frame.src = u.pathname + u.search;
    box.addEventListener("click", function (e) { if (e.target === box || e.target.closest(".kcm-x")) close(); });
    document.body.appendChild(box);
    document.documentElement.classList.add("kcm-open");
    document.addEventListener("keydown", onKey, true);
    open = { box: box, from: from, ro: null };
    // Size the box to the form (same origin, so the page can be measured), up to the screen.
    frame.addEventListener("load", function () {
      try {
        var d = frame.contentDocument, fit = function () { frame.style.height = Math.ceil(d.documentElement.scrollHeight) + "px"; };
        fit();
        if (window.ResizeObserver && open) { open.ro = new ResizeObserver(fit); open.ro.observe(d.body); }
        d.addEventListener("keydown", onKey, true);   // Escape inside the form closes too
        var first = d.querySelector("#gameName"); if (first) first.focus({ preventScroll: true });
      } catch (e) { frame.style.height = "70vh"; }
    });
  }

  // Capture phase and preventDefault, so kfade.js (which skips defaultPrevented clicks) never
  // fades the page out behind the box.
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a[data-create-modal]");
    if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    show(a.getAttribute("href"), a);
  }, true);

  var css = document.createElement("style");
  css.textContent =
    ".kcm-scrim{position:fixed;inset:0;z-index:10000;background:rgba(20,20,30,.35);display:flex;align-items:flex-start;justify-content:center;padding:6vh 12px 12px;box-sizing:border-box;overflow:auto;animation:kcmIn .15s ease}" +
    ".kcm-dialog{position:relative;width:100%;max-width:560px;background:#fff;border-radius:14px;box-shadow:0 18px 50px rgba(0,0,0,.25);overflow:hidden}" +
    ".kcm-frame{display:block;width:100%;height:420px;max-height:calc(94vh - 24px);border:0;background:#fff}" +
    ".kcm-x{position:absolute;top:12px;right:12px;z-index:1;width:34px;height:34px;display:flex;align-items:center;justify-content:center;gap:0;border:0;border-radius:50%;background:transparent;line-height:0;color:#666;cursor:pointer;padding:0;box-shadow:none}" +
    ".kcm-x:hover{background:#f0f0f0;border:0;color:#222}" +
    ".kcm-x svg{display:block}" +
    "html.kcm-open{overflow:hidden}" +
    "@keyframes kcmIn{from{opacity:0}to{opacity:1}}" +
    "@media (prefers-reduced-motion: reduce){.kcm-scrim{animation:none}}";
  (document.head || document.documentElement).appendChild(css);
})();
