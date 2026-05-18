# IGJ Jeugdzorg Monitor — projectoverzicht

Onafhankelijke, statische dashboard-webapp voor recente openbare IGJ-rapportages over jeugdhulp,
jeugdbescherming en jeugdreclassering. Volledig in het Nederlands.

## Stack

- **Pure HTML + CSS + vanilla JS** — geen build step, geen backend. Robuust voor statische deploy.
- **Chart.js 4.4** via CDN voor de visualisaties.
- **Satoshi + JetBrains Mono** via Fontshare voor typografie.
- Data inline ingebed via `data.js` zodat de app werkt zonder fetch / cors-zorgen.

## Bestanden

| Bestand       | Inhoud                                                                    |
| ------------- | ------------------------------------------------------------------------- |
| `index.html`  | Layout: topbar, disclaimer, KPI-strip, filters, charts, tegels, tabel.    |
| `styles.css`  | Volledig design system (light + dark), KPI's, tabel, modal, region tiles. |
| `app.js`      | State, filters, sortering, charts, modal, CSV-export, dark mode toggle.   |
| `data.js`     | Inline embed van `igj_dashboard_data.json` als `window.__IGJ_DATA__`.     |
| `data.json`   | Originele dataset (referentie/backup).                                    |
| `qa-*.png`    | Playwright-screenshots (desktop/mobile, licht/donker, modal).             |

## Functionaliteit (samenvatting)

- KPI-kaarten: totaal records, onder verscherpt toezicht, met verbetermaatregelen,
  gemiddelde afgeleide score, laatst bijgewerkt.
- Filters: type (jeugdhulp / jeugdbescherming / jeugdreclassering), regio,
  maatregelstatus, zoekveld (aanbieder/plaats), checkbox "alleen verscherpt toezicht".
- Visualisaties: records per regio, gem. afgeleide score per regio, publicaties per
  kwartaal, horizontale statusverdeling.
- Regionaal overzicht: vijf landsdeel-tegels met aantal, score-progress en aantal
  aanbieders onder verscherpt toezicht (rode dot indicator).
- Sorteerbare tabel met aanbieder, regio, type, publicatiedatum, score-pill,
  maatregel-/verscherpt-badges, deadline, bronlink. Rijen onder verscherpt toezicht
  zijn licht getint én hebben een rode left-rule.
- Klikbare rij opent modal met meta-grid, label, status, tekortkomingenlijst,
  bronlink en toelichting. Esc/backdrop/X sluit.
- CSV-export van de gefilterde tabel (UTF-8 BOM, `;` separator voor Excel-NL).
- Donkere modus volgt systeemvoorkeur; toggle in topbar.
- Volledig responsief: 1400px → 390px getest.

## Designdirectie

- Geen AI-gradients. Palet: warm papier (`#f4f2ec`), inspectie-slate-teal (`#1d3b4a`)
  als brand/charts, gedempt brons (`#b07a2a`) als accent, ingehouden danger (`#9a2a2a`)
  voor verscherpt toezicht.
- Satoshi (sans) als enige UI-font. JetBrains Mono is geladen maar momenteel niet
  actief gebruikt (cijfers krijgen tabular-nums via `font-variant-numeric`).
- Geen sticky-sidebar; informatiedichtheid via grid + compacte tabel.

## Methodologische transparantie

Op drie plekken expliciet aangegeven dat het géén officiële IGJ-site is en dat de
score een afgeleide dashboardclassificatie is, geen IGJ-score:

1. Disclaimer-banner direct onder topbar.
2. Subtitel onder "Gem. afgeleide score per regio" met benadrukte waarschuwing.
3. Footnote onderaan met de volledige score-methode (0–30/31–55/56–75/76–100).

## Hoe getest

Playwright (Chromium) tegen lokale `python3 -m http.server`:

- 1400×900 desktop: KPIs, filters, charts, region tiles, table, modal, sort, CSV, theme toggle.
- 390×844 mobile: KPIs reflowen naar 2 kolommen, charts stacken, tabel
  scrollt horizontaal in container.
- Filterinteracties geverifieerd: care type → `jeugdbescherming` reduceert naar 1 record;
  zoekveld "schaken" reduceert naar 1 record (Schakenbosch); checkbox "alleen verscherpt"
  → 5 records.
- Modal open via rijklik + Esc/X/backdrop sluit.
- CSV-export geverifieerd: 17 rijen + 1 header, semicolon, BOM.
- Dark mode toggle herpaint charts via re-render.

## Beperkingen / aanbevelingen

- **Dataset is klein (17 records)** — pas de UI op dichtheid en filterlogica aan
  als de dataset groeit. Bij >100 rijen overweeg paginatie of `content-visibility`.
- **Geen echte choropleth** — bewust gekozen voor regionale tegels (de skill staat dit
  expliciet toe en is robuuster zonder GeoJSON-payload).
- **Afgeleide score is dashboard-only.** Disclaimers staan op drie plekken; bewaar deze
  bij toekomstige iteraties.
- **`data.js` is een inline embed.** Bij nieuwe dataset: vervang `data.json` en regenereer
  `data.js` (`echo "window.__IGJ_DATA__ = "; cat data.json` met JSON pretty-print is genoeg).
- **Geen `localStorage`** — themavoorkeur wordt niet bewaard tussen sessies. Dit is
  bewust i.v.m. iframe-sandbox compatibiliteit.
