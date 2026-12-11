/* 在页面绘制前运行：标记 JS 可用并应用已保存或 URL 指定的主题。 */
(function () {
  var d = document.documentElement;
  d.classList.add("js");
  try {
    var q = /[?&]theme=(light|dark)\b/.exec(location.search);
    var t = q ? q[1] : localStorage.getItem("theme");
    if (t === "light" || t === "dark") d.setAttribute("data-theme", t);
  } catch (e) { /* 存储受限时跟随系统 */ }
})();
