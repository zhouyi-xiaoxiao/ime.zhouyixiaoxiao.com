/* In-browser physical keyboard-layout converter (English full-study edition).
   Uses keyconv.js and data/keymaps.json + data/presets.json (falling back to .js offline).
   Runs 100% locally in the browser tab; zero text is sent anywhere. */
(function () {
  "use strict";
  var KM = null, PRE = null;
  var MAX_CHARS = 5000;
  var DEBOUNCE_MS = 100;
  var SHOW_CHARS = 8;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  function int(n) { return n == null ? "" : Number(n).toLocaleString("en-GB"); }
  function plural(n, one, many) { return int(n) + " " + (n === 1 ? one : many); }
  function cpCount(s) { var m = s.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g); return s.length - (m ? m.length : 0); }
  function firstCps(s, n) {
    var i = 0, k = 0;
    while (i < s.length && k < n) { var c = s.charCodeAt(i); i += (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length) ? 2 : 1; k++; }
    return s.slice(0, i);
  }
  function nfc(s) { try { return s.normalize ? s.normalize("NFC") : s; } catch (e) { return s; } }

  function loadJSON(name) {
    function viaScript() {
      return new Promise(function (resolve, reject) {
        window.__IME_DATA__ = window.__IME_DATA__ || {};
        if (window.__IME_DATA__[name]) return resolve(window.__IME_DATA__[name]);
        var s = document.createElement("script");
        s.src = "data/" + name + ".js";
        s.onload = function () { window.__IME_DATA__[name] ? resolve(window.__IME_DATA__[name]) : reject(new Error(name)); };
        s.onerror = function () { reject(new Error("cannot load " + name)); };
        document.head.appendChild(s);
      });
    }
    if (location.protocol === "file:" || !window.fetch) return viaScript();
    return fetch("data/" + name + ".json").then(function (r) { if (!r.ok) throw new Error(name); return r.json(); }).catch(viaScript);
  }

  var conv = {
    pair: "ru>us", dir: "type", shift: false,
    timer: 0, last: null, origin: null,
    fromPreset: false, cut: 0, touched: false, kbdFor: ""
  };
  var PAIRS = [];
  function pairInfo(pid) { return PAIRS.filter(function (p) { return p.id === pid; })[0]; }
  function langOf(lid) {
    var info = KeyConv.layoutInfo(lid);
    return info && info.lang ? { bcp47: info.lang, dir: info.dir || "ltr" } : { bcp47: "", dir: "auto" };
  }
  function langAttrs(l) { return ' lang="' + esc(l.bcp47) + '" dir="' + esc(l.dir) + '"'; }

  function presetsFor(pid) {
    if (!PRE) return [];
    var ids = PRE.byPair && PRE.byPair[pid];
    var list = (ids ? ids.map(function (id) { return PRE.presets.filter(function (x) { return x.id === id; })[0]; }) :
      PRE.presets.filter(function (x) { return (x.pairs || []).indexOf(pid) >= 0; })).filter(Boolean);
    if (pid === "ko>us") {
      list = [{ id: "ko-hello", lang: "ko", dir: "ltr", langName: "Korean", text: "안녕하세요", source: { kind: "greeting", gloss: "hello (types as dkssudgktpdy)" } }].concat(list);
    }
    return list;
  }

  var GROUPS = [
    { id: "cyrl", label: "Cyrillic (Russian, Ukrainian, Bulgarian, Kazakh, Serbian, Macedonian)" },
    { id: "rtl", label: "Right-to-left scripts (Hebrew, Arabic, Persian)" },
    { id: "gak", label: "Greek, Armenian and Georgian" },
    { id: "kt", label: "Korean (2-Set Hangul automaton) and Thai" },
    { id: "latn", label: "Intra-Latin shifts (English shifted one key right, German QWERTZ, French AZERTY)" },
    { id: "ind", label: "South Asian scripts (Hindi, Bengali, Tamil, Gujarati, etc. InScript)" },
    { id: "rev", label: "Reverse mismatch: English typed while another layout is active" },
    { id: "rand", label: "Experimental controls: random bijective keymaps (seeds 1–3)" },
    { id: "other", label: "Other layout pairs" }
  ];
  var SCRIPT_GROUP = {
    Cyrl: "cyrl", Grek: "gak", Armn: "gak", Geor: "gak", Hebr: "rtl", Arab: "rtl", Hang: "kt", Thai: "kt",
    Deva: "ind", Beng: "ind", Taml: "ind", Gujr: "ind", Guru: "ind", Mlym: "ind", Knda: "ind", Orya: "ind",
    Telu: "ind", Latn: "latn"
  };
  var LANG_ORDER = ["ru", "uk", "bg", "kk", "sr", "mk", "he", "ar", "fa", "el", "hy", "ka", "ko", "th",
                    "en", "de", "fr", "hi", "bn", "ta", "gu", "pa", "ml", "kn", "or", "te"];
  var ROLE_ORDER = { primary: 0, reverse: 0, alternative: 1, registered: 2, unregistered_reverse: 3, random_map: 0 };

  function groupOf(p) {
    if (p.role === "random_map") return "rand";
    if (p.role === "reverse" || p.role === "unregistered_reverse") return "rev";
    var info = KeyConv.layoutInfo(p.intended);
    return SCRIPT_GROUP[info && info.script] || "other";
  }
  function langRank(lid, first) {
    var l = (KeyConv.layoutInfo(lid) || {}).lang, i = (first || []).indexOf(l);
    if (i >= 0) return i - 100;
    i = LANG_ORDER.indexOf(l);
    return i < 0 ? 99 : i;
  }
  function pairLabel(p) {
    var s = p.label || ((p.intended === "us" ? "English" : p.intendedName) + " → typed on " + (p.active === "us" ? "US English (QWERTY)" : p.activeName));
    return p.lossChars ? s + " · includes empty keys" : s;
  }

  function fillMenu(sel) {
    sel.innerHTML = "";
    GROUPS.forEach(function (g) {
      var list = PAIRS.filter(function (p) { return groupOf(p) === g.id || (g.id === "other" && !GROUPS.some(function (x) { return x.id === groupOf(p); })); });
      if (!list.length) return;
      var side = g.id === "rev" ? "active" : "intended", first = g.id === "rand" ? ["ru", "en"] : null;
      list.sort(function (a, b) {
        return langRank(a[side], first) - langRank(b[side], first) || (ROLE_ORDER[a.role] || 0) - (ROLE_ORDER[b.role] || 0) ||
          pairLabel(a).localeCompare(pairLabel(b), "en");
      });
      var og = document.createElement("optgroup");
      og.label = g.label;
      list.forEach(function (p) {
        var o = document.createElement("option");
        o.value = p.id;
        o.textContent = pairLabel(p);
        og.appendChild(o);
      });
      sel.appendChild(og);
    });
  }

  function chars(str, l) {
    return Array.from(str).map(function (c) {
      return '<code class="conv-ch"' + langAttrs(l) + ">" + esc(c === " " ? "space" : c) + "</code>";
    }).join(" ");
  }
  function otherSide(p, lid) { return lid === p.active ? p.intended : p.active; }

  function pairNote(p) {
    var out = [], t = p.test;
    if (t && t.roundTripNatural) {
      var k = t.roundTripNatural[0], n = t.roundTripNatural[1];
      out.push("Bijective round-trip check: typing and inverting restores <strong>" + int(k) + " / " + int(n) + "</strong> natural sample passages character-for-character.");
    }
    Object.keys(p.lossChars || {}).forEach(function (on) {
      out.push("Keys producing no output on " + esc(KeyConv.layoutName(on)) + ": " + chars(p.lossChars[on], langOf(otherSide(p, on))) + " (dropped on typing; unrecoverable by deterministic inversion).");
    });
    Object.keys(p.deadChars || {}).forEach(function (on) {
      out.push("Dead-key note: a space immediately following " + chars(p.deadChars[on], langOf(otherSide(p, on))) + " on " + esc(KeyConv.layoutName(on)) + " composes into a standalone accent instead of a space.");
    });
    return out.join(" ");
  }

  function syncQuickPills() {
    $$(".qp-btn[data-pair]").forEach(function (btn) {
      var on = btn.getAttribute("data-pair") === conv.pair;
      btn.classList.toggle("is-on", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  function selectPair(pid) {
    if (!pairInfo(pid)) return;
    flush();
    conv.pair = pid;
    $("#pair").value = pid;
    conv.origin = null;
    conv.touched = true;
    syncQuickPills();
    setPresets(true);
    schedule(true);
  }

  function initConverter() {
    var sel = $("#pair");
    if (!KM || !sel) return;
    PAIRS = KeyConv.pairs().filter(function (p) { return p.exact !== false; });
    fillMenu(sel);
    if (!pairInfo(conv.pair) && PAIRS.length) conv.pair = PAIRS[0].id;
    sel.value = conv.pair;
    syncQuickPills();

    $$(".qp-btn[data-pair]").forEach(function (btn) {
      btn.addEventListener("click", function () { selectPair(btn.getAttribute("data-pair")); });
    });

    sel.addEventListener("change", function () {
      flush();
      var keep = !conv.fromPreset && $("#conv-in").value !== "";
      conv.pair = sel.value;
      conv.origin = null;
      conv.touched = true;
      syncQuickPills();
      setPresets(!keep);
      schedule(true);
    });
    $("#dir-type").addEventListener("click", function () { setDir("type"); });
    $("#dir-decode").addEventListener("click", function () { setDir("decode"); });
    $("#conv-in").addEventListener("input", function () { capBox(); conv.fromPreset = false; conv.touched = true; schedule(false); });
    $("#kbd-shift").addEventListener("click", function () {
      conv.shift = !conv.shift;
      this.setAttribute("aria-pressed", conv.shift ? "true" : "false");
      drawKeyboard();
      markHits(conv.last && conv.last.keys || []);
    });
    $("#kbd").addEventListener("keydown", kbdNav);
    $("#conv-source").innerHTML = "Physical keymap engine: " + esc(int(PAIRS.length)) + " layout pairs exported from standard OS <code>xkeyboard-config</code> tables (including 2-Set Hangul syllable composition and dead-key state machines), verified character-for-character against the Python evaluation pipeline. Unmapped characters (e.g. emojis or Hanzi) pass through unchanged.";
    setPresets(true);
    schedule(true);
  }

  function setDir(d) {
    if (d === conv.dir) return;
    flush();
    var inp = $("#conv-in"), o = conv.origin, last = conv.last;
    if (o && o.dir === d && o.pair === conv.pair && inp.value === o.carried) {
      inp.value = o.text;
      conv.origin = null;
    } else if (last && last.ok && last.pair === conv.pair && last.input === inp.value) {
      conv.origin = { dir: conv.dir, pair: conv.pair, text: inp.value, conv: last.conv, carried: last.output, lost: last.lost };
      inp.value = last.output;
    }
    conv.dir = d;
    conv.touched = true;
    conv.cut = 0;
    $("#dir-type").setAttribute("aria-pressed", d === "type" ? "true" : "false");
    $("#dir-decode").setAttribute("aria-pressed", d === "decode" ? "true" : "false");
    setPresets(false);
    schedule(true);
  }

  function presetSource(x) {
    var s = x.source || {}, lang = x.langName || "";
    var src = s.kind === "poster" ? "canonical greeting (hello)" :
              s.kind === "greeting" ? s.gloss :
              s.kind === "belebele" ? "Belebele parallel passage" : "";
    return [lang, src].filter(Boolean).join(" · ");
  }

  function setPresets(fillFirst) {
    var box = $("#presets");
    if (!box) return;
    box.innerHTML = "";
    var p = pairInfo(conv.pair), typeMode = conv.dir === "type";
    presetsFor(conv.pair).slice(0, 4).forEach(function (x, i) {
      var shown;
      try { shown = typeMode ? x.text : KeyConv.type(x.text, conv.pair).text; } catch (e) { return; }
      var l = typeMode ? { bcp47: x.lang, dir: x.dir } : langOf(p.active);
      var b = document.createElement("button");
      b.type = "button";
      b.className = "seg pre";
      var preview = shown.length > 60 ? shown.slice(0, 60) + "…" : shown;
      b.innerHTML = '<span class="pre-txt' + (typeMode ? "" : " as-typed") + '"' + langAttrs(l) + ">" + esc(preview) + "</span>" +
        '<span class="pre-src">' + esc(presetSource(x)) + "</span>";
      b.addEventListener("click", function () {
        $("#conv-in").value = shown;
        conv.origin = null; conv.fromPreset = true; conv.touched = true; conv.cut = 0;
        schedule(true);
      });
      box.appendChild(b);
      if (fillFirst && i === 0) { $("#conv-in").value = shown; conv.fromPreset = true; }
    });
  }

  function capBox() {
    var t = $("#conv-in"), n = t.value.length > MAX_CHARS ? cpCount(t.value) : 0;
    if (n > MAX_CHARS) {
      t.value = firstCps(t.value, MAX_CHARS);
      try { t.setSelectionRange(t.value.length, t.value.length); } catch (e) {}
      conv.cut = n;
    } else {
      conv.cut = 0;
    }
  }
  function setAttr(el, name, v) { if (el && el.getAttribute(name) !== v) el.setAttribute(name, v); }
  function setHTML(el, html) { if (el && el.innerHTML !== html) el.innerHTML = html; }
  function schedule(now) {
    clearTimeout(conv.timer);
    conv.timer = 0;
    if (now) update(); else conv.timer = setTimeout(function () { conv.timer = 0; update(); }, DEBOUNCE_MS);
  }
  function flush() { if (conv.timer) { clearTimeout(conv.timer); conv.timer = 0; update(); } }

  function lostNotes(lost, p) {
    var groups = {}, order = [];
    lost.forEach(function (e) {
      var k = e.kind + "|" + e.on;
      if (!groups[k]) { groups[k] = { kind: e.kind, on: e.on, n: 0, seen: {}, list: [] }; order.push(k); }
      var g = groups[k];
      g.n++;
      if (!g.seen[e.ch]) { g.seen[e.ch] = true; g.list.push(e.ch); }
    });
    return order.map(function (k) {
      var g = groups[k], name = esc(KeyConv.layoutName(g.on));
      if (g.kind === "dead") {
        return plural(g.n, "character", "characters") + " absorbed by a dead-key accent composition on " + name;
      }
      var shown = g.list.slice(0, SHOW_CHARS).join(""), more = g.list.length - SHOW_CHARS;
      return plural(g.n, "character", "characters") + " mapped to empty keys on " + name + ": " + chars(shown, langOf(otherSide(p, g.on))) + (more > 0 ? " +" + int(more) : "");
    });
  }

  function update() {
    var p = pairInfo(conv.pair);
    if (!p) return;
    var inp = $("#conv-in"), out = $("#conv-out"), meta = $("#conv-meta");
    var raw = inp.value, total = cpCount(raw), capped = total > MAX_CHARS;
    var cut = capped ? firstCps(raw, MAX_CHARS) : raw, text = nfc(cut);
    var li = langOf(p.intended), la = langOf(p.active);
    var typeMode = conv.dir === "type";

    setHTML($("#in-lbl"), typeMode
      ? '<span class="lab-meant">Intended native text</span> · on ' + esc(p.intendedName)
      : '<span class="lab-typed">Wrong-layout text received</span> · active ' + esc(p.activeName));
    setHTML($("#out-lbl"), typeMode
      ? '<span class="lab-typed">As-typed output</span> · same physical keys on ' + esc(p.activeName)
      : '<span class="lab-rest">Exact inverse restoration</span> · decoded back to ' + esc(p.intendedName));

    setAttr(inp, "lang", typeMode ? li.bcp47 : la.bcp47);
    setAttr(inp, "dir", typeMode ? li.dir : la.dir);
    inp.classList.toggle("as-typed", !typeMode);
    setAttr(out, "lang", typeMode ? la.bcp47 : li.bcp47);
    setAttr(out, "dir", typeMode ? la.dir : li.dir);
    out.classList.toggle("as-typed", typeMode);
    if ($("#pair").value !== conv.pair) $("#pair").value = conv.pair;
    setHTML($("#conv-pairnote"), pairNote(p));
    drawKeyboard();

    var bits = [], lastKeys = [], nLost = 0, lostAll = [], ok = true;
    if (conv.cut) bits.push("Truncated to first " + int(MAX_CHARS) + " characters");
    try {
      if (typeMode) {
        var r = KeyConv.typeInfo(text, conv.pair);
        if (out.textContent !== r.text) out.textContent = r.text;
        lastKeys = r.lastKeys;
        lostAll = r.lost;
        nLost = r.lost.length;
        var n = cpCount(text), pass = cpCount(r.passthrough || "");
        bits.push(plural(n, "character", "characters"));
        if (pass) bits.push(int(pass) + " passed through unchanged");
        if (nLost) bits = bits.concat(lostNotes(r.lost, p));
        if (!pass && !nLost && n) bits.push("100% bijective physical keystrokes (0 bits lost)");
      } else {
        var d = KeyConv.decodeChecked(text, conv.pair);
        if (out.textContent !== d.text) out.textContent = d.text;
        var nd = cpCount(text);
        bits.push("Decoded " + plural(nd, "character", "characters") + " via exact inverse keymap");
        if (d.preimage === false) bits.push("input contains characters outside strict image; nearest preimage shown");
      }
    } catch (e) {
      ok = false;
      out.textContent = "";
      bits = ["Conversion error: " + esc(e && e.message || e)];
    }
    meta.innerHTML = bits.join(" · ");
    conv.last = { pair: conv.pair, dir: conv.dir, input: raw, conv: text, output: out.textContent, ok: ok,
                  lost: lostAll.some(function (e) { return e.kind === "empty"; }), keys: typeMode ? lastKeys : [] };
    markHits(conv.last.keys);
  }

  function keyLabel(k, p, lvl, a, m, dA, dI) {
    if (k.code === "SPCE") return "Space bar: space on both layouts";
    var name = "Key " + KeyConv.keyName(k.code) + (lvl ? " (Shift)" : "");
    function one(c, dead) { return c ? (dead ? "dead key " + c : c) : "empty"; }
    if (a === m && dA === dI) return name + ": " + one(a, dA) + " on both layouts";
    return name + ": " + one(m, dI) + " on " + p.intendedName + ", " + one(a, dA) + " on " + p.activeName;
  }

  function drawKeyboard() {
    var kb = $("#kbd"), p = pairInfo(conv.pair);
    if (!kb || !p) return;
    var lvl = conv.shift ? 1 : 0, sig = conv.pair + "|" + lvl;
    if (conv.kbdFor === sig) return;
    conv.kbdFor = sig;
    var li = langOf(p.intended), la = langOf(p.active), anyDead = false;
    kb.innerHTML = "";
    KeyConv.keyboard(conv.pair).forEach(function (row, ri) {
      var r = document.createElement("div");
      r.className = "kbd-row";
      function gap(cls) { var g = document.createElement("span"); g.className = cls; g.setAttribute("aria-hidden", "true"); r.appendChild(g); }
      if (ri === 2) gap("k-gap");
      if (ri === 3) gap("k-gap2");
      if (ri === 4) gap("k-gap3");
      row.forEach(function (k) {
        var b = document.createElement("button");
        var isSpace = k.code === "SPCE";
        var a = k.active[lvl] || "", m = k.intended[lvl] || "";
        var dA = !!(k.deadActive && k.deadActive[lvl]), dI = !!(k.deadIntended && k.deadIntended[lvl]);
        if (dA || dI) anyDead = true;
        b.type = "button";
        b.tabIndex = -1;
        b.className = "k" + (isSpace ? " k-space" : "") + (a === m ? " same" : "");
        b.innerHTML = isSpace ? '<span class="ks">Space</span>' :
          '<span class="ka' + (dA ? " dead" : "") + '"' + langAttrs(la) + ">" + esc(a) + "</span>" +
          '<span class="ki' + (dI ? " dead" : "") + '"' + langAttrs(li) + ">" + esc(m) + "</span>";
        b.setAttribute("data-code", k.code);
        b.setAttribute("aria-label", keyLabel(k, p, lvl, a, m, dA, dI));
        b.addEventListener("click", function () {
          rove(b);
          if (isSpace) { insertAtCursor(" "); return; }
          var typeMode = conv.dir === "type", ch = typeMode ? m : a, dead = typeMode ? dI : dA;
          if (ch && !dead) insertAtCursor(ch);
        });
        r.appendChild(b);
      });
      if (ri === 4) gap("k-gap3");
      kb.appendChild(r);
    });
    fitCaps(kb);
    var keys = $$(".k", kb);
    if (keys[0]) keys[0].tabIndex = 0;
    $("#kbd-legend").innerHTML = 'Each keycap shows <span class="lab-typed">top-left (vermilion)</span> on active ' + esc(p.activeName) +
      ' and <span class="lab-meant">bottom-right (ink)</span> on intended ' + esc(p.intendedName) + '. Click any keycap to type into the box above (highlighted key = last physical keystroke).' +
      (anyDead ? ' <span class="kbd-dead">Dotted underline</span> = dead key.' : "");
  }

  function fitCaps(kb) {
    if (!window.matchMedia || !window.matchMedia("(max-width: 560px)").matches) return;
    var fix = [];
    $$(".ka, .ki", kb).forEach(function (sp) {
      var w = sp.clientWidth, sw = sp.scrollWidth;
      if (w > 4 && sw > w + 1) fix.push([sp, parseFloat(getComputedStyle(sp).fontSize) * (w - 2) / sw]);
    });
    fix.forEach(function (f) { f[0].style.fontSize = Math.max(7, Math.floor(f[1] * 10) / 10) + "px"; });
  }

  var lastW = window.innerWidth, resizeT = 0;
  window.addEventListener("resize", function () {
    clearTimeout(resizeT);
    resizeT = setTimeout(function () {
      if (window.innerWidth === lastW || !PAIRS.length) return;
      lastW = window.innerWidth;
      conv.kbdFor = "";
      drawKeyboard();
      markHits(conv.last && conv.last.keys || []);
    }, 150);
  });

  function markHits(keys) {
    var want = {};
    (keys || []).forEach(function (k) { want[k.code] = true; });
    $$("#kbd .k").forEach(function (b) { b.classList.toggle("hit", !!want[b.getAttribute("data-code")]); });
  }
  function rove(b) { $$("#kbd .k").forEach(function (x) { x.tabIndex = x === b ? 0 : -1; }); }
  function kbdNav(e) {
    var b = e.target && e.target.closest ? e.target.closest(".k") : null;
    if (!b) return;
    var rows = $$("#kbd .kbd-row").map(function (r) { return $$(".k", r); });
    var ri = -1, ki = -1;
    rows.forEach(function (r, i) { var j = r.indexOf(b); if (j >= 0) { ri = i; ki = j; } });
    if (ri < 0) return;
    var to = null;
    if (e.key === "ArrowLeft") to = rows[ri][ki - 1];
    else if (e.key === "ArrowRight") to = rows[ri][ki + 1];
    else if (e.key === "Home") to = rows[ri][0];
    else if (e.key === "End") to = rows[ri][rows[ri].length - 1];
    else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      var r2 = rows[ri + (e.key === "ArrowUp" ? -1 : 1)];
      if (r2) {
        var x = b.getBoundingClientRect(), cx = x.left + x.width / 2, best = Infinity;
        r2.forEach(function (c) { var y = c.getBoundingClientRect(), dd = Math.abs(y.left + y.width / 2 - cx); if (dd < best) { best = dd; to = c; } });
      }
    } else return;
    e.preventDefault();
    if (to) { rove(to); to.focus(); }
  }

  function insertAtCursor(ch) {
    var t = $("#conv-in");
    var s = t.selectionStart != null ? t.selectionStart : t.value.length, e = t.selectionEnd != null ? t.selectionEnd : s;
    t.value = t.value.slice(0, s) + ch + t.value.slice(e);
    var pos = s + ch.length;
    try { t.setSelectionRange(pos, pos); } catch (er) {}
    capBox();
    conv.fromPreset = false;
    conv.touched = true;
    schedule(true);
  }

  function boot() {
    Promise.all([loadJSON("keymaps"), loadJSON("presets").catch(function () { return null; })]).then(function (r) {
      KM = r[0]; PRE = r[1];
      KeyConv.init(KM);
      initConverter();
    }).catch(function (e) {
      console.warn(e);
      var box = $("#conv");
      if (box) box.hidden = true;
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
