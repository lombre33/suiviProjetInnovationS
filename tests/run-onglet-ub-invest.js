#!/usr/bin/env node
/**
 * Le lien « UB Invest » (js/core/ub-link.js) rouvre TOUJOURS le même onglet : essai dans un vrai Chromium — 15/12/2026.
 *
 * Antoine : une fiche d'UB Invest ouverte dans un nouvel onglet retombe sur l'accueil (session liée à l'onglet) ; collée dans l'onglet déjà connecté, elle s'affiche. Le lien vise donc un
 * onglet NOMMÉ (`target="ubinvest"`). Ce que ni une suite de tests dans la page ni la lecture du code ne prouvent, et qu'un vrai navigateur dit :
 *   1. le premier clic ouvre UN onglet (UB Invest, qui va à l'accueil comme le vrai site) ; les clics suivants, sur d'autres fiches, n'en ouvrent AUCUN : l'onglet change de fiche sans se recharger ;
 *   2. même depuis un widget dans une iframe cloisonnée comme celle de Grist (avec ou sans `allow-popups-to-escape-sandbox`) ;
 *   3. le piège : le MÊME lien avec rel="noopener" ouvre un nouvel onglet à chaque clic (le navigateur ne cherche plus l'onglet nommé) : c'est pourquoi le lien n'a jamais noopener.
 *
 * Aucun vrai site n'est contacté : les adresses du widget et d'UB Invest sont servies par Playwright (`route`), UB Invest par une page qui fait ce que fait le vrai site (une page chargée à
 * neuf va à #/home ; un changement de fragment affiche la route demandée sans recharger).
 *
 * Usage : node tests/run-onglet-ub-invest.js        Code de sortie 1 au moindre écart. Playwright est résolu comme dans tests/run-headless.js.
 */
'use strict';

const fs = require('fs');
const path = require('path');

function resolvePlaywright() {
  for (const candidate of ['playwright', '/opt/node22/lib/node_modules/playwright']) { try { return require(candidate); } catch (err) { /* suivant */ } }
  throw new Error('Playwright introuvable (voir tests/run-headless.js).');
}

const win = {};
new Function('window', fs.readFileSync(path.join(__dirname, '..', 'js', 'core', 'ub-link.js'), 'utf8'))(win);
const Link = win.CoreUbLink;

const WIDGET = 'https://widget.test';
const UB_ORIGIN = Link.BASE;
const FICHES = [[139, 21961], [139, 21962], [24, 30001]];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

const fiche = ([program, project]) => ({ programId: program, projectId: project, url: Link.projectUrl(program, project), others: 0 });
// Le lien du widget, tel que le Contrôle de gestion le pose ; « noopener » = la même ancre avec le piège.
const links = withNoopener => FICHES.map(ids => {
  const html = Link.linkHtml(fiche(ids), 'cg-act cg-ublink');
  return withNoopener ? html.replace('rel="opener"', 'rel="noopener"') : html;
}).join('');
const innerPage = withNoopener => `<!doctype html><meta charset="utf-8"><body>${links(withNoopener)}</body>`;
const outerPage = sandbox => `<!doctype html><meta charset="utf-8"><body><iframe src="${WIDGET}/inner" ${sandbox === null ? '' : `sandbox="${sandbox}"`} style="width:600px;height:200px"></iframe></body>`;
const innerNoopenerPage = innerPage(true);

// Le « vrai » site : une page chargée à neuf va à l'accueil (session liée à l'onglet) ; un changement de fragment affiche la route sans recharger.
const SITE = `<!doctype html><meta charset="utf-8"><title>UB Invest</title><body><p id="route"></p><script>
  window.__boot = performance.timeOrigin;
  if (location.hash !== '#/home') location.replace('#/home');
  const show = () => { document.getElementById('route').textContent = location.hash; };
  window.addEventListener('hashchange', show); show();
</script>`;

// Les iframes cloisonnées de Grist : sans cloisonnement, avec la sortie des fenêtres ouvertes, sans cette sortie.
const SANDBOXES = [null, 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups'];

async function tryVariant(context, sandbox, withNoopener) {
  const outer = await context.newPage();
  const label = `${sandbox === null ? 'iframe sans cloisonnement' : `sandbox="${sandbox}"`}${withNoopener ? ' + rel="noopener"' : ''}`;
  await outer.route(`${WIDGET}/outer`, route => route.fulfill({ contentType: 'text/html', body: outerPage(sandbox) }));
  await outer.route(`${WIDGET}/inner`, route => route.fulfill({ contentType: 'text/html', body: withNoopener ? innerNoopenerPage : innerPage(false) }));
  await outer.goto(`${WIDGET}/outer`);
  const frame = outer.frameLocator('iframe');
  const before = context.pages().length;
  const problems = [];
  const opened = [];
  context.on('page', page => opened.push(page));

  await frame.locator('a[data-ub-link="139/21961"]').click();
  await sleep(700);
  const afterFirst = opened.length;
  const ub = opened[0];
  if (ub) { await ub.waitForLoadState('load').catch(() => {}); await sleep(200); }
  for (const ids of [[139, 21962], [24, 30001], [139, 21961]]) {
    await frame.locator(`a[data-ub-link="${ids[0]}/${ids[1]}"]`).click();
    await sleep(600);
  }
  const totalOpened = opened.length;
  const result = { label, firstClickOpened: afterFirst, totalOpened, ub };
  if (!withNoopener) {
    if (afterFirst !== 1) problems.push(`le premier clic ouvre ${afterFirst} onglet(s) au lieu d'un`);
    if (totalOpened !== 1) problems.push(`${totalOpened} onglets ouverts après quatre clics : le lien ne rouvre pas le même onglet`);
    if (ub && !ub.isClosed()) {
      const hash = await ub.evaluate(() => location.hash);
      const loads = await ub.evaluate(() => performance.timeOrigin === window.__boot);
      if (hash !== '#/project/form/139/21961/0') problems.push(`le dernier clic devait afficher la fiche 139/21961, l'onglet est sur « ${hash} »`);
      if (!loads) problems.push('l\'onglet s\'est rechargé au lieu de changer de fiche');
    } else problems.push('aucun onglet UB Invest');
  } else if (totalOpened < 4) problems.push(`avec noopener, ${totalOpened} onglet(s) seulement : le piège décrit n'existe plus, ub-link.js peut en être allégé`);
  for (const page of opened.splice(0)) await page.close().catch(() => {});
  context.removeAllListeners('page');
  await outer.close();
  void before;
  return Object.assign(result, { problems });
}

async function main() {
  const { chromium } = resolvePlaywright();
  const browser = await chromium.launch();
  let failed = false;
  try {
    const context = await browser.newContext();
    await context.route(`${UB_ORIGIN}/**`, route => route.fulfill({ contentType: 'text/html', body: SITE }));
    for (const sandbox of SANDBOXES) {
      const r = await tryVariant(context, sandbox, false);
      console.log(`${r.problems.length ? '✗' : '✓'} ${r.label} : ${r.totalOpened} onglet ouvert pour 4 clics sur 3 fiches`);
      r.problems.forEach(problem => console.log(`    ${problem}`));
      if (r.problems.length) failed = true;
    }
    const control = await tryVariant(context, SANDBOXES[1], true);
    console.log(`${control.problems.length ? '✗' : '✓'} contrôle du piège : ${control.label} → ${control.totalOpened} onglets pour 4 clics (un par clic)`);
    control.problems.forEach(problem => console.log(`    ${problem}`));
    if (control.problems.length) failed = true;
  } finally {
    await browser.close();
  }
  console.log(failed ? '\n✗ le lien « UB Invest » ne rouvre pas le même onglet' : '\n✓ le lien « UB Invest » rouvre le même onglet');
  process.exitCode = failed ? 1 : 0;
}

main().catch(err => { console.error(err && err.stack || err); process.exitCode = 1; });
