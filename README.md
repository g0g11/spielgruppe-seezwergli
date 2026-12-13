# Webseite Spielgruppe Seezwergli

Webseite der Spielgruppe Seezwergli in Altendorf SZ. Sie ist statisch auf Azure Storage gehostet und hat ein Anmelde- und ein Kontaktformular. Die Formulare verarbeitet eine Azure Function.

## Aufbau

Es gibt zurzeit **zwei Designvorschläge** mit gleichen Inhalten und gleichen Formularfeldern (beide nutzen dieselbe Azure Function):

| Ordner | Version | Charakter |
|---|---|---|
| `site/` | Version 1 «Bunt» | verspielt, Regenbogen-Logo mit Zwerg als «i», Fredoka/Nunito, Anmeldung auf einer Seite |
| `site-v2/` | Version 2 «Seeufer» | warm und fröhlich, Logo Zwerg im Boot mit Zipfelmütze als Segel, Fraunces/Figtree, Anmeldung in 4 Schritten mit Kostenrechner |

Vorschau auf GitHub Pages: https://g0g11.github.io/spielgruppe-seezwergli/ (Auswahlseite aus `preview/`, Versionen unter `/v1/` und `/v2/`). Nach dem Entscheid wird die gewählte Version zu `site/`, der andere Ordner und `preview/` werden entfernt.

```
site/                 Statische Webseite (ohne Build-Schritt, direkt hochladbar)
site-v2/              Zweiter Designvorschlag, gleicher Aufbau wie site/
preview/              Auswahlseite für die Designvorschau auf GitHub Pages
  index.html          Startseite mit allen Abschnitten (Über uns, Philosophie, Angebot, Anmeldung, FAQ, Kontakt)
  bedingungen.html    Allgemeine Bedingungen (ENTWURF, siehe unten)
  impressum.html, datenschutz.html
  danke.html, fehler.html   Rückmeldeseiten, wenn das Formular ohne JavaScript gesendet wird
  404.html            Fehlerseite für die statische Website
  assets/             CSS, JS, Grafiken (SVG), Schriften (selbst gehostet)
api/                  Azure Function (Node.js): POST /api/anmeldung, POST /api/kontakt, GET /api/health
infra/                Bicep: Storage, Function App, Communication Services, optional Front Door
.github/workflows/    Pipeline: Tests, Infrastruktur, Upload der Webseite, Deployment der Function
```

## Architektur

```
Browser ──► Azure Storage, statische Website ($web)        (optional: Front Door für eigene Domain mit HTTPS)
   │
   └─ Formular (fetch, JSON) ──► Azure Function (Flex Consumption)
                                   ├─► Table Storage: Tabellen «anmeldungen» und «kontakte»
                                   └─► Azure Communication Services Email
                                         ├─ Benachrichtigung an die Spielgruppe (Antworten geht direkt an die Eltern)
                                         └─ Eingangsbestätigung an die Eltern
```

- **Keine Secrets**: Die Function greift per Managed Identity auf Storage und Communication Services zu. Storage erlaubt keine Shared Keys.
- **Daten in der Schweiz**: Region Switzerland North, ACS mit Datenstandort Schweiz.
- **Spam-Schutz**: Honeypot-Feld, Mindestzeit von 3 Sekunden zwischen Laden und Absenden, Begrenzung pro IP, Prüfung aller Felder auf dem Server.
- **Kein Datenverlust**: Die Anmeldung wird zuerst gespeichert, dann werden die E-Mails verschickt. Scheitert der Versand, bleibt der Eintrag in der Tabelle und der Fehler erscheint in Application Insights.
- **Ohne JavaScript** funktionieren die Formulare auch: Sie senden einen klassischen POST, die Function leitet danach auf `danke.html` oder `fehler.html` weiter.
- **Datenschutz**: keine Cookies, kein Tracking, kein Google Fonts, keine eingebettete Karte.

## Lokal ansehen

```powershell
cd site
python -m http.server 8080
# http://localhost:8080
```

Ohne verbundene Function zeigt das Formular nach der Prüfung einen Hinweis mit der E-Mail-Adresse.

API-Tests: `cd api; npm ci; npm test`

Function lokal starten (braucht Azure Functions Core Tools und eine Anmeldung mit `az login`): `local.settings.sample.json` nach `local.settings.json` kopieren, Werte eintragen, dann `func start`. In `site/assets/js/config.js` für den lokalen Test `apiBase` auf `http://localhost:7071` setzen, aber nicht committen.

## Deployment

Das Deployment läuft ausschliesslich über die Pipeline [.github/workflows/deploy.yml](.github/workflows/deploy.yml), bei jedem Push auf `main`.

Einmalige Einrichtung:

1. Ressourcengruppe `rg-seezwergli-prod` in Switzerland North anlegen.
2. App-Registrierung mit Federated Credential für das GitHub-Repo (Environment `prod`) anlegen.
3. Der App diese Rollen auf der Ressourcengruppe geben:
   - **Contributor** (Ressourcen anlegen)
   - **Role Based Access Control Administrator** (Rollenzuweisungen für die Managed Identity), idealerweise eingeschränkt auf die Rollen aus `main.bicep`
   - **Storage Blob Data Contributor** (statische Website aktivieren und Dateien hochladen)
4. In GitHub die Variablen `AZURE_CLIENT_ID`, `AZURE_TENANT_ID` und `AZURE_SUBSCRIPTION_ID` setzen (Repository oder Environment `prod`; das sind IDs, keine Secrets).

Die Pipeline ersetzt den Platzhalter `__API_BASE__` in `config.js` und in den `action`-Attributen der Formulare automatisch durch die URL der Function App.

## Eigene Domain www.spielgruppe-seezwergli.ch

Die statische Website von Azure Storage unterstützt eine eigene Domain mit HTTPS **nicht direkt**. Dafür gibt es drei Varianten:

| Variante | Kosten | Hinweis |
|---|---|---|
| Azure Front Door Standard (`enableFrontDoor = true`, `customDomain = 'www.spielgruppe-seezwergli.ch'`) | ca. CHF 30–35 pro Monat Grundgebühr | in Bicep vorbereitet, verwaltetes Zertifikat. Danach CNAME `www` auf den Front-Door-Host und TXT `_dnsauth.www` mit dem Validierungstoken (Ausgabe `customDomainValidationToken`) setzen |
| Vorgeschalteter DNS-Proxy mit HTTPS (z. B. Cloudflare Free) | gratis | Proxy zeigt auf den Storage-Endpunkt `*.web.core.windows.net`. Dafür muss die DNS-Verwaltung zum Proxy-Anbieter wechseln |
| Azure Static Web Apps (Free) statt Storage | gratis | eigene Domain und HTTPS inklusive, `site/` und `api/` liessen sich fast unverändert übernehmen |

Nach dem Wechsel auf die eigene Domain `SITE_URL` (Bicep-Parameter, wird automatisch gesetzt) und CORS prüfen.

## E-Mail-Absender

Zu Beginn verschickt die Function von einer Azure-verwalteten Absenderadresse (`DoNotReply@<guid>.azurecomm.net`). Damit die Mails von `info@spielgruppe-seezwergli.ch` bzw. `noreply@spielgruppe-seezwergli.ch` kommen, die Domain im Email Communication Service hinzufügen, per DNS verifizieren (SPF, DKIM) und `MAIL_SENDER` anpassen. Das hilft auch gegen den Spam-Ordner.

## Anmeldungen ansehen

Die Anmeldungen liegen in Table Storage (Tabelle `anmeldungen`, Partition = Eintrittstermin, neuste zuerst). Ansehen lassen sie sich mit dem Azure Storage Explorer oder im Azure-Portal unter «Storage-Browser». Die Spielgruppenleiterinnen erhalten zusätzlich jede Anmeldung per E-Mail. Für den Lesezugriff reicht die Rolle **Storage Table Data Reader**.

## Offene Punkte (vor Livegang)

Platzhalter sind auf der Seite gelb markiert (`class="placeholder"`):

- [ ] Adresse der Spielgruppe (index, impressum, datenschutz)
- [ ] Telefonnummer, auch der `tel:`-Link in `index.html`
- [ ] E-Mail-Adresse bestätigen (aktuell angenommen: `info@spielgruppe-seezwergli.ch`)
- [ ] Seit wann Blerina in Altendorf lebt
- [ ] Datum für den Tag der offenen Tür, sobald bekannt
- [ ] **Allgemeine Bedingungen**: Der Entwurf muss vom Vorstand geprüft und ergänzt werden (Kündigungsfrist, Zahlungsfrist, Versicherung)
- [ ] Datenschutzerklärung: Datum «Stand» und Aufbewahrungsfrist
- [ ] Tagesablauf «Ein Morgen bei den Seezwergli» ist ein Vorschlag, bitte prüfen
- [ ] Fotos des Teams statt der Zwerg-Avatare (Kommentare in `index.html` zeigen, wo)
- [ ] Optional: Vorschaubild für Social Media (`og:image`, 1200×630 PNG)
