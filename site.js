"use strict";
const C = Object.assign({price:"₪19 / мес", supportEmail:"", operator:""}, window.APP_CONFIG || {});
document.querySelectorAll("[data-email]").forEach(e => { if (C.supportEmail && /^[^\s@<>"']+@[^\s@<>"']+$/.test(C.supportEmail)) { const a = document.createElement("a"); a.href = "mailto:" + C.supportEmail; a.className = "or"; a.textContent = C.supportEmail; e.replaceWith(a); } });
document.querySelectorAll("[data-operator]").forEach(e => { if (C.operator) e.textContent = C.operator; });
document.querySelectorAll("[data-price]").forEach(e => { const m = String(C.price).split("/"); e.textContent = m[0].trim() + " "; const s = document.createElement("small"); s.textContent = "/ " + (m[1] || "мес").trim(); e.appendChild(s); });
document.querySelectorAll("[data-open]").forEach(a => a.addEventListener("click", () => { try { localStorage.setItem("shifts.seen", "1"); } catch (e) {} }));

(function () { var sel = document.getElementById("lsel"); if (!sel) return; sel.value = window.__lang || "ru";
  sel.addEventListener("change", function () { try { localStorage.setItem("shifts.lang", sel.value); } catch (e) {} location.reload(); }); })();
