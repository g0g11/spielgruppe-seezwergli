/* Spielgruppe Seezwergli – Version 2 «Seeufer» */
(function () {
  "use strict";
  document.documentElement.classList.remove("no-js");

  /* ---------- Navigation ---------- */
  var header = document.querySelector(".site-header");
  var toggle = document.querySelector(".nav-toggle");
  var nav = document.getElementById("hauptnavigation");
  if (header) {
    var onScroll = function () { header.classList.toggle("scrolled", window.scrollY > 8); };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }
  if (toggle && nav) {
    var setOpen = function (open) {
      nav.classList.toggle("open", open);
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", open ? "Menü schliessen" : "Menü öffnen");
    };
    toggle.addEventListener("click", function () { setOpen(!nav.classList.contains("open")); });
    nav.addEventListener("click", function (e) { if (e.target.closest("a")) setOpen(false); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") setOpen(false); });
  }

  var links = Array.prototype.slice.call(document.querySelectorAll('.main-nav a[href^="#"]:not(.btn)'));
  if ("IntersectionObserver" in window && links.length) {
    var byId = {};
    links.forEach(function (a) { byId[a.getAttribute("href").slice(1)] = a; });
    var spy = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting && byId[en.target.id]) {
          links.forEach(function (a) { a.removeAttribute("aria-current"); });
          byId[en.target.id].setAttribute("aria-current", "true");
        }
      });
    }, { rootMargin: "-45% 0px -50% 0px" });
    Object.keys(byId).forEach(function (id) { var s = document.getElementById(id); if (s) spy.observe(s); });
  }

  /* ---------- Einblenden ---------- */
  var reveals = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window) {
    var ro = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add("visible"); ro.unobserve(en.target); } });
    }, { threshold: 0.1 });
    reveals.forEach(function (el) { ro.observe(el); });
  } else {
    reveals.forEach(function (el) { el.classList.add("visible"); });
  }
  document.querySelectorAll("[data-year]").forEach(function (el) { el.textContent = String(Math.max(2027, new Date().getFullYear())); });

  /* ---------- Formular-Hilfen ---------- */
  var cfg = window.SEEZWERGLI_CONFIG || {};
  var apiBase = (cfg.apiBase || "").replace(/\/+$/, "");
  var apiConfigured = apiBase && apiBase.indexOf("__API_BASE__") === -1;
  var emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var MAIL = '<a href="mailto:info@spielgruppe-seezwergli.ch">info@spielgruppe-seezwergli.ch</a>';

  function fieldOf(el) { return el.closest(".field"); }
  function setInvalid(f, bad) { if (f) f.classList.toggle("invalid", bad); }
  function birthOk(v) {
    if (!v) return false;
    var d = new Date(v + "T00:00:00"); if (isNaN(d)) return false;
    var now = new Date(), min = new Date(now.getFullYear() - 7, now.getMonth(), now.getDate());
    return d <= now && d >= min;
  }
  function elementOk(el) {
    if (el.type === "checkbox") return el.checked;
    if (el.type === "email") return emailRe.test(el.value.trim());
    if (el.type === "date") return birthOk(el.value);
    if (el.pattern) return new RegExp("^(?:" + el.pattern + ")$").test(el.value.trim());
    return el.value.trim().length > 0;
  }
  function checkField(f) {
    if (!f) return true;
    if (f.dataset.group === "halbtage") { var ok = !!f.querySelector('input[name="halbtage"]:checked'); setInvalid(f, !ok); return ok; }
    var req = f.querySelectorAll("input[required], select[required], textarea[required]");
    if (!req.length) return true;
    var good = Array.prototype.every.call(req, elementOk);
    setInvalid(f, !good);
    return good;
  }
  /** Prüft alle Felder innerhalb eines Containers (ganzes Formular oder ein Schritt). */
  function validate(scope) {
    var fields = scope.querySelectorAll(".field");
    var ok = true;
    fields.forEach(function (f) { if (!checkField(f)) ok = false; });
    if (!ok) {
      var first = scope.querySelector(".field.invalid");
      var el = first && first.querySelector("input:not([disabled]), select, textarea");
      if (el) el.focus({ preventScroll: true });
      if (first) first.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    return ok;
  }
  function serialize(form) {
    var data = {};
    new FormData(form).forEach(function (v, k) {
      if (k === "halbtage") (data[k] = data[k] || []).push(v);
      else data[k] = typeof v === "string" ? v.trim() : v;
    });
    return data;
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function chf(n) { return "CHF " + n.toLocaleString("de-CH"); }

  var LABEL = { Mo: "Montag", Di: "Dienstag", Mi: "Mittwoch", Do: "Donnerstag", Fr: "Freitag", VM: "Vormittag", NM: "Nachmittag" };
  function costOf(form) {
    var sel = Array.prototype.map.call(form.querySelectorAll('input[name="halbtage"]:checked'), function (i) { return i.value; });
    var vm = sel.filter(function (v) { return /VM$/.test(v); }).length;
    var early = form.querySelector('input[name="fruehaufsteher"]');
    return { sel: sel, total: sel.length * 900 + (early && early.checked ? vm * 200 : 0) };
  }

  /* ---------- Schritte im Anmeldeformular ---------- */
  function initSteps(form) {
    var steps = Array.prototype.slice.call(form.querySelectorAll(".step"));
    if (!steps.length) return;
    var bars = form.querySelectorAll(".progress li");
    var prev = form.querySelector("[data-prev]");
    var next = form.querySelector("[data-next]");
    var submit = form.querySelector("[data-submit]");
    var costEl = form.querySelector("[data-cost]");
    var summary = form.querySelector("[data-summary]");
    var current = 0;

    function updateCost() { if (costEl) costEl.textContent = chf(costOf(form).total); }
    form.addEventListener("change", function (e) { if (e.target.name === "halbtage" || e.target.name === "fruehaufsteher") updateCost(); });
    updateCost();

    function renderSummary() {
      if (!summary) return;
      var d = serialize(form), c = costOf(form);
      var eintritt = form.querySelector('select[name="eintritt"]');
      var rows = [
        ["Kind", (d.kindVorname || "") + " " + (d.kindNachname || "")],
        ["Kontakt", (d.elternVorname || "") + " " + (d.elternNachname || "") + ", " + (d.email || "")],
        ["Eintritt", eintritt && eintritt.selectedIndex > 0 ? eintritt.options[eintritt.selectedIndex].text : ""],
        ["Halbtage", c.sel.map(function (v) { var p = v.split("-"); return LABEL[p[0]] + " " + LABEL[p[1]]; }).join(", ")],
        ["Kosten", chf(c.total) + " pro Jahr"]
      ];
      summary.innerHTML = "<dl>" + rows.map(function (r) { return "<dt>" + esc(r[0]) + "</dt><dd>" + esc(r[1]) + "</dd>"; }).join("") + "</dl>";
      summary.hidden = false;
    }

    function show(i, focus) {
      current = i;
      steps.forEach(function (s, n) { s.classList.toggle("active", n === i); });
      bars.forEach(function (b, n) { b.classList.toggle("done", n < i); b.classList.toggle("current", n === i); });
      prev.hidden = i === 0;
      next.hidden = i === steps.length - 1;
      submit.hidden = i !== steps.length - 1;
      if (i === steps.length - 1) renderSummary();
      if (focus) {
        form.closest(".form-card").scrollIntoView({ behavior: "smooth", block: "start" });
        var lg = steps[i].querySelector("legend");
        if (lg) { lg.setAttribute("tabindex", "-1"); lg.focus({ preventScroll: true }); }
      }
    }
    next.addEventListener("click", function () { if (validate(steps[current])) show(current + 1, true); });
    prev.addEventListener("click", function () { show(current - 1, true); });
    form.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && e.target.tagName === "INPUT" && current < steps.length - 1) { e.preventDefault(); next.click(); }
    });
    form._showStep = show;
    form._stepOf = function (el) { return steps.indexOf(el.closest(".step")); };
    show(0, false);
  }

  /* ---------- Absenden ---------- */
  document.querySelectorAll("form.js-form").forEach(function (form) {
    var ts = form.querySelector('input[name="ts"]');
    if (ts) ts.value = String(Date.now());
    initSteps(form);

    ["input", "change"].forEach(function (ev) {
      form.addEventListener(ev, function (e) { var f = fieldOf(e.target); if (f && f.classList.contains("invalid")) checkField(f); });
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var status = form.querySelector(".form-status");
      var showStatus = function (html) { status.className = "form-status show error"; status.innerHTML = html; };

      if (!validate(form)) {
        // Bei Schritten: zum ersten Schritt mit Fehler springen
        var bad = form.querySelector(".field.invalid");
        if (bad && form._showStep) { form._showStep(form._stepOf(bad), true); }
        showStatus("Bitte prüft die markierten Felder.");
        return;
      }
      if (!apiConfigured) {
        showStatus("Das Formular ist in dieser Vorschau noch nicht mit dem Server verbunden. Bitte schreibt uns vorerst an " + MAIL + ".");
        return;
      }

      var kind = form.dataset.form;
      var btn = form.querySelector('button[type="submit"]');
      var label = btn.innerHTML;
      btn.disabled = true; btn.innerHTML = "Wird gesendet …";

      fetch(apiBase + "/api/" + kind, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify(serialize(form))
      })
        .then(function (res) { return res.json().catch(function () { return {}; }).then(function (b) { return { ok: res.ok, body: b }; }); })
        .then(function (r) {
          if (r.ok) {
            var title = kind === "anmeldung" ? "Herzlichen Dank für eure Anmeldung!" : "Merci vielmal für eure Nachricht!";
            var text = kind === "anmeldung"
              ? "Wir haben euch eine Bestätigung per E-Mail geschickt und melden uns so bald wie möglich mit der definitiven Platzzusage."
              : "Wir melden uns so bald wie möglich bei euch.";
            form.innerHTML = '<div class="form-success" role="status" tabindex="-1"><img class="big" src="assets/img/logo-mark.svg" alt=""><h3>' + title + "</h3><p>" + text + '</p><p class="sign">Biljana &amp; Blerina</p></div>';
            var s = form.querySelector(".form-success"); s.focus(); s.scrollIntoView({ behavior: "smooth", block: "center" });
          } else {
            if (r.body && r.body.fields) r.body.fields.forEach(function (n) { var el = form.querySelector('[name="' + n + '"]'); if (el) setInvalid(fieldOf(el), true); });
            var bad = form.querySelector(".field.invalid");
            if (bad && form._showStep) form._showStep(form._stepOf(bad), true);
            showStatus(((r.body && r.body.message) || "Leider ist ein Fehler aufgetreten.") + " Versucht es nochmals oder schreibt uns an " + MAIL + ".");
            btn.disabled = false; btn.innerHTML = label;
          }
        })
        .catch(function () {
          showStatus("Die Verbindung hat leider nicht geklappt. Bitte prüft eure Internetverbindung oder schreibt uns an " + MAIL + ".");
          btn.disabled = false; btn.innerHTML = label;
        });
    });
  });
})();
