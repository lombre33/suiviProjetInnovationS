/**
 * Non-regression suite : type des lignes OPE (RH / Projet / Reversement) — icône partout, page « OPE » (07/12/2026, point 6.2).
 *
 * Antoine : « il faut qu'on tag les OPE RH / projet / reversement et que ça apparaisse plus clairement, avec une icône à côté de leur nom ; je pourrais remplir la colonne à la main
 * mais preneur d'un outil qui m'aide, un nouvel onglet pour gérer les OPE » (maquette interactive validée : « c'est top ! juste me rajouter 2 colonnes date début / fin »).
 * La colonne existe : `Lignes_OPE.Type_ligne_OPE`. Quatre morceaux :
 *  - js/core/ope-type.js : l'icône (ou rien quand la ligne n'a pas de type), retrouvée par identifiant ou par N° OPE ;
 *  - js/pages/ope-types-logic.js : le type deviné, le motif, les dates (début = instance, fin = `Date_fin_OPE` ; jamais `Date_limite_financement`) ;
 *  - js/pages/page-ope.js : la page (filtres, cases, « Valider », annulation, filtres retenus par utilisateur) ;
 *  - l'icône branchée là où un N° OPE s'affiche (Dashboard, contrôle de gestion, installation des fonds, fiche projet).
 * Données fictives.
 */
(function () {
  'use strict';

  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const T = () => window.OpeType;
  const L = () => window.OpeTypesLogic;
  const P = () => window.OpePage;
  const byId = id => document.getElementById(id);
  const click = el => fireMouse(el, 'click');
  const norm = text => String(text).replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();
  const columnar = rows => {
    const columns = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(key => key !== 'id')));
    const out = { id: rows.map(row => row.id) };
    columns.forEach(col => { out[col] = rows.map(row => (row[col] === undefined ? null : row[col])); });
    return out;
  };
  const proj = (id, acr, extra) => Object.assign({ id, Acronyme: acr, Projet: acr, Programme: 1, Statut_operationnel_projet: 'en cours', Type_projet: 'Projet' }, extra);
  const ligne = (id, code, extra) => Object.assign({ id, N_OPE: code, installe_chez: 1 }, extra);

  // ===========================================================================================================
  // Icône
  describe('Type d\'une ligne OPE — l\'icône (js/core/ope-type.js)', function () {
    it('trois types reconnus (casse et espaces ignorés) ; vide ou valeur inconnue = pas de type', function () {
      assertEqual(T().normalize('RH'), 'RH');
      assertEqual(T().normalize(' projet '), 'Projet');
      assertEqual(T().normalize('REVERSEMENT'), 'Reversement');
      assertEqual(T().normalize(''), '');
      assertEqual(T().normalize(null), '');
      assertEqual(T().normalize('Autre chose'), '', 'une valeur ajoutée à la main dans Grist n\'est pas un type du widget');
    });

    it('l\'icône est un pictogramme avec un nom lisible (lecteur d\'écran) et une bulle ; sans type, rien du tout', function () {
      ['RH', 'Projet', 'Reversement'].forEach(type => {
        const host = document.createElement('div');
        host.innerHTML = T().icon(type);
        const icon = host.querySelector('.ope-ty');
        assertTrue(!!icon, `icône ${type}`);
        assertEqual(icon.getAttribute('data-ope-type'), type);
        assertEqual(icon.getAttribute('role'), 'img');
        assertEqual(icon.getAttribute('aria-label'), `OPE ${type}`);
        assertTrue(icon.title.startsWith(`${type} : `), `bulle du ${type} : ${icon.title}`);
        assertTrue(!!icon.querySelector('svg'), 'un pictogramme, pas du texte');
        assertEqual(icon.textContent, '', 'aucun texte : la forme parle');
      });
      assertEqual(T().icon(''), '');
      assertEqual(T().icon(null), '');
      assertEqual(T().icon('Autre chose'), '');
    });

    it('un seul endroit décide du style : « letters » remplace les pictogrammes par RH / PRJ / REV', function () {
      try {
        T().setStyle('letters');
        const host = document.createElement('div');
        host.innerHTML = T().icon('RH') + T().icon('Projet') + T().icon('Reversement');
        assertDeepEqual(Array.from(host.querySelectorAll('.ope-ty')).map(el => el.textContent), ['RH', 'PRJ', 'REV']);
        assertEqual(host.querySelectorAll('svg').length, 0);
      } finally { T().setStyle('icon'); }
      assertTrue(!!(() => { const host = document.createElement('div'); host.innerHTML = T().icon('RH'); return host.querySelector('svg'); })(), 'retour aux pictogrammes');
    });

    it('le type se retrouve par la ligne, son identifiant, son N° OPE, ou { id, code } (l\'identifiant d\'abord) ; la table rechargée est relue', function () {
      window.CoreState.setTable('Lignes_OPE', [ligne(1, 'OPE-A', { Type_ligne_OPE: 'RH' }), ligne(2, 'OPE-B', { Type_ligne_OPE: 'Projet' }), ligne(3, 'OPE-C'), ligne(4, 'OPE-D', { Type_ligne_OPE: 'Reversement' })]);
      assertEqual(T().typeFor(1), 'RH', 'identifiant');
      assertEqual(T().typeFor('OPE-B'), 'Projet', 'N° OPE');
      assertEqual(T().typeFor({ id: 4 }), 'Reversement');
      assertEqual(T().typeFor({ id: 1, code: 'OPE-B' }), 'RH', 'l\'identifiant l\'emporte sur le N° OPE');
      assertEqual(T().typeFor({ code: 'OPE-B' }), 'Projet');
      assertEqual(T().typeFor(ligne(9, 'OPE-Z', { Type_ligne_OPE: 'RH' })), 'RH', 'une ligne OPE passée telle quelle');
      assertEqual(T().typeFor(3), '', 'ligne sans type');
      assertEqual(T().typeFor(99), '', 'ligne inconnue');
      assertEqual(T().typeFor(null), '');
      assertEqual(T().iconFor(3), '');
      assertIncludes(T().iconFor('OPE-A'), 'data-ope-type="RH"');
      window.CoreState.setTable('Lignes_OPE', [ligne(1, 'OPE-A', { Type_ligne_OPE: 'Reversement' })]);
      assertEqual(T().typeFor(1), 'Reversement', 'la table a été remplacée : l\'index est refait');
      assertEqual(T().typeFor('OPE-B'), '', 'et les lignes disparues ne sont plus connues');
    });

    it('deux lignes au même N° OPE : celle qui a un type l\'emporte', function () {
      window.CoreState.setTable('Lignes_OPE', [ligne(1, 'OPE-A'), ligne(2, 'OPE-A', { Type_ligne_OPE: 'RH' })]);
      assertEqual(T().typeFor('OPE-A'), 'RH');
      assertEqual(T().typeFor(1), '', 'mais par identifiant, chaque ligne garde le sien');
    });
  });

  // ===========================================================================================================
  // Déduction et dates
  const AT = { ing: 'Ingenierie_creation' };
  const LOGIC_PROJETS = () => [
    proj(1, 'ALPHA', { Ligne_OPE: ['L', 1], Instance_ratache_date: UTC(2025, 5, 15) }),                                                  // OPE-UNE : un seul projet
    proj(2, 'BETA', { Ligne_OPE: ['L', 2], Type_projet: AT.ing, Instance_ratache_date: UTC(2025, 2, 10) }),                            // OPE-ING : ingénierie
    proj(3, 'GAMMA', { Ligne_OPE: ['L', 3], Instance_ratache_date: UTC(2025, 3, 1) }), proj(4, 'DELTA', { Ligne_OPE: ['L', 3], Instance_ratache_date: UTC(2024, 11, 20) }),
    proj(5, 'EPSILON', { Ligne_OPE: ['L', 3] }),                                                                                       // OPE-POOL : trois projets
    proj(6, 'ZETA', { Ligne_OPE: ['L', 4] }), proj(7, 'ETA', { Ligne_OPE: ['L', 4] }),                                                  // OPE-DEUX : deux projets
    proj(8, 'THETA', { Ligne_OPE: ['L', 5], Convention_de_reversement: true }),                                                         // OPE-CONV : une convention
    proj(9, 'IOTA', { Ligne_OPE: ['L', 6], Convention_de_reversement: true }), proj(10, 'KAPPA', { Ligne_OPE: ['L', 6] }),             // OPE-ARB : convention et un autre projet
    proj(11, 'LAMBDA', { Ligne_OPE: ['L', 7] }),                                                                                       // OPE-REV : « Reversé à » rempli
    proj(12, 'MU', { Ligne_OPE: ['L', 8] }), proj(13, 'MU', { Ligne_OPE: ['L', 8], Type_projet: 'reattribution' }),                  // OPE-FAM : un projet et sa réattribution = une seule famille
    proj(14, 'NU', { Ligne_OPE: ['L', 9], Date_debut_Projet: UTC(2026, 1, 5) }),                                                       // OPE-DEBUT : seulement le démarrage saisi
    proj(15, 'XI', { Ligne_OPE: ['L', 10] }),                                                                                           // OPE-TYPEE : déjà typée
    proj(16, 'OMICRON', { Ligne_OPE: ['L', 11] }), proj(17, 'PI', { Ligne_OPE: ['L', 11], Projet_Parent_le_cas_echeant_: 16, Type_projet: 'prolongation' }), // OPE-PROL : prolongation du parent
    proj(18, 'RHO', { Ligne_OPE: ['L', 12], Type_projet: 'Ingenierie_renouvellement' }), proj(19, 'SIGMA', { Ligne_OPE: ['L', 12], Type_projet: 'Ingenierie_creation' }) // OPE-INGS
  ];
  const LOGIC_LIGNES = () => [
    ligne(1, 'OPE-UNE', { Date_fin_OPE: UTC(2027, 8, 31), Date_limite_financement: UTC(2030, 12, 31) }), ligne(2, 'OPE-ING'), ligne(3, 'OPE-POOL'), ligne(4, 'OPE-DEUX'), ligne(5, 'OPE-CONV'), ligne(6, 'OPE-ARB'),
    ligne(7, 'OPE-REV', { Reverse_a: 3 }), ligne(8, 'OPE-FAM'), ligne(9, 'OPE-DEBUT'), ligne(10, 'OPE-TYPEE', { Type_ligne_OPE: 'RH' }), ligne(11, 'OPE-PROL'), ligne(12, 'OPE-INGS'),
    ligne(13, 'OPE-ORPH'), ligne(14, 'OPE-AUTRE', { Type_ligne_OPE: 'Autre chose' })
  ];
  const STRUCTURES = [{ id: 1, Acronyme: 'DIESE', Nom_Complet: 'Diese' }];
  const compute = extra => L().compute(Object.assign({ lignes: LOGIC_LIGNES(), projets: LOGIC_PROJETS(), structures: STRUCTURES, exportDates: null }, extra || {}));
  const rowFor = (result, code) => result.rows.find(row => row.code === code);

  describe('Type des lignes OPE — ce que la page devine (js/pages/ope-types-logic.js)', function () {
    it('un seul projet : « Projet », sûr', function () {
      const row = rowFor(compute(), 'OPE-UNE');
      assertEqual(row.guess, 'Projet'); assertEqual(row.sure, true); assertEqual(row.why, 'Projet unique'); assertEqual(row.type, '');
    });

    it('que de l\'ingénierie (création, renouvellement) : « RH », sûr — même avec un seul projet', function () {
      assertEqual(rowFor(compute(), 'OPE-ING').guess, 'RH');
      assertEqual(rowFor(compute(), 'OPE-ING').why, 'Ingénierie');
      const many = rowFor(compute(), 'OPE-INGS');
      assertEqual(many.guess, 'RH'); assertEqual(many.sure, true); assertEqual(many.why, 'Ingénierie');
    });

    it('trois projets et plus (pool RH partagé) : « RH », sûr, avec le nombre ; deux projets : rien de deviné, à choisir', function () {
      const pool = rowFor(compute(), 'OPE-POOL');
      assertEqual(pool.guess, 'RH'); assertEqual(pool.sure, true); assertEqual(pool.why, 'Partagée');
      const two = rowFor(compute(), 'OPE-DEUX');
      assertEqual(two.guess, ''); assertEqual(two.sure, false); assertEqual(two.why, 'À choisir'); assertEqual(two.unsure, true);
    });

    it('« Reversé à » rempli : « Reversement », sûr ; convention cochée sur le seul projet : « Reversement » ; convention et un autre projet : à arbitrer, pas sûr', function () {
      const rev = rowFor(compute(), 'OPE-REV');
      assertEqual(rev.guess, 'Reversement'); assertEqual(rev.sure, true); assertEqual(rev.why, 'Reversé à');
      const conv = rowFor(compute(), 'OPE-CONV');
      assertEqual(conv.guess, 'Reversement'); assertEqual(conv.sure, true); assertEqual(conv.why, 'Convention');
      const arb = rowFor(compute(), 'OPE-ARB');
      assertEqual(arb.guess, 'Reversement'); assertEqual(arb.sure, false); assertEqual(arb.why, 'À arbitrer'); assertEqual(arb.unsure, true);
    });

    it('un projet et sa réattribution ou sa prolongation sont UNE famille : ce n\'est pas un projet de plus (sinon le Projet passerait pour une OPE à deux projets)', function () {
      const same = rowFor(compute(), 'OPE-FAM');
      assertEqual(same.guess, 'Projet'); assertEqual(same.why, 'Projet unique', 'même nom : la réattribution est de la famille');
      assertEqual(same.projects.length, 2, 'mais les deux lignes de projet restent listées');
      assertEqual(same.families, 1, 'une famille');
      assertDeepEqual(same.projects.map(item => item.kind), ['Initiale', 'Réattribution'], 'chaque ligne dit ce qu\'elle est');
      assertEqual(rowFor(compute(), 'OPE-POOL').families, 3);
      const child = rowFor(compute(), 'OPE-PROL');
      assertEqual(child.guess, 'Projet'); assertEqual(child.why, 'Projet unique', 'prolongation rattachée à son parent (Projet_Parent_le_cas_echeant_)');
    });

    it('sans projet : rien de deviné, rien à dire ; déjà typée : on n\'y touche pas (ni devinette ni motif) ; type inconnu = pas typée', function () {
      const orphan = rowFor(compute(), 'OPE-ORPH');
      assertEqual(orphan.guess, ''); assertEqual(orphan.why, ''); assertEqual(orphan.unsure, false); assertEqual(orphan.projects.length, 0);
      const typed = rowFor(compute(), 'OPE-TYPEE');
      assertEqual(typed.type, 'RH'); assertEqual(typed.guess, ''); assertEqual(typed.why, '');
      const unknown = rowFor(compute(), 'OPE-AUTRE');
      assertEqual(unknown.type, '', 'une valeur ajoutée à la main dans Grist est à retyper'); assertEqual(unknown.guess, '');
    });

    it('cas réel d\'Antoine (Tiers lieux) : l\'OPE RH du « Technicien » et sa réattribution ne sont qu\'une famille ; sans indice elle est devinée « Projet » (limite connue), avec des dépenses de personnel elle est proposée « RH » à confirmer', function () {
      const projets = [proj(1, 'TECHNICIEN', { Ligne_OPE: ['L', 1] }), proj(2, 'COHABIT', { Ligne_OPE: ['L', 1], Projet_Parent_le_cas_echeant_: 1, Type_projet: 'reattribution' })];
      const lignes = [ligne(1, 'OPE-RH')];
      const bare = rowFor(L().compute({ lignes, projets, structures: [] }), 'OPE-RH');
      assertEqual(bare.families, 1); assertEqual(bare.guess, 'Projet'); assertEqual(bare.sure, true);
      const depenses = [{ id: 1, Code_operation: 'OPE-RH', Nature_depense: 'M30', CP_consomme: 90000, AE_consomme: 90000 }, { id: 2, Code_operation: 'OPE-RH', Nature_depense: 'M10', CP_consomme: 10000, AE_consomme: 10000 }];
      const withExpenses = rowFor(L().compute({ lignes, projets, structures: [], depenses }), 'OPE-RH');
      assertEqual(withExpenses.guess, 'RH'); assertEqual(withExpenses.sure, false, 'à confirmer : pas coché d\'avance'); assertEqual(withExpenses.why, 'Dépenses RH'); assertEqual(withExpenses.unsure, true);
    });

    it('indice de personnel : 80 % des dépenses en M30 (CP, à défaut AE) ; en dessous, ou sans dépense, rien ; le libellé de l\'opération en second ; l\'ingénierie et le reversement passent avant', function () {
      const run = (extra, lineExtra, many) => rowFor(L().compute(Object.assign({ lignes: [ligne(1, 'OPE-X', lineExtra)], projets: [proj(1, 'UN', { Ligne_OPE: ['L', 1] })].concat(many || []), structures: [] }, extra)), 'OPE-X');
      const dep = (nature, cp, ae) => ({ id: Math.random(), Code_operation: ' ope-x ', Nature_depense: nature, CP_consomme: cp, AE_consomme: ae });
      assertEqual(run({ depenses: [dep('M30_Personnel', 80, 0), dep('M10', 20, 0)] }).why, 'Dépenses RH', '80 % pile : oui (code lu sans espaces ni casse, « M30_Personnel » comme « M30 »)');
      assertEqual(run({ depenses: [dep('M30', 79, 0), dep('M10', 21, 0)] }).why, 'Projet unique', '79 % : non');
      assertEqual(run({ depenses: [dep('Personnel', 0, 500)] }).why, 'Dépenses RH', 'sans CP, l\'AE compte ; le libellé de la masse suffit');
      assertEqual(run({ depenses: [dep('M30', 0, 0)] }).why, 'Projet unique', 'des dépenses à zéro ne disent rien');
      assertEqual(run({ depenses: [] }).why, 'Projet unique');
      ['Postes mutualisés', 'RH - ingénierie', 'Ressources humaines 2025', 'Masse salariale', 'Personnel contractuel'].forEach(label => assertEqual(run({}, { N_OPE_LibelleOperation: label }).why, 'Libellé RH', label));
      ['Chargés de projets', 'Atelier numérique', 'Archives ouvertes', 'Rhône-Alpes'].forEach(label => assertEqual(run({}, { N_OPE_LibelleOperation: label }).why, 'Projet unique', label));
      assertEqual(run({}, { N_OPE_LibelleOperation: 'Postes' }).sure, false);
      assertEqual(run({}, { Reverse_a: 2, N_OPE_LibelleOperation: 'Postes' }).guess, 'Reversement', '« Reversé à » passe avant l\'indice');
      const two = run({ depenses: [dep('M30', 100, 0)] }, null, [proj(2, 'DEUX', { Ligne_OPE: ['L', 1] })]);
      assertEqual(two.guess, 'RH'); assertEqual(two.sure, false); assertEqual(two.why, 'Dépenses RH', 'deux projets : l\'indice sert à choisir');
      const three = run({ depenses: [dep('M10', 100, 0)] }, null, [proj(2, 'DEUX', { Ligne_OPE: ['L', 1] }), proj(3, 'TROIS', { Ligne_OPE: ['L', 1] })]);
      assertEqual(three.guess, 'RH'); assertEqual(three.sure, true); assertEqual(three.why, 'Partagée', 'trois projets : RH sûr, sans besoin d\'indice');
    });

    it('un fait une seule fois à l\'écran : le motif ne répète jamais le contenu de la colonne Projets (ni nombre de projets, ni nom)', function () {
      const result = compute();
      result.rows.forEach(row => {
        assertFalse(/\d/.test(row.why), `motif sans chiffre : « ${row.why} » (${row.code})`);
        assertTrue(row.why.split(/\s+/).filter(Boolean).length <= 3, `3 mots au plus : « ${row.why} »`);
        row.projects.forEach(project => assertFalse(row.why.includes(project.name), 'le motif ne cite pas le projet'));
      });
    });

    it('les lignes à typer d\'abord, puis les typées ; compteurs par type, « À typer » et total', function () {
      const result = compute();
      const firstTyped = result.rows.findIndex(row => row.type);
      assertTrue(firstTyped > 0 && result.rows.slice(firstTyped).every(row => row.type), 'les typées sont à la suite');
      assertDeepEqual(result.counts, { all: 14, todo: 13, RH: 1, Projet: 0, Reversement: 0 });
      assertEqual(result.rows.find(row => row.code === 'OPE-TYPEE').where, 'DIESE', 'installée chez');
    });

    it('début = date de l\'instance qui a validé le projet (la plus ancienne), à défaut le démarrage saisi, jamais inventé', function () {
      const result = compute();
      assertDeepEqual(rowFor(result, 'OPE-UNE').start, { iso: '2025-05-15', from: 'instance' });
      assertDeepEqual(rowFor(result, 'OPE-POOL').start, { iso: '2024-11-20', from: 'instance' }, 'le plus ancien des projets qui portent la ligne');
      assertDeepEqual(rowFor(result, 'OPE-DEBUT').start, { iso: '2026-01-05', from: 'projet' }, 'aucune date d\'instance : le démarrage saisi, dit comme tel');
      assertDeepEqual(rowFor(result, 'OPE-DEUX').start, { iso: '', from: '' }, 'aucune date : vide');
      assertDeepEqual(rowFor(result, 'OPE-ORPH').start, { iso: '', from: '' });
    });

    it('la décision initiale (prolongation_DateCTOInitial) passe avant la date de l\'instance rattachée', function () {
      const projets = [proj(1, 'ALPHA', { Ligne_OPE: ['L', 1], Instance_ratache_date: UTC(2026, 3, 1), prolongation_DateCTOInitial: UTC(2024, 6, 1) })];
      assertDeepEqual(rowFor(L().compute({ lignes: [ligne(1, 'OPE-X')], projets, structures: [] }), 'OPE-X').start, { iso: '2024-06-01', from: 'instance' });
    });

    it('la création de l\'OPE dans UB Invest (« Date début » de l\'export) ne vient qu\'en complément du début', function () {
      const exportDates = new Map([['OPE-UNE', { start: '2025-02-03', end: '' }], ['OPE-DEUX', { start: '2024-09-09', end: '' }]]);
      const result = compute({ exportDates });
      const one = rowFor(result, 'OPE-UNE');
      assertEqual(one.start.iso, '2025-05-15', 'le début reste celui de l\'instance');
      assertEqual(one.created, '2025-02-03', 'la création de l\'OPE est dite à côté');
      const two = rowFor(result, 'OPE-DEUX');
      assertEqual(two.start.iso, '', 'sans date d\'instance, la création de l\'OPE ne devient pas le début');
      assertEqual(two.created, '2024-09-09');
    });

    it('l\'ouverture de l\'OPE écrite sur la ligne par l\'import (Date_ouverture_OPE) passe avant celle de l\'export', function () {
      const exportDates = new Map([['OPE-UNE', { start: '2025-02-03', end: '' }]]);
      const lignes = LOGIC_LIGNES().map(item => (item.id === 1 ? Object.assign({}, item, { Date_ouverture_OPE: UTC(2025, 1, 20) }) : item));
      assertEqual(rowFor(compute({ exportDates, lignes }), 'OPE-UNE').created, '2025-01-20', 'celle de la ligne');
      assertEqual(rowFor(compute({ exportDates }), 'OPE-UNE').created, '2025-02-03', 'à défaut, celle de l\'export');
      assertEqual(rowFor(compute({ lignes }), 'OPE-UNE').created, '2025-01-20', 'sans export, la ligne suffit');
      assertEqual(rowFor(compute(), 'OPE-UNE').created, '', 'aucune des deux : rien');
    });

    it('fin = Date_fin_OPE écrite sur la ligne ; à défaut la fin du dernier export (dite telle) ; jamais Date_limite_financement', function () {
      const exportDates = new Map([['OPE-UNE', { start: '', end: '2028-02-01' }], ['OPE-DEUX', { start: '', end: '2026-12-31' }]]);
      const result = compute({ exportDates });
      assertDeepEqual(rowFor(result, 'OPE-UNE').end, { iso: '2027-08-31', from: 'grist' }, 'la fin écrite l\'emporte sur l\'export');
      assertDeepEqual(rowFor(result, 'OPE-DEUX').end, { iso: '2026-12-31', from: 'export' }, 'pas encore écrite : lue dans l\'export');
      assertDeepEqual(rowFor(result, 'OPE-ING').end, { iso: '', from: '' });
      assertFalse(JSON.stringify(result).includes('2030-12-31'), 'la date limite de financement (2030-12-31) n\'apparaît nulle part');
      assertFalse(JSON.stringify(compute()).includes('2030-12-31'), 'ni sans export');
    });

    it('les codes de l\'export se retrouvent sans tenir compte des espaces ni de la casse', function () {
      const exportDates = new Map([['OPE-DEUX', { start: '2024-01-01', end: '2026-06-30' }]]);
      const result = compute({ exportDates, lignes: [ligne(4, ' ope-deux ')] });
      assertDeepEqual(result.rows[0].end, { iso: '2026-06-30', from: 'export' });
    });

    it('tables vides ou absentes : un résultat vide, sans erreur', function () {
      assertDeepEqual(L().compute({}).rows, []);
      assertDeepEqual(L().compute({}).counts, { all: 0, todo: 0, RH: 0, Projet: 0, Reversement: 0 });
    });
  });

  // ===========================================================================================================
  // Page
  const PAGE_LIGNES = () => LOGIC_LIGNES().filter(item => item.id <= 13).map(item => (item.id === 1 ? Object.assign({}, item, { Date_limite_financement: UTC(2030, 12, 31) }) : item));
  async function loadPage(extra, options) {
    const opts = options || {};
    const tables = Object.assign({ Projets: LOGIC_PROJETS(), Programmes: [{ id: 1, Programme: 'P1' }], Lignes_OPE: PAGE_LIGNES() }, extra || {});
    Object.entries(tables).forEach(([name, rows]) => window.__mockSetTable(name, columnar(rows)));
    window.__mockSetTable('_grist_Tables', { id: [1], tableId: ['Projets'] });
    window.__mockSetTable('_grist_Tables_column', { id: [], parentId: [], colId: [], type: [], widgetOptions: [], description: [] });
    const loaded = await window.CoreGrist.loadAllTables();
    Object.entries(loaded).forEach(([name, data]) => window.CoreState.setTable(name, data));
    P().resetState();
    window.__TEST_CALLS__.length = 0;
    await P().open();
    await waitFor(() => P().state().status === 'ready' && !!byId('ope-root').querySelector('.opg-card'), 'page OPE affichée');
    if (!opts.keepCalls) window.__TEST_CALLS__.length = 0;
  }
  function unloadPage() { byId('view-ope').classList.add('hidden'); P().resetState(); }
  const root = () => byId('ope-root');
  const rowEl = code => Array.from(root().querySelectorAll('[data-opg-row]')).find(el => el.querySelector('.opg-lk[data-opg-ope-open]').textContent === code);
  const codes = () => Array.from(root().querySelectorAll('[data-opg-row]')).map(el => el.querySelector('[data-opg-ope-open]').textContent);
  const chip = key => root().querySelector(`[data-opg-filter="${key}"]`);
  const bulk = () => root().querySelector('[data-opg-bulk]');
  const checked = () => Array.from(root().querySelectorAll('[data-opg-check]')).filter(box => box.checked).map(box => box.closest('[data-opg-row]').querySelector('[data-opg-ope-open]').textContent).sort();
  const typeWrites = () => window.__TEST_CALLS__.filter(call => call.type === 'UpdateRecord' && call.table === 'Lignes_OPE' && 'Type_ligne_OPE' in call.fields);
  const written = () => typeWrites().map(call => [call.id, call.fields.Type_ligne_OPE]).sort((a, b) => a[0] - b[0]);
  const stored = id => (window.CoreState.getTable('Lignes_OPE').find(row => row.id === id) || {}).Type_ligne_OPE;
  const idOf = code => PAGE_LIGNES().find(item => item.N_OPE === code).id;
  // Le texte de chaque enfant d'une cellule, séparés par « | » (la date, puis ce qu'elle dit en dessous).
  const parts = el => Array.from(el.children).map(child => norm(child.textContent)).join(' | ');
  // Le squelette de test est caché (display:none) : un champ n'y prend pas le focus. On l'affiche le temps du test.
  async function shown(run) {
    const host = byId('app-dom'), before = host.getAttribute('style');
    host.style.cssText = 'display:block;position:absolute;left:0;top:0;width:1200px';
    try { await run(); } finally { if (before == null) host.removeAttribute('style'); else host.setAttribute('style', before); }
  }
  // Sans aucune ligne déjà typée : la colonne Type_ligne_OPE n'existe pas encore dans la table (le widget la crée à la première validation).
  const NO_TYPE_COLUMN = () => PAGE_LIGNES().filter(item => item.id !== 10);
  // Les actions envoyées à Grist (le mock transforme BulkUpdateRecord en une mise à jour par ligne : on compte ici les envois).
  async function recording(run) {
    const original = window.grist.docApi.applyUserActions, sent = [];
    window.grist.docApi.applyUserActions = async function (actions) { sent.push(actions.map(action => action[0])); return original.apply(this, arguments); };
    try { await run(); } finally { window.grist.docApi.applyUserActions = original; }
    return sent;
  }
  const sureCodes = ['OPE-ING', 'OPE-POOL', 'OPE-CONV', 'OPE-REV', 'OPE-FAM', 'OPE-UNE', 'OPE-DEBUT', 'OPE-PROL', 'OPE-INGS'].sort();

  describe('Page OPE — lecture : les lignes à typer, les cases, les dates', function () {
    it('la page s\'ouvre sur « À typer » avec le compteur de chaque filtre, et ne lit rien d\'autre qu\'elle n\'écrit : aucune écriture à l\'ouverture', async function () {
      await loadPage(null, { keepCalls: true });
      assertEqual(chip('todo').getAttribute('aria-pressed'), 'true');
      assertDeepEqual(['todo', 'RH', 'Projet', 'Reversement', 'all'].map(key => norm(chip(key).textContent)), ['À typer 12', 'RH 1', 'Projet 0', 'Reversement 0', 'Toutes 13']);
      assertEqual(codes().length, 12, 'une ligne par OPE à typer');
      assertFalse(codes().includes('OPE-TYPEE'), 'la ligne déjà typée n\'est pas dans « À typer »');
      assertEqual(window.__TEST_CALLS__.filter(call => call.table === 'Lignes_OPE').length, 0, 'rien n\'est écrit sans validation');
      unloadPage();
    });

    it('les types sûrs sont cochés d\'avance, les incertains non ; « Valider N cochées » dit combien', async function () {
      await loadPage();
      assertDeepEqual(checked(), sureCodes);
      assertEqual(norm(bulk().textContent), 'Valider 9 cochées');
      assertFalse(bulk().disabled);
      const unsure = rowEl('OPE-ARB'), none = rowEl('OPE-DEUX'), orphan = rowEl('OPE-ORPH');
      assertFalse(unsure.querySelector('[data-opg-check]').checked, 'à arbitrer : pas coché');
      assertFalse(none.querySelector('[data-opg-ope-open]') == null);
      assertTrue(none.querySelector('[data-opg-check]').disabled, 'rien de deviné : rien à cocher');
      assertTrue(orphan.querySelector('[data-opg-check]').disabled);
      assertEqual(none.querySelector('[data-opg-ok]'), null, 'et pas de bouton « Valider »');
      assertTrue(!!rowEl('OPE-UNE').querySelector('[data-opg-ok]'), 'un bouton « Valider » par type deviné');
      unloadPage();
    });

    it('chaque ligne dit son motif ; l\'incertain porte un point d\'alerte, le sûr non', async function () {
      await loadPage();
      assertEqual(norm(rowEl('OPE-POOL').querySelector('.opg-why').textContent), 'Partagée');
      assertEqual(norm(rowEl('OPE-REV').querySelector('.opg-why').textContent), 'Reversé à');
      assertEqual(norm(rowEl('OPE-ARB').querySelector('.opg-why').textContent), 'À arbitrer');
      assertTrue(!!rowEl('OPE-ARB').querySelector('.opg-why .opg-dot'), 'incertain : point');
      assertTrue(!!rowEl('OPE-DEUX').querySelector('.opg-why .opg-dot'), 'À choisir : point');
      assertEqual(rowEl('OPE-POOL').querySelector('.opg-why .opg-dot'), null, 'sûr : pas de point');
      assertEqual(rowEl('OPE-ORPH').querySelector('.opg-why'), null, 'aucun projet : rien à dire');
      unloadPage();
    });

    it('un indice de personnel (dépenses importées en M30) propose « RH » à confirmer : point d\'alerte, pas coché d\'avance, mais « Valider » l\'écrit ; les dépenses sont lues sans rien écrire', async function () {
      const depenses = [{ id: 1, Exercice: 2026, Code_operation: 'OPE-UNE', Nature_depense: 'M30', CP_consomme: 9000, AE_consomme: 9000 }, { id: 2, Exercice: 2026, Code_operation: 'OPE-UNE', Nature_depense: 'M10', CP_consomme: 500, AE_consomme: 500 }];
      await loadPage({ Depenses_OPE: depenses }, { keepCalls: true });
      const row = rowEl('OPE-UNE');
      assertEqual(norm(row.querySelector('.opg-why').textContent), 'Dépenses RH');
      assertTrue(!!row.querySelector('.opg-why .opg-dot'), 'à confirmer : point');
      assertFalse(row.querySelector('[data-opg-check]').checked, 'pas coché d\'avance');
      assertTrue(row.querySelector('[data-opg-type$="|RH"]').classList.contains('is-prop'), 'RH proposé');
      assertDeepEqual(checked(), sureCodes.filter(code => code !== 'OPE-UNE'), 'les autres sûrs restent cochés');
      assertEqual(window.__TEST_CALLS__.filter(call => call.table === 'Depenses_OPE' || call.table === 'Lignes_OPE').length, 0, 'lecture seule');
      click(row.querySelector('[data-opg-ok]'));
      await waitFor(() => typeWrites().length === 1, 'écriture');
      assertDeepEqual(written(), [[idOf('OPE-UNE'), 'RH']]);
      unloadPage();
    });

    it('le type deviné est montré sur son bouton (pas enfoncé) ; l\'OPE sans type a l\'icône « à choisir », la typée son pictogramme', async function () {
      await loadPage();
      const rh = rowEl('OPE-POOL').querySelector('[data-opg-type$="|RH"]');
      assertTrue(rh.classList.contains('is-prop'), 'proposé');
      assertEqual(rh.getAttribute('aria-pressed'), 'false');
      assertTrue(!!rowEl('OPE-POOL').querySelector('.opg-unt'), 'sans type : icône « à choisir »');
      assertEqual(rowEl('OPE-POOL').querySelector('.opg-code [data-ope-type]'), null, 'pas de pictogramme de type tant que la ligne n\'en a pas');
      click(chip('RH'));
      const typed = rowEl('OPE-TYPEE');
      assertEqual(typed.querySelector('.opg-code [data-ope-type]').getAttribute('data-ope-type'), 'RH', 'typée : son pictogramme à côté du N° OPE');
      assertEqual(typed.querySelector('[data-opg-type$="|RH"]').getAttribute('aria-pressed'), 'true');
      assertEqual(typed.querySelector('[data-opg-ok]'), null, 'rien à valider sur une ligne typée');
      unloadPage();
    });

    it('colonnes Début et Fin, chacune dit laquelle des dates elle montre ; la date limite de financement n\'est jamais affichée', async function () {
      const rows = PAGE_LIGNES();
      await loadPage({ Lignes_OPE: rows });
      const heads = Array.from(root().querySelectorAll('.opg-hd > span')).map(el => norm(el.innerHTML.replace(/<br\s*\/?>/g, ' ')));
      assertTrue(heads.includes('Début (instance)'), `en-tête « Début (instance) » (${heads.join(' | ')})`);
      assertTrue(heads.includes('Fin OPE'), 'en-tête « Fin OPE » (mêmes libellés que l\'import)');
      const dates = rowEl('OPE-UNE').querySelectorAll('.opg-dt');
      assertEqual(parts(dates[0]), '15/05/2025', 'début : date de l\'instance');
      assertEqual(parts(dates[1]), '31/08/2027', 'fin : Date_fin_OPE');
      assertEqual(parts(rowEl('OPE-DEBUT').querySelectorAll('.opg-dt')[0]), '05/01/2026 | début projet', 'le démarrage saisi est dit « début projet »');
      assertEqual(parts(rowEl('OPE-DEUX').querySelectorAll('.opg-dt')[0]), '—', 'aucune date : un tiret');
      assertFalse(norm(root().textContent).includes('31/12/2030'), 'Date_limite_financement jamais affichée');
      unloadPage();
    });

    it('sans export UB Invest lu, la fin vient de la ligne seule ; avec un export dans Grist, il complète : création de l\'OPE sous le début, fin « UB Invest » quand elle n\'est pas écrite', async function () {
      const lots = [{ id: 1, Lot: '2026-12-01T09:00:00Z', Statut: 'Valide' }];
      const exportRow = (id, code, extra) => Object.assign({ id, Lot: '2026-12-01T09:00:00Z', N_OPE: code, Projet: 'x', Financeur: 'InnovationS', Ligne_budgetaire: `L${id}` }, extra);
      await loadPage({
        Import_Lots: lots,
        Import_Financements: [exportRow(1, 'OPE-UNE', { Date_debut: UTC(2025, 2, 3), Date_fin: UTC(2028, 2, 1) }), exportRow(2, 'OPE-DEUX', { Date_debut: UTC(2024, 9, 9), Date_fin: UTC(2026, 12, 31) })]
      });
      const one = rowEl('OPE-UNE').querySelectorAll('.opg-dt');
      assertEqual(parts(one[0]), '15/05/2025 | Ouverture OPE 03/02/25', 'début de l\'instance, puis la création de l\'OPE en complément');
      assertEqual(parts(one[1]), '31/08/2027', 'la fin écrite sur la ligne l\'emporte sur l\'export (01/02/2028)');
      const two = rowEl('OPE-DEUX').querySelectorAll('.opg-dt');
      assertEqual(parts(two[0]), '09/09/2024 | Ouverture OPE', 'sans date d\'instance : la création de l\'OPE, dite telle');
      assertEqual(parts(two[1]), '31/12/2026 | UB Invest', 'fin pas encore écrite : lue dans l\'export, dite telle');
      unloadPage();
    });

    it('plusieurs projets : le nombre se déplie en liste (nom · type) ; un seul : son nom, cliquable', async function () {
      await loadPage();
      const pool = rowEl('OPE-POOL');
      const toggle = pool.querySelector('[data-opg-toggle]');
      assertEqual(norm(toggle.textContent), '3 projets');
      assertEqual(toggle.getAttribute('aria-expanded'), 'false');
      assertEqual(pool.querySelector('.opg-det'), null);
      click(toggle);
      const names = Array.from(rowEl('OPE-POOL').querySelectorAll('.opg-det [data-opg-project]')).map(el => el.textContent);
      assertDeepEqual(names, ['GAMMA', 'DELTA', 'EPSILON']);
      assertEqual(rowEl('OPE-POOL').querySelector('[data-opg-toggle]').getAttribute('aria-expanded'), 'true');
      click(rowEl('OPE-POOL').querySelector('[data-opg-toggle]'));
      assertEqual(rowEl('OPE-POOL').querySelector('.opg-det'), null, 'se replie');
      // un projet et sa réattribution : le nombre ne dit pas « 2 projets » (« Pourquoi » dit « Projet unique »), le bouton porte le nom du projet et déplie ses lignes
      const family = rowEl('OPE-FAM');
      assertEqual(norm(family.querySelector('[data-opg-toggle]').textContent), 'MU');
      click(family.querySelector('[data-opg-toggle]'));
      assertDeepEqual(Array.from(rowEl('OPE-FAM').querySelectorAll('.opg-det > div')).map(el => parts(el)), ['MU | Initiale', 'MU | Réattribution']);
      assertEqual(norm(rowEl('OPE-FAM').querySelector('.opg-why').textContent), 'Projet unique');
      assertEqual(norm(rowEl('OPE-UNE').querySelector('[data-opg-project]').textContent), 'ALPHA');
      assertEqual(norm(rowEl('OPE-ORPH').querySelector('.opg-pj').textContent), 'Aucun projet');
      unloadPage();
    });

    it('le N° OPE ouvre la fiche de la ligne OPE ; le nom du projet ouvre la fiche du projet', async function () {
      await loadPage();
      click(rowEl('OPE-UNE').querySelector('[data-opg-ope-open]'));
      assertTrue(!!byId('cp-ope-modal'), 'la fiche de la ligne OPE s\'ouvre');
      assertEqual(byId('cp-ope-modal').querySelector('#cpo-nope').value, 'OPE-UNE');
      byId('cp-ope-modal').remove();
      click(rowEl('OPE-UNE').querySelector('[data-opg-project]'));
      assertTrue(!!byId('cp-project-modal') && !byId('cp-project-modal').classList.contains('cp-hidden'), 'la fiche du projet s\'ouvre');
      window.ProjectModal.close && window.ProjectModal.close();
      unloadPage();
    });

    it('le « ? » dit les règles de déduction (quatre lignes) et se ferme sur Échap', async function () {
      await loadPage();
      assertEqual(root().querySelector('.opg-pop'), null);
      click(root().querySelector('[data-opg-help]'));
      const rules = Array.from(root().querySelectorAll('.opg-pop > div')).map(el => norm(el.querySelector('b').textContent));
      assertDeepEqual(rules, ['Reversement', 'RH', 'Projet', 'À choisir']);
      assertEqual(root().querySelector('[data-opg-help]').getAttribute('aria-expanded'), 'true');
      root().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      assertEqual(root().querySelector('.opg-pop'), null);
      unloadPage();
    });

    it('un document sans ligne OPE : un message, pas un tableau vide ; une page qui ne se charge pas dit pourquoi', async function () {
      await loadPage({ Lignes_OPE: [] });
      assertIncludes(norm(root().textContent), 'Aucune ligne OPE dans ce document.');
      assertTrue(bulk().disabled, 'rien à valider');
      unloadPage();
    });
  });

  // Mise en page : le squelette de test est caché ; on l'affiche avec les feuilles du widget, réglé sur la largeur d'une fenêtre de 1 100 px (tableau de 1 052 px, marges de la page retirées).
  async function atWidth1100(run) {
    const host = byId('app-dom'), before = host.getAttribute('style');
    const style = document.createElement('style');
    style.textContent = (await Promise.all(['../style.css', '../kanban.css', '../css/ope.css'].map(async url => (await fetch(url, { cache: 'no-store' })).text()))).join('\n');
    document.head.appendChild(style);
    host.style.cssText = 'display:block;position:absolute;left:0;top:0;width:1100px';
    const card = () => byId('ope-root').querySelector('.opg-card').getBoundingClientRect().width;
    try { host.style.width = (1100 + 1052 - card()) + 'px'; await run(); } finally { if (before == null) host.removeAttribute('style'); else host.setAttribute('style', before); style.remove(); }
  }

  describe('Page OPE — mise en page à 1 100 px : rien ne déborde, rien ne se chevauche', function () {
    const LONG = 'Plateforme mutualisée d\'observation et de suivi de la santé des sols agricoles en zone méditerranéenne';
    it('le tableau tient dans sa carte, chaque cellule reste dans sa colonne (les trois types ne mordent pas sur le motif), la barre de filtres tient sur une ligne', async function () {
      // Des N° OPE réels sans espace, de 22 à 40 caractères (cas d'Antoine, 07/12 : « OPE-2026-ProspectivepartenarialLabComUp » mordait sur le nom du projet).
      const LONG_CODES = ['OPE-2026-24hInnovation', 'OPE-2026-ProspectivepartenarialLabComUp', 'OPE-2026-0123456789012345678901234567'];
      await loadPage({
        Projets: LOGIC_PROJETS().map(item => (item.id === 1 ? Object.assign({}, item, { Projet: LONG, Acronyme: LONG }) : item)),
        Lignes_OPE: PAGE_LIGNES().concat(LONG_CODES.map((code, i) => ligne(40 + i, code)))
      });
      await atWidth1100(async () => {
        click(chip('all'));
        click(rowEl('OPE-POOL').querySelector('[data-opg-toggle]'));
        const card = root().querySelector('.opg-card');
        assertTrue(Math.abs(card.getBoundingClientRect().width - 1052) < 1.5, 'carte à 1 052 px : ' + card.getBoundingClientRect().width);
        assertTrue(card.scrollWidth <= card.clientWidth, 'le tableau ne défile pas de côté (' + card.scrollWidth + ' > ' + card.clientWidth + ')');
        const band = root().querySelector('.opg-band');
        assertTrue(band.getBoundingClientRect().height <= 70, 'filtres, recherche et « Valider » sur une ligne : ' + band.getBoundingClientRect().height + ' px');
        const rows = Array.from(root().querySelectorAll('.opg-rg'));
        assertTrue(rows.length >= 14, 'en-tête et lignes mesurés : ' + rows.length);
        rows.forEach(row => {
          const cells = Array.from(row.children), box = row.getBoundingClientRect();
          cells.forEach((cell, i) => {
            const r = cell.getBoundingClientRect();
            assertTrue(r.right <= box.right + 0.5, `cellule ${i} dans la ligne (${(row.querySelector('[data-opg-ope-open]') || {}).textContent || 'en-tête'})`);
            if (i + 1 < cells.length && cell.textContent.trim() | cell.querySelector('button, svg')) {
              const next = cells[i + 1].getBoundingClientRect();
              assertTrue(r.right <= next.left + 0.5 || cells[i + 1].children.length === 0 && !cells[i + 1].textContent.trim(), `la cellule ${i} (${cell.textContent.trim().slice(0, 24)}) mord sur la suivante : ${Math.round(r.right)} > ${Math.round(next.left)}`);
            }
          });
          // Aucun contenu ne dépasse sa cellule (la grille ne coupe pas : le contenu déborderait sur la colonne voisine, surtout avec la police de repli de la CI, plus large).
          cells.forEach((cell, i) => assertTrue(cell.scrollWidth <= cell.clientWidth + 1, `cellule ${i} (${cell.textContent.trim().slice(0, 24) || 'vide'}) déborde de sa colonne : ${cell.scrollWidth} > ${cell.clientWidth} px`));
          const seg = row.querySelector('.opg-seg');
          if (seg) assertTrue(seg.scrollWidth <= seg.clientWidth + 1, 'les trois types tiennent dans leur colonne');
        });
        const name = rowEl('OPE-UNE').querySelector('.opg-nm');
        assertTrue(name.scrollWidth > name.clientWidth, 'un nom très long est tronqué…');
        assertEqual(name.title, LONG, '… et dit en entier au survol');
        assertTrue(name.getBoundingClientRect().right <= rowEl('OPE-UNE').querySelectorAll('.opg-dt')[0].getBoundingClientRect().left, 'sans toucher la colonne suivante');
        const det = root().querySelector('.opg-det'), third = rowEl('OPE-POOL').querySelector('.opg-pj').getBoundingClientRect();
        assertTrue(Math.abs(det.querySelector('button').getBoundingClientRect().left - third.left) < 1.5, 'la liste dépliée est alignée sur la colonne Projets');
      });
      unloadPage();
    });
  });

  describe('Page OPE — filtres, recherche, filtres retenus par utilisateur', function () {
    it('un filtre ne montre que ses lignes ; « Toutes » les montre toutes, typées en dernier', async function () {
      await loadPage();
      click(chip('RH'));
      assertDeepEqual(codes(), ['OPE-TYPEE']);
      assertEqual(chip('RH').getAttribute('aria-pressed'), 'true');
      click(chip('Projet'));
      assertDeepEqual(codes(), []);
      assertIncludes(norm(root().textContent), 'Aucune OPE ne correspond à ce filtre.');
      click(chip('all'));
      assertEqual(codes().length, 13);
      assertEqual(codes()[12], 'OPE-TYPEE', 'les lignes déjà typées viennent après celles à typer');
      unloadPage();
    });

    it('la recherche lit le N° OPE, le projet et la structure, sans tenir compte de la casse ni des accents, sans quitter le champ', async function () {
      await loadPage();
      await shown(async () => {
      click(chip('all'));
      const input = byId('opg-search');
      input.focus();
      setValue(input, 'epsilon');
      fire(input, 'input');
      assertDeepEqual(codes(), ['OPE-POOL'], 'par projet');
      assertTrue(byId('opg-search') === input, 'le champ n\'est pas redessiné : il garde le focus et le curseur');
      assertTrue(document.activeElement === input);
      setValue(input, 'OPE-ARB'); fire(input, 'input');
      assertDeepEqual(codes(), ['OPE-ARB'], 'par N° OPE');
      setValue(input, 'ÉPSILON'); fire(input, 'input');
      assertDeepEqual(codes(), ['OPE-POOL'], 'sans tenir compte des accents ni de la casse');
      setValue(input, 'lab1'); fire(input, 'input');
      assertEqual(codes().length, 13, 'par structure (toutes les lignes du jeu sont installées chez LAB1)');
      setValue(input, 'nulle part'); fire(input, 'input');
      assertDeepEqual(codes(), []);
      });
      unloadPage();
    });

    it('filtre et recherche sont retenus par utilisateur (Preferences_Widget : Ope_filtre, Ope_recherche) : colonnes créées, valeurs enregistrées, valeurs réappliquées', async function () {
      await loadPage();
      const known = window.CoreGrist.knownColumns('Preferences_Widget');
      ['Ope_filtre', 'Ope_recherche'].forEach(column => assertTrue(!!known && known.has(column), `colonne ${column} créée dans Preferences_Widget`));
      window.__TEST_CALLS__.length = 0;
      click(chip('all'));
      const input = byId('opg-search');
      setValue(input, 'alpha'); fire(input, 'input');
      await waitFor(() => window.__TEST_CALLS__.some(call => call.type === 'UpdateRecord' && call.table === 'Preferences_Widget'), 'préférences enregistrées');
      const last = window.__TEST_CALLS__.filter(call => call.type === 'UpdateRecord' && call.table === 'Preferences_Widget').pop();
      assertEqual(last.fields.Ope_filtre, 'all');
      assertEqual(last.fields.Ope_recherche, 'alpha');
      unloadPage();
      // Réouverture (autre session) : ce que Grist a gardé.
      await loadPage();
      assertEqual(P().state().filter, 'all');
      assertEqual(P().state().search, 'alpha');
      assertEqual(byId('opg-search').value, 'alpha');
      assertDeepEqual(codes(), ['OPE-UNE']);
      assertEqual(chip('all').getAttribute('aria-pressed'), 'true');
      unloadPage();
    });

    it('un filtre enregistré illisible retombe sur « À typer »', async function () {
      await loadPage();
      click(chip('RH'));
      await P().open();
      unloadPage();
      window.__mockSetTable('Preferences_Widget', { id: [1], Email_utilisateur: [''], Ope_filtre: ['n\'importe quoi'], Ope_recherche: [''] });
      try { localStorage.setItem('suiviProjetInnovationS:prefsRowId', '1'); } catch (err) { /* ignore */ }
      await loadPage({ Preferences_Widget: [{ id: 1, Email_utilisateur: '', Ope_filtre: 'n\'importe quoi', Ope_recherche: '' }] });
      assertEqual(P().state().filter, 'todo');
      unloadPage();
    });
  });

  describe('Page OPE — écriture : valider, choisir à la main, annuler', function () {
    it('« Valider N cochées » écrit tous les types sûrs d\'un seul envoi groupé, après avoir créé la colonne ; ce qui est incertain n\'est pas écrit', async function () {
      await loadPage({ Lignes_OPE: NO_TYPE_COLUMN() });
      assertTrue(/^Écrit seulement le type de 9 lignes cochées\./.test(bulk().title) && /Rien n'est écrit dans l'import/.test(bulk().title), 'la bulle du bouton dit ce qu\'il écrit : ' + bulk().title);
      const sent = await recording(async () => { click(bulk()); await waitFor(() => typeWrites().length >= 9, 'types écrits'); });
      assertDeepEqual(sent.map(actions => actions.join('+')), ['AddColumn', 'BulkUpdateRecord'], 'la colonne est créée, puis une seule écriture groupée');
      const calls = window.__TEST_CALLS__.map(call => call.type);
      assertTrue(calls.indexOf('AddColumn') < calls.indexOf('UpdateRecord'), 'AddColumn avant l\'écriture');
      const column = window.__TEST_CALLS__.find(call => call.type === 'AddColumn');
      assertEqual(column.table, 'Lignes_OPE'); assertEqual(column.colId, 'Type_ligne_OPE'); assertEqual(column.colInfo.type, 'Choice');
      assertDeepEqual(written(), [
        [idOf('OPE-UNE'), 'Projet'], [idOf('OPE-ING'), 'RH'], [idOf('OPE-POOL'), 'RH'], [idOf('OPE-CONV'), 'Reversement'], [idOf('OPE-REV'), 'Reversement'],
        [idOf('OPE-FAM'), 'Projet'], [idOf('OPE-DEBUT'), 'Projet'], [idOf('OPE-PROL'), 'Projet'], [idOf('OPE-INGS'), 'RH']
      ].sort((a, b) => a[0] - b[0]));
      assertTrue(!stored(idOf('OPE-ARB')), 'à arbitrer : pas écrit');
      assertTrue(!stored(idOf('OPE-DEUX')), '2 projets : pas écrit');
      assertEqual(stored(idOf('OPE-POOL')), 'RH', 'la table du widget est à jour sans relecture');
      assertTrue(window.__TEST_CALLS__.length > 0 && window.__TEST_CALLS__.every(call => call.table === 'Lignes_OPE'), 'rien d\'autre n\'est écrit que Lignes_OPE : ni l\'import, ni les projets, ni les rapprochements : ' + JSON.stringify(Array.from(new Set(window.__TEST_CALLS__.map(call => call.table)))));
      assertTrue(window.__TEST_CALLS__.filter(call => call.type !== 'AddColumn').every(call => Object.keys(call.fields || {}).every(key => key === 'Type_ligne_OPE')), 'la seule colonne de données écrite est Type_ligne_OPE');
      unloadPage();
    });

    it('après la validation : les lignes sortent de « À typer », la bulle dit combien et propose « Annuler », les compteurs suivent', async function () {
      await loadPage();
      click(bulk());
      await waitFor(() => root().querySelector('.opg-toast'), 'bulle');
      assertDeepEqual(codes().sort(), ['OPE-ARB', 'OPE-DEUX', 'OPE-ORPH'], 'il ne reste à typer que le douteux et l\'orphelin');
      assertEqual(norm(root().querySelector('.opg-toast span').textContent), '9 OPE typées');
      assertEqual(norm(root().querySelector('[data-opg-undo]').textContent), 'Annuler');
      assertDeepEqual(['todo', 'RH', 'Projet', 'Reversement', 'all'].map(key => norm(chip(key).textContent)), ['À typer 3', 'RH 4', 'Projet 4', 'Reversement 2', 'Toutes 13']);
      assertTrue(bulk().disabled, 'plus rien de coché à valider');
      unloadPage();
    });

    it('décocher une ligne la laisse de côté ; la case de l\'en-tête coche ou décoche tous les types sûrs', async function () {
      await loadPage();
      const head = root().querySelector('[data-opg-head]');
      assertTrue(head.checked, 'tous les sûrs sont cochés : l\'en-tête l\'est');
      rowEl('OPE-POOL').querySelector('[data-opg-check]').click();
      assertEqual(norm(bulk().textContent), 'Valider 8 cochées');
      assertFalse(root().querySelector('[data-opg-head]').checked);
      click(bulk());
      await waitFor(() => typeWrites().length >= 8, 'types écrits');
      assertFalse(written().some(([id]) => id === idOf('OPE-POOL')), 'la ligne décochée n\'est pas écrite');
      assertEqual(typeWrites().length, 8);
      unloadPage();
      await loadPage();
      root().querySelector('[data-opg-head]').click();
      assertDeepEqual(checked(), [], 'l\'en-tête décoche tout');
      assertEqual(norm(bulk().textContent), 'Valider les cochées');
      assertTrue(bulk().disabled);
      root().querySelector('[data-opg-head]').click();
      assertDeepEqual(checked(), sureCodes, 'et recoche les sûrs seulement');
      unloadPage();
    });

    it('« Valider N cochées » ne touche que les lignes visibles : une ligne cochée mais cachée par la recherche ou le filtre n\'est jamais écrite', async function () {
      await loadPage();
      assertEqual(checked().length, 9, 'neuf lignes cochées d\'avance dans « À typer »');
      const input = byId('opg-search');
      setValue(input, 'epsilon'); fire(input, 'input');
      assertDeepEqual(codes(), ['OPE-POOL']);
      assertEqual(norm(bulk().textContent), 'Valider 1 cochée', 'le compteur ne compte que ce qui est à l\'écran');
      assertTrue(root().querySelector('[data-opg-head]').checked, 'l\'en-tête parle des lignes visibles');
      click(bulk());
      await waitFor(() => typeWrites().length === 1, 'écriture');
      assertDeepEqual(written(), [[idOf('OPE-POOL'), 'RH']], 'une seule ligne écrite, pas les huit autres cochées hors de l\'écran');
      window.__TEST_CALLS__.length = 0;
      setValue(byId('opg-search'), ''); fire(byId('opg-search'), 'input'); // la page a été redessinée après l'écriture : le champ est un nouvel élément
      assertEqual(norm(bulk().textContent), 'Valider 8 cochées', 'la recherche vidée, les autres sont toujours cochées');
      click(chip('RH'));
      assertTrue(bulk().disabled, 'filtre RH : rien à valider dans les lignes affichées (déjà typées)');
      click(bulk());
      await wait(30);
      assertEqual(typeWrites().length, 0, 'et un clic sur le bouton grisé n\'écrit rien');
      unloadPage();
    });

    it('« Valider » d\'une ligne n\'écrit que cette ligne ; l\'incertain se coche à la main et se valide comme les autres', async function () {
      await loadPage();
      click(rowEl('OPE-UNE').querySelector('[data-opg-ok]'));
      await waitFor(() => typeWrites().length === 1, 'une écriture');
      assertDeepEqual(written(), [[idOf('OPE-UNE'), 'Projet']]);
      assertEqual(norm(root().querySelector('.opg-toast span').textContent), 'OPE-UNE typée Projet');
      window.__TEST_CALLS__.length = 0;
      const arb = rowEl('OPE-ARB').querySelector('[data-opg-check]');
      arb.click();
      assertTrue(rowEl('OPE-ARB').querySelector('[data-opg-check]').checked);
      click(bulk());
      await waitFor(() => typeWrites().length >= 9, 'les autres types écrits');
      assertTrue(written().some(([id, type]) => id === idOf('OPE-ARB') && type === 'Reversement'), 'le type deviné de l\'incertain, une fois coché');
      unloadPage();
    });

    it('un clic sur le type voulu l\'écrit tout de suite (même sans type deviné) ; recliquer le type déjà posé n\'écrit rien ; on peut corriger une ligne déjà typée', async function () {
      await loadPage();
      click(rowEl('OPE-DEUX').querySelector('[data-opg-type$="|RH"]'));
      await waitFor(() => typeWrites().length === 1, 'écriture');
      assertDeepEqual(written(), [[idOf('OPE-DEUX'), 'RH']]);
      assertEqual(stored(idOf('OPE-DEUX')), 'RH');
      window.__TEST_CALLS__.length = 0;
      click(chip('all'));
      click(rowEl('OPE-DEUX').querySelector('[data-opg-type$="|RH"]'));
      await wait(30);
      assertEqual(typeWrites().length, 0, 'déjà RH : rien à écrire');
      click(rowEl('OPE-DEUX').querySelector('[data-opg-type$="|Reversement"]'));
      await waitFor(() => typeWrites().length === 1, 'correction');
      assertDeepEqual(written(), [[idOf('OPE-DEUX'), 'Reversement']]);
      assertEqual(rowEl('OPE-DEUX').querySelector('.opg-code [data-ope-type]').getAttribute('data-ope-type'), 'Reversement', 'le pictogramme suit');
      unloadPage();
    });

    it('la colonne existe déjà : elle n\'est pas recréée ; les lignes déjà typées sont lues', async function () {
      const rows = PAGE_LIGNES().map(item => Object.assign({}, item, { Type_ligne_OPE: item.id === 2 ? 'RH' : '' }));
      await loadPage({ Lignes_OPE: rows });
      assertEqual(codes().length, 12);
      assertFalse(codes().includes('OPE-ING'), 'OPE-ING est déjà RH');
      assertEqual(norm(chip('RH').textContent), 'RH 1');
      click(rowEl('OPE-UNE').querySelector('[data-opg-ok]'));
      await waitFor(() => typeWrites().length === 1, 'écriture');
      assertEqual(window.__TEST_CALLS__.filter(call => call.type === 'AddColumn' && call.table === 'Lignes_OPE').length, 0, 'colonne déjà là');
      unloadPage();
    });

    it('Annuler (la bulle) remet le type d\'avant sur toutes les lignes de la validation ; Ctrl+Z fait de même', async function () {
      await loadPage();
      click(bulk());
      await waitFor(() => root().querySelector('[data-opg-undo]'), 'bulle');
      window.__TEST_CALLS__.length = 0;
      click(root().querySelector('[data-opg-undo]'));
      await waitFor(() => typeWrites().length === 9, 'annulation écrite');
      assertTrue(typeWrites().every(call => call.fields.Type_ligne_OPE === ''), 'le type d\'avant : vide');
      assertEqual(stored(idOf('OPE-POOL')), '');
      assertEqual(codes().length, 12, 'les 12 lignes sont de retour dans « À typer »');
      assertEqual(norm(root().querySelector('.opg-toast span').textContent), 'Annulé');
      assertEqual(root().querySelector('[data-opg-undo]'), null, 'et plus rien à annuler');
      // Ctrl+Z : annule la validation suivante.
      click(rowEl('OPE-UNE').querySelector('[data-opg-ok]'));
      await waitFor(() => stored(idOf('OPE-UNE')) === 'Projet', 'validation');
      window.__TEST_CALLS__.length = 0;
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
      await waitFor(() => stored(idOf('OPE-UNE')) === '', 'annulation au clavier');
      assertDeepEqual(written(), [[idOf('OPE-UNE'), '']]);
      unloadPage();
    });

    it('Ctrl+Z ne vole pas la touche à un champ de saisie, ni quand la page n\'est pas affichée', async function () {
      await loadPage();
      await shown(async () => {
      click(rowEl('OPE-UNE').querySelector('[data-opg-ok]'));
      await waitFor(() => stored(idOf('OPE-UNE')) === 'Projet', 'validation');
      window.__TEST_CALLS__.length = 0;
      const input = byId('opg-search');
      input.focus();
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
      await wait(30);
      assertEqual(typeWrites().length, 0, 'dans le champ de recherche, Ctrl+Z reste celui du champ');
      input.blur();
      byId('view-ope').classList.add('hidden');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
      await wait(30);
      assertEqual(typeWrites().length, 0, 'page cachée : rien');
      });
      unloadPage();
    });

    it('Grist refuse l\'écriture : le message le dit, rien n\'est marqué comme typé, aucune annulation à proposer', async function () {
      await loadPage();
      const original = window.grist.docApi.applyUserActions;
      window.grist.docApi.applyUserActions = async function (actions) {
        if (actions.some(action => action[0] === 'BulkUpdateRecord')) throw new Error('Droits insuffisants');
        return original.apply(this, arguments);
      };
      try {
        click(bulk());
        await waitFor(() => root().querySelector('.opg-toast'), 'bulle d\'erreur');
      } finally { window.grist.docApi.applyUserActions = original; }
      assertIncludes(norm(root().querySelector('.opg-toast span').textContent), 'Écriture impossible');
      assertEqual(root().querySelector('[data-opg-undo]'), null);
      assertTrue(!stored(idOf('OPE-POOL')), 'rien n\'a changé dans la table du widget');
      assertEqual(codes().length, 12, 'toutes les lignes restent à typer');
      unloadPage();
    });
  });

  // ===========================================================================================================
  // L'icône là où un N° OPE s'affiche
  const WIRE_LIGNES = () => [
    ligne(1, 'OPE-RH', { Type_ligne_OPE: 'RH', totalCPConsomme: 100, Consomme_AE: 100, Montant_attribue: 1000, Attribue_2026: 1000 }),
    ligne(2, 'OPE-PRJ', { Type_ligne_OPE: 'Projet', totalCPConsomme: 100, Consomme_AE: 100, Montant_attribue: 1000, Attribue_2026: 1000 }),
    ligne(3, 'OPE-SANS', { totalCPConsomme: 100, Consomme_AE: 100, Montant_attribue: 1000, Attribue_2026: 1000 })
  ];
  const WIRE_PROJETS = () => [proj(1, 'UNE', { Ligne_OPE: ['L', 1] }), proj(2, 'DEUX', { Ligne_OPE: ['L', 2], Ligne_OPE_2: ['L', 3], c2026_M10_Fonctionnement: 1000, c2026_M10_Fonctionnement_2: 1000 })];
  const typeOfButton = el => { const icon = el.querySelector('[data-ope-type]'); return icon ? icon.getAttribute('data-ope-type') : ''; };

  describe('Type des lignes OPE — l\'icône à côté du N° OPE, partout', function () {
    it('Dashboard : à côté du N° OPE de chaque ligne du projet, le texte du bouton ne change pas ; sans type, pas d\'icône', async function () {
      const D = window.DashboardPage, list = byId('db-list');
      window.__mockSetTable('Projets', columnar(WIRE_PROJETS()));
      window.__mockSetTable('Programmes', columnar([{ id: 1, Programme: 'P1' }]));
      window.__mockSetTable('Lignes_OPE', columnar(WIRE_LIGNES()));
      window.__mockSetTable('Depenses_OPE', columnar([]));
      window.__mockSetTable('_grist_Tables', { id: [1], tableId: ['Projets'] });
      window.__mockSetTable('_grist_Tables_column', { id: [], parentId: [], colId: [], type: [], widgetOptions: [], description: [] });
      const tables = await window.CoreGrist.loadAllTables();
      Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
      D.resetState(); D.resetPrefsRow(); D.state.engine = 'maison'; D.state.years = null;
      byId('view-dashboard').classList.remove('hidden');
      window.renderDashboard();
      await waitFor(() => D.state.expensesState === 'ready', 'dépenses lues');
      Array.from(list.querySelectorAll('.db-vhead')).forEach(head => { if (head.getAttribute('aria-expanded') === 'false') click(head); });
      const prow = acr => Array.from(list.querySelectorAll('.db-prow:not(.db-kid)')).find(row => row.querySelector('.db-acr').textContent === acr);
      click(prow('UNE').querySelector('[data-db-exp]'));
      const single = list.querySelector('.db-orow [data-db-ope-open]');
      assertEqual(single.textContent, 'OPE-RH');
      assertEqual(typeOfButton(single), 'RH');
      click(prow('DEUX').querySelector('[data-db-exp]'));
      const multi = Array.from(prow('DEUX').nextElementSibling.querySelectorAll('.db-orow [data-db-ope-open]'));
      assertDeepEqual(multi.map(el => el.textContent), ['OPE-PRJ', 'OPE-SANS']);
      assertDeepEqual(multi.map(typeOfButton), ['Projet', '']);
      byId('view-dashboard').classList.add('hidden'); D.resetState(); D.resetPrefsRow();
    });

    it('Installation des fonds : à côté du N° OPE de la carte projet', async function () {
      const lignes = [ligne(1, 'OPE-2026-001', { Type_ligne_OPE: 'Reversement' }), ligne(2, 'OPE-2026-002'), ligne(3, 'OPE-2026-003', { Type_ligne_OPE: 'RH' })];
      window.__mockSetTable('Lignes_OPE', columnar(lignes.map((item, i) => Object.assign(item, { installe_chez: i + 1 }))));
      const tables = await window.CoreGrist.loadAllTables();
      Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
      window.renderInstallation();
      const button = ope => document.querySelector(`#install-zones [data-open-ope="${ope}"]`);
      const first = button(1);
      assertTrue(!!first, 'carte du projet qui porte la ligne 1');
      assertEqual(typeOfButton(first), 'Reversement');
      assertIncludes(norm(first.textContent), 'OPE n°OPE-2026-001', 'le libellé ne change pas');
      const third = button(3);
      assertEqual(typeOfButton(third), 'RH');
    });

    it('Fiche projet : l\'icône du type est à gauche de la ligne OPE choisie, et disparaît quand la ligne n\'en a pas ou qu\'on la retire', async function () {
      window.__mockSetTable('Lignes_OPE', columnar([ligne(1, 'OPE-2026-001', { Type_ligne_OPE: 'RH' }), ligne(2, 'OPE-2026-002'), ligne(3, 'OPE-2026-003')]));
      const tables = await window.CoreGrist.loadAllTables();
      Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
      const projects = window.CoreState.getTable('Projets');
      window.ProjectModal.open(projects.find(item => item.id === 10));
      const input = document.querySelector('#cp-project-modal [data-ref="Ligne_OPE"]');
      const slot = () => input.closest('.cp-ref-control').querySelector('.cp-ref-ty');
      assertTrue(!!slot(), 'emplacement de l\'icône dans le champ Ligne OPE');
      assertEqual(input.value.includes('OPE-2026-001'), true);
      assertEqual(slot().querySelector('[data-ope-type]').getAttribute('data-ope-type'), 'RH');
      assertTrue(input.closest('.cp-ref').classList.contains('cp-ref-typed'));
      window.ProjectModal.open(projects.find(item => item.id === 11));
      const input2 = document.querySelector('#cp-project-modal [data-ref="Ligne_OPE"]');
      assertEqual(input2.closest('.cp-ref-control').querySelector('.cp-ref-ty').innerHTML, '', 'ligne sans type : pas d\'icône');
      assertFalse(input2.closest('.cp-ref').classList.contains('cp-ref-typed'));
      assertEqual(document.querySelectorAll('#cp-project-modal [data-ref="Programme"]').length === 0 || !document.querySelector('#cp-project-modal [data-ref="Programme"]').closest('.cp-ref-control').querySelector('.cp-ref-ty'), true, 'seul le champ Ligne OPE porte l\'emplacement');
    });

    it('Contrôle de gestion : à côté du N° OPE de chaque dossier', async function () {
      const CG = window.ControlGestionPage, D = window.DashboardPage;
      const ope = (id, code, extra) => Object.assign({ id, N_OPE: code, installe_chez: 1, Consomme_AE: 100, totalCPConsomme: 100, Disponible_AE: 100, Disponible_CP: 100, Montant_attribue: 200, Attribue_2026: 200, Date_maj_conso: UTC(2026, 12, 4) }, extra);
      const tables = {
        Projets: [proj(1, 'UNE', { Ligne_OPE: ['L', 1], c2026_M10_Fonctionnement: 200 }), proj(2, 'DEUX', { Ligne_OPE: ['L', 2], c2026_M10_Fonctionnement: 200 })],
        Programmes: [{ id: 1, Programme: 'P1' }], Lignes_OPE: [ope(1, 'OPE-RH', { Type_ligne_OPE: 'RH' }), ope(2, 'OPE-SANS')], Depenses_OPE: []
      };
      Object.entries(tables).forEach(([name, rows]) => window.__mockSetTable(name, columnar(rows)));
      window.__mockSetTable('_grist_Tables', { id: [1], tableId: ['Projets'] });
      window.__mockSetTable('_grist_Tables_column', { id: [], parentId: [], colId: [], type: [], widgetOptions: [], description: [] });
      await window.CoreGrist.loadColumnDescriptions();
      const loaded = await window.CoreGrist.loadAllTables();
      Object.entries(loaded).forEach(([name, data]) => window.CoreState.setTable(name, data));
      D.resetState(); D.resetPrefsRow(); CG.resetState();
      D.state.engine = 'maison';
      await CG.open();
      await waitFor(() => CG.state.status === 'ready' && !!(byId('cg-tbl') && byId('cg-tbl').querySelector('tr.cg-main')), 'page contrôle de gestion affichée');
      const cell = code => Array.from(byId('cg-tbl').querySelectorAll('tr.cg-main .cg-code')).find(el => norm(el.textContent).replace(/^›\s*/, '') === code);
      assertTrue(!!cell('OPE-RH') && !!cell('OPE-SANS'), 'les deux dossiers sont listés avec leur N° OPE inchangé');
      assertEqual(typeOfButton(cell('OPE-RH')), 'RH');
      assertEqual(typeOfButton(cell('OPE-SANS')), '');
      byId('view-controle-gestion').classList.add('hidden'); CG.resetState(); D.resetState(); D.resetPrefsRow();
    });
  });
})();
