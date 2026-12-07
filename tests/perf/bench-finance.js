#!/usr/bin/env node
/**
 * Banc des pages FINANCE (Dashboard, Import UB Invest, Contrôle de gestion, OPE, Plan d'engagement, RH) à l'échelle du vrai document (300 projets, ~340 lignes OPE,
 * un export UB Invest d'autant de lignes), avec le simulateur de Grist des tests (aucun accès réseau). Complète tests/perf/bench.js, qui ne couvre que le démarrage,
 * le Kanban, l'Administratif, l'Installation, la To Do et les Instances.
 *
 * Pour chaque page : temps entre le clic de navigation et le moment où l'écran ne bouge plus (100 ms sans changement du DOM), temps de blocage du fil principal
 * (tâches longues > 50 ms), nombre de nœuds du DOM. Usage : node tests/perf/bench-finance.js [--projects=300] [--runs=3] [--port=8573]
 * Non lancé par la CI (les temps dépendent de la machine) : à relancer avant/après une modification d'une de ces pages et à comparer.
 */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { build } = require('../parcours/data');

const ROOT = path.join(__dirname, '..', '..');
const arg = (name, fallback) => { const hit = process.argv.find(a => a.startsWith(`--${name}=`)); return hit ? hit.split('=').slice(1).join('=') : fallback; };
const PROJECTS = Number(arg('projects', 300)), RUNS = Number(arg('runs', 3)), PORT = Number(arg('port', 8573));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const median = list => { const sorted = list.slice().sort((a, b) => a - b); return sorted[Math.floor(sorted.length / 2)]; };

const PAGES = [
  ['Dashboard', 'dashboard', '#view-dashboard'],
  ['Import UB Invest', 'import', '#view-import-historique'],
  ['Contrôle de gestion (montants)', 'cg', '#view-controle-gestion'],
  ['OPE', 'ope', '#view-ope'],
  ['Plan d\'engagement', 'plan', '#view-plan-engagement'],
  ['RH', 'rh', '#view-rh']
];

(async () => {
  const { chromium } = (() => { for (const c of ['playwright', '/opt/node22/lib/node_modules/playwright']) { try { return require(c); } catch (err) { /* suivant */ } } throw new Error('Playwright introuvable'); })();
  const base = (() => { const w = {}; new Function('window', 'global', fs.readFileSync(path.join(ROOT, 'tests/fixtures.js'), 'utf8'))(w, w); return w.__FIXTURES__; })();
  const fixtures = build(base, 'realiste', { projects: PROJECTS });
  const mock = fs.readFileSync(path.join(ROOT, 'tests/mock-grist.js'), 'utf8');
  const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  process.on('exit', () => server.kill());
  for (let i = 0; i < 50; i++) { try { await fetch(`http://127.0.0.1:${PORT}/index.html`); break; } catch (err) { await sleep(100); } }
  const browser = await chromium.launch();
  const results = new Map(PAGES.map(([name]) => [name, { settled: [], blocking: [], nodes: 0 }]));
  for (let run = 0; run < RUNS; run++) {
    const context = await browser.newContext({ viewport: { width: 1100, height: 1600 }, locale: 'fr-FR', timezoneId: 'Europe/Paris' });
    await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, route => route.abort());
    await context.route('https://docs.getgrist.com/grist-plugin-api.js', route => route.fulfill({ contentType: 'application/javascript', body: `window.__FIXTURES__ = ${JSON.stringify(fixtures)};\n${mock}` }));
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:${PORT}/index.html`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.SuiviApp && window.SuiviApp.isDataComplete && window.SuiviApp.isDataComplete(), null, { timeout: 30000 }).catch(() => {});
    await sleep(1500);
    await page.evaluate(() => { window.__long = 0; new PerformanceObserver(list => list.getEntries().forEach(e => { window.__long += e.duration; })).observe({ entryTypes: ['longtask'] }); });
    for (const [name, sub, root] of PAGES) {
      // Le Dashboard s'ouvre depuis une autre page ; les autres vues Finance, depuis la bande sous l'en-tête (le Dashboard déjà affiché).
      if (sub === 'dashboard') { await page.click('.nav-btn[data-view="view-projects"]').catch(() => {}); await sleep(400); } else { await page.click('#btn-dashboard').catch(() => {}); await sleep(400); }
      await page.evaluate(() => { window.__long = 0; });
      const ms = await page.evaluate(async ([sub, root]) => {
        const start = performance.now();
        const button = sub === 'dashboard' ? document.querySelector('#btn-dashboard') : document.querySelector(`[data-subnav="${sub}"]`); button.click();
        let last = performance.now(); const el = document.querySelector(root);
        const observer = new MutationObserver(() => { last = performance.now(); });
        observer.observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true });
        while (performance.now() - last < 120 && performance.now() - start < 15000) await new Promise(resolve => setTimeout(resolve, 20));
        observer.disconnect();
        return { settled: last - start, nodes: el ? el.querySelectorAll('*').length : 0, shown: !!el && el.getClientRects().length > 0 };
      }, [sub, root]);
      const blocking = await page.evaluate(() => window.__long);
      const hit = results.get(name); hit.settled.push(ms.settled); hit.blocking.push(blocking); hit.nodes = ms.nodes; hit.shown = ms.shown;
    }
    await context.close();
  }
  console.log(`Pages Finance, ${PROJECTS} projets, médiane de ${RUNS} lancement(s) :`);
  console.log('page'.padEnd(34) + 'écran stable (ms)'.padStart(20) + 'fil bloqué (ms)'.padStart(18) + 'nœuds DOM'.padStart(12));
  for (const [name] of PAGES) { const r = results.get(name); console.log(name.padEnd(34) + String(Math.round(median(r.settled))).padStart(20) + String(Math.round(median(r.blocking))).padStart(18) + String(r.nodes).padStart(12) + (r.shown ? '' : '  (page non affichée !)')); }
  await browser.close(); server.kill();
})().catch(err => { console.error(err); process.exit(1); });
