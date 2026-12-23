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
      assertEqual(same.guess, 'Projet'); assertEqual(same.why, 'Même projet', 'même nom : la réattribution est de la famille (deux lignes de projet, un seul projet pour le type)');
      assertEqual(same.projects.length, 2, 'mais les deux lignes de projet restent listées');
      assertEqual(same.families, 1, 'une famille');
      assertDeepEqual(same.projects.map(item => item.kind), ['Initiale', 'Réattribution'], 'chaque ligne dit ce qu\'elle est');
      assertEqual(rowFor(compute(), 'OPE-POOL').families, 3);
      const child = rowFor(compute(), 'OPE-PROL');
      assertEqual(child.guess, 'Projet'); assertEqual(child.why, 'Même projet', 'prolongation rattachée à son parent (Projet_Parent_le_cas_echeant_)');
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
    window.grist.docApi.applyUserActions = async function (actions) { if (!actions.every(action => action[1] === 'Preferences_Widget')) sent.push(actions.map(action => action[0])); return original.apply(this, arguments); }; // les préférences (écrites après un délai) ne comptent pas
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
      assertTrue(!!bulk().closest('.opg-bar'), '« Valider N cochées » est dans la barre du bas');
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
      // un projet et sa réattribution : deux lignes de Projets portent l'OPE → « 2 projets » (jamais le nom du projet en tête, puis encore dans la liste), la liste nomme chacune une fois avec son type ;
      // « Pourquoi » dit « Même projet » (le type se déduit d'un seul projet)
      const family = rowEl('OPE-FAM');
      assertEqual(norm(family.querySelector('[data-opg-toggle]').textContent), '2 projets');
      click(family.querySelector('[data-opg-toggle]'));
      assertDeepEqual(Array.from(rowEl('OPE-FAM').querySelectorAll('.opg-det > div')).map(el => parts(el)), ['MU | Initiale', 'MU | Réattribution']);
      assertEqual(norm(rowEl('OPE-FAM').querySelector('.opg-why').textContent), 'Même projet');
      assertEqual(norm(rowEl('OPE-UNE').querySelector('[data-opg-project]').textContent), 'ALPHA');
      assertEqual(norm(rowEl('OPE-ORPH').querySelector('.opg-pj').textContent), 'Aucun projet');
      unloadPage();
    });

    // Règle d'Antoine (08/12) : « un projet ne doit jamais apparaître deux fois » sur une ligne (« Dispositif coup de pousse ^ » puis, dépliée, « Dispositif coup de pousse » encore).
    it('aucun projet n\'est listé deux fois sur une ligne : l\'en-tête dit « N projets » (jamais le nom d\'un projet de la liste), la liste nomme chaque projet une fois ; une OPE portée dans deux colonnes du même projet ne le compte qu\'une fois', async function () {
      await loadPage({ Projets: LOGIC_PROJETS().concat([proj(30, 'DOUBLE', { Ligne_OPE: ['L', 1], Ligne_OPE_2: ['L', 1] }), proj(31, 'PROLONG', { Ligne_OPE: ['L', 1], Type_projet: 'prolongation', Projet_Parent_le_cas_echeant_: 30 })]) });
      const logicRows = window.OpeTypesLogic.compute({ lignes: window.CoreState.getTable('Lignes_OPE'), projets: window.CoreState.getTable('Projets') }).rows;
      logicRows.forEach(row => assertEqual(new Set(row.projects.map(item => item.id)).size, row.projects.length, `${row.code || row.id} : un projet est listé deux fois dans les données de la ligne`));
      const mixed = logicRows.find(row => row.projects.some(item => item.id === 30));
      assertEqual(mixed.projects.filter(item => item.id === 30).length, 1, 'DOUBLE porte la ligne dans OPE 1 et OPE 2 : une seule fois');
      click(chip('all'));
      Array.from(root().querySelectorAll('[data-opg-row]')).forEach(el => {
        const code = el.querySelector('[data-opg-ope-open]').textContent;
        const toggle = el.querySelector('[data-opg-toggle]');
        if (toggle) {
          assertTrue(/^\d+ projets$/.test(norm(toggle.textContent)), `${code} : plusieurs projets → « N projets », pas le nom d'un projet : « ${norm(toggle.textContent)} »`);
          click(toggle);
        }
        const open = rowEl(code);
        const shown = Array.from(open.querySelectorAll('[data-opg-project]')).map(item => item.getAttribute('data-opg-project'));
        assertEqual(new Set(shown).size, shown.length, `${code} : un projet est affiché deux fois à l'écran (${shown.join(', ')})`);
        const header = open.querySelector('.opg-pj'), list = open.querySelector('.opg-det');
        if (list) assertTrue(!Array.from(list.querySelectorAll('[data-opg-project]')).some(item => norm(header.textContent) === norm(item.textContent)), `${code} : l'en-tête répète le nom d'un projet de la liste`);
      });
      const trois = rowEl('OPE-UNE');
      assertEqual(norm(trois.querySelector('[data-opg-toggle]').textContent), '3 projets', 'ALPHA + DOUBLE (porté deux fois) + PROLONG = 3 projets, pas 4');
      assertEqual(trois.querySelectorAll('.opg-det [data-opg-project]').length, 3);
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

    it('le « ? » (en-tête « Pourquoi / Reversé à ») dit les règles de déduction et ce que montre « Reversé à » (cinq lignes) et se ferme sur Échap', async function () {
      await loadPage();
      assertEqual(root().querySelector('.opg-pop'), null);
      click(root().querySelector('[data-opg-help]'));
      const rules = Array.from(root().querySelectorAll('.opg-pop > div')).map(el => norm(el.querySelector('b').textContent));
      assertDeepEqual(rules, ['Reversement', 'RH', 'Projet', 'À choisir', 'Reversé à']);
      assertEqual(root().querySelector('[data-opg-help]').getAttribute('aria-expanded'), 'true');
      root().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      assertEqual(root().querySelector('.opg-pop'), null);
      unloadPage();
    });

    it('un document sans ligne OPE : un message, pas un tableau vide ; une page qui ne se charge pas dit pourquoi', async function () {
      await loadPage({ Lignes_OPE: [] });
      assertIncludes(norm(root().textContent), 'Aucune ligne OPE dans ce document.');
      assertEqual(bulk(), null, 'rien à valider : pas de barre du bas');
      unloadPage();
    });
  });

  // Mise en page : le squelette de test est caché ; on l'affiche avec les feuilles du widget, réglé sur la largeur d'une fenêtre de 1 100 px (tableau de 1 052 px, marges de la page retirées).
  async function atWidth1100(run) {
    const host = byId('app-dom'), before = host.getAttribute('style');
    const style = document.createElement('style');
    style.textContent = (await Promise.all(['../css/fonts.css', '../style.css', '../kanban.css', '../css/ope.css'].map(async url => (await fetch(url, { cache: 'no-store' })).text()))).join('\n');
    document.head.appendChild(style);
    // La vraie police du widget (Manrope, hébergée dans le dépôt) : la mesure ne dépend plus de la police de la machine (Inter en local, DejaVu Sans sur la CI).
    await Promise.all([500, 600, 700, 800].map(weight => document.fonts.load(`${weight} 13px Manrope`)));
    await document.fonts.ready;
    if (!document.fonts.check('700 13px Manrope')) throw new Error('police Manrope introuvable : la mesure de mise en page serait faussée');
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

  describe('Page OPE — mise en page à 1 100 px : Programme, % consommé, Reversé à, panneaux, barre du bas, défilement de côté', function () {
    it('toutes les colonnes tiennent à 1 100 px (même avec des noms très longs, plusieurs programmes, des établissements), aucun panneau ne déborde, la barre de filtres reste sur une ligne', async function () {
      const real = window.OpeReversement.targetsOf, realFin = window.DashboardPage.bailleurMode();
      window.OpeReversement.targetsOf = () => [{ id: 1, table: 'Structures', name: 'DIESE', source: 'reverse_a' }, { id: 5, table: 'Etablissements', name: 'Université de Bordeaux Montaigne', source: 'affecte' }, { id: 6, table: 'Etablissements', name: 'INRAE', source: 'affecte' }];
      try {
        const longProg = 'Programme d\'investissements d\'avenir Nouvelle-Aquitaine volet 2';
        await loadColPage({
          Programmes: [{ id: 1, Programme: longProg }, { id: 2, Programme: 'SAT' }, { id: 3, Programme: 'Ingénierie' }],
          Projets: COL_PROJETS().concat([proj(8, 'THETA', { Programme: 3, Ligne_OPE: ['L', 3] })]),
          Lignes_OPE: COL_LIGNES().map(item => (item.id === 1 ? Object.assign({}, item, { Type_ligne_OPE: 'Reversement' }) : (item.id === 9 ? Object.assign({}, item, { Date_fin_OPE: UTC(2027, 8, 31) }) : item)))
        });
        installDeletionMeta();
        window.DashboardPage.setBailleurs('both'); P().render();
        await atWidth1100(async () => {
          const card = () => root().querySelector('.opg-card');
          const check = label => {
            const rows = Array.from(root().querySelectorAll('.opg-rg'));
            assertTrue(rows.length >= 10, `${label} : en-tête et lignes mesurés (${rows.length})`);
            rows.forEach(row => {
              const cells = Array.from(row.children), box = row.getBoundingClientRect();
              cells.forEach((cell, i) => {
                const r = cell.getBoundingClientRect();
                const who = (row.querySelector('[data-opg-ope-open]') || {}).textContent || 'en-tête';
                assertTrue(r.right <= box.right + 0.5, `${label} : cellule ${i} (${who}) dans la ligne`);
                assertTrue(cell.scrollWidth <= cell.clientWidth + 1, `${label} : cellule ${i} (${cell.textContent.trim().slice(0, 24) || 'vide'}, ${who}) déborde de sa colonne : ${cell.scrollWidth} > ${cell.clientWidth} px`);
                if (i + 1 < cells.length && (cell.textContent.trim() || cell.querySelector('button, svg'))) {
                  const next = cells[i + 1].getBoundingClientRect();
                  assertTrue(r.right <= next.left + 0.5 || (cells[i + 1].children.length === 0 && !cells[i + 1].textContent.trim()), `${label} : la cellule ${i} (${cell.textContent.trim().slice(0, 24)}) mord sur la suivante`);
                }
              });
            });
          };
          assertTrue(Math.abs(card().getBoundingClientRect().width - 1052) < 1.5, 'carte à 1 052 px : ' + card().getBoundingClientRect().width);
          assertTrue(card().scrollWidth <= card().clientWidth, 'à 1 100 px le tableau ne défile pas de côté (' + card().scrollWidth + ' > ' + card().clientWidth + ')');
          assertTrue(root().querySelector('.opg-band').getBoundingClientRect().height <= 70, 'la barre (recherche, types, lignes vides, financeur) tient sur une ligne : ' + root().querySelector('.opg-band').getBoundingClientRect().height + ' px');
          click(chip('all'));
          check('toutes les lignes');
          const name = rowEl('OPE-DEUX').querySelector('.opg-pg > span');
          assertTrue(!!name, 'le programme est dans sa colonne');
          const long = Array.from(root().querySelectorAll('.opg-pg .opg-nm')).find(el => el.textContent === longProg);
          assertTrue(!!long && long.title === longProg, 'un nom de programme très long garde son nom en entier au survol');
          assertTrue(long.scrollWidth <= long.clientWidth + 1 && getComputedStyle(long).textOverflow !== 'ellipsis' && getComputedStyle(long).whiteSpace === 'normal', 'et se lit en entier : il passe à la ligne, il n\'est pas coupé (' + long.scrollWidth + ' > ' + long.clientWidth + ')');
          assertTrue(long.getBoundingClientRect().height > 30, 'sur plusieurs lignes : ' + Math.round(long.getBoundingClientRect().height) + ' px');
          const rev = rowEl('OPE-FARE').querySelector('.opg-rv');
          assertTrue(!!rev && rev.getBoundingClientRect().right <= rowEl('OPE-FARE').querySelector('.opg-act').getBoundingClientRect().left + 0.5, 'les établissements restent dans leur colonne, sans mordre sur les actions');
          // panneaux : montants, refus, confirmation
          click(rowEl('OPE-DEPASSE').querySelector('.opg-pc'));
          let pn = rowEl('OPE-DEPASSE').querySelector('.opg-pn');
          const inside = el => { const r = el.getBoundingClientRect(), c = card().getBoundingClientRect(); return r.left >= c.left - 0.5 && r.right <= c.right + 0.5; };
          assertTrue(!!pn && inside(pn) && pn.scrollWidth <= pn.clientWidth + 1, 'panneau des montants dans la carte');
          click(rowEl('OPE-FARE').querySelector('[data-opg-del]'));
          await waitFor(() => rowEl('OPE-FARE').querySelector('[data-opg-del-ok]'), 'confirmation de suppression');
          pn = rowEl('OPE-FARE').querySelector('.opg-pn');
          assertTrue(!!pn && inside(pn) && pn.scrollWidth <= pn.clientWidth + 1, 'panneau de confirmation (montants rappelés) dans la carte');
          assertEqual(Array.from(pn.querySelectorAll('button')).length, 3, 'supprimer, retirer du projet, garder');
          assertTrue(Array.from(pn.querySelectorAll('button')).every(inside), 'ses boutons aussi');
          click(pn.querySelector('[data-opg-del-no]'));
          // barre du bas, accrochée au bas de l'écran
          const bar = root().querySelector('.opg-bar');
          assertTrue(!!bar && getComputedStyle(bar).position === 'sticky', 'la barre d\'actions reste accrochée en bas');
          assertTrue(bar.scrollWidth <= bar.clientWidth + 1 && bar.getBoundingClientRect().height <= 60, 'et tient sur une ligne : ' + bar.getBoundingClientRect().height + ' px');
          // plus étroit : la carte défile de côté, les colonnes gardent leur largeur
          const host = byId('app-dom');
          host.style.width = (parseFloat(host.style.width) - 240) + 'px';
          assertTrue(card().scrollWidth > card().clientWidth, 'plus étroit : la carte défile de côté (' + card().scrollWidth + ' > ' + card().clientWidth + ')');
          assertEqual(getComputedStyle(card()).overflowX, 'auto');
          assertTrue(root().querySelector('.opg-hd').getBoundingClientRect().width >= 1040 - 0.5, 'l\'en-tête garde sa largeur : ' + root().querySelector('.opg-hd').getBoundingClientRect().width);
          check('carte étroite');
        });
      } finally { window.OpeReversement.targetsOf = real; window.DashboardPage.setBailleurs(realFin); unloadPage(); }
    });

    it('les petites fenêtres de l\'en-tête (filtre des programmes, aide) restent à l\'écran, même quand la carte défile de côté', async function () {
      await loadColPage();
      await atWidth1100(async () => {
        click(root().querySelector('[data-opg-prog-pop]'));
        let pop = root().querySelector('.opg-pgpop'), r = pop.getBoundingClientRect();
        assertEqual(getComputedStyle(pop).position, 'fixed', 'posée par rapport à l\'écran : la carte ne la coupe pas');
        assertTrue(r.left >= 0 && r.right <= window.innerWidth + 0.5 && r.width > 100, 'dans la fenêtre : ' + Math.round(r.left) + '→' + Math.round(r.right));
        click(root().querySelector('[data-opg-help]'));
        pop = root().querySelector('.opg-pop'); r = pop.getBoundingClientRect();
        assertEqual(root().querySelector('.opg-pgpop'), null, 'une seule fenêtre à la fois');
        assertEqual(getComputedStyle(pop).position, 'fixed');
        assertTrue(r.left >= 0 && r.right <= window.innerWidth + 0.5, 'l\'aide aussi reste dans la fenêtre : ' + Math.round(r.left) + '→' + Math.round(r.right));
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
      assertIncludes(norm(root().textContent), 'Aucune OPE ne correspond à ces filtres.');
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
      // Une écriture des préférences du Dashboard encore en attente (autre test) ne compte pas : on lit celle de la page OPE.
      const opePrefs = () => window.__TEST_CALLS__.filter(call => call.type === 'UpdateRecord' && call.table === 'Preferences_Widget' && 'Ope_filtre' in call.fields);
      await waitFor(() => opePrefs().some(call => call.fields.Ope_recherche === 'alpha'), 'préférences OPE enregistrées');
      const last = opePrefs().pop();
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
      const said = norm(root().querySelector('.opg-bar .opg-bt').textContent);
      assertTrue(/^Écrit seulement le type/.test(said) && /rien n'est modifié dans l'import ni dans les projets/.test(said), 'la barre du bas dit ce que « Valider » écrit : ' + said);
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
      assertEqual(bulk(), null, 'plus rien de coché à valider : la barre du bas disparaît');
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
      assertEqual(bulk(), null, 'rien de coché : la barre du bas disparaît (pas de bouton grisé)');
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
      assertEqual(bulk(), null, 'filtre RH : rien à valider dans les lignes affichées (déjà typées), donc pas de bouton');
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

    it('un clic sur le type voulu l\'écrit tout de suite (même sans type deviné) ; on peut corriger une ligne déjà typée (recliquer le type posé le RETIRE : test dédié plus bas)', async function () {
      await loadPage();
      click(rowEl('OPE-DEUX').querySelector('[data-opg-type$="|RH"]'));
      await waitFor(() => typeWrites().length === 1, 'écriture');
      assertDeepEqual(written(), [[idOf('OPE-DEUX'), 'RH']]);
      assertEqual(stored(idOf('OPE-DEUX')), 'RH');
      window.__TEST_CALLS__.length = 0;
      click(chip('all'));
      click(rowEl('OPE-DEUX').querySelector('[data-opg-type$="|Reversement"]'));
      await waitFor(() => typeWrites().length === 1, 'correction');
      assertDeepEqual(written(), [[idOf('OPE-DEUX'), 'Reversement']]);
      assertEqual(rowEl('OPE-DEUX').querySelector('.opg-code [data-ope-type]').getAttribute('data-ope-type'), 'Reversement', 'le pictogramme suit');
      unloadPage();
    });

    // Antoine, 10/12/2026 : « il faudrait pouvoir dé-typer une OPE pour la rebasculer dans « À typer » ». Recliquer le pictogramme du type posé le retire.
    const countOf = key => Number((norm(chip(key).textContent).match(/(\d+)$/) || [0, 0])[1]);
    const TYPED_THREE = { 'OPE-UNE': 'Projet', 'OPE-ING': 'Reversement', 'OPE-TYPEE': 'RH' };
    const typedLignes = () => PAGE_LIGNES().map(item => (TYPED_THREE[item.N_OPE] ? Object.assign({}, item, { Type_ligne_OPE: TYPED_THREE[item.N_OPE] }) : item));
    const snapshot = () => window.CoreState.getTable('Lignes_OPE').map(row => [row.id, row.Type_ligne_OPE || '']);

    it('recliquer le type posé le retire, pour chacun des trois types : une seule écriture « vide » sur cette ligne, la ligne revient dans « À typer » (compteurs justes), aucune autre ligne ne bouge ; « Annuler » rétablit le type', async function () {
      await loadPage({ Lignes_OPE: typedLignes() });
      click(chip('all'));
      for (const [code, type] of Object.entries(TYPED_THREE)) {
        const id = idOf(code), todoBefore = countOf('todo'), typeBefore = countOf(type), others = snapshot().filter(([rowId]) => rowId !== id);
        window.__TEST_CALLS__.length = 0;
        const button = rowEl(code).querySelector(`[data-opg-type$="|${type}"]`);
        assertEqual(button.getAttribute('aria-pressed'), 'true', `${code} : ${type} est le type posé`);
        assertIncludes(button.getAttribute('title'), 'un clic retire le type', 'le bouton dit qu\'un clic retire le type');
        click(button);
        await waitFor(() => typeWrites().length === 1, `écriture pour ${code}`);
        assertDeepEqual(written(), [[id, '']], `${code} : une seule écriture, le type vide`);
        assertEqual(stored(id), '', `${code} : le type est retiré dans la table du widget`);
        assertDeepEqual(snapshot().filter(([rowId]) => rowId !== id), others, `${code} : aucune autre ligne ne change`);
        assertEqual(rowEl(code).querySelector('.opg-code [data-ope-type]'), null, `${code} : plus de pictogramme devant le N° OPE`);
        assertEqual(rowEl(code).querySelector('[data-opg-type][aria-pressed="true"]'), null, `${code} : plus aucun bouton de type enfoncé`);
        assertTrue(!!rowEl(code).querySelector('.opg-unt'), `${code} : l'icône « à choisir » est de retour`);
        assertFalse(rowEl(code).querySelector('[data-opg-check]').checked, `${code} : revient décochée (« Valider N cochées » ne la retape pas d'office)`);
        assertEqual(countOf('todo'), todoBefore + 1, 'une ligne de plus dans « À typer »');
        assertEqual(countOf(type), typeBefore - 1, `une ligne de moins dans « ${type} »`);
        assertIncludes(norm(root().querySelector('.opg-toast span').textContent), `${code} : type ${type} retiré, la ligne est dans « À typer »`);
        click(chip('todo'));
        assertTrue(codes().includes(code), `${code} est listée dans « À typer »`);
        click(chip('all'));
        window.__TEST_CALLS__.length = 0;
        click(root().querySelector('[data-opg-undo]'));
        await waitFor(() => typeWrites().length === 1, `annulation pour ${code}`);
        assertDeepEqual(written(), [[id, type]], `${code} : « Annuler » remet ${type}`);
        assertEqual(stored(id), type);
        assertEqual(rowEl(code).querySelector('[data-opg-type][aria-pressed="true"]').getAttribute('data-opg-type'), `${id}|${type}`);
        assertEqual(countOf('todo'), todoBefore, 'les compteurs sont revenus');
      }
      unloadPage();
    });

    it('dans le filtre du type, la ligne dé-typée quitte la liste (la bulle dit où elle est) ; Ctrl+Z la ramène', async function () {
      await loadPage({ Lignes_OPE: typedLignes() });
      click(chip('RH'));
      assertTrue(codes().includes('OPE-TYPEE'));
      click(rowEl('OPE-TYPEE').querySelector('[data-opg-type$="|RH"]'));
      await waitFor(() => typeWrites().length === 1, 'écriture');
      assertFalse(codes().includes('OPE-TYPEE'), 'la ligne n\'est plus dans « RH »');
      assertEqual(countOf('RH'), 0);
      assertIncludes(norm(root().querySelector('.opg-toast span').textContent), 'la ligne est dans « À typer »');
      window.__TEST_CALLS__.length = 0;
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
      await waitFor(() => stored(idOf('OPE-TYPEE')) === 'RH', 'Ctrl+Z');
      assertDeepEqual(written(), [[idOf('OPE-TYPEE'), 'RH']]);
      assertTrue(codes().includes('OPE-TYPEE'), 'revenue dans « RH »');
      unloadPage();
    });

    it('Grist refuse le retrait : l\'erreur exacte est affichée, le type reste posé, « Réessayer » refait le geste', async function () {
      await loadPage({ Lignes_OPE: typedLignes() });
      click(chip('all'));
      const original = window.grist.docApi.applyUserActions;
      window.grist.docApi.applyUserActions = async function (actions) {
        if (actions.some(action => action[0] === 'BulkUpdateRecord')) throw new Error('Droits insuffisants');
        return original.apply(this, arguments);
      };
      try {
        click(rowEl('OPE-TYPEE').querySelector('[data-opg-type$="|RH"]'));
        await waitFor(() => root().querySelector('[data-opg-retry]'), 'message d\'erreur avec « Réessayer »');
      } finally { window.grist.docApi.applyUserActions = original; }
      assertIncludes(norm(root().querySelector('.opg-toast span').textContent), 'Écriture impossible');
      assertIncludes(norm(root().querySelector('.opg-toast span').textContent), 'Droits insuffisants');
      assertEqual(stored(idOf('OPE-TYPEE')), 'RH', 'le type n\'a pas bougé');
      assertEqual(root().querySelector('[data-opg-undo]'), null, 'rien à annuler');
      window.__TEST_CALLS__.length = 0;
      click(root().querySelector('[data-opg-retry]'));
      await waitFor(() => stored(idOf('OPE-TYPEE')) === '', 'nouvel essai');
      assertDeepEqual(written(), [[idOf('OPE-TYPEE'), '']]);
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
      assertIncludes(norm(first.textContent), 'OPE-2026-001 · LAB1', 'le libellé ne change pas');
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
      await waitFor(() => CG.state.status === 'ready' && !!(byId('cg-tbl') && byId('cg-tbl').querySelector('tr.cg-prog')), 'page contrôle de gestion affichée');
      byId('cg-root').querySelector('[data-cg-pgall]').click(); // programmes repliés à l'ouverture : « Tout déplier »
      const cell = code => Array.from(byId('cg-tbl').querySelectorAll('tr.cg-main .cg-code')).find(el => norm(el.textContent).replace(/^›\s*/, '') === code);
      assertTrue(!!cell('OPE-RH') && !!cell('OPE-SANS'), 'les deux dossiers sont listés avec leur N° OPE inchangé');
      assertEqual(typeOfButton(cell('OPE-RH')), 'RH');
      assertEqual(typeOfButton(cell('OPE-SANS')), '');
      byId('view-controle-gestion').classList.add('hidden'); CG.resetState(); D.resetState(); D.resetPrefsRow();
    });
  });

  // ===========================================================================================================
  // Page OPE — Programme, Financeur, % consommé, « Reversé à », suppression (maquette interactive validée par Antoine, 07/12/2026 : « ok maquette, et prends de la largeur, et du scroll [horizontal] si besoin »)
  const COL_PROGRAMMES = () => [{ id: 1, Programme: 'FARE' }, { id: 2, Programme: 'SAT' }, { id: 3, Programme: 'Ingénierie' }];
  const COL_GRANDS = () => [{ id: 1, Nom: 'InnovationS' }, { id: 2, Nom: 'IdEx' }];
  const COL_PROJETS = () => [
    proj(1, 'ALPHA', { Programme: 1, Ligne_OPE: ['L', 1] }),
    proj(2, 'BETA', { Programme: 2, Ligne_OPE: ['L', 2] }),
    proj(3, 'GAMMA', { Programme: 1, Ligne_OPE: ['L', 3] }), proj(4, 'DELTA', { Programme: 2, Ligne_OPE: ['L', 3] }),                         // OPE-DEUX : deux programmes
    proj(5, 'EPSILON', { Programme: 1, Ligne_OPE: ['L', 4], Convention_de_reversement: true }),                                          // OPE-REV : une convention, financeur Idex
    proj(6, 'ZETA', { Programme: 0, Ligne_OPE: ['L', 5] }),                                                                              // OPE-DEPASSE : projet sans programme
    proj(7, 'ESSAI', { Programme: 1, Ligne_OPE: ['L', 6], Ligne_OPE_2: ['L', 7] })                                                       // OPE-ESSAI1 (N° donné, rien dessus) et la ligne vide créée avec la fenêtre
  ];
  const COL_ZERO = { Montant_attribue: 0, totalCPConsomme: 0, Consomme_AE: 0 };
  const COL_LIGNES = () => [
    ligne(1, 'OPE-FARE', { Bailleur: ['L', 1], Montant_attribue: 100000, totalCPConsomme: 23000, Consomme_AE: 30000 }),
    ligne(2, 'OPE-SAT', { Bailleur: ['L', 1], Montant_attribue: 160000, totalCPConsomme: 500, Consomme_AE: 800 }),                      // < 1 %
    ligne(3, 'OPE-DEUX', { Bailleur: ['L', 1], Montant_attribue: 160000, totalCPConsomme: 159900, Consomme_AE: 160000 }),                // > 99 %
    ligne(4, 'OPE-REV', { Bailleur: ['L', 2], Montant_attribue: 50000, totalCPConsomme: 50000, Consomme_AE: 50000 }),                   // 100 % exact, Idex
    ligne(5, 'OPE-DEPASSE', { Bailleur: ['L', 1], Montant_attribue: 240000, totalCPConsomme: 412000, Consomme_AE: 413000 }),            // le consommé dépasse l'attribué
    ligne(6, 'OPE-ESSAI1', Object.assign({ Bailleur: ['L', 1] }, COL_ZERO)),
    ligne(7, '', Object.assign({ Bailleur: ['L', 1] }, COL_ZERO)),                                                                       // vide, portée par ESSAI (OPE 2)
    ligne(8, '', COL_ZERO),                                                                                                              // vide, sans projet
    ligne(9, 'OPE-EXPORTEE', COL_ZERO),                                                                                                  // figure dans l'import UB Invest
    ligne(10, 'OPE-DEPENSES', COL_ZERO)                                                                                                  // porte des dépenses détaillées
  ];
  const COL_EXPORT = () => ({
    Import_Lots: [{ id: 1, Lot: '2026-12-01T09:00:00Z', Statut: 'Valide' }],
    Import_Financements: [{ id: 1, Lot: '2026-12-01T09:00:00Z', N_OPE: 'OPE-EXPORTEE', Projet: 'x', Financeur: 'InnovationS', Ligne_budgetaire: 'L1', Date_debut: UTC(2025, 2, 3), Date_fin: UTC(2028, 2, 1) }]
  });
  const COL_DEPENSES = () => [{ id: 1, Exercice: 2026, Code_operation: 'OPE-DEPENSES', Nature_depense: 'M10', CP_consomme: 10, AE_consomme: 10, Fournisseur: 'ACME', Date_creation: UTC(2026, 3, 1) }];
  const COL_TABLES = extra => Object.assign({
    Projets: COL_PROJETS(), Programmes: COL_PROGRAMMES(), Grands_Programmes: COL_GRANDS(), Lignes_OPE: COL_LIGNES(), Depenses_OPE: COL_DEPENSES(), Structures: STRUCTURES,
    Preferences_Widget: [{ id: 1, Email_utilisateur: '', Ope_filtre: 'all', Ope_recherche: '', Ope_programme_tri: '', Ope_programmes_masques: '' }]
  }, COL_EXPORT(), extra || {});
  async function loadColPage(extra) {
    try { localStorage.setItem('suiviProjetInnovationS:prefsRowId', '1'); } catch (err) { /* ignore */ }
    await loadPage(COL_TABLES(extra), { keepCalls: false });
  }
  const colRow = code => rowEl(code);
  const pcOf = code => colRow(code).querySelector('.opg-pc');
  // Le tableau d'un panneau des montants : une ligne par <tr>, les cellules en texte (« — » pour une cellule sans valeur).
  const panelRows = panel => Array.from(panel.querySelectorAll('tbody tr')).map(tr => Array.from(tr.children).map(td => norm(td.textContent)));
  const progOf = el => Array.from(el.querySelectorAll('.opg-pg > span')).map(span => norm(span.textContent)).filter(text => text !== '—').join(', ');
  const FIN = () => window.DashboardPage;
  async function withFinanceur(run) {
    window.SubNav.wire(); // le financeur est celui du sous-header (comme app.js au démarrage)
    try { await run(); } finally { FIN().setBailleurs('inn'); }
  }

  describe('Type des lignes OPE — programme, financeur, montants et usage d\'une ligne (js/pages/ope-types-logic.js)', function () {
    const computeCol = extra => L().compute(Object.assign({ lignes: COL_LIGNES(), projets: COL_PROJETS(), programmes: COL_PROGRAMMES(), grandsProgrammes: COL_GRANDS(), depenses: COL_DEPENSES(), structures: STRUCTURES, exportKeys: new Set([window.DashboardLogic.opeKey('OPE-EXPORTEE')]) }, extra || {}));
    const byCode = (result, code) => result.rows.find(row => row.code === code);
    const byRow = (result, id) => result.rows.find(row => row.id === id);

    it('le programme d\'une ligne = celui des projets qui la portent (sans doublon, dans l\'ordre) ; un projet sans programme n\'en donne pas', function () {
      const result = computeCol();
      assertDeepEqual(byCode(result, 'OPE-FARE').programmes, ['FARE']);
      assertDeepEqual(byCode(result, 'OPE-DEUX').programmes, ['FARE', 'SAT'], 'deux projets de deux programmes');
      assertDeepEqual(byCode(result, 'OPE-DEPASSE').programmes, [], 'projet sans programme');
      assertDeepEqual(byRow(result, 8).programmes, [], 'ligne portée par aucun projet');
      assertDeepEqual(computeCol({ programmes: [] }).rows.map(row => row.programmes.length), COL_LIGNES().map(() => 0), 'table des programmes illisible : aucun programme, pas d\'erreur');
    });

    it('le financeur suit la règle du Dashboard : bailleur vide ou InnovationS = InnovationS, tout autre = Idex ; InnovationS + Idex compte côté InnovationS', function () {
      const result = computeCol();
      assertEqual(byCode(result, 'OPE-FARE').financeur, 'inn');
      assertEqual(byCode(result, 'OPE-REV').financeur, 'idx');
      assertEqual(byRow(result, 8).financeur, 'inn', 'aucun bailleur noté : InnovationS');
      const both = computeCol({ lignes: [ligne(1, 'OPE-MIX', { Bailleur: ['L', 1, 2] })] });
      assertEqual(both.rows[0].financeur, 'inn', 'les deux financeurs : la ligne compte côté InnovationS');
      assertEqual(computeCol({ grandsProgrammes: [] }).rows.find(row => row.code === 'OPE-REV').financeur, 'inn', 'bailleur illisible : jamais « Idex » par erreur');
    });

    it('attribué, consommé CP et AE de la ligne ; ce qui sert (montants, dépenses, import) empêche la suppression ; une ligne sans N° OPE ni usage est « vide »', function () {
      const result = computeCol();
      const fare = byCode(result, 'OPE-FARE');
      assertEqual(fare.att, 100000); assertEqual(fare.cp, 23000); assertEqual(fare.ae, 30000);
      assertDeepEqual(fare.uses.map(use => use.kind), ['attribue', 'consomme']);
      assertDeepEqual(byCode(result, 'OPE-DEPENSES').uses, [{ kind: 'depenses', count: 1 }], 'des dépenses détaillées (import BO)');
      assertDeepEqual(byCode(result, 'OPE-EXPORTEE').uses, [{ kind: 'export' }], 'présente dans l\'import UB Invest');
      assertDeepEqual(computeCol({ exportKeys: null }).rows.find(row => row.code === 'OPE-EXPORTEE').uses, [], 'sans import lu : pas de refus sur ce motif');
      const essai = byCode(result, 'OPE-ESSAI1');
      assertDeepEqual(essai.uses, []); assertFalse(essai.empty, 'un N° OPE donné : pas « vide », mais supprimable');
      assertTrue(byRow(result, 7).empty && byRow(result, 8).empty, 'ni N° OPE ni usage = ligne vide');
      assertFalse(byCode(result, 'OPE-FARE').empty || byCode(result, 'OPE-EXPORTEE').empty || byCode(result, 'OPE-DEPENSES').empty);
      const withAmount = computeCol({ lignes: [ligne(1, '', { Montant_attribue: 5000 })] });
      assertFalse(withAmount.rows[0].empty, 'sans N° OPE mais avec un montant : jamais « vide »');
    });

    it('une ligne vide n\'a pas de type deviné (même portée par un seul projet) : « Valider » n\'écrit jamais dessus', function () {
      const row = byRow(computeCol(), 7);
      assertEqual(row.guess, ''); assertEqual(row.sure, false); assertEqual(row.why, '');
      assertEqual(byCode(computeCol(), 'OPE-ESSAI1').guess, 'Projet', 'une ligne avec N° OPE, elle, est devinée comme avant');
    });
  });

  describe('Page OPE — colonne Programme : tri, filtre, retenus par utilisateur', function () {
    it('chaque ligne dit le ou les programmes de ses projets (un par ligne), « — » quand il n\'y en a pas', async function () {
      await loadColPage();
      assertEqual(progOf(colRow('OPE-FARE')), 'FARE');
      assertEqual(progOf(colRow('OPE-DEUX')), 'FARE, SAT');
      assertEqual(colRow('OPE-DEUX').querySelectorAll('.opg-pg > span').length, 2, 'un programme par ligne dans la cellule');
      assertEqual(norm(colRow('OPE-DEPASSE').querySelector('.opg-pg').textContent), '—');
      assertEqual(norm(root().querySelector('.opg-hd').textContent).includes('Programme'), true);
      unloadPage();
    });

    it('le clic sur l\'en-tête trie (A→Z, Z→A, puis l\'ordre d\'origine) ; les lignes sans programme restent à la fin', async function () {
      await loadColPage();
      const original = codes();
      const programmes = () => Array.from(root().querySelectorAll('[data-opg-row]')).map(progOf);
      const sorted = list => list.filter(Boolean).every((value, i, all) => i === 0 || all[i - 1].localeCompare(value, 'fr') <= 0);
      click(root().querySelector('[data-opg-sort]'));
      let list = programmes();
      assertTrue(sorted(list), 'A→Z : ' + list.join(' | '));
      assertEqual(list[0], 'FARE');
      assertTrue(list.slice(list.findIndex(value => !value)).every(value => !value), 'sans programme à la fin : ' + list.join(' | '));
      click(root().querySelector('[data-opg-sort]'));
      list = programmes();
      assertEqual(list[0], 'SAT', 'Z→A : SAT d\'abord');
      assertTrue(list.slice(list.findIndex(value => !value)).every(value => !value), 'toujours à la fin : ' + list.join(' | '));
      click(root().querySelector('[data-opg-sort]'));
      assertDeepEqual(codes(), original, 'troisième clic : l\'ordre d\'origine');
      unloadPage();
    });

    it('l\'entonnoir liste les programmes (et « Sans programme ») ; décocher en masque les lignes, « Tout afficher » les rend', async function () {
      await loadColPage();
      const funnel = () => root().querySelector('[data-opg-prog-pop]');
      assertEqual(root().querySelector('.opg-pgpop'), null);
      click(funnel());
      const labels = () => Array.from(root().querySelectorAll('.opg-pgpop label')).map(el => norm(el.textContent));
      assertDeepEqual(labels(), ['FARE', 'SAT', 'Sans programme'], 'les programmes présents dans les lignes, puis les lignes sans programme');
      assertEqual(funnel().getAttribute('aria-expanded'), 'true');
      const box = name => Array.from(root().querySelectorAll('.opg-pgpop label')).find(el => norm(el.textContent) === name).querySelector('input');
      box('SAT').click();
      assertFalse(codes().includes('OPE-SAT'), 'le programme décoché masque ses lignes');
      assertTrue(codes().includes('OPE-DEUX'), 'une ligne qui a aussi un programme coché reste');
      assertTrue(funnel().classList.contains('is-on'), 'l\'entonnoir dit qu\'un filtre est actif');
      box('Sans programme').click();
      assertFalse(codes().includes('OPE-DEPASSE'), 'et les lignes sans programme');
      click(root().querySelector('[data-opg-prog-all]'));
      assertTrue(codes().includes('OPE-SAT') && codes().includes('OPE-DEPASSE'), 'tout est de nouveau affiché');
      assertFalse(funnel().classList.contains('is-on'));
      click(funnel());
      assertEqual(root().querySelector('.opg-pgpop'), null, 'le second clic referme');
      unloadPage();
    });

    it('la recherche lit aussi le programme ; tri et programmes masqués sont retenus (Ope_programme_tri, Ope_programmes_masques) et réappliqués', async function () {
      await loadColPage();
      const input = byId('opg-search');
      setValue(input, 'sat'); fire(input, 'input');
      assertTrue(codes().includes('OPE-SAT') && codes().includes('OPE-DEUX'), 'la recherche « sat » trouve le programme SAT : ' + codes().join(','));
      setValue(byId('opg-search'), ''); fire(byId('opg-search'), 'input');
      const known = window.CoreGrist.knownColumns('Preferences_Widget');
      ['Ope_programme_tri', 'Ope_programmes_masques'].forEach(column => assertTrue(!!known && known.has(column), `colonne ${column} créée dans Preferences_Widget`));
      window.__TEST_CALLS__.length = 0;
      click(root().querySelector('[data-opg-sort]'));
      click(root().querySelector('[data-opg-prog-pop]'));
      Array.from(root().querySelectorAll('.opg-pgpop label')).find(el => norm(el.textContent) === 'SAT').querySelector('input').click();
      await waitFor(() => window.__TEST_CALLS__.some(call => call.type === 'UpdateRecord' && call.table === 'Preferences_Widget'), 'préférences enregistrées');
      const last = window.__TEST_CALLS__.filter(call => call.type === 'UpdateRecord' && call.table === 'Preferences_Widget').pop();
      assertEqual(last.fields.Ope_programme_tri, 'asc');
      assertDeepEqual(JSON.parse(last.fields.Ope_programmes_masques), ['SAT']);
      unloadPage();
      await loadColPage({ Preferences_Widget: [{ id: 1, Email_utilisateur: '', Ope_filtre: 'all', Ope_recherche: '', Ope_programme_tri: 'asc', Ope_programmes_masques: JSON.stringify(['SAT']) }] });
      assertEqual(P().state().progSort, 'asc');
      assertDeepEqual(P().state().progOff, ['SAT']);
      assertFalse(codes().includes('OPE-SAT'));
      assertTrue(root().querySelector('[data-opg-prog-pop]').classList.contains('is-on'));
      unloadPage();
      await loadColPage({ Preferences_Widget: [{ id: 1, Email_utilisateur: '', Ope_filtre: 'all', Ope_recherche: '', Ope_programme_tri: 'n\'importe quoi', Ope_programmes_masques: 'pas du JSON' }] });
      assertEqual(P().state().progSort, ''); assertDeepEqual(P().state().progOff, [], 'valeurs illisibles : on retombe sur « tout afficher »');
      unloadPage();
    });
  });

  describe('Page OPE — le filtre Financeur est celui du sous-header (le même que le Dashboard)', function () {
    it('par défaut InnovationS seul ; « Idex » ne montre que ses lignes ; « Les deux » toutes ; les compteurs suivent ; c\'est le filtre du sous-header, jamais une bascule de plus dans la page', async function () {
      await withFinanceur(async () => {
        await loadColPage();
        const fin = key => document.querySelector(`#subnav [data-subnav-fin="${key}"]`);
        assertDeepEqual(Array.from(document.querySelectorAll('#subnav [data-subnav-fin]')).map(el => norm(el.textContent)), ['InnovationS', 'Idex', 'Les deux']);
        assertEqual(root().querySelector('[data-opg-fin], [data-subnav-fin]'), null, 'aucune bascule de financeur dans la page : un seul filtre, dans le sous-header');
        assertEqual(fin('inn').getAttribute('aria-pressed'), 'true');
        assertEqual(FIN().bailleurMode(), 'inn');
        assertFalse(codes().includes('OPE-REV'), 'une ligne Idex n\'est pas dans InnovationS');
        assertEqual(norm(chip('all').textContent), 'Toutes 9', 'les compteurs ne comptent que le financeur choisi');
        click(fin('idex'));
        assertEqual(FIN().bailleurMode(), 'idex', 'la page change la bascule du Dashboard');
        assertDeepEqual(codes(), ['OPE-REV']);
        assertEqual(norm(chip('all').textContent), 'Toutes 1');
        assertEqual(fin('idex').getAttribute('aria-pressed'), 'true');
        click(fin('both'));
        assertEqual(FIN().bailleurMode(), 'both');
        assertEqual(codes().length, 10);
        assertEqual(norm(chip('all').textContent), 'Toutes 10');
        FIN().setBailleurs('idex'); // un choix fait ailleurs (Dashboard, contrôle de gestion) se retrouve ici
        P().render();
        assertDeepEqual(codes(), ['OPE-REV'], 'le choix du Dashboard est repris à l\'affichage');
        assertEqual(document.querySelector('#subnav [data-subnav-fin="idex"]').getAttribute('aria-pressed'), 'true');
        unloadPage();
      });
    });

    it('le choix du financeur n\'écrit rien dans les lignes OPE, et une ligne Idex ne s\'écrit que si elle est affichée (« Valider N cochées » ne touche que l\'écran)', async function () {
      await withFinanceur(async () => {
        await loadColPage();
        click(chip('todo'));
        const before = checked().length;
        click(document.querySelector('#subnav [data-subnav-fin="idex"]'));
        assertEqual(checked().length, 1, 'seule la ligne Idex est à l\'écran : ' + checked().join(','));
        window.__TEST_CALLS__.length = 0;
        const bar = root().querySelector('.opg-bar');
        assertTrue(!!bar && /Valider 1 cochée/.test(norm(bar.textContent)), 'la barre du bas ne compte que ce qui est à l\'écran (avant : ' + before + ')');
        click(bulk());
        await waitFor(() => typeWrites().length === 1, 'écriture');
        assertDeepEqual(written(), [[4, 'Reversement']], 'une seule ligne écrite : la ligne Idex affichée');
        unloadPage();
      });
    });
  });

  describe('Page OPE — colonne « % consommé » (règle du Dashboard)', function () {
    it('le pourcentage suit DashboardLogic.pctText : jamais 0 % ni 100 % arrondis (« <1 % », « >99 % »), 100 % seulement si exact ; « — » sans attribué', async function () {
      await withFinanceur(async () => {
        await loadColPage();
        FIN().setBailleurs('both'); P().render();
        const D = window.DashboardLogic;
        const shown = code => norm(pcOf(code).querySelector('span').textContent);
        assertEqual(shown('OPE-FARE'), '23 %');
        assertEqual(shown('OPE-SAT'), '<1 %');
        assertEqual(shown('OPE-DEUX'), '>99 %');
        assertEqual(shown('OPE-REV'), '100 %');
        assertEqual(shown('OPE-DEPASSE'), '172 %');
        COL_LIGNES().filter(item => item.Montant_attribue > 0).forEach(item => assertEqual(shown(item.N_OPE), D.pctText(item.totalCPConsomme, item.Montant_attribue), `${item.N_OPE} : même texte que le Dashboard`));
        assertEqual(norm(pcOf('OPE-ESSAI1').textContent), '—', 'aucun attribué : un tiret');
        assertEqual(pcOf('OPE-ESSAI1').tagName, 'SPAN', 'et rien à ouvrir');
        unloadPage();
      });
    });

    it('une fine barre dit la part consommée ; orange seulement quand le consommé dépasse l\'attribué', async function () {
      await withFinanceur(async () => {
        await loadColPage();
        FIN().setBailleurs('both'); P().render();
        const width = code => parseFloat(pcOf(code).querySelector('.opg-tk i').style.width);
        assertEqual(width('OPE-FARE'), 23);
        assertEqual(width('OPE-DEPASSE'), 100, 'la barre ne dépasse jamais sa piste');
        assertTrue(width('OPE-SAT') > 0, 'un consommé minuscule reste visible');
        assertTrue(pcOf('OPE-DEPASSE').classList.contains('is-over'), 'le consommé dépasse l\'attribué : orange');
        ['OPE-FARE', 'OPE-SAT', 'OPE-DEUX', 'OPE-REV'].forEach(code => assertFalse(pcOf(code).classList.contains('is-over'), `${code} : pas orange`));
        unloadPage();
      });
    });

    it('un clic sur le pourcentage montre les montants (attribué, CP, AE, disponible) en tableau ; un second clic ou « Fermer » les cache ; orange quand ça dépasse', async function () {
      await loadColPage();
      click(pcOf('OPE-SAT'));
      let panel = colRow('OPE-SAT').querySelector('.opg-pn');
      assertTrue(!!panel, 'panneau des montants');
      assertDeepEqual(Array.from(panel.querySelectorAll('thead th')).map(th => norm(th.textContent)), ['Année', 'Attribué', 'CP', 'AE', 'Dispo (AE)']);
      const rows = panelRows(panel);
      assertDeepEqual(rows[rows.length - 1], ['Total', '160 000 €', '500 €', '800 €', '159 200 €'], 'la ligne Total reprend les cumuls d\'UB Invest ; disponible = attribué − AE');
      assertFalse(panel.classList.contains('is-warn'));
      assertEqual(colRow('OPE-SAT').querySelector('.opg-pc').getAttribute('aria-expanded'), 'true');
      click(pcOf('OPE-SAT'));
      assertEqual(colRow('OPE-SAT').querySelector('.opg-pn'), null, 'se referme au second clic');
      click(pcOf('OPE-FARE'));
      click(colRow('OPE-FARE').querySelector('[data-opg-amt-close]'));
      assertEqual(colRow('OPE-FARE').querySelector('.opg-pn'), null, '« Fermer »');
      await withFinanceur(async () => {
        FIN().setBailleurs('both'); P().render();
        click(pcOf('OPE-DEPASSE'));
        panel = colRow('OPE-DEPASSE').querySelector('.opg-pn');
        assertTrue(panel.classList.contains('is-warn'), 'orange quand le consommé dépasse l\'attribué');
        assertIncludes(norm(panel.textContent), 'Dépasse l\'attribué');
        assertIncludes(panel.querySelector('.opg-pill').title, 'de 172 000 €', 'la bulle dit de combien');
        const total = panelRows(panel).pop();
        assertEqual(total[4], '0 €', 'jamais de disponible négatif dans le total');
        unloadPage();
      });
    });

    it('rien n\'est écrit en lisant les montants', async function () {
      await loadColPage();
      window.__TEST_CALLS__.length = 0;
      click(pcOf('OPE-SAT'));
      assertEqual(window.__TEST_CALLS__.length, 0);
      unloadPage();
    });
  });

  describe('Page OPE — colonne « Reversé à » (OpeReversement.targetsOf, seule source)', function () {
    async function withTargets(targets, run) {
      const real = window.OpeReversement.targetsOf, realOpen = window.openEditStructureModal, asked = [], opened = [];
      window.OpeReversement.targetsOf = ref => { asked.push(typeof ref === 'object' ? ref.id : ref); return typeof targets === 'function' ? targets(ref) : targets; };
      window.openEditStructureModal = id => opened.push(id);
      try { await run({ asked, opened }); } finally { window.OpeReversement.targetsOf = real; window.openEditStructureModal = realOpen; }
    }
    const TARGETS = [{ id: 1, table: 'Structures', name: 'DIESE', source: 'reverse_a' }, { id: 5, table: 'Etablissements', name: 'UPPA', source: 'convention', percent: 0.4 }];

    it('une ligne de reversement (typée ou proposée) montre ses établissements : une structure s\'ouvre, un établissement n\'a pas de fiche', async function () {
      await withTargets(TARGETS, async ({ asked, opened }) => {
        await loadColPage({ Lignes_OPE: COL_LIGNES().map(item => (item.id === 1 ? Object.assign({}, item, { Type_ligne_OPE: 'Reversement' }) : item)) });
        const cell = colRow('OPE-FARE').querySelector('.opg-rv');
        assertTrue(!!cell, 'une ligne typée Reversement montre ses établissements');
        const items = Array.from(cell.children);
        assertDeepEqual(items.map(el => norm(el.textContent)), ['DIESE', 'UPPA']);
        assertEqual(items[0].tagName, 'BUTTON'); assertEqual(items[0].getAttribute('data-opg-structure'), '1');
        assertEqual(items[1].tagName, 'SPAN', 'un établissement : le nom seul, aucune fiche à ouvrir');
        assertIncludes(norm(items[1].title), '40 %', 'la part du montant, quand elle est connue, est dite en bulle');
        click(items[0]);
        assertDeepEqual(opened, [1], 'la fiche de la structure s\'ouvre');
        assertTrue(asked.length > 0 && asked.every(id => typeof id === 'number'), 'la lecture passe par targetsOf(ligne)');
        unloadPage();
      });
    });

    it('le type deviné « Reversement » montre aussi ses établissements, à côté du motif ; une ligne d\'un autre type n\'en montre pas (et n\'est pas lue)', async function () {
      await withFinanceur(async () => {
        await withTargets(TARGETS, async ({ asked }) => {
          await loadColPage();
          FIN().setBailleurs('both'); P().render();
          const withTargetsRows = Array.from(root().querySelectorAll('[data-opg-row]')).filter(el => el.querySelector('.opg-rv'));
          assertEqual(withTargetsRows.length, 1, 'seule la ligne de convention (type deviné Reversement) en montre : ' + withTargetsRows.map(el => el.textContent.slice(0, 30)).join(' | '));
          assertEqual(withTargetsRows[0].querySelector('[data-opg-ope-open]').textContent, 'OPE-REV');
          assertTrue(norm(withTargetsRows[0].querySelector('.opg-wy').textContent).startsWith('Convention'), 'le motif reste, les établissements viennent en dessous');
          assertEqual(colRow('OPE-FARE').querySelector('.opg-rv'), null, 'une ligne Projet n\'en montre pas');
          assertDeepEqual(Array.from(new Set(asked)), [4], 'seule la ligne de reversement est lue (identifiant 4)');
          unloadPage();
        });
      });
    });

    it('un reversement sans établissement connu : l\'état orange « Partenaire non affecté » avec son bouton (jamais un tiret sans issue) ; la recherche trouve un établissement', async function () {
      await withTargets([], async () => {
        await loadColPage({ Lignes_OPE: COL_LIGNES().map(item => (item.id === 1 ? Object.assign({}, item, { Type_ligne_OPE: 'Reversement' }) : item)) });
        const button = colRow('OPE-FARE').querySelector('.opg-wy [data-opg-assign]');
        assertTrue(!!button, 'le bouton qui règle : affecter le partenaire');
        assertEqual(norm(button.textContent), 'Partenaire non affecté');
        assertEqual(colRow('OPE-FARE').querySelector('.opg-wy .opg-dim'), null, 'plus de tiret muet');
        unloadPage();
      });
      await withTargets(TARGETS, async () => {
        await loadColPage({ Lignes_OPE: COL_LIGNES().map(item => (item.id === 1 ? Object.assign({}, item, { Type_ligne_OPE: 'Reversement' }) : item)) });
        const input = byId('opg-search');
        setValue(input, 'uppa'); fire(input, 'input');
        assertTrue(codes().includes('OPE-FARE'), 'recherche sur le nom d\'un établissement : ' + codes().join(','));
        unloadPage();
      });
    });

    it('avec la vraie lecture : « Reversé à » (structure) de la ligne s\'affiche, cliquable', async function () {
      await loadColPage({
        Lignes_OPE: COL_LIGNES().map(item => (item.id === 1 ? Object.assign({}, item, { Type_ligne_OPE: 'Reversement', Reverse_a: 1 }) : item)),
        Structures: [{ id: 1, Acronyme: 'DIESE', Nom_Complet: 'Diese' }]
      });
      const link = colRow('OPE-FARE').querySelector('.opg-rv [data-opg-structure]');
      assertTrue(!!link, 'la structure « Reversé à » est lue par OpeReversement.targetsOf');
      assertEqual(norm(link.textContent), 'DIESE');
      unloadPage();
    });
  });

  // Suppression : le document tel que Grist le décrit (colonnes qui pointent vers Lignes_OPE) et l'historique commun.
  function installDeletionMeta() {
    const cols = [[1, 'Ligne_OPE', 'RefList:Lignes_OPE'], [1, 'Ligne_OPE_2', 'RefList:Lignes_OPE'], [1, 'Acronyme', 'Text'], [2, 'N_OPE', 'Text'], [2, 'Type_ligne_OPE', 'Choice'], [2, 'Montant_attribue', 'Numeric'], [2, 'totalCPConsomme', 'Numeric'], [2, 'Consomme_AE', 'Numeric']];
    window.__mockSetTable('_grist_Tables', { id: [1, 2], tableId: ['Projets', 'Lignes_OPE'] });
    window.__mockSetTable('_grist_Tables_column', {
      id: cols.map((item, at) => at + 1), parentId: cols.map(item => item[0]), colId: cols.map(item => item[1]), type: cols.map(item => item[2]), isFormula: cols.map(() => false),
      formula: cols.map(() => ''), visibleCol: cols.map(() => 0), label: cols.map(item => item[1]), widgetOptions: cols.map(() => ''), description: cols.map(() => '')
    });
    window.__mockSetTable('Historique_Suppressions', { id: [], Horodatage: [], Table_source: [], Motif: [], Libelle: [], Lignes: [], References: [], Modifs: [], Statut: [], Auteur: [], Annule_le: [] });
  }
  const mockTable = name => window.grist.docApi.fetchTable(name);
  const mockIds = async name => (await mockTable(name)).id;
  async function untilAsync(check, label) { for (let i = 0; i < 150; i += 1) { if (await check()) return; await wait(20); } throw new Error(`Délai dépassé : ${label}`); }
  const EMPTY_HISTORY = { id: [], Horodatage: [], Table_source: [], Motif: [], Libelle: [], Lignes: [], References: [], Modifs: [], Statut: [], Auteur: [], Annule_le: [] };
  const askPanel = () => root().querySelector('.opg-pn[role="alertdialog"], .opg-pn[role="alert"]');
  const waitPanel = label => waitFor(() => askPanel(), label);
  const removals = sent => sent.filter(actions => actions.includes('BulkRemoveRecord'));

  describe('Page OPE — supprimer une ligne OPE (DeletionHistory) : confirmation, refus expliqué, annulation', function () {
    it('« Lignes vides » (compteur dans la barre) ne montre que les lignes sans N° OPE ni usage ; la poubelle y est toujours visible ; les cases servent à la suppression', async function () {
      await loadColPage(); installDeletionMeta();
      const chipEmpty = root().querySelector('[data-opg-empty]');
      assertEqual(norm(chipEmpty.textContent), 'Lignes vides 2');
      assertEqual(chipEmpty.getAttribute('aria-pressed'), 'false');
      click(chipEmpty);
      assertDeepEqual(root().querySelectorAll('[data-opg-row]').length, 2, 'les deux lignes vides');
      assertEqual(root().querySelector('[data-opg-empty]').getAttribute('aria-pressed'), 'true');
      assertTrue(Array.from(root().querySelectorAll('.opg-tab[data-opg-filter]')).every(el => el.getAttribute('aria-pressed') === 'false'), 'les types ne sont plus le filtre actif');
      assertTrue(Array.from(root().querySelectorAll('.opg-tr')).every(el => el.classList.contains('is-show')), 'la poubelle d\'une ligne vide est toujours visible');
      assertTrue(Array.from(root().querySelectorAll('[data-opg-check]')).every(box => !box.disabled && !box.checked), 'cases libres, rien de coché d\'avance');
      assertIncludes(norm(root().querySelector('.opg-bar').textContent), 'Cochez les lignes vides à supprimer', 'la barre du bas dit quoi faire, sans bouton tant que rien n\'est coché');
      assertEqual(root().querySelector('[data-opg-bulkdel]'), null);
      click(root().querySelector('[data-opg-filter="all"]'));
      assertEqual(root().querySelector('[data-opg-empty]').getAttribute('aria-pressed'), 'false', 'un type remplace « Lignes vides »');
      unloadPage();
    });

    it('la poubelle d\'une ligne portée par un projet montre d\'où elle sera retirée (rang de l\'OPE) ; rien n\'est supprimé avant la confirmation', async function () {
      await loadColPage(); installDeletionMeta();
      window.__TEST_CALLS__.length = 0;
      const sent = await recording(async () => {
        click(root().querySelector('[data-opg-empty]'));
        const trash = Array.from(root().querySelectorAll('[data-opg-del]')).find(el => el.getAttribute('data-opg-del') === '7');
        click(trash);
        await waitPanel('panneau de confirmation');
      });
      const panel = askPanel();
      assertEqual(panel.getAttribute('role'), 'alertdialog');
      const lines = Array.from(panel.querySelectorAll('li')).map(li => Array.from(li.children).map(el => norm(el.textContent)));
      assertEqual(lines[0][0], 'Ligne'); assertIncludes(lines[0][1], 'N° à venir');
      assertDeepEqual(lines[1], ['Retirée de', 'ESSAI : OPE 2'], 'la ligne est la deuxième OPE du projet ESSAI');
      assertIncludes(lines[2][1], 'Annuler');
      const ok = panel.querySelector('[data-opg-del-ok]');
      assertEqual(norm(ok.textContent), 'Supprimer la ligne');
      assertTrue(ok.classList.contains('is-danger'), 'bouton rouge');
      assertEqual(norm(panel.querySelector('[data-opg-del-no]').textContent), 'Garder');
      assertEqual(removals(sent).length, 0, 'rien n\'est supprimé tant qu\'on n\'a pas confirmé');
      assertTrue((await mockIds('Lignes_OPE')).includes(7), 'la ligne est toujours dans Grist');
      click(panel.querySelector('[data-opg-del-no]'));
      assertEqual(askPanel(), null, '« Garder » referme sans rien faire');
      unloadPage();
    });

    it('confirmer : UNE écriture (historique, références retirées, ligne supprimée), la ligne disparaît et le projet ne la porte plus ; la bulle dit combien et propose « Annuler »', async function () {
      await loadColPage(); installDeletionMeta();
      click(root().querySelector('[data-opg-empty]'));
      click(Array.from(root().querySelectorAll('[data-opg-del]')).find(el => el.getAttribute('data-opg-del') === '7'));
      await waitPanel('confirmation');
      window.__TEST_CALLS__.length = 0;
      const sent = await recording(async () => { click(askPanel().querySelector('[data-opg-del-ok]')); await waitFor(() => root().querySelector('.opg-toast'), 'bulle'); });
      const batches = removals(sent);
      assertEqual(batches.length, 1, 'une seule écriture groupée : tout ou rien');
      assertDeepEqual(batches[0], ['AddRecord', 'BulkUpdateRecord', 'BulkRemoveRecord'], 'historique, références, suppression');
      assertFalse((await mockIds('Lignes_OPE')).includes(7), 'la ligne est supprimée de Lignes_OPE');
      const projets = await mockTable('Projets'), at = projets.id.indexOf(7);
      assertDeepEqual(projets.Ligne_OPE_2[at], ['L'], 'le projet ne la porte plus (jamais 0 dans une liste)');
      assertDeepEqual(projets.Ligne_OPE[at], ['L', 6], 'son autre OPE est intacte');
      const history = await mockTable('Historique_Suppressions');
      assertEqual(history.Table_source[0], 'Lignes_OPE'); assertEqual(history.Motif[0], 'suppression'); assertEqual(history.Statut[0], 'Faite');
      assertEqual(window.CoreState.getTable('Lignes_OPE').some(row => row.id === 7), false, 'la table du widget est à jour sans relecture');
      assertDeepEqual(window.CoreState.getTable('Projets').find(row => row.id === 7).Ligne_OPE_2, ['L']);
      assertEqual(root().querySelectorAll('[data-opg-row]').length, 1, 'la ligne a quitté la liste');
      assertEqual(norm(root().querySelector('[data-opg-empty]').textContent), 'Lignes vides 1', 'et le compteur suit');
      assertIncludes(norm(root().querySelector('.opg-toast span').textContent), 'supprimée');
      assertIncludes(norm(root().querySelector('.opg-toast span').textContent), 'retirée de 1 projet');
      assertIncludes(norm(root().querySelector('.opg-toast span').textContent), 'historique');
      assertEqual(norm(root().querySelector('[data-opg-undo]').textContent), 'Annuler');
      unloadPage();
    });

    it('« Annuler » remet la ligne sous son identifiant et rétablit la référence du projet ; Ctrl+Z fait de même ; l\'historique la marque « Annulée »', async function () {
      await loadColPage(); installDeletionMeta();
      const deleteSeven = async () => {
        click(root().querySelector('[data-opg-empty]'));
        click(Array.from(root().querySelectorAll('[data-opg-del]')).find(el => el.getAttribute('data-opg-del') === '7'));
        await waitPanel('confirmation');
        click(askPanel().querySelector('[data-opg-del-ok]'));
        await waitFor(() => root().querySelector('[data-opg-undo]'), 'bulle avec Annuler');
      };
      await deleteSeven();
      click(root().querySelector('[data-opg-undo]'));
      await untilAsync(async () => (await mockIds('Lignes_OPE')).includes(7), 'ligne remise');
      const back = await mockTable('Projets');
      assertDeepEqual(back.Ligne_OPE_2[back.id.indexOf(7)], ['L', 7], 'la référence du projet est rétablie');
      assertEqual((await mockTable('Historique_Suppressions')).Statut[0], 'Annulée');
      await waitFor(() => window.CoreState.getTable('Lignes_OPE').some(row => row.id === 7), 'table du widget à jour');
      assertEqual(window.CoreState.getTable('Projets').find(row => row.id === 7).Ligne_OPE_2.join(','), 'L,7');
      assertEqual(norm(root().querySelector('[data-opg-empty]').textContent), 'Lignes vides 2', 'la ligne est de retour dans « Lignes vides »');
      assertIncludes(norm(root().querySelector('.opg-toast span').textContent), 'Annulé');
      // Ctrl+Z
      await wait(10);
      window.__mockSetTable('Historique_Suppressions', EMPTY_HISTORY);
      P().resetState(); await P().open();
      await waitFor(() => P().state().status === 'ready', 'page relue');
      await deleteSeven();
      // Comme après un clic de souris sur la poubelle : le focus n'est plus dans un champ de saisie (Ctrl+Z y défait le texte, pas la suppression).
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
      await untilAsync(async () => (await mockIds('Lignes_OPE')).includes(7), 'ligne remise par Ctrl+Z');
      unloadPage();
    });

    it('Ctrl+Z dans un champ de saisie (la recherche) défait le texte, pas la suppression : la ligne reste supprimée et l\'historique garde l\'action', async function () {
      await loadColPage(); installDeletionMeta();
      click(root().querySelector('[data-opg-empty]'));
      click(Array.from(root().querySelectorAll('[data-opg-del]')).find(el => el.getAttribute('data-opg-del') === '7'));
      await waitPanel('confirmation');
      click(askPanel().querySelector('[data-opg-del-ok]'));
      await waitFor(() => root().querySelector('[data-opg-undo]'), 'bulle avec Annuler');
      assertEqual(P().state().hist.length, 1, 'la suppression est annulable');
      const input = byId('opg-search');
      await shown(async () => {
        input.focus();
        assertTrue(document.activeElement === input, 'le curseur est dans la recherche');
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
        await wait(60);
        assertTrue(!(await mockIds('Lignes_OPE')).includes(7), 'la ligne n\'est pas remise');
        assertEqual(P().state().hist.length, 1, 'l\'action reste dans l\'historique : Ctrl+Z n\'a rien consommé');
        input.blur();
      });
      unloadPage();
    });

    it('un « Annuler » demandé pendant une écriture est ignoré sans perdre l\'action : la suivante reste annulable', async function () {
      await loadColPage(); installDeletionMeta();
      const deleteOne = async id => {
        click(root().querySelector('[data-opg-empty]'));
        click(Array.from(root().querySelectorAll('[data-opg-del]')).find(el => el.getAttribute('data-opg-del') === String(id)));
        await waitPanel('confirmation');
        click(askPanel().querySelector('[data-opg-del-ok]'));
        await untilAsync(async () => !(await mockIds('Lignes_OPE')).includes(id), `ligne ${id} supprimée`);
        await waitFor(() => P().state().hist.length >= (id === 7 ? 1 : 2) && !P().state().busy, 'historique à jour');
      };
      await deleteOne(7);
      await deleteOne(8);
      assertEqual(P().state().hist.length, 2);
      const first = P().undo(), second = P().undo(); // le second arrive pendant l'écriture du premier
      await first; await second;
      assertEqual(P().state().hist.length, 1, 'la ligne 7 reste annulable : la seconde demande ne l\'a pas jetée');
      await untilAsync(async () => (await mockIds('Lignes_OPE')).includes(8), 'ligne 8 remise');
      assertTrue(!(await mockIds('Lignes_OPE')).includes(7), 'la ligne 7 est encore supprimée');
      await P().undo();
      await untilAsync(async () => (await mockIds('Lignes_OPE')).includes(7), 'ligne 7 remise par l\'annulation suivante');
      unloadPage();
    });

    // Règle d'Antoine (08/12) : « zéro impasse ». La corbeille SUPPRIME, même une ligne qui sert ; la confirmation rappelle ce qu'elle porte.
    it('une ligne qui porte des montants, des dépenses ou figure dans l\'import se supprime aussi : la confirmation rouge rappelle ce qu\'elle porte, rien n\'est refusé', async function () {
      await loadColPage(); installDeletionMeta();
      const sent = await recording(async () => {
        const trash = code => colRow(code).querySelector('[data-opg-del]');
        click(trash('OPE-FARE'));
        await waitPanel('confirmation');
        let panel = askPanel();
        assertEqual(panel.getAttribute('role'), 'alertdialog');
        assertTrue(panel.classList.contains('is-danger'), 'rouge : on supprime');
        const lines = Array.from(panel.querySelectorAll('li')).map(li => Array.from(li.children).map(el => norm(el.textContent)));
        assertDeepEqual(lines.map(line => line[0]), ['Ligne', 'Elle porte', 'Retirée de', 'Ensuite']);
        assertIncludes(lines[1][1], '100 000 € attribués'); assertIncludes(lines[1][1], '23 000 € consommés (CP)');
        assertEqual(lines[2][1], 'ALPHA : OPE 1');
        assertIncludes(lines[3][1], 'avec ses références et ses montants');
        assertTrue(!!panel.querySelector('[data-opg-del-ok].is-danger'), 'bouton rouge « Supprimer la ligne »');
        assertEqual(norm(panel.querySelector('[data-opg-del-ok]').textContent), 'Supprimer la ligne');
        assertEqual(norm(panel.querySelector('[data-opg-detach]').textContent), 'Retirer du projet', 'un projet la porte : « Retirer du projet » en un clic');
        click(panel.querySelector('[data-opg-del-no]'));
        assertEqual(askPanel(), null, '« Garder » referme');
        click(trash('OPE-DEPENSES'));
        await waitPanel('confirmation');
        assertIncludes(norm(askPanel().textContent), '1 dépense détaillée');
        assertTrue(!!askPanel().querySelector('[data-opg-del-ok]'));
        click(trash('OPE-EXPORTEE'));
        await waitPanel('confirmation');
        assertIncludes(norm(askPanel().textContent), 'dans l\'import UB Invest');
        assertTrue(!!askPanel().querySelector('[data-opg-del-ok]'));
        assertEqual(askPanel().querySelector('[data-opg-detach]'), null, 'aucun projet : pas de « Retirer du projet »');
        assertEqual(root().querySelectorAll('.opg-pn[role="alertdialog"]').length, 1, 'un seul panneau à la fois');
      });
      assertEqual(removals(sent).length, 0, 'tant qu\'on ne confirme pas, rien n\'est écrit');
      unloadPage();
    });

    it('le cas d\'Antoine : une ligne « Aucun projet » avec 2 835 € consommés se supprime depuis la corbeille, Annuler la remet avec ses montants', async function () {
      const lines = COL_LIGNES().concat([ligne(11, 'OPE-20xx-xxx1', { Montant_attribue: 0, totalCPConsomme: 3500, Consomme_AE: 0 })]);
      await loadColPage({ Lignes_OPE: lines }); installDeletionMeta();
      assertIncludes(norm(colRow('OPE-20xx-xxx1').textContent), 'Aucun projet');
      click(colRow('OPE-20xx-xxx1').querySelector('[data-opg-del]'));
      await waitPanel('confirmation');
      const panel = askPanel(), text = norm(panel.textContent);
      assertIncludes(text, '3 500 € consommés (CP)');
      assertIncludes(text, 'aucun projet');
      assertTrue(!/depuis sa fiche|ne peut pas être supprimée|ne se supprime pas/.test(text), 'aucun refus, aucun renvoi vers une fiche de projet inexistante');
      assertEqual(panel.querySelector('[data-opg-detach]'), null, 'aucun projet : rien à retirer');
      const sent = await recording(async () => { click(panel.querySelector('[data-opg-del-ok]')); await waitFor(() => root().querySelector('[data-opg-undo]'), 'bulle avec Annuler'); });
      assertEqual(removals(sent).length, 1, 'UNE écriture groupée');
      assertFalse((await mockIds('Lignes_OPE')).includes(11), 'la ligne est supprimée');
      const history = await mockTable('Historique_Suppressions');
      assertEqual(history.Motif[0], 'suppression');
      assertEqual(JSON.parse(history.Lignes[0])[0].fields.totalCPConsomme, 3500, 'ses montants sont gardés dans l\'historique');
      assertEqual(P().state().hist.length, 1);
      click(root().querySelector('[data-opg-undo]'));
      await untilAsync(async () => (await mockIds('Lignes_OPE')).includes(11), 'ligne remise');
      const back = await mockTable('Lignes_OPE');
      assertEqual(back.totalCPConsomme[back.id.indexOf(11)], 3500, 'avec ses montants');
      assertEqual((await mockTable('Historique_Suppressions')).Statut[0], 'Annulée');
      unloadPage();
    });

    it('« Retirer du projet » : la ligne reste, seules les références des projets sont retirées, en un envoi ; Annuler les rétablit (même historique, motif « retrait »)', async function () {
      await loadColPage(); installDeletionMeta();
      // OPE-DEUX est portée par deux projets (GAMMA, DELTA) : le bouton le dit.
      click(colRow('OPE-DEUX').querySelector('[data-opg-del]'));
      await waitPanel('confirmation');
      assertEqual(norm(askPanel().querySelector('[data-opg-detach]').textContent), 'Retirer des projets');
      click(askPanel().querySelector('[data-opg-del-no]'));
      click(colRow('OPE-FARE').querySelector('[data-opg-del]'));
      await waitPanel('confirmation');
      const sent = await recording(async () => { click(askPanel().querySelector('[data-opg-detach]')); await waitFor(() => root().querySelector('[data-opg-undo]'), 'bulle avec Annuler'); });
      assertEqual(removals(sent).length, 0, 'la ligne n\'est PAS supprimée');
      assertDeepEqual(sent.map(actions => actions.join('+')), ['AddRecord+BulkUpdateRecord'], 'un seul envoi : l\'historique et la référence du projet');
      assertTrue((await mockIds('Lignes_OPE')).includes(1), 'la ligne OPE est toujours là');
      let projets = await mockTable('Projets');
      assertDeepEqual(projets.Ligne_OPE[projets.id.indexOf(1)], ['L'], 'ALPHA ne porte plus la ligne');
      const history = await mockTable('Historique_Suppressions');
      assertEqual(history.Motif[0], 'retrait'); assertEqual(JSON.parse(history.Lignes[0]).length, 0, 'aucune ligne supprimée dans l\'historique');
      assertIncludes(norm(colRow('OPE-FARE').textContent), 'Aucun projet', 'la page est à jour tout de suite');
      assertIncludes(norm(root().querySelector('.opg-toast span').textContent), 'OPE-FARE retirée de 1 projet (la ligne est gardée)');
      assertEqual(askPanel(), null);
      click(root().querySelector('[data-opg-undo]'));
      await untilAsync(async () => { const t = await mockTable('Projets'); return JSON.stringify(t.Ligne_OPE[t.id.indexOf(1)]) === JSON.stringify(['L', 1]); }, 'référence rétablie');
      assertEqual((await mockTable('Historique_Suppressions')).Statut[0], 'Annulée');
      await waitFor(() => !colRow('OPE-FARE').textContent.includes('Aucun projet'), 'page à jour après annulation');
      unloadPage();
    });

    it('une panne de Grist ne laisse jamais un message seul : « Réessayer » refait la suppression, le retrait, l\'écriture d\'un type', async function () {
      await loadColPage(); installDeletionMeta();
      const original = window.grist.docApi.applyUserActions;
      let failures = 0;
      const flaky = times => { failures = times; window.grist.docApi.applyUserActions = async function () { if (failures > 0) { failures -= 1; throw new Error('Grist injoignable'); } return original.apply(this, arguments); }; };
      try {
        // suppression
        click(colRow('OPE-FARE').querySelector('[data-opg-del]'));
        await waitPanel('confirmation');
        flaky(1);
        click(askPanel().querySelector('[data-opg-del-ok]'));
        await waitFor(() => root().querySelector('[data-opg-retry]'), 'bouton Réessayer');
        assertIncludes(norm(root().querySelector('.opg-toast span').textContent), 'Suppression impossible');
        assertTrue((await mockIds('Lignes_OPE')).includes(1), 'rien n\'est supprimé tant que Grist ne répond pas');
        click(root().querySelector('[data-opg-retry]'));
        await untilAsync(async () => !(await mockIds('Lignes_OPE')).includes(1), 'suppression refaite');
        // retrait du projet
        window.grist.docApi.applyUserActions = original;
        click(colRow('OPE-SAT').querySelector('[data-opg-del]'));
        await waitPanel('confirmation');
        flaky(1);
        click(askPanel().querySelector('[data-opg-detach]'));
        await waitFor(() => root().querySelector('[data-opg-retry]') && /Retrait impossible/.test(root().querySelector('.opg-toast span').textContent), 'retrait en panne');
        click(root().querySelector('[data-opg-retry]'));
        await untilAsync(async () => { const t = await mockTable('Projets'); return JSON.stringify(t.Ligne_OPE[t.id.indexOf(2)]) === JSON.stringify(['L']); }, 'retrait refait');
      } finally { window.grist.docApi.applyUserActions = original; }
      unloadPage();
    });

    // Le garde-fou général : aucun panneau, aucun message d'alerte de la page n'est une impasse (un bouton qui règle le problème, pas seulement « Compris »).
    it('aucun message de la page OPE n\'est une impasse : confirmation, lecture refusée, panne de lecture, page en erreur — chacun a son bouton d\'action', async function () {
      const DISMISS = /^(compris|fermer|ok|garder|annuler|non|×|✕|x)$/i;
      const actions = el => Array.from(el.querySelectorAll('button, a[href]')).filter(b => !DISMISS.test(norm(b.textContent)));
      await loadColPage(); installDeletionMeta();
      // 1. confirmations de chaque sorte de ligne (qui sert, vide, sans projet, partagée)
      for (const code of ['OPE-FARE', 'OPE-DEPENSES', 'OPE-EXPORTEE', 'OPE-DEUX', 'OPE-ESSAI1']) {
        click(colRow(code).querySelector('[data-opg-del]'));
        await waitPanel('confirmation');
        assertTrue(actions(askPanel()).length >= 1, `${code} : la confirmation propose d'agir`);
        click(askPanel().querySelector('[data-opg-del-no]'));
      }
      // 2. lecture refusée : une table qui pointe vers la ligne est illisible
      const meta = await mockTable('_grist_Tables_column');
      window.__mockSetTable('_grist_Tables', { id: [1, 2, 3], tableId: ['Projets', 'Lignes_OPE', 'Illisible'] });
      window.__mockSetTable('_grist_Tables_column', {
        id: meta.id.concat([99]), parentId: meta.parentId.concat([3]), colId: meta.colId.concat(['Ligne']), type: meta.type.concat(['Ref:Lignes_OPE']), isFormula: meta.isFormula.concat([false]),
        formula: meta.formula.concat(['']), visibleCol: meta.visibleCol.concat([0]), label: meta.label.concat(['Ligne']), widgetOptions: meta.widgetOptions.concat(['']), description: meta.description.concat([''])
      });
      click(colRow('OPE-FARE').querySelector('[data-opg-del]'));
      await waitPanel('refus');
      assertEqual(askPanel().getAttribute('role'), 'alert');
      assertTrue(actions(askPanel()).length >= 1, 'le refus de lecture propose « Réessayer »');
      assertEqual(norm(askPanel().querySelector('[data-opg-del-retry]').textContent), 'Réessayer');
      assertIncludes(norm(askPanel().textContent), 'Réessayer', 'et le dit dans « À faire »');
      // « Réessayer » relit : la table est de nouveau lisible → la confirmation apparaît
      installDeletionMeta();
      click(askPanel().querySelector('[data-opg-del-retry]'));
      await waitFor(() => askPanel() && askPanel().querySelector('[data-opg-del-ok]'), 'confirmation après « Réessayer »');
      click(askPanel().querySelector('[data-opg-del-no]'));
      // 3. page en erreur de lecture
      P().state().status = 'error'; P().state().error = 'Grist injoignable'; P().render();
      const alert = root().querySelector('[role="alert"]');
      assertTrue(!!alert && actions(alert).length >= 1, 'la page en erreur propose « Réessayer »');
      assertEqual(norm(alert.querySelector('[data-opg-reload]').textContent), 'Réessayer');
      click(alert.querySelector('[data-opg-reload]'));
      await waitFor(() => P().state().status === 'ready', 'page relue');
      // 4. dans tout le code de la page : un message d'alerte écrit à la main sans bouton serait relevé ici
      const source = await (await fetch('../js/pages/page-ope.js', { cache: 'no-store' })).text();
      const alerts = source.split('\n').filter(line => /role="alert(dialog)?"/.test(line));
      assertTrue(alerts.length >= 2);
      alerts.forEach(line => assertTrue(/<button/.test(line), 'un message role="alert" de page-ope.js sans <button> sur sa ligne : ' + line.trim().slice(0, 90)));
      unloadPage();
    });

    it('une ligne avec un N° OPE mais sans aucun usage se supprime aussi (confirmation) ; son panneau le dit', async function () {
      await loadColPage(); installDeletionMeta();
      click(colRow('OPE-ESSAI1').querySelector('[data-opg-del]'));
      await waitPanel('confirmation');
      assertEqual(askPanel().getAttribute('role'), 'alertdialog');
      assertIncludes(norm(askPanel().textContent), 'aucun montant, aucune dépense, absente de l\'import');
      assertIncludes(norm(askPanel().textContent), 'ESSAI : OPE 1');
      unloadPage();
    });

    it('Grist refuse de lire une table qui pointe vers la ligne : la page refuse avec la raison, plutôt que de laisser une référence vide', async function () {
      await loadColPage(); installDeletionMeta();
      const meta = await mockTable('_grist_Tables_column');
      window.__mockSetTable('_grist_Tables', { id: [1, 2, 3], tableId: ['Projets', 'Lignes_OPE', 'Illisible'] });
      window.__mockSetTable('_grist_Tables_column', {
        id: meta.id.concat([99]), parentId: meta.parentId.concat([3]), colId: meta.colId.concat(['Ligne']), type: meta.type.concat(['Ref:Lignes_OPE']), isFormula: meta.isFormula.concat([false]),
        formula: meta.formula.concat(['']), visibleCol: meta.visibleCol.concat([0]), label: meta.label.concat(['Ligne']), widgetOptions: meta.widgetOptions.concat(['']), description: meta.description.concat([''])
      });
      const sent = await recording(async () => {
        click(root().querySelector('[data-opg-empty]'));
        click(Array.from(root().querySelectorAll('[data-opg-del]')).find(el => el.getAttribute('data-opg-del') === '7'));
        await waitPanel('refus');
      });
      assertEqual(askPanel().getAttribute('role'), 'alert');
      assertIncludes(norm(askPanel().textContent), 'Illisible');
      assertEqual(askPanel().querySelector('[data-opg-del-ok]'), null, 'pas de suppression à l\'aveugle');
      assertTrue(!!askPanel().querySelector('[data-opg-del-retry]'), 'mais « Réessayer » : jamais d\'impasse');
      assertEqual(removals(sent).length, 0);
      unloadPage();
    });

    it('« Supprimer N lignes vides » (barre du bas) supprime les lignes cochées d\'un coup, dans une seule entrée d\'historique ; « Annuler » les remet toutes', async function () {
      await loadColPage(); installDeletionMeta();
      click(root().querySelector('[data-opg-empty]'));
      root().querySelector('[data-opg-head]').click();
      const button = root().querySelector('[data-opg-bulkdel]');
      assertEqual(norm(button.textContent), 'Supprimer 2 lignes vides');
      assertTrue(button.classList.contains('is-danger'), 'bouton rouge');
      assertIncludes(norm(root().querySelector('.opg-bar').textContent), '« Annuler » les remet');
      const sent = await recording(async () => { click(button); await waitFor(() => root().querySelector('.opg-toast'), 'bulle'); });
      assertEqual(removals(sent).length, 1, 'une seule écriture pour les deux lignes');
      const left = await mockIds('Lignes_OPE');
      assertFalse(left.includes(7) || left.includes(8));
      assertEqual((await mockIds('Historique_Suppressions')).length, 1, 'une seule entrée d\'historique');
      assertIncludes(norm(root().querySelector('.opg-toast span').textContent), '2 lignes supprimées');
      assertEqual(root().querySelector('[data-opg-empty]'), null, 'plus de ligne vide : le filtre disparaît');
      click(root().querySelector('[data-opg-undo]'));
      await untilAsync(async () => { const back = await mockIds('Lignes_OPE'); return back.includes(7) && back.includes(8); }, 'les deux lignes remises');
      unloadPage();
    });

    it('« Valider N cochées » (types) et la suppression ne se mélangent pas : hors « Lignes vides » il n\'y a pas de bouton de suppression en lot', async function () {
      await loadColPage(); installDeletionMeta();
      assertEqual(root().querySelector('[data-opg-bulkdel]'), null);
      click(chip('todo'));
      assertEqual(root().querySelector('[data-opg-bulkdel]'), null);
      assertTrue(!!root().querySelector('.opg-bar [data-opg-bulk]'), 'la barre du bas porte « Valider » quand des types sont cochés');
      click(root().querySelector('[data-opg-empty]'));
      assertEqual(root().querySelector('[data-opg-bulk]'), null, 'et « Valider » disparaît dans « Lignes vides » : rien à typer sur une ligne vide');
      unloadPage();
    });
  });

  // ===========================================================================================================
  // Montants par année (demande d'Antoine, 08/12/2026) : « au clic sur le consommé, le tableau CP / AE / dispo par année depuis l'installation de la ligne »
  describe('Page OPE — montants par année d\'une ligne (OpeTypesLogic.yearsOf, source : import BO + import UB Invest)', function () {
    const years = (extra, options) => L().yearsOf(Object.assign({
      ligne: Object.assign({ N_OPE: 'OPE-2025-0477', Montant_attribue: 50000, totalCPConsomme: 14000, Consomme_AE: 14000, Attribue_2025: 30000, Attribue_2026: 20000 }, (options && options.ligne) || {}),
      created: '2025-07-17', thisYear: 2026,
      depenses: [{ Code_operation: 'OPE-2025-0477', Exercice: 2025, CP_consomme: 9000, AE_consomme: 12000 }, { Code_operation: ' ope-2025-0477', Exercice: 2025, CP_consomme: 0, AE_consomme: 0 }, { Code_operation: 'OPE-2025-0477', Exercice: 2026, CP_consomme: 5000, AE_consomme: 2000 }]
    }, extra || {}));
    const values = result => result.rows.map(row => [row.year, row.att.value, row.cp.value, row.ae.value, row.dispo.value]);

    it('une ligne par année depuis l\'ouverture : attribué (UB Invest), CP et AE (détail BO) puis disponible = attribué − AE ; le total est celui d\'UB Invest (CP = AE au total, pas par année)', function () {
      const result = years();
      assertDeepEqual(values(result), [[2025, 30000, 9000, 12000, 18000], [2026, 20000, 5000, 2000, 18000]]);
      assertEqual(result.rest, null, 'tout est expliqué par les années : pas de ligne « Non réparti »');
      assertDeepEqual(result.total, { att: 50000, cp: 14000, ae: 14000, dispo: 36000, overBy: 0 });
      assertTrue(result.hasDetail && result.breakdown);
    });

    it('2027 à 2030 (audit C2, contre-essai du 17/12/2026) : l\'attribué d\'UB Invest de 2027 ou de 2030 a sa ligne, il n\'est pas rangé dans « Non réparti » et la première année vue ne dépend pas de l\'année en cours', function () {
      const result = years({}, { ligne: { Montant_attribue: 80333, Attribue_2027: 25111, Attribue_2030: 5222 } });
      assertDeepEqual(result.rows.map(row => row.year), [2025, 2026, 2027, 2028, 2029, 2030], 'les années vont jusqu\'à la dernière qui porte un montant, sans trou');
      const byYear = year => result.rows.find(row => row.year === year);
      assertEqual(byYear(2027).att.value, 25111, '2027 : l\'attribué d\'UB Invest, pas un tiret');
      assertEqual(byYear(2030).att.value, 5222, '2030 : l\'attribué d\'UB Invest, pas un tiret');
      assertEqual(byYear(2028).att.value, 0, 'une année du programme sans montant : un vrai 0 €, pas une donnée absente');
      assertEqual(result.rest, null, 'tout l\'attribué est expliqué par les années : aucune ligne « Non réparti »');
      assertEqual(result.total.att, 80333);
      // Une OPE qui ne porte que du 2028 : sans aucune colonne d\'avant, la ligne existe et l\'année est dite.
      const only = years({}, { ligne: { Montant_attribue: 9000, Attribue_2025: 0, Attribue_2026: 0, Attribue_2028: 9000 } });
      assertEqual(only.rows.find(row => row.year === 2028).att.value, 9000);
      assertEqual(only.rest, null);
    });

    it('une année sans donnée est « — » (jamais 0 €) avec sa raison ; une année sans dépense dit laquelle ; un 0 € réel reste 0 €', function () {
      const result = years({ created: '2020-02-01' });
      const first = result.rows[0];
      assertEqual(first.year, 2020);
      assertEqual(result.rows.find(row => row.year === 2024).att.value, 0, 'dans les années du programme, un attribué de 0 € est donné par UB Invest : un vrai zéro, pas un tiret');
      [first.att, first.cp, first.ae, first.dispo].forEach(cell => assertTrue(cell.value === null && cell.why.length > 20, 'cellule vide : « — » et une raison : ' + JSON.stringify(cell)));
      assertIncludes(first.cp.why, '2020', 'la raison dit l\'année');
      assertIncludes(first.cp.why, 'import BO');
      assertIncludes(first.att.why, `de ${window.CoreYears.FIRST} à ${window.CoreYears.LAST}`, 'UB Invest ne donne pas l\'attribué hors des années du programme (2020 : avant 2022)');
      const noDetail = years({ depenses: [] }, {});
      assertIncludes(noDetail.rows[0].cp.why, 'L\'import BO n\'est pas encore écrit', 'aucun détail du tout : le dit autrement que « cette année-là », et dit pourquoi');
      assertTrue(noDetail.rows.every(row => row.cp.value === null && row.ae.value === null && row.dispo.value === null), 'sans détail BO : aucune valeur inventée par année');
      assertDeepEqual(noDetail.rest && [noDetail.rest.cp.value, noDetail.rest.ae.value], [14000, 14000], 'le cumul UB Invest va dans « Non réparti »');
      const zero = years({ depenses: [{ Code_operation: 'OPE-2025-0477', Exercice: 2025, CP_consomme: 0, AE_consomme: 0 }] });
      assertEqual(zero.rows[0].cp.value, 0, 'une dépense détaillée à 0 € est un vrai zéro');
    });

    it('les années vont de l\'ouverture (ou de la première donnée, si plus ancienne) à aujourd\'hui (ou la dernière donnée) ; sans rien : l\'année en cours', function () {
      assertDeepEqual(years({ created: '2023-12-31' }).rows.map(row => row.year), [2023, 2024, 2025, 2026]);
      assertDeepEqual(years({ created: '2026-01-02' }).rows.map(row => row.year), [2025, 2026], 'une donnée plus ancienne que l\'ouverture déclarée est montrée');
      assertDeepEqual(years({ created: '', depenses: [] }, { ligne: { Attribue_2025: 0, Attribue_2026: 0 } }).rows.map(row => row.year), [2026], 'rien d\'ouvert ni de daté : l\'année en cours seulement');
      assertDeepEqual(years({ depenses: [{ Code_operation: 'OPE-2025-0477', Exercice: 2028, CP_consomme: 1, AE_consomme: 1 }] }).rows.map(row => row.year), [2025, 2026, 2027, 2028], 'une dépense future est montrée, jamais perdue');
    });

    it('le disponible d\'une année = attribué − AE de cette année, seulement quand les deux sont connus ; négatif = orange (over) ; le total n\'est jamais négatif', function () {
      const result = years({ depenses: [{ Code_operation: 'OPE-2025-0477', Exercice: 2026, CP_consomme: 30000, AE_consomme: 30000 }] });
      const y2025 = result.rows.find(row => row.year === 2025), y2026 = result.rows.find(row => row.year === 2026);
      assertEqual(y2025.dispo.value, null, 'attribué connu mais aucun AE daté : pas de disponible');
      assertIncludes(y2025.dispo.why, 'consommé AE');
      assertEqual(y2026.dispo.value, -10000);
      assertTrue(y2026.dispo.over, 'orange');
      const over = years({}, { ligne: { totalCPConsomme: 60000, Consomme_AE: 70000 } });
      assertEqual(over.total.dispo, 0, 'jamais négatif');
      assertEqual(over.total.overBy, 10000);
    });

    it('règle générale : les cellules du tableau n\'inventent rien — chaque cellule vide a sa raison, aucune cellule pleine n\'en a ; ce que les années disent + « Non réparti » = les cumuls d\'UB Invest', function () {
      const depenses = code => [{ Code_operation: code, Exercice: 2024, CP_consomme: 100, AE_consomme: 150 }, { Code_operation: code, Exercice: 2026, CP_consomme: 40, AE_consomme: 10 }, { Code_operation: 'AUTRE', Exercice: 2025, CP_consomme: 8099, AE_consomme: 8099 }];
      const scenarios = [
        { ligne: { N_OPE: 'A', Montant_attribue: 1000, totalCPConsomme: 300, Consomme_AE: 300 }, created: '2024-05-01', depenses: depenses('A') },                  // détail partiel, pas d'attribué par année
        { ligne: { N_OPE: 'B', Montant_attribue: 1000, totalCPConsomme: 140, Consomme_AE: 160, Attribue_2024: 400, Attribue_2025: 400 }, created: '2023-05-01', depenses: depenses('B') },
        { ligne: { N_OPE: 'C', Montant_attribue: 0, totalCPConsomme: 0, Consomme_AE: 0 }, created: '', depenses: [] },
        { ligne: { N_OPE: '', Montant_attribue: 500, totalCPConsomme: 20, Consomme_AE: 20 }, created: '2025-01-01', depenses: depenses('') },                     // sans N° OPE : aucun détail rattaché
        { ligne: { N_OPE: 'D', Montant_attribue: 1000, totalCPConsomme: 50, Consomme_AE: 50, Attribue_2024: 1000 }, created: '2024-01-01', depenses: depenses('D') } // détail BO > cumul UB Invest : rien de négatif
      ];
      scenarios.forEach(scenario => {
        const result = L().yearsOf(Object.assign({ thisYear: 2026 }, scenario));
        const cells = result.rows.flatMap(row => [row.att, row.cp, row.ae, row.dispo]).concat(result.rest ? [result.rest.att, result.rest.cp, result.rest.ae, result.rest.dispo] : []);
        cells.forEach(cell => {
          assertTrue((cell.value === null) === (cell.why !== ''), `cellule ${JSON.stringify(cell)} de ${scenario.ligne.N_OPE || '(sans code)'} : vide ⇔ raison`);
          assertTrue(cell.value === null || Number.isFinite(cell.value));
        });
        const sumOf = key => result.rows.reduce((total, row) => total + (row[key].value || 0), 0) + (result.rest ? result.rest[key].value : 0);
        const t = result.total;
        assertTrue(sumOf('cp') >= Math.min(t.cp, sumOf('cp')), 'somme calculable');
        if (result.rest) { // le détail ne dépasse jamais le cumul dans ces jeux, sauf D : alors « Non réparti » est à 0 et le total reste celui d\'UB Invest
          const detailCP = result.rows.reduce((total, row) => total + (row.cp.value || 0), 0), detailAE = result.rows.reduce((total, row) => total + (row.ae.value || 0), 0);
          assertEqual(Math.round(detailCP + result.rest.cp.value), Math.max(t.cp, detailCP), `${scenario.ligne.N_OPE} : CP daté + non réparti`);
          assertEqual(Math.round(detailAE + result.rest.ae.value), Math.max(t.ae, detailAE), `${scenario.ligne.N_OPE} : AE daté + non réparti`);
        }
        assertTrue(t.dispo >= 0, 'le total n\'est jamais négatif');
      });
      const noCode = L().yearsOf({ ligne: scenarios[3].ligne, created: '2025-01-01', depenses: depenses(''), thisYear: 2026 });
      assertTrue(noCode.rows.every(row => row.cp.value === null) && !noCode.hasDetail, 'une ligne sans N° OPE ne se rattache à aucune dépense');
      assertTrue(L().yearsOf({ ligne: scenarios[0].ligne, created: '2024-05-01', depenses: depenses('A'), thisYear: 2026 }).rows.every(row => row.cp.value !== 8099), 'les dépenses d\'une autre OPE ne comptent pas');
    });

    // Antoine (08/12/2026, OPE-2025-0477 : tout le consommé en « Non réparti » alors que l'import BO venait d'être chargé) : le tableau dit OÙ EN EST l'import BO pour cette OPE.
    it('où en est l\'import BO pour cette OPE : pas écrit / rien pour elle / dépenses sans exercice / daté — la note, les bulles et « Non réparti » le disent, jamais une valeur inventée', function () {
      const empty = years({ depenses: [] });
      assertEqual(empty.source, 'empty');
      assertEqual(empty.note.text, 'Import BO pas encore écrit : le consommé n\'est pas daté.');
      assertIncludes(empty.rest.why, 'pas encore écrit');
      const other = years({ depenses: [{ Code_operation: 'OPE-AUTRE', Exercice: 2025, CP_consomme: 1, AE_consomme: 1 }] });
      assertEqual(other.source, 'other');
      assertEqual(other.note.text, 'Aucune dépense de cette OPE dans l\'import BO.');
      assertIncludes(other.rows[0].cp.why, 'ne contient aucune dépense pour cette OPE');
      assertIncludes(other.rest.why, 'rien pour cette OPE');
      const undated = years({ depenses: [{ Code_operation: 'OPE-2025-0477', Exercice: 0, CP_consomme: 1000, AE_consomme: 1000 }, { Code_operation: 'OPE-2025-0477', Exercice: null, CP_consomme: 500, AE_consomme: 500 }] });
      assertEqual(undated.source, 'undated');
      assertEqual(undated.note.text, '2 dépenses de l\'import BO sans exercice : elles restent non réparties.');
      assertDeepEqual([undated.rest.cp.value, undated.rest.ae.value], [14000, 14000], 'sans exercice, une dépense ne peut entrer dans aucune année : elle reste dans « Non réparti »');
      assertIncludes(undated.rest.why, 'n\'ont pas d\'exercice');
      const dated = years();
      assertEqual(dated.source, 'ok');
      assertEqual(dated.note, null, 'le détail daté couvre le cumul : rien à signaler');
      assertEqual(dated.rest, null, '« Non réparti » ne garde que ce que les années n\'expliquent pas : ici rien');
      const partial = years({ depenses: [{ Code_operation: 'OPE-2025-0477', Exercice: 2025, CP_consomme: 9000, AE_consomme: 12000 }] });
      assertEqual(partial.source, 'ok');
      assertDeepEqual([partial.rest.cp.value, partial.rest.ae.value], [5000, 2000], 'le reste = le cumul d\'UB Invest moins ce que l\'import BO date');
      assertIncludes(partial.rest.why, 'ne retrouve pas');
      const nothingSpent = years({ depenses: [] }, { ligne: { totalCPConsomme: 0, Consomme_AE: 0 } });
      assertEqual(nothingSpent.note, null, 'rien de consommé : rien à dater, aucune note');
    });

    it('« Non réparti » : seulement quand il dit autre chose que le total ; le même total n\'est pas dit deux fois', function () {
      const nothing = years({ depenses: [] }, { ligne: { Attribue_2025: 0, Attribue_2026: 0 } });
      assertEqual(nothing.rest, null, 'aucune année expliquée : seul le total existe');
      assertIncludes(nothing.rows[0].att.why, 'le total', 'et la bulle renvoie au total');
      const partial = years({ depenses: [{ Code_operation: 'OPE-2025-0477', Exercice: 2025, CP_consomme: 100, AE_consomme: 100 }] }, { ligne: { Attribue_2025: 0, Attribue_2026: 0 } });
      assertTrue(!!partial.rest && partial.rest.att.value === 50000, 'attribué non détaillé par année : « Non réparti »');
      assertIncludes(partial.rows[0].att.why, '« Non réparti »');
    });
  });

  describe('Page OPE — montants par année : le tableau du clic sur le consommé', function () {
    const NOW = new Date().getFullYear();
    const YEAR_LIGNES = () => COL_LIGNES().concat([
      ligne(11, 'OPE-2025-0477', { Bailleur: ['L', 1], Montant_attribue: 50000, totalCPConsomme: 14000, Consomme_AE: 14000, Attribue_2025: 30000, Attribue_2026: 20000, Date_ouverture_OPE: UTC(2025, 7, 17) }),
      ligne(12, 'OPE-SANSDETAIL', { Bailleur: ['L', 1], Montant_attribue: 80000, totalCPConsomme: 30000, Consomme_AE: 35000, Date_ouverture_OPE: UTC(2024, 3, 1) })
    ]);
    const YEAR_DEPENSES = () => COL_DEPENSES().concat([
      { id: 2, Exercice: 2025, Code_operation: 'OPE-2025-0477', Nature_depense: 'M10', CP_consomme: 9000, AE_consomme: 12000, Fournisseur: 'ACME', Date_creation: UTC(2025, 9, 1) },
      { id: 3, Exercice: 2026, Code_operation: 'OPE-2025-0477', Nature_depense: 'M30', CP_consomme: 5000, AE_consomme: 2000, Fournisseur: 'Paie', Date_creation: UTC(2026, 3, 1) }
    ]);
    const loadYears = () => loadColPage({ Lignes_OPE: YEAR_LIGNES(), Depenses_OPE: YEAR_DEPENSES() });
    const rowsOf = code => Array.from(colRow(code).querySelectorAll('.opg-pn tbody tr')).map(tr => Array.from(tr.children).map(td => norm(td.textContent)));

    it('le cas d\'Antoine (CP = AE = 14 000 €) : une ligne par année depuis l\'ouverture, CP et AE différents par année, puis le total ; « — » avec sa bulle pour une année sans donnée', async function () {
      await loadYears();
      click(pcOf('OPE-2025-0477'));
      const rows = rowsOf('OPE-2025-0477');
      assertDeepEqual(rows.slice(0, 2), [['2025', '30 000 €', '9 000 €', '12 000 €', '18 000 €'], ['2026', '20 000 €', '5 000 €', '2 000 €', '18 000 €']].slice(0, NOW === 2025 ? 1 : 2), 'les deux premières années');
      for (let year = 2027; year <= NOW; year += 1) assertTrue(rows.some(row => row[0] === String(year) && row[2] === '—'), `${year} : aucune dépense détaillée → tiret`);
      assertDeepEqual(rows[rows.length - 1], ['Total', '50 000 €', '14 000 €', '14 000 €', '36 000 €']);
      assertEqual(colRow('OPE-2025-0477').querySelector('.opg-pc span').textContent, '28 %', 'le % de la ligne est celui du total du tableau');
      unloadPage();
    });

    it('sans détail BO : chaque année est « — » avec une bulle qui dit pourquoi, le seul chiffre est le total d\'UB Invest (« Non réparti » ne le répète pas)', async function () {
      await loadYears();
      click(pcOf('OPE-SANSDETAIL'));
      const panel = colRow('OPE-SANSDETAIL').querySelector('.opg-pn');
      const rows = rowsOf('OPE-SANSDETAIL');
      assertEqual(rows.filter(row => /^\d{4}$/.test(row[0])).length, NOW - 2024 + 1, 'de l\'ouverture (2024) à aujourd\'hui');
      assertTrue(rows.filter(row => /^\d{4}$/.test(row[0])).every(row => row.slice(1).every(cell => cell === '—')), 'rien de daté : que des tirets');
      assertFalse(rows.some(row => row[0] === 'Non réparti'), 'le total n\'est pas dit deux fois');
      assertDeepEqual(rows[rows.length - 1], ['Total', '80 000 €', '30 000 €', '35 000 €', '45 000 €']);
      const dashes = Array.from(panel.querySelectorAll('.opg-yd'));
      assertEqual(dashes.length, 4 * (NOW - 2024 + 1), 'un tiret par cellule vide');
      dashes.forEach(dash => assertTrue(dash.title.length > 20 && dash.getAttribute('tabindex') === '0', `chaque tiret a sa bulle (souris et clavier) : « ${dash.title} »`));
      assertIncludes(dashes[0].title, 'attribué par année');
      assertIncludes(dashes[1].title, 'import BO');
      unloadPage();
    });

    it('un détail BO partiel : les années détaillées, puis « Non réparti » = ce que le cumul d\'UB Invest garde d\'inexpliqué, puis le total', async function () {
      await loadColPage({
        Lignes_OPE: YEAR_LIGNES().concat([ligne(13, 'OPE-PARTIEL', { Bailleur: ['L', 1], Montant_attribue: 60000, totalCPConsomme: 20000, Consomme_AE: 25000, Date_ouverture_OPE: UTC(2025, 1, 10) })]),
        Depenses_OPE: YEAR_DEPENSES().concat([{ id: 9, Exercice: 2025, Code_operation: 'OPE-PARTIEL', Nature_depense: 'M10', CP_consomme: 5000, AE_consomme: 8000, Fournisseur: 'ACME', Date_creation: UTC(2025, 5, 1) }])
      });
      click(pcOf('OPE-PARTIEL'));
      const rows = rowsOf('OPE-PARTIEL');
      assertDeepEqual(rows[0], ['2025', '—', '5 000 €', '8 000 €', '—']);
      assertDeepEqual(rows.filter(row => row[0] === 'Non réparti')[0], ['Non réparti', '60 000 €', '15 000 €', '17 000 €', '—']);
      assertDeepEqual(rows[rows.length - 1], ['Total', '60 000 €', '20 000 €', '25 000 €', '35 000 €']);
      assertIncludes(colRow('OPE-PARTIEL').querySelector('.opg-yl').title, 'ne retrouve pas', 'la bulle de « Non réparti » : ce que le détail daté de l\'import BO ne retrouve pas');
      unloadPage();
    });

    it('règle générale : sur toutes les lignes de la page, chaque tiret du tableau a une bulle et la ligne Total est celle d\'UB Invest (le % de la ligne en découle)', async function () {
      await loadYears();
      const codes = ['OPE-FARE', 'OPE-SAT', 'OPE-DEUX', 'OPE-REV', 'OPE-DEPASSE', 'OPE-2025-0477', 'OPE-SANSDETAIL'];
      for (const code of codes) {
        if (!colRow(code)) continue;
        const button = pcOf(code);
        if (!button.matches('button')) continue;
        click(button);
        const panel = colRow(code).querySelector('.opg-pn');
        assertTrue(!!panel, `${code} : tableau ouvert`);
        panel.querySelectorAll('.opg-yd').forEach(dash => assertTrue(dash.title.trim().length > 0, `${code} : un tiret sans bulle`));
        const ligneRow = window.CoreState.getTable('Lignes_OPE').find(item => item.N_OPE === code);
        const total = panelRows(panel).pop();
        assertTrue(total[0].startsWith('Total'), 'dernière ligne : Total');
        assertEqual(total[2], window.DashboardLogic.eur(Number(ligneRow.totalCPConsomme) || 0).replace(/[  ]/g, ' '), `${code} : le total CP est le cumul d'UB Invest`);
        click(button);
      }
      unloadPage();
    });

    it('rien n\'est écrit en ouvrant le tableau par année, et le tableau tient dans la carte à 1 100 px sans défilement de côté', async function () {
      await atWidth1100(async () => {
        await loadYears();
        window.__TEST_CALLS__.length = 0;
        click(pcOf('OPE-SANSDETAIL'));
        assertEqual(window.__TEST_CALLS__.length, 0, 'lecture seule');
        const panel = colRow('OPE-SANSDETAIL').querySelector('.opg-pn'), card = root().querySelector('.opg-card');
        const box = panel.getBoundingClientRect(), outer = card.getBoundingClientRect();
        assertTrue(box.left >= outer.left - 0.5 && box.right <= outer.right + 0.5, 'dans la carte');
        assertTrue(panel.scrollWidth <= panel.clientWidth + 1, 'sans défilement de côté');
        assertTrue(Array.from(panel.querySelectorAll('td, th')).every(cell => cell.scrollWidth <= cell.clientWidth + 1), 'aucune cellule coupée');
        unloadPage();
      });
    });
  });

  // ===========================================================================================================
  // 08/12/2026, 10:10 (Antoine) : « la colonne reversé à ne va pas chercher la bonne colonne, ça affiche les deux partenaires au lieu de celui lié à l'OPE ; faut aller chercher sur la table OPE
  // pas Projet ici ». OPE-2026-0258 et 0259 d'un même projet affichaient toutes deux « BSA, Sciences Po » (les partenaires de la convention, ceux de TOUTES les OPE du projet).
  // ===========================================================================================================
  describe('Page OPE — « Reversé à » vient de la LIGNE OPE, jamais des partenaires du projet', function () {
    const ETABS = [{ id: 1, Acronyme: 'BSA', Nom_complet: 'Bordeaux Sciences Agro' }, { id: 2, Acronyme: 'Sciences Po', Nom_complet: 'Sciences Po Bordeaux' }];
    const SUDS = extra => proj(1, 'SUDS', Object.assign({ Programme: 1, Convention_de_reversement: true, Partenaire_s_convention_reversement: ['L', 1, 2], Convention_montant_partenaire_1: 30000, Convention_montant_partenaire_2: 20000 }, extra));
    const REV = extra => Object.assign({ Bailleur: ['L', 1], Type_ligne_OPE: 'Reversement', Montant_attribue: 25000 }, extra);
    const rvNames = code => Array.from(colRow(code).querySelectorAll('.opg-rv > *')).map(el => norm(el.textContent));
    const withModal = async run => {
      const real = window.ProjectModal.open, opened = [];
      window.ProjectModal.open = (record, options) => { opened.push({ id: record && record.id, tab: options && options.tab }); };
      try { await run(opened); } finally { window.ProjectModal.open = real; }
    };
    const load = (projets, lignes) => loadColPage({ Projets: projets, Lignes_OPE: lignes, Etablissements: ETABS, Depenses_OPE: [] });

    it('le cas d\'Antoine : deux OPE d\'un même projet à deux partenaires — chacune montre le SIEN, que le projet les range dans deux rangs ou dans un seul', async function () {
      const lignes = () => [ligne(1, 'OPE-2026-0258', REV({ Reverse_a_partenaire: 1 })), ligne(2, 'OPE-2026-0259', REV({ Reverse_a_partenaire: 2 }))];
      for (const [name, projets] of [['deux rangs', [SUDS({ Ligne_OPE: ['L', 1], Ligne_OPE_2: ['L', 2] })]], ['un seul rang, deux lignes', [SUDS({ Ligne_OPE: ['L', 1, 2] })]]]) {
        await load(projets, lignes());
        assertDeepEqual(rvNames('OPE-2026-0258'), ['BSA'], `${name} : 0258 → BSA seul`);
        assertDeepEqual(rvNames('OPE-2026-0259'), ['Sciences Po'], `${name} : 0259 → Sciences Po seul`);
        assertEqual(colRow('OPE-2026-0258').querySelector('[data-opg-assign]'), null, 'un partenaire inscrit : pas d\'état orange');
        unloadPage();
      }
    });

    it('une ligne sans partenaire inscrit n\'emprunte JAMAIS ceux du projet : « Partenaire non affecté » (orange) et un bouton ; le nom d\'un partenaire du projet n\'apparaît pas sur la ligne', async function () {
      await load([SUDS({ Ligne_OPE: ['L', 1], Ligne_OPE_2: ['L', 2] })], [ligne(1, 'OPE-2026-0258', REV()), ligne(2, 'OPE-2026-0259', REV({ Reverse_a_partenaire: 2 }))]);
      const row = colRow('OPE-2026-0258');
      const button = row.querySelector('.opg-wy [data-opg-assign]');
      assertTrue(!!button && button.tagName === 'BUTTON', 'un vrai bouton');
      assertEqual(norm(button.textContent), 'Partenaire non affecté');
      assertEqual(row.querySelector('.opg-rv'), null, 'aucun partenaire nommé');
      ['BSA', 'Sciences Po'].forEach(name => assertFalse(norm(row.textContent).includes(name), `${name} (partenaire du projet) n'est pas dit sur une ligne qui ne le porte pas`));
      assertDeepEqual(rvNames('OPE-2026-0259'), ['Sciences Po'], 'l\'autre ligne garde le sien');
      unloadPage();
    });

    it('le bouton règle : il ouvre la fiche du projet qui porte la ligne, onglet Convention (onglet Budget, où se coche la convention, si elle n\'est pas cochée) ; sans projet, rien à affecter', async function () {
      await withModal(async opened => {
        await load([SUDS({ Ligne_OPE: ['L', 1] })], [ligne(1, 'OPE-2026-0258', REV()), ligne(2, 'OPE-SANSPROJET', REV())]);
        click(colRow('OPE-2026-0258').querySelector('[data-opg-assign]'));
        assertDeepEqual(opened, [{ id: 1, tab: 'conventions' }], 'la fiche du projet, onglet Convention : c\'est là qu\'on dit quel partenaire reçoit quelle OPE');
        const orphan = colRow('OPE-SANSPROJET');
        assertEqual(orphan.querySelector('[data-opg-assign]'), null, 'aucun projet : pas de bouton qui ne mènerait nulle part');
        assertEqual(norm(orphan.querySelector('.opg-wy .opg-dim').textContent), '—');
        assertIncludes(orphan.querySelector('.opg-wy .opg-dim').title, 'Aucun projet');
        unloadPage();
        opened.length = 0;
        await load([SUDS({ Ligne_OPE: ['L', 1], Convention_de_reversement: false })], [ligne(1, 'OPE-2026-0258', REV())]);
        click(colRow('OPE-2026-0258').querySelector('[data-opg-assign]'));
        assertDeepEqual(opened, [{ id: 1, tab: 'budget' }], 'convention pas cochée : l\'onglet Budget, où la cocher');
        unloadPage();
      });
    });

    it('règle générale (zéro impasse) : toute OPE de reversement montre ses partenaires, ou le bouton qui l\'affecte, ou (sans projet) un tiret expliqué — jamais une cellule muette ni la liste du projet', async function () {
      const lignes = [
        ligne(1, 'OPE-R1', REV({ Reverse_a_partenaire: 1 })), ligne(2, 'OPE-R2', REV({ Reverse_a_partenaire: 2, Reverse_a_partenaire_2: 1 })), ligne(3, 'OPE-R3', REV()),
        ligne(4, 'OPE-R4', REV()), ligne(5, 'OPE-R5', REV({ Reverse_a: 1 }))
      ];
      const projets = [SUDS({ Ligne_OPE: ['L', 1, 2, 3] }), proj(2, 'AUTRE', { Programme: 1, Ligne_OPE: ['L', 5] })]; // R4 : aucun projet
      await load(projets, lignes);
      const seen = { names: 0, button: 0, dash: 0 };
      Array.from(root().querySelectorAll('[data-opg-row]')).forEach(el => {
        const code = el.querySelector('[data-opg-ope-open]').textContent, line = lignes.find(item => item.N_OPE === code);
        const cell = el.querySelector('.opg-wy');
        const names = Array.from(cell.querySelectorAll('.opg-rv > *')).map(item => norm(item.textContent)), button = cell.querySelector('[data-opg-assign]'), dash = cell.querySelector('.opg-dim');
        assertTrue(names.length > 0 || !!button || (!!dash && dash.title.length > 10), `${code} : une réponse (noms, bouton ou tiret expliqué), pas une cellule muette`);
        const own = [line.Reverse_a_partenaire, line.Reverse_a_partenaire_2].filter(Boolean).map(id => ETABS.find(item => item.id === id).Acronyme);
        if (own.length) assertDeepEqual(names, own, `${code} : exactement les partenaires de sa ligne`);
        else if (!line.Reverse_a) assertEqual(names.length, 0, `${code} : sans partenaire inscrit, aucun nom`);
        seen.names += names.length ? 1 : 0; seen.button += button ? 1 : 0; seen.dash += dash && !names.length && !button ? 1 : 0;
      });
      assertTrue(seen.names >= 3 && seen.button >= 1 && seen.dash >= 1, 'le jeu couvre les trois réponses : ' + JSON.stringify(seen));
      unloadPage();
    });

    it('à 1 100 px, « Partenaire non affecté » reste dans sa colonne (aucune coupure, aucun débordement) et la ligne ne grossit pas au-delà de deux lignes de texte', async function () {
      await atWidth1100(async () => {
        await load([SUDS({ Ligne_OPE: ['L', 1] })], [ligne(1, 'OPE-2026-0258', REV())]);
        const row = colRow('OPE-2026-0258'), cell = row.querySelector('.opg-wy'), button = row.querySelector('[data-opg-assign]');
        assertTrue(cell.scrollWidth <= cell.clientWidth + 1, 'dans la colonne');
        assertTrue(getComputedStyle(button).color !== getComputedStyle(row.querySelector('.opg-lk')).color, 'orange : pas la couleur d\'un lien ni du texte');
        assertTrue(button.getBoundingClientRect().right <= row.getBoundingClientRect().right, 'dans la ligne');
        assertTrue(row.querySelector('.opg-rg').getBoundingClientRect().height <= 62, 'au plus deux lignes de texte : ' + row.querySelector('.opg-rg').getBoundingClientRect().height);
        unloadPage();
      });
    });
  });

  // ===========================================================================================================
  // 08/12/2026, 10:11 (Antoine) : « quand on a cliqué dans OPE sur le pourcentage, le volet qui s'ouvre en dessous ne se replie pas quand on replie le volet de l'OPE ».
  // ===========================================================================================================
  describe('Page OPE — volets : un sous-volet ne survit jamais à la fermeture de son parent', function () {
    const SHARED = () => COL_PROJETS().concat([proj(8, 'ETA', { Programme: 2, Ligne_OPE: ['L', 2] })]); // OPE-DEUX (GAMMA, DELTA) et OPE-SAT (BETA, ETA) : deux lignes à « N projets »
    const toggleOf = code => colRow(code).querySelector('[data-opg-toggle]');
    const panels = code => colRow(code).querySelectorAll('.opg-pn').length;
    const listOpen = code => !!colRow(code).querySelector('.opg-det');

    it('replier « N projets » referme le tableau par année ouvert sous la ligne (le cas d\'Antoine) ; le refermer d\'abord ne touche pas au volet des projets', async function () {
      await loadColPage({ Projets: SHARED() });
      click(toggleOf('OPE-DEUX'));
      click(pcOf('OPE-DEUX'));
      assertTrue(listOpen('OPE-DEUX') && panels('OPE-DEUX') === 1, 'projets dépliés et tableau par année ouvert');
      click(toggleOf('OPE-DEUX'));
      assertFalse(listOpen('OPE-DEUX'), 'la liste des projets est repliée');
      assertEqual(panels('OPE-DEUX'), 0, 'et le tableau par année avec elle');
      assertEqual(P().state().amt, 0);
      assertEqual(pcOf('OPE-DEUX').getAttribute('aria-expanded'), 'false', 'le % n\'annonce plus un volet ouvert');
      click(toggleOf('OPE-DEUX')); click(pcOf('OPE-DEUX'));
      click(root().querySelector('[data-opg-amt-close]'));
      assertTrue(listOpen('OPE-DEUX') && panels('OPE-DEUX') === 0, '« Fermer » ne referme que le tableau : le volet parent reste ouvert');
      unloadPage();
    });

    it('replier « N projets » referme aussi la confirmation de suppression ouverte sous la ligne', async function () {
      await loadColPage({ Projets: SHARED() }); installDeletionMeta();
      click(toggleOf('OPE-DEUX'));
      click(colRow('OPE-DEUX').querySelector('[data-opg-del]'));
      await waitPanel('confirmation');
      assertTrue(panels('OPE-DEUX') >= 1 && listOpen('OPE-DEUX'));
      click(toggleOf('OPE-DEUX'));
      assertEqual(panels('OPE-DEUX'), 0, 'plus aucun panneau sous la ligne');
      assertEqual(P().state().ask, null);
      unloadPage();
    });

    it('un seul volet de projets à la fois : en ouvrir un autre ferme le premier ET ses sous-volets ; un tableau ouvert sur une ligne dont le volet n\'était pas ouvert reste', async function () {
      await loadColPage({ Projets: SHARED() });
      click(toggleOf('OPE-DEUX')); click(pcOf('OPE-DEUX'));
      click(toggleOf('OPE-SAT'));
      assertFalse(listOpen('OPE-DEUX'), 'le premier volet est refermé');
      assertEqual(panels('OPE-DEUX'), 0, 'et son tableau par année avec lui');
      assertTrue(listOpen('OPE-SAT'));
      click(pcOf('OPE-SAT')); click(pcOf('OPE-DEUX'));
      assertEqual(panels('OPE-DEUX'), 1, 'le tableau d\'une ligne dont le volet n\'est pas ouvert s\'ouvre');
      assertEqual(P().state().amt, Number(colRow('OPE-DEUX').getAttribute('data-opg-row')));
      click(toggleOf('OPE-SAT'));
      assertEqual(panels('OPE-DEUX'), 1, 'replier le volet d\'une AUTRE ligne ne ferme pas ce tableau');
      unloadPage();
    });

    it('règle générale : sur toutes les lignes à volet, ouvrir (projets + tableau), replier le parent ne laisse AUCUN panneau ; une ligne que les filtres cachent perd ses volets (ils ne reviennent pas avec elle)', async function () {
      await loadColPage({ Projets: SHARED() });
      const withToggle = Array.from(root().querySelectorAll('[data-opg-toggle]')).map(el => el.closest('[data-opg-row]').querySelector('[data-opg-ope-open]').textContent);
      assertTrue(withToggle.length >= 2, 'le jeu a plusieurs lignes à volet : ' + withToggle.join(','));
      for (const code of withToggle) {
        click(toggleOf(code));
        const amount = pcOf(code);
        if (amount.matches('button')) click(amount);
        click(toggleOf(code));
        assertEqual(panels(code), 0, `${code} : le parent est replié, aucun sous-volet ne reste`);
        assertFalse(listOpen(code), `${code} : liste repliée`);
      }
      click(toggleOf('OPE-DEUX')); click(pcOf('OPE-DEUX'));
      const input = byId('opg-search');
      setValue(input, 'OPE-FARE'); fire(input, 'input');
      assertDeepEqual(codes(), ['OPE-FARE']);
      setValue(input, ''); fire(input, 'input');
      assertEqual(panels('OPE-DEUX'), 0, 'la ligne cachée puis revenue a perdu son tableau');
      assertFalse(listOpen('OPE-DEUX'), 'et son volet de projets');
      unloadPage();
    });
  });


  // ===========================================================================================================
  // 08/12/2026, 10:11 (Antoine, OPE-2025-0477) : tout le consommé tombait dans « Non réparti » alors que l'import BO venait d'être chargé. Le tableau dit où en est l'import BO pour la ligne
  // (pas écrit, rien pour elle, dépenses sans exercice), avec le bouton qui l'ouvre, et relit Depenses_OPE à chaque ouverture (écrit depuis un autre onglet, ou après l'ouverture de la page).
  // ===========================================================================================================
  describe('Page OPE — tableau par année : où en est l\'import BO (Depenses_OPE)', function () {
    const LIGNES = () => COL_LIGNES().concat([ligne(11, 'OPE-2025-0477', { Bailleur: ['L', 1], Montant_attribue: 50000, totalCPConsomme: 14000, Consomme_AE: 14000, Attribue_2025: 30000, Attribue_2026: 20000, Date_ouverture_OPE: UTC(2025, 7, 17) })]);
    const BO = [{ id: 2, Exercice: 2025, Code_operation: 'OPE-2025-0477', Nature_depense: 'M10', CP_consomme: 9000, AE_consomme: 12000, Fournisseur: 'ACME', Date_creation: UTC(2025, 9, 1) },
      { id: 3, Exercice: 2026, Code_operation: 'OPE-2025-0477', Nature_depense: 'M30', CP_consomme: 5000, AE_consomme: 2000, Fournisseur: 'Paie', Date_creation: UTC(2026, 3, 1) }];
    const CODE = 'OPE-2025-0477';
    const panelOf = () => colRow(CODE).querySelector('.opg-pn');
    const rowsOfCode = () => Array.from(panelOf().querySelectorAll('tbody tr')).map(tr => Array.from(tr.children).map(td => norm(td.textContent)));
    const withImportPage = async run => {
      const page = window.ImportHistoriquePage, real = { open: page.open, render: page.render, tab: page.state.tab }, calls = [];
      page.open = async () => { calls.push('open'); }; page.render = () => { calls.push('render'); };
      try { await run(calls, page); } finally { page.open = real.open; page.render = real.render; page.state.tab = real.tab; }
    };

    it('import BO pas encore écrit (table vide) : une note orange sous les années, « Non réparti » porte le cumul avec sa bulle, et le bouton ouvre l\'import BO (onglet Import BO)', async function () {
      await withImportPage(async (calls, page) => {
        await loadColPage({ Lignes_OPE: LIGNES(), Depenses_OPE: [] });
        click(pcOf(CODE));
        const note = panelOf().querySelector('.opg-pnt');
        assertEqual(norm(note.textContent), 'Import BO pas encore écrit : le consommé n\'est pas daté.');
        const rest = rowsOfCode().find(row => row[0] === 'Non réparti');
        assertDeepEqual(rest.slice(2, 4), ['14 000 €', '14 000 €'], 'le cumul d\'UB Invest, non daté');
        assertIncludes(panelOf().querySelector('.opg-yl').title, 'pas encore écrit');
        const button = panelOf().querySelector('[data-opg-bo]');
        assertEqual(norm(button.textContent), 'Ouvrir l\'import BO');
        click(button);
        await waitFor(() => calls.includes('render'), 'import ouvert');
        assertDeepEqual(calls, ['open', 'render']);
        assertEqual(page.state.tab, 'bo', 'l\'onglet Import BO, le seul qui écrit le détail daté');
        unloadPage();
      });
    });

    it('import BO écrit mais sans cette OPE : la note le dit (aucune dépense de cette OPE) avec le même bouton', async function () {
      await loadColPage({ Lignes_OPE: LIGNES(), Depenses_OPE: COL_DEPENSES() });
      click(pcOf(CODE));
      assertEqual(norm(panelOf().querySelector('.opg-pnt').textContent), 'Aucune dépense de cette OPE dans l\'import BO.');
      assertTrue(!!panelOf().querySelector('[data-opg-bo]'));
      unloadPage();
    });

    it('import BO écrit et daté pour cette OPE : les années sont remplies, « Non réparti » disparaît, ni note ni bouton', async function () {
      await loadColPage({ Lignes_OPE: LIGNES(), Depenses_OPE: BO });
      click(pcOf(CODE));
      const rows = rowsOfCode();
      assertDeepEqual(rows.slice(0, 2), [['2025', '30 000 €', '9 000 €', '12 000 €', '18 000 €'], ['2026', '20 000 €', '5 000 €', '2 000 €', '18 000 €']]);
      assertFalse(rows.some(row => row[0] === 'Non réparti'), 'plus rien de non daté');
      assertEqual(panelOf().querySelector('.opg-pnt'), null);
      assertEqual(panelOf().querySelector('[data-opg-bo]'), null);
      unloadPage();
    });

    it('dépenses de l\'import BO sans exercice : la note le dit et elles restent « Non réparti » (ce qui n\'a vraiment pas de date)', async function () {
      await loadColPage({ Lignes_OPE: LIGNES(), Depenses_OPE: [{ id: 2, Exercice: 0, Code_operation: CODE, CP_consomme: 14000, AE_consomme: 14000 }] });
      click(pcOf(CODE));
      assertEqual(norm(panelOf().querySelector('.opg-pnt').textContent), '1 dépense de l\'import BO sans exercice : elle reste non répartie.');
      assertDeepEqual(rowsOfCode().find(row => row[0] === 'Non réparti').slice(2, 4), ['14 000 €', '14 000 €']);
      unloadPage();
    });

    it('le détail écrit APRÈS l\'ouverture de la page (autre onglet) est relu à l\'ouverture du tableau : la note disparaît et les années se remplissent', async function () {
      await loadColPage({ Lignes_OPE: LIGNES(), Depenses_OPE: [] });
      click(pcOf(CODE));
      assertTrue(!!panelOf().querySelector('.opg-pnt'), 'au départ : import BO pas écrit');
      click(panelOf().querySelector('[data-opg-amt-close]'));
      window.__mockSetTable('Depenses_OPE', columnar(BO));
      click(pcOf(CODE));
      await waitFor(() => !panelOf().querySelector('.opg-pnt'), 'tableau relu avec l\'import BO');
      assertDeepEqual(rowsOfCode()[0], ['2025', '30 000 €', '9 000 €', '12 000 €', '18 000 €']);
      assertFalse(rowsOfCode().some(row => row[0] === 'Non réparti'));
      unloadPage();
    });

    it('une relecture impossible garde le tableau tel quel (aucune erreur, aucune écriture)', async function () {
      await loadColPage({ Lignes_OPE: LIGNES(), Depenses_OPE: BO });
      const real = window.CoreGrist.getTable;
      window.CoreGrist.getTable = async name => { if (name === 'Depenses_OPE') throw new Error('refusée'); return real.call(window.CoreGrist, name); };
      try {
        window.__TEST_CALLS__.length = 0;
        click(pcOf(CODE));
        await new Promise(resolve => setTimeout(resolve, 30));
        assertEqual(rowsOfCode()[0][2], '9 000 €', 'le détail déjà lu reste affiché');
        assertDeepEqual(window.__TEST_CALLS__.map(call => `${call.type} ${call.table}`), [], 'lecture seule');
      } finally { window.CoreGrist.getTable = real; unloadPage(); }
    });

    it('à 1 100 px, la note et ses deux boutons tiennent dans le tableau (aucune coupure, la carte ne déborde pas)', async function () {
      await atWidth1100(async () => {
        await loadColPage({ Lignes_OPE: LIGNES(), Depenses_OPE: [] });
        click(pcOf(CODE));
        const panel = panelOf(), card = root().querySelector('.opg-card'), box = panel.getBoundingClientRect(), outer = card.getBoundingClientRect();
        assertTrue(box.left >= outer.left - 0.5 && box.right <= outer.right + 0.5, 'dans la carte');
        assertTrue(panel.scrollWidth <= panel.clientWidth + 1, 'sans défilement de côté');
        const note = panel.querySelector('.opg-pnt'), foot = panel.querySelector('.opg-pnf');
        assertTrue(note.getBoundingClientRect().height <= 40, 'la note tient sur deux lignes : ' + note.getBoundingClientRect().height);
        assertTrue(foot.getBoundingClientRect().right <= box.right + 0.5, 'les boutons restent dans le panneau');
        assertTrue(Array.from(panel.querySelectorAll('td, th, button')).every(cell => cell.scrollWidth <= cell.clientWidth + 1), 'rien de coupé');
        unloadPage();
      });
    });
  });

})();
