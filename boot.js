/* Выполняется до отрисовки: тема, язык и направление текста (без «мигания»). */
(function () {
  var L = ["ru", "en", "uk", "he", "ar"], de = document.documentElement, g = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  var th = g("shifts.theme"); if (th === "light" || th === "dark") de.setAttribute("data-theme", th);
  var lg = g("shifts.lang");
  if (L.indexOf(lg) < 0) { lg = "ru"; var n = (navigator.languages || [navigator.language || "ru"]);
    for (var i = 0; i < n.length; i++) { var c = String(n[i]).slice(0, 2).toLowerCase(); if (c === "iw") c = "he"; if (L.indexOf(c) >= 0) { lg = c; break; } } }
  de.setAttribute("lang", lg); de.setAttribute("dir", lg === "he" || lg === "ar" ? "rtl" : "ltr"); window.__lang = lg;
  var dark = th === "dark" || (th !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  var m = document.querySelectorAll('meta[name="theme-color"]'); for (var j = 0; j < m.length; j++) m[j].setAttribute("content", dark ? "#0e0e10" : "#eeede9"), m[j].removeAttribute("media");
})();
