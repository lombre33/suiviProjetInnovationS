#!/usr/bin/env node
/**
 * Lance la suite tests/index.html en headless (sans navigateur interactif) et
 * affiche le résultat en console avec un code de sortie 0/1.
 *
 * Usage : node tests/run-headless.js [--port=8532] [--only=<texte> : seulement les suites dont le nom contient ce texte] [--charger-seulement : charge tout et contrôle le filet sans jouer un test (≈ 10 s)] [--ecrire-plancher : réécrit tests/plancher-tests.json]
 *
 * « Vert » veut dire que TOUTES les suites ont tourné (tests/filet.js, constat E2 de l'audit du 15/12/2026) : un script qui plante au chargement, une suite sans test, un fichier
 * tests/suite-*.js que tests/loader.js ne charge pas, une suite qui donne moins de tests qu'au plancher (tests/plancher-tests.json), un filtre qui ne trouve rien : code 1.
 *
 * Dépendance : Playwright, non incluse dans ce dépôt (le widget lui-même reste
 * zéro-dépendance). Ce script tente de le résoudre :
 *   1. comme dépendance locale/installée globalement (`require('playwright')`) ;
 *   2. sinon, à l'emplacement où il est déjà installé dans l'environnement
 *      Claude Code (`/opt/node22/lib/node_modules/playwright`).
 * Si aucun des deux n'est trouvé : `npm install -D playwright && npx
 * playwright install chromium`, ou ouvrez simplement tests/index.html dans un
 * navigateur.
 */
'use strict';

const { spawn } = require('child_process');
const path = require('path');
const filet = require('./filet');

const ROOT = path.join(__dirname, '..');
const PORT = Number((process.argv.find(a => a.startsWith('--port=')) || '').split('=')[1]) ||
  Number(process.env.PORT) || 8532;
const WRITE_FLOOR = process.argv.includes('--ecrire-plancher');
const LOAD_ONLY = WRITE_FLOOR || process.argv.includes('--charger-seulement');

function resolvePlaywright() {
  const candidates = ['playwright', '/opt/node22/lib/node_modules/playwright'];
  for (const candidate of candidates) {
    try {
      return require(candidate);
    } catch (err) {
      // essaie le candidat suivant
    }
  }
  throw new Error(
    "Playwright introuvable. Installez-le avec 'npm install -D playwright && " +
    "npx playwright install chromium', ou ouvrez tests/index.html dans un navigateur."
  );
}

async function waitForServer(url, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      await fetch(url);
      return;
    } catch (err) {
      lastError = err;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }
  throw new Error(`Le serveur de test ne répond pas sur ${url} (${lastError && lastError.message})`);
}

async function main() {
  const { chromium } = resolvePlaywright();

  const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], {
    cwd: ROOT,
    stdio: 'ignore',
  });
  let serverStopped = false;
  const stopServer = () => {
    if (!serverStopped) {
      serverStopped = true;
      server.kill();
    }
  };
  process.on('exit', stopServer);

  const baseUrl = `http://127.0.0.1:${PORT}`;
  let exitCode = 1;
  try {
    await waitForServer(`${baseUrl}/tests/index.html`);

    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      const browserLogs = [];
      page.on('console', msg => browserLogs.push(`[console.${msg.type()}] ${msg.text()}`));
      page.on('pageerror', err => browserLogs.push(`[pageerror] ${err.message}`));

      const only = (process.argv.find(a => a.startsWith('--only=')) || '').slice('--only='.length);
      // --charger-seulement et --ecrire-plancher : on charge tout, on ne joue rien (un filtre qu'aucune suite ne porte), le rapport de chargement suffit.
      const filter = LOAD_ONLY ? '\u0000aucun' : only;
      await page.goto(`${baseUrl}/tests/index.html${filter ? '?only=' + encodeURIComponent(filter) : ''}`, { waitUntil: 'load' });
      // Le résumé arrive à la fin des tests ; si le chargeur échoue (un script introuvable), il ne viendra jamais : on le sait tout de suite plutôt qu'après 7 minutes.
      await page.waitForFunction(() => document.getElementById('test-summary') || window.__LOADER_ERROR__, null, { timeout: 420000 }); // la suite grossit : 60 s, puis 180 s sont devenues justes (≈ 3 min en local le 10/12 : deux passages sur trois ont fini à 180,0 s, sans test rouge)
      const loaderError = await page.evaluate(() => window.__LOADER_ERROR__ || null);
      if (loaderError) {
        console.log(`\n✗ Le chargeur de tests (tests/loader.js) a échoué avant de lancer quoi que ce soit :\n${loaderError}`);
        if (browserLogs.length) console.log(`\n--- logs navigateur ---\n${browserLogs.join('\n')}`);
        process.exitCode = 1; // posé ici : un `return` quitte main() avant le `process.exitCode = exitCode` de la fin (code 0 à tort, vu par tests/run-filet-test.js)
        return;
      }

      const summary = await page.$eval('#test-summary', el => ({
        passed: Number(el.dataset.passed),
        total: Number(el.dataset.total),
      }));
      const results = await page.evaluate(() => window.__TEST_RESULTS__);
      const report = await page.evaluate(() => window.__LOAD_REPORT__);

      if (WRITE_FLOOR) {
        const problems = filet.checkLoading(report, filet.suitesOnDisk(__dirname));
        if (problems.length) {
          console.log(`\n✗ Le plancher n'est pas écrit : le chargement a un problème.\n${problems.map(p => `  - ${p}`).join('\n')}`);
          process.exitCode = 1;
          return;
        }
        filet.writeFloor(report);
        const counts = filet.countsByFile(report);
        console.log(`\nPlancher écrit (tests/plancher-tests.json) : ${Object.keys(counts).length} suites, ${Object.values(counts).reduce((a, b) => a + b, 0)} tests.`);
        process.exitCode = 0;
        return;
      }
      if (LOAD_ONLY) {
        const problems = filet.verify({ report, onDisk: filet.suitesOnDisk(__dirname), floor: filet.readFloor(), only: '', ran: null });
        if (problems.length) console.log(`\n✗ ${problems.length} problème(s) de filet :\n${problems.map(p => `  - ${p}`).join('\n')}`);
        else console.log(`\nFilet tenu : ${report.files.length} scripts chargés sans erreur, ${Object.keys(filet.countsByFile(report)).length} suites au plancher (aucun test joué).`);
        process.exitCode = problems.length ? 1 : 0;
        return;
      }

      console.log(`\n${summary.passed}/${summary.total} tests passés\n`);
      for (const result of results) {
        console.log(`${result.pass ? '✓' : '✗'} [${result.suite}] ${result.test}`);
        if (!result.pass) console.log(`    ${result.error}`);
      }
      if (summary.passed !== summary.total && browserLogs.length) {
        console.log('\n--- logs navigateur ---');
        console.log(browserLogs.join('\n'));
      }
      // Le filet (tests/filet.js) : tout ce qui ferait croire « vert » alors qu'une partie des tests n'a pas tourné.
      const problems = filet.verify({ report, onDisk: filet.suitesOnDisk(__dirname), floor: filet.readFloor(), only, ran: summary.total });
      if (problems.length) console.log(`\n✗ ${problems.length} problème(s) de filet : des tests n'ont pas tourné ou ont disparu, le résultat ci-dessus n'est PAS un « tout vert » :\n${problems.map(p => `  - ${p}`).join('\n')}`);
      exitCode = summary.passed === summary.total && !problems.length ? 0 : 1;
    } finally {
      await browser.close();
    }
  } finally {
    stopServer();
  }
  process.exitCode = exitCode;
}

main().catch(err => {
  console.error(err && err.message || err);
  process.exitCode = 1;
});
