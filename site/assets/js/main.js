/* Spielgruppe Seezwergli – Interaktionen */
(function () {
  "use strict";
  document.documentElement.classList.remove("no-js");

  /* ---------- Mobile Navigation ---------- */
  var toggle = document.querySelector(".nav-toggle");
  var nav = document.getElementById("hauptnavigation");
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

  /* ---------- Aktiven Menüpunkt markieren ---------- */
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

  /* ---------- Einblenden beim Scrollen ---------- */
  var reveals = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window) {
    var ro = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add("visible"); ro.unobserve(en.target); } });
    }, { threshold: 0.12 });
    reveals.forEach(function (el) { ro.observe(el); });
  } else {
    reveals.forEach(function (el) { el.classList.add("visible"); });
  }

  /* ---------- Jahr im Footer ---------- */
  document.querySelectorAll("[data-year]").forEach(function (el) {
    el.textContent = String(Math.max(2027, new Date().getFullYear()));
  });

  /* ---------- Formulare ---------- */
  var cfg = window.SEEZWERGLI_CONFIG || {};
  var apiBase = (cfg.apiBase || "").replace(/\/+$/, "");
  var apiConfigured = apiBase && apiBase.indexOf("__API_BASE__") === -1;
  var emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function fieldOf(el) { return el.closest(".field"); }
  function setInvalid(field, invalid) { if (field) field.classList.toggle("invalid", invalid); }

  function validateBirthdate(value) {
    if (!value) return false;
    var d = new Date(value + "T00:00:00");
    if (isNaN(d)) return false;
    var now = new Date();
    var min = new Date(now.getFullYear() - 7, now.getMonth(), now.getDate());
    return d <= now && d >= min;
  }

  function validate(form) {
    var ok = true;
    form.querySelectorAll("input[required], select[required], textarea[required]").forEach(function (el) {
      var valid;
      if (el.type === "checkbox") valid = el.checked;
      else if (el.type === "email") valid = emailRe.test(el.value.trim());
      else if (el.type === "date") valid = validateBirthdate(el.value);
      else if (el.pattern) valid = new RegExp("^(?:" + el.pattern + ")$").test(el.value.trim());
      else valid = el.value.trim().length > 0;
      if (el.type === "checkbox") {
        // Gruppe von Pflicht-Checkboxen (z. B. AGB + Datenschutz)
        var f = fieldOf(el);
        var all = f.querySelectorAll("input[type=checkbox][required]");
        var groupOk = Array.prototype.every.call(all, function (c) { return c.checked; });
        setInvalid(f, !groupOk);
        if (!groupOk) ok = false;
      } else {
        setInvalid(fieldOf(el), !valid);
        if (!valid) ok = false;
      }
    });
    var halbtage = form.querySelector('[data-group="halbtage"]');
    if (halbtage) {
      var any = halbtage.querySelector('input[name="halbtage"]:checked');
      setInvalid(halbtage, !any);
      if (!any) ok = false;
    }
    return ok;
  }

  function serialize(form) {
    var data = {};
    new FormData(form).forEach(function (value, key) {
      if (key === "halbtage") { (data[key] = data[key] || []).push(value); }
      else data[key] = typeof value === "string" ? value.trim() : value;
    });
    return data;
  }

  function showStatus(form, type, html) {
    var box = form.querySelector(".form-status");
    box.className = "form-status show " + type;
    box.innerHTML = html;
  }

  document.querySelectorAll("form.js-form").forEach(function (form) {
    var ts = form.querySelector('input[name="ts"]');
    if (ts) ts.value = String(Date.now());

    // Fehlerhinweis entfernen, sobald korrigiert wird
    form.addEventListener("input", function (e) { var f = fieldOf(e.target); if (f && f.classList.contains("invalid")) validateQuiet(f); });
    form.addEventListener("change", function (e) { var f = fieldOf(e.target); if (f && f.classList.contains("invalid")) validateQuiet(f); });
    function validateQuiet(f) {
      var el = f.querySelector("input, select, textarea");
      if (!el) return;
      if (f.dataset.group === "halbtage") { setInvalid(f, !f.querySelector('input[name="halbtage"]:checked')); return; }
      if (el.type === "checkbox") { setInvalid(f, !Array.prototype.every.call(f.querySelectorAll("input[type=checkbox][required]"), function (c) { return c.checked; })); return; }
      if (el.type === "email") { setInvalid(f, !emailRe.test(el.value.trim())); return; }
      if (el.type === "date") { setInvalid(f, !validateBirthdate(el.value)); return; }
      setInvalid(f, el.value.trim().length === 0);
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!validate(form)) {
        var first = form.querySelector(".field.invalid");
        if (first) {
          first.scrollIntoView({ behavior: "smooth", block: "center" });
          var focusEl = first.querySelector("input:not([disabled]), select, textarea");
          if (focusEl) focusEl.focus({ preventScroll: true });
        }
        showStatus(form, "error", "Bitte prüft die markierten Felder.");
        return;
      }

      var kind = form.dataset.form; // "anmeldung" | "kontakt"
      if (!apiConfigured) {
        showStatus(form, "error", "Das Formular ist in dieser Vorschau noch nicht mit dem Server verbunden. Bitte schreibt uns vorerst per E-Mail an <a href=\"mailto:info@spielgruppe-seezwergli.ch\">info@spielgruppe-seezwergli.ch</a>.");
        return;
      }

      var btn = form.querySelector('button[type="submit"]');
      var btnText = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = "Wird gesendet …";

      fetch(apiBase + "/api/" + kind, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify(serialize(form))
      })
        .then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (body) { return { ok: res.ok, status: res.status, body: body }; });
        })
        .then(function (r) {
          if (r.ok) {
            var title = kind === "anmeldung" ? "Herzlichen Dank für eure Anmeldung!" : "Danke für eure Nachricht!";
            var text = kind === "anmeldung"
              ? "Wir haben eure Anmeldung erhalten und euch eine Bestätigung per E-Mail geschickt. Wir melden uns so bald wie möglich mit der definitiven Platzzusage."
              : "Wir haben eure Nachricht erhalten und melden uns so bald wie möglich bei euch.";
            form.innerHTML = '<div class="form-success" role="status" tabindex="-1"><div class="big" aria-hidden="true">🎉</div><h3>' + title + "</h3><p>" + text + "</p><p><strong>Biljana &amp; Blerina</strong></p></div>";
            var s = form.querySelector(".form-success");
            s.focus();
            s.scrollIntoView({ behavior: "smooth", block: "center" });
          } else {
            var msg = (r.body && r.body.message) || "Leider ist ein Fehler aufgetreten.";
            if (r.body && r.body.fields) {
              r.body.fields.forEach(function (name) {
                var el = form.querySelector('[name="' + name + '"]');
                if (el) setInvalid(fieldOf(el), true);
              });
            }
            showStatus(form, "error", msg + ' Versucht es bitte nochmals oder schreibt uns an <a href="mailto:info@spielgruppe-seezwergli.ch">info@spielgruppe-seezwergli.ch</a>.');
            btn.disabled = false; btn.innerHTML = btnText;
          }
        })
        .catch(function () {
          showStatus(form, "error", 'Die Verbindung hat leider nicht geklappt. Bitte prüft eure Internetverbindung oder schreibt uns an <a href="mailto:info@spielgruppe-seezwergli.ch">info@spielgruppe-seezwergli.ch</a>.');
          btn.disabled = false; btn.innerHTML = btnText;
        });
    });
  });
})();
