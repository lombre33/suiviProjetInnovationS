#!/usr/bin/env node
/**
 * Le lien « ↗ » vers un financement d'UB Invest (js/core/ub-link.js) rouvre TOUJOURS le même onglet : essai dans un vrai Chromium — 15/12/2026.
 *
 * Le lien vise un onglet NOMMÉ (`target="ubinvest"`) : un clic de plus ne doit pas être un onglet de plus. Ce que ni une suite de tests dans la page ni la lecture du code ne prouvent, et qu'un
 * vrai navigateur dit :
 *   1. le premier clic ouvre UN onglet (UB Invest) ; les clics suivants, sur d'autres financements, n'en ouvrent AUCUN : l'onglet change de page sans se recharger ;
 *   2. même depuis un widget dans une iframe cloisonnée comme celle de Grist (avec ou sans `allow-popups-to-escape-sandbox`) ;
 *   3. le piège : le MÊME lien avec rel="noopener" ouvre un nouvel onglet à chaque clic (le navigateur ne cherche plus l'onglet nommé) : c'est pourquoi le lien n'a jamais noopener.
 *
 * Et le favori qui pose la clé de la fiche (`Link.bookmarkHtml`, js/core/ub-link.js) : cliqué comme un favori (une adresse « javascript: ») sur une page qui a l'adresse d'UB Invest, il pose
 * `PROJECT_FROM` et recharge une fiche bloquée faute de clé, ou dit « prêt » en vert ; cliqué sur un autre site, il le dit et ne pose rien.
 *
 * Aucun vrai site n'est contacté : les adresses du widget et d'UB Invest sont servies par Playwright (`route`), UB Invest par une page qui fait ce que le code du site prévoit (la route
 * `projectfund/<id>` est gardée : elle mémorise sa destination, passe par la connexion puis y revient ; un changement de fragment affiche la route demandée sans recharger). Ce modèle
 * n'est PAS une preuve que le vrai site se comporte ainsi : seul un essai sur le vrai site le dit (docs/grist_usage.md).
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
const FINANCEMENTS = [101, 102, 103];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// Le lien du widget, tel que le Contrôle de gestion le pose ; « noopener » = la même ancre avec le piège.
const links = withNoopener => FINANCEMENTS.map(id => {
  const html = Link.fundLinkHtml(id, 'cg-ubfund');
  return withNoopener ? html.replace('rel="opener"', 'rel="noopener"') : html;
}).join('');
const innerPage = withNoopener => `<!doctype html><meta charset="utf-8"><body>${links(withNoopener)}</body>`;
const outerPage = sandbox => `<!doctype html><meta charset="utf-8"><body><iframe src="${WIDGET}/inner" ${sandbox === null ? '' : `sandbox="${sandbox}"`} style="width:600px;height:200px"></iframe></body>`;
const innerNoopenerPage = innerPage(true);

// Le site tel que son code le prévoit : la route d'un financement tient (garde + retour après connexion) ; toute autre route chargée à neuf va à l'accueil ; un changement de fragment
// affiche la route sans recharger.
const SITE = `<!doctype html><meta charset="utf-8"><title>UB Invest</title><body><p id="route"></p><script>
  window.__boot = performance.timeOrigin;
  if (!location.hash.startsWith('#/projectfund/')) location.replace('#/home');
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

  await frame.locator('a[data-ub-fund="101"]').click();
  await sleep(700);
  const afterFirst = opened.length;
  const ub = opened[0];
  if (ub) { await ub.waitForLoadState('load').catch(() => {}); await sleep(200); }
  for (const id of [102, 103, 101]) {
    await frame.locator(`a[data-ub-fund="${id}"]`).click();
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
      if (hash !== '#/projectfund/101') problems.push(`le dernier clic devait afficher le financement 101, l'onglet est sur « ${hash} »`);
      if (!loads) problems.push('l\'onglet s\'est rechargé au lieu de changer de page');
    } else problems.push('aucun onglet UB Invest');
  } else if (totalOpened < 4) problems.push(`avec noopener, ${totalOpened} onglet(s) seulement : le piège décrit n'existe plus, ub-link.js peut en être allégé`);
  for (const page of opened.splice(0)) await page.close().catch(() => {});
  context.removeAllListeners('page');
  await outer.close();
  void before;
  return Object.assign(result, { problems });
}

// Le site, côté fiche : la route `project/form/…` lit la clé `PROJECT_FROM` d'un onglet comme le gabarit du vrai site (code lu dans main-….js) : sans elle, une erreur ; avec elle, la fiche.
const SITE_FICHE = `<!doctype html><meta charset="utf-8"><title>UB Invest</title><body><p id="route"></p><p id="fiche"></p><div id="mark"></div><script>
  window.__boot = performance.timeOrigin;
  const show = () => {
    document.getElementById('route').textContent = location.hash;
    let text = 'accueil';
    if (location.hash.startsWith('#/project/form/')) {
      try { const from = JSON.parse(sessionStorage.getItem('PROJECT_FROM')); text = 'fiche ' + from.from + ' ' + location.hash.split('/').slice(3, 5).join('/'); }
      catch (error) { text = 'ERREUR ' + error.message; }
    }
    document.getElementById('fiche').textContent = text;
  };
  window.addEventListener('hashchange', show); show();
</script>`;

async function tryBookmark(context) {
  const problems = [];
  const page = await context.newPage();
  const dialogs = [];
  page.on('dialog', dialog => { dialogs.push(dialog.message()); dialog.dismiss().catch(() => {}); });
  const fiche = () => page.textContent('#fiche');
  const clickBookmark = async () => { await page.evaluate(html => { document.getElementById('mark').innerHTML = html; }, Link.bookmarkHtml('mark')); await page.click('#mark a'); await sleep(500); };

  await page.goto(`${UB_ORIGIN}/#/project/form/139/21961/0`);
  const blocked = await fiche();
  if (!/^ERREUR/.test(blocked)) problems.push(`sans la clé la fiche devait être bloquée (le modèle du site), elle dit « ${blocked} »`);
  await clickBookmark();                                           // une fiche bloquée : la clé est posée et la page rechargée
  const reloaded = await fiche();
  if (reloaded !== 'fiche home 139/21961') problems.push(`après le favori, la fiche devait s'afficher (« fiche home 139/21961 »), elle dit « ${reloaded} »`);
  if (await page.evaluate(() => sessionStorage.getItem('PROJECT_FROM')) !== '{"from":"home"}') problems.push('la clé posée n\'est pas {"from":"home"}');
  await page.evaluate(() => { window.__boot = 'avant'; location.hash = '#/project/form/142/21196/0'; });   // la fiche suivante : un changement de fragment, la clé suffit, pas de rechargement
  await sleep(300);
  if (await fiche() !== 'fiche home 142/21196') problems.push(`la fiche suivante devait s'afficher sans autre geste, la page dit « ${await fiche()} »`);
  if (await page.evaluate(() => window.__boot) !== 'avant') problems.push('la page s\'est rechargée pour la fiche suivante');

  // Un onglet neuf (sans clé) sur l'accueil : le favori dit « prêt » en vert, sans recharger, puis la fiche s'ouvre.
  const home = await context.newPage();
  await home.goto(`${UB_ORIGIN}/#/home`);
  await home.evaluate(html => { document.getElementById('mark').innerHTML = html; }, Link.bookmarkHtml('mark'));
  await home.evaluate(() => { window.__boot = 'avant'; });
  await home.click('#mark a'); await sleep(400);
  const toast = await home.evaluate(() => { const div = Array.from(document.body.children).find(el => /pr.tes pour cet onglet/.test(el.textContent)); return div ? { text: div.textContent, bg: getComputedStyle(div).backgroundColor } : null; });
  if (!toast) problems.push('sur l\'accueil, le favori devait afficher « prêtes pour cet onglet »');
  else if (toast.bg !== 'rgb(26, 127, 55)') problems.push(`le message devait être vert (validé), il est ${toast.bg}`);
  if (await home.evaluate(() => window.__boot) !== 'avant') problems.push('sur l\'accueil, le favori ne devait pas recharger la page');
  await home.evaluate(() => { location.hash = '#/project/form/139/21961/0'; }); await sleep(300);
  if (await home.textContent('#fiche') !== 'fiche home 139/21961') problems.push(`après le favori sur l'accueil, la fiche devait s'ouvrir, la page dit « ${await home.textContent('#fiche')} »`);
  await sleep(3100);
  if (await home.evaluate(() => Array.from(document.body.children).some(el => /pr.tes pour cet onglet/.test(el.textContent)))) problems.push('le message vert devait disparaître au bout de 3 secondes');

  // Ailleurs que sur UB Invest (le widget lui-même) : un message, aucune clé posée.
  const other = await context.newPage();
  await other.route(`${WIDGET}/page`, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><body><div id="mark"></div>' }));
  await other.goto(`${WIDGET}/page`);
  await other.evaluate(html => { document.getElementById('mark').innerHTML = html; }, Link.bookmarkHtml('mark'));
  other.on('dialog', dialog => { dialogs.push(dialog.message()); dialog.dismiss().catch(() => {}); });
  await other.click('#mark a'); await sleep(400);
  if (!dialogs.some(text => /onglet UB Invest/.test(text))) problems.push('ailleurs que sur UB Invest, le favori devait dire de le cliquer dans l\'onglet UB Invest');
  if (await other.evaluate(() => sessionStorage.getItem('PROJECT_FROM')) !== null) problems.push('ailleurs que sur UB Invest, le favori ne devait poser aucune clé');
  for (const extra of [page, home, other]) await extra.close().catch(() => {});
  return problems;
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
      console.log(`${r.problems.length ? '✗' : '✓'} ${r.label} : ${r.totalOpened} onglet ouvert pour 4 clics sur 3 financements`);
      r.problems.forEach(problem => console.log(`    ${problem}`));
      if (r.problems.length) failed = true;
    }
    const control = await tryVariant(context, SANDBOXES[1], true);
    console.log(`${control.problems.length ? '✗' : '✓'} contrôle du piège : ${control.label} → ${control.totalOpened} onglets pour 4 clics (un par clic)`);
    control.problems.forEach(problem => console.log(`    ${problem}`));
    if (control.problems.length) failed = true;

    // Le favori : un contexte à part dont UB Invest est la page modèle de la fiche.
    const bookContext = await browser.newContext();
    await bookContext.route(`${UB_ORIGIN}/**`, route => route.fulfill({ contentType: 'text/html', body: SITE_FICHE }));
    const bookProblems = await tryBookmark(bookContext);
    console.log(`${bookProblems.length ? '✗' : '✓'} favori « UB Invest : fiches » : pose la clé, recharge une fiche bloquée, dit « prêt » sur l'accueil, refuse ailleurs`);
    bookProblems.forEach(problem => console.log(`    ${problem}`));
    if (bookProblems.length) failed = true;
  } finally {
    await browser.close();
  }
  console.log(failed ? '\n✗ le lien « ↗ » ou le favori de la fiche ne fait pas ce qu\'il doit' : '\n✓ le lien « ↗ » rouvre le même onglet, le favori de la fiche pose la clé');
  process.exitCode = failed ? 1 : 0;
}

main().catch(err => { console.error(err && err.stack || err); process.exitCode = 1; });
