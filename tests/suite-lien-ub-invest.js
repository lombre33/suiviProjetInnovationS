/**
 * Non-regression suite : le lien « UB Invest » vers la fiche d'un projet — 15/12/2026.
 *
 * Antoine : « quand je clique sur https://ubinvest.kstag.u-bordeaux.fr/#/project/form/139/21961/0 ça me ramène à …/#/home ; dans un onglet déjà ouvert d'UB Invest, ça fonctionne ».
 * La session est liée à l'onglet : le lien du widget vise donc toujours le MÊME onglet, nommé « ubinvest » (js/core/ub-link.js). Il vit dans le détail d'un dossier du Contrôle de gestion
 * (vue Structure), jamais dans une colonne de Grist (une colonne lien ouvre toujours un nouvel onglet).
 *
 * Règles générales (jamais seulement le cas 139 / 21961) :
 *   1. l'adresse est exactement celle d'Antoine : /#/project/form/<ID programme>/<ID projet>/0, faite de deux entiers strictement positifs, sinon pas de lien ;
 *   2. le lien n'a JAMAIS rel="noopener" ni noreferrer (le navigateur ne chercherait plus l'onglet nommé et en ouvrirait un par clic : essayé dans un vrai Chromium,
 *      tests/run-onglet-ub-invest.js) ; son onglet est « ubinvest » ; aucun gestionnaire de la page n'annule son clic ;
 *   3. les identifiants sont lus TELS QUE LE DERNIER ENVOI les donne (colonnes ID_programme et ID_projet de Import_Financements, que le script envoie et que le widget crée) : un envoi
 *      plus ancien (sans identifiants) ou une ligne d'un envoi remplacé ne donne aucun lien ; rien n'est deviné ;
 *   4. chaque dossier porte le lien de SA fiche, pas celle d'un autre ; un dossier sans identifiants n'en porte aucun (ni lien mort, ni message).
 */
(function () {
  'use strict';

  const K = () => window.__cgKit;
  const U = () => window.CoreUbLink;
  const L = () => window.ImportHistoriqueLogic;

  describe('Lien UB Invest — l\'adresse de la fiche et les identifiants (js/core/ub-link.js)', function () {
    it('l\'adresse d\'Antoine, à l\'identique : /#/project/form/139/21961/0', function () {
      assertEqual(U().projectUrl(139, 21961), 'https://ubinvest.kstag.u-bordeaux.fr/#/project/form/139/21961/0');
    });

    it('deux entiers strictement positifs, sinon aucune adresse (jamais « undefined », « 0 » ou « NaN » dans un lien)', function () {
      [[0, 21961], [139, 0], [null, 21961], [139, undefined], ['', ''], ['abc', 21961], [1.5, 21961], [-3, 21961], [139, NaN]].forEach(([program, project]) => {
        assertEqual(U().projectUrl(program, project), '', `${program} / ${project} ne donne pas d'adresse`);
      });
      assertEqual(U().projectUrl('139', ' 21961 '), 'https://ubinvest.kstag.u-bordeaux.fr/#/project/form/139/21961/0', 'un identifiant écrit en texte est lu pareil');
      assertEqual(U().projectUrl(139.0, 21961.0), 'https://ubinvest.kstag.u-bordeaux.fr/#/project/form/139/21961/0', 'un nombre décimal entier (colonne Numeric) aussi');
    });

    it('les identifiants d\'un dossier sont ceux de ses lignes ; la fiche la plus citée l\'emporte, les autres sont comptées', function () {
      const ub = U().fromLines([
        { ID_programme: 139, ID_projet: 21961 }, { ID_programme: 139, ID_projet: 21961 }, { ID_programme: 24, ID_projet: 30001 }
      ]);
      assertEqual(ub.programId, 139); assertEqual(ub.projectId, 21961); assertEqual(ub.others, 1);
      assertEqual(ub.url, 'https://ubinvest.kstag.u-bordeaux.fr/#/project/form/139/21961/0');
    });

    it('une ligne sans les deux identifiants (envoi plus ancien, Int vide = 0) ne donne rien ; aucun dossier sans identifiants n\'a de lien', function () {
      assertEqual(U().fromLines([]), null);
      assertEqual(U().fromLines(null), null);
      assertEqual(U().fromLines([{ ID_programme: 0, ID_projet: 0 }, { ID_programme: 139 }, { ID_projet: 21961 }, {}]), null, 'ni zéro, ni un seul des deux');
      const mixed = U().fromLines([{}, { ID_programme: 139, ID_projet: 21961 }]);
      assertEqual(mixed.projectId, 21961, 'les lignes sans identifiants sont ignorées, pas bloquantes');
      assertEqual(U().linkHtml(null, 'x'), ''); assertEqual(U().linkHtml({ url: '' }, 'x'), '');
    });

    it('le lien vise l\'onglet « ubinvest » et n\'a JAMAIS noopener ni noreferrer (sinon un nouvel onglet à chaque clic)', function () {
      const host = document.createElement('div');
      host.innerHTML = U().linkHtml(U().fromLines([{ ID_programme: 139, ID_projet: 21961 }]), 'cg-act cg-ublink');
      const a = host.querySelector('a');
      assertTrue(!!a, 'un lien');
      assertEqual(a.getAttribute('target'), 'ubinvest');
      assertEqual(a.getAttribute('href'), 'https://ubinvest.kstag.u-bordeaux.fr/#/project/form/139/21961/0');
      const rel = (a.getAttribute('rel') || '').split(/\s+/);
      assertFalse(rel.includes('noopener') || rel.includes('noreferrer'), 'rel = ' + rel.join(' '));
      assertEqual(a.getAttribute('data-ub-link'), '139/21961');
      assertEqual(a.textContent.trim(), 'UB Invest ↗', 'un bouton de trois mots au plus (docs/ui-guidelines.md)');
      assertTrue(a.getAttribute('title').includes('programme 139') && a.getAttribute('title').includes('projet 21961'), 'l\'infobulle dit les identifiants : l\'essai réel se vérifie d\'un coup d\'œil');
      assertTrue(/connecte-toi/.test(a.getAttribute('title')), 'l\'infobulle dit le premier clic : l\'accueil, puis reclique');
      assertEqual(window.CoreUbLink.TARGET, 'ubinvest');
    });

    it('la classe passée par la page est protégée (aucun HTML injecté par un nom de classe)', function () {
      const host = document.createElement('div');
      host.innerHTML = U().linkHtml(U().fromLines([{ ID_programme: 1, ID_projet: 2 }]), 'a" onmouseover="x');
      assertEqual(host.querySelectorAll('a').length, 1);
      assertFalse(host.querySelector('a').hasAttribute('onmouseover'));
    });
  });

  describe('Lien UB Invest — le script envoie les deux identifiants et le widget les crée (import)', function () {
    const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
    const HEADERS = ['Programme', 'Projet', 'Financeur', 'Financeurs du projet', 'N° OPE', 'Libellé opération', 'Ligne budgétaire', 'Date début', 'Date fin', 'Montant attribué', 'Part du projet',
      'Attribué 2022', 'Attribué 2023', 'Attribué 2024', 'Attribué 2025', 'Attribué 2026', 'Consommé AE', 'Consommé CP', 'Disponible AE', 'Disponible CP', 'Statuts', 'N° décision', 'Structure', 'Établissement'];
    const rowOf = (headers, ids) => headers.map(h => (h === 'N° OPE' ? 'OPE-2026-0001' : h === 'Projet' ? 'P' : h in ids ? ids[h] : /Date/.test(h) ? 45000 : /^(Montant|Part|Attribué|Consommé|Disponible)/.test(h) ? 10 : 'x'));
    const NOW = new Date(Date.UTC(2026, 12 - 1, 15, 12, 0, 0));
    const read = (extra, ids) => { const headers = HEADERS.concat(extra); return L().readExport([headers, rowOf(headers, ids || {})], NOW, () => UTC(2024, 1, 1)); };

    it('« ID programme » et « ID projet » sont lus en entiers et ne sont pas des colonnes inconnues', function () {
      const result = read(['ID programme', 'ID projet'], { 'ID programme': 139, 'ID projet': 21961 });
      assertEqual(result.records.length, 1); assertEqual(result.missing.length, 0);
      assertEqual(result.records[0].ID_programme, 139); assertEqual(result.records[0].ID_projet, 21961);
      assertEqual(result.unknown.length, 0, 'aucun avertissement « colonne inconnue » à chaque envoi');
    });

    it('un identifiant écrit en texte ou en décimal entier est lu ; un identifiant qui n\'en est pas un est dit, pas écrit', function () {
      const ok = read(['ID programme', 'ID projet'], { 'ID programme': '139', 'ID projet': 21961.0 });
      assertEqual(ok.records[0].ID_programme, 139); assertEqual(ok.records[0].ID_projet, 21961);
      const bad = read(['ID programme', 'ID projet'], { 'ID programme': 139, 'ID projet': 12.5 });
      assertEqual(bad.records.length, 0, 'une ligne à l\'identifiant douteux n\'est pas écrite telle quelle');
      assertEqual(bad.errorCount, 1);
    });

    it('un export sans les identifiants (script pas à jour) reste accepté : rien n\'est inventé, simplement pas de lien', function () {
      const result = read([]);
      assertEqual(result.missing.length, 0); assertEqual(result.records.length, 1);
      assertEqual(result.records[0].ID_projet, undefined); assertEqual(result.records[0].ID_programme, undefined);
    });

    it('le widget crée les deux colonnes de Import_Financements (entiers, libellés exacts de l\'envoi du script)', function () {
      const cols = new Map(L().SOURCE_COLUMNS.map(col => [col.id, col]));
      ['ID_programme', 'ID_projet'].forEach(id => assertTrue(cols.has(id), id + ' est créée'));
      assertEqual(cols.get('ID_programme').label, 'ID programme'); assertEqual(cols.get('ID_projet').label, 'ID projet');
      assertEqual(cols.get('ID_programme').type, 'Int'); assertEqual(cols.get('ID_projet').type, 'Int');
      assertEqual(window.CoreUbLink.PROGRAM_COLUMN, 'ID_programme'); assertEqual(window.CoreUbLink.PROJECT_COLUMN, 'ID_projet', 'le module lit les colonnes que l\'import crée');
    });
  });

  describe('Lien UB Invest — dans le détail d\'un dossier du Contrôle de gestion (vue Structure)', function () {
    const withIds = rows => rows.map(row => {
      const ids = { 'Projet Alpha': [139, 21961], 'Projet Gamma': [24, 30001] }[row.Projet];
      return ids ? Object.assign({}, row, { ID_programme: ids[0], ID_projet: ids[1] }) : row;   // Beta, Epsilon : aucun identifiant (envoi sans eux)
    });
    const expandAll = () => Array.from(K().byId('cg-stbl').querySelectorAll('tr.cg-main')).forEach(row => { if (row.getAttribute('aria-expanded') !== 'true') K().click(row.querySelector('.cg-chev') || row); });

    it('chaque dossier qui a ses identifiants porte le lien de SA fiche ; un dossier sans identifiants n\'en porte aucun', async function () {
      await K().loadPage({ Import_Financements: withIds(K().ROWS()) });
      K().toStructureOpen(); expandAll();
      const links = Array.from(K().byId('cg-stbl').querySelectorAll('a.cg-ublink'));
      const byIds = new Map(links.map(a => [a.getAttribute('data-ub-link'), a]));
      assertEqual(links.length, 2, `${links.length} liens : ${links.map(a => a.getAttribute('data-ub-link')).join(', ')}`);
      assertEqual(byIds.get('139/21961').getAttribute('href'), 'https://ubinvest.kstag.u-bordeaux.fr/#/project/form/139/21961/0');
      assertEqual(byIds.get('24/30001').getAttribute('href'), 'https://ubinvest.kstag.u-bordeaux.fr/#/project/form/24/30001/0');
      links.forEach(a => {
        assertEqual(a.getAttribute('target'), 'ubinvest');
        assertFalse(/noopener|noreferrer/.test(a.getAttribute('rel') || ''), 'rel = ' + a.getAttribute('rel'));
        const detail = a.closest('tr.cg-sd'), name = a.getAttribute('data-ub-link') === '139/21961' ? 'Projet Alpha' : 'Projet Gamma';
        const main = detail && K().byId('cg-stbl').querySelector(`tr.cg-main[data-cg-srow="${detail.getAttribute('data-cg-sd')}"]`);
        assertTrue(!!main && K().norm(main.textContent).includes(name), `le lien ${a.getAttribute('data-ub-link')} est dans le détail du dossier « ${name} »`);
        assertTrue(!!a.closest('.cg-impacts'), 'à côté des autres boutons du bandeau du dossier, pas dans une cellule de colonne');
      });
      K().unloadPage();
    });

    it('un envoi sans identifiants (script pas à jour) : aucun lien, aucun message d\'erreur', async function () {
      await K().loadPage({ Import_Financements: K().ROWS() });
      K().toStructureOpen(); expandAll();
      assertEqual(K().byId('cg-stbl').querySelectorAll('a.cg-ublink').length, 0);
      assertFalse(/undefined|NaN|\/0\/0/.test(K().byId('cg-stbl').innerHTML), 'aucune adresse fabriquée');
      K().unloadPage();
    });

    it('les identifiants sont ceux du DERNIER envoi : une ligne d\'un envoi plus ancien ne donne pas de lien', async function () {
      // L'envoi ancien porte la fiche 139/21961 ; le dernier envoi (valide) réécrit les mêmes lignes SANS identifiants : UB Invest = le dernier envoi, tel quel.
      const old = withIds(K().ROWS()).map(row => Object.assign({}, row, { Lot: '2026-11-30T09:00:00Z' }));
      const last = K().ROWS().map(row => Object.assign({}, row, { id: row.id + 100, Lot: '2026-12-10T09:00:00Z' }));
      const lots = [{ id: 1, Lot: '2026-11-30T09:00:00Z', Statut: 'Valide' }, { id: 2, Lot: '2026-12-10T09:00:00Z', Statut: 'Valide' }];
      await K().loadPage({ Import_Financements: old.concat(last), Import_Lots: lots });
      K().toStructureOpen(); expandAll();
      assertEqual(K().byId('cg-stbl').querySelectorAll('a.cg-ublink').length, 0, 'le dernier envoi n\'a pas d\'identifiants : pas de lien tiré de l\'ancien');
      K().unloadPage();
    });

    it('un clic sur le lien n\'est annulé par aucun gestionnaire de la page (le navigateur ouvre l\'onglet nommé)', async function () {
      await K().loadPage({ Import_Financements: withIds(K().ROWS()) });
      K().toStructureOpen(); expandAll();
      const a = K().byId('cg-stbl').querySelector('a.cg-ublink');
      assertTrue(!!a, 'un lien à cliquer');
      let seen = null;
      const guard = event => { seen = event.defaultPrevented; event.preventDefault(); };   // la dernière écoute (document) note l'état, puis empêche la vraie navigation du test
      document.addEventListener('click', guard);
      try { a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); } finally { document.removeEventListener('click', guard); }
      assertEqual(seen, false, 'un gestionnaire de la page a annulé le clic : le lien ne s\'ouvrirait pas');
      K().unloadPage();
    });
  });
})();
