#!/usr/bin/env node
/**
 * « Parcours » : ouvre le VRAI index.html (pas le squelette caché de tests/index.html) à 1100 px de large, avec le simulateur de Grist des tests et un jeu de
 * données qui ressemble au vrai document (tests/parcours/data.js : noms de 150 caractères, références cassées, cellules en erreur…), puis, pour chaque page :
 *   1. la rend et applique les contrôles génériques de tests/parcours/audit-dom.js (texte « undefined/NaN », débordement, texte coupé sans title, bouton grisé
 *      sans explication, id en double, HTML injecté…) ;
 *   2. clique chaque bouton / onglet / ligne cliquable (deux de chaque sorte), pour de vrai, à la souris : un clic recouvert par un autre élément échoue, une
 *      exception du widget est une erreur, et l'écran obtenu après le clic repasse les mêmes contrôles ;
 *   3. recommence avec les profils « realiste », « hostile » (valeurs piégées) et « vide » (document sans aucune ligne).
 *
 * Usage : node tests/run-parcours.js [--profile=realiste,hostile,vide] [--page=<texte>] [--clicks=40] [--width=1100] [--verbose]
 * Code de sortie 1 s'il reste un problème. Playwright est résolu comme dans tests/run-headless.js. Polices : comme la CI, lancer avec
 * FONTCONFIG_FILE=/tmp/fonts-ci/fonts.conf pour reproduire ses largeurs.
 */
'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { build } = require('./parcours/data');

const ROOT = path.join(__dirname, '..');
const arg = (name, fallback) => { const hit = process.argv.find(a => a.startsWith(`--${name}=`)); return hit ? hit.split('=').slice(1).join('=') : fallback; };
const PORT = Number(arg('port', 8571));
const WIDTH = Number(arg('width', 1100));
const CLICKS = Number(arg('clicks', 40));
const PROFILES = arg('profile', 'realiste,hostile,vide,sans-notifications').split(',');
const ONLY = arg('page', '');
const VERBOSE = process.argv.includes('--verbose');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function resolvePlaywright() {
  for (const candidate of ['playwright', '/opt/node22/lib/node_modules/playwright']) { try { return require(candidate); } catch (err) { /* suivant */ } }
  throw new Error('Playwright introuvable (voir tests/run-headless.js).');
}

// Ce que chaque page ouvre : une suite d'étapes (clics sur la navigation, raccourcis) puis un sélecteur qui prouve qu'elle est affichée.
const nav = view => async page => { await page.click(`.nav-btn[data-view="${view}"]`); };
const finance = sub => async page => { await page.click('#btn-dashboard'); await sleep(150); await page.click(`[data-subnav="${sub}"]`).catch(async () => { await page.keyboard.press(sub === 'cg' ? 'Alt+Shift+G' : 'Alt+Shift+I'); }); };
const PAGES = [
  { name: 'Projets (Kanban)', open: nav('view-projects'), root: '#view-projects' },
  { name: 'Administratif · Notifications', open: nav('view-administratif'), root: '#view-administratif' },
  { name: 'Administratif · Conventions', open: async page => { await page.click('.nav-btn[data-view="view-administratif"]'); await page.click('[data-admin-tab="conv"]'); }, root: '#view-administratif' },
  { name: 'Installation des fonds', open: nav('view-installation-fonds'), root: '#view-installation-fonds' },
  { name: 'To Do', open: nav('view-todo'), root: '#view-todo' },
  { name: 'Instances', open: async page => { await page.click('#btn-instances'); }, root: '#view-instances' },
  { name: 'Annuaire', open: nav('view-annuaire'), root: '#view-annuaire' },
  { name: 'Finance · Dashboard', open: finance('dashboard'), root: '#view-dashboard' },
  { name: 'Finance · Import UB Invest', open: finance('import'), root: '#view-import-historique' },
  { name: 'Finance · Contrôle de gestion (montants)', open: finance('cg'), root: '#view-controle-gestion' },
  { name: 'Finance · Contrôle de gestion (structure)', open: async page => { await finance('cg')(page); await sleep(300); await page.click('[data-cg-view="structure"]'); }, root: '#view-controle-gestion' },
  { name: 'Finance · OPE', open: finance('ope'), root: '#view-ope' },
  { name: 'Finance · Plan d\'engagement', open: finance('plan'), root: '#view-plan-engagement' },
  { name: 'Finance · RH', open: finance('rh'), root: '#view-rh' }
].filter(p => !ONLY || p.name.toLowerCase().includes(ONLY.toLowerCase()));

async function main() {
  const { chromium } = resolvePlaywright();
  const baseFixtures = (() => { const w = {}; new Function('window', 'global', fs.readFileSync(path.join(ROOT, 'tests/fixtures.js'), 'utf8'))(w, w); return w.__FIXTURES__; })();
  const mock = fs.readFileSync(path.join(ROOT, 'tests/mock-grist.js'), 'utf8');
  const auditSource = fs.readFileSync(path.join(__dirname, 'parcours/audit-dom.js'), 'utf8');
  const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  process.on('exit', () => server.kill());
  for (let i = 0; i < 50; i++) { try { await fetch(`http://127.0.0.1:${PORT}/index.html`); break; } catch (err) { await sleep(100); } }

  const browser = await chromium.launch();
  const report = new Map();   // clé -> { kind, profile, page, where, detail, count }
  const note = (profile, pageName, step, problem) => {
    const key = [problem.kind, pageName, problem.where, problem.detail].join('|');
    const hit = report.get(key);
    if (hit) { hit.count++; if (!hit.profiles.includes(profile)) hit.profiles.push(profile); return; }
    report.set(key, Object.assign({ page: pageName, step, profiles: [profile], count: 1 }, problem));
  };

  for (const profile of PROFILES) {
    const fixtures = build(baseFixtures, profile);
    const context = await browser.newContext({ viewport: { width: WIDTH, height: 1600 }, deviceScaleFactor: 1, locale: 'fr-FR', timezoneId: 'Europe/Paris' });
    // Playwright essaie les routes de la dernière posée à la première : l'interdiction générale d'abord, l'API Grist simulée ensuite.
    await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, route => route.abort());   // aucun accès au réseau : une page qui sortirait du widget échoue tout de suite
    await context.route('https://docs.getgrist.com/grist-plugin-api.js', route => route.fulfill({ contentType: 'application/javascript', body: `window.__FIXTURES__ = ${JSON.stringify(fixtures)};\n${mock}` }));
    await context.addInitScript(auditSource);
    const page = await context.newPage();
    page.setDefaultTimeout(4000);
    let step = 'chargement';
    page.on('pageerror', err => note(profile, step.page || '(démarrage)', step.label || step, { kind: 'exception', where: 'page', detail: String(err.message).slice(0, 200) }));
    page.on('console', msg => { if (msg.type() === 'error' && !/Failed to load resource|net::ERR/.test(msg.text())) note(profile, step.page || '(démarrage)', step.label || step, { kind: 'console.error', where: 'console', detail: msg.text().slice(0, 200) }); });
    page.on('dialog', dialog => dialog.accept(dialog.type() === 'prompt' ? 'test' : undefined).catch(() => {}));
    page.on('popup', popup => popup.close().catch(() => {}));
    await page.goto(`http://127.0.0.1:${PORT}/index.html`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.SuiviApp && window.SuiviApp.isDataComplete && window.SuiviApp.isDataComplete(), null, { timeout: 20000 }).catch(() => {});
    await sleep(1200);
    // Invariant : ce que le widget écrit tout seul au démarrage (création de colonnes, reprise d'anciens statuts…) n'est jamais sur la pile Ctrl+Z.
    if (await page.evaluate(() => !!(window.CoreUndo && window.CoreUndo.canUndo()))) note(profile, '(démarrage)', 'chargement', { kind: 'annulation', where: 'pile Ctrl+Z', sample: 'pile Ctrl+Z', detail: 'un premier Ctrl+Z annulerait une écriture automatique du démarrage' });
    // Invariant (08/12/2026) : chaque projet de Projets est dans le Kanban, une seule fois, quel que soit son statut (lisible, vide, en erreur, masqué, inconnu) et quelles
    // que soient les tables que le document n'a plus (profil « sans-notifications ») : rien ne disparaît en silence.
    const kanbanIds = await page.evaluate(() => Array.from(document.querySelectorAll('#projects-kanban .project-card')).map(card => card.dataset.projectId));
    const expectedIds = fixtures.Projets.id.map(String);
    const lost = expectedIds.filter(id => !kanbanIds.includes(id)), twice = kanbanIds.filter((id, i) => kanbanIds.indexOf(id) !== i);
    if (lost.length || twice.length) note(profile, 'Projets (Kanban)', 'chargement', { kind: 'projet-perdu', where: 'Kanban', sample: 'Kanban', detail: `${lost.length} projet(s) absent(s) du Kanban (ids ${lost.slice(0, 8).join(', ')}) et ${twice.length} affiché(s) deux fois : chaque projet doit apparaître une fois, dans une colonne ou dans la voie « À classer »` });
    if (VERBOSE) console.log(`[${profile}] ${fixtures.Projets.id.length} projets dans le jeu, ${await page.evaluate(() => document.querySelectorAll('#projects-kanban .project-card').length)} cartes au Kanban`);

    const audit = async (label, pageName) => {
      step = { page: pageName, label };
      const problems = await page.evaluate(colors => window.__auditDom({ allowedColors: colors ? [] : null, allowedSelector: '.is-ok, .is-full, .is-ready, .db-saved', allowedAlerts: '.cp-error' }), pageName.startsWith('Finance')).catch(err => [{ kind: 'audit', where: 'audit', detail: String(err.message).slice(0, 120) }]);
      problems.forEach(problem => note(profile, pageName, label, problem));
    };
    // Les fenêtres ouvertes, la plus récente en dernier : `.cp-modal` (modales du widget) et tout `role=dialog` qui n'est pas dans l'une d'elles.
    const visibleModals = () => page.evaluate(() => Array.from(document.querySelectorAll('.cp-modal, [role=dialog]')).filter(el => el.getClientRects().length && !(el.matches('[role=dialog]') && el.closest('.cp-modal')))
      .map(el => el.id || (el.getAttribute('class') || '').split(' ')[0]));
    const closeTopModal = () => page.evaluate(() => {
      const open = Array.from(document.querySelectorAll('.cp-modal, [role=dialog]')).filter(el => el.getClientRects().length && !(el.matches('[role=dialog]') && el.closest('.cp-modal')));
      const top = open[open.length - 1]; if (!top) return false;
      const closer = top.querySelector('[data-cp-close], [data-cp-convention-close], [data-cp-convention-7030-close], [data-cp-cancel], [aria-label="Fermer"]');
      if (closer) { closer.click(); return true; }
      return false;
    });
    const closeOverlays = async () => {
      for (let i = 0; i < 4; i++) {
        await page.keyboard.press('Escape').catch(() => {});
        // Un menu ouvert se ferme à la touche Échap, d'où que vienne le focus (le clic a pu refaire l'écran et lui faire perdre le focus) ; sinon c'est un défaut, et on clique le fond.
        const backdrop = await page.$('[data-act="menu-close"].in-backdrop, [data-act="menu-close"].backdrop');
        if (backdrop && await backdrop.isVisible().catch(() => false)) { note(profile, step.page || '?', step.label || '?', { kind: 'echap', where: 'menu', sample: 'menu ouvert', detail: 'la touche Échap ne ferme pas le menu ouvert (focus perdu après le clic)' }); await backdrop.click({ timeout: 800, force: true }).catch(() => {}); }
        const modals = await visibleModals();
        if (!modals.length) return;
        note(profile, step.page || '?', step.label || '?', { kind: 'echap', where: 'fenêtre ' + modals[modals.length - 1], sample: 'fenêtre ' + modals[modals.length - 1], detail: 'la touche Échap ne ferme pas la fenêtre ouverte' });
        await closeTopModal();
        await sleep(60);
      }
    };

    // Contenu de toutes les tables que la pile Ctrl+Z suit (hors préférences, brouillon et journaux de l'import, historique des suppressions, Publipostage+).
    const snapshot = () => page.evaluate(async () => {
      const names = (await window.grist.docApi.listTables()).filter(n => !/^(_grist_|Preferences_Widget$|Import_|Depenses_OPE$|Historique_Suppressions$|Publipostage_)/.test(n));
      const out = {};
      for (const name of names) out[name] = await window.grist.docApi.fetchTable(name);
      return out;
    });
    // Annule tout ce que la page a écrit (Ctrl+Z jusqu'à épuisement de la pile) puis compare aux tables d'avant : ce qui diffère n'est pas annulable.
    const undoEverything = async () => {
      const count = await page.evaluate(async () => {
        let n = 0;
        // La page OPE garde sa propre annulation (bulle « Annuler », Ctrl+Z sur la page) : on la vide aussi, comme le ferait la personne.
        const ownHistory = () => (window.OpePage && window.OpePage.state().hist.length) || 0;
        while ((window.CoreUndo.canUndo() || ownHistory()) && n < 120) { if (ownHistory()) await window.OpePage.undo(); else await window.CoreUndo.undo(); n++; }
        return n;
      });
      return count;
    };
    const diffSnapshots = (before, after) => {
      const eq = (a, b) => JSON.stringify(norm(a)) === JSON.stringify(norm(b));
      const norm = v => { if (v === undefined || v === null || v === false || v === '' || v === 0) return null; if (Array.isArray(v)) { const items = v.filter((x, i) => !(i === 0 && x === 'L')); return items.length ? items.map(norm) : null; } return v; };
      const out = [];
      Object.keys(before).forEach(table => {
        const b = before[table], a = after[table];
        if (!a) { out.push(`${table} : table disparue`); return; }
        const rowsB = new Map(b.id.map((id, i) => [id, i])), rowsA = new Map(a.id.map((id, i) => [id, i]));
        rowsB.forEach((i, id) => { if (!rowsA.has(id)) out.push(`${table}#${id} : ligne supprimée non rétablie`); });
        rowsA.forEach((j, id) => { if (!rowsB.has(id)) out.push(`${table}#${id} : ligne créée non retirée`); });
        rowsB.forEach((i, id) => {
          if (!rowsA.has(id)) return;
          const j = rowsA.get(id);
          Object.keys(b).forEach(col => { if (col === 'id' || col === 'manualSort' || !a[col]) return; if (!eq(b[col][i], a[col][j])) out.push(`${table}#${id}.${col} : « ${JSON.stringify(a[col][j])} » au lieu de « ${JSON.stringify(b[col][i])} »`); });
        });
      });
      return out;
    };

    for (const target of PAGES) {
      const open = async () => { await closeOverlays(); await target.open(page); await sleep(500); };
      try { await open(); } catch (err) { note(profile, target.name, 'ouverture', { kind: 'ouverture', where: target.name, detail: 'la page ne s\'ouvre pas : ' + String(err.message).split('\n')[0].slice(0, 120) }); continue; }
      const shown = await page.evaluate(sel => { const el = document.querySelector(sel); return !!el && !el.classList.contains('hidden') && el.getClientRects().length > 0; }, target.root);
      if (!shown) { note(profile, target.name, 'ouverture', { kind: 'ouverture', where: target.name, detail: `${target.root} n'est pas affichée après l'ouverture` }); continue; }
      await audit('à l\'ouverture', target.name);

      const before = await snapshot().catch(() => null);
      const done = new Set();
      for (let i = 0; i < CLICKS; i++) {
        const list = await page.evaluate(sel => window.__markClickables(sel), target.root);
        const next = list.find(item => !done.has(item.label));
        if (!next) break;
        done.add(next.label);
        step = { page: target.name, label: 'clic sur ' + next.label };
        const handle = await page.$(`[data-pc="${next.n}"]`);
        if (!handle) continue;
        try { await handle.click({ timeout: 1500, noWaitAfter: true }); }
        catch (err) {
          const msg = String(err.message);
          if (/intercepts pointer events/.test(msg)) note(profile, target.name, step.label, { kind: 'clic-impossible', where: next.label, detail: (msg.split('\n').find(line => /intercepts pointer events/.test(line)) || 'recouvert par un autre élément').trim().slice(0, 300) });
          else if (!/not visible|detached|not attached|Timeout/.test(msg)) note(profile, target.name, step.label, { kind: 'clic-echec', where: next.label, detail: msg.split('\n')[0].slice(0, 160) });
          await closeOverlays();
          continue;
        }
        await sleep(120);
        await audit('après ' + step.label, target.name);
        const still = await page.evaluate(sel => { const el = document.querySelector(sel); return !!el && !el.classList.contains('hidden'); }, target.root);
        await closeOverlays();
        if (!still) await open().catch(() => {});
      }
      if (before) {
        const writes = await page.evaluate(() => window.__TEST_CALLS__.filter(call => /Record$/.test(call.type)).length);
        const undone = await undoEverything();
        const diffs = diffSnapshots(before, await snapshot());
        diffs.slice(0, 6).forEach(d => note(profile, target.name, `${writes} écritures puis ${undone} annulations`, { kind: 'annulation', where: d.split(' : ')[0].replace(/#\d+/, ''), sample: d.split(' : ')[0], detail: d.split(' : ').slice(1).join(' : ') }));
        if (VERBOSE) console.log(`  [${profile}] ${target.name} : ${done.size} sortes de clics, ${writes} écritures, ${undone} annulations, ${diffs.length} écart(s) après tout annuler`);
      } else if (VERBOSE) console.log(`  [${profile}] ${target.name} : ${done.size} sortes de clics`);
    }
    await context.close();
  }
  await browser.close();
  server.kill();

  const list = Array.from(report.values()).sort((a, b) => a.kind.localeCompare(b.kind) || a.page.localeCompare(b.page));
  if (!list.length) { console.log('Parcours : aucun problème.'); return; }
  console.log(`Parcours : ${list.length} problème(s) distinct(s)\n`);
  list.forEach(p => console.log(`✗ [${p.kind}] ${p.page} · ${p.sample || p.where}\n    ${p.detail}\n    (${p.profiles.join(', ')} ; ${p.count} fois ; ${p.step})`));
  process.exitCode = 1;
}

main().catch(err => { console.error(err && err.stack || err); process.exitCode = 1; });
