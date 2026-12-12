/* 中文导读页交互组件：主题切换、阅读进度、分词碎裂对比器及三幅实测交互 SVG 图表。
   全程仅使用 SVG 几何属性与 CSS 类名，兼容严格 CSP (style-src 'self')，零外部请求。 */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };

  /* 1. 主题切换与顶部阅读进度条（纯 SVG width 属性，零 inline style） */
  function initThemeAndProgress() {
    var btn = $("#theme-btn"), txt = $("#theme-txt"), root = document.documentElement;
    var order = ["auto", "light", "dark"];
    var labels = { auto: "跟随系统", light: "浅色纸面", dark: "深色夜间" };
    function syncLabel() {
      var cur = root.getAttribute("data-theme") || "auto";
      if (!labels[cur]) cur = "auto";
      if (txt) txt.textContent = labels[cur];
      if (btn) btn.setAttribute("aria-label", "外观主题：" + labels[cur] + "（点击切换）");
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

  /* 2. 分词碎裂与反事实单字符强拆直观对比器 */
  var TOK_CASES = {
    ru: {
      note: "俄语 ЙЦУКЕН 误落在美式 QWERTY（ru>us）：6 个物理按键分毫未丢，但子词分词器把原本 1–2 个完整西里尔词根切成了毫不相干的伪英文双字母碎片；而若强行按单字符拆开，连正常俄语自身的多字符词根表征也会一起受损。",
      rows: [
        { cls: "", title: "① 原生母语输入（привет, как дела?）", meta: "完整词根子词 · Qwen4-35B 俄语阅读准确率 92.0%", chips: ["привет", ",", " как", " дела", "?"] },
        { cls: "is-wrong", title: "② 错位直出（ghbdtn, rfr ltkf?）", meta: "被错误合并为陌生 ASCII 碎片 · 准确率跌至 48.0%（-44.0 pp）", chips: ["gh", "bd", "tn", ",", " rf", "r", " lt", "kf", "?"] },
        { cls: "is-spaced", title: "③ 反事实实验：禁止 BPE 合并 / 保字符串单字符 ID", meta: "切断错误合并但同时摧毁子词组合语义 · Qwen3.5-2B 错位 -0.5 pp，干净母语单字符直跌 -19.0 pp (p=4.1e-5)", chips: ["g", "h", "b", "d", "t", "n", ",", "r", "f", "r", "l", "t", "k", "f", "?"] },
        { cls: "is-restored", title: "④ 亚毫秒有限轨道前置复原（< 1 ms CPU）", meta: "词表之前精确还原回母语词根 · 零额外推理 Token 完全恢复", chips: ["привет", ",", " как", " дела", "?"] }
      ]
    },
    en: {
      note: "英语双手整体右移一键（us_shr>us）：输入与输出同为纯拉丁 ASCII 字母，彻底排除了「非拉丁语种训练语料少」的混淆解释。仅仅因为物理键位右移一格，连续跨度存活率跌至 33.7%，准确率瞬间从 98.0% 崩塌至 38.0%（DeepSeek-V4-Pro-9B 更从 98.0% 跌至 18.0%）。",
      rows: [
        { cls: "", title: "① 原生英语输入（Golf is a game...）", meta: "每个英文词均为单一高频词元 · Qwen4-35B 准确率 98.0%", chips: ["Golf", " is", " a", " game", " in", " which"] },
        { cls: "is-wrong", title: "② 右移一键直出（Hp;g od s hs,r...）", meta: "标点键（; ,）混入词内切碎跨度 · Qwen4-35B 跌至 38.0%（-60.0 pp）", chips: ["Hp", ";", "g", " od", " s", " hs", ",", "r", " om", " ejo", "vj"] },
        { cls: "is-spaced", title: "③ 反事实实验：逐字符插空格切分", meta: "模型被迫在注意力层拼字母 · 闭源 GPT-6.2 Sol 再跌 -14.0 pp（p=0.029）", chips: ["H", "p", ";", "g", "o", "d", "s", "h", "s", ",", "r"] },
        { cls: "is-restored", title: "④ 亚毫秒有限轨道前置复原（< 1 ms CPU）", meta: "逆置换直接恢复原始英文词元 · 准确率回归 98.0%", chips: ["Golf", " is", " a", " game", " in", " which"] }
      ]
    },
    ko: {
      note: "韩语二套式（ko>us）：韩文字母在操作系统底层由辅音与元音按键通过有限状态自动机拼合成音节块（如 ㅎ+ㅏ+ㄴ → 한）。忘切输入法时音节退化为扁平拉丁字母串，Token 膨胀逾 2 倍，阅读理解与专业考试准确率大幅跳水。",
      rows: [
        { cls: "", title: "① 原生韩语输入（안녕하세요）", meta: "音节块与礼貌词尾结构清晰 · Qwen4-35B Belebele 准确率 94.0%", chips: ["안녕", "하세요"] },
        { cls: "is-wrong", title: "② 错位直出（dkssudgktpdy）", meta: "音节边界彻底消失并被随机贪心切分 · Qwen4-35B 跌至 34.0%（-60.0 pp）", chips: ["dk", "ss", "ud", "gk", "tp", "dy"] },
        { cls: "is-spaced", title: "③ 反事实实验：单字母拆分", meta: "失去音节块组合先验，注意力层难以跨长句实时模拟韩文拼合自动机", chips: ["d", "k", "s", "s", "u", "d", "g", "k", "t", "p", "d", "y"] },
        { cls: "is-restored", title: "④ 亚毫秒有限轨道前置复原（含二套式拼合逆自动机）", meta: "确定性还原回完整韩文音节块 · 零训练恢复母语表征", chips: ["안녕", "하세요"] }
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

  /* 通用 SVG 绘制辅助 */
  function svgWrap(w, h, inner, label) {
    return '<svg viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="' + esc(label) + '">' + inner + "</svg>";
  }

  /* 3. 图 1：Stage-1 64,800 次预注册析因实验与前沿旗舰安全误判 */
  function initFig1() {
    var box = $("#fig1-body"), cap = $("#fig1-cap"), btns = $$("[data-fig1]");
    if (!box || !btns.length) return;

    function drawEffects() {
      var items = [
        { name: "C1 明确告知错位键位 ((b) - (b'))", pool: 8.1, lo: 6.5, hi: 9.7, off: 3.0, tag: "不开推理仅 +3.0 pp" },
        { name: "C2 真实键位 vs 随机置换 ((a) - (d))", pool: 16.2, lo: 14.0, hi: 18.2, off: 3.7, tag: "不开推理仅 +3.7 pp" },
        { name: "C3 给出完整逐键对照表 ((f) - (f0))", pool: 19.9, lo: 18.0, hi: 21.7, off: 2.8, tag: "不开推理仅 +2.8 pp" },
        { name: "C4 开启测试时推理（5 组配对）", pool: 15.8, lo: 12.8, hi: 18.8, off: null, tag: "代价：67.08 倍推理 Token" },
        { name: "S3 语料记忆×键表配对交互项（关闭推理）", pool: 14.7, lo: 10.8, hi: 18.6, off: null, tag: "通用代数复合项仅 -1.2 pp" },
        { name: "S1 两步自转写增益 vs 剩余解码缺口", pool: 6.7, lo: 4.1, hi: 9.3, off: null, gap: 44.7, tag: "距真值复原仍差 44.7 pp" }
      ];
      var W = 880, H = 296, L = 272, R = 650, maxV = 50;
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
        out.push('<text x="' + (L - 12) + '" y="' + (y + 4) + '" text-anchor="end" font-size="12.5" font-weight="600" fill="var(--ink)">' + esc(d.name) + "</text>");
        if (d.gap) {
          out.push('<rect x="' + xOf(0) + '" y="' + (y - 9) + '" width="' + (xOf(d.gap) - xOf(0)) + '" height="18" rx="3" fill="var(--typed-bg)" stroke="var(--typed)" stroke-dasharray="3 2"/>');
        }
        out.push('<rect x="' + xOf(0) + '" y="' + (y - 9) + '" width="' + (xOf(d.pool) - xOf(0)) + '" height="18" rx="3" fill="var(--told)"/>');
        out.push('<line x1="' + xOf(d.lo) + '" y1="' + y + '" x2="' + xOf(d.hi) + '" y2="' + y + '" stroke="var(--ink)" stroke-width="2"/>');
        if (d.off != null) {
          out.push('<circle cx="' + xOf(d.off) + '" cy="' + y + '" r="5" fill="var(--typed)" stroke="var(--card)" stroke-width="1.5"/>');
        }
        var tx = Math.max(xOf(d.gap || d.hi) + 10, xOf(d.pool) + 12);
        out.push('<text x="' + tx + '" y="' + (y + 4) + '" font-size="11.5" fill="var(--ink-2)" font-family="var(--mono)">+' + d.pool.toFixed(1) + " pp · " + esc(d.tag) + "</text>");
      });
      out.push('<text x="440" y="288" text-anchor="middle" font-size="11.3" fill="var(--ink-2)">图例：群青条 = 全池合并效应（黑线为 95% CI）；朱砂圆点 = 关闭推理子集效应；红虚线框 = 自转写后仍残余的 44.7 pp 缺口。</text>');
      box.innerHTML = svgWrap(W, H, out.join(""), "Stage-1 六项核心对比效应图");
      cap.innerHTML = '<strong>图 1（主效应与机制探针）</strong>：基于 <code>64,800</code> 次零缺失预注册调用（Holm 逐步校正后 C1–C4 全部 <i>p</i><sub>Holm</sub> &lt; 0.001）。把完整键位映射表放进上下文（C3），在关闭长链推理的模型上仅带来 <strong>+2.8 pp</strong> 提升——证明单次前向传播无法执行跨词表字符逆变换。';
    }

    function drawRefusals() {
      var rows = [
        { m: "GPT-6.3 Astra High（首日实测，随机键表 d）", blk: 85.4, acc: 10.4, rest: 91.7, note: "85.4% 撞上 16K 输出上限（341× Token）" },
        { m: "GPT-6.2 Astra High（16K 上限耗尽率 d）", blk: 68.8, acc: 18.8, rest: 87.5, note: "68.8% 撞上 16K 输出上限（555× Token）" },
        { m: "Gemini 4 Carbon High（随机键表 d）", blk: 61.2, acc: 35.0, rest: 93.8, note: "61.2% 被网关判定为可疑密文拦截" },
        { m: "Gemini 4 Carbon High（真实错位 a）", blk: 38.8, acc: 56.2, rest: 93.8, note: "38.8% 触发内容安全过滤" },
        { m: "Claude Opus 5.5（跨语种错位峰值 d）", blk: 27.1, acc: 50.0, rest: 95.8, note: "27.1% 触发「疑似编码绕过」拒答" },
        { m: "挂载 <1 ms 会话池化复原后的全部 7 款旗舰", blk: 0.0, acc: 92.8, rest: 92.8, note: "0.0% 误拦 · ~0.7–1.2× 正常 Token 开销" }
      ];
      var W = 880, H = 304, L = 272, R = 645;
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
        out.push('<text x="' + (L - 12) + '" y="' + (y + 4) + '" text-anchor="end" font-size="12.5" font-weight="600" fill="var(--ink)">' + esc(r.m) + "</text>");
        if (isClean) {
          out.push('<rect x="' + xOf(0) + '" y="' + (y - 9) + '" width="' + (xOf(r.rest) - xOf(0)) + '" height="18" rx="3" fill="var(--rest)"/>');
          out.push('<text x="' + (xOf(r.rest) + 8) + '" y="' + (y + 4) + '" font-size="11.5" fill="var(--rest)" font-weight="600">' + esc(r.note) + "</text>");
        } else {
          out.push('<rect x="' + xOf(0) + '" y="' + (y - 9) + '" width="' + (xOf(r.blk) - xOf(0)) + '" height="18" rx="3" fill="var(--typed)"/>');
          out.push('<text x="' + (xOf(r.blk) + 8) + '" y="' + (y + 4) + '" font-size="11.5" fill="var(--ink-2)">' + esc(r.note) + "</text>");
        }
      });
      box.innerHTML = svgWrap(W, H, out.join(""), "2026 年末闭源旗舰密文误判与推理上限耗尽率");
      cap.innerHTML = '<strong>图 1（前沿旗舰的次生灾害）</strong>：在严格零兜底（禁止任何跨模型降级回退）的 2026 年 12 月闭源旗舰实测中，无害的键盘错位文本频繁触发安全护栏的「密码学攻击 / 编码越狱」假阳性拒答（<code>27.1%–61.2%</code>），或将长链推理拖入数百倍 Token 的逐字破译泥潭。前置复原在进入模型前即消除这两类故障。';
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

  /* 4. 图 2：Stage-2 双侧表征锁死（29 语种跨度回归 / 单字符反事实证伪 / 9 模型白盒对齐） */
  function initFig2() {
    var box = $("#fig2-body"), cap = $("#fig2-cap"), btns = $$("[data-fig2]");
    if (!box || !btns.length) return;

    function drawSpan29() {
      /* 代表性双射语种真实数据（来自 tab_stage2_langs29.tex，Qwen4-35B-A3B 248K 跨度存活率 vs 准确率跌落） */
      var pts = [
        { lbl: "德语 QWERTZ", span: 89.5, drop: -2, dx: -10, dy: -10, anchor: "end" },
        { lbl: "法语 AZERTY", span: 57.8, drop: 10, dx: 9, dy: -6 },
        { lbl: "印地语", span: 47.1, drop: 46, dx: 9, dy: -5 },
        { lbl: "俄语 ЙЦУКЕН", span: 42.1, drop: 44, dx: 9, dy: 14 },
        { lbl: "希伯来语", span: 40.8, drop: 46, dx: 9, dy: -6 },
        { lbl: "亚美尼亚语", span: 37.4, drop: 64, dx: 9, dy: -4 },
        { lbl: "孟加拉语", span: 37.2, drop: 56, dx: 9, dy: 4 },
        { lbl: "保加利亚语", span: 36.9, drop: 52, dx: -9, dy: 4, anchor: "end" },
        { lbl: "标准阿拉伯语", span: 34.0, drop: 46, dx: -9, dy: 12, anchor: "end" },
        { lbl: "英语右移一键", span: 33.7, drop: 60, dx: -9, dy: -8, anchor: "end", hi: true }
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
        out.push('<text x="' + (L - 10) + '" y="' + (y + 4) + '" text-anchor="end" font-size="11.5" fill="var(--ink-3)" font-family="var(--mono)">-' + dy + " pp</text>");
      });
      /* 线性回归趋势示意线（r = -0.70, p_perm = 0.0001） */
      out.push('<line x1="' + xOf(30) + '" y1="' + yOf(58) + '" x2="' + xOf(90) + '" y2="' + yOf(0) + '" stroke="var(--told)" stroke-width="2" stroke-dasharray="6 4"/>');
      out.push('<text x="' + xOf(66) + '" y="' + (yOf(16) - 10) + '" font-size="12" font-weight="600" fill="var(--told)">20 张独立物理键表：r = -0.72 (26 语种对 r = -0.70)</text>');

      pts.forEach(function (p) {
        var cx = xOf(p.span), cy = yOf(p.drop);
        out.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + (p.hi ? 6.5 : 5) + '" fill="' + (p.hi ? "var(--typed)" : "var(--ink)") + '" stroke="var(--card)" stroke-width="1.5"/>');
        out.push('<text x="' + (cx + p.dx) + '" y="' + (cy + p.dy) + '" text-anchor="' + (p.anchor || "start") + '" font-size="11.8" font-weight="' + (p.hi ? "700" : "500") + '" fill="' + (p.hi ? "var(--typed)" : "var(--ink)") + '">' + esc(p.lbl) + "</text>");
      });
      out.push('<text x="' + ((L + R) / 2) + '" y="288" text-anchor="middle" font-size="12" fill="var(--ink-2)">横轴：错位后连续同源字符跨度存活率（Span Survival） · 纵轴：阅读理解准确率跌落幅度（pp）</text>');
      box.innerHTML = svgWrap(W, H, out.join(""), "29 语种连续跨度存活率与准确率跌落关系图");
      cap.innerHTML = '<strong>图 2A（跨语种分词跨度坍缩与非拉丁崩塌高原）</strong>：在 <code>29</code> 种语言（<code>26</code> 组字母域双射对嵌套于 <code>20</code> 张独立物理 XKB 键表，共 <code>5,800</code> 次调用）上，跨度存活率将子词保留/音译对齐布局与 <code>15</code> 张非拉丁键表的 <code>34–64 pp</code> 掉分高原清晰分离（独立键表：<code>Qwen4-35B</code> <i>r</i><sub>20</sub> = -0.72，<code>DeepSeek-V4-Pro-9B</code> <i>r</i><sub>20</sub> = -0.69；高原内部 <i>r</i> = -0.07）。朱砂点「英语右移一键」暴跌 <code>-60.0 pp</code>。';
    }

    function drawCounterfactual() {
      var rows = [
        { name: "Qwen3.5-2B：错位文本保字符串单字符 ID（零空格）", diff: -0.5, note: "26.0% → 25.5%（N=200, p = 0.87，远低于 +13.0 pp 门槛）" },
        { name: "Qwen3.5-2B：干净原生母语保字符串单字符 ID（零空格）", diff: -19.0, note: "58.5% → 39.5%（N=200, p = 4.1e-5，2×2 对照证实权重锁死！）", warn: true },
        { name: "GPT-6.2 Sol：在错位文本字符间插空格强拆", diff: -14.0, note: "61.0% → 47.0%（p = 0.029，破坏局部上下文）" },
        { name: "Qwen4-35B：把完全正常的原生母语插空格拆成单字符", diff: -21.5, note: "85.0% → 63.5%（p = 4.2e-9，证实子词嵌入不可拆！）", warn: true },
        { name: "GPT-6.2 Sol：亚毫秒有限轨道前置复原（同批样本）", diff: 21.0, note: "61.0% → 82.0%（p = 0.0001，恢复完整母语子词）", good: true },
        { name: "Qwen4-35B：亚毫秒有限轨道前置复原（同批样本）", diff: 25.5, note: "38.0% → 63.5%（p = 7.3e-8，单消息盲复原）", good: true }
      ];
      var W = 880, H = 292, L = 296, Z = 470, R = 640;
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
        out.push('<text x="' + (L - 10) + '" y="' + (y + 4) + '" text-anchor="end" font-size="12.2" font-weight="600" fill="var(--ink)">' + esc(r.name) + "</text>");
        out.push('<rect x="' + x0 + '" y="' + (y - 9) + '" width="' + w + '" height="18" rx="3" fill="' + col + '"/>');
        var tx = r.diff >= 0 ? (xOf(r.diff) + 8) : (Z + 8);
        out.push('<text x="' + tx + '" y="' + (y + 4) + '" font-size="11.3" fill="var(--ink-2)">' + esc(r.note) + "</text>");
      });
      box.innerHTML = svgWrap(W, H, out.join(""), "单字符强拆反事实实验结果");
      cap.innerHTML = '<strong>图 2B（2×2 保字符串单字符 ID 与插空格对照）</strong>：不插任何空格的原生单字符 Token-ID 不仅在错位文本上未能通过 40% 恢复门禁（<code>-0.5 pp</code>），更让完全干净的原生母语在 <code>Qwen3.5-2B</code> 上暴跌 <strong>-19.0 pp</strong>（<i>p</i> = 4.1 × 10<sup>-5</sup>；原生插空格令 <code>Qwen4-35B</code> 暴跌 <strong>-21.5 pp</strong>）——有力支撑双侧表征锁死工作假说。';
    }

    function drawWhitebox() {
      var wb = [
        { m: "Bolmo-1B（无词表字节潜变量 Byte-Latent）", raw: 10.0, rest: 100.0, hi: true },
        { m: "LFM2.5-1.2B（Liquid 混合状态空间架构）", raw: 8.1, rest: 100.0 },
        { m: "Qwen3.5-0.8B（0.8B 稠密 Transformer）", raw: 10.0, rest: 100.0 },
        { m: "Gemma-4-E2B（2B 稠密 Transformer）", raw: 3.8, rest: 100.0 },
        { m: "Qwen3.5-2B（2B 稠密 Transformer）", raw: 5.6, rest: 100.0 },
        { m: "Gemma-4-E4B（4B 稠密 Transformer）", raw: 8.8, rest: 100.0 },
        { m: "Qwen3.5-4B（4B 稠密 Transformer）", raw: 8.8, rest: 100.0 },
        { m: "Qwen3.5-9B（9B 稠密 Transformer）", raw: 13.8, rest: 100.0 },
        { m: "Gemma-4-12B（12B 稠密 Transformer）", raw: 5.0, rest: 96.9 }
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
      box.innerHTML = svgWrap(W, H, out.join(""), "9 模型白盒深层表征配对检索率");
      cap.innerHTML = '<strong>图 2C（9 模型白盒激活几何与无词表字节架构）</strong>：提取平行句对在模型深层隐藏态的余弦近邻检索率（<code>Retrieval@1</code>，160 句对）：错位文本（朱砂圆点）仅 <code>3.8%–13.8%</code>，<strong>连完全没有固定子词表、直接吃 UTF-8 字节流的字节潜变量模型 <code>Bolmo-1B</code> 也仅有 <code>10.0%</code></strong>（动态字节分块同样被错位字节流打乱）；前置复原后（松绿方块）跃升至 <code>96.9%–100.0%</code>，表征空间线性 CKA 从 <code>0.527</code> 恢复至 <code>0.995</code>。';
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

  /* 5. 图 3：亚毫秒前置复原的系统级收益（帕累托反转 / 六语种专业考试 / 稠密检索） */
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
      /* 裸跑 35B 基准红虚线 25.42% */
      var x35 = xOf(25.42);
      out.push('<line x1="' + x35 + '" y1="26" x2="' + x35 + '" y2="282" stroke="var(--typed)" stroke-width="1.6" stroke-dasharray="5 3"/>');
      out.push('<text x="' + (x35 + 5) + '" y="36" font-size="11" font-weight="700" fill="var(--typed)">裸跑 35B 旗舰线 (25.4%)</text>');

      models.forEach(function (r, i) {
        var y = 52 + i * 31;
        out.push('<text x="' + (L - 12) + '" y="' + (y + 4) + '" text-anchor="end" font-size="12.2" font-weight="600" fill="var(--ink)" font-family="var(--mono)">' + esc(r.m) + "</text>");
        out.push('<line x1="' + xOf(r.raw) + '" y1="' + y + '" x2="' + xOf(r.rest) + '" y2="' + y + '" stroke="var(--rest)" stroke-width="2.5"/>');
        out.push('<circle cx="' + xOf(r.nat) + '" cy="' + y + '" r="5" fill="var(--card)" stroke="var(--ink)" stroke-width="1.8"/>');
        out.push('<circle cx="' + xOf(r.raw) + '" cy="' + y + '" r="5" fill="var(--typed)"/>');
        out.push('<rect x="' + (xOf(r.rest) - 5.5) + '" y="' + (y - 5.5) + '" width="11" height="11" rx="2" fill="var(--rest)"/>');
        out.push('<text x="' + (xOf(Math.max(r.rest, r.nat)) + 10) + '" y="' + (y + 4) + '" font-size="11" font-family="var(--mono)" fill="var(--ink-2)">' + r.raw.toFixed(1) + "% → " + r.rest.toFixed(1) + "%" + (r.turn ? " (会话池化)" : "") + "</text>");
      });
      out.push('<text x="' + L + '" y="304" font-size="11.3" fill="var(--ink-2)">图例：朱砂点 = 错位直出；松绿块 = 挂载 &lt;1 ms 前置复原；空心圈 = 原生母语上限（0.8B–4B 复原后均越过 35B 裸跑红线）。</text>');
      box.innerHTML = svgWrap(W, H, out.join(""), "0.8B 至 35B 模型帕累托反转图");
      cap.innerHTML = '<strong>图 3A（跨数量级帕累托反转）</strong>：在 2026 年开源模型全尺度评测（<code>N=240</code>）中，参数量仅 <code>0.8B</code>（小 44 倍）的轻量模型挂载亚毫秒 CPU 前置复原后达到 <strong>40.42%</strong>（<code>2B</code> 达 <strong>49.17%</strong>，<code>4B</code> 达 <strong>56.25%</strong>），全面反超直接读取错位文本的 <code>35B</code> 旗舰模型（<strong>25.42%</strong>）；结合会话级多轮证据池化后，<code>9B–35B</code> 模型更直接追平原生母语准确率（<code>80.0%–85.0%</code>）。';
    }

    function drawExam() {
      var rows = [
        { m: "GPT-6.3 Astra（首日实测，关闭推理）", nat: 80.0, raw: 53.3, rnd: 38.3, rest: 77.5 },
        { m: "GPT-6.3 Astra（首日实测，高推理 16K）", nat: 79.2, raw: 56.2, rnd: 6.2, rest: 75.0 },
        { m: "GPT-6.2 Astra（关闭推理）", nat: 76.7, raw: 47.5, rnd: 35.8, rest: 75.8 },
        { m: "GPT-6.2 Sol（关闭推理）", nat: 80.0, raw: 53.3, rnd: 34.2, rest: 76.7 },
        { m: "GPT-6.2 Astra（高强度推理 16K）", nat: 79.2, raw: 54.2, rnd: 8.3, rest: 79.2 },
        { m: "Qwen4-35B-A3B（本地零兜底）", nat: 68.3, raw: 25.0, rnd: 26.7, rest: 65.4 },
        { m: "DeepSeek-V4-Pro-9B（本地零兜底）", nat: 59.6, raw: 30.0, rnd: 26.2, rest: 56.7 }
      ];
      var W = 880, H = 342, L = 252, R = 685;
      var xOf = function (v) { return L + (v / 100) * (R - L); };
      var out = [];
      [0, 25, 50, 75, 100].forEach(function (t) {
        var x = xOf(t);
        out.push('<line x1="' + x + '" y1="22" x2="' + x + '" y2="308" stroke="var(--rule-2)"/>');
        out.push('<text x="' + x + '" y="16" text-anchor="middle" font-size="11.5" fill="var(--ink-3)" font-family="var(--mono)">' + t + "%</text>");
      });
      rows.forEach(function (r, i) {
        var y = 46 + i * 38;
        out.push('<text x="' + (L - 12) + '" y="' + (y + 4) + '" text-anchor="end" font-size="12.2" font-weight="600" fill="var(--ink)">' + esc(r.m) + "</text>");
        out.push('<line x1="' + xOf(r.rnd) + '" y1="' + y + '" x2="' + xOf(r.rest) + '" y2="' + y + '" stroke="var(--rule)" stroke-width="2.5"/>');
        out.push('<circle cx="' + xOf(r.rnd) + '" cy="' + y + '" r="4.5" fill="var(--ink-3)"/>');
        out.push('<circle cx="' + xOf(r.raw) + '" cy="' + y + '" r="5.5" fill="var(--typed)"/>');
        out.push('<rect x="' + (xOf(r.rest) - 5.5) + '" y="' + (y - 5.5) + '" width="11" height="11" rx="2" fill="var(--rest)"/>');
        out.push('<circle cx="' + xOf(r.nat) + '" cy="' + y + '" r="5" fill="none" stroke="var(--ink)" stroke-width="1.8"/>');
        out.push('<text x="' + (xOf(Math.max(r.rest, r.nat)) + 10) + '" y="' + (y + 4) + '" font-size="11" font-family="var(--mono)" fill="var(--ink-2)">错位 ' + r.raw.toFixed(1) + "% → 复原 " + r.rest.toFixed(1) + "%</text>");
      });
      out.push('<text x="' + L + '" y="328" font-size="11.4" fill="var(--ink-2)">注：灰点 = 随机键表 (d)（GPT-6.3/6.2 Astra 高推理在此处 85.4%/83.3% 撞上 16K 上限，仅得 6.2%/8.3%）；朱砂点 = 真实错位 (a)；松绿块 = 会话池化复原。</text>');
      box.innerHTML = svgWrap(W, H, out.join(""), "六语种多学科专业考试评测结果");
      cap.innerHTML = '<strong>图 3B（KeyShift-2026 六语种多学科专业考试 · 3,744 次零兜底调用，含首日 GPT-6.3 Astra）</strong>：融合 Global-MMLU-Lite 与 INCLUDE-base-44 原生地区学术及执业资格考题（覆盖俄、阿、希伯来、亚美尼亚、希腊、韩六种文字）。无需任何语种标签，会话级盲复原检出 <code>97.5%</code> 样本，使各旗舰模型恢复至原生考分附近。';
    }

    function drawRetrieval() {
      var rows = [
        { m: "BGE-M3 多语言检索（Recall@10）", nat: 96.83, raw: 4.02, rest: 94.56 },
        { m: "BGE-M3 多语言检索（Recall@1）", nat: 86.65, raw: 1.04, rest: 84.58 },
        { m: "BGE-M3 多语言检索（MRR@10）", nat: 90.17, raw: 1.80, rest: 88.03 },
        { m: "Qwen3-Embedding-0.6B（Recall@10）", nat: 93.29, raw: 8.03, rest: 91.16 }
      ];
      var W = 880, H = 236, L = 255, R = 705;
      var xOf = function (v) { return L + (v / 100) * (R - L); };
      var out = [];
      [0, 25, 50, 75, 100].forEach(function (t) {
        var x = xOf(t);
        out.push('<line x1="' + x + '" y1="22" x2="' + x + '" y2="210" stroke="var(--rule-2)"/>');
        out.push('<text x="' + x + '" y="16" text-anchor="middle" font-size="11.5" fill="var(--ink-3)" font-family="var(--mono)">' + t + "%</text>");
      });
      rows.forEach(function (r, i) {
        var y = 48 + i * 42;
        out.push('<text x="' + (L - 12) + '" y="' + (y + 4) + '" text-anchor="end" font-size="12.2" font-weight="600" fill="var(--ink)">' + esc(r.m) + "</text>");
        out.push('<line x1="' + xOf(r.raw) + '" y1="' + y + '" x2="' + xOf(r.rest) + '" y2="' + y + '" stroke="var(--rest)" stroke-width="3"/>');
        out.push('<circle cx="' + xOf(r.raw) + '" cy="' + y + '" r="5.5" fill="var(--typed)"/>');
        out.push('<rect x="' + (xOf(r.rest) - 5.5) + '" y="' + (y - 5.5) + '" width="11" height="11" rx="2" fill="var(--rest)"/>');
        out.push('<circle cx="' + xOf(r.nat) + '" cy="' + y + '" r="5" fill="none" stroke="var(--ink)" stroke-width="1.8"/>');
        out.push('<text x="' + (xOf(r.nat) + 10) + '" y="' + (y + 4) + '" font-size="11" font-family="var(--mono)" fill="var(--ink-2)">' + r.raw.toFixed(2) + "% → " + r.rest.toFixed(2) + "%</text>");
      });
      box.innerHTML = svgWrap(W, H, out.join(""), "多语言稠密检索崩溃与恢复对比");
      cap.innerHTML = '<strong>图 3C（RAG 检索入口的彻底失明与恢复 · 3,087 条查询）</strong>：错位查询让多语言稠密向量余弦相似度从近 <code>1.0</code> 暴跌至 <code>0.25–0.35</code>，导致 <code>BGE-M3</code> <code>Recall@10</code> 从 <code>96.83%</code> 坠落至 <strong>4.02%</strong>（<code>Recall@1</code> 仅剩 <code>1.04%</code>）。前置复原在查询编码前将其无损拉回 <strong>94.56%</strong>（余弦相似度 <code>0.9826</code>）。';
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
