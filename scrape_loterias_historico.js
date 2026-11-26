// scrape_loterias_historico.js
// Backfill script: fetches all Primitiva draws for the given date ranges.
// Usage: node scrape_loterias_historico.js [YYYYMMDD-YYYYMMDD ...]
//   No arguments → the 2024–2025 quarters below. Keep each range ≤ ~3 months
//   to stay under the API's per-request result cap.
// Output: loterias.html (same structure read by sorteos-js-web-scraping.R)

const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
const fs = require('fs');

puppeteer.use(StealthPlugin());

const OUTPUT_PATH = 'loterias.html';
const BASE_URL = 'https://www.loteriasyapuestas.es';

// Default: quarterly date ranges for 2024–2025 (avoids hitting any per-request result cap)
const DEFAULT_QUARTERS = [
  ['20240101', '20240331'],
  ['20240401', '20240630'],
  ['20240701', '20240930'],
  ['20241001', '20241231'],
  ['20250101', '20250331'],
  ['20250401', '20250630'],
  ['20250701', '20250930'],
  ['20251001', '20251231'],
];

const QUARTERS = process.argv.length > 2
  ? process.argv.slice(2).map(function(arg) {
      const m = arg.match(/^(\d{8})-(\d{8})$/);
      if (!m) {
        console.error('Invalid range "' + arg + '" — expected YYYYMMDD-YYYYMMDD');
        process.exit(1);
      }
      return [m[1], m[2]];
    })
  : DEFAULT_QUARTERS;

(async function main() {
  console.log('Launching browser...');
  const browser = await puppeteer.launch({ headless: true });
  const page = await browser.newPage();

  // Load the primitiva page once to establish session cookies
  console.log('Loading base page...');
  await page.goto(BASE_URL + '/es/resultados/primitiva', {
    waitUntil: 'networkidle2',
    timeout: 60000,
  });

  const allDraws = [];

  for (const [start, end] of QUARTERS) {
    const label = start.slice(0, 4) + '-' + start.slice(4, 6) +
                  ' → ' + end.slice(0, 4) + '-' + end.slice(4, 6);
    process.stdout.write('Fetching ' + label + ' ... ');

    try {
      // Call the API from within the page context (same origin — avoids CORS)
      const draws = await page.evaluate(async function(s, e, base) {
        const url = base + '/servicios/buscadorSorteos' +
          '?game_id=LAPR&celebrados=true' +
          '&fechaInicioInclusiva=' + s +
          '&fechaFinInclusiva='   + e +
          '&num_pages=200';
        const resp = await fetch(url, { credentials: 'include' });
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        return resp.json();
      }, start, end, BASE_URL);

      if (Array.isArray(draws) && draws.length > 0) {
        console.log(draws.length + ' draws');
        allDraws.push(...draws);
      } else {
        console.log('0 draws');
      }
    } catch (err) {
      console.log('ERROR — ' + err.message);
    }

    await new Promise(function(r) { setTimeout(r, 800); });
  }

  await browser.close();

  if (allDraws.length === 0) {
    console.error('No draws collected. Aborting.');
    process.exit(1);
  }

  // Deduplicate by date, sort newest-first (matches loterias.html ordering)
  const seen = new Set();
  const unique = allDraws.filter(function(d) {
    const key = d.fecha_sorteo ? d.fecha_sorteo.substring(0, 10) : '';
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  unique.sort(function(a, b) {
    return b.fecha_sorteo.substring(0, 10)
            .localeCompare(a.fecha_sorteo.substring(0, 10));
  });

  console.log('Total unique draws: ' + unique.length);
  fs.writeFileSync(OUTPUT_PATH, buildHtml(unique), 'utf8');
  console.log('Done — wrote ' + unique.length + ' draws to ' + OUTPUT_PATH);
})();


// combinacion format: "04 - 11 - 18 - 31 - 37 - 44 C(46) R(5)"
// digit groups: [04,11,18,31,37,44,46,5] → 0-5 main, 6 complementario, 7 reintegro
function parseCombinacion(combinacion) {
  var all = (combinacion || '').match(/\d+/g) || [];
  return {
    numbers:        all.slice(0, 6),
    complementario: all[6] || '',
    reintegro:      all[7] || '',
  };
}

function buildHtml(draws) {
  return draws.map(function(draw) {
    var p     = parseCombinacion(draw.combinacion);
    var liNums = p.numbers.map(function(n) { return '<li>' + n + '</li>'; }).join('');
    var fecha  = draw.fecha_sorteo.substring(0, 10);

    return (
      '<div class="c-resultados-buscador__primitiva c-resultado-sorteo--primitiva">' +
        '<div class="c-resultado-sorteo__primitiva">' +
          '<div class="c-resultado-sorteo__cabecera--primitiva">' +
            '<span class="c-resultado-sorteo__fecha">' + fecha + '</span>' +
          '</div>' +
          '<div class="c-resultado-sorteo__combinacion--primitiva">' +
            '<ul>' + liNums + '</ul>' +
          '</div>' +
          '<div class="c-resultado-sorteo__complementario">' +
            '<ul><li class="c-resultado-sorteo__complementario-li--primitiva">' +
              p.complementario +
            '</li></ul>' +
          '</div>' +
          '<div class="c-resultado-sorteo__reintegro">' +
            '<ul><li class="c-resultado-sorteo__reintegro-li--primitiva">' +
              p.reintegro +
            '</li></ul>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }).join('\n');
}
