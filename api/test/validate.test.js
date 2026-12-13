"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { validateAnmeldung, validateKontakt, looksLikeSpam } = require("../src/lib/validate");
const mails = require("../src/lib/mails");

const birth = (() => { const d = new Date(); d.setFullYear(d.getFullYear() - 2); return d.toISOString().slice(0, 10); })();
const good = {
  kindVorname: "Lina", kindNachname: "Muster", kindGeburtsdatum: birth,
  elternVorname: "Anna", elternNachname: "Muster", email: "Anna@Example.ch", telefon: "079 123 45 67",
  strasse: "Seestrasse 1", plz: "8852", ort: "Altendorf", eintritt: "2027-08-23",
  halbtage: ["Mo-VM", "Do-NM", "Mi-NM"], fruehaufsteher: "ja", agb: "ja", datenschutz: "ja",
  kindGesundheit: "Nussallergie", bemerkungen: "<script>x</script>",
};

test("gültige Anmeldung", () => {
  const { data, errors } = validateAnmeldung(good);
  assert.deepStrictEqual(errors, []);
  assert.strictEqual(data.email, "anna@example.ch");
  assert.deepStrictEqual(data.halbtage, ["Mo-VM", "Do-NM"]); // Mi-NM gibt es nicht
  assert.strictEqual(mails.costs(data).total, 900 * 2 + 200);
});

test("fehlende Pflichtfelder werden gemeldet", () => {
  const { errors } = validateAnmeldung({ ...good, plz: "88", halbtage: [], agb: "", kindGeburtsdatum: "2010-01-01" });
  assert.deepStrictEqual(errors.sort(), ["agb", "halbtage", "kindGeburtsdatum", "plz"]);
});

test("Kontakt", () => {
  assert.deepStrictEqual(validateKontakt({ name: "A", email: "a@b.ch", nachricht: "Hallo", datenschutz: "ja" }).errors, []);
  assert.deepStrictEqual(validateKontakt({ name: "", email: "x", nachricht: "", datenschutz: "" }).errors, ["name", "email", "nachricht", "datenschutz"]);
});

test("Spam-Erkennung", () => {
  assert.ok(looksLikeSpam({ website: "http://spam" }));
  assert.ok(looksLikeSpam({ ts: String(Date.now()) }));
  assert.ok(!looksLikeSpam({ ts: String(Date.now() - 10000) }));
});

test("Mails escapen HTML, Bestätigung ohne Gesundheit/Bemerkungen", () => {
  const { data } = validateAnmeldung(good);
  const team = mails.anmeldungTeam(data);
  assert.ok(team.html.includes("&lt;script&gt;"));
  assert.ok(team.html.includes("Nussallergie"));
  const eltern = mails.anmeldungEltern(data);
  assert.ok(!eltern.html.includes("Nussallergie"));
  assert.ok(!eltern.html.includes("script"));
});
