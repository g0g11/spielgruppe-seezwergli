"use strict";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PLZ_RE = /^\d{4}$/;
const HALBTAGE = new Set(["Mo-VM", "Mo-NM", "Di-VM", "Di-NM", "Mi-VM", "Do-VM", "Do-NM", "Fr-VM", "Fr-NM"]);
const EINTRITT = new Set(["2027-08-23", "2028-02", "2028-08", "anderes"]);
const ANLIEGEN = new Set(["Frage", "Tag der offenen Tür", "Warteliste"]);

/** Kürzt und bereinigt einen Text (Steuerzeichen entfernen, Länge begrenzen). */
function clean(value, max = 200) {
  if (value === undefined || value === null) return "";
  if (Array.isArray(value)) value = value[0];
  return String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
    .slice(0, max);
}

function list(value) {
  if (value === undefined || value === null || value === "") return [];
  return (Array.isArray(value) ? value : [value]).map((v) => clean(v, 10));
}

function isValidBirthdate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return false;
  const now = new Date();
  const min = new Date(Date.UTC(now.getUTCFullYear() - 7, now.getUTCMonth(), now.getUTCDate()));
  return d <= now && d >= min;
}

/**
 * Prüft eine Anmeldung. Gibt { data, errors } zurück;
 * errors enthält die Namen der fehlerhaften Felder.
 */
function validateAnmeldung(raw) {
  const data = {
    kindVorname: clean(raw.kindVorname, 80),
    kindNachname: clean(raw.kindNachname, 80),
    kindGeburtsdatum: clean(raw.kindGeburtsdatum, 10),
    kindGeschlecht: clean(raw.kindGeschlecht, 20),
    kindSprachen: clean(raw.kindSprachen, 120),
    kindGesundheit: clean(raw.kindGesundheit, 1000),
    elternVorname: clean(raw.elternVorname, 80),
    elternNachname: clean(raw.elternNachname, 80),
    email: clean(raw.email, 160).toLowerCase(),
    telefon: clean(raw.telefon, 40),
    strasse: clean(raw.strasse, 120),
    plz: clean(raw.plz, 4),
    ort: clean(raw.ort, 80),
    eltern2Name: clean(raw.eltern2Name, 120),
    eltern2Telefon: clean(raw.eltern2Telefon, 40),
    eintritt: clean(raw.eintritt, 20),
    halbtage: list(raw.halbtage).filter((h) => HALBTAGE.has(h)),
    fruehaufsteher: clean(raw.fruehaufsteher, 3) === "ja",
    flexibel: clean(raw.flexibel, 60),
    quelle: clean(raw.quelle, 60),
    bemerkungen: clean(raw.bemerkungen, 2000),
    agb: clean(raw.agb, 3) === "ja",
    datenschutz: clean(raw.datenschutz, 3) === "ja",
  };

  const errors = [];
  for (const f of ["kindVorname", "kindNachname", "elternVorname", "elternNachname", "telefon", "strasse", "ort"]) {
    if (!data[f]) errors.push(f);
  }
  if (!isValidBirthdate(data.kindGeburtsdatum)) errors.push("kindGeburtsdatum");
  if (!EMAIL_RE.test(data.email)) errors.push("email");
  if (!PLZ_RE.test(data.plz)) errors.push("plz");
  if (!EINTRITT.has(data.eintritt)) errors.push("eintritt");
  if (data.halbtage.length === 0) errors.push("halbtage");
  if (!data.agb) errors.push("agb");
  if (!data.datenschutz) errors.push("datenschutz");

  return { data, errors };
}

function validateKontakt(raw) {
  const anliegen = clean(raw.anliegen, 40);
  const data = {
    anliegen: ANLIEGEN.has(anliegen) ? anliegen : "Frage",
    name: clean(raw.name, 120),
    email: clean(raw.email, 160).toLowerCase(),
    telefon: clean(raw.telefon, 40),
    nachricht: clean(raw.nachricht, 3000),
    datenschutz: clean(raw.datenschutz, 3) === "ja",
  };
  const errors = [];
  if (!data.name) errors.push("name");
  if (!EMAIL_RE.test(data.email)) errors.push("email");
  if (!data.nachricht) errors.push("nachricht");
  if (!data.datenschutz) errors.push("datenschutz");
  return { data, errors };
}

/**
 * Einfacher Spam-Schutz: Honeypot-Feld muss leer sein und
 * zwischen Laden und Absenden müssen mindestens 3 Sekunden liegen.
 */
function looksLikeSpam(raw) {
  if (clean(raw.website, 200)) return true;
  const ts = Number(clean(raw.ts, 20));
  if (ts && Date.now() - ts < 3000) return true;
  return false;
}

module.exports = { validateAnmeldung, validateKontakt, looksLikeSpam, clean };
