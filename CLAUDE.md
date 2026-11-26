# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A personal R + Node.js pipeline that scrapes La Primitiva (Spanish lottery) results from loteriasyapuestas.es, builds per-number frequency statistics, generates weighted-random bets, and emails three bets per week via Gmail. Code comments and log messages are mostly in Spanish. There is no test suite, linter, or build step.

## Running

```powershell
npm install                                   # puppeteer + puppeteer-extra stealth plugin
Rscript muestreo.R                            # full pipeline (scrape → stats → bets → email); takes ~20 min
node scrape_loterias.js                       # scrape only: writes loterias.html with recent draws
node scrape_loterias_historico.js 20260101-20260331 ...   # backfill given ranges (≤ ~3 months each; no args = 2024–2025); overwrites loterias.html
Rscript loteria_sorteos_estadisticas.R        # scrape + rebuild sorteos.txt without generating/sending bets
```

To ingest a backfilled `loterias.html`, evaluate `sorteos-js-web-scraping.R` with its `system(...)` line stripped — sourcing it as-is reruns `scrape_loterias.js`, which overwrites the backfill with only recent draws. Then rebuild `sorteos.txt` the same way from `loteria_sorteos_estadisticas.R` (strip its `source(...)` line). Ingest dedups only on the exact `V9` string, so backfilling pre-2024 dates (stored in older formats, see below) needs date-aware matching or it will insert duplicates.

Production runs via Windows Task Scheduler (`setup-scheduler.ps1`, run as admin): `Rscript.exe muestreo.R` every Sunday 12:00 with R 4.3.3 at `C:\Program Files\R\R-4.3.3`. `muestreo.R` hardcodes `setwd("D:/Dropbox/R/projects/loteria")`.

R packages used: rvest, plyr, dplyr, ggvis, knitr, keyring, gmailr (RDCOMClient only for the unused Outlook sender).

## Pipeline (call chain)

`muestreo.R` → `source("loteria_sorteos_estadisticas.R")` → `source("sorteos-js-web-scraping.R")` → `system("node.exe scrape_loterias.js")`

1. **`scrape_loterias.js`** — Puppeteer loads the Primitiva results page and intercepts the internal `buscadorSorteos` JSON API response. It then *synthesizes* `loterias.html` mimicking the site's old CSS class structure (`c-resultado-sorteo__*`), so the legacy rvest XPath parsing in R keeps working. If you change the HTML shape in either JS scraper, the XPaths in `sorteos-js-web-scraping.R` must match.
2. **`sorteos-js-web-scraping.R`** — parses `loterias.html`, appends draws whose date (`V9`) isn't already in `sorteo_anterior`, and saves:
   - `sorteoAnterior.rds` — data.frame `V1..V6` (numbers), `V7` complementario, `V8` reintegro, `V9` date string. Master history. Rows are appended, not sorted (row 1 is a 2009 draw, not the latest). `V9` mixes three formats by era: Spanish text (`"Sorteo 12, sábado 9 de febrero de 2019"`, ≤ Feb 2019), `dd/mm/yyyy` (Nov 2019–2023), and ISO `yyyy-mm-dd` (2024+). Year logic only relies on the first 4-digit run.
   - `sorteos-anteriores.rds` — the same as a numeric matrix of `V1..V8` (in memory as `sorteos_anteriores`).
3. **`loteria_sorteos_estadisticas.R`** — detects years from `V9`, writes `sorteos.txt` (tab-separated): `Numero` (1–49), `Total`, and one `year.YYYY` count column per year present.
4. **`muestreo.R`** — reads `sorteos.txt`, uses a rolling 5-year window of `year.*` columns, builds oversampled number pools (quartile weights 5/3/2/1), generates `N=2000` candidate bets by position-wise conditional sampling (rejecting bets that match past draw patterns via `in.draw`), then picks 3 bets (Mon/Thu/Sat subjects) and emails each with `send_bet_gmail` (`src/fnc_send_email.R`).

Scripts communicate through **global variables** across `source()` calls (e.g. `sorteo_anterior`, `sorteos_anteriores`, `Findex`, `rep_2019`, `logFile`, `cPath`) — check which script defines a variable before renaming or moving code. Several scripts use `if (!exists(...)) readRDS(...)`, so state left in an interactive R session changes behavior.

## State files (gitignored: `*.rds`, `*.txt`, `*.log`, `*.json`)

- `findexNumber.rds` — counter incremented each run; the RNG seed is the max of the first `Findex` Fibonacci numbers.
- `rep2019.rds` — legacy value read and re-saved each run.
- `log_file_YYYYMMDD.log` — written via `logit()` (`src/fnc_logger.R`); R's message stream is also sunk into it.

## Secrets

Credentials come from the OS keyring (`keyring` package), service `loterias:GoogleAuthConfigure`, usernames `Email` (recipient), `EmailFrom`, and `OAuth` (path to the Google OAuth client JSON). Never hardcode them.

## Legacy / not part of the pipeline

`sorteos-web-scraping.R`, `sorteos-anteriores.R`, `phantomjs*` (old PhantomJS scraping approach), `out.xml`, `test.xml`, `techstars.html`, `sorteos.xlsx`, `sorteos_OLD.txt`, `local-minimum-maximum.R`, and empty `obtener-ultimo-sorteo.R`. Files named `*.tmp.<pid>.<hash>` are stray editor temp files.
