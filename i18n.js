"use strict";
/* Переводы интерфейса: русские фразы в разметке заменяются на выбранный язык (en, uk, he, ar).
   Исходный язык — русский. Словарь: i18n-data.js. Если фразы нет в словаре — остаётся русский текст. */
(function () {
  var LANG = window.__lang || "ru", IDX = {en:0, uk:1, he:2, ar:3}[LANG];
  var CYR = /[А-Яа-яЁё]/, DICT = window.I18N || {}, UNIT = {en:["h","min"], uk:["год","хв"], he:["ש׳","דק׳"], ar:["س","د"]}[LANG];
  var L = "А-Яа-яЁёA-Za-z", rules = null, done = typeof WeakSet === "function" ? new WeakSet() : null;
  function esc(s) { return s.replace(/[.*+?^${}()|[\]\\\/]/g, "\\$&"); }
  function build() {
    rules = Object.keys(DICT).sort(function (a, b) { return b.length - a.length; }).map(function (k) {
      var first = k.charAt(0), last = k.charAt(k.length - 1), L2 = /[А-Яа-яЁёA-Za-z0-9]/;
      var re = new RegExp((L2.test(first) ? "(?<![" + L + "])" : "") + esc(k) + (L2.test(last) ? "(?![А-Яа-яЁё])" : ""), "g");
      return {k:k, re:re, to:DICT[k][IDX]};
    });
  }
  function tr(s) {
    if (IDX == null || typeof s !== "string" || !CYR.test(s)) return s;
    if (!rules) build();
    for (var i = 0; i < rules.length; i++) { var r = rules[i]; if (s.indexOf(r.k) >= 0) { r.re.lastIndex = 0; s = s.replace(r.re, function () { return r.to; }); } }
    if (CYR.test(s) && LANG !== "uk") { // единицы измерения: «ч», «мин»
      s = s.replace(/(?<![А-Яа-яЁё])ч(?![А-Яа-яЁё])/g, UNIT[0]).replace(/(?<![А-Яа-яЁё])мин(?![А-Яа-яЁё])/g, UNIT[1]);
    } else if (CYR.test(s)) { s = s.replace(/(?<![А-Яа-яЁё])ч(?![А-Яа-яЁё])/g, UNIT[0]).replace(/(?<![А-Яа-яЁё])мин(?![А-Яа-яЁё])/g, UNIT[1]); }
    return s;
  }
  var ATTRS = ["placeholder", "aria-label", "title", "alt", "content"];
  function apply(root) {
    if (IDX == null || !root) return;
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {acceptNode: function (x) { var p = x.parentNode && x.parentNode.nodeName; return p === "TEXTAREA" || p === "SCRIPT" || p === "STYLE" ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT; }}), n, list = [];
    while ((n = w.nextNode())) { if (CYR.test(n.nodeValue) && !(done && done.has(n))) list.push(n); }
    list.forEach(function (x) { var v = tr(x.nodeValue); if (v !== x.nodeValue) x.nodeValue = v; if (done) done.add(x); });
    var els = root.querySelectorAll ? root.querySelectorAll("[placeholder],[aria-label],[title]") : [];
    for (var i = 0; i < els.length; i++) { for (var j = 0; j < ATTRS.length; j++) { var a = els[i].getAttribute(ATTRS[j]); if (a && CYR.test(a)) els[i].setAttribute(ATTRS[j], tr(a)); } }
  }
  window.t = tr;
  window.I18N_apply = apply;
  if (IDX != null) {   // системные окна браузера тоже переводим
    var A = window.alert, C = window.confirm, P = window.prompt;
    window.alert = function (m) { return A.call(window, tr(String(m))); };
    window.confirm = function (m) { return C.call(window, tr(String(m))); };
    window.prompt = function (m, d) { return P.call(window, tr(String(m)), d); };
  }
  function boot() { apply(document.body); if (document.title && CYR.test(document.title)) document.title = tr(document.title);
    document.querySelectorAll('meta[name="description"],meta[property="og:title"],meta[property="og:description"]').forEach(function (m) { var c = m.getAttribute("content"); if (c) m.setAttribute("content", tr(c)); }); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
