/**
 * Non-regression suite : le lien « ↗ » vers le financement dans UB Invest — 15/12/2026.
 *
 * Antoine : « je clique sur https://ubinvest.kstag.u-bordeaux.fr/#/project/form/139/21961/0 et ça me ramène à …/#/home » puis, la fiche s'ouvrant, « une page qui refuse de charger » (console :
 * `this.projectFundsFormlistComponent is undefined`, `this.mainEstablishmentAc is undefined`). Cause lue dans le code du site : le formulaire du projet exige une clé `PROJECT_FROM` que seuls les
 * clics du site posent dans l'onglet ; un lien extérieur ne la pose jamais. La seule route faite pour les liens extérieurs est `#/projectfund/<ID financement>` (js/core/ub-link.js).
 *
 * Règles générales (jamais seulement le cas d'un identifiant) :
 *   1. l'adresse est `…/#/projectfund/<ID financement>`, faite d'un entier strictement positif, sinon pas de lien ; JAMAIS `…/#/project/form/…` (la fiche plante sans le contexte du site) ;
 *   2. le lien n'a JAMAIS rel="noopener" ni noreferrer (le navigateur ne chercherait plus l'onglet nommé et en ouvrirait un par clic : essayé dans un vrai Chromium,
 *      tests/run-onglet-ub-invest.js) ; son onglet est « ubinvest » ; aucun gestionnaire de la page n'annule son clic ;
 *   3. l'identifiant est lu TEL QUE LE DERNIER ENVOI le donne (colonne ID_financement de Import_Financements, que le script envoie et que le widget crée) : un envoi plus ancien (sans
 *      identifiant) ou une ligne d'un envoi remplacé ne donne aucun lien ; rien n'est deviné ;
 *   4. chaque ligne de financement porte le lien de SON financement, pas celui d'une autre ; une ligne sans identifiant n'en porte aucun (ni lien mort, ni message) ; le bandeau « Dans
 *      l'import » n'a plus de bouton « UB Invest ».
 */
(function () {
  'use strict';

  const K = () => window.__cgKit;
  const U = () => window.CoreUbLink;
  const L = () => window.ImportHistoriqueLogic;
  const FUND = id => `https://ubinvest.kstag.u-bordeaux.fr/#/projectfund/${id}`;

  describe('Lien UB Invest — l\'adresse du financement et l\'identifiant (js/core/ub-link.js)', function () {
    it('l\'adresse : /#/projectfund/<ID financement>, la route que le site prévoit pour les liens extérieurs', function () {
      assertEqual(U().fundUrl(12345), FUND(12345));
    });

    it('un entier strictement positif, sinon aucune adresse (jamais « undefined », « 0 » ou « NaN » dans un lien)', function () {
      [0, null, undefined, '', 'abc', 1.5, -3, NaN, '12abc'].forEach(value => assertEqual(U().fundUrl(value), '', `${String(value)} ne donne pas d'adresse`));
      assertEqual(U().fundUrl(' 987 '), FUND(987), 'un identifiant écrit en texte est lu pareil');
      assertEqual(U().fundUrl(987.0), FUND(987), 'un nombre décimal entier (colonne Numeric) aussi');
      assertEqual(U().fundLinkHtml(0, 'x'), ''); assertEqual(U().fundLinkHtml(null, 'x'), '');
    });

    it('jamais l\'adresse de la fiche du projet : elle plante sans le contexte que posent les clics du site', function () {
      assertEqual(typeof U().projectUrl, 'undefined', 'plus de fonction qui fabrique /#/project/form/…');
      assertFalse(/project\/form/.test(U().fundUrl(1) + U().fundLinkHtml(1, 'x')), 'aucune adresse de fiche dans le lien');
    });

    it('le lien vise l\'onglet « ubinvest » et n\'a JAMAIS noopener ni noreferrer (sinon un nouvel onglet à chaque clic)', function () {
      const host = document.createElement('div');
      host.innerHTML = U().fundLinkHtml(4321, 'cg-ubfund');
      const a = host.querySelector('a');
      assertTrue(!!a, 'un lien');
      assertEqual(a.getAttribute('target'), 'ubinvest');
      assertEqual(a.getAttribute('href'), FUND(4321));
      const rel = (a.getAttribute('rel') || '').split(/\s+/);
      assertFalse(rel.includes('noopener') || rel.includes('noreferrer'), 'rel = ' + rel.join(' '));
      assertEqual(a.getAttribute('data-ub-fund'), '4321');
      assertEqual(a.textContent.trim(), '↗', 'une flèche seule : une ligne de tableau n\'a pas la place d\'un mot de plus');
      assertTrue(/Ouvrir ce financement dans UB Invest/.test(a.getAttribute('aria-label')), 'le nom accessible dit où la flèche mène');
      assertTrue(a.getAttribute('title').includes('n° 4321'), 'l\'infobulle dit le numéro du financement : l\'essai réel se vérifie d\'un coup d\'œil');
      assertEqual(window.CoreUbLink.TARGET, 'ubinvest');
    });

    it('la classe passée par la page est protégée (aucun HTML injecté par un nom de classe)', function () {
      const host = document.createElement('div');
      host.innerHTML = U().fundLinkHtml(2, 'a" onmouseover="x');
      assertEqual(host.querySelectorAll('a').length, 1);
      assertFalse(host.querySelector('a').hasAttribute('onmouseover'));
    });
  });

  describe('Lien UB Invest — le script envoie « ID financement » et le widget crée la colonne (import)', function () {
    const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
    const HEADERS = ['Programme', 'Projet', 'Financeur', 'Financeurs du projet', 'N° OPE', 'Libellé opération', 'Ligne budgétaire', 'Date début', 'Date fin', 'Montant attribué', 'Part du projet',
      'Attribué 2022', 'Attribué 2023', 'Attribué 2024', 'Attribué 2025', 'Attribué 2026', 'Consommé AE', 'Consommé CP', 'Disponible AE', 'Disponible CP', 'Statuts', 'N° décision', 'Structure', 'Établissement'];
    const rowOf = (headers, ids) => headers.map(h => (h === 'N° OPE' ? 'OPE-2026-0001' : h === 'Projet' ? 'P' : h in ids ? ids[h] : /Date/.test(h) ? 45000 : /^(Montant|Part|Attribué|Consommé|Disponible)/.test(h) ? 10 : 'x'));
    const NOW = new Date(Date.UTC(2026, 12 - 1, 15, 12, 0, 0));
    const read = (extra, ids) => { const headers = HEADERS.concat(extra); return L().readExport([headers, rowOf(headers, ids || {})], NOW, () => UTC(2024, 1, 1)); };

    it('« ID financement » est lu en entier et n\'est pas une colonne inconnue', function () {
      const result = read(['ID financement'], { 'ID financement': 7788 });
      assertEqual(result.records.length, 1); assertEqual(result.missing.length, 0);
      assertEqual(result.records[0].ID_financement, 7788);
      assertEqual(result.unknown.length, 0, 'aucun avertissement « colonne inconnue » à chaque envoi');
    });

    it('un identifiant écrit en texte ou en décimal entier est lu ; un identifiant qui n\'en est pas un est dit, pas écrit', function () {
      assertEqual(read(['ID financement'], { 'ID financement': '7788' }).records[0].ID_financement, 7788);
      assertEqual(read(['ID financement'], { 'ID financement': 7788.0 }).records[0].ID_financement, 7788);
      const bad = read(['ID financement'], { 'ID financement': 12.5 });
      assertEqual(bad.records.length, 0, 'une ligne à l\'identifiant douteux n\'est pas écrite telle quelle');
      assertEqual(bad.errorCount, 1);
    });

    it('les identifiants du projet restent lus aussi (« ID programme », « ID projet »)', function () {
      const result = read(['ID programme', 'ID projet', 'ID financement'], { 'ID programme': 139, 'ID projet': 21961, 'ID financement': 5 });
      assertEqual(result.records[0].ID_programme, 139); assertEqual(result.records[0].ID_projet, 21961); assertEqual(result.records[0].ID_financement, 5);
      assertEqual(result.unknown.length, 0);
    });

    it('un export sans l\'identifiant (script pas à jour) reste accepté : rien n\'est inventé, simplement pas de lien', function () {
      const result = read([]);
      assertEqual(result.missing.length, 0); assertEqual(result.records.length, 1);
      assertEqual(result.records[0].ID_financement, undefined);
    });

    it('le widget crée la colonne de Import_Financements (entier, libellé exact de l\'envoi du script)', function () {
      const cols = new Map(L().SOURCE_COLUMNS.map(col => [col.id, col]));
      assertTrue(cols.has('ID_financement'), 'ID_financement est créée');
      assertEqual(cols.get('ID_financement').label, 'ID financement');
      assertEqual(cols.get('ID_financement').type, 'Int');
      assertEqual(window.CoreUbLink.FUND_COLUMN, 'ID_financement', 'le module lit la colonne que l\'import crée');
      ['ID_programme', 'ID_projet'].forEach(id => assertTrue(cols.has(id), id + ' reste créée'));
    });
  });

  describe('Lien UB Invest — au bout de chaque ligne de financement du Contrôle de gestion (vue Structure)', function () {
    // Chaque ligne de l'envoi porte son propre financement (1000 + son id) ; « Projet Beta » n'en porte aucun (envoi sans identifiant pour cette ligne).
    const withIds = rows => rows.map(row => (row.Projet === 'Projet Beta' ? row : Object.assign({}, row, { ID_financement: 1000 + row.id })));
    const expandAll = () => Array.from(K().byId('cg-stbl').querySelectorAll('tr.cg-main')).forEach(row => { if (row.getAttribute('aria-expanded') !== 'true') K().click(row.querySelector('.cg-chev') || row); });
    const detailRows = name => {
      const main = Array.from(K().byId('cg-stbl').querySelectorAll('tr.cg-main')).find(row => K().norm(row.textContent).includes(name));
      return main ? Array.from(K().byId('cg-stbl').querySelectorAll(`tr.cg-sd[data-cg-sd="${main.getAttribute('data-cg-srow')}"]`)) : [];
    };
    const linksOf = name => detailRows(name).flatMap(row => Array.from(row.querySelectorAll('a.cg-ubfund')));

    it('chaque ligne qui a son identifiant porte le lien de SON financement ; une ligne sans identifiant n\'en porte aucun', async function () {
      await K().loadPage({ Import_Financements: withIds(K().ROWS()) });
      K().toStructureOpen(); expandAll();
      const alpha = linksOf('Projet Alpha'), gamma = linksOf('Projet Gamma');
      assertTrue(alpha.length >= 2, `Projet Alpha porte plusieurs financements : ${alpha.length} lien(s)`);
      assertTrue(gamma.length >= 2, `Projet Gamma : ${gamma.length} lien(s)`);
      assertEqual(linksOf('Projet Beta').length, 0, 'aucun identifiant envoyé : aucun lien, aucun message');
      const known = new Set(withIds(K().ROWS()).map(row => row.ID_financement).filter(Boolean));
      const ids = alpha.concat(gamma).map(a => Number(a.getAttribute('data-ub-fund')));
      ids.forEach(id => assertTrue(known.has(id), `le lien ${id} est celui d'une ligne de l'envoi`));
      assertEqual(new Set(ids).size, ids.length, 'une ligne = un financement : deux lignes ne partagent pas le même lien');
      assertTrue(ids.includes(1001) && ids.includes(1005), `les lignes 1 et 5 (Alpha, Gamma) portent leur propre numéro : ${ids.join(', ')}`);
      alpha.concat(gamma).forEach(a => {
        assertEqual(a.getAttribute('href'), FUND(a.getAttribute('data-ub-fund')));
        assertEqual(a.getAttribute('target'), 'ubinvest');
        assertFalse(/noopener|noreferrer/.test(a.getAttribute('rel') || ''), 'rel = ' + a.getAttribute('rel'));
        assertTrue(!!a.closest('tr.cg-sd td.cg-rc.is-sub'), 'dans la cellule du financement d\'UB Invest, à droite de la ligne (jamais dans le bandeau ni dans une colonne de Grist)');
      });
      K().unloadPage();
    });

    it('le bandeau « Dans l\'import » d\'un dossier n\'a plus de bouton « UB Invest » : un lien, une ligne', async function () {
      await K().loadPage({ Import_Financements: withIds(K().ROWS()) });
      K().toStructureOpen(); expandAll();
      const html = K().byId('cg-stbl').innerHTML;
      assertFalse(/cg-ublink|UB Invest ↗/.test(html), 'plus de bouton « UB Invest ↗ » dans les bandeaux');
      assertFalse(/project\/form/.test(html), 'aucune adresse de fiche de projet dans la page');
      Array.from(K().byId('cg-stbl').querySelectorAll('a[target="ubinvest"]')).forEach(a => assertTrue(/\/#\/projectfund\/\d+$/.test(a.getAttribute('href')), a.getAttribute('href')));
      K().unloadPage();
    });

    it('un envoi sans identifiants (script pas à jour) : aucun lien, aucun message d\'erreur', async function () {
      await K().loadPage({ Import_Financements: K().ROWS() });
      K().toStructureOpen(); expandAll();
      assertEqual(K().byId('cg-stbl').querySelectorAll('a.cg-ubfund').length, 0);
      assertFalse(/undefined|NaN|projectfund\/0/.test(K().byId('cg-stbl').innerHTML), 'aucune adresse fabriquée');
      K().unloadPage();
    });

    it('les identifiants sont ceux du DERNIER envoi : une ligne d\'un envoi plus ancien ne donne pas de lien', async function () {
      // L'envoi ancien porte les financements ; le dernier envoi (valide) réécrit les mêmes lignes SANS identifiants : UB Invest = le dernier envoi, tel quel.
      const old = withIds(K().ROWS()).map(row => Object.assign({}, row, { Lot: '2026-11-30T09:00:00Z' }));
      const last = K().ROWS().map(row => Object.assign({}, row, { id: row.id + 100, Lot: '2026-12-10T09:00:00Z' }));
      const lots = [{ id: 1, Lot: '2026-11-30T09:00:00Z', Statut: 'Valide' }, { id: 2, Lot: '2026-12-10T09:00:00Z', Statut: 'Valide' }];
      await K().loadPage({ Import_Financements: old.concat(last), Import_Lots: lots });
      K().toStructureOpen(); expandAll();
      assertEqual(K().byId('cg-stbl').querySelectorAll('a.cg-ubfund').length, 0, 'le dernier envoi n\'a pas d\'identifiants : pas de lien tiré de l\'ancien');
      K().unloadPage();
    });

    it('un clic sur le lien n\'est annulé par aucun gestionnaire de la page (le navigateur ouvre l\'onglet nommé)', async function () {
      await K().loadPage({ Import_Financements: withIds(K().ROWS()) });
      K().toStructureOpen(); expandAll();
      const a = K().byId('cg-stbl').querySelector('a.cg-ubfund');
      assertTrue(!!a, 'un lien à cliquer');
      let seen = null;
      const guard = event => { seen = event.defaultPrevented; event.preventDefault(); };   // la dernière écoute (document) note l'état, puis empêche la vraie navigation du test
      document.addEventListener('click', guard);
      try { a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); } finally { document.removeEventListener('click', guard); }
      assertEqual(seen, false, 'un gestionnaire de la page a annulé le clic : le lien ne s\'ouvrirait pas');
      K().unloadPage();
    });

    // Mise en page : les vraies feuilles du widget et la vraie police (Manrope), dans un conteneur de largeur connue (comme tests/suite-controle-gestion.js). PC portable, 1 000 px (docs/ui-guidelines.md §13) :
    // la flèche ne passe jamais seule à la ligne et le statut (« En cours ») ne se coupe pas en deux mots sur deux lignes à côté d'elle.
    async function visibly(fn, width) {
      const host = K().byId('app-dom'), before = host.getAttribute('style');
      const style = document.createElement('style');
      style.textContent = (await Promise.all(['../css/fonts.css', '../style.css', '../kanban.css', '../css/controle-gestion.css'].map(async url => (await fetch(url, { cache: 'no-store' })).text()))).join('\n');
      document.head.appendChild(style);
      await Promise.all([500, 600, 700, 800].map(weight => document.fonts.load(`${weight} 13px Manrope`)));
      await document.fonts.ready;
      if (!document.fonts.check('700 13px Manrope')) { style.remove(); throw new Error('police Manrope introuvable : la mesure de mise en page serait faussée'); }
      host.style.cssText = `display:block;position:absolute;left:0;top:0;width:${width}px`;
      try { await fn(); } finally { if (before == null) host.removeAttribute('style'); else host.setAttribute('style', before); style.remove(); }
    }

    it('sur PC portable (1 000 px d\'écran), la flèche reste sur la ligne de son texte et le statut ne se coupe pas en deux lignes', async function () {
      await K().loadPage({ Import_Financements: withIds(K().ROWS()).map(row => Object.assign({}, row, { Statuts: 'En cours' })) });
      K().toStructureOpen(); expandAll();
      await visibly(async () => {
        const arrows = Array.from(K().byId('cg-stbl').querySelectorAll('a.cg-ubfund'));
        assertTrue(arrows.length >= 4, `des flèches à mesurer : ${arrows.length}`);
        arrows.forEach(a => {
          assertEqual(a.getClientRects().length, 1, 'la flèche tient en un morceau');
          const cell = a.closest('td'), first = document.createRange();
          first.selectNodeContents(cell.firstChild);
          const textTop = first.getClientRects()[0].top;
          assertTrue(Math.abs(a.getBoundingClientRect().top - textTop) <= 6, `la flèche est sur la première ligne du texte (écart ${Math.round(a.getBoundingClientRect().top - textTop)} px) : ${K().norm(cell.textContent)}`);
        });
        const statuses = Array.from(K().byId('cg-stbl').querySelectorAll('small.cg-lstat'));
        assertTrue(statuses.length >= 4, `des statuts à mesurer : ${statuses.length}`);
        statuses.forEach(small => assertEqual(small.getClientRects().length, 1, `le statut « ${small.textContent} » reste sur une seule ligne`));
      }, 800);   // 800 px = la place réellement donnée au tableau sur un écran de 1 000 px (marges et colonne de gauche déduites) ; à 1 000 px de conteneur, le défaut ne se voit pas
      K().unloadPage();
    });

    it('un clic sur le lien ne replie pas le dossier et n\'ouvre rien d\'autre', async function () {
      await K().loadPage({ Import_Financements: withIds(K().ROWS()) });
      K().toStructureOpen(); expandAll();
      const a = K().byId('cg-stbl').querySelector('a.cg-ubfund');
      const before = K().byId('cg-stbl').querySelectorAll('tr.cg-sd').length;
      const windows = () => document.querySelectorAll('.cg-modal, [role="dialog"]:not([hidden])').length;   // comptées avant/après : une fenêtre laissée ouverte par un autre test de la suite complète ne doit pas fausser celui-ci
      const windowsBefore = windows();
      const guard = event => event.preventDefault();
      document.addEventListener('click', guard);
      try { a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); } finally { document.removeEventListener('click', guard); }
      assertEqual(K().byId('cg-stbl').querySelectorAll('tr.cg-sd').length, before, 'les dossiers restent dépliés');
      assertEqual(windows(), windowsBefore, 'aucune fenêtre ouverte par le clic');
      K().unloadPage();
    });
  });
})();
