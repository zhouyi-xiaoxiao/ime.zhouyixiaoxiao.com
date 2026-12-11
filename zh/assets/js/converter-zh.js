/* 浏览器端物理键位错位转换器（中文界面版）
   依赖 keyconv.js 与 data/keymaps.json、data/presets.json（离线/本地打开时自动回退至 .js）。
   全部计算在当前标签页内完成，零网络上报。 */
(function () {
  "use strict";
  var KM = null, PRE = null;
  var MAX_CHARS = 5000;
  var DEBOUNCE_MS = 100;
  var SHOW_CHARS = 8;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  function int(n) { return n == null ? "" : Number(n).toLocaleString("zh-CN"); }
  function cpCount(s) { var m = s.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g); return s.length - (m ? m.length : 0); }
  function firstCps(s, n) {
    var i = 0, k = 0;
    while (i < s.length && k < n) { var c = s.charCodeAt(i); i += (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length) ? 2 : 1; k++; }
    return s.slice(0, i);
  }
  function nfc(s) { try { return s.normalize ? s.normalize("NFC") : s; } catch (e) { return s; } }

  /* 57 种 XKB 布局与语言名中文化映射 */
  var LAYOUT_ZH = {
    "us": "美式英语（QWERTY）",
    "us_shr": "英语（双手整体右移一键）",
    "ru": "俄语（ЙЦУКЕН 标准）",
    "ru_phonetic": "俄语（音译 ЯВЕРТЫ）",
    "ua": "乌克兰语（标准）",
    "ua_phonetic": "乌克兰语（音译）",
    "bg": "保加利亚语（BDS 传统）",
    "bg_phonetic": "保加利亚语（传统音译）",
    "bg_bas_phonetic": "保加利亚语（2006 新音译）",
    "kz": "哈萨克语（西里尔）",
    "rs": "塞尔维亚语（西里尔）",
    "mk": "马其顿语",
    "il": "希伯来语（SI-1452）",
    "il_phonetic": "希伯来语（音译）",
    "ara": "阿拉伯语（101 键标准）",
    "ara_azerty": "阿拉伯语（北非 AZERTY）",
    "ir": "波斯语",
    "am": "亚美尼亚语（标准）",
    "am_phonetic": "亚美尼亚语（音译）",
    "gr": "希腊语",
    "ge": "格鲁吉亚语",
    "ko": "韩语（二套式 2-Set 字母拼合）",
    "th": "泰语（Kedmanee）",
    "de": "德语（QWERTZ）",
    "fr": "法语（AZERTY）",
    "in_deva": "印地语（天城文 InScript）",
    "in_ben": "孟加拉语（InScript）",
    "in_ben_probhat": "孟加拉语（Probhat）",
    "in_tam": "泰米尔语（InScript）",
    "in_tam99": "泰米尔语（Tamil 99）",
    "in_guj": "古吉拉特语（InScript）",
    "in_guru": "旁遮普语（古木基文 InScript）",
    "in_mal": "马拉雅拉姆语（InScript）",
    "in_kan": "卡纳达语（InScript）",
    "in_ori": "奥里亚语（InScript）",
    "in_tel": "泰卢固语（InScript）"
  };

  var LANG_ZH = {
    "English": "英语", "Russian": "俄语", "Ukrainian": "乌克兰语", "Bulgarian": "保加利亚语",
    "Kazakh": "哈萨克语", "Serbian": "塞尔维亚语", "Macedonian": "马其顿语",
    "Hebrew": "希伯来语", "Arabic": "阿拉伯语", "Moroccan Arabic": "摩洛哥阿拉伯语", "Persian": "波斯语",
    "Armenian": "亚美尼亚语", "Greek": "希腊语", "Georgian": "格鲁吉亚语",
    "Korean": "韩语", "Thai": "泰语", "German": "德语", "French": "法语",
    "Hindi": "印地语", "Bangla": "孟加拉语", "Tamil": "泰米尔语", "Gujarati": "古吉拉特语",
    "Punjabi": "旁遮普语", "Malayalam": "马拉雅拉姆语", "Kannada": "卡纳达语", "Odia": "奥里亚语", "Telugu": "泰卢固语"
  };

  function layoutZh(lid) {
    if (!lid) return "";
    if (LAYOUT_ZH[lid]) return LAYOUT_ZH[lid];
    var m = /^([a-z_]+)~s([123])$/.exec(lid);
    if (m) return (LAYOUT_ZH[m[1]] || m[1]) + " · 随机置换键表 #" + m[2];
    return (window.KeyConv && KeyConv.layoutName ? KeyConv.layoutName(lid) : lid);
  }

  function loadJSON(name) {
    function viaScript() {
      return new Promise(function (resolve, reject) {
        window.__IME_DATA__ = window.__IME_DATA__ || {};
        if (window.__IME_DATA__[name]) return resolve(window.__IME_DATA__[name]);
        var s = document.createElement("script");
        s.src = "../data/" + name + ".js";
        s.onload = function () { window.__IME_DATA__[name] ? resolve(window.__IME_DATA__[name]) : reject(new Error(name)); };
        s.onerror = function () { reject(new Error("无法加载 " + name)); };
        document.head.appendChild(s);
      });
    }
    if (location.protocol === "file:" || !window.fetch) return viaScript();
    return fetch("../data/" + name + ".json").then(function (r) { if (!r.ok) throw new Error(name); return r.json(); }).catch(viaScript);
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
    /* 为韩语二套式补充最具代表性的日常问候词置于首位 */
    if (pid === "ko>us") {
      list = [{ id: "ko-hello", lang: "ko", dir: "ltr", langName: "Korean", text: "안녕하세요", source: { kind: "greeting", gloss: "你好（对应按键 dkssudgktpdy）" } }].concat(list);
    }
    return list;
  }

  var GROUPS = [
    { id: "cyrl", label: "西里尔字母（俄语、乌克兰语、保加利亚语、哈萨克语等）" },
    { id: "rtl", label: "右起书写文字（希伯来语、阿拉伯语、波斯语）" },
    { id: "gak", label: "希腊语、亚美尼亚语与格鲁吉亚语" },
    { id: "kt", label: "韩语（二套式字母拼合）与泰语" },
    { id: "latn", label: "拉丁字母内部错位（英语双手右移一键、德语 QWERTZ、法语 AZERTY）" },
    { id: "ind", label: "南亚诸文字（印地语、孟加拉语、泰米尔语等 InScript）" },
    { id: "rev", label: "反向错位：本想打英语，电脑却停留在外文键盘" },
    { id: "rand", label: "对照实验：随机双射置换键表（种子 1–3，用于剥离语料记忆效应）" },
    { id: "other", label: "其他键位组合" }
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
  function pairLabelZh(p) {
    var s = "本想打 " + layoutZh(p.intended) + " → 误落在 " + layoutZh(p.active);
    return p.lossChars ? s + "（含个别空键）" : s;
  }

  function fillMenu(sel) {
    sel.innerHTML = "";
    GROUPS.forEach(function (g) {
      var list = PAIRS.filter(function (p) { return groupOf(p) === g.id || (g.id === "other" && !GROUPS.some(function (x) { return x.id === groupOf(p); })); });
      if (!list.length) return;
      var side = g.id === "rev" ? "active" : "intended", first = g.id === "rand" ? ["ru", "en"] : null;
      list.sort(function (a, b) {
        return langRank(a[side], first) - langRank(b[side], first) || (ROLE_ORDER[a.role] || 0) - (ROLE_ORDER[b.role] || 0);
      });
      var og = document.createElement("optgroup");
      og.label = g.label;
      list.forEach(function (p) {
        var o = document.createElement("option");
        o.value = p.id;
        o.textContent = pairLabelZh(p);
        og.appendChild(o);
      });
      sel.appendChild(og);
    });
  }

  function chars(str, l) {
    return Array.from(str).map(function (c) {
      return '<code class="conv-ch"' + langAttrs(l) + ">" + esc(c === " " ? "空格" : c) + "</code>";
    }).join(" ");
  }
  function otherSide(p, lid) { return lid === p.active ? p.intended : p.active; }

  function pairNoteZh(p) {
    var out = [], t = p.test;
    if (t && t.roundTripNatural) {
      var k = t.roundTripNatural[0], n = t.roundTripNatural[1];
      out.push("双射可逆性校验：对该语种 " + int(n) + " 段真实自然语料执行「正向错位 → 逆映射复原」，<strong>" + int(k) + " / " + int(n) + "</strong> 段逐字符完全还原。");
    }
    Object.keys(p.lossChars || {}).forEach(function (on) {
      out.push("在 " + esc(layoutZh(on)) + " 上无输出的按键对应字符：" + chars(p.lossChars[on], langOf(otherSide(p, on))) + "（按下后不产生字符，逆变换无法凭空找回）。");
    });
    Object.keys(p.deadChars || {}).forEach(function (on) {
      out.push("死键（Dead Key）提示：紧跟在 " + chars(p.deadChars[on], langOf(otherSide(p, on))) + " 之后的空格在 " + esc(layoutZh(on)) + " 上会与死键合成为独立音标符号，吞掉原本的空格。");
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
    $("#conv-source").innerHTML = "物理键表底座：导出自操作系统标准 <code>xkeyboard-config</code> 映射表的 " + esc(int(PAIRS.length)) + " 组键位对（含韩语 Hangul 字母自动机与死键组合状态机），与实验管线的 Python 算子逐字符等价。不在两张键盘上的字符（如 Emoji 或汉字）原样透传。";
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

  function presetSourceZh(x) {
    var s = x.source || {}, lang = LANG_ZH[x.langName] || x.langName || "";
    var src = s.kind === "poster" ? "经典问候词（你好）" :
              s.kind === "greeting" ? s.gloss :
              s.kind === "belebele" ? "Belebele 阅读理解平行语料" : "";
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
      var preview = shown.length > 56 ? shown.slice(0, 56) + "…" : shown;
      b.innerHTML = '<span class="pre-txt' + (typeMode ? "" : " as-typed") + '"' + langAttrs(l) + ">" + esc(preview) + "</span>" +
        '<span class="pre-src">' + esc(presetSourceZh(x)) + "</span>";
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

  function lostNotesZh(lost, p) {
    var groups = {}, order = [];
    lost.forEach(function (e) {
      var k = e.kind + "|" + e.on;
      if (!groups[k]) { groups[k] = { kind: e.kind, on: e.on, n: 0, seen: {}, list: [] }; order.push(k); }
      var g = groups[k];
      g.n++;
      if (!g.seen[e.ch]) { g.seen[e.ch] = true; g.list.push(e.ch); }
    });
    return order.map(function (k) {
      var g = groups[k], name = esc(layoutZh(g.on));
      if (g.kind === "dead") {
        return int(g.n) + " 处空格或字符在 " + name + " 上因紧跟死键而被合成为独立音标";
      }
      var shown = g.list.slice(0, SHOW_CHARS).join(""), more = g.list.length - SHOW_CHARS;
      return int(g.n) + " 个字符在 " + name + " 上对应空键：" + chars(shown, langOf(otherSide(p, g.on))) + (more > 0 ? " 等" : "");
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
      ? '<span class="lab-meant">本想输入的原文</span> · ' + esc(layoutZh(p.intended))
      : '<span class="lab-typed">落入电脑的错位字符</span> · 当前激活 ' + esc(layoutZh(p.active)));
    setHTML($("#out-lbl"), typeMode
      ? '<span class="lab-typed">错位直出结果</span> · 同一串物理按键在 ' + esc(layoutZh(p.active)) + ' 上打出'
      : '<span class="lab-rest">逆映射精确复原</span> · 还原回 ' + esc(layoutZh(p.intended)));

    setAttr(inp, "lang", typeMode ? li.bcp47 : la.bcp47);
    setAttr(inp, "dir", typeMode ? li.dir : la.dir);
    inp.classList.toggle("as-typed", !typeMode);
    setAttr(out, "lang", typeMode ? la.bcp47 : li.bcp47);
    setAttr(out, "dir", typeMode ? la.dir : li.dir);
    out.classList.toggle("as-typed", typeMode);
    if ($("#pair").value !== conv.pair) $("#pair").value = conv.pair;
    setHTML($("#conv-pairnote"), pairNoteZh(p));
    drawKeyboard();

    var bits = [], lastKeys = [], nLost = 0, lostAll = [], ok = true;
    if (conv.cut) bits.push("已截断至前 " + int(MAX_CHARS) + " 个字符");
    try {
      if (typeMode) {
        var r = KeyConv.typeInfo(text, conv.pair);
        if (out.textContent !== r.text) out.textContent = r.text;
        lastKeys = r.lastKeys;
        lostAll = r.lost;
        nLost = r.lost.length;
        var n = cpCount(text), pass = cpCount(r.passthrough || "");
        bits.push("共 " + int(n) + " 个字符");
        if (pass) bits.push(int(pass) + " 个字符原样保留");
        if (nLost) bits = bits.concat(lostNotesZh(r.lost, p));
        if (!pass && !nLost && n) bits.push("全部由物理按键一一映射生成（0 比特信息损失）");
      } else {
        var d = KeyConv.decodeChecked(text, conv.pair);
        if (out.textContent !== d.text) out.textContent = d.text;
        var nd = cpCount(text);
        bits.push("已按逆映射精确解码 " + int(nd) + " 个字符");
        if (d.preimage === false) bits.push("部分字符不属于该键位对的严格像集，已取最近逆映射");
      }
    } catch (e) {
      ok = false;
      out.textContent = "";
      bits = ["转换异常：" + esc(e && e.message || e)];
    }
    meta.innerHTML = bits.join(" · ");
    conv.last = { pair: conv.pair, dir: conv.dir, input: raw, conv: text, output: out.textContent, ok: ok,
                  lost: lostAll.some(function (e) { return e.kind === "empty"; }), keys: typeMode ? lastKeys : [] };
    markHits(conv.last.keys);
  }

  function keyLabelZh(k, p, lvl, a, m, dA, dI) {
    if (k.code === "SPCE") return "空格键：两种布局下均为空格";
    var name = "物理键 " + KeyConv.keyName(k.code) + (lvl ? "（按住 Shift）" : "");
    function one(c, dead) { return c ? (dead ? "死键 " + c : c) : "空"; }
    if (a === m && dA === dI) return name + "：两种布局均为 " + one(a, dA);
    return name + "：" + layoutZh(p.intended) + " 为 " + one(m, dI) + "，" + layoutZh(p.active) + " 为 " + one(a, dA);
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
        b.innerHTML = isSpace ? '<span class="ks">空格 Space</span>' :
          '<span class="ka' + (dA ? " dead" : "") + '"' + langAttrs(la) + ">" + esc(a) + "</span>" +
          '<span class="ki' + (dI ? " dead" : "") + '"' + langAttrs(li) + ">" + esc(m) + "</span>";
        b.setAttribute("data-code", k.code);
        b.setAttribute("aria-label", keyLabelZh(k, p, lvl, a, m, dA, dI));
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
    $("#kbd-legend").innerHTML = '每枚键帽：<span class="lab-typed">左上朱砂字</span>为当前电脑激活的 ' + esc(layoutZh(p.active)) +
      '；<span class="lab-meant">右下墨色字</span>为本想输入的 ' + esc(layoutZh(p.intended)) + '。点击键帽可直接敲入上方文本框（高亮键帽表示最末一个字符用到的物理按键）。' +
      (anyDead ? ' <span class="kbd-dead">虚线下划线</span>表示死键。' : "");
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
