/* Interactive visualisations for the English full-study page:
   theme switcher, scroll progress bar, subword fragmentation comparator, and 3 measured SVG figures. */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };

  function initThemeAndProgress() {
    var btn = $("#theme-btn"), txt = $("#theme-txt"), root = document.documentElement;
    var order = ["auto", "light", "dark"];
    var labels = { auto: "Auto", light: "Light", dark: "Dark" };
    function syncLabel() {
      var cur = root.getAttribute("data-theme") || "auto";
      if (!labels[cur]) cur = "auto";
      if (txt) txt.textContent = labels[cur];
      if (btn) btn.setAttribute("aria-label", "Colour theme: " + labels[cur] + " (click to cycle)");
    }
    if (btn) {
      syncLabel();
      btn.addEventListener("click", function () {
        var cur = root.getAttribute("data-theme") || "auto";
        var next = order[(order.indexOf(cur) + 1) % order.length];
        root.setAttribute("data-theme", next);
        try {
          if (next === "auto") localStorage.removeItem("theme");
          else localStorage.setItem("theme", next);
        } catch (e) {}
        syncLabel();
      });
    }
    var rect = $("#prog-rect");
    if (rect) {
      var onScroll = function () {
        var h = document.documentElement.scrollHeight - window.innerHeight;
        var w = h > 20 ? Math.min(1000, Math.max(0, Math.round((window.scrollY / h) * 1000))) : 0;
        rect.setAttribute("width", String(w));
      };
      window.addEventListener("scroll", onScroll, { passive: true });
      onScroll();
    }
  }

  var TOK_CASES = {
    ru: {
      note: "Russian ЙЦУКЕН typed on US QWERTY (ru>us): zero bits are lost, yet BPE merges the shifted Latin characters into unrelated English bigrams. Conversely, forcing single-character splits destroys the multi-character subword embeddings that modern models rely on.",
      rows: [
        { cls: "", title: "① Native input (привет, как дела?)", meta: "Intact Cyrillic stem tokens · Qwen4-35B accuracy 92.0%", chips: ["привет", ",", " как", " дела", "?"] },
        { cls: "is-wrong", title: "② Wrong-layout output (ghbdtn, rfr ltkf?)", meta: "Greedily merged into alien ASCII fragments · drops to 48.0% (−44.0 pp)", chips: ["gh", "bd", "tn", ",", " rf", "r", " lt", "kf", "?"] },
        { cls: "is-spaced", title: "③ Counterfactual: disable BPE merges / split into single characters", meta: "Prevents wrong merges but destroys subword semantics · Qwen3.5-2B −0.5 pp wrong-layout, −19.0 pp clean native (p=4.1e-5)", chips: ["g", "h", "b", "d", "t", "n", ",", "r", "f", "r", "l", "t", "k", "f", "?"] },
        { cls: "is-restored", title: "④ Sub-millisecond finite-orbit restoration (< 1 ms CPU)", meta: "Inverts back to native Cyrillic stems pre-tokeniser · full accuracy at 1× tokens", chips: ["привет", ",", " как", " дела", "?"] }
      ]
    },
    en: {
      note: "English shifted one key right (us_shr>us): both input and output are pure ASCII Latin characters, ruling out cross-script pretraining scarcity. Span survival drops to 33.7%, collapsing Qwen4-35B from 98.0% to 38.0% (and DeepSeek-V4-Pro-9B from 98.0% to 18.0%).",
      rows: [
        { cls: "", title: "① Native English (Golf is a game...)", meta: "Single whole-word tokens · Qwen4-35B accuracy 98.0%", chips: ["Golf", " is", " a", " game", " in", " which"] },
        { cls: "is-wrong", title: "② Shifted 1 key right (Hp;g od s hs,r...)", meta: "Punctuation keys (; ,) fracture word spans · Qwen4-35B drops to 38.0% (−60.0 pp)", chips: ["Hp", ";", "g", " od", " s", " hs", ",", "r", " om", " ejo", "vj"] },
        { cls: "is-spaced", title: "③ Counterfactual: character-spaced split", meta: "Forces letter-by-letter composition in attention · GPT-6.2 Sol drops a further −14.0 pp (p=0.029)", chips: ["H", "p", ";", "g", "o", "d", "s", "h", "s", ",", "r"] },
        { cls: "is-restored", title: "④ Sub-millisecond finite-orbit restoration (< 1 ms CPU)", meta: "Exact inverse permutation restores whole English tokens · returns to 98.0%", chips: ["Golf", " is", " a", " game", " in", " which"] }
      ]
    },
    ko: {
      note: "Korean 2-Set Hangul (ko>us): the OS composes consonant and vowel keystrokes into syllable blocks via a finite-state automaton (ㅎ+ㅏ+ㄴ → 한). On US QWERTY, syllables flatten into Latin streams, inflating token count >2× and collapsing reading comprehension.",
      rows: [
        { cls: "", title: "① Native Korean (안녕하세요)", meta: "Intact Hangul syllable blocks · Qwen4-35B Belebele accuracy 94.0%", chips: ["안녕", "하세요"] },
        { cls: "is-wrong", title: "② Wrong-layout output (dkssudgktpdy)", meta: "Syllable boundaries vanish into arbitrary ASCII bigrams · drops to 34.0% (−60.0 pp)", chips: ["dk", "ss", "ud", "gk", "tp", "dy"] },
        { cls: "is-spaced", title: "③ Counterfactual: single-letter split", meta: "Loses syllable-block priors; attention cannot simulate Hangul automata at full sentence scale", chips: ["d", "k", "s", "s", "u", "d", "g", "k", "t", "p", "d", "y"] },
        { cls: "is-restored", title: "④ Sub-millisecond finite-orbit restoration (with 2-Set inverse automaton)", meta: "Deterministically reconstructs Hangul syllable blocks pre-tokeniser · zero training", chips: ["안녕", "하세요"] }
      ]
    }
  };

  function initTokDemo() {
    var tabs = $$("[data-tok-case]"), rowsBox = $("#tok-rows"), noteBox = $("#tok-note");
    if (!tabs.length || !rowsBox) return;
    function render(key) {
      var d = TOK_CASES[key] || TOK_CASES.ru;
      tabs.forEach(function (b) {
        var on = b.getAttribute("data-tok-case") === key;
        b.setAttribute("aria-pressed", on ? "true" : "false");
      });
      if (noteBox) noteBox.textContent = d.note;
      rowsBox.innerHTML = d.rows.map(function (r) {
        var chips = r.chips.map(function (c) { return '<span class="tchip">' + esc(c) + "</span>"; }).join("");
        return '<div class="tok-row ' + r.cls + '">' +
          '<div class="tok-head"><strong>' + esc(r.title) + '</strong><span>' + esc(r.meta) + "</span></div>" +
          '<div class="tok-chips">' + chips + "</div></div>";
      }).join("");
    }
    tabs.forEach(function (b) {
      b.addEventListener("click", function () { render(b.getAttribute("data-tok-case")); });
    });
    render("ru");
  }

  function svgWrap(w, h, inner, label) {
    return '<svg viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="' + esc(label) + '">' + inner + "</svg>";
  }

  function initFig1() {
    var box = $("#fig1-body"), cap = $("#fig1-cap"), btns = $$("[data-fig1]");
    if (!box || !btns.length) return;

    function drawEffects() {
      var items = [
        { name: "C1 Layout disclosure ((b) − (b'))", pool: 8.1, lo: 6.5, hi: 9.7, off: 3.0, tag: "reasoning off: +3.0 pp" },
        { name: "C2 Real vs random keymap ((a) − (d))", pool: 16.2, lo: 14.0, hi: 18.2, off: 3.7, tag: "reasoning off: +3.7 pp" },
        { name: "C3 Full key-by-key table ((f) − (f0))", pool: 19.9, lo: 18.0, hi: 21.7, off: 2.8, tag: "reasoning off: +2.8 pp" },
        { name: "C4 Test-time reasoning (5 matched pairs)", pool: 15.8, lo: 12.8, hi: 18.8, off: null, tag: "cost: 67.08× geom. tokens" },
        { name: "S3 Memorised pairing interaction (off)", pool: 14.7, lo: 10.8, hi: 18.6, off: null, tag: "general composition: −1.2 pp" },
        { name: "S1 2-call self-transcription vs gap", pool: 6.7, lo: 4.1, hi: 9.3, off: null, gap: 44.7, tag: "44.7 pp residual decoding gap" }
      ];
      var W = 880, H = 296, L = 278, R = 640, maxV = 50;
      var xOf = function (v) { return L + (Math.max(0, v) / maxV) * (R - L); };
      var out = [];
      [0, 10, 20, 30, 40, 50].forEach(function (t) {
        var x = xOf(t);
        out.push('<line x1="' + x + '" y1="24" x2="' + x + '" y2="270" stroke="var(--rule-2)" stroke-width="1"/>');
        out.push('<text x="' + x + '" y="17" text-anchor="middle" font-size="11.5" fill="var(--ink-3)" font-family="var(--mono)">+' + t + " pp</text>");
      });
      out.push('<line x1="' + xOf(0) + '" y1="24" x2="' + xOf(0) + '" y2="270" stroke="var(--ink-3)" stroke-width="1.2"/>');

      items.forEach(function (d, i) {
        var y = 48 + i * 39;
        out.push('<text x="' + (L - 12) + '" y="' + (y + 4) + '" text-anchor="end" font-size="12.2" font-weight="600" fill="var(--ink)">' + esc(d.name) + "</text>");
        if (d.gap) {
          out.push('<rect x="' + xOf(0) + '" y="' + (y - 9) + '" width="' + (xOf(d.gap) - xOf(0)) + '" height="18" rx="3" fill="var(--typed-bg)" stroke="var(--typed)" stroke-dasharray="3 2"/>');
        }
        out.push('<rect x="' + xOf(0) + '" y="' + (y - 9) + '" width="' + (xOf(d.pool) - xOf(0)) + '" height="18" rx="3" fill="var(--told)"/>');
        out.push('<line x1="' + xOf(d.lo) + '" y1="' + y + '" x2="' + xOf(d.hi) + '" y2="' + y + '" stroke="var(--ink)" stroke-width="2"/>');
        if (d.off != null) {
          out.push('<circle cx="' + xOf(d.off) + '" cy="' + y + '" r="5" fill="var(--typed)" stroke="var(--card)" stroke-width="1.5"/>');
        }
        var tx = Math.max(xOf(d.gap || d.hi) + 10, xOf(d.pool) + 12);
        out.push('<text x="' + tx + '" y="' + (y + 4) + '" font-size="11.4" fill="var(--ink-2)" font-family="var(--mono)">+' + d.pool.toFixed(1) + " pp · " + esc(d.tag) + "</text>");
      });
      out.push('<text x="440" y="288" text-anchor="middle" font-size="11.2" fill="var(--ink-2)">Legend: blue bar = pooled effect (black line = 95% CI); vermilion dot = reasoning-off subset; dashed red box = 44.7 pp residual decoding gap.</text>');
      box.innerHTML = svgWrap(W, H, out.join(""), "Stage-1 preregistered contrast effects");
      cap.innerHTML = '<strong>Figure 1 (Preregistered Clue Ladder &amp; Probes)</strong>: Across <code>64,800 / 64,800</code> completed calls (all C1–C4 <i>p</i><sub>Holm</sub> &lt; 0.001), pasting the complete key-by-key lookup table into the prompt (C3) yields just <strong>+2.8 pp</strong> when reasoning is off—demonstrating that a single forward pass cannot compose an explicit character bijection across fractured subwords.';
    }

    function drawRefusals() {
      var rows = [
        { m: "GPT-6.3 Astra High (day-0, 16K cap hit on d)", blk: 85.4, rest: 91.7, note: "85.4% hit 16K output cap (341× token bloat)" },
        { m: "GPT-6.2 Astra High (16K cap exhaustion on d)", blk: 68.8, rest: 87.5, note: "68.8% hit 16K output cap (555× token bloat)" },
        { m: "Gemini 4 Carbon High (random map d)", blk: 61.2, rest: 93.8, note: "61.2% blocked by safety filter as suspected cipher" },
        { m: "Gemini 4 Carbon High (real layout a)", blk: 38.8, rest: 93.8, note: "38.8% blocked by content safety filter" },
        { m: "Claude Opus 5.5 (peak cross-script d)", blk: 27.1, rest: 95.8, note: "27.1% refused as suspected encoded jailbreak" },
        { m: "All 7 flagships with <1 ms turn-pooled restore", blk: 0.0, rest: 92.8, note: "0.0% false blocks · ~0.7–1.2× normal token cost" }
      ];
      var W = 880, H = 304, L = 278, R = 630;
      var xOf = function (v) { return L + (v / 100) * (R - L); };
      var out = [];
      [0, 25, 50, 75, 100].forEach(function (t) {
        var x = xOf(t);
        out.push('<line x1="' + x + '" y1="22" x2="' + x + '" y2="282" stroke="var(--rule-2)" stroke-width="1"/>');
        out.push('<text x="' + x + '" y="16" text-anchor="middle" font-size="11.5" fill="var(--ink-3)" font-family="var(--mono)">' + t + "%</text>");
      });
      rows.forEach(function (r, i) {
        var y = 46 + i * 42;
        var isClean = i === rows.length - 1;
        out.push('<text x="' + (L - 12) + '" y="' + (y + 4) + '" text-anchor="end" font-size="12.2" font-weight="600" fill="var(--ink)">' + esc(r.m) + "</text>");
        if (isClean) {
          out.push('<rect x="' + xOf(0) + '" y="' + (y - 9) + '" width="' + (xOf(r.rest) - xOf(0)) + '" height="18" rx="3" fill="var(--rest)"/>');
          out.push('<text x="' + (xOf(r.rest) + 8) + '" y="' + (y + 4) + '" font-size="11.4" fill="var(--rest)" font-weight="600">' + esc(r.note) + "</text>");
        } else {
          out.push('<rect x="' + xOf(0) + '" y="' + (y - 9) + '" width="' + (xOf(r.blk) - xOf(0)) + '" height="18" rx="3" fill="var(--typed)"/>');
          out.push('<text x="' + (xOf(r.blk) + 8) + '" y="' + (y + 4) + '" font-size="11.4" fill="var(--ink-2)">' + esc(r.note) + "</text>");
        }
      });
      box.innerHTML = svgWrap(W, H, out.join(""), "Frontier cipher-refusal false positives and cap exhaustion");
      cap.innerHTML = '<strong>Figure 1 (Collateral Failures on Dec-2026 Closed Flagships)</strong>: Under strict zero-fallback provider API evaluation, benign wrong-layout text triggers false-positive "encoded cipher / jailbreak" refusals (<code>27.1%–61.2%</code>) or exhausts 16K reasoning budgets at hundreds-fold token cost. Pre-tokeniser restoration eliminates both failure modes.';
    }

    btns.forEach(function (b) {
      b.addEventListener("click", function () {
        var mode = b.getAttribute("data-fig1");
        btns.forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
        if (mode === "refusals") drawRefusals(); else drawEffects();
      });
    });
    drawEffects();
  }

  function initFig2() {
    var box = $("#fig2-body"), cap = $("#fig2-cap"), btns = $$("[data-fig2]");
    if (!box || !btns.length) return;

    function drawSpan29() {
      var pts = [
        { lbl: "German QWERTZ", span: 89.5, drop: -2, dx: -10, dy: -10, anchor: "end" },
        { lbl: "French AZERTY", span: 57.8, drop: 10, dx: 9, dy: -6 },
        { lbl: "Hindi", span: 47.1, drop: 46, dx: 9, dy: -5 },
        { lbl: "Russian ЙЦУКЕН", span: 42.1, drop: 44, dx: 9, dy: 14 },
        { lbl: "Hebrew", span: 40.8, drop: 46, dx: 9, dy: -6 },
        { lbl: "Armenian", span: 37.4, drop: 64, dx: 9, dy: -4 },
        { lbl: "Bengali", span: 37.2, drop: 56, dx: 9, dy: 4 },
        { lbl: "Bulgarian", span: 36.9, drop: 52, dx: -9, dy: 4, anchor: "end" },
        { lbl: "Standard Arabic", span: 34.0, drop: 46, dx: -9, dy: 12, anchor: "end" },
        { lbl: "English 1-Key Shift", span: 33.7, drop: 60, dx: -9, dy: -8, anchor: "end", hi: true }
      ];
      var W = 880, H = 300, L = 86, R = 825, T = 26, B = 248;
      var xOf = function (s) { return L + ((s - 25) / 70) * (R - L); };
      var yOf = function (d) { return B - ((d + 6) / 76) * (B - T); };
      var out = [];
      [30, 45, 60, 75, 90].forEach(function (sx) {
        var x = xOf(sx);
        out.push('<line x1="' + x + '" y1="' + T + '" x2="' + x + '" y2="' + B + '" stroke="var(--rule-2)"/>');
        out.push('<text x="' + x + '" y="' + (B + 18) + '" text-anchor="middle" font-size="11.5" fill="var(--ink-3)" font-family="var(--mono)">' + sx + "%</text>");
      });
      [0, 20, 40, 60].forEach(function (dy) {
        var y = yOf(dy);
        out.push('<line x1="' + L + '" y1="' + y + '" x2="' + R + '" y2="' + y + '" stroke="var(--rule-2)"/>');
        out.push('<text x="' + (L - 10) + '" y="' + (y + 4) + '" text-anchor="end" font-size="11.5" fill="var(--ink-3)" font-family="var(--mono)">−' + dy + " pp</text>");
      });
      out.push('<line x1="' + xOf(30) + '" y1="' + yOf(58) + '" x2="' + xOf(90) + '" y2="' + yOf(0) + '" stroke="var(--told)" stroke-width="2" stroke-dasharray="6 4"/>');
      out.push('<text x="' + xOf(64) + '" y="' + (yOf(16) - 10) + '" font-size="12" font-weight="600" fill="var(--told)">20 unique XKB maps: r = −0.72 (26 pairs: r = −0.70)</text>');

      pts.forEach(function (p) {
        var cx = xOf(p.span), cy = yOf(p.drop);
        out.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + (p.hi ? 6.5 : 5) + '" fill="' + (p.hi ? "var(--typed)" : "var(--ink)") + '" stroke="var(--card)" stroke-width="1.5"/>');
        out.push('<text x="' + (cx + p.dx) + '" y="' + (cy + p.dy) + '" text-anchor="' + (p.anchor || "start") + '" font-size="11.8" font-weight="' + (p.hi ? "700" : "500") + '" fill="' + (p.hi ? "var(--typed)" : "var(--ink)") + '">' + esc(p.lbl) + "</text>");
      });
      out.push('<text x="' + ((L + R) / 2) + '" y="288" text-anchor="middle" font-size="12" fill="var(--ink-2)">X-axis: Subword Span Survival (%) · Y-axis: Reading Comprehension Accuracy Drop (pp)</text>');
      box.innerHTML = svgWrap(W, H, out.join(""), "29-language span survival vs accuracy drop");
      cap.innerHTML = '<strong>Figure 2A (Cross-Lingual Span Collapse &amp; Non-Latin Plateau)</strong>: Across <code>29</code> Belebele languages (<code>26</code> letter-bijective pairs nested within <code>20</code> distinct physical XKB maps, <code>5,800</code> calls), span survival separates subword-preserving/phonetic maps from a <code>34–64 pp</code> non-Latin drop plateau (unique maps: <i>r</i><sub>20</sub> = −0.72 on <code>Qwen4-35B</code>, <i>r</i><sub>20</sub> = −0.69 on <code>DeepSeek-V4-Pro-9B</code>; within 15 non-Latin maps <i>r</i> = −0.07). Pure-ASCII <strong>English 1-Key Shift</strong> drops <code>−60.0 pp</code>.';
    }

    function drawCounterfactual() {
      var rows = [
        { name: "Qwen3.5-2B: string-preserving char IDs on wrong layout", diff: -0.5, note: "26.0% → 25.5% (N=200, p = 0.87; misses +13.0 pp gate)" },
        { name: "Qwen3.5-2B: string-preserving char IDs on NATIVE text", diff: -19.0, note: "58.5% → 39.5% (N=200, p = 4.1e-5; zero spaces added!)", warn: true },
        { name: "GPT-6.2 Sol: space-separated wrong-layout characters", diff: -14.0, note: "61.0% → 47.0% (p = 0.029; breaks local context)" },
        { name: "Qwen4-35B: space-separating clean NATIVE text", diff: -21.5, note: "85.0% → 63.5% (p = 4.2e-9; subwords are essential!)", warn: true },
        { name: "GPT-6.2 Sol: <1 ms finite-orbit front-end restore", diff: 21.0, note: "61.0% → 82.0% (p = 0.0001; restores native subwords)", good: true },
        { name: "Qwen4-35B: <1 ms finite-orbit front-end restore", diff: 25.5, note: "38.0% → 63.5% (p = 7.3e-8; blind single-item)", good: true }
      ];
      var W = 880, H = 292, L = 308, Z = 472, R = 638;
      var xOf = function (v) { return Z + (v / 30) * (R - Z); };
      var out = [];
      [-20, -10, 0, 10, 20, 30].forEach(function (t) {
        var x = xOf(t);
        out.push('<line x1="' + x + '" y1="22" x2="' + x + '" y2="262" stroke="var(--rule-2)"/>');
        out.push('<text x="' + x + '" y="16" text-anchor="middle" font-size="11.5" fill="var(--ink-3)" font-family="var(--mono)">' + (t > 0 ? "+" + t : t) + " pp</text>");
      });
      out.push('<line x1="' + Z + '" y1="22" x2="' + Z + '" y2="262" stroke="var(--ink)" stroke-width="1.3"/>');
      rows.forEach(function (r, i) {
        var y = 44 + i * 39;
        var x0 = Math.min(Z, xOf(r.diff)), w = Math.abs(xOf(r.diff) - Z);
        var col = r.good ? "var(--rest)" : (r.warn ? "var(--typed)" : "var(--ink-3)");
        out.push('<text x="' + (L - 10) + '" y="' + (y + 4) + '" text-anchor="end" font-size="12" font-weight="600" fill="var(--ink)">' + esc(r.name) + "</text>");
        out.push('<rect x="' + x0 + '" y="' + (y - 9) + '" width="' + w + '" height="18" rx="3" fill="' + col + '"/>');
        var tx = r.diff >= 0 ? (xOf(r.diff) + 8) : (Z + 8);
        out.push('<text x="' + tx + '" y="' + (y + 4) + '" font-size="11.2" fill="var(--ink-2)">' + esc(r.note) + "</text>");
      });
      box.innerHTML = svgWrap(W, H, out.join(""), "Counterfactual single-character split falsification");
      cap.innerHTML = '<strong>Figure 2B (Matched 2×2 Character-ID &amp; Spacing Controls)</strong>: String-preserving character-atomic IDs (zero spaces added) miss our 40% recovery gate on wrong-layout text (<code>−0.5 pp</code>) and drop clean native <code>Qwen3.5-2B</code> QA by <strong>−19.0 pp</strong> (<i>p</i> = 4.1 × 10<sup>−5</sup>; native spacing drops <code>Qwen4-35B</code> by <strong>−21.5 pp</strong>)—consistent with Two-Sided Representation Lock.';
    }

    function drawWhitebox() {
      var wb = [
        { m: "Bolmo-1B (tokeniser-free Byte-Latent)", raw: 10.0, rest: 100.0, hi: true },
        { m: "LFM2.5-1.2B (Liquid hybrid state-space)", raw: 8.1, rest: 100.0 },
        { m: "Qwen3.5-0.8B (0.8B dense Transformer)", raw: 10.0, rest: 100.0 },
        { m: "Gemma-4-E2B (2B dense Transformer)", raw: 3.8, rest: 100.0 },
        { m: "Qwen3.5-2B (2B dense Transformer)", raw: 5.6, rest: 100.0 },
        { m: "Gemma-4-E4B (4B dense Transformer)", raw: 8.8, rest: 100.0 },
        { m: "Qwen3.5-4B (4B dense Transformer)", raw: 8.8, rest: 100.0 },
        { m: "Qwen3.5-9B (9B dense Transformer)", raw: 13.8, rest: 100.0 },
        { m: "Gemma-4-12B (12B dense Transformer)", raw: 5.0, rest: 96.9 }
      ];
      var W = 880, H = 320, L = 285, R = 740;
      var xOf = function (v) { return L + (v / 100) * (R - L); };
      var out = [];
      [0, 25, 50, 75, 100].forEach(function (t) {
        var x = xOf(t);
        out.push('<line x1="' + x + '" y1="22" x2="' + x + '" y2="296" stroke="var(--rule-2)"/>');
        out.push('<text x="' + x + '" y="16" text-anchor="middle" font-size="11.5" fill="var(--ink-3)" font-family="var(--mono)">' + t + "%</text>");
      });
      wb.forEach(function (r, i) {
        var y = 42 + i * 30;
        out.push('<text x="' + (L - 12) + '" y="' + (y + 4) + '" text-anchor="end" font-size="12" font-weight="' + (r.hi ? "700" : "500") + '" fill="' + (r.hi ? "var(--typed)" : "var(--ink)") + '">' + esc(r.m) + "</text>");
        out.push('<line x1="' + xOf(r.raw) + '" y1="' + y + '" x2="' + xOf(r.rest) + '" y2="' + y + '" stroke="var(--rule)" stroke-width="3"/>');
        out.push('<circle cx="' + xOf(r.raw) + '" cy="' + y + '" r="5.5" fill="var(--typed)"/>');
        out.push('<rect x="' + (xOf(r.rest) - 5.5) + '" y="' + (y - 5.5) + '" width="11" height="11" rx="2" fill="var(--rest)"/>');
        out.push('<text x="' + (xOf(r.rest) + 10) + '" y="' + (y + 4) + '" font-size="11" font-family="var(--mono)" fill="var(--ink-2)">' + r.raw.toFixed(1) + "% → " + r.rest.toFixed(1) + "%</text>");
      });
      box.innerHTML = svgWrap(W, H, out.join(""), "9-model white-box hidden-state Retrieval@1");
      cap.innerHTML = '<strong>Figure 2C (9-Model White-Box Geometry &amp; Byte-Latent Architecture)</strong>: Parallel sentence nearest-neighbour <code>Retrieval@1</code> (160 pairs) in final hidden states is just <code>3.8%–13.8%</code> under wrong-layout text—<strong>including <code>10.0%</code> on vocabulary-free byte-latent <code>Bolmo-1B</code></strong>—and rebounds to <code>96.9%–100.0%</code> after front-end restoration (linear CKA <code>0.527 → 0.995</code>).';
    }

    btns.forEach(function (b) {
      b.addEventListener("click", function () {
        var m = b.getAttribute("data-fig2");
        btns.forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
        if (m === "cf") drawCounterfactual();
        else if (m === "wb") drawWhitebox();
        else drawSpan29();
      });
    });
    drawSpan29();
  }

  function initFig3() {
    var box = $("#fig3-body"), cap = $("#fig3-cap"), btns = $$("[data-fig3]");
    if (!box || !btns.length) return;

    function drawPareto() {
      var models = [
        { m: "Qwen3.5-0.8B (0.8B)", raw: 26.25, rest: 40.42, nat: 49.17 },
        { m: "Gemma-4-E2B (2B)", raw: 26.25, rest: 47.08, nat: 62.50 },
        { m: "Qwen3.5-2B (2B)", raw: 19.58, rest: 49.17, nat: 62.08 },
        { m: "Gemma-4-E4B (4B)", raw: 30.83, rest: 53.33, nat: 79.17 },
        { m: "Qwen3.5-4B (4B)", raw: 26.67, rest: 56.25, nat: 77.50 },
        { m: "DeepSeek-V4-Pro (9B)", raw: 14.58, rest: 80.00, nat: 81.67, turn: true },
        { m: "Gemma-4-26B (MoE)", raw: 31.67, rest: 83.75, nat: 85.83, turn: true },
        { m: "Qwen4-35B-A3B (35B)", raw: 25.42, rest: 85.00, nat: 84.17, turn: true }
      ];
      var W = 880, H = 316, L = 205, R = 675;
      var xOf = function (v) { return L + (v / 100) * (R - L); };
      var out = [];
      [0, 25, 50, 75, 100].forEach(function (t) {
        var x = xOf(t);
        out.push('<line x1="' + x + '" y1="26" x2="' + x + '" y2="282" stroke="var(--rule-2)"/>');
        out.push('<text x="' + x + '" y="18" text-anchor="middle" font-size="11.5" fill="var(--ink-3)" font-family="var(--mono)">' + t + "%</text>");
      });
      var x35 = xOf(25.42);
      out.push('<line x1="' + x35 + '" y1="26" x2="' + x35 + '" y2="282" stroke="var(--typed)" stroke-width="1.6" stroke-dasharray="5 3"/>');
      out.push('<text x="' + (x35 + 5) + '" y="36" font-size="11" font-weight="700" fill="var(--typed)">Raw 35B Flagship (25.4%)</text>');

      models.forEach(function (r, i) {
        var y = 52 + i * 31;
        out.push('<text x="' + (L - 12) + '" y="' + (y + 4) + '" text-anchor="end" font-size="12.2" font-weight="600" fill="var(--ink)" font-family="var(--mono)">' + esc(r.m) + "</text>");
        out.push('<line x1="' + xOf(r.raw) + '" y1="' + y + '" x2="' + xOf(r.rest) + '" y2="' + y + '" stroke="var(--rest)" stroke-width="2.5"/>');
        out.push('<circle cx="' + xOf(r.nat) + '" cy="' + y + '" r="5" fill="var(--card)" stroke="var(--ink)" stroke-width="1.8"/>');
        out.push('<circle cx="' + xOf(r.raw) + '" cy="' + y + '" r="5" fill="var(--typed)"/>');
        out.push('<rect x="' + (xOf(r.rest) - 5.5) + '" y="' + (y - 5.5) + '" width="11" height="11" rx="2" fill="var(--rest)"/>');
        out.push('<text x="' + (xOf(Math.max(r.rest, r.nat)) + 10) + '" y="' + (y + 4) + '" font-size="11" font-family="var(--mono)" fill="var(--ink-2)">' + r.raw.toFixed(1) + "% → " + r.rest.toFixed(1) + "%" + (r.turn ? " (turn-pooled)" : "") + "</text>");
      });
      out.push('<text x="' + L + '" y="304" font-size="11.2" fill="var(--ink-2)">Legend: vermilion dot = raw wrong-layout; green square = &lt;1 ms front-end restored; hollow ring = clean native ceiling.</text>');
      box.innerHTML = svgWrap(W, H, out.join(""), "0.8B to 35B Pareto inversion chart");
      cap.innerHTML = '<strong>Figure 3A (Cross-Scale Pareto Inversion)</strong>: Across 2026 open models (<code>N=240</code>), a <code>0.8B</code> model (44× smaller) paired with sub-millisecond CPU front-end restoration reaches <strong>40.42%</strong> (<code>2B</code>: <strong>49.17%</strong>, <code>4B</code>: <strong>56.25%</strong>), outperforming raw <code>Qwen4-35B-A3B</code> (<strong>25.42%</strong>). Turn-level pooling restores <code>9B–35B</code> models to native parity (<code>80.0%–85.0%</code>).';
    }

    function drawExam() {
      var rows = [
        { m: "GPT-6.3 Astra (day-0, reasoning off)", nat: 80.0, raw: 53.3, rnd: 38.3, rest: 77.5 },
        { m: "GPT-6.3 Astra (day-0, high 16K cap)", nat: 79.2, raw: 56.2, rnd: 6.2, rest: 75.0 },
        { m: "GPT-6.2 Astra (reasoning off)", nat: 76.7, raw: 47.5, rnd: 35.8, rest: 75.8 },
        { m: "GPT-6.2 Sol (reasoning off)", nat: 80.0, raw: 53.3, rnd: 34.2, rest: 76.7 },
        { m: "GPT-6.2 Astra (high, 16K cap)", nat: 79.2, raw: 54.2, rnd: 8.3, rest: 79.2 },
        { m: "Qwen4-35B-A3B (local zero-fallback)", nat: 68.3, raw: 25.0, rnd: 26.7, rest: 65.4 },
        { m: "DeepSeek-V4-Pro-9B (local)", nat: 59.6, raw: 30.0, rnd: 26.2, rest: 56.7 }
      ];
      var W = 880, H = 342, L = 256, R = 685;
      var xOf = function (v) { return L + (v / 100) * (R - L); };
      var out = [];
      [0, 25, 50, 75, 100].forEach(function (t) {
        var x = xOf(t);
        out.push('<line x1="' + x + '" y1="22" x2="' + x + '" y2="308" stroke="var(--rule-2)"/>');
        out.push('<text x="' + x + '" y="16" text-anchor="middle" font-size="11.5" fill="var(--ink-3)" font-family="var(--mono)">' + t + "%</text>");
      });
      rows.forEach(function (r, i) {
        var y = 46 + i * 38;
        out.push('<text x="' + (L - 12) + '" y="' + (y + 4) + '" text-anchor="end" font-size="12" font-weight="600" fill="var(--ink)">' + esc(r.m) + "</text>");
        out.push('<line x1="' + xOf(r.rnd) + '" y1="' + y + '" x2="' + xOf(r.rest) + '" y2="' + y + '" stroke="var(--rule)" stroke-width="2.5"/>');
        out.push('<circle cx="' + xOf(r.rnd) + '" cy="' + y + '" r="4.5" fill="var(--ink-3)"/>');
        out.push('<circle cx="' + xOf(r.raw) + '" cy="' + y + '" r="5.5" fill="var(--typed)"/>');
        out.push('<rect x="' + (xOf(r.rest) - 5.5) + '" y="' + (y - 5.5) + '" width="11" height="11" rx="2" fill="var(--rest)"/>');
        out.push('<circle cx="' + xOf(r.nat) + '" cy="' + y + '" r="5" fill="none" stroke="var(--ink)" stroke-width="1.8"/>');
        out.push('<text x="' + (xOf(Math.max(r.rest, r.nat)) + 10) + '" y="' + (y + 4) + '" font-size="11" font-family="var(--mono)" fill="var(--ink-2)">raw ' + r.raw.toFixed(1) + "% → rest. " + r.rest.toFixed(1) + "%</text>");
      });
      out.push('<text x="' + L + '" y="328" font-size="11.2" fill="var(--ink-2)">Grey dot = random map (d) (GPT-6.3/6.2 Astra high hit 16K cap on 85.4%/83.3% of items, scoring 6.2%/8.3%); vermilion = real (a); green = turn-pooled restored.</text>');
      box.innerHTML = svgWrap(W, H, out.join(""), "Six-script professional exam suite results");
      cap.innerHTML = '<strong>Figure 3B (KeyShift-2026 Six-Script Academic &amp; Licensing Exams · 3,744 Calls incl. Day-0 GPT-6.3 Astra)</strong>: Combining Global-MMLU-Lite and INCLUDE-base-44 across Russian, Arabic, Hebrew, Armenian, Greek, and Korean. Blind turn-pooled restoration detects <code>97.5%</code> of items without language tags and restores near-native exam accuracy.';
    }

    function drawRetrieval() {
      var rows = [
        { m: "BGE-M3 Multilingual (Recall@10)", nat: 96.83, raw: 4.02, rest: 94.56 },
        { m: "BGE-M3 Multilingual (Recall@1)", nat: 86.65, raw: 1.04, rest: 84.58 },
        { m: "BGE-M3 Multilingual (MRR@10)", nat: 90.17, raw: 1.80, rest: 88.03 },
        { m: "Qwen3-Embedding-0.6B (Recall@10)", nat: 93.29, raw: 8.03, rest: 91.16 }
      ];
      var W = 880, H = 236, L = 258, R = 705;
      var xOf = function (v) { return L + (v / 100) * (R - L); };
      var out = [];
      [0, 25, 50, 75, 100].forEach(function (t) {
        var x = xOf(t);
        out.push('<line x1="' + x + '" y1="22" x2="' + x + '" y2="210" stroke="var(--rule-2)"/>');
        out.push('<text x="' + x + '" y="16" text-anchor="middle" font-size="11.5" fill="var(--ink-3)" font-family="var(--mono)">' + t + "%</text>");
      });
      rows.forEach(function (r, i) {
        var y = 48 + i * 42;
        out.push('<text x="' + (L - 12) + '" y="' + (y + 4) + '" text-anchor="end" font-size="12" font-weight="600" fill="var(--ink)">' + esc(r.m) + "</text>");
        out.push('<line x1="' + xOf(r.raw) + '" y1="' + y + '" x2="' + xOf(r.rest) + '" y2="' + y + '" stroke="var(--rest)" stroke-width="3"/>');
        out.push('<circle cx="' + xOf(r.raw) + '" cy="' + y + '" r="5.5" fill="var(--typed)"/>');
        out.push('<rect x="' + (xOf(r.rest) - 5.5) + '" y="' + (y - 5.5) + '" width="11" height="11" rx="2" fill="var(--rest)"/>');
        out.push('<circle cx="' + xOf(r.nat) + '" cy="' + y + '" r="5" fill="none" stroke="var(--ink)" stroke-width="1.8"/>');
        out.push('<text x="' + (xOf(r.nat) + 10) + '" y="' + (y + 4) + '" font-size="11" font-family="var(--mono)" fill="var(--ink-2)">' + r.raw.toFixed(2) + "% → " + r.rest.toFixed(2) + "%</text>");
      });
      box.innerHTML = svgWrap(W, H, out.join(""), "Multilingual dense retrieval collapse and restoration");
      cap.innerHTML = '<strong>Figure 3C (Dense Retrieval Collapse &amp; Recovery · 3,087 Queries)</strong>: Wrong-layout queries collapse dense cosine similarity to <code>0.25–0.35</code>, dropping <code>BGE-M3</code> <code>Recall@10</code> from <code>96.83%</code> to <strong>4.02%</strong> (<code>Recall@1</code>: <code>1.04%</code>). Pre-encoder restoration recovers <strong>94.56%</strong> (cosine similarity <code>0.9826</code>).';
    }

    btns.forEach(function (b) {
      b.addEventListener("click", function () {
        var m = b.getAttribute("data-fig3");
        btns.forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
        if (m === "exam") drawExam();
        else if (m === "rag") drawRetrieval();
        else drawPareto();
      });
    });
    drawPareto();
  }

  function boot() {
    initThemeAndProgress();
    initTokDemo();
    initFig1();
    initFig2();
    initFig3();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
