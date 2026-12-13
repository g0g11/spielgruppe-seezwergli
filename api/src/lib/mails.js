"use strict";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const HALBTAG_LABEL = {
  "Mo-VM": "Montag Vormittag", "Mo-NM": "Montag Nachmittag",
  "Di-VM": "Dienstag Vormittag", "Di-NM": "Dienstag Nachmittag",
  "Mi-VM": "Mittwoch Vormittag",
  "Do-VM": "Donnerstag Vormittag", "Do-NM": "Donnerstag Nachmittag",
  "Fr-VM": "Freitag Vormittag", "Fr-NM": "Freitag Nachmittag",
};
const EINTRITT_LABEL = {
  "2027-08-23": "Spielgruppenjahr 2027/28 (ab 23. August 2027)",
  "2028-02": "Ab Februar 2028 (2. Semester)",
  "2028-08": "Spielgruppenjahr 2028/29",
  anderes: "Anderer Zeitpunkt (siehe Bemerkungen)",
};

const formatDate = (iso) => {
  const [y, m, d] = String(iso).split("-");
  return d && m && y ? `${d}.${m}.${y}` : iso;
};

function costs(data) {
  const halbtage = data.halbtage.length;
  const vormittage = data.halbtage.filter((h) => h.endsWith("VM")).length;
  const frueh = data.fruehaufsteher ? vormittage * 200 : 0;
  return { halbtage, total: halbtage * 900 + frueh, frueh };
}

function layout(title, inner) {
  return `<!DOCTYPE html><html lang="de-CH"><head><meta charset="utf-8"><title>${esc(title)}</title></head>
<body style="margin:0;background:#fff8ec;font-family:Nunito,Segoe UI,Arial,sans-serif;color:#1f2a44">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fff8ec;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;background:#ffffff;border-radius:20px;overflow:hidden">
<tr><td style="background:#22b5bf;padding:22px 28px;color:#ffffff;font-size:26px;font-weight:bold">Seezwergli
<div style="font-size:11px;letter-spacing:3px;font-weight:bold;opacity:.85">SPIELGRUPPE · ALTENDORF</div></td></tr>
<tr><td style="padding:28px">${inner}</td></tr>
<tr><td style="background:#1f2a44;color:#ffffffcc;padding:16px 28px;font-size:12px">Verein Spielgruppe Seezwergli · 8852 Altendorf SZ · <a href="${esc(process.env.SITE_URL || "")}" style="color:#ffc93c">${esc((process.env.SITE_URL || "").replace(/^https?:\/\//, ""))}</a></td></tr>
</table></td></tr></table></body></html>`;
}

function rows(pairs) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;font-size:14px">${pairs
    .filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== "")
    .map(
      ([k, v]) =>
        `<tr><td style="padding:7px 10px 7px 0;color:#4a5570;vertical-align:top;width:40%;border-bottom:1px solid #f1ead9">${esc(k)}</td><td style="padding:7px 0;border-bottom:1px solid #f1ead9;white-space:pre-wrap">${esc(v)}</td></tr>`
    )
    .join("")}</table>`;
}

function anmeldungPairs(d) {
  const c = costs(d);
  return [
    ["Kind", `${d.kindVorname} ${d.kindNachname}`],
    ["Geburtsdatum", formatDate(d.kindGeburtsdatum)],
    ["Geschlecht", d.kindGeschlecht],
    ["Sprache(n)", d.kindSprachen],
    ["Gesundheit / Allergien", d.kindGesundheit],
    ["Erziehungsberechtigte/r", `${d.elternVorname} ${d.elternNachname}`],
    ["Adresse", `${d.strasse}, ${d.plz} ${d.ort}`],
    ["E-Mail", d.email],
    ["Telefon", d.telefon],
    ["Zweite Bezugsperson", [d.eltern2Name, d.eltern2Telefon].filter(Boolean).join(", ")],
    ["Eintritt", EINTRITT_LABEL[d.eintritt] || d.eintritt],
    ["Halbtage", d.halbtage.map((h) => HALBTAG_LABEL[h] || h).join("\n")],
    ["Frühaufsteher (ab 08:00)", d.fruehaufsteher ? "Ja" : "Nein"],
    ["Andere Tage möglich", d.flexibel],
    ["Voraussichtliche Kosten", `CHF ${c.total.toLocaleString("de-CH")} pro Jahr`],
    ["Erfahren über", d.quelle],
    ["Bemerkungen", d.bemerkungen],
  ];
}

function anmeldungTeam(d) {
  const subject = `Neue Anmeldung: ${d.kindVorname} ${d.kindNachname}`;
  const html = layout(subject, `<h1 style="font-size:22px;margin:0 0 16px">🎉 Neue Anmeldung eingegangen</h1>${rows(anmeldungPairs(d))}
<p style="font-size:13px;color:#4a5570;margin-top:20px">Die Anmeldung ist in Table Storage (Tabelle «anmeldungen») gespeichert. Mit «Antworten» schreibt ihr direkt an die Eltern.</p>`);
  const text = `${subject}\n\n${anmeldungPairs(d).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join("\n")}`;
  return { subject, html, text };
}

// Für die Bestätigung an die Eltern: ohne Freitexte (Missbrauchsschutz) und ohne Gesundheitsangaben.
const confirmPairs = (d) => anmeldungPairs(d).filter(([k]) => !["Gesundheit / Allergien", "Bemerkungen"].includes(k));

function anmeldungEltern(d) {
  const subject = "Eure Anmeldung bei der Spielgruppe Seezwergli";
  const html = layout(subject, `<h1 style="font-size:22px;margin:0 0 12px">Herzlichen Dank, ${esc(d.elternVorname)}!</h1>
<p style="font-size:15px;line-height:1.6">Wir haben die Anmeldung für <strong>${esc(d.kindVorname)}</strong> erhalten und freuen uns sehr! Wir prüfen alle Anmeldungen sorgfältig und melden uns so bald wie möglich mit der definitiven Platzbestätigung. Erst mit dieser Bestätigung wird die Anmeldung verbindlich.</p>
<p style="font-size:15px;line-height:1.6">Hier eure Angaben zur Kontrolle:</p>
${rows(confirmPairs(d))}
<p style="font-size:15px;line-height:1.6;margin-top:20px">Stimmt etwas nicht oder habt ihr Fragen? Antwortet einfach auf diese E-Mail oder schreibt uns an <a href="mailto:${esc(process.env.MAIL_RECIPIENT)}">${esc(process.env.MAIL_RECIPIENT)}</a>.</p>
<p style="font-size:15px;line-height:1.6">Herzliche Grüsse<br><strong>Biljana &amp; Blerina</strong><br>Spielgruppe Seezwergli</p>`);
  const text = `Herzlichen Dank, ${d.elternVorname}!\n\nWir haben die Anmeldung für ${d.kindVorname} erhalten und melden uns so bald wie möglich mit der definitiven Platzbestätigung. Erst mit dieser Bestätigung wird die Anmeldung verbindlich.\n\nEure Angaben:\n${confirmPairs(d).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join("\n")}\n\nHerzliche Grüsse\nBiljana & Blerina\nSpielgruppe Seezwergli`;
  return { subject, html, text };
}

function kontaktPairs(d) {
  return [["Anliegen", d.anliegen], ["Name", d.name], ["E-Mail", d.email], ["Telefon", d.telefon], ["Nachricht", d.nachricht]];
}

function kontaktTeam(d) {
  const subject = `Kontaktanfrage (${d.anliegen}): ${d.name}`;
  const html = layout(subject, `<h1 style="font-size:22px;margin:0 0 16px">✉️ Neue Nachricht über die Webseite</h1>${rows(kontaktPairs(d))}`);
  const text = `${subject}\n\n${kontaktPairs(d).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join("\n")}`;
  return { subject, html, text };
}

function kontaktAbsender(d) {
  const subject = "Danke für eure Nachricht an die Spielgruppe Seezwergli";
  const extra =
    d.anliegen === "Tag der offenen Tür"
      ? "<p style=\"font-size:15px;line-height:1.6\">Sobald das Datum für den Tag der offenen Tür feststeht, laden wir euch gerne ein.</p>"
      : d.anliegen === "Warteliste"
      ? "<p style=\"font-size:15px;line-height:1.6\">Wir melden uns, sobald wir euch mehr zu freien Plätzen sagen können.</p>"
      : "";
  const html = layout(subject, `<h1 style="font-size:22px;margin:0 0 12px">Merci vielmal, ${esc(d.name)}!</h1>
<p style="font-size:15px;line-height:1.6">Wir haben eure Nachricht erhalten und antworten in der Regel innert zwei Arbeitstagen.</p>${extra}
<p style="font-size:15px;line-height:1.6">Herzliche Grüsse<br><strong>Biljana &amp; Blerina</strong><br>Spielgruppe Seezwergli</p>`);
  const text = `Merci vielmal, ${d.name}!\n\nWir haben eure Nachricht erhalten und antworten in der Regel innert zwei Arbeitstagen.\n\nHerzliche Grüsse\nBiljana & Blerina\nSpielgruppe Seezwergli`;
  return { subject, html, text };
}

module.exports = { anmeldungTeam, anmeldungEltern, kontaktTeam, kontaktAbsender, costs };
