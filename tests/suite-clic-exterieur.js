/**
 * Non-regression suite : tout menu ou panneau déroulant du widget se ferme au clic ailleurs et à Échap — 10/12/2026.
 *
 * Antoine (10/12, « un détail non urgent ») : « quand on clique sur le bouton Anomalies, la liste s'ouvre mais elle ne se ferme pas quand on clique ailleurs ; il faut retourner sur Anomalies pour la
 * refermer ». Cause : la page n'écoutait les clics que dans sa propre zone (`#cg-root`) : un clic sur l'en-tête, le sous-header ou le fond de page ne la fermait pas.
 *
 * Règle générale (tout menu, bulle ou panneau déroulant, présent ou futur) : un bouton qui ouvre quelque chose le dit avec `aria-expanded` ; une fois ouvert, un clic en dehors de lui et de ce qu'il a ouvert
 * — sur l'en-tête, sur le fond de la page, sur du texte de la page — le referme (`aria-expanded` repasse à « false »), et Échap aussi, même quand le focus est retombé sur la page.
 * Le balayage lit tous les `[aria-haspopup]` visibles de chaque page et éprouve chacun avec chaque endroit « ailleurs » ; il compte ce qu'il a vérifié (jamais un test vide) et liste ce qu'il ne peut pas
 * éprouver (un bouton sans `aria-expanded` ne dit pas s'il est ouvert : à ajouter, ou à justifier dans `NO_STATE`).
 */
(function () {
  'use strict';

  const K = () => window.__cgKit;
  const byId = id => document.getElementById(id);
  const click = el => fireMouse(el, 'click');
  // Un vrai clic = appui, relâchement, clic : certaines pages ferment à l'appui (mousedown), d'autres au clic.
  const realClick = el => { fireMouse(el, 'mousedown'); fireMouse(el, 'mouseup'); fireMouse(el, 'click'); };
  // La page de test est un squelette sans mise en page (#app-dom est masqué) : « affiché » = ni `hidden` ni classe `hidden` sur lui ou ses parents (les vues, le sous-header). Le parcours du vrai widget juge à l'écran.
  const visible = el => !!el && !el.closest('[hidden], .hidden, .cp-hidden');
  const sig = el => [el.tagName, el.id, Array.from(el.attributes).filter(a => a.name.startsWith('data-')).map(a => `${a.name}=${a.value}`).join('&'), (el.textContent || '').trim().slice(0, 24)].join('|');
  const label = el => `${el.id ? '#' + el.id : ''}${Array.from(el.attributes).filter(a => a.name.startsWith('data-')).map(a => ` [${a.name}${a.value ? '=' + a.value.slice(0, 20) : ''}]`).join('')} « ${(el.textContent || el.title || '').trim().slice(0, 20)} »`;
  // Les boutons qui ouvrent quelque chose sans le dire par `aria-expanded` (une fenêtre, pas un menu : on ne peut pas lire s'ils sont ouverts). Chaque ligne se justifie.
  const NO_STATE = [];
  // Des boutons qui ouvrent une fenêtre flottante sans `aria-expanded` mais dont l'ouverture se lit ailleurs : pour eux, « ouvert » = cette fenêtre existe.
  const ORACLES = [{ match: '[data-pop-anchor]', opened: () => !!document.querySelector('.admin-popover') }];

  // Les endroits « ailleurs » : l'en-tête du widget, le fond de page, la zone de la vue qui porte le bouton, et un texte de cette page. Chacun se cherche APRÈS l'ouverture (ouvrir redessine souvent la page :
  // un élément gardé d'avant serait détaché, et un clic sur un élément détaché ne remonte nulle part). Un panneau MODAL (aria-modal) est fermé par son voile : c'est lui, « ailleurs ».
  const spots = (signature, modalsBefore) => {
    const opener = Array.from(document.querySelectorAll('[aria-haspopup]')).find(el => visible(el) && sig(el) === signature);
    if (!opener) return [];
    const modal = Array.from(document.querySelectorAll('[aria-modal="true"]')).find(el => visible(el) && !modalsBefore.includes(el));
    if (modal) return [['le voile derrière le panneau', () => document.querySelector('[class*="scrim"]:not([hidden]), [class*="overlay"]:not([hidden]), [class*="backdrop"]:not([hidden])')]];
    const view = opener.closest('.view');
    return [
      ['l\'en-tête du widget', () => document.querySelector('#header h1') || document.getElementById('header')],
      ['le fond de la page (<body>)', () => document.body],
      view ? ['la zone de la vue (hors de sa page)', () => view] : null,
      ['un texte de la page', () => {
        const root = (view && (view.querySelector('[id$="-root"]') || view)) || document.body;
        return Array.from(root.querySelectorAll('p, h2, h3, h4, .cg-foot')).find(el => visible(el) && !el.closest('button, [role="dialog"], [role="menu"], [aria-modal], [aria-haspopup], #cg-apop, .ih-menu, .neg-pop') && !el.querySelector('button, a, input')) || null;
      }]
    ].filter(Boolean);
  };
  const modalsNow = () => Array.from(document.querySelectorAll('[aria-modal="true"]')).filter(visible);

  // Éprouve chaque bouton `[aria-haspopup]` visible : ouvre, clique ailleurs (chaque endroit), vérifie ; ouvre, Échap sur <body>, vérifie.
  async function sweep(sceneName, only) {
    const found = Array.from(document.querySelectorAll('[aria-haspopup]')).filter(visible).filter(el => !only || el.matches(only));
    const signatures = Array.from(new Set(found.map(sig)));
    const find = signature => Array.from(document.querySelectorAll('[aria-haspopup]')).find(el => visible(el) && sig(el) === signature) || null;
    const problems = [], unchecked = [];
    let checked = 0;
    for (const signature of signatures) {
      const first = find(signature);
      if (!first) continue;
      if (first.disabled) continue;
      const oracle = ORACLES.find(item => first.matches(item.match));
      if (!oracle && !first.hasAttribute('aria-expanded')) { unchecked.push(label(first)); continue; }
      const name = `${sceneName} · ${label(first)}`;
      const expanded = () => { if (oracle) return oracle.opened(); const el = find(signature); return el ? el.getAttribute('aria-expanded') === 'true' : false; };
      const closeIt = async () => { for (let i = 0; i < 3 && expanded(); i++) { click(find(signature)); await wait(15); } };
      const openIt = async () => { await closeIt(); const el = find(signature); if (!el) return false; click(el); await wait(25); return expanded(); };
      if (!(await openIt())) { problems.push(`${name} : ne s'ouvre pas au clic (aria-expanded reste « false »)`); continue; }
      await closeIt();
      const modalsBefore = modalsNow();
      await openIt();
      const names = spots(signature, modalsBefore).map(([placeName]) => placeName);
      await closeIt();
      for (const placeName of names) {
        if (!(await openIt())) { problems.push(`${name} : ne se rouvre pas avant « ${placeName} »`); continue; }
        const place = (spots(signature, modalsBefore).find(([candidate]) => candidate === placeName) || [])[1];
        const target = place ? place() : null;
        if (!target) { problems.push(`${name} : rien à cliquer pour « ${placeName} » (panneau modal sans voile ?)`); continue; }
        realClick(target); await wait(25);
        checked += 1;
        if (expanded()) problems.push(`${name} : reste ouvert après un clic sur ${placeName}`);
      }
      if (await openIt()) {
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await wait(25);
        checked += 1;
        if (expanded()) problems.push(`${name} : reste ouvert après Échap (focus sur la page)`);
      }
      await closeIt();
    }
    return { problems, unchecked, checked, openers: signatures.length };
  }

  // La page de test n'a pas l'en-tête du widget (index.html) : on en pose un pareil (un titre, hors de toute page), retiré ensuite. Le parcours du vrai index.html éprouve le vrai.
  let fakeHeader = null;
  const ensureHeader = () => { if (!document.getElementById('header')) { fakeHeader = document.createElement('header'); fakeHeader.id = 'header'; fakeHeader.className = 'header'; fakeHeader.innerHTML = '<h1><span class="brand-mark">S</span>Suivi Projet Innovation S</h1>'; document.body.insertBefore(fakeHeader, document.body.firstChild); } };
  const show = async viewId => { ensureHeader(); document.querySelectorAll('.view').forEach(view => view.classList.add('hidden')); byId(viewId).classList.remove('hidden'); window.SubNav.sync(); await wait(60); };
  const toDashboard = async () => { await show('view-dashboard'); window.renderDashboard(); window.SubNav.sync(); await wait(60); };
  const SCENES = [
    { name: 'Contrôle de gestion · Montants', min: 1, run: async () => { await K().loadPage(K().stressTables(), { schema: true }); await show('view-controle-gestion'); } },
    { name: 'Contrôle de gestion · Structure', min: 1, run: async () => { await K().loadPage(K().stressTables(), { schema: true }); await show('view-controle-gestion'); K().toStructureOpen(); } },
    { name: 'Dashboard', min: 0, run: async () => { await K().loadPage(K().stressTables(), { schema: true }); await toDashboard(); } },
    { name: 'Import UB Invest', min: 1, run: async () => {
      await K().loadPage(K().stressTables(), { schema: true });
      window.ImportHistoriquePage.resetState(); await window.ImportHistoriquePage.open();
      await waitFor(() => !!window.ImportHistoriquePage.state.table, 'import lu');
      await show('view-import-historique');
    } },
    { name: 'Administratif', min: 1, run: async () => {
      // Les données d'origine du jeu d'essai (les scènes précédentes ont remplacé des tables) : projets à convention de reversement, comme dans la suite de la page.
      Object.entries(window.__FIXTURES__).forEach(([name, table]) => window.__mockSetTable(name, table));
      const tables = await window.CoreGrist.loadAllTables();
      tables.Projets.forEach(project => { project.Convention_de_reversement = true; });
      Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
      await show('view-administratif'); window.renderAdministratif(); await wait(60);
    } },
    { name: 'OPE', min: 0, run: async () => {
      await K().loadPage(K().stressTables(), { schema: true });
      window.OpePage.resetState(); await window.OpePage.open();
      await waitFor(() => window.OpePage.state().status === 'ready', 'page OPE prête');
      await show('view-ope');
    } },
    { name: 'Finance V2', min: 3, run: async () => {
      await K().loadPage(K().stressTables(), { schema: true });
      window.FinanceV2Page.resetState(); await show('view-finance-v2');
      await waitFor(() => !!document.querySelector('#fv-root [data-fv-fold]'), 'Finance V2 affichée');
      document.querySelector('#fv-root [data-fv-fold]').click();
      document.querySelector('#fv-root [data-fv-toggle-row]').click(); // une ligne ouverte : son détail donne un texte de la page où cliquer
    } }
  ];
  const cleanUp = () => {
    document.querySelectorAll('.view').forEach(view => view.classList.add('hidden'));
    K().unloadPage();
    ['OpePage', 'FinanceV2Page'].forEach(name => { try { window[name].resetState(); } catch (err) { /* sans état */ } });
    if (fakeHeader) { fakeHeader.remove(); fakeHeader = null; }
    window.SubNav.sync();
  };

  // Les mêmes pages, réutilisées par les autres balayages « toutes les pages » (tests/suite-copier-valeurs.js).
  window.__pageScenes = { SCENES, cleanUp };

  describe('Menus et panneaux déroulants — un clic ailleurs et Échap les ferment, sur toutes les pages', function () {
    SCENES.forEach(scene => {
      it(`${scene.name} : chaque bouton qui ouvre un menu ou un panneau le referme au clic sur l'en-tête, le fond, la zone de la vue, un texte de la page, et à Échap`, async function () {
        try {
          await scene.run();
          const result = await sweep(scene.name);
          assertTrue(result.checked >= scene.min * 5, `${scene.name} : le balayage doit éprouver au moins ${scene.min} bouton(s) (4 endroits + Échap chacun) ; trouvé ${result.openers} bouton(s), ${result.checked} vérification(s) ; dans la page : ${document.querySelectorAll('[aria-haspopup]').length} [aria-haspopup], dont visibles ${Array.from(document.querySelectorAll('[aria-haspopup]')).filter(visible).length} ; ex. ${Array.from(document.querySelectorAll('[aria-haspopup]')).slice(0, 2).map(el => `${el.id || el.className} offsetParent=${!!el.offsetParent} rects=${el.getClientRects().length} hidden=${!!el.closest('[hidden], .hidden')}`).join(' ; ')}`);
          const missing = result.unchecked.filter(item => !NO_STATE.some(text => item.includes(text)));
          assertEqual(missing.length, 0, `${scene.name} : bouton(s) qui ouvrent quelque chose sans \`aria-expanded\` (impossible de vérifier qu'ils se ferment) : ${missing.join(' ; ')}`);
          assertEqual(result.problems.length, 0, result.problems.join(' | '));
        } finally { cleanUp(); }
      });
    });

    it('le bouton « Anomalies » (Montants ET Structure) : le panneau se ferme au clic sur l\'en-tête, sur le sous-header et sur le fond, ne se ferme pas sur un clic dedans, et un clic sur le bouton le referme', async function () {
      try {
        for (const view of ['montants', 'structure']) {
          await K().loadPage(K().stressTables(), { schema: true });
          await show('view-controle-gestion');
          if (view === 'structure') K().toStructureOpen();
          const open = () => !!byId('cg-apop');
          click(byId('cg-abtn'));
          assertTrue(open(), `${view} : le panneau s'ouvre`);
          click(byId('cg-apop').querySelector('.cg-ao') || byId('cg-apop')); // un clic DANS le panneau ne le ferme pas
          assertTrue(open(), `${view} : un clic dans le panneau ne le ferme pas`);
          click(document.querySelector('#header h1'));
          assertFalse(open(), `${view} : fermé par un clic sur l'en-tête`);
          assertEqual(byId('cg-abtn').getAttribute('aria-expanded'), 'false', `${view} : le bouton le dit`);
          click(byId('cg-abtn')); assertTrue(open(), `${view} : rouvert`);
          click(document.body);
          assertFalse(open(), `${view} : fermé par un clic sur le fond de page`);
          click(byId('cg-abtn')); click(byId('cg-abtn'));
          assertFalse(open(), `${view} : un second clic sur le bouton le referme (il ne se rouvre pas aussitôt)`);
          K().unloadPage();
        }
      } finally { cleanUp(); }
    });
  });
})();
