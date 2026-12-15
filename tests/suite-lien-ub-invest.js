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
 *   4. chaque ligne de financement porte le lien de SON financement, pas celui d'une autre ; une ligne sans identifiant n'en porte aucun (ni lien mort, ni message) ;
 *   5. LA FICHE DU PROJET, sans l'équipe d'UB Invest (Antoine : « il faudra trouver une solution en autonomie » ; essai d'Antoine : la clé posée dans l'onglet, la fiche s'affiche) :
 *      le bandeau « Dans l'import » d'un dossier porte « Fiche UB Invest ↗ » (`#/project/form/<programme>/<projet>/0`, même onglet nommé, jamais noopener) seulement quand l'envoi
 *      donne les DEUX identifiants ; son « ? » ouvre une fenêtre (une seule à la fois, un clic ailleurs et Échap la ferment) qui donne le favori à glisser dans la barre de favoris ;
 *   6. le favori (`BOOKMARKLET`) : hors du site d'UB Invest il le dit et ne pose rien ; sur le site il pose `PROJECT_FROM` = `{"from":"home"}`, recharge une fiche déjà bloquée, sinon
 *      affiche un message vert 3 secondes ; il tient dans une adresse « javascript: » (une ligne, ASCII). Un clic sur ce favori DANS le widget ne fait rien. Le vrai navigateur :
 *      tests/run-onglet-ub-invest.js.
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

    it('le lien d\'un financement ne devient jamais l\'adresse de la fiche (la fiche, elle, passe par son bouton et le favori)', function () {
      assertFalse(/project\/form/.test(U().fundUrl(1) + U().fundLinkHtml(1, 'x')), 'aucune adresse de fiche dans le lien d\'un financement');
    });

    it('la fiche : /#/project/form/<ID programme>/<ID projet>/0, seulement avec les DEUX identifiants (entiers strictement positifs)', function () {
      assertEqual(U().projectUrl(139, 21961), 'https://ubinvest.kstag.u-bordeaux.fr/#/project/form/139/21961/0');
      assertEqual(U().projectUrl('139', ' 21961 '), 'https://ubinvest.kstag.u-bordeaux.fr/#/project/form/139/21961/0', 'écrits en texte : lus pareil');
      [[0, 5], [5, 0], [null, 5], [5, undefined], ['', 5], [1.5, 5], [-1, 5], [NaN, 5]].forEach(pair => assertEqual(U().projectUrl(pair[0], pair[1]), '', `${String(pair)} ne donne pas d'adresse`));
      assertEqual(U().projectLinkHtml(null, 'x'), ''); assertEqual(U().projectLinkHtml({ url: '' }, 'x'), '');
    });

    it('les identifiants d\'un dossier : la fiche la plus citée par ses lignes, rien quand aucune ligne ne porte les deux', function () {
      assertEqual(U().fromLines([]), null); assertEqual(U().fromLines(null), null);
      assertEqual(U().fromLines([{ ID_programme: 139 }, { ID_projet: 5 }]), null, 'un seul des deux identifiants : rien n\'est deviné');
      const one = U().fromLines([{ ID_programme: 139, ID_projet: 21961 }, { ID_programme: 139, ID_projet: 21961 }]);
      assertEqual(one.programId, 139); assertEqual(one.projectId, 21961); assertEqual(one.others, 0);
      const two = U().fromLines([{ ID_programme: 139, ID_projet: 7 }, { ID_programme: 139, ID_projet: 8 }, { ID_programme: 139, ID_projet: 8 }]);
      assertEqual(two.projectId, 8, 'la plus citée'); assertEqual(two.others, 1);
      assertTrue(/2 fiches d'UB Invest portent ce nom/.test(U().projectTitleOf(two)), 'l\'infobulle le dit');
    });

    it('le bouton de la fiche vise l\'onglet « ubinvest », jamais noopener, et dit où il mène', function () {
      const host = document.createElement('div');
      host.innerHTML = U().projectLinkHtml(U().fromLines([{ ID_programme: 139, ID_projet: 21961 }]), 'cg-act cg-ublink');
      const a = host.querySelector('a');
      assertEqual(a.getAttribute('href'), 'https://ubinvest.kstag.u-bordeaux.fr/#/project/form/139/21961/0');
      assertEqual(a.getAttribute('target'), 'ubinvest');
      assertFalse(/noopener|noreferrer/.test(a.getAttribute('rel') || ''), 'rel = ' + a.getAttribute('rel'));
      assertEqual(a.textContent.trim(), 'Fiche UB Invest ↗');
      assertEqual(a.getAttribute('data-ub-project'), '139/21961');
      assertTrue(/programme 139, projet 21961/.test(a.getAttribute('title')), 'l\'infobulle donne les deux numéros');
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

  describe('Lien UB Invest — le favori qui pose la clé de la fiche (js/core/ub-link.js, BOOKMARKLET)', function () {
    // Le favori s'exécute dans l'onglet UB Invest : on le rejoue ici avec un `location`, un `sessionStorage`, un `document`, un `alert` et un `setTimeout` factices.
    function run(options) {
      const o = Object.assign({ host: 'ubinvest.kstag.u-bordeaux.fr', hash: '#/home', failStore: false }, options);
      const store = {}, calls = { alert: [], reload: 0, timers: [], appended: [] };
      const toast = { style: {}, textContent: '', removed: false, remove() { this.removed = true; } };
      const doc = { createElement: () => toast, body: { appendChild: el => calls.appended.push(el) } };
      const location = { hostname: o.host, hash: o.hash, reload: () => { calls.reload += 1; } };
      const session = { setItem: (key, value) => { if (o.failStore) throw new Error('quota'); store[key] = value; } };
      new Function('location', 'sessionStorage', 'document', 'alert', 'setTimeout', U().BOOKMARKLET)(location, session, doc, text => calls.alert.push(text), (fn, ms) => calls.timers.push({ fn, ms }));
      return { store, calls, toast };
    }

    it('sur UB Invest, accueil : pose PROJECT_FROM = {"from":"home"}, dit « prêt » en vert 3 secondes, ne recharge pas', function () {
      const r = run({ hash: '#/home' });
      assertEqual(Object.keys(r.store).join(), 'PROJECT_FROM'); assertEqual(JSON.parse(r.store.PROJECT_FROM).from, 'home');
      assertEqual(r.calls.reload, 0); assertEqual(r.calls.alert.length, 0);
      assertEqual(r.calls.appended.length, 1); assertTrue(/Fiches UB Invest pr.tes pour cet onglet/.test(r.toast.textContent), r.toast.textContent);
      assertTrue(/#1a7f37/.test(r.toast.style.cssText), 'vert : « validé » (code couleur du widget)');
      assertEqual(r.calls.timers.length, 1); assertEqual(r.calls.timers[0].ms, 3000);
      r.calls.timers[0].fn(); assertTrue(r.toast.removed, 'le message se retire');
    });

    it('sur une fiche bloquée faute de clé : pose la clé et recharge la page (sans message qui disparaîtrait avec elle)', function () {
      const r = run({ hash: '#/project/form/139/21961/0' });
      assertEqual(JSON.parse(r.store.PROJECT_FROM).from, 'home'); assertEqual(r.calls.reload, 1);
      assertEqual(r.calls.appended.length, 0, 'pas de message : la page se recharge');
    });

    it('ailleurs que sur le site d\'UB Invest : dit de le cliquer dans l\'onglet UB Invest, ne pose rien, ne recharge rien', function () {
      ['docs.getgrist.com', 'ubinvest.kstag.u-bordeaux.fr.autre.example', 'example.org'].forEach(host => {
        const r = run({ host });
        assertEqual(Object.keys(r.store).length, 0, host + ' : aucune clé posée');
        assertEqual(r.calls.reload, 0); assertEqual(r.calls.appended.length, 0);
        assertTrue(r.calls.alert.length === 1 && /onglet UB Invest/.test(r.calls.alert[0]), host + ' : ' + r.calls.alert.join('|'));
      });
    });

    it('un navigateur qui refuse d\'écrire dans l\'onglet : un message, pas de rechargement ni de « prêt » mensonger', function () {
      const r = run({ failStore: true, hash: '#/project/form/1/2/0' });
      assertEqual(r.calls.alert.length, 1); assertEqual(r.calls.reload, 0); assertEqual(r.calls.appended.length, 0);
    });

    it('il tient dans une adresse « javascript: » : une ligne, ASCII, sans guillemet double ni chevron non protégés dans le lien du widget', function () {
      assertTrue(U().BOOKMARKLET_URL.startsWith('javascript:'));
      assertFalse(/[\r\n\t]/.test(U().BOOKMARKLET_URL), 'une seule ligne');
      assertFalse(/[^\x20-\x7e]/.test(U().BOOKMARKLET_URL), 'ASCII seulement (les accents sont écrits en \\u…)');
      const host = document.createElement('div');
      host.innerHTML = U().bookmarkHtml('cg-ubmark');
      assertEqual(host.querySelector('a').getAttribute('href'), U().BOOKMARKLET_URL, 'le lien porte exactement le favori (rien de cassé par les guillemets)');
      assertEqual(host.querySelectorAll('a').length, 1);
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
    // Les deux fiches : Alpha et Gamma portent leurs identifiants de programme et de projet ; Beta, rien.
    const FICHES = { 'Projet Alpha': 21001, 'Projet Gamma': 21003 };
    const withIds = rows => rows.map(row => (row.Projet === 'Projet Beta' ? row : Object.assign({}, row, { ID_financement: 1000 + row.id, ID_programme: 139, ID_projet: FICHES[row.Projet] || 21999 })));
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

    const bandOf = name => {
      const main = Array.from(K().byId('cg-stbl').querySelectorAll('tr.cg-main')).find(row => K().norm(row.textContent).includes(name));
      const rows = main ? Array.from(K().byId('cg-stbl').querySelectorAll(`tr.cg-sd[data-cg-sd="${main.getAttribute('data-cg-srow')}"]`)) : [];   // un dossier = plusieurs lignes ; le bandeau est dans l'une d'elles
      return rows.map(row => row.querySelector('.cg-band')).find(Boolean) || null;
    };
    const escape = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    it('le bandeau « Dans l\'import » d\'un dossier porte « Fiche UB Invest ↗ » quand l\'envoi donne les deux identifiants, et rien sinon', async function () {
      await K().loadPage({ Import_Financements: withIds(K().ROWS()) });
      K().toStructureOpen(); expandAll();
      const alpha = bandOf('Projet Alpha'), beta = bandOf('Projet Beta');
      assertTrue(!!alpha && !!beta, 'les bandeaux de deux dossiers');
      const a = alpha.querySelector('a.cg-ublink');
      assertTrue(!!a, 'Projet Alpha porte le bouton de sa fiche');
      assertEqual(a.getAttribute('href'), 'https://ubinvest.kstag.u-bordeaux.fr/#/project/form/139/21001/0');
      assertEqual(a.getAttribute('target'), 'ubinvest');
      assertFalse(/noopener|noreferrer/.test(a.getAttribute('rel') || ''), 'rel = ' + a.getAttribute('rel'));
      assertTrue(!!a.closest('.cg-impacts'), 'à droite du bandeau, avec les autres boutons');
      assertEqual(beta.querySelectorAll('a.cg-ublink, .cg-ubhelp').length, 0, 'Beta n\'a aucun identifiant : ni bouton, ni « ? »');
      assertEqual(alpha.querySelectorAll('a.cg-ublink').length, 1, 'un seul bouton de fiche par dossier');
      K().unloadPage();
    });

    it('les liens de la page sont de deux sortes seulement : un financement (/#/projectfund/n) et une fiche (/#/project/form/p/q/0)', async function () {
      await K().loadPage({ Import_Financements: withIds(K().ROWS()) });
      K().toStructureOpen(); expandAll();
      const links = Array.from(K().byId('cg-stbl').querySelectorAll('a[target="ubinvest"]'));
      assertTrue(links.length >= 4, 'des liens à vérifier : ' + links.length);
      links.forEach(a => {
        const fund = a.classList.contains('cg-ubfund');
        assertTrue(fund ? /\/#\/projectfund\/\d+$/.test(a.getAttribute('href')) : /\/#\/project\/form\/\d+\/\d+\/0$/.test(a.getAttribute('href')), a.getAttribute('href'));
      });
      K().unloadPage();
    });

    it('le « ? » ouvre la fenêtre du favori (une seule à la fois) ; un clic ailleurs et Échap la ferment ; le favori y est à glisser', async function () {
      await K().loadPage({ Import_Financements: withIds(K().ROWS()) });
      K().toStructureOpen(); expandAll();
      const help = bandOf('Projet Alpha').querySelector('.cg-ubhelp');
      assertTrue(!!help, 'le « ? » du dossier');
      assertEqual(help.getAttribute('aria-haspopup'), 'dialog'); assertEqual(help.getAttribute('aria-expanded'), 'false');
      const pop = () => help.nextElementSibling;
      assertTrue(pop().hidden, 'fermée au départ');
      K().click(help);
      assertFalse(pop().hidden, 'ouverte'); assertEqual(help.getAttribute('aria-expanded'), 'true');
      const mark = pop().querySelector('a[data-ub-bookmark]');
      assertTrue(!!mark, 'le favori est dans la fenêtre');
      assertEqual(mark.getAttribute('href'), U().BOOKMARKLET_URL, 'c\'est le favori du module, tel quel');
      assertEqual(mark.getAttribute('draggable'), 'true');
      K().click(pop().querySelector('.cg-shp-t')); assertFalse(pop().hidden, 'un clic DANS la fenêtre ne la ferme pas (on y glisse le favori)');
      document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      assertTrue(pop().hidden, 'un clic ailleurs la ferme'); assertEqual(help.getAttribute('aria-expanded'), 'false');
      K().click(help); assertFalse(pop().hidden); escape();
      assertTrue(pop().hidden, 'Échap la ferme'); assertEqual(help.getAttribute('aria-expanded'), 'false');
      K().unloadPage();
    });

    it('un clic sur le favori DANS le widget ne fait rien (rien ne navigue) et le dit', async function () {
      await K().loadPage({ Import_Financements: withIds(K().ROWS()) });
      K().toStructureOpen(); expandAll();
      const help = bandOf('Projet Alpha').querySelector('.cg-ubhelp');
      K().click(help);
      const pop = help.nextElementSibling, mark = pop.querySelector('a[data-ub-bookmark]'), hint = pop.querySelector('[data-ub-hint]');
      assertTrue(hint.hidden, 'l\'explication n\'est pas affichée avant le clic');
      let prevented = null;
      const guard = event => { prevented = event.defaultPrevented; event.preventDefault(); };
      document.addEventListener('click', guard);
      try { mark.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); } finally { document.removeEventListener('click', guard); }
      assertEqual(prevented, true, 'la page a arrêté la navigation « javascript: » (qui s\'exécuterait dans le widget)');
      assertFalse(hint.hidden, 'et dit de glisser le favori dans la barre');
      assertFalse(pop.hidden, 'sans fermer la fenêtre');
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

    it('sur PC portable, le bandeau garde ses boutons (fiche + « ? ») dans sa largeur et la fenêtre du favori reste dans la page', async function () {
      await K().loadPage({ Import_Financements: withIds(K().ROWS()) });
      K().toStructureOpen(); expandAll();
      await visibly(async () => {
        const bars = Array.from(K().byId('cg-stbl').querySelectorAll('.cg-band .cg-impbar')).filter(bar => bar.querySelector('.cg-ubhelp'));
        assertTrue(bars.length >= 2, 'des bandeaux à mesurer : ' + bars.length);
        bars.forEach(bar => {
          assertTrue(bar.scrollWidth <= bar.clientWidth + 1, `le bandeau déborde : ${bar.scrollWidth} px pour ${bar.clientWidth} px`);
          const box = bar.getBoundingClientRect();
          ['a.cg-ublink', '.cg-ubhelp'].forEach(selector => {
            const r = bar.querySelector(selector).getBoundingClientRect();
            assertTrue(r.left >= box.left - 1 && r.right <= box.right + 1, `${selector} sort du bandeau (${Math.round(r.left)}–${Math.round(r.right)} pour ${Math.round(box.left)}–${Math.round(box.right)})`);
          });
          const ubLinkRects = bar.querySelector('a.cg-ublink').getClientRects().length;
          assertEqual(ubLinkRects, 1, '« Fiche UB Invest ↗ » tient sur une ligne');
        });
        const help = bars[0].querySelector('.cg-ubhelp');
        K().click(help);
        const pop = help.nextElementSibling, r = pop.getBoundingClientRect(), band = help.closest('.cg-band').getBoundingClientRect(), table = K().byId('cg-stbl').getBoundingClientRect();
        assertFalse(pop.hidden, 'la fenêtre est ouverte');
        // Comparée au bandeau et au tableau (le tableau de la page de test peut dépasser la largeur donnée : ce n'est pas l'objet ici).
        assertTrue(r.right <= band.right + 8 && r.left >= table.left - 1, `la fenêtre sort du bandeau (${Math.round(r.left)}–${Math.round(r.right)} pour ${Math.round(table.left)}–${Math.round(band.right)})`);
        assertTrue(r.width <= 345, `la fenêtre garde sa largeur de 340 px : ${Math.round(r.width)}`);
        const mark = pop.querySelector('a[data-ub-bookmark]').getBoundingClientRect();
        assertTrue(mark.height < 40, `le favori à glisser est un bouton, pas une colonne : ${Math.round(mark.height)} px de haut`);
        K().click(help);
      }, 800);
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
