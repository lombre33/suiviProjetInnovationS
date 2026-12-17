/**
 * Non-regression suite : le filet du lanceur de tests (audit du 15/12/2026, constats E2 et F8).
 *
 * E2 : « le lanceur reste vert quand une suite disparaît » (une erreur à la première ligne d'une suite donnait « 7/7 tests passés », code 0). tests/loader.js dresse maintenant, pour chaque
 * script, le rapport de ce qui s'est passé au chargement (`window.__LOAD_REPORT__`) ; ces tests le relisent : ouvrir tests/index.html à la main (sans le lanceur Node) montre alors, lui aussi,
 * une suite qui plante. Le lanceur (tests/filet.js) en tire le même verdict et ajoute ce que seul Node voit : les fichiers du disque que le chargeur oublie, le plancher de tests par suite,
 * un filtre qui ne trouve rien. Cette partie-là est éprouvée de bout en bout, par mutation, dans tests/run-filet-test.js (`npm run filet`, étape de la CI).
 *
 * M6 : « du code de test et un chemin d'écriture non validé vivent dans la production » : page-import-historique.js lisait deux interrupteurs posés par tests/loader.js, donc les tests ne jouaient pas le code tel qu'il
 * tourne. Ils sont retirés ; ces tests interdisent qu'ils reviennent (aucun fichier du widget ne lit une variable globale « __…__ » hors liste blanche) et gardent la règle « sans masse » éteinte tant qu'Antoine ne l'a pas validée.
 *
 * F8 : un test de mise en page mesurait en plein mouvement (transition d'un point d'étape, volet qui glisse) ; `settleLayout` (tests/harness.js) attend la fin des mouvements avant de mesurer.
 */
(function () {
  'use strict';

  const report = () => window.__LOAD_REPORT__;
  const columnar = rows => {
    const keys = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(key => key !== 'id')));
    const out = { id: rows.map(row => row.id) };
    keys.forEach(key => { out[key] = rows.map(row => (row[key] === undefined ? null : row[key])); });
    return out;
  };
  const base = file => String(file).split('?')[0].split('/').pop();
  const suiteFiles = () => report().files.filter(file => /^suite-.+\.js$/.test(base(file.file)));

  describe('Filet des tests — le rapport de chargement de tests/loader.js (E2)', function () {
    it('le rapport existe et couvre chaque script chargé : le harnais, les sources du widget et toutes les suites', function () {
      assertTrue(report() && Array.isArray(report().files), 'window.__LOAD_REPORT__ dressé par le chargeur');
      assertTrue(report().files.length > 100, `au moins une centaine de scripts chargés (${report().files.length})`);
      ['harness.js', 'mock-grist.js', 'utils.js', 'app.js', 'suite-csp.js'].forEach(name => assertTrue(report().files.some(file => base(file.file) === name), `${name} figure au rapport`));
    });

    it('AUCUN script n\'a levé d\'erreur en se chargeant : un script qui plante déclenche pourtant son « load », ses tests disparaissaient sans bruit', function () {
      const bad = report().files.filter(file => file.errors.length || file.missing).map(file => `${base(file.file)} : ${file.missing ? 'introuvable' : file.errors.join(' | ')}`);
      assertDeepEqual(bad, [], 'scripts en erreur au chargement');
    });

    it('chaque fichier de suite a enregistré au moins un test (un fichier vide, ou entièrement en commentaire, passerait pour « tout vert »)', function () {
      const empty = suiteFiles().filter(file => !(file.tests > 0)).map(file => base(file.file));
      assertDeepEqual(empty, [], 'suites sans aucun test');
      assertTrue(suiteFiles().length > 150, `plus de 150 fichiers de suites (${suiteFiles().length})`);
    });

    it('le rapport compte juste : la somme des tests par fichier est le nombre de tests enregistrés par le harnais (rien n\'est perdu entre les deux)', function () {
      const total = report().files.reduce((sum, file) => sum + file.tests, 0);
      assertEqual(total, window.__suiteStats().tests, 'tests comptés par fichier = tests du harnais');
    });

    it('un `it` hors `describe` lève (c\'était la seule panne que le lanceur savait déjà voir) : au chargement d\'un script, cette erreur entre au rapport comme les autres', function () {
      let thrown = null;
      const before = window.__suiteStats();
      try { window.it('test sans suite', function () {}); } catch (err) { thrown = err; }
      assertTrue(thrown && /outside describe/.test(thrown.message), 'it() hors describe lève');
      assertDeepEqual(window.__suiteStats(), before, 'et n\'enregistre rien');
    });
  });

  describe('Filet des tests — la production ne lit aucun interrupteur de test, la règle « sans masse » reste éteinte (M6)', function () {
    // Les seules variables « __…__ » que le code du widget a le droit de nommer, chacune avec sa raison. Une de plus = une décision relue, pas un oubli.
    const ALLOWED = {
      __SUIVI_SKIP_AUTOINIT__: 'js/app.js : le seul démarrage que les tests ferment (ils appellent initializeApp eux-mêmes)',
      __SUIVI_WRITE_LOG__: 'js/pages/page-import-historique.js : le journal des demandes « Écrire » est ÉCRIT par le widget (diagnostic), jamais lu pour décider'
    };
    const widgetSources = () => report().files.map(file => file.file.split('?')[0]).filter(url => /^\.\.\/(js|signature\/js)\//.test(url));
    const readAll = async () => Promise.all(widgetSources().map(async url => ({ url, text: await (await fetch(url, { cache: 'no-store' })).text() })));
    // Une variable globale « __… » lue ou posée (window.__x, global.__x), ou un nom de la famille des interrupteurs et crochets de test (__SUIVI_…, __TEST_…, __mock…, __reset…).
    const names = text => (text.match(/\b(?:window|global|globalThis|self)\s*\.\s*__[A-Za-z0-9_]+|\b__(?:SUIVI|TEST|mock|reset)[A-Za-z0-9_]*/g) || []).map(hit => hit.replace(/^.*\./, ''));

    it('aucun fichier du widget (js/, signature/js/) ne lit ni ne pose une variable globale « __… » (interrupteur ou crochet de test) hors liste blanche : un interrupteur de test dans la production fait jouer aux tests un autre code que celui qui tourne', async function () {
      const sources = await readAll();
      assertTrue(sources.length > 80, `les sources du widget se lisent (${sources.length} fichiers)`);
      const found = [];
      sources.forEach(({ url, text }) => names(text).forEach(name => { if (name !== '__proto__' && !(name in ALLOWED)) found.push(`${url} : ${name}`); }));
      assertDeepEqual(found, [], 'interrupteur de test lu par le code de production (retire-le : la fixture du test doit ressembler au vrai document, pas l\'inverse)');
    });

    it('la liste blanche ne grossit pas pour rien : chaque variable autorisée existe encore dans le code', async function () {
      const all = (await readAll()).flatMap(({ text }) => names(text));
      Object.keys(ALLOWED).forEach(name => assertTrue(all.includes(name), `${name} n'est plus dans le code : retire-la de la liste blanche`));
    });

    it('le chargeur de tests ne pose aucun interrupteur de ce genre (tests/loader.js)', async function () {
      const loader = await (await fetch('loader.js', { cache: 'no-store' })).text();
      assertDeepEqual((loader.match(/window\.__SUIVI_[A-Z_]+__\s*=/g) || []).filter(item => !/__SUIVI_SKIP_AUTOINIT__/.test(item)), [], 'tests/loader.js pose un interrupteur de test lu par la production');
    });

    it('la règle « sans masse » est ÉTEINTE dans le code livré : shareRule.validated vaut faux (Antoine, 14/12/2026 : « pas d\'écriture, pas de soustraction ») ; la lever demande son accord écrit, pas un simple true', function () {
      assertEqual(window.CoreOpes.shareRule.validated, false, 'CoreOpes.shareRule.validated');
    });

    it('éteinte, l\'import ne propose aucune part « sans masse » : le contexte de la page ne l\'allume pas (withShare faux)', async function () {
      window.__mockSetTable('Import_Financements', columnar([{ id: 1, Lot: '2026-12-10T09:00:00Z', Programme: 'FARE', Projet: 'Projet A', Financeur: 'InnovationS', N_OPE: 'OPE-A', Ligne_budgetaire: 'CRB / SO', Montant_attribue: 1000, Attribue_2025: 1000 }]));
      window.__mockSetTable('Projets', columnar([{ id: 10, Acronyme: 'A', Projet: 'Projet A', Programme: 1, Ligne_OPE: ['L', 1], Statut_operationnel_projet: 'en cours' }]));
      window.__mockSetTable('Lignes_OPE', columnar([{ id: 1, N_OPE: 'OPE-A', installe_chez: 1, Type_ligne_OPE: 'Projet' }]));
      window.__mockSetTable('Programmes', columnar([{ id: 1, Programme: 'FARE' }])); window.__mockSetTable('Structures', columnar([{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'LAB1' }]));
      window.__mockSetTable('Import_Lots', columnar([]));
      window.ImportHistoriquePage.resetState();
      await window.ImportHistoriquePage.open();
      assertFalse(window.ImportHistoriquePage.state.ctx.withShare, 'withShare');
      assertTrue(window.ImportHistoriquePage.state.ctx.withInfo, 'withInfo : toujours allumé, aucun interrupteur de test');
      window.ImportHistoriquePage.resetState();
    });
  });

  describe('Filet des tests — attendre la fin des mouvements avant de mesurer (F8)', function () {
    const probe = css => {
      const el = document.createElement('div');
      el.style.cssText = 'position:fixed;left:0;top:0;width:10px;height:10px;' + css;
      document.body.appendChild(el);
      return el;
    };

    it('settleLayout attend qu\'une transition CSS soit finie : la largeur mesurée ensuite est la dernière, jamais une valeur en route', async function () {
      const el = probe('transition:width .2s linear;');
      el.getBoundingClientRect();
      el.style.width = '200px';
      assertTrue(el.getBoundingClientRect().width < 200, 'sans attente, la largeur est encore en route');
      await settleLayout();
      assertEqual(el.getBoundingClientRect().width, 200, 'après settleLayout : la transition est finie');
      el.remove();
    });

    it('settleLayout attend aussi une animation à images clés (un volet qui glisse) et ne bloque jamais sur une animation SANS FIN', async function () {
      const style = document.createElement('style');
      style.textContent = '@keyframes filet-glisse { from { transform:translateX(10px) } to { transform:translateX(0) } } @keyframes filet-tourne { to { transform:rotate(360deg) } }';
      document.head.appendChild(style);
      const slide = probe('animation:filet-glisse .2s linear;');
      const spin = probe('top:30px;animation:filet-tourne 1s linear infinite;');
      const started = Date.now();
      await settleLayout();
      assertEqual(slide.getBoundingClientRect().left, 0, 'le glissement est arrivé');
      assertTrue(Date.now() - started < 2000, 'l\'animation sans fin n\'est pas attendue');
      slide.remove(); spin.remove(); style.remove();
    });

    it('settleLayout rend la main tout de suite quand rien ne bouge (il ne ralentit pas les tests qui n\'en ont pas besoin)', async function () {
      const started = Date.now();
      await settleLayout();
      assertTrue(Date.now() - started < 500, `rien à attendre : ${Date.now() - started} ms`);
    });
  });

  describe('Filet des tests — le test des pannes volontaires tourne aussi en CI (npm ci)', function () {
    it('la copie jetable de tests/run-filet-test.js reçoit un lien vers node_modules : sans lui, le Playwright du dépôt (celui de `npm ci`) est introuvable et chaque cas échoue en CI alors qu\'il passe ici, où Playwright est installé globalement', async function () {
      const source = await (await fetch('run-filet-test.js', { cache: 'no-store' })).text();
      const lines = source.split('\n');
      assertTrue(lines.some(line => /cpSync\(/.test(line) && /node_modules/.test(line)), 'la copie écarte bien node_modules (sinon elle serait énorme)');
      assertTrue(lines.some(line => /symlinkSync\(/.test(line) && /node_modules/.test(line)), 'run-filet-test.js lie node_modules dans la copie');
    });
  });
}());
