/* Shared helpers for the Fun Pair pages: number formats, drawn faces, sounds, a ticket burst,
   and the feedback slips (thumbs-up + comment, saved to the page's db). */
window.K = (function(){
  var K = {};
  K.$ = function(s, r){ return (r||document).querySelector(s) };
  K.$$ = function(s, r){ return [].slice.call((r||document).querySelectorAll(s)) };
  K.el = function(tag, attrs, kids){
    var e = document.createElement(tag);
    if(attrs) Object.keys(attrs).forEach(function(k){
      if(k === "class") e.className = attrs[k];
      else if(k === "text") e.textContent = attrs[k];
      else if(k === "html") e.innerHTML = attrs[k];        // only ever our own static markup
      else e.setAttribute(k, attrs[k]);
    });
    (kids||[]).forEach(function(c){ if(c) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c) });
    return e;
  };

  /* numbers: ℏ to 2 places, $ to 2 (4 under a dollar when asked), rates always four figures */
  K.hbar = function(n){ return "ℏ" + Number(n).toLocaleString("en-GB",{minimumFractionDigits:2,maximumFractionDigits:2}) };
  K.usd  = function(n, dp){ return "$" + Number(n).toLocaleString("en-GB",{minimumFractionDigits:dp==null?2:dp,maximumFractionDigits:dp==null?2:dp}) };
  K.rate = function(n){ return Number(n).toFixed(4) };
  K.reduced = function(){ try{ return matchMedia("(prefers-reduced-motion: reduce)").matches }catch(e){ return false } };
  K.wait = function(ms){ return new Promise(function(r){ setTimeout(r, K.reduced() ? Math.min(ms, 120) : ms) }) };

  /* a small seeded generator so every visit shows the same cast */
  K.rng = function(seed){ var s = 0; String(seed).split("").forEach(function(c){ s = (s*31 + c.charCodeAt(0)) >>> 0 }); s = s || 7;
    return function(){ s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296 } };

  /* drawn faces: a coin with eyes. Bots get an aerial. Mood: "happy" | "flat" | "ooh" | "hmm" | "grin" */
  var SKIN = ["#f5e389","#b9d8f3","#f6bccb","#bfe6cf","#e3c9f2","#f7cfa0","#c9d3f5","#d9e8a8"];
  K.face = function(seed, o){
    o = o || {}; var r = K.rng(seed), size = o.size || 40, fill = SKIN[Math.floor(r()*SKIN.length)];
    var eye = Math.floor(r()*3), brow = r() > .55, mood = o.mood || "happy", ink = "#1a2030";
    var eyes = eye === 0 ? '<circle cx="14" cy="17" r="2.3" fill="'+ink+'"/><circle cx="26" cy="17" r="2.3" fill="'+ink+'"/>'
             : eye === 1 ? '<rect x="11.5" y="15" width="5" height="4" rx="2" fill="'+ink+'"/><rect x="23.5" y="15" width="5" height="4" rx="2" fill="'+ink+'"/>'
             : '<path d="M11.5 18q2.5-4 5 0M23.5 18q2.5-4 5 0" fill="none" stroke="'+ink+'" stroke-width="2" stroke-linecap="round"/>';
    var mouth = { happy:'<path d="M13 25q7 6 14 0" fill="none" stroke="'+ink+'" stroke-width="2.2" stroke-linecap="round"/>',
                  grin:'<path d="M12.5 24h15q-1.5 7-7.5 7t-7.5-7z" fill="'+ink+'"/>',
                  flat:'<path d="M14 27h12" fill="none" stroke="'+ink+'" stroke-width="2.2" stroke-linecap="round"/>',
                  ooh:'<ellipse cx="20" cy="27" rx="3" ry="3.6" fill="'+ink+'"/>',
                  hmm:'<path d="M14 28q4-3.5 8-.5t5-1.5" fill="none" stroke="'+ink+'" stroke-width="2.2" stroke-linecap="round"/>' }[mood] || "";
    var brows = brow ? '<path d="M10.5 11.5l6 1.2M29.5 11.5l-6 1.2" stroke="'+ink+'" stroke-width="1.8" stroke-linecap="round"/>' : "";
    var bot = o.bot ? '<path d="M20 2v-0" stroke="none"/><line x1="20" y1="3.5" x2="20" y2="-1" stroke="'+ink+'" stroke-width="1.8"/><circle cx="20" cy="-2.2" r="2.2" fill="#d84300"/>' : "";
    return '<svg class="face" width="'+size+'" height="'+size+'" viewBox="-1 -5 42 46" role="img" aria-label="'+(o.label||"")+'" overflow="visible">'
      + bot + '<circle cx="20" cy="20" r="18.5" fill="'+fill+'" stroke="'+ink+'" stroke-width="1.6"/>' + brows + eyes + mouth + '</svg>';
  };

  /* sounds, made here, played only after a press. Off until the viewer turns them on. */
  var ctx = null, on = false;
  try{ on = localStorage.getItem("funpair-sound") === "1" }catch(e){}
  function ac(){ if(!ctx){ var C = window.AudioContext || window.webkitAudioContext; if(C) ctx = new C() } if(ctx && ctx.state === "suspended") ctx.resume(); return ctx }
  function tone(f, t0, dur, type, gain){ var c = ac(); if(!c) return; var o = c.createOscillator(), g = c.createGain();
    o.type = type || "sine"; o.frequency.value = f; g.gain.setValueAtTime(0.0001, c.currentTime + t0);
    g.gain.exponentialRampToValueAtTime(gain || .2, c.currentTime + t0 + .012); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + t0 + dur);
    o.connect(g); g.connect(c.destination); o.start(c.currentTime + t0); o.stop(c.currentTime + t0 + dur + .05) }
  K.sound = {
    get on(){ return on },
    toggle: function(){ on = !on; try{ localStorage.setItem("funpair-sound", on ? "1" : "0") }catch(e){} if(on){ ac(); K.sound.pop() } return on },
    bell: function(){ if(!on) return; [[880,.26],[1318,.14],[1760,.09],[2637,.05],[3520,.03]].forEach(function(p){ tone(p[0], 0, 2.2, "sine", p[1]) }); tone(880, .02, .5, "triangle", .08) },
    thunk: function(){ if(!on) return; tone(150, 0, .16, "triangle", .5); tone(70, 0, .22, "sine", .5) },
    pop: function(){ if(!on) return; tone(620, 0, .09, "sine", .2); tone(930, .05, .1, "sine", .14) },
    tick: function(){ if(!on) return; tone(1500, 0, .035, "square", .05) },
    slide: function(){ if(!on) return; tone(300, 0, .12, "sine", .1); tone(420, .08, .12, "sine", .1) },
    no: function(){ if(!on) return; tone(220, 0, .14, "sawtooth", .08); tone(180, .12, .2, "sawtooth", .08) }
  };
  K.soundButton = function(btn){ if(!btn) return; function paint(){ btn.setAttribute("aria-pressed", String(on)); btn.textContent = on ? "Sound on" : "Sound off" }
    btn.addEventListener("click", function(){ K.sound.toggle(); paint() }); paint() };

  /* a burst of little tickets over an element (a success, never a wiper over the page) */
  K.burst = function(host){ if(!host || K.reduced()) return; var b = K.el("div", {class:"burst", "aria-hidden":"true"});
    var cols = ["var(--tk-blue)","var(--tk-pink)","var(--tk-yellow)","var(--tk-white)"];
    for(var i=0;i<22;i++){ var p = K.el("i"); var a = Math.random()*Math.PI*2, d = 70 + Math.random()*150;
      p.style.setProperty("--dx", Math.cos(a)*d + "px"); p.style.setProperty("--dy", (Math.sin(a)*d - 40) + "px"); p.style.setProperty("--r", (Math.random()*540-270) + "deg");
      p.style.background = cols[i % cols.length]; p.style.animationDelay = (Math.random()*90) + "ms"; b.appendChild(p) }
    if(getComputedStyle(host).position === "static") host.style.position = "relative";
    host.appendChild(b); setTimeout(function(){ b.remove() }, 1500) };

  /* feedback slips: every [data-fb] element gets a thumbs-up and a comment box. One db document per slip. */
  var THUMB = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 10v11H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h3zm0 0l4-8a2.5 2.5 0 0 1 2.5 2.5V8h5.3a2 2 0 0 1 2 2.4l-1.7 9a2 2 0 0 1-2 1.6H7"/></svg>';
  K.feedback = function(pageKey){
    var hosts = K.$$("[data-fb]"), slips = {}, col = null, LS = pageKey + "-fb-", saving = {};
    function lsGet(k){ try{ return JSON.parse(localStorage.getItem(LS+k) || "null") }catch(e){ return null } }
    function lsSet(k,v){ try{ localStorage.setItem(LS+k, JSON.stringify(v)) }catch(e){} }
    function fmt(t){ try{ return new Date(t).toLocaleString(undefined,{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}) }catch(e){ return "" } }
    hosts.forEach(function(h){
      var id = h.getAttribute("data-fb"), title = h.getAttribute("data-fb-title") || id, ask = h.getAttribute("data-fb-ask") || "Thumbs-up";
      var th = K.el("button", {type:"button", class:"thumb", "aria-pressed":"false", html: THUMB}); th.appendChild(document.createTextNode(ask));
      var ta = K.el("textarea", {id:"fb-"+id, placeholder:"Agree, disagree, add, correct…", "aria-label":"Comment on: "+title});
      var sv = K.el("button", {type:"button", class:"fb-save", text:"Save"}), st = K.el("span", {class:"fb-st", text:"Not saved yet"});
      var box = K.el("div", {class:"fb"}, [ K.el("div", {class:"fb-row"}, [ K.el("span", {class:"fb-t", text:"Your feedback · " + title}), th ]), ta, K.el("div", {class:"fb-row"}, [st, K.el("span",{style:"flex:1"}), sv]) ]);
      h.appendChild(box);
      var s = slips[id] = {th:th, ta:ta, sv:sv, st:st, title:title, up:false};
      function dirty(){ st.textContent = "Unsaved changes" }
      th.addEventListener("click", function(){ s.up = !s.up; th.setAttribute("aria-pressed", String(s.up)); save(id) });
      ta.addEventListener("input", function(){ dirty(); lsSet("draft-"+id, ta.value) });
      sv.addEventListener("click", function(){ save(id) });
      var d = lsGet("draft-"+id); if(d) ta.value = d;
    });
    function paint(id, v){ var s = slips[id]; if(!s || !v) return; s.up = !!v.up; s.th.setAttribute("aria-pressed", String(s.up)); if(document.activeElement !== s.ta) s.ta.value = v.note || "" }
    function save(id){ var s = slips[id], body = {section:id, title:s.title, up:s.up, note:s.ta.value.trim(), updatedAt:new Date().toISOString()};
      if(!col){ lsSet("saved-"+id, body); s.st.textContent = "Saved on this device only (the shared store isn't connected)"; return }
      if(saving[id]){ saving[id] = "again"; return } saving[id] = true; s.sv.disabled = true; s.st.textContent = "Saving…";
      col.doc(id).set(body).then(function(){ s.st.textContent = "Saved " + fmt(body.updatedAt) + " · Claude can read this"; try{ localStorage.removeItem(LS+"draft-"+id) }catch(e){} })
        .catch(function(e){ s.st.textContent = "Couldn't save (" + (e && e.code || "error") + "). Your text is kept here; try again."; lsSet("draft-"+id, s.ta.value) })
        .finally(function(){ var again = saving[id] === "again"; saving[id] = false; s.sv.disabled = false; if(again) save(id) }) }
    var dot = K.$("#fb-dot"), msg = K.$("#fb-msg");
    function say(t){ if(msg) msg.textContent = t }
    function local(text){ say(text); Object.keys(slips).forEach(function(id){ var v = lsGet("saved-"+id); if(v){ paint(id, v); slips[id].st.textContent = "Saved on this device " + fmt(v.updatedAt) } }) }
    var timer = setTimeout(function(){ if(!col) local("The feedback store isn't reachable yet. Saves stay on this device until it is.") }, 10000);
    if(!(window.claude && window.claude.use)){ clearTimeout(timer); local("Feedback saves on this device only in this view. Open the page on claude.ai to save it where Claude can read it.") }
    else window.claude.use("db").then(function(db){
      if(!db){ clearTimeout(timer); local("Sign in on claude.ai to save feedback where Claude can read it. For now it saves on this device."); return }
      col = db.collection("feedback");
      col.onSnapshot(function(snap){ clearTimeout(timer); if(dot) dot.classList.add("ok"); var n = 0;
        snap.docs.forEach(function(doc){ var v = doc.data(), s = slips[doc.id]; if(!v || !s) return; n++;
          var busy = s.st.textContent.indexOf("Unsaved") === 0 || s.st.textContent.indexOf("Saving") === 0;
          if(!busy){ paint(doc.id, v); s.st.textContent = "Saved " + fmt(v.updatedAt) + " · Claude can read this" } });
        say(n ? ("Feedback saved on " + n + " slip" + (n>1?"s":"") + ". Tell Claude when you're done.") : "Feedback store connected. Thumbs-up or write in any slip.");
      }, function(e){ clearTimeout(timer); col = null; local("The feedback store stopped answering (" + (e && e.code || "error") + "). Saves stay on this device for now.") });
    });
    var cb = K.$("#fb-copy"), box = K.$("#fb-copybox");
    if(cb) cb.addEventListener("click", function(){
      var out = Object.keys(slips).map(function(id){ var s = slips[id], t = s.ta.value.trim(); if(!t && !s.up) return null; return "## " + s.title + (s.up ? " [thumbs-up]" : "") + "\n" + t }).filter(Boolean).join("\n\n") || "(no feedback yet)";
      function done(ok){ cb.textContent = ok ? "Copied" : "Select and copy below"; setTimeout(function(){ cb.textContent = "Copy all feedback" }, 2200) }
      function fall(){ if(!box) return; box.hidden = false; box.value = out; box.focus(); box.select() }
      try{ navigator.clipboard.writeText(out).then(function(){ done(true) }, function(){ fall(); done(false) }) }catch(e){ fall(); done(false) }
    });
  };
  return K;
})();
