#!/usr/bin/env node
/**
 * « Parcours » : ouvre le VRAI index.html (pas le squelette caché de tests/index.html) à 1100 px de large, avec le simulateur de Grist des tests et un jeu de
 * données qui ressemble au vrai document (tests/parcours/data.js : noms de 150 caractères, références cassées, cellules en erreur…), puis, pour chaque page :
 *   1. la rend et applique les contrôles génériques de tests/parcours/audit-dom.js (texte « undefined/NaN », débordement, texte coupé sans title, bouton grisé
 *      sans explication, id en double, HTML injecté…) ;
 *   2. clique chaque bouton / onglet / ligne cliquable (deux de chaque sorte), pour de vrai, à la souris : un clic recouvert par un autre élément échoue, une
 *      exception du widget est une erreur, et l'écran obtenu après le clic repasse les mêmes contrôles ;
 *   3. clic molette / Ctrl+clic (règle d'Antoine, 30/11 puis 08/12) : chaque onglet, sous-onglet ou entrée de navigation AFFICHÉ (repéré par ce qu'il est : barre,
 *      sous-header, role="tab", classe « …-tab », attribut data-…-tab / -view) doit s'ouvrir dans un nouvel onglet sans rien changer ici ; en profil « realiste »,
 *      une entrée de chaque sorte est suivie jusqu'au NOUVEL onglet, qui doit afficher la même page et le même onglet (kind « nouvel-onglet ») ;
 *   3 bis. menus et panneaux déroulants (règle d'Antoine, 10/12) : chaque bouton `aria-haspopup` + `aria-expanded` affiché, ouvert à la souris, se referme par un vrai clic sur l'en-tête du
 *      widget et par Échap quand le focus est retombé sur la page (kind « menu-ouvert », profil « realiste ») ;
 *   3 ter. copier en un geste (règle d'Antoine, 10/12) : des N° OPE, montants et acronymes affichés, survolés à la souris, font apparaître la puce « copier » (dans l'écran, sans cacher le voisin),
 *      un clic dessus copie la valeur exacte, elle se retire quand le pointeur s'éloigne (kind « copie », profil « realiste ») ;
 *   3 quater. thème (15/12/2026, Antoine : « le widget ne semble pas adapté au mode sombre, à corriger partout ») : `--theme=sombre` pose, comme l'API de Grist, `color-scheme: dark` en ligne sur <html> et
 *      data-grist-appearance="dark" ; la règle « contraste » d'audit-dom.js (aucun texte ne se fond dans son fond) tourne dans les DEUX thèmes, sur chaque écran et après chaque clic ;
 *   4. recommence avec les profils « realiste », « hostile » (valeurs piégées) et « vide » (document sans aucune ligne).
 *
 * Usage : node tests/run-parcours.js [--profile=realiste,hostile,vide] [--page=<texte>] [--theme=clair|sombre] [--clicks=40] [--width=1100] [--cpu=6] [--verbose]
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
const THEME = arg('theme', 'clair');   // --theme=sombre : le thème sombre de Grist, posé comme le fait grist-plugin-api.js
// Ce que fait l'API de Grist quand l'utilisateur a le thème sombre (ou « suivre le système » en système sombre) : color-scheme en ligne + data-grist-appearance sur <html>.
const DARK_INIT = `(() => { const apply = () => { const root = document.documentElement; if (!root) return false; root.style.setProperty('color-scheme', 'dark'); root.setAttribute('data-grist-appearance', 'dark'); root.setAttribute('data-grist-theme', 'GristDark'); return true; }; if (!apply()) { const mo = new MutationObserver(() => { if (apply()) mo.disconnect(); }); mo.observe(document, { childList: true }); } })();`;
const CPU = Number(arg('cpu', 1));   // --cpu=6 : processeur 6 fois plus lent (reproduit une machine chargée : les lectures asynchrones finissent PENDANT les mesures)
const VERBOSE = process.argv.includes('--verbose');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function resolvePlaywright() {
  for (const candidate of ['playwright', '/opt/node22/lib/node_modules/playwright']) { try { return require(candidate); } catch (err) { /* suivant */ } }
  throw new Error('Playwright introuvable (voir tests/run-headless.js).');
}

// Ce que chaque page ouvre : une suite d'étapes (clics sur la navigation, raccourcis) puis un sélecteur qui prouve qu'elle est affichée.
const nav = view => async page => { await page.click(`.nav-btn[data-view="${view}"]`); };
const finance = sub => async page => { await page.click('#btn-dashboard'); await sleep(150); await page.click(`[data-subnav="${sub}"]`).catch(async () => { await page.keyboard.press(sub === 'cg' ? 'Alt+Shift+G' : 'Alt+Shift+I'); }); };
// Administratif regroupé : l'en-tête ramène à la dernière page du groupe ; « Équipe » ou « Moi », puis l'onglet, comme la personne.
const group = (who, tab) => async page => { await nav('view-administratif')(page); for (const sel of [`[data-group-go="${who}"]`, `[role="tab"]:text-is("${tab}")`]) await page.click(`.view:not(.hidden) ${sel}`); };
const PAGES = [
  { name: 'Projets (Kanban)', open: nav('view-projects'), root: '#view-projects' },
  { name: 'Administratif · Notifications', open: group('team', 'Notifications'), root: '#view-administratif' },
  { name: 'Administratif · Conventions', open: group('team', 'Conventions'), root: '#view-administratif' },
  { name: 'Installation des fonds', open: group('team', 'Installation'), root: '#view-installation-fonds' },
  { name: 'To Do', open: group('mine', 'Notifications'), root: '#view-todo' },
  { name: 'Instances', open: async page => { await page.click('#btn-instances'); }, root: '#view-instances' },
  { name: 'Annuaire', open: nav('view-annuaire'), root: '#view-annuaire' },
  // `chains` : des clics ENCHAÎNÉS sans fermer ce qu'ils ouvrent (la boucle générale ferme tout après chaque clic, donc n'atteint jamais le deuxième niveau d'un panneau) ; l'écran est audité après chaque clic.
  { name: 'Finance · Dashboard', open: finance('dashboard'), root: '#view-dashboard', chains: [
    { label: 'panneau « UB Invest »', clicks: ['?[data-db-recon][aria-expanded="false"]', '[data-db-recon-cause="saisi"]', '[data-db-recon-more]', '[data-db-recon-cause="ecart"]', '[data-db-recon-cause="hors-export"]', '[data-db-recon-cause="export-seul"]'] }
  ] },
  { name: 'Finance · Import UB Invest', open: finance('import'), root: '#view-import-historique' },
  { name: 'Finance · Contrôle de gestion (montants)', open: finance('cg'), root: '#view-controle-gestion' },
  { name: 'Finance · Contrôle de gestion (structure)', open: async page => { await finance('cg')(page); await sleep(300); await page.click('[data-cg-view="structure"]'); }, root: '#view-controle-gestion' },
  { name: 'Finance · OPE', open: finance('ope'), root: '#view-ope' },
  { name: 'Finance · Plan d\'engagement', open: finance('plan'), root: '#view-plan-engagement' },
  { name: 'Finance · RH', open: finance('rh'), root: '#view-rh' },
  { name: 'Finance V2', open: async page => { await page.click('#btn-finance-v2'); await page.waitForSelector('#fv-root [data-fv-fold], #fv-root .fv-empty b', { timeout: 8000 }).catch(() => {}); await page.click('#fv-root [data-fv-fold]').catch(() => {}); }, root: '#view-finance-v2' }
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
    if (THEME === 'sombre') await context.addInitScript(DARK_INIT);
    const page = await context.newPage();
    page.setDefaultTimeout(4000);
    if (CPU > 1) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: CPU });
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
      // Toute entrée de navigation affichée doit être inscrite au registre du clic molette (js/core/new-tab.js) : un onglet neuf non inscrit échoue ici.
      const unregistered = await page.evaluate(() => window.__navControls().filter(control => !control.registered).map(control => control.label)).catch(() => []);
      unregistered.forEach(labelOf => note(profile, pageName, label, { kind: 'nouvel-onglet', where: labelOf.replace(/ « .*$/, ''), sample: labelOf, detail: 'entrée de navigation absente du registre : le clic molette / Ctrl+clic ne l\'ouvre pas dans un nouvel onglet (inscrire son attribut data-… dans NavHistory.TAB_GROUPS ou NewTab.EXTRA_TABS)' }));
    };

    // --- Clic molette / Ctrl+clic sur chaque entrée de navigation de l'écran ---
    const baseUrl = `http://127.0.0.1:${PORT}/index.html`;
    const armNewTab = () => page.evaluate(base => {
      window.__ntOpened = [];
      window.open = function () { window.__ntOpened.push(Array.from(arguments)); return null; };                // aucun vrai onglet : l'appel est noté
      window.NewTab.config.ackTimeoutMs = 3600000;                                                              // pas de message « le nouvel onglet n'a pas répondu » en plein parcours
      window.NewTab.setEnvironment({ referrer: base, ancestorOrigin: new URL(base).origin, widgetUrl: base });
    }, baseUrl);
    const resetRequests = () => page.evaluate(() => { window.__ntOpened.length = 0; localStorage.removeItem(window.NewTab._internals.REQUEST_KEY); });
    const doneRoundTrips = new Set();
    let globalBarTested = false;
    // Le nouvel onglet doit afficher la page demandée, sous-page comprise, et avoir choisi l'onglet demandé.
    const landedOk = ({ view, tabs }) => {
      if (!(window.SuiviApp && window.SuiviApp.isDataComplete && window.SuiviApp.isDataComplete())) return false;
      const shown = document.querySelector('.view:not(.hidden)');
      if (!shown || shown.id !== view) return false;
      const current = el => el.getAttribute('aria-selected') === 'true' || el.getAttribute('aria-pressed') === 'true' || el.getAttribute('aria-current') === 'page' || /(^|[\s-])(on|active)(\s|$)/.test(el.getAttribute('class') || '');
      return Object.entries(tabs).every(([attr, value]) => Array.from(document.querySelectorAll(`#${view} [${attr}="${CSS.escape(value)}"]`)).some(current));
    };
    const roundTrip = async (control, pageName) => {
      step = { page: pageName, label: 'nouvel onglet : ' + control.label };
      await resetRequests();
      try { await page.click(`[data-nt="${control.n}"]`, { modifiers: ['Control'], timeout: 1500, noWaitAfter: true }); } catch (err) { return; }
      await page.waitForFunction(() => window.__ntOpened.length === 1, null, { timeout: 1500 }).catch(() => {});
      const url = await page.evaluate(() => (window.__ntOpened[0] || [])[0] || '');
      if (!url) return;                                                                                            // déjà signalé par newTabSweep
      const tab = await context.newPage();
      tab.setDefaultTimeout(4000);
      tab.on('pageerror', err => note(profile, pageName, step.label, { kind: 'exception', where: 'nouvel onglet', detail: String(err.message).slice(0, 200) }));
      try {
        await tab.goto(url, { waitUntil: 'load' });
        const landed = await tab.waitForFunction(landedOk, control.target, { timeout: 15000, polling: 200 }).then(() => true).catch(() => false);
        if (!landed) {
          const seen = await tab.evaluate(() => { const v = document.querySelector('.view:not(.hidden)'); return v ? v.id : '(aucune page)'; }).catch(() => '?');
          note(profile, pageName, step.label, { kind: 'nouvel-onglet', where: control.label.replace(/ « .*$/, ''), sample: control.label, detail: `le nouvel onglet n'affiche pas ${control.target.view} ${JSON.stringify(control.target.tabs)} : il affiche ${seen}` });
        }
      } finally { await tab.close().catch(() => {}); }
    };
    const newTabSweep = async pageName => {
      step = { page: pageName, label: 'Ctrl+clic sur les entrées de navigation' };
      await armNewTab();
      await page.evaluate(() => window.__waitSettled(300, 15000));                                                 // la page finit de lire, les pages cachées finissent d'être pré-rendues : AVANT qu'on mesure
      const controls = await page.evaluate(() => window.__navControls());
      const seen = new Set(); let tested = 0, middleDone = false;
      for (const control of controls) {
        if (!control.registered || (control.global && globalBarTested)) continue;                               // non inscrite : signalée par audit() ; la barre est la même partout
        const key = JSON.stringify(control.target);
        if (seen.has(key) || tested >= 60) continue;
        seen.add(key); tested++;
        step = { page: pageName, label: 'Ctrl+clic sur ' + control.label };
        await page.evaluate(() => window.__waitSettled(120, 5000));
        const before = await page.evaluate(() => window.__navState());
        const t0 = await page.evaluate(() => performance.now());
        await resetRequests();
        const gesture = !middleDone && !control.global ? { button: 'middle' } : { modifiers: ['Control'] };
        if (gesture.button) middleDone = true;
        try { await page.click(`[data-nt="${control.n}"]`, Object.assign({ timeout: 1500, noWaitAfter: true }, gesture)); }
        catch (err) {
          if (/intercepts pointer events/.test(String(err.message))) note(profile, pageName, step.label, { kind: 'clic-impossible', where: control.label, detail: (String(err.message).split('\n').find(line => /intercepts pointer events/.test(line)) || 'recouvert par un autre élément').trim().slice(0, 300) });
          continue;
        }
        await page.waitForFunction(() => window.__ntOpened.length > 0, null, { timeout: 1500 }).catch(() => {});
        const after = await page.evaluate(() => ({ opened: window.__ntOpened.length, state: window.__navState(), requests: window.NewTab._internals.loadRequests(Date.now()).map(r => ({ view: r.view, tabs: r.tabs || {} })) }));
        const how = gesture.button ? 'clic molette' : 'Ctrl+clic';
        const fail = detail => note(profile, pageName, step.label, { kind: 'nouvel-onglet', where: control.label.replace(/ « .*$/, ''), sample: control.label, detail });
        if (after.opened !== 1) fail(`${how} : ${after.opened} nouvel onglet ouvert au lieu d'un`);
        else if (after.state !== before) {
          const a = JSON.parse(before), b = JSON.parse(after.state);
          const diff = a.view !== b.view ? `page ${a.view} → ${b.view}` : a.nav !== b.nav ? `onglet de la barre ${a.nav} → ${b.nav}` : b.marks.filter(m => !a.marks.includes(m)).concat(a.marks.filter(m => !b.marks.includes(m)).map(m => 'avant : ' + m)).slice(0, 4).join(' ; ');
          const log = await page.evaluate(since => window.__mutSince(since).slice(0, 6).map(entry => `${Math.round(entry.t - since)} ms ${entry.kind} ${entry.where} ${entry.detail}`), t0).catch(() => []);
          fail(`${how} a changé la page ou l'onglet de CET onglet (il ne doit rien changer ici) : ${diff} — journal : ${log.join(' | ')}`);
        }
        else if (JSON.stringify(after.requests) !== JSON.stringify([control.target])) fail(`${how} : la demande déposée est ${JSON.stringify(after.requests)} au lieu de ${JSON.stringify(control.target)}`);
      }
      if (controls.some(control => control.global)) globalBarTested = true;
      await resetRequests();
      if (VERBOSE) console.log(`  [${profile}] ${pageName} : ${controls.length} entrées de navigation repérées, ${tested} ouvertes au Ctrl+clic / clic molette, ${controls.filter(control => !control.registered).length} non inscrites`);
      // Aller-retour complet, une entrée de chaque sorte (jeu « realiste » seulement : le chargement d'un nouvel onglet prend quelques secondes).
      if (profile === 'realiste') {
        const picked = new Map();
        controls.filter(control => control.registered && !control.global).forEach(control => {
          const key = control.target.view + '|' + Object.keys(control.target.tabs).join(',');
          if (!picked.has(key) || (picked.get(key).current && !control.current)) picked.set(key, control);
        });
        for (const control of picked.values()) {
          const key = JSON.stringify(control.target);
          if (doneRoundTrips.has(key) || control.current) continue;
          doneRoundTrips.add(key);
          await roundTrip(control, pageName);
          if (VERBOSE) console.log(`    nouvel onglet suivi jusqu'à l'arrivée : ${control.label}`);
        }
        await resetRequests();
      }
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

    // Menus et panneaux déroulants (règle d'Antoine, 10/12/2026 : « le panneau Anomalies ne se ferme pas quand on clique ailleurs ») : chaque bouton `aria-haspopup` + `aria-expanded` AFFICHÉ de la page, ouvert
    // à la souris, doit se refermer par un vrai clic sur l'en-tête du widget (hors de toute page ; un voile plein écran le reçoit à sa place), puis, rouvert, à Échap quand le focus est retombé sur la page.
    const menusSweep = async pageName => {
      const openers = async () => { const all = await page.$$('[aria-haspopup][aria-expanded]'); const shown = []; for (const el of all) if (await el.isVisible().catch(() => false)) shown.push(el); return shown; };
      const expandedOf = async index => { const el = (await openers())[index]; return el ? (await el.getAttribute('aria-expanded')) === 'true' : false; };
      const total = Math.min((await openers()).length, 8);
      for (let index = 0; index < total; index++) {
        step = { page: pageName, label: `menu n°${index + 1}` };
        const label = await page.evaluate(async i => { const el = Array.from(document.querySelectorAll('[aria-haspopup][aria-expanded]')).filter(e => e.getClientRects().length)[i]; return el ? ((el.id ? '#' + el.id + ' ' : '') + '« ' + (el.textContent || el.title || '').trim().slice(0, 24) + ' »') : ''; }, index);
        if (!label) continue;
        const press = async () => { const el = (await openers())[index]; if (!el) return false; await el.click({ timeout: 1500, noWaitAfter: true }); await sleep(180); return true; };
        if (await expandedOf(index)) { await press().catch(() => {}); }
        if (!(await press().catch(() => false)) || !(await expandedOf(index))) { await closeOverlays(); continue; }   // ne s'ouvre pas à ce stade (données, désactivé) : rien à éprouver
        const brand = await page.evaluate(() => { const el = document.querySelector('#header h1'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + 6, y: r.top + r.height / 2 }; });
        if (brand) {
          await page.mouse.click(brand.x, brand.y); await sleep(200);
          if (await expandedOf(index)) note(profile, pageName, step.label, { kind: 'menu-ouvert', where: label, sample: label, detail: `reste ouvert après un clic sur l'en-tête du widget (un clic ailleurs doit refermer tout menu ou panneau déroulant)` });
        }
        await closeOverlays();
        if (await press().catch(() => false) && await expandedOf(index)) {
          await page.evaluate(() => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); });
          await page.keyboard.press('Escape'); await sleep(200);
          if (await expandedOf(index)) note(profile, pageName, step.label, { kind: 'menu-ouvert', where: label, sample: label, detail: `reste ouvert après Échap quand le focus est retombé sur la page` });
        }
        await closeOverlays();
        if (await expandedOf(index)) { await press().catch(() => {}); }
      }
    };

    // Budget de lisibilité d'un écran (guide §2-3, audit M7 et F5, 17/12/2026), mesuré sur la vraie page à 1100 px : 5 tailles de police au plus, 5 couleurs de texte au plus (texte, gris, bleu, orange, vert : le blanc
    // d'un bouton plein ne compte pas), 4 par ligne (texte, gris, bleu + UNE couleur d'état), jamais de texte coupé net sans « … » ni sans bulle, et la barre de filtres des pages à une seule ligne.
    const ONE_ROW_BAR = ['Projets (Kanban)', 'Administratif · Notifications', 'Administratif · Conventions', 'Installation des fonds', 'To Do'];
    const budgetSweep = async pageName => {
      step = { page: pageName, label: 'budget d\'écran' };
      await sleep(300); // js/core/cut-tip.js pose les bulles des textes coupés 120 ms après le rendu
      const found = await page.evaluate(oneRowBar => {
        const visible = el => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05 && !el.closest('.visually-hidden, .annu-av, .annu-pill:not(.is-type):not(.is-plain):not(.is-warn)'); }; // avatars et pastilles d'employeur de l'Annuaire : une teinte par personne ou par structure, pas un signal
        const root = Array.from(document.querySelectorAll('.view')).filter(visible)[0]; if (!root) return [];
        const notWhite = c => { const m = c.match(/\d+/g); return m && !(Number(m[0]) > 235 && Number(m[1]) > 235 && Number(m[2]) > 235); };
        const sizes = new Map(), colours = new Map(), out = [];
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const text = walker.currentNode.nodeValue.trim(), el = walker.currentNode.parentElement; if (!text || !el || !visible(el)) continue;
          const style = getComputedStyle(el); sizes.set(style.fontSize, (sizes.get(style.fontSize) || 0) + 1); if (notWhite(style.color)) colours.set(style.color, (colours.get(style.color) || 0) + 1);
        }
        if (sizes.size > 5) out.push({ kind: 'police', where: 'tailles de police', detail: `${sizes.size} tailles de police à l'écran (${Array.from(sizes.keys()).sort((a, b) => parseFloat(a) - parseFloat(b)).join(', ')}) : le guide en autorise 5` });
        if (colours.size > 5) out.push({ kind: 'couleur-ecran', where: 'couleurs de texte', detail: `${colours.size} couleurs de texte à l'écran (${Array.from(colours.keys()).join(' ')}) : texte, gris, bleu, orange, vert, pas une de plus` });
        // Une ligne (tableau, liste, carte) : 4 couleurs de texte au plus.
        const rows = Array.from(root.querySelectorAll('tr, li, [class*="-row"], .admin-card, .install-card, .annu-card, .project-card')).filter(visible).filter(row => !row.querySelector('tr, li, .admin-card, .install-card, .annu-card, .project-card'));
        let worst = null;
        rows.forEach(row => { const set = new Set(); const w = document.createTreeWalker(row, NodeFilter.SHOW_TEXT); while (w.nextNode()) { if (!w.currentNode.nodeValue.trim() || !w.currentNode.parentElement || !visible(w.currentNode.parentElement)) continue; const c = getComputedStyle(w.currentNode.parentElement).color; if (notWhite(c)) set.add(c); } if (!worst || set.size > worst.n) worst = { n: set.size, cls: String(row.className).split(/\s+/).slice(0, 2).join('.') || row.tagName.toLowerCase() }; });
        if (worst && worst.n > 4) out.push({ kind: 'couleur-ligne', where: worst.cls, detail: `une ligne (${worst.cls}) a ${worst.n} couleurs de texte : texte, gris, bleu et UNE couleur d'état au plus` });
        // Texte coupé : points de suspension dessinés ET texte entier en bulle.
        const cut = Array.from(root.querySelectorAll('*')).filter(el => visible(el) && el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 && !/^(INPUT|SELECT|TEXTAREA|SVG)$/i.test(el.tagName) && getComputedStyle(el).whiteSpace === 'nowrap' && getComputedStyle(el).overflowX !== 'visible' && Array.from(el.childNodes).some(n => n.nodeType === 3 && n.nodeValue.trim()));
        const label = el => `${String(el.className).split(/\s+/).slice(0, 2).join('.') || el.tagName.toLowerCase()} « ${(el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 28)} »`;
        const noDots = cut.filter(el => { const s = getComputedStyle(el); return s.textOverflow !== 'ellipsis' || /flex|grid/.test(s.display); });
        const noTip = cut.filter(el => !noDots.includes(el) && !el.title && !el.closest('[title]'));
        if (noDots.length) out.push({ kind: 'coupe', where: label(noDots[0]), detail: `${noDots.length} texte(s) coupé(s) net, sans « … » (ex. ${label(noDots[0])}) : points de suspension dans un bloc (pas une boîte flex)` });
        if (noTip.length) out.push({ kind: 'coupe', where: label(noTip[0]), detail: `${noTip.length} texte(s) coupé(s) par « … » sans bulle du texte entier (ex. ${label(noTip[0])})` });
        return out.concat(oneRowBar ? (() => { const bar = Array.from(document.querySelectorAll('.view:not(.hidden) .project-filters')).filter(visible)[0]; return bar && bar.getBoundingClientRect().height > 62 ? [{ kind: 'barre', where: 'barre de filtres', detail: `la barre de filtres passe sur 2 lignes (${Math.round(bar.getBoundingClientRect().height)} px de haut) : un seul rang à 1100 px, la recherche rétrécit au besoin` }] : []; })() : []);
      }, ONE_ROW_BAR.includes(pageName) && WIDTH >= 1100);   // la barre sur UNE ligne est la règle de 1100 px (F5) : à 1000 px (parcours:portable) elle peut passer sur deux rangs
      found.forEach(item => note(profile, pageName, step.label, { kind: item.kind, where: item.where, sample: item.where, detail: item.detail }));
    };

    // Code couleur unique (Antoine, 07/12/2026 ; étendu hors Finance le 17/12/2026, audit F4) : orange = souci, bleu = sélection / modification, gris = le reste, vert = validé. Sur chaque page affichée, aucun texte,
    // fond ni trait ROUGE ou VIOLET (teinte 345-12° ou 250-335°, saturation ≥ 0,25), sauf les repères de palette qui ne disent rien d'un souci : colonnes du Kanban (une couleur par statut), pastilles de statut du
    // Dashboard, avatars et pastilles de l'Annuaire (une couleur par personne ou par structure).
    const colorSweep = async pageName => {
      step = { page: pageName, label: 'couleurs' };
      const found = await page.evaluate(() => {
        const hue = css => { const m = css.match(/rgba?\(([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:[ ,/]+([\d.]+))?\)/); if (!m) return null; if (m[4] !== undefined && Number(m[4]) < 0.2) return null; const r = m[1] / 255, g = m[2] / 255, b = m[3] / 255, max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min; if (d < 0.12) return null; let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4; h = Math.round(h * 60); if (h < 0) h += 360; const l = (max + min) / 2; return { h, s: d / (1 - Math.abs(2 * l - 1)) }; };
        const kind = c => (c && c.s >= 0.25) ? ((c.h >= 345 || c.h < 12) ? 'rouge' : (c.h >= 250 && c.h < 335) ? 'violet' : null) : null;
        const PALETTE = '.kanban-column, .db-dot, [class*="annu-av"], [class*="annu-pill"], [class*="annu-"][class*="-av"]';
        const out = {};
        Array.from(document.querySelectorAll('.view:not(.hidden) *')).forEach(el => {
          const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return; if (el.closest(PALETTE)) return;
          const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') return;
          const own = Array.from(el.childNodes).filter(n => n.nodeType === 3 && n.textContent.trim()).map(n => n.textContent.trim()).join(' ');
          [['texte', own ? cs.color : ''], ['fond', cs.backgroundColor], ['trait', parseFloat(cs.borderTopWidth) > 0 ? cs.borderTopColor : '']].forEach(([prop, value]) => {
            const k = kind(value ? hue(value) : null); if (!k) return;
            const klass = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 3).join('.') : el.tagName.toLowerCase();
            const key = `${k} ${prop} ${klass}`; if (!out[key]) out[key] = { n: 0, sample: (own || el.getAttribute('title') || el.getAttribute('aria-label') || '').slice(0, 40) }; out[key].n++;
          });
        });
        return Object.keys(out).slice(0, 12).map(key => ({ key, n: out[key].n, sample: out[key].sample }));
      });
      found.forEach(item => note(profile, pageName, step.label, { kind: 'couleur', where: item.key, sample: item.key, detail: `${item.n} élément(s) ${item.key.split(' ')[0]} (${item.key.split(' ')[1]}) ${item.sample ? '« ' + item.sample + ' » ' : ''}: le code couleur est orange (souci), bleu (sélection), gris, vert (validé) : ni rouge ni violet` }));
    };

    // Copier en un geste (règle d'Antoine, 10/12/2026 : « pouvoir copier facilement les numéros d'OPE, les montants et les acronymes ») : sur chaque page, des N° OPE, des montants exacts et des acronymes de projet
    // AFFICHÉS (repérés par ce qu'ils sont, pas par la page), survolés à la souris pour de vrai, doivent faire apparaître la puce « copier » : dans l'écran, sans cacher le texte, l'icône ou le bouton d'à côté,
    // et un clic dessus copie la valeur exacte ; elle se retire quand le pointeur s'en va (kind « copie », profil « realiste »).
    const copySweep = async (pageName, root) => {
      // Contrôle de gestion : les programmes sont repliés au départ, et leurs lignes (acronymes, N° OPE) n'existent qu'une fois dépliés : « Tout déplier » (refermé à la fin).
      const unfoldAll = await page.$('[data-cg-pgall]').catch(() => null);
      const unfolded = !!unfoldAll && /déplier/i.test((await unfoldAll.textContent().catch(() => '')) || '');
      if (unfolded) { await unfoldAll.click({ timeout: 1500 }).catch(() => {}); await sleep(250); }
      const picks = await page.evaluate(rootSel => {
        const OPE = /^OPE-\d{4}-[0-9A-Za-z_-]{1,16}$/, AMT = /^[−-]?\d{1,3}(?:[\s  ]\d{3})*(?:,\d{1,2})?\s?€$|^[−-]?\d{1,3}(?:[\s  ]\d{3})+(?:,\d{1,2})?$/;
        const textOf = el => (el.textContent || '').replace(/[\s  ]+/g, ' ').trim();
        const base = document.querySelector(rootSel) || document.body;
        const shown = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.closest('[hidden], .hidden, .cp-hidden, input, textarea, select, svg, [data-no-copy]'); };
        const NOT_A_REF = /drag|lastaction|visa|nextstep|comment|bud-|fd-|advance|project-id|projects$/;
        const found = { ope: [], amount: [], acronym: [] };
        base.querySelectorAll('*').forEach(el => {
          if (!shown(el)) return;
          if (el.tagName === 'BUTTON' && Array.from(el.attributes).some(a => /^data-[a-z-]*proj[a-z-]*$/.test(a.name) && !NOT_A_REF.test(a.name)) && !el.closest('.project-card')) {
            const root = (el.querySelector('.project-acronym') || el).cloneNode(true);
            root.querySelectorAll('small, .type-tag, svg, [aria-hidden="true"]').forEach(n => n.remove());
            const label = textOf(root).replace(/ · [^·]+$/, '');
            if (label && label !== 'Sans acronyme') found.acronym.push({ el, expected: label });
            return;
          }
          if (el.childElementCount > 3) return;
          const text = textOf(el);
          if (!text || text.length > 40) return;
          if (OPE.test(text)) found.ope.push({ el, expected: text });
          else if (AMT.test(text)) found.amount.push({ el, expected: (/^[−-]/.test(text) ? '-' : '') + text.replace(/[^\d,]/g, '') });
        });
        const chosen = [];
        Object.keys(found).forEach(kind => {
          const list = found[kind];
          const idx = Array.from(new Set([0, Math.floor(list.length / 2), list.length - 1])).filter(i => i >= 0 && i < list.length).slice(0, 2);
          idx.forEach(i => chosen.push({ kind, el: list[i].el, expected: list[i].expected }));
        });
        return chosen.map((item, n) => { item.el.setAttribute('data-pcopy', String(n)); return { n, kind: item.kind, expected: item.expected, text: textOf(item.el).slice(0, 30) }; });
      }, root).catch(() => []);
      if (!picks.length) { if (unfolded) { const again = await page.$('[data-cg-pgall]'); if (again) await again.click({ timeout: 1500 }).catch(() => {}); } return; }
      await page.evaluate(() => { window.__copied = []; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: text => { window.__copied.push(text); return Promise.resolve(); } } }); });
      for (const pick of picks) {
        step = { page: pageName, label: `copie de ${pick.kind} « ${pick.text} »` };
        const where = `${pick.kind} « ${pick.text} »`;
        const handle = await page.$(`[data-pcopy="${pick.n}"]`);
        if (!handle) continue;
        await handle.scrollIntoViewIfNeeded({ timeout: 1500 }).catch(() => {});
        const box = await handle.boundingBox();
        if (!box || box.y < 0 || box.y > 1580) continue;
        const at = { x: box.x + Math.min(box.width / 2, 40), y: box.y + box.height / 2 };
        // Une valeur recouverte par un autre élément (carte repliée, fenêtre derrière) ne se survole pas : ce n'est pas l'affaire de la puce, on passe à la suivante.
        if (!(await page.evaluate(([x, y, n]) => { const top = document.elementFromPoint(x, y), target = document.querySelector(`[data-pcopy="${n}"]`); return !!top && !!target && (target.contains(top) || top.contains(target)); }, [at.x, at.y, pick.n]))) continue;
        await page.mouse.move(2, 2); await sleep(60);
        await page.mouse.move(at.x, at.y, { steps: 4 }); await sleep(420);
        const chip = await page.evaluate(() => {
          const c = document.querySelector('.copy-chip');
          if (!c || c.hidden || getComputedStyle(c).opacity === '0') return null;
          const r = c.getBoundingClientRect();
          return { x: r.left, y: r.top, w: r.width, h: r.height, vw: window.innerWidth, vh: window.innerHeight };
        });
        if (!chip) {
          // La page a pu bouger entre le calcul de la position et la fin du survol (défilement, redessin) : si le pointeur n'est plus sur la valeur, ce n'est pas un défaut de la puce.
          const stillOver = await page.evaluate(([x, y, n]) => { const top = document.elementFromPoint(x, y), target = document.querySelector(`[data-pcopy="${n}"]`); if (!top || !target) return false; const r = target.getBoundingClientRect(); return (target.contains(top) || top.contains(target)) && x >= r.left - 1 && x <= r.right + 1 && y >= r.top - 1 && y <= r.bottom + 1; /* le pointeur est SUR la valeur : une carte qui la contient ne suffit pas (la page a pu défiler d'un cran sous le pointeur) */ }, [at.x, at.y, pick.n]);
          if (!stillOver) continue;
          note(profile, pageName, step.label, { kind: 'copie', where, sample: where, detail: `aucune puce « copier » au survol de ${where} (un N° OPE, un montant ou un acronyme doit se copier en un geste)` });
          continue;
        }
        if (chip.x < 0 || chip.y < 0 || chip.x + chip.w > chip.vw || chip.y + chip.h > chip.vh) note(profile, pageName, step.label, { kind: 'copie', where, sample: where, detail: `la puce « copier » sort de l'écran (${Math.round(chip.x)}, ${Math.round(chip.y)})` });
        // Ce que la puce recouvre : le texte, l'icône ou le bouton d'un AUTRE élément que la valeur survolée.
        const hidden = await page.evaluate(n => {
          const c = document.querySelector('.copy-chip'), target = document.querySelector(`[data-pcopy="${n}"]`);
          const r = c.getBoundingClientRect(), inner = { l: r.left + 2, r: r.right - 2, t: r.top + 2, b: r.bottom - 2 };
          c.style.pointerEvents = 'none';
          const owns = el => el === c || c.contains(el) || target.contains(el) || el.contains(target);
          let what = null;
          for (const x of [inner.l, (inner.l + inner.r) / 2, inner.r]) for (const y of [inner.t, (inner.t + inner.b) / 2, inner.b]) {
            document.elementsFromPoint(x, y).forEach(el => {
              if (what || owns(el)) return;
              if (el.matches('svg, img, input, select, textarea, button, a, [role="button"]')) { const cls = node => (node && typeof node.className === 'string' && node.className ? '.' + node.className.split(' ')[0] : ''); what = `${el.tagName.toLowerCase()}${cls(el)}${el.tagName.toLowerCase() === 'svg' || !cls(el) ? ' dans ' + (el.parentElement ? el.parentElement.tagName.toLowerCase() + cls(el.parentElement) : '') : ''}`; return; }
              el.childNodes.forEach(node => {
                if (what || node.nodeType !== 3 || !node.textContent.trim()) return;
                const range = document.createRange(); range.selectNodeContents(node);
                for (const q of range.getClientRects()) if (q.right > inner.l && q.left < inner.r && q.bottom > inner.t && q.top < inner.b) { what = `le texte « ${node.textContent.trim().slice(0, 24)} »`; return; }
              });
            });
          }
          c.style.pointerEvents = '';
          return what;
        }, pick.n);
        if (hidden) note(profile, pageName, step.label, { kind: 'copie', where, sample: where, detail: `la puce « copier » de ${where} cache ${hidden} (elle doit se poser là où elle ne cache rien)` });
        await page.mouse.click(chip.x + chip.w / 2, chip.y + chip.h / 2).catch(() => {}); await sleep(120);
        const copied = await page.evaluate(() => (window.__copied || []).slice(-1)[0]);
        if (copied !== pick.expected) note(profile, pageName, step.label, { kind: 'copie', where, sample: where, detail: `la puce copie « ${copied === undefined ? 'rien' : copied} » au lieu de « ${pick.expected} »` });
        await page.mouse.move(2, 2); await sleep(config_copy_wait);
        const still = await page.evaluate(() => { const c = document.querySelector('.copy-chip'); return !!(c && !c.hidden); });
        if (still) note(profile, pageName, step.label, { kind: 'copie', where, sample: where, detail: `la puce « copier » reste affichée quand le pointeur s'éloigne (rien ne doit rester au repos)` });
      }
      await page.evaluate(() => document.querySelectorAll('[data-pcopy]').forEach(el => el.removeAttribute('data-pcopy')));
      if (unfolded) { const again = await page.$('[data-cg-pgall]'); if (again) { await again.click({ timeout: 1500 }).catch(() => {}); await sleep(200); } }
    };
    const config_copy_wait = 1700;   // le temps que la puce affiche « Copié » (1,3 s) puis se retire

    for (const target of PAGES) {
      const open = async () => { await closeOverlays(); await target.open(page); await sleep(500); };
      try { await open(); } catch (err) { note(profile, target.name, 'ouverture', { kind: 'ouverture', where: target.name, detail: 'la page ne s\'ouvre pas : ' + String(err.message).split('\n')[0].slice(0, 120) }); continue; }
      const shown = await page.evaluate(sel => { const el = document.querySelector(sel); return !!el && !el.classList.contains('hidden') && el.getClientRects().length > 0; }, target.root);
      if (!shown) { note(profile, target.name, 'ouverture', { kind: 'ouverture', where: target.name, detail: `${target.root} n'est pas affichée après l'ouverture` }); continue; }
      await audit('à l\'ouverture', target.name);
      // Invariant (08/12/2026, demandes d'Antoine : « au début à gauche comme un backlog », puis « pourquoi des colonnes les unes sous les autres et pas à droite ? ») : le Kanban est
      // UNE rangée de colonnes côte à côte, et « À classer », quand elle existe, en est la première, la plus à gauche.
      if (target.root === '#view-projects') {
        const geometry = await page.evaluate(() => {
          const lane = document.querySelector('#projects-kanban .kanban-lane');
          const rects = Array.from(document.querySelectorAll('#projects-kanban > .kanban-column')).map(el => el.getBoundingClientRect());
          if (!rects.length) return null;
          const own = lane ? lane.getBoundingClientRect() : null;
          return { count: rects.length, lane: !!lane, leftmost: Math.min(...rects.map(r => r.left)), topmost: Math.min(...rects.map(r => r.top)), bottommost: Math.max(...rects.map(r => r.top)), left: own && own.left, top: own && own.top };
        });
        // Invariant (15/12/2026, « des projets n'apparaissent pas dans le Kanban sans aucun filtre ») : toutes les colonnes sont ENTIÈREMENT à l'écran, sans défilement horizontal. Une colonne au-delà du bord
        // droit (le tableau défile, sa barre est tout en bas d'une page très haute) cache ses projets sans un mot : « Projet en cours » disparaissait à 1100 px avec « À classer » (6 × 190 px).
        const fit = await page.evaluate(() => {
          const board = document.getElementById('projects-kanban'); if (!board) return null;
          const limit = Math.min(innerWidth, board.getBoundingClientRect().right);
          const outside = Array.from(board.querySelectorAll(':scope > .kanban-column')).filter(el => el.getBoundingClientRect().right > limit + 1).map(el => (el.querySelector('h3') || el).textContent.trim());
          return { outside, scroll: board.scrollWidth - board.clientWidth, width: innerWidth };
        });
        if (fit && (fit.outside.length || fit.scroll > 1)) note(profile, target.name, 'à l\'ouverture', { kind: 'colonne-hors-ecran', where: 'colonnes du Kanban', sample: 'colonnes du Kanban', detail: `${fit.outside.length ? 'colonne(s) ' + fit.outside.join(', ') + ' au-delà du bord droit' : 'le tableau défile à droite'} (${fit.scroll} px de défilement à ${fit.width} px) : tous les projets doivent être visibles sans défiler sur le côté` });
        if (geometry && geometry.lane && geometry.bottommost > geometry.topmost + 1) note(profile, target.name, 'à l\'ouverture', { kind: 'colonnes-empilees', where: 'colonnes du Kanban', sample: 'colonnes du Kanban', detail: `les ${geometry.count} colonnes doivent être côte à côte sur une seule rangée (certaines commencent ${Math.round(geometry.bottommost - geometry.topmost)} px plus bas)` });
        if (geometry && geometry.lane && (geometry.left > geometry.leftmost + 1 || geometry.top > geometry.topmost + 1)) note(profile, target.name, 'à l\'ouverture', { kind: 'a-classer-place', where: 'colonne « À classer »', sample: 'colonne « À classer »', detail: `elle doit être la première colonne, en haut à gauche (elle est à ${Math.round(geometry.left)} / ${Math.round(geometry.top)} px, la première est à ${Math.round(geometry.leftmost)} / ${Math.round(geometry.topmost)} px)` });
      }
      await newTabSweep(target.name).catch(err => note(profile, target.name, 'nouvel onglet', { kind: 'nouvel-onglet', where: 'balayage', detail: 'le balayage a échoué : ' + String(err.message).split('\n')[0].slice(0, 160) }));
      if (profile === 'realiste') await menusSweep(target.name).catch(err => note(profile, target.name, 'menus', { kind: 'menu-ouvert', where: 'balayage', detail: 'le balayage des menus a échoué : ' + String(err.message).split('\n')[0].slice(0, 120) }));
      if (profile === 'realiste') await budgetSweep(target.name).catch(err => note(profile, target.name, 'budget', { kind: 'police', where: 'balayage', detail: 'le balayage du budget d\'écran a échoué : ' + String(err.message).split('\n')[0].slice(0, 120) }));
      if (profile === 'realiste') await colorSweep(target.name).catch(err => note(profile, target.name, 'couleurs', { kind: 'couleur', where: 'balayage', detail: 'le balayage des couleurs a échoué : ' + String(err.message).split('\n')[0].slice(0, 120) }));
      if (profile === 'realiste') await copySweep(target.name, target.root).catch(err => note(profile, target.name, 'copie', { kind: 'copie', where: 'balayage', detail: 'le balayage de la copie a échoué : ' + String(err.message).split('\n')[0].slice(0, 120) }));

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
      for (const chain of target.chains || []) {
        try { await open(); } catch (err) { continue; }
        for (const raw of chain.clicks) {
          const optional = raw[0] === '?', selector = optional ? raw.slice(1) : raw;   // « ? » : étape facultative (déjà ouvert, par exemple)
          step = { page: target.name, label: `${chain.label} › ${selector}` };
          const handle = await page.$(selector);
          if (!handle && optional) continue;
          if (!handle) { if (profile === 'realiste') note(profile, target.name, step.label, { kind: 'clic-echec', where: selector, detail: 'absent du jeu « realiste » : le parcours n\'atteint plus ce panneau' }); break; }
          try { await handle.click({ timeout: 1500, noWaitAfter: true }); }
          catch (err) { note(profile, target.name, step.label, { kind: 'clic-echec', where: selector, detail: String(err.message).split('\n')[0].slice(0, 160) }); break; }
          await sleep(150);
          await audit('après ' + step.label, target.name);
        }
        await closeOverlays();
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
