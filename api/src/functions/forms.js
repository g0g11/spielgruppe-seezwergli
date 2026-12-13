"use strict";

const { app } = require("@azure/functions");
const { validateAnmeldung, validateKontakt, looksLikeSpam } = require("../lib/validate");
const { saveEntry, sendMail } = require("../lib/services");
const mails = require("../lib/mails");

/* ---------- Hilfsfunktionen ---------- */

// Einfache Begrenzung pro IP und Instanz (Schutz gegen Massenversand).
const hits = new Map();
const LIMIT = 5;
const WINDOW_MS = 10 * 60 * 1000;
function rateLimited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > LIMIT;
}

function clientIp(request) {
  const fwd = request.headers.get("x-forwarded-for") || "";
  return fwd.split(",")[0].trim().replace(/:\d+$/, "") || "unbekannt";
}

/** Liest JSON oder klassische Formulardaten (Fallback ohne JavaScript). */
async function readBody(request) {
  const type = (request.headers.get("content-type") || "").toLowerCase();
  if (type.includes("application/json")) {
    return { raw: (await request.json()) || {}, isForm: false };
  }
  if (type.includes("application/x-www-form-urlencoded") || type.includes("multipart/form-data")) {
    const fd = await request.formData();
    const raw = {};
    for (const [k, v] of fd.entries()) {
      if (k in raw) raw[k] = [].concat(raw[k], v);
      else raw[k] = v;
    }
    return { raw, isForm: true };
  }
  return { raw: null, isForm: false };
}

function respond(isForm, status, body) {
  if (isForm) {
    const site = (process.env.SITE_URL || "").replace(/\/+$/, "");
    return { status: 303, headers: { Location: `${site}/${status < 300 ? "danke.html" : "fehler.html"}` } };
  }
  return { status, jsonBody: body };
}

/* ---------- Gemeinsamer Ablauf ---------- */

function makeHandler({ validate, table, partition, teamMail, confirmMail }) {
  return async (request, context) => {
    let parsed;
    try {
      parsed = await readBody(request);
    } catch {
      return { status: 400, jsonBody: { message: "Die Anfrage konnte nicht gelesen werden." } };
    }
    const { raw, isForm } = parsed;
    if (!raw || typeof raw !== "object") {
      return { status: 415, jsonBody: { message: "Nicht unterstütztes Format." } };
    }

    // Spam: so tun, als ob alles geklappt hätte, aber nichts speichern oder senden.
    if (looksLikeSpam(raw)) {
      context.warn("Formular als Spam verworfen");
      return respond(isForm, 200, { ok: true });
    }
    if (rateLimited(clientIp(request))) {
      return respond(isForm, 429, { message: "Zu viele Anfragen in kurzer Zeit. Bitte wartet einige Minuten." });
    }

    const { data, errors } = validate(raw);
    if (errors.length) {
      return respond(isForm, 400, { message: "Bitte prüft die markierten Felder.", fields: errors });
    }

    // 1. Speichern – damit geht keine Anmeldung verloren, auch wenn der Mailversand scheitert.
    let id;
    try {
      id = await saveEntry(table, partition(data), data);
    } catch (err) {
      context.error("Speichern fehlgeschlagen", err);
      return respond(isForm, 500, { message: "Leider konnten wir eure Angaben nicht speichern." });
    }

    // 2. E-Mails an das Team und als Bestätigung an den Absender.
    const team = teamMail(data);
    const confirm = confirmMail(data);
    const results = await Promise.allSettled([
      sendMail({ to: process.env.MAIL_RECIPIENT.split(/[;,]/).map((s) => s.trim()).filter(Boolean), replyTo: data.email, ...team }),
      sendMail({ to: data.email, replyTo: process.env.MAIL_RECIPIENT.split(/[;,]/)[0].trim(), ...confirm }),
    ]);
    results.forEach((r, i) => {
      if (r.status === "rejected") context.error(`E-Mail ${i === 0 ? "an Team" : "Bestätigung"} fehlgeschlagen (Eintrag ${id})`, r.reason);
    });

    context.log(`${table}: Eintrag ${id} gespeichert`);
    return respond(isForm, 200, { ok: true });
  };
}

/* ---------- Endpunkte ---------- */

app.http("anmeldung", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "anmeldung",
  handler: makeHandler({
    validate: validateAnmeldung,
    table: "anmeldungen",
    partition: (d) => d.eintritt,
    teamMail: mails.anmeldungTeam,
    confirmMail: mails.anmeldungEltern,
  }),
});

app.http("kontakt", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "kontakt",
  handler: makeHandler({
    validate: validateKontakt,
    table: "kontakte",
    partition: (d) => d.anliegen.replace(/[^A-Za-z]/g, ""),
    teamMail: mails.kontaktTeam,
    confirmMail: mails.kontaktAbsender,
  }),
});

app.http("health", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "health",
  handler: async () => ({ status: 200, jsonBody: { ok: true } }),
});
