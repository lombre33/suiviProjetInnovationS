/**
 * Non-regression suite : comparaison de la structure UB Invest (Programme > Projet > Financements) et du Dashboard, dans la page Contrôle de gestion (04/12/2026).
 *
 * Antoine : « dans la partie contrôle, avec le script d'import, recréer la structure d'UB Invest (Programme > Projet > Financements) et la comparer à la version du Dashboard pour voir les projets
 * manquants, puis les financements manquants ou en trop ». Règles pures : js/pages/structure-compare-logic.js (rejoue l'import : ImportWaitingLogic.replay). Données fictives.
 */
(function () {
  'use strict';

  const S = () => window.StructureCompareLogic;
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const proj = (id, name, extra) => Object.assign({ id, Acronyme: name, Projet: name, Programme: 1, Statut_operationnel_projet: 'en cours', Date_debut_Projet: UTC(2024, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31) }, extra);
  const lg = (id, code, extra) => Object.assign({ id, N_OPE: code, installe_chez: 1, Type_ligne_OPE: 'Projet', Bailleur: ['L', 1], Montant_attribue: 1000 }, extra); // 1000 = le montant par défaut de `exp` : un jeu cohérent n'a aucun écart de montant
  const exp = (id, projet, ope, financeur, extra) => Object.assign({
    id, Lot: '2026-11-30T09:00:00Z', Programme: 'FARE', Projet: projet, Financeur: financeur, N_OPE: ope, Ligne_budgetaire: 'CRB / SO',
    Date_debut: UTC(2024, 1, 1), Date_fin: UTC(2027, 12, 31), Structure: 'LAB1', Montant_attribue: 1000, Statuts: 'Accepté'
  }, extra);

  // Grist : Alpha (+ sa réattribution rattachée), Beta (une OPE de plus que l'export, un financeur de plus), Gamma, un projet sans dossier d'export, un programme sans projet dans l'export.
  const PROJETS = () => [
    proj(1, 'Projet Alpha', { Ligne_OPE: ['L', 1] }),
    proj(2, 'Projet Beta', { Ligne_OPE: ['L', 2], Ligne_OPE_2: ['L', 5] }),
    proj(3, 'Projet Gamma', { Ligne_OPE: ['L', 3] }),
    proj(5, 'Projet Orphelin', { Ligne_OPE: ['L', 6, 10] }),
    proj(6, 'Projet Reat', { Ligne_OPE: ['L', 7], Projet_Parent_le_cas_echeant_: 1, Type_projet: 'reattribution' }),
    proj(7, 'Projet Sans Export', { Programme: 3 })
  ];
  const LIGNES = () => [lg(1, 'OPE-ALPHA', { Montant_attribue: 1500 }), lg(2, 'OPE-BETA', { Bailleur: ['L', 1, 2] }), lg(3, 'OPE-GAMMA'), lg(5, 'OPE-BETA-X'), lg(6, 'OPE-ORPH'), lg(7, 'OPE-ALPHA-R'), lg(8, 'OPE-FREE'), lg(10, 'OPE-RH', { Type_ligne_OPE: 'RH' })];
  const ROWS = () => [
    exp(1, 'Projet Alpha', 'OPE-ALPHA', 'InnovationS'), exp(2, 'Projet Alpha', 'OPE-ALPHA', 'IdEx', { Montant_attribue: 500 }), exp(3, 'Projet Alpha', 'OPE-ALPHA-R', 'InnovationS'),
    exp(4, 'Projet Beta', 'OPE-BETA', 'InnovationS', { Programme: 'SAT' }),
    exp(5, 'Projet Gamma', 'OPE-GAMMA', 'InnovationS'), exp(6, 'Projet Gamma', 'OPE-GAMMA2', 'InnovationS'), exp(7, 'Projet Gamma', 'OPE-FREE', 'InnovationS'), exp(8, 'Projet Gamma', 'OPE-RH', 'InnovationS'),
    exp(9, 'Projet Epsilon', 'OPE-NEW', 'InnovationS', { Programme: 'Programmation inconnue' })
  ];
  const input = extra => Object.assign({
    rows: ROWS(), lots: [], projets: PROJETS(), lignes: LIGNES(), programmes: [{ id: 1, Programme: 'FARE' }, { id: 2, Programme: 'SAT' }, { id: 3, Programme: 'ORPH' }],
    structures: [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire un' }], grandsProgrammes: [{ id: 1, Nom: 'InnovationS' }, { id: 2, Nom: 'IdEx' }], now: Date.UTC(2026, 11, 4)
  }, extra);
  // Les écarts de montant portent aussi ce qu'il faut aux boutons (ligneId, « Prendre UB Invest ») : ces tests ne comparent que les champs du constat.
  const GAP_FACTS = ['code', 'g', 'e', 'part', 'others', 'byPart', 'shared', 'sharedN', 'total', 'ligneTotal'];
  const factsOf = gap => GAP_FACTS.reduce((out, key) => (key in gap ? Object.assign(out, { [key]: gap[key] }) : out), {});
  const nodeOf = (model, name) => model.programmes.flatMap(group => group.projects).find(node => node.name === name);
  const opeOf = (node, code) => node.opes.find(ope => ope.code === code);
  // Gamma cite une OPE que Grist porte chez Projet Orphelin, déjà rattaché à un autre projet (« rattachée ailleurs », donc pas à rattacher à Gamma) : « N° OPE déjà utilisé ».
  const MOVE_INPUT = () => ({
    projets: PROJETS().map(item => (item.id === 5 ? Object.assign({}, item, { Ligne_OPE_2: ['L', 11], Projet_Parent_le_cas_echeant_: 7 }) : item)),
    lignes: LIGNES().concat([lg(11, 'OPE-OTHER')]), rows: ROWS().concat([exp(40, 'Projet Gamma', 'OPE-OTHER', 'InnovationS')])
  });
  // Un projet dont le programme s'écrit « KIC RawMaterials » dans Grist et « KIC Raw Materials » dans l'export (Antoine, 07/12/2026).
  const KIC = extra => Object.assign({
    programmes: [{ id: 1, Programme: 'FARE' }, { id: 2, Programme: 'SAT' }, { id: 3, Programme: 'ORPH' }, { id: 4, Programme: 'KIC RawMaterials' }],
    projets: PROJETS().concat([proj(8, 'Projet KIC', { Programme: 4, Ligne_OPE: ['L', 20] })]),
    lignes: LIGNES().concat([lg(20, 'OPE-KIC')]),
    rows: ROWS().concat([exp(50, 'Projet KIC', 'OPE-KIC', 'InnovationS', { Programme: 'KIC Raw Materials' })])
  }, extra);
  // JEU COMMUN « Antoine, 08/12/2026 » : ce que les jeux d'essai n'avaient jamais contenu et que l'écran a montré cassé (il est aussi dans tests/parcours/data.js, `stress()`, pour le parcours du vrai widget).
  //  - OPE-2024-0609 portée par 11 projets de Grist (la ligne OPE porte le total : 55 734) ; un dossier d'export la cite en deux lignes (3 080 + 3 080) et son acronyme de Grist diffère du nom de l'export ;
  //  - un dossier au nom d'export de 120+ caractères dont l'acronyme de Grist est la coupe à 40 caractères de l'import ;
  //  - un dossier dont l'acronyme de 52+ caractères est celui de l'export.
  const STRESS_FULL = '2025_INSTITUT EVERING_Création de portraits de la recherche et valorisation des travaux des doctorantes et doctorants du site bordelais';
  const STRESS_LONG_ACR = 'ACCOMPAGNEMENT-REGIONAL-DES-PORTEURS-DE-PROJET-INNOVANTS';
  const STRESS_TITLE = 'Plateforme régionale mutualisée d\'accompagnement à l\'emploi étudiant et à la valorisation des compétences acquises en cours de formation';
  const stressTables = () => {
    const typed = amount => ({ c2025_M10_Fonctionnement: amount });
    const holders = Array.from({ length: 10 }, (_, index) => proj(22 + index, `PARTAGE-REGIONAL-ACCOMPAGNEMENT-EMPLOI-ETUDIANT-${String(index + 2).padStart(2, '0')}`, Object.assign({ Projet: `${STRESS_TITLE} (déclinaison ${index + 2})`, Ligne_OPE: ['L', 21] }, typed(6000))));
    const projets = PROJETS().concat([
      proj(21, 'Fab Lab Coh@bit Emploi Etudiant', Object.assign({ Projet: 'Fab Lab Coh@bit', Ligne_OPE: ['L', 21] }, typed(8000)))
    ], holders, [
      proj(32, STRESS_FULL.slice(0, 40).trim(), Object.assign({ Projet: STRESS_FULL, Ligne_OPE: ['L', 22] }, typed(5000))),
      proj(33, STRESS_LONG_ACR, Object.assign({ Projet: STRESS_LONG_ACR, Ligne_OPE: ['L', 23] }, typed(7000)))
    ]);
    return {
      Projets: projets,
      Lignes_OPE: LIGNES().concat([lg(21, 'OPE-2024-0609', { Montant_attribue: 55734 }), lg(22, 'OPE-2025-CUT', { Montant_attribue: 5000 }), lg(23, 'OPE-2025-LONGACR', { Montant_attribue: 7000 })])
        .map(line => Object.assign({ Attribue_2025: 77000, totalCPConsomme: 1000, Consomme_AE: 2000 }, line)),
      Import_Financements: ROWS().concat([
        exp(60, 'Fab Lab Coh@bit', 'OPE-2024-0609', 'InnovationS', { Montant_attribue: 4000, Ligne_budgetaire: 'CRB / SO' }),
        exp(61, 'Fab Lab Coh@bit', 'OPE-2024-0609', 'InnovationS', { Montant_attribue: 4000, Ligne_budgetaire: 'CRB / FO' }),
        exp(62, STRESS_FULL, 'OPE-2025-CUT', 'InnovationS', { Montant_attribue: 5000 }),
        exp(63, STRESS_LONG_ACR, 'OPE-2025-LONGACR', 'InnovationS', { Montant_attribue: 7000 })
      ])
    };
  };
  describe('Contrôle de gestion — structure UB Invest : l\'arbre Programme > Projet > Financements (règles pures)', function () {
    it('l\'export est relu comme un arbre : un programme par libellé, ses projets, et pour chacun ses N° OPE avec leurs lignes (financeur, ligne budgétaire, attribué)', function () {
      const model = S().compute(input());
      assertTrue(model.ready);
      assertEqual(model.lot, '2026-11-30T09:00:00Z', 'le lot de l\'export lu');
      assertDeepEqual(model.programmes.map(group => group.name), ['FARE', 'Programmation inconnue', 'SAT'], 'programmes triés par nom');
      assertDeepEqual(model.programmes[0].projects.map(node => node.name), ['Projet Alpha', 'Projet Gamma']);
      const alpha = nodeOf(model, 'Projet Alpha');
      assertDeepEqual(alpha.opes.map(ope => ope.code), ['OPE-ALPHA', 'OPE-ALPHA-R']);
      const lines = opeOf(alpha, 'OPE-ALPHA').lines;
      assertDeepEqual(lines.map(line => [line.financeur, line.ligne, line.att]), [['InnovationS', 'CRB / SO', 1000], ['IdEx', 'CRB / SO', 500]]);
      assertEqual(opeOf(alpha, 'OPE-ALPHA').att, 1500);
      assertEqual(model.counts.financements.ub, 9, 'neuf lignes d\'export');
    });

    it('2027 à 2030 (audit C2, contre-essai du 17/12/2026) : chaque financement de l\'arbre porte l\'« Attribué AAAA » de l\'export de 2022 à 2030, 2027 et 2030 compris', function () {
      const model = S().compute(input({ rows: ROWS().map(row => (row.id === 1 ? Object.assign({}, row, { Attribue_2026: 400, Attribue_2027: 350, Attribue_2030: 250 }) : row)) }));
      const alpha = nodeOf(model, 'Projet Alpha');
      const first = opeOf(alpha, 'OPE-ALPHA').lines[0];
      assertEqual(first.att, 1000);
      assertDeepEqual([2022, 2026, 2027, 2028, 2029, 2030].map(year => first.years[year]), [0, 400, 350, 0, 0, 250], 'une année d\'après 2026 est lue comme les autres ; le reste vaut 0');
      assertDeepEqual(Object.keys(first.years).map(Number), [2022, 2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030], 'une entrée par année du programme (la liste commune CoreYears)');
    });

    it('un projet de l\'export sans projet correspondant dans Grist est « absent du Dashboard » ; ses financements sont comptés à part, pas comme des financements manquants', function () {
      const model = S().compute(input());
      const epsilon = nodeOf(model, 'Projet Epsilon');
      assertEqual(epsilon.status, 'missing');
      assertEqual(epsilon.project, null);
      assertTrue(epsilon.flags.has('missing'));
      assertEqual(opeOf(epsilon, 'OPE-NEW').state, 'projet-absent');
      assertEqual(model.counts.projects.missing, 1);
      assertEqual(model.counts.financements.inMissingProjects, 1);
      assertTrue(!epsilon.flags.has('finMissing'), 'ce n\'est pas un financement manquant d\'un projet présent : tout le projet manque');
    });

    it('un projet retrouvé (N° OPE) avec ses lignes rattachées (Projet parent) : les OPE de la famille comptent comme celles du projet', function () {
      const model = S().compute(input());
      const alpha = nodeOf(model, 'Projet Alpha');
      assertEqual(alpha.status, 'found');
      assertEqual(alpha.project.label, 'Projet Alpha');
      assertDeepEqual(alpha.family.map(item => item.label).sort(), ['Projet Alpha', 'Projet Reat'], 'Alpha et sa réattribution');
      assertEqual(opeOf(alpha, 'OPE-ALPHA-R').state, 'ok', 'OPE-ALPHA-R est portée par la ligne rattachée : elle est dans la famille');
      assertDeepEqual(alpha.extraOpes, [], 'aucune OPE en trop : l\'export cite celles de la famille');
    });

    it('financements manquants : N° OPE absent de Grist, existant mais relié à aucun projet, ou porté par un autre projet', function () {
      const model = S().compute(input());
      const gamma = nodeOf(model, 'Projet Gamma');
      assertEqual(opeOf(gamma, 'OPE-GAMMA').state, 'ok');
      assertEqual(opeOf(gamma, 'OPE-GAMMA2').state, 'absente');
      assertEqual(opeOf(gamma, 'OPE-FREE').state, 'a-relier');
      assertEqual(opeOf(gamma, 'OPE-RH').state, 'autre');
      assertIncludes(opeOf(gamma, 'OPE-RH').detail, 'Projet Orphelin');
      assertTrue(gamma.flags.has('finMissing'));
      assertEqual(gamma.gaps, 3);
    });

    it('financeur de l\'export pas noté dans le bailleur de la ligne OPE : financement manquant ; financeur noté que l\'export ne cite pas : en trop', function () {
      const model = S().compute(input());
      const alpha = nodeOf(model, 'Projet Alpha');
      assertDeepEqual(opeOf(alpha, 'OPE-ALPHA').lines.map(line => line.state), ['ok', 'financeur'], 'IdEx n\'est pas noté sur la ligne OPE (bailleur : InnovationS)');
      assertIncludes(opeOf(alpha, 'OPE-ALPHA').lines[1].note, 'IdEx');
      assertTrue(alpha.flags.has('finMissing'));
      const beta = nodeOf(model, 'Projet Beta');
      assertDeepEqual(opeOf(beta, 'OPE-BETA').extraFinanceurs, ['IdEx'], 'la ligne OPE note IdEx, l\'export n\'en cite pas');
      assertTrue(beta.flags.has('finExtra'));
    });

    it('financements en trop : un N° OPE du projet dans Grist que l\'export ne cite pas', function () {
      const model = S().compute(input());
      const beta = nodeOf(model, 'Projet Beta');
      assertDeepEqual(beta.extraOpes.map(item => item.code), ['OPE-BETA-X']);
      assertEqual(model.counts.financements.extraOpes, 1);
      assertEqual(model.counts.financements.extraFinanceurs, 1);
    });

    it('le côté Dashboard de chaque financement : la ligne OPE de Grist (attribué, bailleurs notés, projet qui la porte) et, par projet, les attribués des deux côtés', function () {
      const model = S().compute(input({ lignes: LIGNES().map(line => Object.assign({}, line, { Montant_attribue: line.id * 1000 })) }));
      const alpha = nodeOf(model, 'Projet Alpha'), beta = nodeOf(model, 'Projet Beta'), gamma = nodeOf(model, 'Projet Gamma'), epsilon = nodeOf(model, 'Projet Epsilon');
      assertEqual(opeOf(alpha, 'OPE-ALPHA').grist.att, 1000, 'attribué de la ligne OPE de Grist');
      assertEqual(opeOf(alpha, 'OPE-ALPHA').att, 1500, 'attribué de l\'export (deux financeurs)');
      assertDeepEqual(opeOf(beta, 'OPE-BETA').grist.bailleurs, ['InnovationS', 'IdEx'], 'bailleurs notés sur la ligne OPE');
      assertEqual(alpha.ubAtt, 2500, 'total du dossier côté UB Invest');
      assertEqual(alpha.gristAtt, 8000, 'côté Grist : le projet et sa ligne rattachée (OPE-ALPHA 1000 + OPE-ALPHA-R 7000)');
      assertEqual(gamma.gristAtt, 3000, 'côté Grist : seulement les OPE que Grist porte pour ce projet (pas les OPE à relier ou d\'un autre projet)');
      assertDeepEqual(opeOf(gamma, 'OPE-FREE').grist.holders, [], 'OPE à relier : aucun projet ne la porte');
      assertDeepEqual(opeOf(gamma, 'OPE-RH').grist.holders, ['Projet Orphelin'], 'OPE d\'un autre projet : le projet qui la porte');
      assertEqual(opeOf(gamma, 'OPE-GAMMA2').grist, null, 'OPE absente de Grist : rien en face');
      assertEqual(opeOf(gamma, 'OPE-GAMMA').grist.linked, true);
      assertEqual(opeOf(gamma, 'OPE-FREE').grist.linked, false);
      assertEqual(epsilon.gristAtt, null, 'projet absent du Dashboard : rien côté Grist');
      assertEqual(epsilon.ubAtt, 1000);
      assertEqual(beta.ubAtt, 1000);
      assertEqual(beta.gristAtt, 7000, 'OPE-BETA 2000 + OPE-BETA-X 5000 (en trop, mais portée par le projet)');
      assertDeepEqual(beta.extraOpes.map(item => [item.code, item.att, item.bailleurs]), [['OPE-BETA-X', 5000, ['InnovationS']]], 'l\'OPE en trop garde son attribué et son bailleur');
    });

    it('chaque écart propose son correctif : « auto » (l\'import le règle à « Écrire »), « choice » (un choix à faire dans l\'import), plus aucun « manual » : un bouton agit toujours', function () {
      const model = S().compute(input());
      const fixes = name => nodeOf(model, name).fixes.map(fix => [fix.gap, fix.tone, fix.code]);
      assertDeepEqual(fixes('Projet Gamma'), [['ope', 'auto', 'OPE-GAMMA2'], ['ope', 'auto', 'OPE-FREE'], ['ope', 'auto', 'OPE-RH']], 'OPE absente ou à relier : l\'import s\'en charge ; OPE partagée (RH) : rattachée aussi, sans la retirer de l\'autre');
      assertDeepEqual(fixes('Projet Alpha'), [['financeur', 'auto', 'OPE-ALPHA']], 'financeur non noté : l\'import ajoute le bailleur');
      assertDeepEqual(fixes('Projet Beta'), [['programme', 'choice', ''], ['financeur', 'choice', 'OPE-BETA'], ['extra', 'choice', 'OPE-BETA-X']], 'programme différent : choix ; bailleur en trop : un bouton pour le retirer ; OPE en trop : deux boutons, que la review de l\'import la propose ou non');
      assertDeepEqual(fixes('Projet Epsilon').map(item => item.slice(0, 2)), [['projet', 'auto'], ['programme', 'choice']], 'projet absent : l\'import le crée à « Écrire » ; programme inconnu sans proche : un bouton le crée dans Programmes');
      const epsilon = nodeOf(model, 'Projet Epsilon').fixes;
      assertIncludes(epsilon[0].how, 'Rien à décider');
      assertIncludes(epsilon[1].label, 'Programmation inconnue');
      assertEqual(epsilon[1].acts[0].label, 'Créer dans Grist : Programmation inconnue');
      assertEqual(model.counts.fixes.auto + model.counts.fixes.choice + model.counts.fixes.done, model.programmes.reduce((sum, group) => sum + group.projects.reduce((n, node) => n + node.fixes.length, 0), 0), 'les compteurs recoupent les correctifs');
      assertDeepEqual(model.counts.fixes, { auto: 5, choice: 4, done: 0 }, 'plus rien « à la main » : chaque écart a son bouton');
    });

    it('un projet sans écart n\'a aucun correctif ; un rapprochement à confirmer propose de le confirmer, des candidats multiples de choisir', function () {
      const clean = S().compute(input({ rows: [exp(5, 'Projet Gamma', 'OPE-GAMMA', 'InnovationS')] }));
      assertDeepEqual(nodeOf(clean, 'Projet Gamma').fixes, []);
      assertDeepEqual(clean.counts.fixes, { auto: 0, choice: 0, done: 0 });
      const dup = S().compute(input({ projets: PROJETS().concat([proj(9, 'Projet Epsilon', { Programme: 1 }), proj(10, 'Projet Epsilon', { Programme: 1 })]), rows: [exp(9, 'Projet Epsilon', 'OPE-NEW', 'InnovationS')] }));
      const node = nodeOf(dup, 'Projet Epsilon');
      assertEqual(node.status, 'ambiguous');
      assertEqual(node.fixes[0].tone, 'choice');
      assertIncludes(node.fixes[0].label, 'Choisir le bon projet');
    });

    // Pose un correctif comme le fait le bouton : le choix part sur les Maps du brouillon (rien n'est écrit), puis la comparaison est recalculée avec ce brouillon.
    const draftOf = (decisions, edits) => JSON.stringify({ v: 1, edits: Array.from(edits), decisions: Array.from(decisions) });
    function place(extra, name, gap, actName, code) {
      const model = S().compute(input(extra));
      const fix = nodeOf(model, name).fixes.find(item => item.gap === gap && (!code || item.code === code) && item.acts.some(act => act.act === actName));
      assertTrue(!!fix, `correctif « ${actName} » proposé pour ${name}`);
      const decisions = new Map(), edits = new Map();
      assertTrue(S().applyAct(fix.acts.find(act => act.act === actName), { decisions, edits, table: window.ImportWaitingLogic.replay(input(extra)).table }), 'le choix se pose');
      return S().compute(input(Object.assign({}, extra, { draftJson: draftOf(decisions, edits) })));
    }
    const fixOf = (model, name, gap, code) => nodeOf(model, name).fixes.find(item => item.gap === gap && (!code || item.code === code));

    it('un projet absent est créé tout seul à « Écrire » (rien à décider) ; « Créer le projet » choisi à la main se dit posé', function () {
      const before = S().compute(input());
      const fix = fixOf(before, 'Projet Epsilon', 'projet');
      assertEqual(fix.tone, 'auto', 'rien à décider');
      assertEqual(nodeOf(before, 'Projet Epsilon').planned, 'default');
      const decisions = new Map([['projet epsilon', { mode: 'new' }]]);
      const chosen = S().compute(input({ draftJson: draftOf(decisions, new Map()) }));
      const done = fixOf(chosen, 'Projet Epsilon', 'projet');
      assertEqual(done.tone, 'done');
      assertIncludes(done.done, 'Projet à créer dans Grist');
      assertEqual(nodeOf(chosen, 'Projet Epsilon').planned, 'chosen');
      assertEqual(chosen.counts.fixes.done, 1);
      assertEqual(chosen.counts.fixes.auto, before.counts.fixes.auto - 1);
    });

    it('un rapprochement « à confirmer » se confirme au brouillon, et chacun des candidats d\'un conflit se choisit : le dossier est alors retrouvé dans le Dashboard', function () {
      const rows = ROWS().concat([exp(20, 'Projet Alpha 2', 'OPE-NEUF', 'InnovationS')]);
      const confirmed = place({ rows }, 'Projet Alpha 2', 'projet', 'confirm');
      assertEqual(nodeOf(confirmed, 'Projet Alpha 2').status, 'found');
      assertEqual(nodeOf(confirmed, 'Projet Alpha 2').fixes.filter(item => item.gap === 'projet').length, 0, 'plus rien à confirmer');
      const dupInput = { projets: PROJETS().concat([proj(9, 'Projet Zeta', { Programme: 1 }), proj(10, 'Projet Zeta', { Programme: 1 })]), rows: ROWS().concat([exp(30, 'Projet Zeta', 'OPE-ZETA', 'InnovationS')]) };
      const fix = fixOf(S().compute(input(dupInput)), 'Projet Zeta', 'projet');
      assertTrue(fix.acts.length >= 2, 'un bouton par candidat');
      const picked = place(dupInput, 'Projet Zeta', 'projet', 'pick');
      assertEqual(nodeOf(picked, 'Projet Zeta').status, 'found');
    });

    it('OPE d\'un autre projet : « Déplacer ici » ou « Garder aux deux » se posent au brouillon, et le dossier le dit', function () {
      const moveInput = MOVE_INPUT();
      assertEqual(fixOf(S().compute(input(moveInput)), 'Projet Gamma', 'ope', 'OPE-OTHER').tone, 'choice');
      const moved = place(moveInput, 'Projet Gamma', 'ope', 'move', 'OPE-OTHER');
      const done = fixOf(moved, 'Projet Gamma', 'ope', 'OPE-OTHER');
      assertEqual(done.tone, 'done');
      assertIncludes(done.done, 'déplacée ici');
      const kept = place(moveInput, 'Projet Gamma', 'ope', 'keep', 'OPE-OTHER');
      assertIncludes(fixOf(kept, 'Projet Gamma', 'ope', 'OPE-OTHER').done, 'gardée aux deux');
      assertEqual(fixOf(moved, 'Projet Gamma', 'ope', 'OPE-FREE').tone, 'auto', 'les autres correctifs ne bougent pas');
    });

    it('programme : « Mettre dans … » corrige la cellule Programme du projet ; « Renommer » renomme le programme de Grist comme l\'export (le programme inconnu disparaît)', function () {
      const set = place({}, 'Projet Beta', 'programme', 'programme');
      assertEqual(fixOf(set, 'Projet Beta', 'programme').tone, 'done');
      assertIncludes(fixOf(set, 'Projet Beta', 'programme').done, 'SAT');
      const replayed = window.ImportWaitingLogic.replay(input());
      const decisions = new Map(), edits = new Map();
      assertTrue(S().applyAct({ change: { type: 'rename', cell: 'projet epsilon|prog', programmeId: 3 } }, { decisions, edits, table: replayed.table }), 'renommer ORPH comme l\'export');
      assertEqual(edits.get('rename-programme|3'), 'Programmation inconnue');
      const renamed = S().compute(input({ draftJson: draftOf(decisions, edits) }));
      const gap = nodeOf(renamed, 'Projet Epsilon').programmeGap;
      assertDeepEqual([gap.kind, gap.planned, gap.g, gap.e], ['ecriture', true, 'ORPH', 'Programmation inconnue'], 'le renommage est prévu : le dossier le dit, un bouton l\'applique');
      assertTrue(nodeOf(renamed, 'Projet Epsilon').fixes.find(item => item.gap === 'programme').acts[0].label.startsWith('Appliquer maintenant : '), 'le renommage posé se règle par « Appliquer maintenant : … »');
    });

    // 07/12/2026 (Antoine, point 11 : « KIC Raw Materials » dans l'export, « KIC RawMaterials » dans Grist, dit de trois façons différentes) : un seul vocabulaire, un seul bouton (jeu d'essai KIC en tête de fichier).

    it('« KIC Raw Materials » (export) / « KIC RawMaterials » (Grist), projet déjà dans ce programme : une écriture différente, deux boutons « Renommer en « KIC Raw Materials » » et « Garder « KIC RawMaterials » », les mêmes sur la ligne du programme', function () {
      const model = S().compute(input(KIC()));
      const kic = nodeOf(model, 'Projet KIC');
      assertDeepEqual([kic.programmeGap.kind, kic.programmeGap.e, kic.programmeGap.g, kic.programmeGap.programmeId], ['ecriture', 'KIC Raw Materials', 'KIC RawMaterials', 4]);
      const view = S().programmeGapView(kic);
      assertEqual(view.pill, 'Écriture différente');
      assertIncludes(view.title, 'même programme, écrit autrement');
      assertEqual(view.why, '« KIC RawMaterials » dans Grist, « KIC Raw Materials » dans UB Invest. Projet bien rattaché.', 'les deux échelles : le projet est au bon endroit, seul le nom diffère');
      assertEqual(view.scale, 'Nom du programme');
      const fix = kic.fixes.find(item => item.gap === 'programme');
      assertDeepEqual(fix.acts.map(act => act.label), ['Prendre UB Invest : KIC Raw Materials', 'Garder Grist : KIC RawMaterials']);
      const group = model.programmes.find(item => item.name === 'KIC Raw Materials');
      assertTrue(group.known && group.mismatch && !!group.spelling, 'la ligne du programme porte le même constat (connu de Grist, écrit autrement)');
      assertDeepEqual(group.programmeFix.acts.map(act => act.label), fix.acts.map(act => act.label), 'les mêmes boutons sur la ligne du programme et dans le détail');
    });

    // 07/12/2026 (Antoine, point 11 : « SPARK-Bordeaux » dans Grist, « SPARK » dans UB Invest, alignés mais dits « Inconnu de Grist », sans renommage) : dès que le contrôle aligne deux programmes de noms
    // différents (le projet retrouvé est dans ce programme), c'est le cas « boosters » : même pastille, « Renommer en … » ou « Garder … » (correspondance retenue). « Inconnu » = aligné avec rien.
    const ALIGN = (exportName, gristName, extra) => KIC(Object.assign({
      programmes: KIC().programmes.map(item => (item.id === 4 ? Object.assign({}, item, { Programme: gristName }) : item)),
      rows: ROWS().concat([exp(50, 'Projet KIC', 'OPE-KIC', 'InnovationS', { Programme: exportName })])
    }, extra));
    const KIC_NODE = model => nodeOf(model, 'Projet KIC');

    it('tous les cas d\'alignement (casse, suffixe, préfixe, nom proche, nom plus long) : « Écriture différente », jamais « Programme inconnu », renommer ou garder sauf à la casse près', function () {
      [
        ['casse', 'Spark', 'SPARK', false],
        ['suffixe', 'SPARK', 'SPARK-Bordeaux', true],
        ['préfixe', 'SPARK', 'Bordeaux SPARK', true],
        ['nom proche', 'Booster', 'Boosters', true],
        ['nom plus long côté export', 'SPARK Bordeaux 2030', 'SPARK', true]
      ].forEach(([label, exportName, gristName, keepable]) => {
        const model = S().compute(input(ALIGN(exportName, gristName)));
        const node = KIC_NODE(model), view = S().programmeGapView(node);
        assertEqual(node.status, 'found', label + ' : le dossier est retrouvé');
        assertEqual(node.programmeGap.kind, 'ecriture', label + ' : même programme, écrit autrement');
        assertEqual(view.pill, 'Écriture différente', label);
        assertIncludes(view.why, `« ${gristName} » dans Grist, « ${exportName} » dans UB Invest`);
        assertEqual(model.programmes.find(item => item.name === exportName).known, true, label + ' : la ligne du programme ne dit pas « inconnu »');
        const labels = KIC_NODE(model).fixes.find(item => item.gap === 'programme').acts.map(act => act.label);
        assertEqual(labels[0], `Prendre UB Invest : ${exportName}`, label);
        assertEqual(labels.length, keepable ? 2 : 1, label + ' : ' + labels.join(' | '));
        if (keepable) assertEqual(labels[1], `Garder Grist : ${gristName}`, label);
        assertFalse(KIC_NODE(model).fixes.some(item => item.tone === 'manual' && item.gap === 'programme'), label + ' : plus de « à la main »');
      });
    });

    // 07/12/2026 (Antoine, « Labcom'UP » / « Attractivité des carrières ») : l'alignement de deux programmes se fait sur le NOM (casse, suffixe, préfixe, nom voisin), jamais parce qu'un projet les relie.
    it('jamais d\'alignement par un projet seul : un dossier retrouvé dont le programme de Grist n\'a aucun rapport de nom avec celui de l\'export reste « Programme inconnu » (aucun « Renommer en … » ni « Garder … »)', function () {
      [['Innovation', 'FARE bis'], ['Dispositif coup de pousse', 'Labcom\'UP'], ['Attractivité des carrières', 'Zèbre']].forEach(([exportName, gristName]) => {
        const model = S().compute(input(ALIGN(exportName, gristName)));
        const node = KIC_NODE(model);
        assertEqual(node.status, 'found', exportName + ' : le dossier est retrouvé par son N° OPE');
        assertEqual(node.programmeGap.kind, 'inconnu', exportName + ' / ' + gristName + ' : aucun rapport de nom, donc pas aligné');
        assertEqual(S().programmeGapView(node).pill, 'Programme inconnu');
        assertFalse(!!node.programmeGap.keep, 'rien à garder : ce ne sont pas deux écritures du même programme');
        const labels = node.fixes.find(item => item.gap === 'programme').acts.map(act => act.label);
        assertFalse(labels.some(label => /^Renommer|^Garder/.test(label)), exportName + ' : ' + labels.join(' | '));
        assertDeepEqual(model.programmes.find(item => item.name === exportName).gristProgrammes, [], 'aucun programme de Grist ne porte ce nom');
      });
    });

    it('« Inconnu » est réservé à un programme que rien n\'aligne : projet absent de Grist et aucun nom proche', function () {
      const model = S().compute(input(KIC({ rows: ROWS().concat([exp(50, 'Xylophone sans équivalent', 'OPE-XYLO', 'InnovationS', { Programme: 'Programme sans rien' })]), projets: PROJETS() })));
      const node = nodeOf(model, 'Xylophone sans équivalent');
      assertEqual(node.status, 'missing');
      assertEqual(node.programmeGap.kind, 'inconnu');
      assertEqual(S().programmeGapView(node).pill, 'Programme inconnu');
      assertFalse(model.programmes.find(item => item.name === 'Programme sans rien').known);
    });

    it('un dossier du même programme que rien n\'aligne (projet absent) prend l\'alignement du groupe : plus de ligne « Programme inconnu » à côté de dossiers alignés', function () {
      const extra = ALIGN('SPARK', 'SPARK-Bordeaux', { rows: ROWS().concat([exp(50, 'Projet KIC', 'OPE-KIC', 'InnovationS', { Programme: 'SPARK' }), exp(51, 'Projet Nouveau SPARK', 'OPE-SPARK-NEW', 'InnovationS', { Programme: 'SPARK' })]) });
      const model = S().compute(input(extra));
      const group = model.programmes.find(item => item.name === 'SPARK');
      assertTrue(group.known, 'la ligne du programme ne dit pas « inconnu »');
      assertEqual(group.projects.length, 2);
      group.projects.forEach(node => assertEqual(node.programmeGap.kind, 'ecriture', node.name + ' : écriture différente'));
      assertEqual(group.projects.find(node => node.name === 'Projet Nouveau SPARK').status, 'missing');
    });

    it('un même nom d\'export aligné sur DEUX programmes de Grist : le plus fréquent est celui de l\'export, les projets de l\'autre sont « Autre programme » (jamais deux renommages vers le même nom)', function () {
      const extra = ALIGN('SPARK', 'SPARK-Bordeaux', {
        projets: PROJETS().concat([proj(8, 'Projet KIC', { Programme: 4, Ligne_OPE: ['L', 20] }), proj(9, 'Projet Kappa', { Programme: 4, Ligne_OPE: ['L', 21] }), proj(10, 'Projet Lambda', { Programme: 2, Ligne_OPE: ['L', 22] })]),
        lignes: LIGNES().concat([lg(20, 'OPE-KIC'), lg(21, 'OPE-KAPPA'), lg(22, 'OPE-LAMBDA')]),
        rows: ROWS().concat([exp(50, 'Projet KIC', 'OPE-KIC', 'InnovationS', { Programme: 'SPARK' }), exp(51, 'Projet Kappa', 'OPE-KAPPA', 'InnovationS', { Programme: 'SPARK' }), exp(52, 'Projet Lambda', 'OPE-LAMBDA', 'InnovationS', { Programme: 'SPARK' })])
      });
      const model = S().compute(input(extra));
      assertEqual(nodeOf(model, 'Projet KIC').programmeGap.kind, 'ecriture');
      assertEqual(nodeOf(model, 'Projet Kappa').programmeGap.kind, 'ecriture');
      const lambda = nodeOf(model, 'Projet Lambda').programmeGap;
      assertDeepEqual([lambda.kind, lambda.e, lambda.g], ['different', 'SPARK-Bordeaux', 'SAT']);
      assertEqual(nodeOf(model, 'Projet Lambda').fixes.find(item => item.gap === 'programme').acts[0].label, 'Prendre UB Invest : SPARK-Bordeaux');
    });

    // 07/12/2026 (Antoine, point 5, relayé : « À la main doit disparaître partout où une action est possible ») : un bouton pour chaque action que le widget peut faire ; « à la main » seulement quand rien n'est possible, avec la raison.
    it('plus de « à la main » : « Ajouter … à la table Programmes » et « Retirer … du bailleur » sont des boutons appliqués tout de suite ; « à la main » reste seulement quand le widget ne peut pas écrire, avec la raison', function () {
      const model = S().compute(input());
      const create = nodeOf(model, 'Projet Epsilon').fixes.find(item => item.gap === 'programme');
      assertDeepEqual([create.tone, create.acts[0].act, create.acts[0].now, create.acts[0].immediate, create.acts[0].exportName], ['choice', 'create-programme', 'create', true, 'Programmation inconnue']);
      const drop = nodeOf(model, 'Projet Beta').fixes.find(item => item.gap === 'financeur');
      assertDeepEqual([drop.tone, drop.acts[0].label, drop.acts[0].now, drop.acts[0].ligneId, drop.acts[0].removeIds], ['choice', 'Prendre UB Invest : retirer IdEx', 'bailleur', 2, [2]]);
      assertEqual(model.counts.fixes.manual, undefined, 'plus de compteur « à la main »');
      // Colonnes en formule : le widget n'y écrit pas ; la raison est dite ET un bouton agit (08/12/2026, Antoine : « « à la main », c'est si dur à identifier partout et à corriger ? ») : ici le dossier s'ouvre dans l'import.
      const blocked = S().compute(input({ isFormula: (table, column) => table === 'Programmes' && column === 'Programme' }));
      const manual = nodeOf(blocked, 'Projet Epsilon').fixes.find(item => item.gap === 'programme');
      assertDeepEqual([manual.tone, manual.acts.map(act => act.act)], ['choice', ['open-import']]);
      assertIncludes(manual.how, 'formule');
    });

    // L'annulation d'un lot (dans l'import) défait aussi les écritures immédiates du contrôle : un programme ajouté, un bailleur retiré.
    it('annuler le lot : un programme ajouté est supprimé s\'il est intact et sans projet (rangé par le même lot : il part après le projet) ; gardé avec sa raison sinon ; un bailleur retiré est remis', function () {
      const L = () => window.ImportHistoriqueLogic;
      const row = (id, table, ligne, operation, avant, apres) => ({ id, Lot: 'LOT-1', Table_modifiee: table, Ligne: ligne, Operation: operation, Avant: JSON.stringify(avant), Apres: JSON.stringify(apres), Annule: false });
      const added = row(1, 'Programmes', 7, 'ajout', null, { Programme: 'SPARK' });
      const free = L().planUndo([added], 'LOT-1', { Programmes: [{ id: 7, Programme: 'SPARK' }], Projets: [{ id: 3, Programme: 1 }] });
      assertDeepEqual(free.actions, [['RemoveRecord', 'Programmes', 7]]);
      const used = L().planUndo([added], 'LOT-1', { Programmes: [{ id: 7, Programme: 'SPARK' }], Projets: [{ id: 3, Programme: 7 }] });
      assertDeepEqual([used.actions.length, used.skipped[0].why], [0, 'encore utilisé par un projet']);
      const edited = L().planUndo([added], 'LOT-1', { Programmes: [{ id: 7, Programme: 'SPARK 2' }], Projets: [] });
      assertDeepEqual([edited.actions.length, edited.skipped[0].why], [0, 'modifiée depuis l\'import']);
      const moved = row(2, 'Projets', 3, 'modif', { Programme: 1 }, { Programme: 7 });
      const together = L().planUndo([added, moved], 'LOT-1', { Programmes: [{ id: 7, Programme: 'SPARK' }], Projets: [{ id: 3, Programme: 7 }] });
      assertDeepEqual(together.actions, [['UpdateRecord', 'Projets', 3, { Programme: 1 }], ['RemoveRecord', 'Programmes', 7]], 'le projet retrouve son programme, puis le programme ajouté disparaît');
      const bailleur = row(3, 'Lignes_OPE', 2, 'modif', { Bailleur: ['L', 1, 2] }, { Bailleur: ['L', 1] });
      const back = L().planUndo([bailleur], 'LOT-1', { Lignes_OPE: [{ id: 2, Bailleur: ['L', 1] }] });
      assertDeepEqual(back.actions, [['UpdateRecord', 'Lignes_OPE', 2, { Bailleur: ['L', 1, 2] }]], 'le bailleur retiré est remis');
    });

    it('« Garder » retient la correspondance : la clé du brouillon est celle de la fenêtre « Correspondances », et le programme n\'est plus un écart ; « Renommer » reste proposé', function () {
      const extra = ALIGN('SPARK', 'SPARK-Bordeaux');
      const fix = KIC_NODE(S().compute(input(extra))).fixes.find(item => item.gap === 'programme');
      const keep = fix.acts.find(act => act.act === 'keep');
      assertDeepEqual([keep.immediate, keep.now, keep.programmeId, keep.exportName], [true, 'keep', 4, 'SPARK']);
      assertDeepEqual([keep.change.type, keep.change.id, keep.change.value], ['edit', 'alias|prog|spark', '4']);
      const kept = place(extra, 'Projet KIC', 'programme', 'keep');
      assertEqual(KIC_NODE(kept).programmeGap, null, 'l\'export nomme ce programme autrement, c\'est retenu');
      assertEqual(kept.programmes.find(item => item.name === 'SPARK').mismatch, false);
    });

    it('même nom à une espace près, mais le projet est dans un AUTRE programme de Grist : « Programme inconnu » avec le même bouton « Renommer en … » (le renommage ne règle pas le projet, la phrase le dit)', function () {
      const model = S().compute(input(KIC({ projets: PROJETS().concat([proj(8, 'Projet KIC', { Programme: 1, Ligne_OPE: ['L', 20] })]) })));
      const kic = nodeOf(model, 'Projet KIC');
      assertEqual(kic.programmeGap.kind, 'inconnu');
      assertEqual(S().programmeGapView(kic).pill, 'Programme inconnu');
      assertIncludes(S().programmeGapView(kic).why, 'proche : « KIC RawMaterials »');
      assertEqual(kic.fixes.find(item => item.gap === 'programme').acts[0].label, 'Prendre UB Invest : KIC Raw Materials', 'le même bouton que pour une écriture différente');
    });

    it('une correspondance retenue (colonne Noms_UB_Invest de Grist, ou choisie dans la cellule Programme de l\'import) n\'est pas un écart de nom : plus de pastille ni de bouton', function () {
      const retained = S().compute(input(KIC({ programmes: KIC().programmes.map(item => (item.id === 4 ? Object.assign({}, item, { Noms_UB_Invest: 'KIC Raw Materials' }) : item)) })));
      assertEqual(nodeOf(retained, 'Projet KIC').programmeGap, null, 'l\'export nomme ce programme autrement, c\'est voulu');
      assertEqual(nodeOf(retained, 'Projet KIC').fixes.filter(item => item.gap === 'programme').length, 0);
      const group = retained.programmes.find(item => item.name === 'KIC Raw Materials');
      assertEqual(group.mismatch, false, 'et la ligne du programme n\'a plus de « ≠ »');
      const chosen = S().compute(input(KIC({ draftJson: draftOf(new Map(), new Map([['projet kic|prog', 'KIC RawMaterials']])) })));
      assertEqual(nodeOf(chosen, 'Projet KIC').programmeGap, null, 'la cellule Programme corrigée vers le programme de Grist vaut correspondance (écrite à « Écrire »)');
    });

    // Point 5 d'Antoine (07/12/2026 : « pourquoi « à la main » et pas un bouton ici ? ») : une OPE en trop se retire ou se confirme d'un bouton, annulable ; « à la main » seulement quand rien ne peut s'écrire.
    it('une OPE que Grist porte en trop : « Retirer de ce projet » ou « Elle est bien ici », posés au brouillon (annulables) et dits posés ; plus de « à la main » sauf colonne en formule', function () {
      const before = S().compute(input());
      const fix = fixOf(before, 'Projet Beta', 'extra', 'OPE-BETA-X');
      assertEqual(fix.tone, 'choice', 'un choix, plus « à la main »');
      assertDeepEqual(fix.acts.map(act => act.label), ['Prendre UB Invest : retirer OPE-BETA-X de ce projet', 'Garder Grist : OPE-BETA-X reste dans ce projet']);
      assertIncludes(fix.how, 'annulable');
      const removed = place({}, 'Projet Beta', 'extra', 'remove', 'OPE-BETA-X');
      assertIncludes(fixOf(removed, 'Projet Beta', 'extra', 'OPE-BETA-X').done, 'sera retirée de ce projet');
      assertEqual(fixOf(removed, 'Projet Beta', 'extra', 'OPE-BETA-X').tone, 'done');
      const kept = place({}, 'Projet Beta', 'extra', 'keep', 'OPE-BETA-X');
      assertIncludes(fixOf(kept, 'Projet Beta', 'extra', 'OPE-BETA-X').done, 'confirmée dans ce projet');
      const blocked = S().compute(input({ isFormula: (table, column) => table === 'Projets' && column === 'Ligne_OPE_2' }));
      const manual = fixOf(blocked, 'Projet Beta', 'extra', 'OPE-BETA-X');
      assertDeepEqual([manual.tone, manual.acts.map(act => act.act)], ['choice', ['open-project']], 'la colonne de Projets est une formule : rien ne peut s\'écrire, le correctif le dit ET le bouton ouvre la fiche du projet');
      assertIncludes(manual.how, 'Ligne_OPE_2');
      assertEqual(Object.keys(S().compute(input({ isFormula: () => false })).counts.fixes).join(','), 'auto,choice,done', 'plus de compteur « à la main »');
    });

    // 07/12/2026 (Antoine : « « boosters » / « Boosters » : le retour est « écart » mais aucune explication, aucun bouton de correction ») : un « ≠ » dit toujours ce qui ne correspond pas et propose un correctif.
    const SPELLING_ROWS = () => ROWS().map(row => (row.Projet === 'Projet Alpha' ? Object.assign({}, row, { Programme: 'Fare' }) : row));

    it('même programme écrit autrement (« Fare » dans l\'export, « FARE » dans Grist) : un écart expliqué, avec son correctif « renommer comme l\'export » ; le bouton l\'applique tout de suite ; posé au brouillon, un bouton « Appliquer maintenant : Fare » reste', function () {
      const model = S().compute(input({ rows: SPELLING_ROWS() }));
      const alpha = nodeOf(model, 'Projet Alpha');
      assertDeepEqual([alpha.programmeGap.kind, alpha.programmeGap.e, alpha.programmeGap.g, alpha.programmeGap.programmeId], ['ecriture', 'Fare', 'FARE', 1]);
      const group = model.programmes.find(item => item.name === 'Fare');
      assertTrue(group.mismatch, 'le programme est en écart');
      assertDeepEqual([group.spelling.e, group.spelling.g, group.spelling.planned], ['Fare', 'FARE', false]);
      assertEqual(model.counts.programmes.spelling, 1);
      const fix = alpha.fixes.find(item => item.gap === 'programme');
      assertEqual(fix.tone, 'choice');
      assertIncludes(fix.label, '« FARE » dans Grist, « Fare » dans UB Invest');
      assertEqual(fix.acts.length, 1, 'un bouton : plus de « à la main »');
      assertEqual(fix.acts[0].change.to, 'Fare', 'le nom de l\'export tel qu\'il est écrit');
      assertEqual(group.programmeFix.key, alpha.key, 'le correctif se montre aussi sur la ligne du programme');
      assertEqual(model.programmes.find(item => item.name === 'FARE').mismatch, false, 'les dossiers dont le programme s\'écrit comme Grist ne sont pas en écart');
      // Le bouton pose le renommage au brouillon (le nom exact de l'export), le dossier le dit.
      const replayed = window.ImportWaitingLogic.replay(input({ rows: SPELLING_ROWS() }));
      const decisions = new Map(), edits = new Map();
      assertTrue(S().applyAct(fix.acts[0], { decisions, edits, table: replayed.table }), 'renommer FARE comme l\'export');
      assertEqual(edits.get('rename-programme|1'), 'Fare', 'la casse de l\'export, pas celle de Grist');
      const renamed = S().compute(input({ rows: SPELLING_ROWS(), draftJson: draftOf(decisions, edits) }));
      const after = nodeOf(renamed, 'Projet Alpha'), gap = after.programmeGap;
      if (gap) {
        assertTrue(gap.planned, 'renommage prévu');
        const planned = after.fixes.find(item => item.gap === 'programme');
        assertIncludes(planned.label, 'Renommage prévu');
        assertDeepEqual([planned.acts.length, planned.acts[0].label.startsWith('Appliquer maintenant : '), planned.acts[0].applyOnly, planned.acts[0].immediate], [1, true, true, true], 'déjà au brouillon : un bouton l\'applique tout de suite');
      }
    });

    it('jamais de « ≠ » sans explication : tout programme en écart a au moins un dossier avec son écart de programme, chacun avec un constat et un correctif', function () {
      const rows = SPELLING_ROWS(); // Alpha : écriture ; Beta : programme différent (SAT) ; Epsilon : programme inconnu ; Gamma : sans écart
      const model = S().compute(input({ rows }));
      const groups = model.programmes;
      assertTrue(groups.some(item => item.mismatch) && groups.some(item => !item.mismatch), 'le jeu d\'essai a des programmes en écart et d\'autres non');
      groups.forEach(group => {
        const gapped = group.projects.filter(node => node.programmeGap);
        assertEqual(group.mismatch, !!gapped.length || !group.known, `« ≠ » du programme « ${group.name} » : seulement s'il y a un écart à dire`);
        gapped.forEach(node => {
          const fixes = node.fixes.filter(fix => fix.gap === 'programme');
          assertEqual(fixes.length, 1, `${node.name} : un correctif de programme`);
          assertTrue(!!fixes[0].label && !!fixes[0].how, `${node.name} : le correctif dit quoi faire`);
          assertTrue(fixes[0].acts.length > 0 || fixes[0].tone === 'done', `${node.name} : toujours un bouton qui agit`);
        });
        if (!group.mismatch) assertEqual(gapped.length, 0, `programme « ${group.name} » sans écart : aucun dossier en écart de programme`);
      });
    });

    it('un correctif qui ne peut pas se poser le dit (faux) sans rien changer', function () {
      const decisions = new Map(), edits = new Map();
      assertEqual(S().applyAct(null, { decisions, edits, table: null }), false);
      assertEqual(S().applyAct({ change: { type: 'inconnu' } }, { decisions, edits, table: null }), false);
      assertEqual(S().applyAct({ change: { type: 'export-value', cell: 'rien|prog' } }, { decisions, edits, table: window.ImportWaitingLogic.replay(input()).table }), false, 'cellule absente');
      assertEqual(decisions.size + edits.size, 0);
    });

    // Les lignes de Grist « à vérifier » (section « Dans Grist » de l'import) : leur calcul est testé dans suite-import-sens-inverse.js ; ici on vérifie seulement qu'elles arrivent dans la comparaison.
    const withExtras = (extras, run) => {
      const S2 = window.ImportSensInverse, original = S2.extras;
      S2.extras = () => extras;
      try { return run(); } finally { S2.extras = original; }
    };

    it('l\'état de chaque dossier dans la review de l\'import : « À régler » (avec les mêmes causes que le tableau d\'import), prêt à écrire, à jour, écarté', function () {
      const model = S().compute(input());
      const imp = name => nodeOf(model, name).imp;
      assertEqual(imp('Projet Epsilon').status, 'todo');
      assertEqual(imp('Projet Epsilon').anomalies, 1);
      assertDeepEqual(imp('Projet Epsilon').causes, ['programme « Programmation inconnue » : Programme inconnu dans Grist']);
      assertEqual(imp('Projet Beta').status, 'todo');
      assertDeepEqual(imp('Projet Beta').causes, ['programme : Grist « FARE » ≠ UB Invest « SAT »']);
      assertEqual(imp('Projet Alpha').status, 'ready', 'plus rien à trancher : il ne reste que « Écrire »');
      assertDeepEqual(imp('Projet Alpha').causes, []);
      assertEqual(imp('Projet Epsilon').creates, true, 'un dossier sans projet de Grist serait créé');
      assertEqual(imp('Projet Alpha').creates, false);
      assertDeepEqual(model.counts.imp, { todo: 2, later: 0, ready: 2, same: 0, skip: 0, gristPending: 0 });
      assertTrue(nodeOf(model, 'Projet Beta').flags.has('todo') && !nodeOf(model, 'Projet Alpha').flags.has('todo'));
      const group = name => model.programmes.find(item => item.name === name);
      assertDeepEqual([group('FARE').counts.todo, group('Programmation inconnue').counts.todo, group('SAT').counts.todo], [0, 1, 1], 'par programme');
      const skipped = S().compute(input({ draftJson: draftOf(new Map([['projet beta', { mode: 'skip' }]]), new Map()) }));
      assertEqual(nodeOf(skipped, 'Projet Beta').imp.status, 'skip', 'écarté dans l\'import');
      assertEqual(nodeOf(skipped, 'Projet Beta').flags.has('todo'), false);
    });

    it('un correctif posé au brouillon règle le point : le dossier sort de « À régler » dans la comparaison', function () {
      const fixed = place({}, 'Projet Beta', 'programme', 'programme');
      assertEqual(nodeOf(fixed, 'Projet Beta').imp.status, 'ready');
      assertEqual(nodeOf(fixed, 'Projet Beta').flags.has('todo'), false);
      assertEqual(fixed.counts.imp.todo, 1);
      assertEqual(fixed.counts.byFilter.todo, 1);
    });

    it('les lignes de Grist « à vérifier » comptent pour le projet et ses lignes rattachées, et pour les projets de Grist sans dossier d\'export', function () {
      const extras = { projects: [{ id: 1, label: 'Projet Alpha', pending: 2, lines: [] }, { id: 5, label: 'Projet Orphelin', pending: 1, lines: [] }], pending: 2, pendingLines: 3, lines: 3, removals: 0 };
      const model = withExtras(extras, () => S().compute(input()));
      assertEqual(nodeOf(model, 'Projet Alpha').imp.gristPending, 2, 'Alpha (projet 1)');
      assertTrue(nodeOf(model, 'Projet Alpha').flags.has('todo'), 'même sans case rouge, le dossier est à régler');
      assertEqual(nodeOf(model, 'Projet Gamma').imp.gristPending, 0);
      assertEqual(model.extraProjects.find(item => item.id === 5).gristPending, 1, 'Projet Orphelin : sans dossier d\'export');
      assertEqual(model.counts.imp.gristPending, 3);
    });

    // 07/12/2026 (Antoine : « deux programmes ont fusionné dans l'affichage, alors qu'il n'y a AUCUN rapport ») : la ligne du programme listait les programmes de Grist de TOUS ses projets rapprochés,
    // donc un seul rapprochement discutable collait deux programmes l'un à l'autre (« Labcom'UP, Attractivité des carrières »). Elle ne montre plus que le programme de Grist qui porte CE NOM.
    it('le programme de Grist de chaque groupe : celui qui porte le nom du programme de l\'export, jamais celui d\'un projet rapproché (« Labcom\'UP, Attractivité des carrières » n\'existe plus)', function () {
      const model = S().compute(input());
      const group = name => model.programmes.find(item => item.name === name);
      assertDeepEqual(group('FARE').gristProgrammes, ['FARE']);
      assertDeepEqual(group('SAT').gristProgrammes, ['SAT'], 'Beta est dans SAT chez UB Invest, dans FARE chez nous : la ligne SAT montre SAT, l\'écart de Beta se dit sur sa ligne');
      assertDeepEqual(group('Programmation inconnue').gristProgrammes, [], 'aucun programme de ce nom dans Grist');
    });

    // Le cas d'Antoine : le projet « Labcom' UP #1&2 » (programme « Labcom'UP » dans Grist) est rapproché, par son N° OPE, du dossier « Dispositif coup de pousse » du programme « Attractivité des carrières ».
    const LABCOM = extra => Object.assign({
      programmes: [{ id: 1, Programme: 'FARE' }, { id: 4, Programme: 'Labcom\'UP' }, { id: 5, Programme: 'Attractivité des carrières' }],
      projets: [proj(8, 'Labcom\' UP #1&2', { Programme: 4, Ligne_OPE: ['L', 20] }), proj(9, 'Attractivité des carrières', { Programme: 5, Ligne_OPE: ['L', 21] })],
      lignes: [lg(20, 'OPE-LABCOM'), lg(21, 'OPE-ATTRACT')],
      rows: [exp(60, 'Dispositif coup de pousse', 'OPE-LABCOM', 'InnovationS', { Programme: 'Attractivité des carrières' }), exp(61, 'Attractivité des carrières', 'OPE-ATTRACT', 'InnovationS', { Programme: 'Attractivité des carrières' })]
    }, extra);

    it('un projet rapproché à tort dans un autre programme ne fusionne jamais deux programmes : la ligne du programme garde SON nom, l\'écart est sur la ligne du projet', function () {
      const model = S().compute(input(LABCOM()));
      const group = model.programmes.find(item => item.name === 'Attractivité des carrières');
      assertEqual(group.projects.length, 2);
      assertDeepEqual(group.gristProgrammes, ['Attractivité des carrières'], 'jamais « Labcom\'UP, Attractivité des carrières »');
      const coup = nodeOf(model, 'Dispositif coup de pousse');
      assertEqual(coup.status, 'found');
      assertEqual(coup.project.programme, 'Labcom\'UP');
      assertDeepEqual([coup.programmeGap.kind, coup.programmeGap.e, coup.programmeGap.g], ['different', 'Attractivité des carrières', 'Labcom\'UP'], 'l\'écart : le projet est dans un autre programme');
      assertEqual(coup.fixes.find(item => item.gap === 'programme').acts[0].label, 'Prendre UB Invest : Attractivité des carrières');
      assertEqual(nodeOf(model, 'Attractivité des carrières').programmeGap, null, 'le projet du même nom est bien dans son programme');
      assertEqual(model.programmes.length, 1, 'un seul programme d\'export : Labcom\'UP n\'en devient pas un');
    });

    it('général : n projets rapprochés dans n programmes de Grist différents, la ligne du programme n\'affiche jamais qu\'un nom (celui du programme d\'export), 1 à 5 projets', function () {
      for (let n = 1; n <= 5; n += 1) {
        const programmes = [{ id: 1, Programme: 'FARE' }, { id: 2, Programme: 'Programme cible' }], projets = [], lignes = [], rows = [];
        for (let i = 0; i < n; i += 1) {
          programmes.push({ id: 10 + i, Programme: `Autre numéro ${i}` });
          projets.push(proj(30 + i, `Dossier lointain ${i}`, { Programme: 10 + i, Ligne_OPE: ['L', 40 + i] }));
          lignes.push(lg(40 + i, `OPE-LOIN-${i}`));
          rows.push(exp(50 + i, `Nom d'export ${i}`, `OPE-LOIN-${i}`, 'InnovationS', { Programme: 'Programme cible' }));
        }
        const model = S().compute(input({ programmes, projets, lignes, rows }));
        const group = model.programmes.find(item => item.name === 'Programme cible');
        assertEqual(group.projects.length, n);
        assertDeepEqual(group.gristProgrammes, ['Programme cible'], n + ' projet(s) rapproché(s) ailleurs');
        group.projects.forEach(node => assertEqual(node.programmeGap.kind, 'different', node.name + ' : « Autre programme », pas un alignement'));
      }
    });

    it('programme : inconnu de Grist, ou différent de celui du projet retrouvé', function () {
      const model = S().compute(input());
      assertEqual(nodeOf(model, 'Projet Epsilon').programmeGap.kind, 'inconnu');
      assertEqual(model.programmes.find(group => group.name === 'Programmation inconnue').known, false);
      const beta = nodeOf(model, 'Projet Beta');
      assertDeepEqual([beta.programmeGap.kind, beta.programmeGap.e, beta.programmeGap.g], ['different', 'SAT', 'FARE']);
      assertEqual(nodeOf(model, 'Projet Alpha').programmeGap, null);
      assertEqual(model.counts.programmes.unknown, 1);
    });

    it('à part : les projets de Grist avec une ligne OPE mais sans dossier d\'export, et les programmes de Grist sans projet dans l\'export ; un projet sans ligne OPE n\'est pas un projet d\'UB Invest', function () {
      const model = S().compute(input());
      assertDeepEqual(model.extraProjects.map(item => item.label), ['Projet Orphelin']);
      assertDeepEqual(model.extraProjects[0].codes, ['OPE-ORPH', 'OPE-RH']);
      assertDeepEqual(model.extraProgrammes.map(item => item.label), ['ORPH'], 'programme dont le seul projet n\'est pas dans l\'export');
      assertTrue(!model.extraProjects.some(item => item.name === 'Projet Sans Export'), 'sans ligne OPE : pas UB Invest');
    });

    it('les compteurs : ce que chaque filtre de l\'écran retient', function () {
      const model = S().compute(input());
      assertEqual(model.counts.projects.ub, 4);
      assertEqual(model.counts.projects.found, 3);
      assertDeepEqual(model.counts.byFilter, { missing: 1, confirm: 0, programme: 2, valeurs: 0, todo: 2, finMissing: 2, finExtra: 1 });
      assertEqual(model.counts.financements.missing, 4, 'IdEx non noté + OPE-GAMMA2 + OPE-FREE + OPE-RH');
      assertEqual(model.counts.financements.ok, 4);
    });

    // 07/12/2026 (Antoine, devant « 2025_SCIENCE DE L'EDUCATION ET FORMATION_ » (Grist, 3 210) face à « …_RENCONTRE » (export, 555) : « d'où ça apparaît vert ? rien ne correspond, le nom n'est pas le même, le budget n'est pas le même »).
    // Le dossier est retrouvé par son N° OPE ; la coche ✓ ne se gagnait pourtant qu'avec ce rapprochement. Règle : un dossier retrouvé n'est « conforme » que si le NOM est celui de l'export (titre ou acronyme,
    // casse / accents / espaces près) ET si le montant attribué de chacune de ses OPE est celui d'UB Invest, à 0,50 € près ; sinon c'est un écart, dit, filtrable, avec son correctif : jamais un ✓.
    describe('un écart de nom ou de montant ne donne jamais une coche verte', function () {
      // Un seul dossier retrouvé par son N° OPE : « Science et formation » (acronyme SEF), 3 210 € dans Grist.
      const single = (exportName, grist, exported, extra) => S().compute(input(Object.assign({
        projets: [proj(1, 'Science et formation', { Ligne_OPE: ['L', 1] })],
        lignes: [lg(1, 'OPE-SEF', { Montant_attribue: grist })],
        rows: [exp(1, exportName, 'OPE-SEF', 'InnovationS', { Montant_attribue: exported })]
      }, extra)));
      const sole = model => model.programmes.flatMap(group => group.projects)[0];
      // La coche ✓ du projet ne s'affiche que pour `found` sans aucun écart ; celle de l'OPE, que si `ok` sans écart de montant ni de financeur (page-controle-gestion.js : projectGlyph / opeGlyph).
      const conforme = node => node.status === 'found' && node.gaps === 0 && !node.nameGap && !node.amountGaps.length;

      it('même nom, même montant : conforme, aucun écart de valeur', function () {
        const node = sole(single('Science et formation', 3210, 3210));
        assertEqual(node.status, 'found');
        assertTrue(conforme(node), 'garde-fou : le cas sans écart reste « conforme » (écarts : ' + node.gaps + ')');
        assertTrue(!node.flags.has('valeurs'));
      });
      it('l\'acronyme de Grist est le nom de l\'export, écrit autrement (casse, accents, espaces) : pas un écart ; sans acronyme, le titre en tient lieu comme à l\'écran', function () {
        ['SCIENCE   ET  FORMATION', 'Sciénce et formàtion', '  science et   formation '].forEach(name => {
          const node = sole(single(name, 3210, 3210));
          assertEqual(node.nameGap, null, `« ${name} » : même nom`);
          assertTrue(conforme(node), `« ${name} » : conforme`);
        });
      });
      it('l\'acronyme n\'est pas le nom de l\'export (« quand je dis nom, on parle de l\'acronyme ») : écart d\'acronyme, jamais conforme, même si le titre complet de Grist est celui de l\'export', function () {
        const node = sole(single('Science et formation Rencontre', 3210, 3210));
        assertEqual(node.status, 'found', 'le dossier est bien retrouvé (par son N° OPE) : c\'est ce qui donnait la coche');
        assertDeepEqual(node.nameGap, { g: 'Science et formation', e: 'Science et formation Rencontre', identical: [] });
        assertTrue(!conforme(node) && node.gaps >= 1, 'pas conforme, au moins un écart');
        assertTrue(node.flags.has('valeurs'), 'le filtre « Acronyme ou montant différent » le retient');
        const fix = node.fixes.find(item => item.gap === 'nom');
        assertTrue(!!fix && fix.tone === 'choice', 'le correctif : un choix dans l\'import');
        assertDeepEqual(fix.acts.map(act => act.change)[0], { type: 'edit', id: `${node.key}|acr`, value: 'Science et formation Rencontre' }, 'le bouton pose l\'acronyme de l\'export dans la case « Acronyme » de l\'import');
        assertDeepEqual(fix.acts.map(act => act.label), ['Prendre UB Invest : Science et formation Rencontre', 'Garder Grist : Science et formation'], 'deux gestes : prendre le nom de l\'export, ou garder celui de Grist');
        // Le titre complet de Grist est celui de l'export mais l'acronyme est un code : l'acronyme est ce qu'on compare.
        const code = S().compute(input({ projets: [proj(1, 'Science et formation', { Acronyme: 'SEF', Ligne_OPE: ['L', 1] })], lignes: [lg(1, 'OPE-SEF')], rows: [exp(1, 'Science et formation', 'OPE-SEF', 'InnovationS')] }));
        assertTrue(!!sole(code).nameGap, 'acronyme « SEF » ≠ « Science et formation » : écart');
        const none = S().compute(input({ projets: [proj(1, 'Science et formation', { Acronyme: '', Ligne_OPE: ['L', 1] })], lignes: [lg(1, 'OPE-SEF')], rows: [exp(1, 'Science et formation', 'OPE-SEF', 'InnovationS')] }));
        assertEqual(sole(none).nameGap, null, 'sans acronyme, le titre tient lieu d\'acronyme');
      });
      // Antoine, 15:18 : trois lignes de Grist « 2025_SCIENCE DE LEDUCATION ET FORMATION_ » (3 210 chacune, coche verte) en face de _DIPLOMES (2 137), _PORTRAIT (669), _RENCONTRE (555). Ce ne sont pas des doublons : le même
      // acronyme a été recopié. Chacun est « Acronyme identique, à distinguer », avec pour correctif l'acronyme de son dossier ; et les montants (une OPE partagée de 3 210 contre 3 079) ne sont pas conformes non plus.
      const copied = () => S().compute(input({
        projets: [1, 2, 3].map(id => proj(id, '2025_SCIENCES EDUCATION', { Ligne_OPE: ['L', id] })),
        lignes: [1, 2, 3].map(id => lg(id, 'OPE-SCI' + id, { Montant_attribue: 3210 })),
        rows: [['_DIPLOMES', 2137], ['_PORTRAIT', 669], ['_RENCONTRE', 555]].map(([suffix, amount], index) => exp(index + 1, '2025_SCIENCE DE LEDUCATION ET FORMATION' + suffix, 'OPE-SCI' + (index + 1), 'InnovationS', { Montant_attribue: amount }))
      }));
      it('trois projets de Grist au même acronyme recopié en face de trois dossiers : « Acronyme identique, à distinguer » sur chacun, avec l\'acronyme de son dossier pour correctif, jamais une coche verte', function () {
        const nodes = copied().programmes.flatMap(group => group.projects);
        assertEqual(nodes.length, 3);
        nodes.forEach(node => {
          assertEqual(node.status, 'found', node.name + ' : retrouvé par son N° OPE');
          assertTrue(!!node.nameGap && node.nameGap.identical.length === 2, `${node.name} : le même acronyme sert à deux autres projets de Grist`);
          assertTrue(!conforme(node) && node.flags.has('valeurs'), `${node.name} : pas conforme, filtrable`);
          const fix = node.fixes.find(item => item.gap === 'nom');
          assertIncludes(fix.label, 'Distinguer');
          assertEqual(fix.acts[0].change.value, node.name, 'l\'acronyme proposé est le titre de CE dossier');
        });
      });
      // Antoine, 08/12 : « le nom a l'air le même, il a été tronqué par le widget lui-même » : l'import coupait l'acronyme à 40 caractères. Ce n'est pas un écart de nom (jamais « Acronyme différent »), ni un ✓ :
      // un nom coupé se dit (« Acronyme coupé », gris) et propose de rétablir le nom complet. Les trois copies de 40 caractères d'hier (_DIPLOMES, _PORTRAIT, _RENCONTRE) sont exactement ce cas.
      it('un acronyme coupé à 40 caractères par l\'import (début du nom de l\'export) : ni « Acronyme différent » ni conforme ; « Acronyme coupé » avec le nom complet à rétablir', function () {
        const FULL = '2025_INSTITUT EVERING_Création de portraits de la recherche', CUT = window.ImportHistoriqueLogic.legacyAcronyme(FULL);
        assertTrue(CUT.length === 40 || CUT.length === 39, 'le cas : un acronyme de 40 caractères (' + CUT.length + ')');
        const node = S().compute(input({ projets: [proj(1, CUT, { Projet: FULL, Ligne_OPE: ['L', 1] })], lignes: [lg(1, 'OPE-EV')], rows: [exp(1, FULL, 'OPE-EV', 'InnovationS')] })).programmes.flatMap(group => group.projects)[0];
        assertEqual(node.nameGap, null, 'pas un écart de nom');
        assertEqual(node.gaps, 0, 'aucun écart compté');
        assertTrue(!node.flags.has('valeurs'), 'pas filtré comme « acronyme ou montant différent »');
        assertTrue(!!node.nameCut && node.nameCut.e === FULL, 'nom coupé, nom complet à rétablir : ' + JSON.stringify(node.nameCut));
        const fix = node.fixes.find(item => item.gap === 'coupe');
        assertTrue(!!fix, 'un correctif « rétablir »');
        assertDeepEqual(fix.acts[0].change, { type: 'edit', id: `${node.key}|acr`, value: FULL }, 'il pose le nom complet comme acronyme');
        // Les trois copies d'hier : chacune est un nom coupé de SON dossier, plus un « acronyme identique ».
        const copies = S().compute(input({
          projets: [1, 2, 3].map(id => proj(id, '2025_SCIENCE DE LEDUCATION ET FORMATION_', { Projet: '2025_SCIENCE DE LEDUCATION ET FORMATION' + ['_DIPLOMES', '_PORTRAIT', '_RENCONTRE'][id - 1], Ligne_OPE: ['L', id] })),
          lignes: [1, 2, 3].map(id => lg(id, 'OPE-SCI' + id, { Montant_attribue: 1000 })),
          rows: ['_DIPLOMES', '_PORTRAIT', '_RENCONTRE'].map((suffix, index) => exp(index + 1, '2025_SCIENCE DE LEDUCATION ET FORMATION' + suffix, 'OPE-SCI' + (index + 1), 'InnovationS'))
        })).programmes.flatMap(group => group.projects);
        copies.forEach(item => { assertEqual(item.nameGap, null, item.name + ' : pas « Acronyme identique »'); assertTrue(!!item.nameCut && item.nameCut.e === item.name, item.name + ' : nom coupé, nom complet proposé'); });
      });
      it('le 3 210 de chaque ligne est le montant attribué de la ligne OPE de Grist de CE projet (lu sur sa propre ligne, ni le groupe ni une autre OPE) : 3 210 contre 2 137, 669 et 555, trois écarts de montant', function () {
        const nodes = copied().programmes.flatMap(group => group.projects);
        const expected = { _DIPLOMES: 2137, _PORTRAIT: 669, _RENCONTRE: 555 };
        nodes.forEach(node => {
          const suffix = Object.keys(expected).find(key => node.name.endsWith(key)), ope = node.opes[0];
          assertEqual(ope.grist.att, 3210, `${suffix} : le montant de sa propre ligne OPE de Grist`);
          assertEqual(node.gristAtt, 3210, `${suffix} : côté Dashboard, cette seule ligne (pas la somme du groupe : 9 630)`);
          assertEqual(ope.att, expected[suffix], `${suffix} : la part d'UB Invest`);
          assertDeepEqual(node.amountGaps.map(item => [item.g, item.e]), [[3210, expected[suffix]]], `${suffix} : écart de montant, jamais conforme`);
        });
      });
      it('le montant n\'est pas celui d\'UB Invest (3 210 contre 555) : écart de montant sur l\'OPE, jamais conforme', function () {
        const model = single('Science et formation', 3210, 555), node = sole(model);
        assertEqual(node.nameGap, null, 'le nom est le même');
        assertDeepEqual(node.amountGaps.map(factsOf), [{ code: 'OPE-SEF', g: 3210, e: 555, part: 555, others: [], byPart: false, shared: false, sharedN: 1, total: 555, ligneTotal: 3210 }]);
        assertDeepEqual(factsOf(opeOf(node, 'OPE-SEF').amountGap), { g: 3210, e: 555, part: 555, others: [], byPart: false, shared: false, sharedN: 1, total: 555, ligneTotal: 3210 }, 'la ligne de l\'OPE porte l\'écart (sa coche devient ≠)');
        assertTrue(!conforme(node) && node.gaps >= 1);
        assertTrue(node.flags.has('valeurs') && model.counts.byFilter.valeurs === 1, 'filtre et compteur');
        assertTrue(node.fixes.some(fix => fix.gap === 'montant' && fix.code === 'OPE-SEF'), 'le correctif nomme l\'OPE');
      });
      it('acronyme ET montant différents (le cas d\'Antoine) : deux écarts, une seule pastille « Acronyme et montant » côté écran', function () {
        const node = sole(single('Science et formation Rencontre', 3210, 555));
        assertTrue(node.nameGap && node.amountGaps.length === 1, 'les deux écarts sont dits');
        assertEqual(node.gaps, 2);
        assertTrue(!conforme(node));
      });
      it('le montant d\'une OPE se compare à la somme de ses lignes d\'export (deux financeurs) et se tolère à 0,50 € près', function () {
        const two = ((grist) => S().compute(input({
          projets: [proj(1, 'Science et formation', { Ligne_OPE: ['L', 1] })], lignes: [lg(1, 'OPE-SEF', { Montant_attribue: grist, Bailleur: ['L', 1, 2] })],
          rows: [exp(1, 'Science et formation', 'OPE-SEF', 'InnovationS', { Montant_attribue: 1000 }), exp(2, 'Science et formation', 'OPE-SEF', 'IdEx', { Montant_attribue: 500 })]
        })));
        assertTrue(conforme(sole(two(1500))), '1000 + 500 = 1500 : conforme');
        assertTrue(conforme(sole(two(1500.4))), 'à 0,40 € près : conforme');
        assertEqual(sole(two(1000)).amountGaps.length, 1, 'Grist ne porte que l\'un des deux financeurs : écart');
        assertTrue(!conforme(sole(two(1500.6))), 'à 0,60 € : écart');
      });
      // Antoine (08/12, 07:43) : « ce n'est pas le total par OPE qu'il faut, mais le total DU PROJET EN QUESTION quand l'OPE est partagée » (remplace la règle du 07/12 : « la ligne OPE porte le total »).
      // Une OPE partagée se compare PART contre PART : côté UB Invest la somme des lignes DU dossier pour cette OPE, côté Grist le montant attribué à CE projet (colonnes budget de Projets, par rang d'OPE).
      // Le total de l'OPE (25 200, 55 734…) n'est jamais comparé ni affiché sur la ligne d'un projet ou d'une OPE.
      const sharedModel = (typed1, typed2, otherPart, ligneTotal) => S().compute(input({
        projets: [proj(1, 'Science et formation', { Ligne_OPE: ['L', 1], c2025_M10_Fonctionnement: typed1 }), proj(2, 'Autre dossier', { Ligne_OPE: ['L', 1], c2025_M10_Fonctionnement: typed2 })],
        lignes: [lg(1, 'OPE-PART', { Montant_attribue: ligneTotal === undefined ? 14000 + otherPart : ligneTotal })],
        rows: [exp(1, 'Science et formation', 'OPE-PART', 'InnovationS', { Montant_attribue: 14000 }), exp(2, 'Autre dossier', 'OPE-PART', 'InnovationS', { Montant_attribue: otherPart })]
      }));
      it('OPE partagée entre deux dossiers : chaque côté compte la PART du projet (14 000 contre 14 000) ; conforme quand les parts concordent, quel que soit le total de la ligne OPE', function () {
        const model = sharedModel(14000, 11200, 11200), node = nodeOf(model, 'Science et formation'), ope = opeOf(node, 'OPE-PART');
        assertEqual(ope.att, 14000, 'la part de ce dossier côté UB Invest');
        assertEqual(ope.part, 14000, 'la part de ce projet côté Grist : ses colonnes budget');
        assertEqual(ope.total, 25200, 'le total d\'UB Invest reste connu (dit en gris dans « Partagée »)');
        assertDeepEqual(ope.others, [{ name: 'Autre dossier', att: 11200 }]);
        assertTrue(conforme(node) && ope.amountGap === null, 'les parts concordent : conforme');
        assertEqual(node.gristAtt, 14000, 'la ligne du projet montre la part (14 000), jamais le total de la ligne OPE (25 200)');
        assertEqual(node.ubAtt, 14000);
        assertTrue(conforme(nodeOf(model, 'Autre dossier')), 'l\'autre dossier aussi : 11 200 contre 11 200');
        assertEqual(nodeOf(model, 'Autre dossier').gristAtt, 11200);
        // Même quand le total de la ligne OPE ne concorde pas avec la somme d'UB Invest : ce n'est pas ce qu'on compare.
        const odd = sharedModel(14000, 11200, 11200, 99999);
        assertTrue(conforme(nodeOf(odd, 'Science et formation')), 'le total de la ligne OPE (99 999) n\'entre pas dans la comparaison d\'une part');
        assertEqual(nodeOf(odd, 'Science et formation').gristAtt, 14000, 'et ne s\'affiche pas');
      });
      it('OPE partagée dont la part du projet n\'est pas celle d\'UB Invest (9 240 saisis dans Grist contre 14 000) : écart, jamais conforme, la part des deux côtés et le nombre de projets qui partagent', function () {
        const model = sharedModel(12000, 8000, 8000), node = nodeOf(model, 'Science et formation');
        assertDeepEqual(node.amountGaps.map(factsOf), [{ code: 'OPE-PART', g: 12000, e: 14000, part: 14000, others: [{ name: 'Autre dossier', att: 8000 }], byPart: true, shared: true, sharedN: 2, total: 22000, ligneTotal: 22000 }]);
        assertTrue(!conforme(node) && node.flags.has('valeurs'));
        assertTrue(conforme(nodeOf(model, 'Autre dossier')), 'l\'autre dossier, lui, concorde : le même écart ne se répète pas chez lui');
      });
      // Le cas d'Antoine : une OPE portée par 11 projets de Grist ; le dossier cite deux lignes (3 080 + 3 080 = 6 160) ; la ligne OPE de Grist porte 55 734 (le total de l'OPE).
      it('OPE partagée par 11 projets, le dossier en cite 6 160 (3 080 + 3 080), la ligne OPE porte 55 734 : on compare 6 160 à 6 160, jamais 55 734 ; les 11 projets sont dans la fenêtre « Partagée ×11 », pas dans la cellule', function () {
        const holders = Array.from({ length: 11 }, (_, index) => index + 1);
        const model = S().compute(input({
          projets: holders.map(id => proj(id, id === 1 ? 'Fab Lab Coh@bit' : 'Projet partage ' + id, { Ligne_OPE: ['L', 1], c2025_M10_Fonctionnement: id === 1 ? 8000 : 6000 })),
          lignes: [lg(1, 'OPE-2024-0609', { Montant_attribue: 55734 })],
          rows: [exp(1, 'Fab Lab Coh@bit', 'OPE-2024-0609', 'InnovationS', { Montant_attribue: 4000, Ligne_budgetaire: 'CRB / SO' }), exp(2, 'Fab Lab Coh@bit', 'OPE-2024-0609', 'InnovationS', { Montant_attribue: 4000, Ligne_budgetaire: 'CRB / FO' })]
        }));
        const node = nodeOf(model, 'Fab Lab Coh@bit'), ope = opeOf(node, 'OPE-2024-0609');
        assertEqual(ope.sharedN, 11, 'portée par 11 projets');
        assertEqual(ope.att, 8000, 'UB Invest : 4 000 + 4 000');
        assertEqual(ope.part, 8000, 'Grist : le montant attribué à CE projet');
        assertTrue(conforme(node), 'les parts concordent : conforme, malgré les 55 734 de la ligne OPE');
        assertEqual(node.gristAtt, 8000); assertEqual(node.ubAtt, 8000);
        assertEqual(ope.holderShares.length, 11, 'les 11 projets sont connus, avec leur part');
        assertEqual(ope.holderShares.find(item => item.label === 'Fab Lab Coh@bit').share, 8000);
        assertEqual(ope.holderShares.find(item => item.label === 'Projet partage 2').share, 6000);
      });
      // Une seule règle pour « la part d'un projet sur une ligne OPE » : la lecture de la modale de la ligne (CoreOpes.typedShare). Si le contrôle de gestion en refait une autre, les deux finissent par se contredire.
      it('la part d\'un projet sur une OPE partagée est lue par CoreOpes.typedShare (la fonction de la modale de la ligne OPE), jamais recalculée à part', function () {
        const original = window.CoreOpes.typedShare, asked = [];
        window.CoreOpes.typedShare = (project, ligneId) => { asked.push([project && project.id, ligneId]); return { held: true, divisible: true, total: 1000 * project.id, years: [], byNature: {}, byYear: {}, ranks: [1], covers: 1 }; };
        try {
          const model = S().compute(input({
            projets: [proj(1, 'Projet A', { Ligne_OPE: ['L', 1], c2025_M10_Fonctionnement: 5 }), proj(2, 'Projet B', { Ligne_OPE: ['L', 1], c2025_M10_Fonctionnement: 7 })],
            lignes: [lg(1, 'OPE-UNIQUE', { Montant_attribue: 9000 })],
            rows: [exp(1, 'Projet A', 'OPE-UNIQUE', 'InnovationS', { Montant_attribue: 3000 }), exp(2, 'Projet B', 'OPE-UNIQUE', 'InnovationS', { Montant_attribue: 6000 })]
          }));
          const ope = opeOf(nodeOf(model, 'Projet A'), 'OPE-UNIQUE');
          assertTrue(asked.length > 0, 'la part est demandée à CoreOpes.typedShare');
          assertEqual(ope.part, 1000, 'la part du dossier vient de la fonction commune (valeur imposée par l\'espion), pas des colonnes c2025_…');
          assertEqual(ope.holderShares.find(item => item.label === 'Projet B').share, 2000, 'chaque projet porteur aussi');
        } finally { window.CoreOpes.typedShare = original; }
        assertTrue(window.CoreOpes.typedShare === original, 'la fonction est remise en place');
      });
      // Un projet et ses lignes rattachées (prolongation, réattribution) forment UN dossier : l'OPE que la mère et sa fille portent toutes deux n'est pas « partagée » (cas du cycle complet : Alpha + Reat sur OPE-ALPHA-R).
      it('une OPE portée par un projet ET par sa fille rattachée (même famille) n\'est pas partagée : pas de « ×2 », pas de part à 0, le montant de la ligne est comparé au total d\'UB Invest, côté dossier comme côté « seulement dans le Dashboard »', function () {
        const base = { lignes: [lg(1, 'OPE-FAMILLE', { Montant_attribue: 3000 })] };
        const family = S().compute(input(Object.assign({
          projets: [proj(1, 'Projet Mere', { Ligne_OPE: ['L', 1] }), proj(2, 'Projet Mere reattribution', { Ligne_OPE: ['L', 1], Projet_Parent_le_cas_echeant_: 1, Type_projet: 'reattribution' })],
          rows: [exp(1, 'Projet Mere', 'OPE-FAMILLE', 'InnovationS', { Montant_attribue: 3000 })]
        }, base)));
        const ope = opeOf(nodeOf(family, 'Projet Mere'), 'OPE-FAMILLE');
        assertEqual(ope.sharedN, 1, 'la mère et sa fille ne font qu\'un dossier : pas « partagée »');
        assertEqual(ope.part, null);
        assertTrue(conforme(nodeOf(family, 'Projet Mere')) && nodeOf(family, 'Projet Mere').gristAtt === 3000, '3 000 contre 3 000, jamais une part à 0');
        // Deux projets SANS lien de famille sur la même OPE : partagée ×2 (la règle reste).
        const strangers = S().compute(input(Object.assign({
          projets: [proj(1, 'Projet Mere', { Ligne_OPE: ['L', 1], c2025_M10_Fonctionnement: 3000 }), proj(2, 'Projet Etranger', { Ligne_OPE: ['L', 1], c2025_M10_Fonctionnement: 0 })],
          rows: [exp(1, 'Projet Mere', 'OPE-FAMILLE', 'InnovationS', { Montant_attribue: 3000 })]
        }, base)));
        assertEqual(opeOf(nodeOf(strangers, 'Projet Mere'), 'OPE-FAMILLE').sharedN, 2, 'deux projets sans lien : partagée ×2');
        // Côté « seulement dans le Dashboard » : la famille compte aussi pour un projet.
        const extras = S().compute(input({
          projets: [proj(1, 'Projet Mere', { Ligne_OPE: ['L', 1] }), proj(2, 'Projet Mere reattribution', { Ligne_OPE: ['L', 1], Projet_Parent_le_cas_echeant_: 1, Type_projet: 'reattribution' }), proj(3, 'Projet Voisin', { Ligne_OPE: ['L', 2] })],
          lignes: base.lignes.concat([lg(2, 'OPE-VOISIN', { Montant_attribue: 500 })]), rows: [exp(1, 'Projet Voisin', 'OPE-VOISIN', 'InnovationS', { Montant_attribue: 500 })]
        }));
        const extra = extras.extraProjects.find(item => item.id === 1);
        assertTrue(!!extra, 'le projet est « seulement dans le Dashboard »');
        assertDeepEqual(extra.sharedLines, [], 'aucune ligne partagée : la fille est de la famille');
        assertEqual(extra.att, 3000, 'la ligne OPE entière, pas « — » ni 0');
      });
      it('une case de rang qui porte plusieurs lignes OPE ne se découpe pas : repli sur le montant de la ligne contre le total d\'UB Invest, pour cette OPE seulement', function () {
        const model = S().compute(input({
          projets: [proj(1, 'Science et formation', { Ligne_OPE: ['L', 1, 2], c2025_M10_Fonctionnement: 5000 }), proj(2, 'Autre dossier', { Ligne_OPE: ['L', 1] })],
          lignes: [lg(1, 'OPE-PART', { Montant_attribue: 25200 }), lg(2, 'OPE-SEUL', { Montant_attribue: 700 })],
          rows: [exp(1, 'Science et formation', 'OPE-PART', 'InnovationS', { Montant_attribue: 14000 }), exp(2, 'Science et formation', 'OPE-SEUL', 'InnovationS', { Montant_attribue: 700 }), exp(3, 'Autre dossier', 'OPE-PART', 'InnovationS', { Montant_attribue: 11200 })]
        }));
        const node = nodeOf(model, 'Science et formation');
        assertEqual(opeOf(node, 'OPE-PART').part, null, 'part non découpable');
        assertTrue(conforme(node), '25 200 (ligne) = 14 000 + 11 200 (UB Invest) : la règle du total s\'applique à cette OPE, l\'autre est comparée seule');
      });
      it('invariant : sur tous les jeux (nom × montant), la coche n\'existe que si le nom ET le montant concordent', function () {
        const names = [['Science et formation', true], ['SCIENCE ET FORMATION', true], ['SEF', false], ['Science et formation Rencontre', false], ['Autre projet', false], ['Science', false]];
        const amounts = [[3210, true], [3210.3, true], [3211, false], [555, false], [0, false], [32100, false]];
        const wrong = [];
        names.forEach(([name, sameName]) => amounts.forEach(([exported, sameAmount]) => {
          const node = sole(single(name, 3210, exported));
          if (node.status !== 'found') return; // un autre rapprochement (nom proche) : jamais de coche non plus
          const okGlyph = node.gaps === 0;
          if (okGlyph !== (sameName && sameAmount)) wrong.push(`${name} / ${exported} : coche ${okGlyph}, attendu ${sameName && sameAmount}`);
        }));
        assertDeepEqual(wrong, [], 'jamais de coche sur un écart, jamais d\'écart sur du conforme');
        // Même garde sur le jeu d'essai complet : aucun dossier « sans écart » ne porte un écart de nom ou de montant.
        S().compute(input()).programmes.flatMap(group => group.projects).forEach(node => {
          if (node.gaps === 0 && node.status === 'found') assertTrue(!node.nameGap && !node.amountGaps.length && node.opes.every(ope => !ope.amountGap), `${node.name} : « sans écart » mais nom ou montant différent`);
          if (node.nameGap || node.amountGaps.length) assertTrue(node.gaps > 0 && node.flags.has('valeurs'), `${node.name} : un écart de valeur compte et se filtre`);
        });
      });
    });

    it('un rapprochement à confirmer (nom proche) est « à confirmer », pas « absent » ; les choix du brouillon de l\'import comptent', function () {
      const rows = ROWS().concat([exp(20, 'Projet Alpha 2', 'OPE-NEUF', 'InnovationS')]);
      const model = S().compute(input({ rows }));
      const near = nodeOf(model, 'Projet Alpha 2');
      assertEqual(near.status, 'probable');
      assertTrue(near.flags.has('confirm') && !near.flags.has('missing'));
      assertEqual(near.project.label, 'Projet Alpha', 'le projet proposé');
      assertEqual(model.counts.projects.probable, 1);
      // « C'est un nouveau projet » choisi dans l'import : le dossier est absent du Dashboard.
      const draft = JSON.stringify({ v: 1, edits: [], decisions: [['projet alpha 2', { mode: 'new' }]] });
      const decided = S().compute(input({ rows, draftJson: draft }));
      assertEqual(nodeOf(decided, 'Projet Alpha 2').status, 'missing');
    });

    it('plusieurs projets de Grist au même nom : « plusieurs candidats », avec les pistes', function () {
      const projets = PROJETS().concat([proj(30, 'Projet Delta', { Ligne_OPE: ['L', 31] }), proj(31, 'Projet Delta', { Ligne_OPE: ['L', 32] })]);
      const lignes = LIGNES().concat([lg(31, 'OPE-D1'), lg(32, 'OPE-D2')]);
      const rows = ROWS().concat([exp(30, 'Projet Delta', 'OPE-ZZZ', 'InnovationS')]);
      const model = S().compute(input({ rows, projets, lignes }));
      const delta = nodeOf(model, 'Projet Delta');
      assertEqual(delta.status, 'ambiguous');
      assertEqual(delta.candidates.length >= 2, true);
      assertTrue(delta.flags.has('confirm'));
    });

    it('sans export, ou sans les fonctions de l\'import : rien n\'est calculé, sans erreur', function () {
      assertEqual(S().compute(input({ rows: [] })).ready, false);
      assertEqual(S().compute(null).ready, false);
      assertDeepEqual(S().filterTree({ ready: false }, new Set(['missing']), ''), []);
    });

    it('sans table Grands_Programmes : aucun contrôle de financeur (rien d\'inventé), le reste est comparé', function () {
      const model = S().compute(input({ grandsProgrammes: [] }));
      const alpha = nodeOf(model, 'Projet Alpha');
      assertDeepEqual(opeOf(alpha, 'OPE-ALPHA').lines.map(line => line.state), ['ok', 'ok']);
      assertEqual(model.counts.financements.extraFinanceurs, 0);
    });
  });

  describe('Contrôle de gestion — structure UB Invest : filtres et recherche (règles pures)', function () {
    it('un filtre garde les dossiers qui portent cet écart ; plusieurs filtres s\'additionnent ; sans filtre, tout', function () {
      const model = S().compute(input());
      const names = tree => tree.flatMap(group => group.projects.map(node => node.name)).sort();
      assertDeepEqual(names(S().filterTree(model, new Set(), '')), ['Projet Alpha', 'Projet Beta', 'Projet Epsilon', 'Projet Gamma']);
      assertDeepEqual(names(S().filterTree(model, new Set(['missing']), '')), ['Projet Epsilon']);
      assertDeepEqual(names(S().filterTree(model, new Set(['finMissing']), '')), ['Projet Alpha', 'Projet Gamma']);
      assertDeepEqual(names(S().filterTree(model, new Set(['missing', 'finExtra']), '')), ['Projet Beta', 'Projet Epsilon']);
    });

    it('la recherche lit le projet, le programme, le projet de Grist, les N° OPE et les financeurs ; un programme sans projet gardé disparaît', function () {
      const model = S().compute(input());
      const names = tree => tree.flatMap(group => group.projects.map(node => node.name));
      assertDeepEqual(names(S().filterTree(model, new Set(), 'gamma2')), ['Projet Gamma'], 'N° OPE (sans accents ni casse)');
      assertDeepEqual(names(S().filterTree(model, new Set(), 'idex')), ['Projet Alpha'], 'financeur');
      assertDeepEqual(names(S().filterTree(model, new Set(), 'sat')), ['Projet Beta'], 'programme de l\'export');
      assertDeepEqual(names(S().filterTree(model, new Set(), 'Projet Beta')), ['Projet Beta'], 'projet de Grist');
      const tree = S().filterTree(model, new Set(), 'epsilon');
      assertDeepEqual(tree.map(group => group.name), ['Programmation inconnue'], 'les programmes vides de résultat sont retirés');
    });
  });

  // ===========================================================================================================
  // Page
  const P = () => window.DashboardPage;
  const CG = () => window.ControlGestionPage;
  const byId = id => document.getElementById(id);
  const click = el => fireMouse(el, 'click');
  const norm = text => String(text).replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();
  const columnar = rows => {
    const columns = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(key => key !== 'id')));
    const out = { id: rows.map(row => row.id) };
    columns.forEach(col => { out[col] = rows.map(row => (row[col] === undefined ? null : row[col])); });
    return out;
  };
  const withAmounts = () => LIGNES().map(line => Object.assign({ Montant_attribue: 1000, Attribue_2025: 100000, totalCPConsomme: 1000, Consomme_AE: 2000 }, line));
  const schemaType = (table, col) => {
    if (table === 'Lignes_OPE') return col === 'Bailleur' ? 'RefList:Grands_Programmes' : (col === 'installe_chez' ? 'Ref:Structures' : 'Any');
    if (table === 'Projets') return col === 'Programme' ? 'Ref:Programmes' : (/^Ligne_OPE(_\d+)?$/.test(col) ? 'RefList:Lignes_OPE' : (col === 'Projet_Parent_le_cas_echeant_' ? 'Ref:Projets' : 'Any'));
    return 'Any';
  };
  function setSchema(tables) {
    const names = Object.keys(tables), cols = { id: [], parentId: [], colId: [], type: [], widgetOptions: [], description: [] };
    names.forEach((name, index) => Object.keys(columnar(tables[name])).filter(col => col !== 'id').forEach(col => { cols.id.push(cols.id.length + 1); cols.parentId.push(index + 1); cols.colId.push(col); cols.type.push(schemaType(name, col)); cols.widgetOptions.push(''); cols.description.push(''); }));
    window.__mockSetTable('_grist_Tables', { id: names.map((name, index) => index + 1), tableId: names });
    window.__mockSetTable('_grist_Tables_column', cols);
  }
  // `options.embed` : le détail d'un dossier à régler s'ouvre avec sa ligne d'import (le vrai tableau, lu en tâche de fond) ; les autres tests ne chargent pas la page d'import à chaque dépliage.
  async function loadPage(extra, options) {
    const tables = Object.assign({
      Projets: PROJETS(), Programmes: [{ id: 1, Programme: 'FARE' }, { id: 2, Programme: 'SAT' }, { id: 3, Programme: 'ORPH' }], Lignes_OPE: withAmounts(), Depenses_OPE: [], Import_Financements: ROWS(),
      Structures: [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire un' }], Grands_Programmes: [{ id: 1, Nom: 'InnovationS' }, { id: 2, Nom: 'IdEx' }]
    }, extra || {});
    Object.entries(tables).forEach(([name, rows]) => window.__mockSetTable(name, columnar(rows)));
    window.__mockSetTable('_grist_Tables', { id: [1], tableId: ['Projets'] });
    window.__mockSetTable('_grist_Tables_column', { id: [], parentId: [], colId: [], type: [], widgetOptions: [], description: [] });
    // `options.schema` : le schéma de Grist est connu (les colonnes des tables du jeu d'essai), comme dans le vrai Grist ; sans lui, aucune colonne n'est « connue » et l'import n'écrit aucun champ.
    if (options && options.schema) setSchema(tables);
    await window.CoreGrist.loadColumnDescriptions();
    const loaded = await window.CoreGrist.loadAllTables();
    Object.entries(loaded).forEach(([name, data]) => window.CoreState.setTable(name, data));
    try { localStorage.removeItem(window.ImportWaitingLogic ? 'suiviProjetInnovationS:importBrouillon' : ''); } catch (err) { /* stockage bloqué */ }
    P().resetState(); P().resetPrefsRow(); CG().resetState();
    window.SubNav.wire(); // le financeur du sous-header (comme app.js au démarrage)
    // Financeur : « Les deux » par défaut pour ces tests (ils éprouvent la COMPARAISON, pas le filtre : le jeu de base mêle des lignes InnovationS et IdEx) ; `options.fin` = 'inn' | 'idex' pour éprouver le filtre
    // (08/12/2026 : sous InnovationS, une ligne IdEx n'est ni affichée ni comptée). Les tests du filtre vivent dans « le filtre Financeur vaut ligne par ligne ».
    const finChoice = (options && options.fin) || 'both';
    P().state.innovations = finChoice !== 'idex'; P().state.idex = finChoice !== 'inn';
    CG().state.sAuto = !!(options && options.embed);
    P().state.engine = 'maison';
    window.__TEST_CALLS__.length = 0;
    await CG().open();
    await waitFor(() => CG().state.status === 'ready' && !!byId('cg-root').querySelector('[data-cg-view]'), 'page contrôle de gestion affichée');
  }
  // Le bouton de correctif charge la page d'import et pose un choix au brouillon : on l'oublie (minuteur d'écriture du brouillon et copie locale comprises) pour ne rien laisser aux tests suivants.
  function unloadPage() { byId('view-controle-gestion').classList.add('hidden'); CG().resetState(); P().resetState(); P().resetPrefsRow(); if (window.ImportHistoriquePage) window.ImportHistoriquePage.resetState(); }
  const toStructure = () => { click(byId('cg-root').querySelector('[data-cg-view="structure"]')); };
  // Les programmes sont repliés à l'ouverture (07/12/2026) : les tests qui lisent les projets les déplient d'abord (« Tout déplier »).
  const toStructureOpen = () => { toStructure(); const all = byId('cg-spall'); if (all && /déplier/.test(all.textContent)) click(all); };
  const pgRows = () => Array.from(byId('cg-stbl').querySelectorAll('tr.cg-prog'));
  // Les projets (tbody.cg-st) d'un programme : les corps qui suivent sa ligne jusqu'au programme suivant.
  const programmeKids = progRow => { const kids = []; let next = progRow.closest('tbody.cg-pg').nextElementSibling; while (next && !next.classList.contains('cg-pg')) { if (next.classList.contains('cg-st')) kids.push(next); next = next.nextElementSibling; } return kids; };
  const pgOf = name => pgRows().find(row => row.getAttribute('data-cg-spg') === name);
  const srows = () => Array.from(byId('cg-stbl').querySelectorAll('tr.cg-main')).map(row => row.getAttribute('data-cg-srow'));
  // Les anomalies de la vue Structure sont les cases du panneau « Anomalies » (le bouton de la barre l'ouvre) : le helper l'ouvre au besoin.
  const sChip = key => { if (!byId('cg-apop')) click(byId('cg-abtn')); return byId('cg-root').querySelector(`[data-cg-afilter="${key}"]`); };
  const sCount = key => Number(sChip(key).querySelector('.cg-an').textContent);

  describe('Page Contrôle de gestion — vue « Structure UB Invest »', function () {
    it('un sélecteur « Vue » dans le bandeau (aucune ligne de plus) bascule entre Montants et Structure ; le financeur du sous-header reste, montre les cartes, les programmes et les projets', async function () {
      await loadPage();
      assertEqual(byId('cg-root').querySelectorAll('.cg-top').length, 1, 'un seul bandeau');
      assertTrue(!!byId('cg-root').querySelector('[data-subnav-fin]'), 'vue Montants : le financeur est là');
      toStructureOpen();
      const root = byId('cg-root');
      assertEqual(root.querySelectorAll('.cg-top').length, 1, 'toujours un seul bandeau : pas de ligne de plus');
      assertEqual(root.querySelector('[data-cg-view="structure"]').getAttribute('aria-pressed'), 'true');
      assertEqual(root.querySelectorAll('[data-subnav-fin]').length, 3, 'le financeur est là aussi sur la structure (il s\'y applique)');
      assertIncludes(norm(root.textContent), 'Programme > Projet > Financements');
      assertEqual(norm(byId('cg-ssum').textContent), '4 projets sur 4');
      assertDeepEqual(srows(), ['projet alpha', 'projet gamma', 'projet epsilon', 'projet beta'], 'groupés par programme (FARE, Programmation inconnue, SAT), projets triés par nom');
      assertEqual(String(sCount('missing')), '1');
      assertEqual(String(sCount('finMissing')), '2');
      assertEqual(String(sCount('finExtra')), '1');
      assertEqual(String(sCount('confirm')), '0');
      const groups = Array.from(byId('cg-stbl').querySelectorAll('tr.cg-prog')).map(row => norm(row.querySelector('.cg-rc').textContent));
      assertTrue(/^FARE · 2 projets/.test(groups[0]) && /^Programmation inconnue/.test(groups[1]) && /Programme inconnu/.test(groups[1]) && /^SAT/.test(groups[2]), groups.join(' | '));
      unloadPage();
    });

    it('un compteur filtre les projets, un second le rétablit ; « Tout afficher » vide filtre et recherche ; la recherche garde le focus', async function () {
      await loadPage();
      toStructureOpen();
      click(sChip('missing'));
      assertDeepEqual(srows(), ['projet epsilon'], 'projets absents du Dashboard');
      assertEqual(sChip('missing').getAttribute('aria-checked'), 'true');
      click(sChip('missing'));
      assertEqual(srows().length, 4);
      click(sChip('finMissing'));
      assertDeepEqual(srows(), ['projet alpha', 'projet gamma']);
      click(sChip('finExtra'));
      assertDeepEqual(srows(), ['projet alpha', 'projet gamma', 'projet beta'], 'plusieurs filtres s\'additionnent');
      click(byId('cg-sreset'));
      assertEqual(srows().length, 4);
      const input = byId('cg-search');
      input.focus(); input.value = 'idex'; input.dispatchEvent(new Event('input', { bubbles: true }));
      assertDeepEqual(srows(), ['projet alpha'], 'la recherche lit les financeurs');
      assertEqual(byId('cg-search'), input, 'le champ n\'est pas recréé pendant la frappe (il garde son focus)');
      assertEqual(byId('cg-sreset').hidden, false, '« Tout afficher » apparaît avec une recherche');
      unloadPage();
    });

    it('deux côtés alignés : le Dashboard (Grist) à gauche, UB Invest (export) à droite, sept colonnes fixes partout, un glyphe au milieu', async function () {
      await loadPage();
      toStructureOpen();
      const table = byId('cg-stbl').querySelector('table.cg-split');
      assertTrue(!!table, 'tableau à deux côtés');
      assertDeepEqual(Array.from(table.querySelectorAll('thead tr:first-child th')).map(th => norm(th.textContent)).filter(Boolean), ['Grist', 'UB Invest']);
      assertEqual(table.querySelectorAll('colgroup col').length, 7, 'sept colonnes de largeur fixe');
      const mains = Array.from(table.querySelectorAll('tr.cg-main'));
      assertEqual(mains.length, 4);
      mains.forEach(row => assertEqual(row.children.length, 7, 'chaque ligne de projet occupe les sept colonnes'));
      Array.from(table.querySelectorAll('tr.cg-prog')).forEach(row => assertEqual(Array.from(row.children).reduce((sum, cell) => sum + cell.colSpan, 0), 7, 'un programme aussi'));
      const gamma = table.querySelector('[data-cg-srow="projet gamma"]');
      assertIncludes(norm(gamma.children[0].textContent), 'Projet Gamma', 'à gauche : le projet de Grist');
      assertEqual(norm(gamma.children[3].textContent), 'Projet Gamma', 'à droite : le dossier de l\'export');
      assertEqual(norm(gamma.children[1].textContent).replace(/\s/g, ''), '1000', 'attribué côté Grist');
      assertEqual(norm(gamma.children[5].textContent).replace(/\s/g, ''), '4000', 'attribué côté UB Invest (quatre financements)');
      assertEqual(norm(gamma.children[2].textContent), '≠', 'écart entre les deux côtés');
      assertEqual(norm(table.querySelector('[data-cg-srow="projet epsilon"]').children[2].textContent), '✕', 'projet absent du Dashboard');
      assertEqual(norm(table.querySelector('[data-cg-srow="projet epsilon"]').children[0].textContent).includes('Absent de Grist'), true);
      const progs = Array.from(table.querySelectorAll('tr.cg-prog')).map(row => [norm(row.children[0].querySelector('b').textContent), norm(row.children[1].textContent), norm(row.children[2].textContent)]);
      assertEqual(progs[0][0], 'FARE'); assertIncludes(progs[0][2], 'FARE'); assertEqual(progs[0][1], '≠', 'même programme de chaque côté, mais un projet dessous (Gamma) a un écart : un programme n\'est jamais plus rassurant que son pire projet');
      assertEqual(progs[1][0], '—', 'Programme inconnu de Grist : rien à gauche'); assertIncludes(progs[1][2], 'Programme inconnu');
      assertEqual(progs[2][0], 'SAT', 'la ligne du programme porte le nom du programme de Grist, pas celui du projet de Beta (FARE)'); assertIncludes(progs[2][2], 'SAT'); assertEqual(progs[2][1], '≠', 'Beta : SAT chez UB Invest, FARE chez nous');
      unloadPage();
    });

    it('un clic sur le projet déplie les deux côtés en même temps : chaque financement d\'UB Invest a, en face, la ligne OPE de Grist ou ce qui lui manque', async function () {
      await loadPage();
      toStructureOpen();
      const stbl = byId('cg-stbl');
      click(stbl.querySelector('[data-cg-srow="projet gamma"]'));
      const group = stbl.querySelector('tbody[data-cg-sgrp="projet gamma"]');
      assertEqual(group.querySelector('tr.cg-main').getAttribute('aria-expanded'), 'true');
      const all = Array.from(group.querySelectorAll('tr.cg-sd')), rows = all.filter(row => !row.classList.contains('cg-sw'));
      assertEqual(all.length, 5, 'un financement d\'UB Invest par ligne, puis le bandeau (Antoine, 07/12/2026 : les OPE juste sous le projet)');
      assertTrue(all[all.length - 1].classList.contains('cg-sw'), 'le bandeau est la dernière ligne, sous les OPE');
      assertEqual(stbl.querySelectorAll('tr.cg-sd').length, 5, 'les autres projets restent repliés');
      const band = all[all.length - 1];
      const why = norm(band.textContent);
      assertIncludes(why, 'OPE-GAMMA2 : absente de Grist');
      assertIncludes(why, 'OPE-FREE : à relier au projet');
      assertIncludes(why, 'OPE-RH : portée par un autre projet');
      assertTrue(!!group.querySelector('tr.cg-main [data-cg-project]') && !!band.querySelector('.cg-impgo[data-cg-simport]'), 'le projet s\'ouvre par son acronyme, le dossier par le bouton du bandeau');
      const side = row => ({ left: norm(Array.from(row.querySelectorAll('.cg-lc')).map(cell => cell.textContent).join(' ')), right: norm(Array.from(row.querySelectorAll('.cg-rc')).map(cell => cell.textContent).join(' ')), glyph: norm((row.querySelector('.cg-mid') || {}).textContent || '') });
      const [ok, absent, free, other] = rows.map(side);
      assertIncludes(ok.left, 'OPE-GAMMA'); assertIncludes(ok.left, 'bailleur : InnovationS'); assertIncludes(ok.right, 'InnovationS · CRB / SO'); assertEqual(ok.glyph, '✓');
      assertIncludes(absent.left, 'absente de Grist'); assertIncludes(absent.right, 'OPE-GAMMA2'); assertEqual(absent.glyph, '✕');
      assertIncludes(free.left, 'reliée à aucun projet'); assertIncludes(free.right, 'OPE-FREE'); assertEqual(free.glyph, '✕');
      assertIncludes(other.left, 'portée par Projet Orphelin'); assertIncludes(other.right, 'OPE-RH'); assertEqual(other.glyph, '✕');
      click(stbl.querySelector('[data-cg-srow="projet gamma"]'));
      assertEqual(stbl.querySelectorAll('tr.cg-sd').length, 0, 'un second clic referme les deux côtés d\'un coup');
      assertEqual(group.querySelector('tr.cg-main').getAttribute('aria-expanded'), 'false');
      unloadPage();
    });

    it('plusieurs financements pour une même OPE : la ligne OPE de Grist s\'étend en face de toutes ses lignes (rowspan), sans décaler les colonnes', async function () {
      await loadPage();
      toStructureOpen();
      click(byId('cg-stbl').querySelector('[data-cg-srow="projet alpha"]'));
      const rows = Array.from(byId('cg-stbl').querySelectorAll('tbody[data-cg-sgrp="projet alpha"] tr.cg-sd:not(.cg-sw)'));
      assertEqual(rows.length, 3, 'OPE-ALPHA : deux financeurs ; OPE-ALPHA-R : un');
      const first = rows[0].querySelector('td.cg-lc');
      assertEqual(first.rowSpan, 2, 'le côté Dashboard couvre les deux financeurs');
      assertEqual(rows[1].querySelectorAll('.cg-lc').length, 0, 'la 2e ligne n\'a rien à gauche');
      rows.forEach((row, index) => {
        const width = Array.from(row.children).reduce((sum, cell) => sum + cell.colSpan, 0) + (index === 1 ? 3 : 0);
        assertEqual(width, 7, 'ligne ' + index + ' : sept colonnes, rowspan compris');
      });
      assertIncludes(norm(rows[0].textContent), 'InnovationS · CRB / SO');
      assertIncludes(norm(rows[1].textContent), 'IdEx · CRB / SO');
      assertIncludes(norm(rows[1].textContent), 'non noté sur la ligne OPE', 'IdEx n\'est pas noté dans le bailleur de la ligne OPE');
      unloadPage();
    });

    it('ce que Grist porte en trop apparaît à gauche, avec rien en face à droite ; le programme et le financeur en trop sont dits dans la bande', async function () {
      await loadPage();
      toStructureOpen();
      click(byId('cg-stbl').querySelector('[data-cg-srow="projet beta"]'));
      const all = Array.from(byId('cg-stbl').querySelectorAll('tbody[data-cg-sgrp="projet beta"] tr.cg-sd')), rows = all.filter(row => !row.classList.contains('cg-sw'));
      const extra = rows.find(row => row.classList.contains('is-extra'));
      assertTrue(!!extra, 'une ligne « seulement dans le Dashboard »');
      assertIncludes(norm(extra.querySelector('.cg-lc').textContent), 'OPE-BETA-X');
      assertEqual(norm(extra.querySelector('.cg-mid').textContent), '+');
      assertIncludes(norm(extra.querySelector('.cg-rc').textContent), 'absente d\'UB Invest');
      assertEqual(rows.indexOf(extra), rows.length - 1, 'en dernier, sous les financements d\'UB Invest');
      assertTrue(all[all.length - 1].classList.contains('cg-sw'), 'puis le bandeau');
      const why = norm(all[all.length - 1].textContent);
      assertIncludes(why, '« FARE » dans Grist, « SAT » dans UB Invest');
      assertIncludes(why, 'OPE-BETA-X en trop');
      assertIncludes(why, 'IdEx');
      unloadPage();
    });

    it('le détail d\'un projet propose ses correctifs, tous avec un bouton (réglé par « Écrire » / à choisir), et le bandeau les compte', async function () {
      await loadPage();
      toStructureOpen();
      if (!byId('cg-apop')) click(byId('cg-abtn')); // le bilan des correctifs est dans le panneau « Anomalies »
      const legend = Array.from(byId('cg-root').querySelectorAll('.cg-legend')).find(item => norm(item.textContent).startsWith('Correctifs'));
      assertDeepEqual(Array.from(legend.querySelectorAll('b')).map(item => item.textContent), ['5', '4'], 'réglés par « Écrire », à choisir : plus rien à la main, chaque écart a son bouton');
      click(byId('cg-stbl').querySelector('[data-cg-srow="projet gamma"]'));
      const band = byId('cg-stbl').querySelector('tbody[data-cg-sgrp="projet gamma"] tr.cg-sw');
      const items = Array.from(band.querySelectorAll('.cg-gap')).map(row => norm(row.querySelector('.cg-gf button.cg-act').textContent));
      assertDeepEqual(items, ['Créer dans Grist : OPE-GAMMA2', 'Relier OPE-FREE à ce projet', 'Rattacher OPE-RH aussi à ce projet'], 'chaque correctif réglé par « Écrire » est un bouton qui dit le geste, jamais « Automatique »');
      assertIncludes(band.querySelectorAll('.cg-gap .cg-gf button.cg-act')[2].getAttribute('title'), 'OPE partagée : « Écrire » dans l\'import la rattache');
      assertEqual(Array.from(band.querySelectorAll('.cg-gap')).every(row => row.querySelector('.cg-gt b')), true, 'chaque correctif est en face de son écart');
      click(byId('cg-stbl').querySelector('[data-cg-srow="projet beta"]'));
      const beta = byId('cg-stbl').querySelector('tbody[data-cg-sgrp="projet beta"] tr.cg-sw');
      assertDeepEqual(Array.from(beta.querySelectorAll('.cg-gap')).map(row => row.querySelectorAll('.cg-gf button.cg-act').length > 0), [true, true, true], 'chaque écart de Beta a son bouton, même quand la review de l\'import ne propose rien (plus de « À la main » ni de « Choix à faire » sans bouton)');
      assertFalse(/Choix à faire|À la main|Automatique/.test(norm(beta.textContent)), 'aucune pastille ambiguë');
      const extra = Array.from(beta.querySelectorAll('.cg-gap')).find(row => /OPE-BETA-X/.test(row.textContent));
      assertEqual(Array.from(extra.querySelectorAll('button.cg-act')).map(button => norm(button.textContent)).join(' | '), 'Prendre UB Invest : retirer OPE-BETA-X de ce projet | Garder Grist : OPE-BETA-X reste dans ce projet');
      assertIncludes(extra.querySelector('.cg-gf button.cg-act').getAttribute('title'), 'annulable');
      unloadPage();
    });

    it('un bouton de correctif pose le choix au brouillon de l\'import (sans rien écrire dans Grist), et le détail dit que c\'est posé', async function () {
      const move = MOVE_INPUT();
      await loadPage({ Projets: move.projets, Lignes_OPE: move.lignes.map(line => Object.assign({ Montant_attribue: 1000, Attribue_2025: 100000, totalCPConsomme: 1000, Consomme_AE: 2000 }, line)), Import_Financements: move.rows });
      toStructureOpen();
      click(byId('cg-stbl').querySelector('[data-cg-srow="projet gamma"]'));
      const buttons = () => Array.from(byId('cg-stbl').querySelectorAll('tbody[data-cg-sgrp="projet gamma"] [data-cg-fix]'));
      assertDeepEqual(buttons().map(button => norm(button.textContent)), ['Déplacer OPE-OTHER ici', 'Laisser OPE-OTHER dans les deux projets'], 'les deux réponses à « N° OPE déjà utilisé »');
      const writes = window.__TEST_CALLS__.length;
      click(buttons()[0]);
      await waitFor(() => !buttons().length, 'bouton remplacé par « posé au brouillon »');
      const band = norm(byId('cg-stbl').querySelector('tbody[data-cg-sgrp="projet gamma"] tr.cg-sw .cg-gaps').textContent);
      assertIncludes(band, 'OPE-OTHER sera déplacée ici');
      assertFalse(/Posé au brouillon|Choix à faire/.test(band), 'plus de mot-pastille : le correctif dit ce qui sera fait');
      assertEqual(window.__TEST_CALLS__.slice(writes).filter(call => /applyUserActions/.test(JSON.stringify(call)) && !/Import_Brouillon|Brouillon/.test(JSON.stringify(call))).length, 0, 'aucune écriture de données dans Grist');
      if (!byId('cg-apop')) click(byId('cg-abtn')); // le bilan des correctifs est dans le panneau « Anomalies »
      const legend = Array.from(byId('cg-root').querySelectorAll('.cg-legend')).find(item => norm(item.textContent).startsWith('Correctifs'));
      assertIncludes(norm(legend.textContent), 'choisi, à écrire');
      assertEqual(byId('cg-stbl').querySelector('tbody[data-cg-sgrp="projet gamma"] tr.cg-main').getAttribute('aria-expanded'), 'true', 'le projet reste ouvert');
      unloadPage();
    });

    it('les programmes sont repliés à l\'ouverture : leur ligne dit combien de projets et d\'écarts ils cachent, et chacun se déplie et se replie à la demande', async function () {
      await loadPage();
      toStructure();
      assertDeepEqual(pgRows().map(row => row.getAttribute('aria-expanded')), ['false', 'false', 'false'], 'trois programmes, tous repliés');
      assertEqual(srows().length, 0, 'aucun projet affiché');
      assertEqual(byId('cg-stbl').querySelectorAll('tbody.cg-st').length, 0, 'et rien n\'est dessiné en dessous');
      assertIncludes(norm(pgRows()[0].textContent), '2 projets · 4 écarts', 'la ligne du programme garde son résumé');
      assertEqual(norm(byId('cg-ssum').textContent), '4 projets sur 4', 'le compteur ne dépend pas du pli');
      assertEqual(norm(byId('cg-spall').textContent), 'Tout déplier');
      click(pgOf('FARE'));
      assertEqual(pgOf('FARE').getAttribute('aria-expanded'), 'true');
      assertDeepEqual(srows(), ['projet alpha', 'projet gamma'], 'seuls les projets de FARE');
      assertEqual(pgOf('SAT').getAttribute('aria-expanded'), 'false', 'les autres programmes ne bougent pas');
      click(pgOf('FARE'));
      assertEqual(srows().length, 0, 'un second clic replie');
      unloadPage();
    });

    it('un programme se plie et se déplie au clavier (Entrée ou Espace) ; les projets ouverts le restent quand on referme puis rouvre le programme', async function () {
      await loadPage();
      toStructure();
      const key = (el, name) => el.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
      assertEqual(pgOf('FARE').getAttribute('tabindex'), '0', 'atteignable au clavier');
      key(pgOf('FARE'), 'Enter');
      assertDeepEqual(srows(), ['projet alpha', 'projet gamma']);
      click(byId('cg-stbl').querySelector('[data-cg-srow="projet gamma"]'));
      assertEqual(byId('cg-stbl').querySelectorAll('tbody[data-cg-sgrp="projet gamma"] tr.cg-sd').length > 0, true, 'Gamma est déplié');
      key(pgOf('FARE'), ' ');
      assertEqual(srows().length, 0);
      key(pgOf('FARE'), 'Enter');
      assertEqual(byId('cg-stbl').querySelectorAll('tbody[data-cg-sgrp="projet gamma"] tr.cg-sd').length > 0, true, 'Gamma est resté déplié');
      // Le focus est redonné au programme après chaque pli (la page est cachée dans ce banc d'essai : on regarde l'appel, pas document.activeElement).
      const focused = [], original = HTMLElement.prototype.focus;
      HTMLElement.prototype.focus = function () { focused.push(this.getAttribute('data-cg-spg')); };
      try { key(pgOf('FARE'), 'Enter'); } finally { HTMLElement.prototype.focus = original; }
      assertDeepEqual(focused, ['FARE'], 'le focus reste sur le programme replié');
      unloadPage();
    });

    it('« Tout déplier » ouvre tous les programmes affichés, puis devient « Tout replier »', async function () {
      await loadPage();
      toStructure();
      click(byId('cg-spall'));
      assertDeepEqual(pgRows().map(row => row.getAttribute('aria-expanded')), ['true', 'true', 'true']);
      assertEqual(srows().length, 4);
      assertEqual(norm(byId('cg-spall').textContent), 'Tout replier');
      click(byId('cg-spall'));
      assertEqual(srows().length, 0);
      assertEqual(norm(byId('cg-spall').textContent), 'Tout déplier');
      click(pgOf('SAT'));
      assertEqual(norm(byId('cg-spall').textContent), 'Tout déplier', 'un seul programme ouvert : il en reste à déplier');
      unloadPage();
    });

    it('pendant un filtre ou une recherche, les programmes qui ont des résultats s\'ouvrent d\'eux-mêmes ; on peut les refermer, et sans filtre tout revient replié', async function () {
      await loadPage();
      toStructure();
      click(sChip('missing'));
      assertDeepEqual(srows(), ['projet epsilon'], 'le projet cherché est visible sans rien déplier');
      assertEqual(pgRows().length, 1);
      assertEqual(pgRows()[0].getAttribute('aria-expanded'), 'true');
      click(pgRows()[0]);
      assertEqual(srows().length, 0, 'refermé malgré le filtre');
      click(sChip('missing'));
      assertEqual(srows().length, 0, 'sans filtre, tout est replié');
      assertDeepEqual(pgRows().map(row => row.getAttribute('aria-expanded')), ['false', 'false', 'false']);
      click(sChip('missing'));
      assertDeepEqual(srows(), ['projet epsilon'], 'le refermage d\'un filtre précédent ne persiste pas');
      click(sChip('missing'));
      const input = byId('cg-search');
      input.value = 'idex'; input.dispatchEvent(new Event('input', { bubbles: true }));
      assertDeepEqual(srows(), ['projet alpha'], 'une recherche ouvre aussi ses programmes');
      unloadPage();
    });

    it('le détail et la ligne du projet disent où en est le dossier dans l\'import : triangle et bulle des causes, bloc « Dans l\'import », compte par programme', async function () {
      await loadPage();
      toStructureOpen();
      const row = name => byId('cg-stbl').querySelector(`[data-cg-srow="${name}"]`);
      const mark = row('projet beta').querySelector('.cg-todo');
      assertTrue(!!mark, 'triangle sur Beta, à régler');
      assertIncludes(mark.getAttribute('title'), 'À régler dans l\'import');
      assertIncludes(mark.getAttribute('title'), 'Grist « FARE » ≠ UB Invest « SAT »');
      assertEqual(row('projet alpha').querySelector('.cg-todo'), null, 'rien sur Alpha, prêt à écrire');
      click(row('projet beta'));
      click(row('projet alpha'));
      const band = key => norm(byId('cg-stbl').querySelector(`tbody[data-cg-sgrp="${key}"] tr.cg-sw .cg-imp`).textContent);
      assertIncludes(band('projet beta'), 'Dans l\'import');
      assertIncludes(band('projet beta'), 'À régler dans l\'import');
      assertIncludes(band('projet beta'), '1 point reste à trancher avant « Écrire »');
      assertEqual(byId('cg-stbl').querySelector('tbody[data-cg-sgrp="projet beta"] tr.cg-sw .cg-impgo').getAttribute('data-cg-simport'), 'projet beta', 'bouton pour ouvrir le dossier dans l\'import');
      assertIncludes(band('projet alpha'), 'Prêt à écrire');
      assertIncludes(band('projet alpha'), '« Écrire » applique les changements à Grist');
      assertEqual(byId('cg-stbl').querySelector('tbody[data-cg-sgrp="projet alpha"] .cg-imp .cg-pill').className.includes('is-d'), true, 'vert quand il ne reste que « Écrire »');
      assertDeepEqual(pgRows().map(item => /\d à régler/.test(norm(item.textContent))), [false, true, true], 'FARE : aucun ; Programmation inconnue et SAT : un chacun');
      unloadPage();
    });

    it('un compteur « À régler dans l\'import » filtre les dossiers que la review garde à régler ; le triangle ouvre l\'import sur le dossier', async function () {
      await loadPage();
      toStructure();
      assertEqual(String(sCount('todo')), '2');
      click(sChip('todo'));
      assertDeepEqual(srows(), ['projet epsilon', 'projet beta'], 'les deux dossiers à régler, programmes ouverts d\'eux-mêmes');
      const page = window.ImportHistoriquePage, original = page.openOnDossier, calls = [];
      page.openOnDossier = (keys, options) => { calls.push([keys, options]); return Promise.resolve(true); };
      try {
        click(byId('cg-stbl').querySelector('[data-cg-srow="projet beta"] .cg-todo'));
        await wait(30);
        assertEqual(calls.length, 1, 'le triangle ouvre l\'import');
        assertDeepEqual(calls[0][0], ['projet beta'], 'sur ce dossier seul');
        assertEqual(calls[0][1].label, 'Projet Beta');
        assertEqual(calls[0][1].backLabel, 'Contrôle de gestion', 'avec un retour au contrôle de gestion');
        assertEqual(byId('cg-stbl').querySelector('tbody[data-cg-sgrp="projet beta"] tr.cg-sw'), null, 'sans déplier la ligne du projet');
      } finally { page.openOnDossier = original; unloadPage(); }
    });

    it('un correctif posé au brouillon retire le triangle : le dossier n\'est plus à régler dans l\'import', async function () {
      await loadPage();
      toStructureOpen();
      click(byId('cg-stbl').querySelector('[data-cg-srow="projet beta"]'));
      const fix = byId('cg-stbl').querySelector('tbody[data-cg-sgrp="projet beta"] [data-cg-fix]');
      assertTrue(!!fix, 'bouton « Mettre dans SAT »');
      click(fix);
      await waitFor(() => !byId('cg-stbl').querySelector('[data-cg-srow="projet beta"] .cg-todo'), 'triangle retiré');
      assertIncludes(norm(byId('cg-stbl').querySelector('tbody[data-cg-sgrp="projet beta"] .cg-imp').textContent), 'Prêt à écrire');
      assertEqual(String(sCount('todo')), '1');
      unloadPage();
    });

    it('programme écrit autrement : la ligne du programme porte « ≠ », la pastille « Écriture différente » et le bouton « Renommer » ; le clic renomme tout de suite dans Grist (lot annulable), la comparaison se recalcule, rien d\'autre n\'est écrit', async function () {
      const rows = ROWS().map(row => (row.Programme === 'FARE' ? Object.assign({}, row, { Programme: 'Fare' }) : row));
      await loadPage({ Import_Financements: rows });
      toStructure();
      const row = pgOf('Fare');
      assertTrue(!!row, 'le programme « Fare » de l\'export');
      assertEqual(norm(row.querySelector('.cg-mid').textContent), '≠', 'écart');
      assertIncludes(norm(row.querySelector('.cg-rc').textContent), 'Écriture différente');
      assertIncludes(row.querySelector('.cg-pill.is-w').getAttribute('title'), '« FARE » dans Grist, « Fare » dans UB Invest');
      const button = row.querySelector('button.cg-act');
      assertEqual(norm(button.textContent), 'Prendre UB Invest : Fare');
      assertEqual(row.getAttribute('aria-expanded'), 'false', 'le programme reste replié');
      assertIncludes(norm(pgOf('SAT').querySelector('.cg-rc').textContent), 'Autre programme', 'un « ≠ » dû à l\'écart d\'un projet le dit aussi sur la ligne du programme');
      assertIncludes(pgOf('SAT').querySelector('.cg-pill.is-w').getAttribute('title'), 'Projet Beta : « FARE » dans Grist');
      // Comme dans l'application : « project-created » relit les tables et les données d'import, puis le dit.
      window.addEventListener('project-created', window.SuiviApp.refreshAfterProjectSaved);
      const writes = window.__TEST_CALLS__.length;
      try {
        click(button);
        await waitFor(() => !!pgOf('Fare') && !pgOf('Fare').querySelector('.cg-pill.is-w'), 'comparaison recalculée après le renommage (plus de pastille « Écriture différente » sur le programme)', 6000);
      } finally { window.removeEventListener('project-created', window.SuiviApp.refreshAfterProjectSaved); }
      const dataWrites = window.__TEST_CALLS__.slice(writes).filter(call => /"(UpdateRecord|AddRecord)"/.test(JSON.stringify(call)) && !/Brouillon/.test(JSON.stringify(call)));
      const updates = dataWrites.filter(call => !/Import_Journal|Import_Lots/.test(JSON.stringify(call)));
      assertEqual(updates.length, 1, 'un seul changement écrit : le programme');
      assertDeepEqual([updates[0].table, updates[0].id, updates[0].fields], ['Programmes', 1, { Programme: 'Fare' }]);
      assertTrue(dataWrites.some(call => /Import_Journal/.test(JSON.stringify(call))) && dataWrites.some(call => call.table === 'Import_Lots'), 'le lot et son journal sont écrits : annulable');
      const after = pgOf('Fare');
      assertEqual(after.querySelector('button.cg-act'), null, 'plus de bouton');
      assertEqual(after.querySelector('.cg-pill.is-w'), null, 'plus de pastille d\'écart');
      assertEqual(window.ImportHistoriquePage.state.edits.has('rename-programme|1'), false, 'le renommage a quitté le brouillon : il est écrit');
      unloadPage();
    });

    it('un renommage déjà posé au brouillon (cellule Programme de l\'import) : le bouton « Appliquer maintenant : Fare » l\'écrit tout de suite, au lieu d\'attendre « Écrire »', async function () {
      const rows = ROWS().map(row => (row.Programme === 'FARE' ? Object.assign({}, row, { Programme: 'Fare' }) : row));
      await loadPage({ Import_Financements: rows });
      toStructure();
      const page = window.ImportHistoriquePage;
      await page.applyChoices('renommer FARE', stores => stores.edits.set('rename-programme|1', 'Fare') && true);
      CG().render(); // dans l'application, la ligne d'import prêtée le fait elle-même (onChange)
      await waitFor(() => { const row = pgOf('Fare'); return !!row && /Appliquer maintenant/.test(row.textContent); }, 'le bouton d\'application, sur la ligne du programme');
      const button = pgOf('Fare').querySelector('button.cg-act');
      assertEqual(norm(button.textContent), 'Appliquer maintenant : Fare');
      window.addEventListener('project-created', window.SuiviApp.refreshAfterProjectSaved);
      try {
        click(button);
        await waitFor(() => !!pgOf('Fare') && !pgOf('Fare').querySelector('.cg-pill.is-w'), 'comparaison recalculée (plus de pastille « Écriture différente » sur le programme)', 6000);
      } finally { window.removeEventListener('project-created', window.SuiviApp.refreshAfterProjectSaved); }
      assertEqual(pgOf('Fare').querySelector('button.cg-act'), null);
      unloadPage();
    });

    const srow = key => byId('cg-stbl').querySelector(`[data-cg-srow="${key}"]`);
    // Les tables du jeu d'essai de page : Alpha « Fare » (écriture), Beta (autre programme), Epsilon (inconnu), KIC (écriture à une espace près).
    const kicTables = extra => {
      const k = KIC();
      return Object.assign({
        Programmes: k.programmes, Projets: k.projets, Lignes_OPE: withAmounts().concat([Object.assign(lg(20, 'OPE-KIC'), { Montant_attribue: 1000, Attribue_2025: 100000, totalCPConsomme: 1000, Consomme_AE: 2000 })]),
        Import_Financements: k.rows.map(row => (row.Projet === 'Projet Alpha' ? Object.assign({}, row, { Programme: 'Fare' }) : row))
      }, extra || {});
    };

    it('« SPARK » (export) / « SPARK-Bordeaux » (Grist), dossiers retrouvés : la ligne du programme et le détail disent « Écriture différente » avec « Prendre UB Invest : … » et « Garder Grist : … » ; « Garder » retient la correspondance tout de suite (Noms_UB_Invest, lot annulable), rien d\'autre n\'est écrit', async function () {
      const rows = ROWS().map(row => (row.Programme === 'FARE' ? Object.assign({}, row, { Programme: 'SPARK' }) : row));
      await loadPage({ Import_Financements: rows, Programmes: [{ id: 1, Programme: 'SPARK-Bordeaux' }, { id: 2, Programme: 'SAT' }, { id: 3, Programme: 'ORPH' }] }, { schema: true });
      toStructure();
      const row = pgOf('SPARK');
      assertEqual(norm(row.querySelector('.cg-mid').textContent), '≠', 'écart');
      assertIncludes(norm(row.querySelector('.cg-rc').textContent), 'Écriture différente');
      assertFalse(/inconnu/i.test(norm(row.querySelector('.cg-rc').textContent)), 'jamais « inconnu » pour un programme aligné');
      assertDeepEqual(Array.from(row.querySelectorAll('button.cg-act')).map(button => norm(button.textContent)), ['Prendre UB Invest : SPARK', 'Garder Grist : SPARK-Bordeaux']);
      assertIncludes(row.querySelector('button.cg-act').getAttribute('title'), 'Écrit tout de suite', 'le titre dit vrai : écrit tout de suite, pas au brouillon');
      click(row);
      click(srow('projet alpha'));
      const band = byId('cg-stbl').querySelector('tbody[data-cg-sgrp="projet alpha"]');
      assertDeepEqual(Array.from(band.querySelectorAll('[data-cg-fix]')).map(button => norm(button.textContent)).slice(0, 2), ['Prendre UB Invest : SPARK', 'Garder Grist : SPARK-Bordeaux'], 'les mêmes boutons dans le détail');
      window.addEventListener('project-created', window.SuiviApp.refreshAfterProjectSaved);
      const writes = window.__TEST_CALLS__.length;
      try {
        click(Array.from(pgOf('SPARK').querySelectorAll('button.cg-act')).find(button => /Garder/.test(button.textContent)));
        await waitFor(() => !!pgOf('SPARK') && !pgOf('SPARK').querySelector('.cg-pill.is-w'), 'comparaison recalculée après la correspondance retenue (plus de pastille d\'écart sur le programme)', 6000);
      } finally { window.removeEventListener('project-created', window.SuiviApp.refreshAfterProjectSaved); }
      const all = window.__TEST_CALLS__.slice(writes).filter(call => /"(UpdateRecord|AddRecord)"/.test(JSON.stringify(call)) && !/Brouillon|Import_Journal|Import_Lots/.test(JSON.stringify(call)));
      assertTrue(all.some(call => call.table === '_grist_Tables_column'), 'la colonne « Noms UB Invest » est créée (sa description) avant d\'écrire');
      const calls = all.filter(call => call.table !== '_grist_Tables_column');
      assertEqual(calls.length, 1, 'un seul changement de données : la correspondance du programme ' + JSON.stringify(calls).slice(0, 600));
      assertDeepEqual([calls[0].table, calls[0].id, calls[0].fields], ['Programmes', 1, { Noms_UB_Invest: 'SPARK' }]);
      assertTrue(window.__TEST_CALLS__.slice(writes).some(call => /Import_Journal/.test(JSON.stringify(call))), 'le journal est écrit : annulable avec le lot');
      assertEqual(pgOf('SPARK').querySelector('button.cg-act'), null, 'plus de bouton');
      assertEqual(pgOf('SPARK').querySelector('.cg-pill.is-w'), null, 'plus de pastille d\'écart');
      assertEqual(window.ImportHistoriquePage.state.edits.has('alias|prog|spark'), false, 'la correspondance a quitté le brouillon : elle est écrite');
      unloadPage();
    });

    // 07/12/2026 (Antoine : « quand on fait une action, c'est ok qu'elle soit au brouillon et que je relise, mais ne me laisse pas dans une impasse : propose-moi « Écrire » directement, je relis et pouf ça part ») :
    // après chaque choix posé au brouillon, la fenêtre « Écrire dans Grist » de l'import s'ouvre ; « Retour » le laisse au brouillon, avec « Écrire maintenant » à côté du correctif.
    const writeModal = () => byId('cg-root').querySelector('#ih-write-modal');
    const modalOpen = () => { const modal = writeModal(); return !!modal && !modal.hidden; };
    const writeButtons = () => Array.from(byId('cg-root').querySelectorAll('button[data-cg-write]')).filter(button => norm(button.textContent) === 'Écrire maintenant'); // les correctifs réglés par « Écrire » sont aussi des boutons data-cg-write, qui disent leur geste
    const dataWritesNow = from => window.__TEST_CALLS__.slice(from).filter(call => /"(UpdateRecord|AddRecord|BulkUpdateRecord|RemoveRecord)"/.test(JSON.stringify(call)) && !/Brouillon|Import_Journal|Import_Lots|_grist_Tables_column/.test(JSON.stringify(call)));

    it('un choix posé au brouillon ouvre tout de suite la fenêtre « Écrire » (récap, case « J\'ai relu ») ; « Retour » le laisse au brouillon avec « Écrire maintenant » à côté ; valider écrit', async function () {
      const move = MOVE_INPUT();
      await loadPage({ Projets: move.projets, Lignes_OPE: move.lignes.map(line => Object.assign({ Montant_attribue: 1000, Attribue_2025: 100000, totalCPConsomme: 1000, Consomme_AE: 2000 }, line)), Import_Financements: move.rows }, { schema: true });
      toStructureOpen();
      click(byId('cg-stbl').querySelector('[data-cg-srow="projet gamma"]'));
      const from = window.__TEST_CALLS__.length;
      assertEqual(writeButtons().length, 0, 'rien n\'est posé : pas de « Écrire maintenant »');
      click(Array.from(byId('cg-stbl').querySelectorAll('tbody[data-cg-sgrp="projet gamma"] [data-cg-fix]')).find(button => /Déplacer OPE-OTHER ici/.test(button.textContent)));
      await waitFor(modalOpen, 'la fenêtre « Écrire » s\'ouvre toute seule après le choix', 8000);
      const modal = writeModal();
      assertIncludes(norm(modal.textContent), 'Écrire dans Grist');
      assertTrue(!!modal.querySelector('#ih-ack') && !!modal.querySelector('#ih-write'), 'la case « J\'ai relu » et le bouton d\'écriture sont là');
      assertEqual(modal.querySelector('#ih-write').disabled, true, 'le bouton attend la case « J\'ai relu »');
      assertEqual(dataWritesNow(from).length, 0, 'rien n\'est écrit avant la validation');
      // « Retour » : le choix reste au brouillon, le correctif le dit et propose « Écrire maintenant » (plus d'impasse).
      click(modal.querySelector('[data-ih-write-cancel]'));
      assertFalse(modalOpen(), 'la fenêtre est fermée');
      const band = byId('cg-stbl').querySelector('tbody[data-cg-sgrp="projet gamma"] tr.cg-sw');
      assertIncludes(norm(band.textContent), 'OPE-OTHER sera déplacée ici');
      assertEqual(writeButtons().length, 1, 'un « Écrire maintenant » à côté du correctif posé');
      assertEqual(norm(writeButtons()[0].textContent), 'Écrire maintenant');
      assertTrue(!!writeButtons()[0].closest('.cg-gap') && /OPE-OTHER/.test(writeButtons()[0].closest('.cg-gap').textContent), 'dans la ligne du correctif, face à son écart');
      assertEqual(dataWritesNow(from).length, 0, 'toujours rien d\'écrit');
      click(writeButtons()[0]);
      await waitFor(modalOpen, '« Écrire maintenant » rouvre la fenêtre', 8000);
      // Valider : la case, puis le bouton : ça part.
      const ack = writeModal().querySelector('#ih-ack'); ack.checked = true; ack.dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => !!writeModal().querySelector('#ih-write') && !writeModal().querySelector('#ih-write').disabled, 'la case relue active le bouton', 4000);
      click(writeModal().querySelector('#ih-write'));
      await waitFor(() => dataWritesNow(from).length > 0, 'l\'écriture part dans Grist', 8000);
      assertTrue(dataWritesNow(from).length > 0);
      unloadPage();
    });

    // Règle (08/12) : un correctif posé a TOUJOURS un chemin visible vers l'écriture : la fenêtre « Écrire », ou « Écrire maintenant » (le dossier s'écrira vraiment), ou, quand le dossier a encore un point à trancher
    // (« Écrire » ne l'écrirait pas), « À régler d'abord » qui dit lequel. Jamais un « Écrire maintenant » qui n'écrit rien (le cas d'Antoine, 08/12), jamais un correctif posé sans rien à cliquer ensuite.
    it('général : tout correctif qui se pose au brouillon (programme, OPE déplacée, OPE en trop, création) ouvre la fenêtre « Écrire », ou garde « Écrire maintenant » si le dossier s\'écrira, ou dit « À régler d\'abord » avec ce qui reste ; jamais un correctif posé sans chemin vers l\'écriture', async function () {
      const cases = [
        ['projet beta', /retirer OPE-BETA-X de ce projet/],
        ['projet beta', /OPE-BETA-X reste dans ce projet/],
        ['projet beta', /Prendre UB Invest : SAT/]
      ];
      for (const [key, label] of cases) {
        await loadPage({}, { schema: true });
        toStructureOpen();
        click(byId('cg-stbl').querySelector(`[data-cg-srow="${key}"]`));
        const button = Array.from(byId('cg-stbl').querySelectorAll(`tbody[data-cg-sgrp="${key}"] [data-cg-fix]`)).find(item => label.test(item.textContent));
        assertTrue(!!button, key + ' : bouton ' + label);
        click(button);
        const blockedOf = () => Array.from(byId('cg-stbl').querySelectorAll(`tbody[data-cg-sgrp="${key}"] [data-cg-blocked]`));
        await waitFor(() => modalOpen() || writeButtons().length > 0 || blockedOf().length > 0, key + ' ' + label + ' : la fenêtre « Écrire » s\'ouvre, « Écrire maintenant » est là, ou « À régler d\'abord » dit pourquoi', 8000);
        if (modalOpen()) click(writeModal().querySelector('[data-ih-write-cancel]'));
        const writable = writeButtons().length >= 1;
        assertTrue(writable || blockedOf().length >= 1, key + ' ' + label + ' : un chemin vers l\'écriture');
        if (writable) assertTrue(writeButtons().every(item => !!item.closest('.cg-gap')), 'dans la ligne de son correctif');
        else blockedOf().forEach(item => { assertTrue(norm(item.title).length > 20, 'ce qui reste à trancher est dit (au survol) : « ' + item.title + ' »'); assertTrue(!!item.closest('.cg-gap'), 'dans la ligne de son correctif'); });
        unloadPage();
      }
    });

    // Les écritures immédiates (renommer, garder, ajouter un programme, retirer un bailleur) : un seul changement de données, le lot et son journal pour annuler, la comparaison recalculée.
    const dataWrites = from => window.__TEST_CALLS__.slice(from).filter(call => /"(UpdateRecord|AddRecord)"/.test(JSON.stringify(call)) && !/Brouillon|Import_Journal|Import_Lots|_grist_Tables_column/.test(JSON.stringify(call)));
    async function clickAndWait(button, done, label) {
      window.addEventListener('project-created', window.SuiviApp.refreshAfterProjectSaved);
      try { click(button); await waitFor(done, label, 6000); } finally { window.removeEventListener('project-created', window.SuiviApp.refreshAfterProjectSaved); }
    }

    it('« Ajouter « Programmation inconnue » » crée le programme tout de suite : une ligne de Programmes, le journal et le lot pour annuler, la comparaison recalculée, rien d\'autre n\'est écrit', async function () {
      await loadPage({}, { schema: true });
      toStructure();
      const button = pgOf('Programmation inconnue').querySelector('button.cg-act');
      assertEqual(norm(button.textContent), 'Créer dans Grist : Programmation inconnue');
      assertEqual(pgOf('Programmation inconnue').querySelector('.cg-pill.is-w').textContent, 'Programme inconnu');
      const from = window.__TEST_CALLS__.length;
      try { await clickAndWait(button, () => !!pgOf('Programmation inconnue') && !pgOf('Programmation inconnue').querySelector('.cg-pill.is-w'), 'programme créé : plus « inconnu »'); }
      catch (err) { throw new Error(err.message + ' | bouton : ' + button.textContent + ' / ' + button.title + ' | ligne : ' + norm(pgOf('Programmation inconnue').textContent) + ' | écritures : ' + JSON.stringify(window.__TEST_CALLS__.slice(from)).slice(0, 500)); }
      const writes = dataWrites(from);
      assertEqual(writes.length, 1, 'un seul changement de données ' + JSON.stringify(writes).slice(0, 400));
      assertDeepEqual([writes[0].type, writes[0].table, writes[0].fields], ['AddRecord', 'Programmes', { Programme: 'Programmation inconnue' }]);
      assertTrue(window.__TEST_CALLS__.slice(from).some(call => /Import_Journal/.test(JSON.stringify(call))) && window.__TEST_CALLS__.slice(from).some(call => call.table === 'Import_Lots'), 'le lot et son journal sont écrits : annulable');
      assertEqual(pgOf('Programmation inconnue').querySelector('button.cg-act'), null, 'plus de bouton');
      unloadPage();
    });

    it('« Retirer IdEx » retire le bailleur en trop de la ligne OPE tout de suite : la colonne Bailleur de cette seule ligne (valeur d\'avant au journal), la comparaison recalculée', async function () {
      await loadPage({}, { schema: true });
      toStructureOpen();
      click(srow('projet beta'));
      const band = () => byId('cg-stbl').querySelector('tbody[data-cg-sgrp="projet beta"]');
      const button = Array.from(band().querySelectorAll('[data-cg-fix]')).find(item => /retirer IdEx/.test(item.textContent));
      assertTrue(!!button, 'le bouton « Retirer IdEx » est dans la bande de Projet Beta');
      const from = window.__TEST_CALLS__.length;
      await clickAndWait(button, () => dataWrites(from).length >= 1 && !Array.from(band().querySelectorAll('[data-cg-fix]')).some(item => /Retir(er IdEx|ait)/.test(item.textContent)), 'bailleur retiré');
      const writes = dataWrites(from);
      assertEqual(writes.length, 1, 'un seul changement de données ' + JSON.stringify(writes).slice(0, 400));
      assertDeepEqual([writes[0].type, writes[0].table, writes[0].id, writes[0].fields], ['UpdateRecord', 'Lignes_OPE', 2, { Bailleur: ['L', 1] }]);
      const journal = window.__TEST_CALLS__.slice(from).filter(call => /Import_Journal/.test(JSON.stringify(call)));
      assertTrue(journal.some(call => /Avant/.test(JSON.stringify(call)) && /\[\\"L\\",1,2\]/.test(JSON.stringify(call))), 'la valeur d\'avant (InnovationS, IdEx) est au journal');
      unloadPage();
    });

    it('un même écart de programme se dit pareil aux trois endroits : même pastille orange sur la ligne du programme et sur la ligne du projet, même phrase dans la bande, même bouton « Renommer en … »', async function () {
      await loadPage(kicTables());
      toStructureOpen();
      const kinds = [['Projet Alpha', 'Écriture différente'], ['Projet KIC', 'Écriture différente'], ['Projet Beta', 'Autre programme'], ['Projet Epsilon', 'Programme inconnu']];
      const sgrp = key => byId('cg-stbl').querySelector(`tbody[data-cg-sgrp="${key}"]`);
      const programmeRowOf = key => { const group = sgrp(key); let row = group.previousElementSibling; while (row && !row.classList.contains('cg-pg')) row = row.previousElementSibling; return row.querySelector('tr.cg-prog'); };
      const pillsOf = el => Array.from(el.querySelectorAll('.cg-pill.is-w')).map(item => norm(item.textContent));
      const keys = { 'Projet Alpha': 'projet alpha', 'Projet KIC': 'projet kic', 'Projet Beta': 'projet beta', 'Projet Epsilon': 'projet epsilon' };
      kinds.forEach(([name, pill]) => {
        const key = keys[name], row = srow(key);
        assertTrue(!!row, `${name} : sa ligne`);
        assertTrue(pillsOf(row).includes(pill), `${name} : « ${pill} » sur la ligne du projet (${pillsOf(row).join(' | ')})`);
        assertTrue(pillsOf(programmeRowOf(key)).includes(pill), `${name} : le même « ${pill} » sur la ligne du programme (${pillsOf(programmeRowOf(key)).join(' | ')})`);
        assertEqual(row.querySelector('.cg-pill.is-w').className, programmeRowOf(key).querySelector('.cg-pill.is-w').className, `${name} : la même couleur`);
      });
      // La bande dit la même chose avec les mêmes mots, et le bouton est le même qu'à la ligne du programme.
      ['projet kic', 'projet alpha'].forEach(key => { if (!srow(key).getAttribute('aria-expanded') || srow(key).getAttribute('aria-expanded') === 'false') click(srow(key)); });
      const bandOf = key => norm(sgrp(key).querySelector('tr.cg-sw .cg-gaps').textContent);
      assertIncludes(bandOf('projet kic'), 'Nom du programme : « KIC RawMaterials » dans Grist, « KIC Raw Materials » dans UB Invest. Projet bien rattaché.');
      assertIncludes(bandOf('projet alpha'), 'Nom du programme : « FARE » dans Grist, « Fare » dans UB Invest.');
      const bandButton = key => norm(sgrp(key).querySelector('tr.cg-sw [data-cg-fix]').textContent);
      assertEqual(bandButton('projet kic'), 'Prendre UB Invest : KIC Raw Materials');
      assertEqual(norm(programmeRowOf('projet kic').querySelector('button.cg-act').textContent), bandButton('projet kic'), 'même bouton sur la ligne du programme et dans la bande');
      assertEqual(norm(programmeRowOf('projet alpha').querySelector('button.cg-act').textContent), 'Prendre UB Invest : Fare');
      assertEqual(srow('projet kic').querySelector('.cg-pill.is-w').textContent.trim(), 'Écriture différente');
      unloadPage();
    });

    // Les autres tests de cette suite n'ont aucun CSS : celui-ci injecte le CSS RÉEL et mesure (un test sans CSS ne mesurerait rien).
    // `font` : une police forcée sur toute la page (la CI n'a pas Inter et replie sur DejaVu Sans, bien plus large : le test passait en local, pas sur la CI, 07/12/2026).
    async function withLayout1100(fn, font) {
      const styles = [];
      for (const href of ['../style.css', '../css/dashboard.css', '../css/controle-gestion.css', '../css/import-historique.css', '../css/import-rattachements.css', '../css/import-sens-inverse.css']) {
        const style = document.createElement('style');
        style.textContent = await (await fetch(href, { cache: 'no-store' })).text();
        document.head.appendChild(style); styles.push(style);
      }
      if (font) {
        const style = document.createElement('style');
        style.textContent = `#app-dom, #app-dom * { font-family: ${font} !important; }`;
        document.head.appendChild(style); styles.push(style);
      }
      const host = document.getElementById('app-dom'), before = host.getAttribute('style');
      host.style.cssText = 'display:block;position:absolute;left:0;top:0;width:1100px';
      try { await fn(); } finally {
        if (before == null) host.removeAttribute('style'); else host.setAttribute('style', before);
        styles.forEach(style => style.remove());
      }
    }
    // Ce qui déborde : une cellule dont le contenu dépasse la largeur, un texte coupé (points de suspension compris), un tableau plus large que son cadre.
    const overflowing = label => {
      const out = [], frame = byId('cg-stbl'), table = frame.querySelector('table.cg-split');
      table.querySelectorAll(':scope > tbody > tr > td, :scope > tbody > tr > th, :scope > thead th').forEach(cell => {
        if (cell.scrollWidth > cell.clientWidth + 1) out.push(`${label} · cellule coupée (${cell.scrollWidth} > ${cell.clientWidth}) : ${norm(cell.textContent).slice(0, 60)}`);
      });
      // Un nom (acronyme, titre) affiché dans une référence cliquable peut passer à la ligne ou être limité en hauteur (clic = le nom entier), jamais être coupé en LARGEUR : un dernier caractère perdu se lit comme un autre nom.
      table.querySelectorAll('.cg-ref').forEach(el => {
        if (el.scrollWidth > el.clientWidth + 1) out.push(`${label} · nom coupé en largeur (${el.scrollWidth} > ${el.clientWidth}) : ${norm(el.textContent).slice(0, 60)}`);
      });
      table.querySelectorAll('.cg-act, .cg-pill, .cg-fdone, .cg-flabel, .cg-pgn').forEach(el => {
        if (el.scrollWidth > el.clientWidth + 1) out.push(`${label} · texte coupé (${el.scrollWidth} > ${el.clientWidth}) : ${norm(el.textContent).slice(0, 60)}`);
      });
      if (table.getBoundingClientRect().width > frame.clientWidth + 1) out.push(`${label} · le tableau dépasse son cadre`);
      return out;
    };

    // 08/12/2026 (Antoine, variante A) : « remplacer les trois grosses cartes par des filtres » : la vue Structure a le MÊME bouton « Anomalies » que la vue Montants dans la barre existante (aucune ligne de plus),
    // son panneau à cases (les sept anomalies en deux groupes + le bilan en gris), et les anomalies choisies en puces retirables dans la légende du tableau.
    describe('vue Structure : le bouton « Anomalies » remplace les trois grosses cartes', function () {
      const S_UB = fallback => { const m = /sur (\d+)/.exec(norm(byId('cg-ssum').textContent)); return m ? m[1] : String(fallback); };
      const nodesShown = () => Array.from(byId('cg-stbl').querySelectorAll('tr.cg-main[data-cg-srow]')).length;
      it('plus de cartes (Projets / Financements / Seulement dans le Dashboard) : un bouton dans la barre dit combien de dossiers portent une anomalie ; le panneau range les sept anomalies en deux groupes avec leur nombre, puis le bilan', async function () {
        await loadPage();
        toStructureOpen();
        assertEqual(byId('cg-root').querySelectorAll('.cg-card, .cg-fam, [data-cg-sfilter], #cg-scards').length, 0, 'aucune grosse carte, aucune puce de carte');
        const btn = byId('cg-abtn'), top = byId('cg-top');
        assertTrue(!!btn && top.contains(btn) && !!top.querySelector('.filter-search') && !!top.querySelector('[data-subnav-fin]'), 'dans la barre, avec le financeur et la recherche');
        assertEqual(byId('cg-apop'), null, 'fermé par défaut');
        const flagged = Number(norm(btn.textContent).replace(/\D+/g, ''));
        assertTrue(flagged > 0 && flagged <= nodesShown(), 'le nombre du bouton compte des dossiers, chacun une fois : ' + norm(btn.textContent));
        click(btn);
        const pop = byId('cg-apop');
        assertDeepEqual(Array.from(pop.querySelectorAll('.cg-ap-h')).map(h => norm(h.textContent)), ['Projets', 'Financements']);
        assertDeepEqual(Array.from(pop.querySelectorAll('[data-cg-afilter]')).map(el => el.getAttribute('data-cg-afilter')), ['missing', 'confirm', 'programme', 'valeurs', 'todo', 'finMissing', 'finExtra']);
        assertEqual(sCount('missing'), 1); assertEqual(sCount('finMissing'), 2); assertEqual(sCount('finExtra'), 1);
        assertTrue(!!pop.querySelector('.cg-apn .cg-legend') && /Correctifs/.test(norm(pop.querySelector('.cg-apn').textContent)), 'le bilan (dossiers retrouvés, prêts à écrire, correctifs) est sous les cases, en gris');
        assertIncludes(norm(pop.querySelector('.cg-apf').textContent), `Voir ${nodesShown()} dossiers`);
        unloadPage();
      });

      it('cocher une anomalie filtre les dossiers et pose une puce bleue dans la légende ; la croix de la puce, « Tout effacer », « Tout afficher », Échap et un clic ailleurs rétablissent ou ferment', async function () {
        await loadPage();
        toStructureOpen();
        const all = nodesShown();
        click(sChip('missing'));
        assertEqual(nodesShown(), 1, 'un dossier absent du Dashboard');
        assertEqual(sChip('missing').getAttribute('aria-checked'), 'true');
        assertTrue(!!byId('cg-apop'), 'le panneau reste ouvert pour cocher la suivante');
        assertEqual(norm(byId('cg-abtn').textContent), 'Anomalies 1', 'une anomalie choisie : le bouton le dit');
        assertEqual(norm(byId('cg-ssum').textContent), `1 projet sur ${all}Projets absents de Grist×`.replace(`sur ${all}`, `sur ${S_UB(all)}`), 'la légende : combien sur combien, puis la puce');
        const tag = byId('cg-ssum').querySelector('.cg-tag');
        assertTrue(!!tag && /Projets absents de Grist/.test(tag.textContent), 'la puce nomme l\'anomalie');
        click(tag.querySelector('[data-cg-aun]'));
        assertEqual(nodesShown(), all, 'la croix de la puce retire le filtre');
        assertEqual(byId('cg-ssum').querySelector('.cg-tag'), null);
        click(sChip('missing')); click(sChip('todo'));
        assertTrue(nodesShown() >= 1, 'deux anomalies : un dossier reste s\'il porte l\'une des deux');
        click(byId('cg-apop').querySelector('[data-cg-aclear]'));
        assertEqual(nodesShown(), all, '« Tout effacer » rétablit');
        click(sChip('missing'));
        click(byId('cg-sreset'));
        assertEqual(nodesShown(), all, '« Tout afficher » (légende) rétablit aussi');
        click(sChip('missing'));
        byId('cg-root').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        assertEqual(byId('cg-apop'), null, 'Échap ferme le panneau');
        assertEqual(nodesShown(), 1, 'et garde le filtre');
        click(byId('cg-abtn'));
        click(byId('cg-stbl').querySelector('tr.cg-prog'));
        assertEqual(byId('cg-apop'), null, 'un clic ailleurs ferme le panneau');
        unloadPage();
      });

      it('les anomalies choisies sont retenues d\'une visite à l\'autre de la vue (Montants puis Structure) et chaque vue garde les siennes', async function () {
        await loadPage();
        toStructureOpen();
        click(sChip('finMissing'));
        click(byId('cg-root').querySelector('[data-cg-view="montants"]'));
        assertEqual(byId('cg-apop'), null, 'le panneau se referme au changement de vue');
        assertEqual(byId('cg-top').querySelector('.cg-ab').classList.contains('is-sel'), false, 'Montants n\'hérite pas des filtres de Structure');
        toStructureOpen();
        assertEqual(norm(byId('cg-abtn').textContent), 'Anomalies 1', 'Structure a gardé son filtre');
        unloadPage();
      });

      [['police de la machine', null], ['police large (repli de la CI)', '"DejaVu Sans", Verdana, sans-serif']].forEach(([fontName, font]) => it(`${fontName} : le panneau « Anomalies » de la vue Structure se pose par-dessus la page (la barre ne grandit pas), dans les 1100 px, sans rien qui déborde (la barre sur une ligne : suite-subnav)`, async function () {
        await withLayout1100(async () => {
          await loadPage(stressTables());
          toStructureOpen();
          const barHeight = () => byId('cg-top').getBoundingClientRect().height, structureBar = barHeight();
          click(byId('cg-abtn'));
          const pop = byId('cg-apop'), box = pop.getBoundingClientRect();
          assertTrue(box.left >= 0 && box.right <= 1100, `le panneau tient dans la page (${Math.round(box.left)}–${Math.round(box.right)})`);
          assertEqual(Math.round(barHeight()), Math.round(structureBar), 'ouvrir le panneau ne grandit pas la barre (il se pose par-dessus)');
          const overflow = Array.from(pop.querySelectorAll('.cg-ao, .cg-apn span')).filter(el => el.scrollWidth > el.clientWidth + 1).map(el => norm(el.textContent).slice(0, 50));
          assertDeepEqual(overflow, [], 'rien ne déborde dans le panneau');
          unloadPage();
        }, font);
      }));
    });

    // Antoine, 08/12/2026 (« Chef de projet Alumni », filtre InnovationS) : « je sais même pas pourquoi ça m'affiche la ligne IdEx et ça prend en compte son montant » : la ligne OPE-2024-0116 (IdEx, 102 410 €) apparaissait
    // sous InnovationS et son montant entrait dans le total d'UB Invest du projet (138 600 au lieu de 36 190). Règle générale : sous un financeur, une ligne d'un autre financeur n'est ni affichée ni comptée, des deux côtés.
    describe('le filtre Financeur vaut ligne par ligne (vue Structure)', function () {
      const alumni = () => ({
        Projets: PROJETS().concat([
          proj(40, 'Chef de projet Alumni', { Ligne_OPE: ['L', 41, 42], c2024_M10_Fonctionnement_2: 47000 }),
          proj(41, 'Autre projet partageant OPE-2024-0116', { Ligne_OPE: ['L', 41], c2024_M10_Fonctionnement: 133000 })
        ]),
        Lignes_OPE: withAmounts().concat([lg(41, 'OPE-2024-0116', { Bailleur: ['L', 2], Montant_attribue: 133000 }), lg(42, 'OPE-2024-0021', { Bailleur: ['L', 1], Montant_attribue: 47000 })]),
        Import_Financements: ROWS().concat([
          exp(80, 'Chef de projet Alumni', 'OPE-2024-0116', 'IdEx', { Montant_attribue: 133000, Ligne_budgetaire: 'IDEX · 101 SG / 1011 FIPVU / 7100 IdEx' }),
          exp(81, 'Chef de projet Alumni', 'OPE-2024-0021', 'InnovationS', { Montant_attribue: 47000, Ligne_budgetaire: 'InnovationS · 101 SG / 1028R DIPE' })
        ])
      });
      const amountOf = cell => Number(norm(cell ? cell.textContent : '').replace(/[^\d]/g, '') || 0);
      const ubOf = row => amountOf(Array.from(row.querySelectorAll('td.is-r.cg-rc')).pop());
      const dossier = key => byId('cg-stbl').querySelector(`tbody[data-cg-sgrp="${key}"]`);
      const openOf = key => { const group = dossier(key); const row = group.querySelector('tr.cg-main'); if (row.getAttribute('aria-expanded') !== 'true') click(row); return dossier(key); };

      it('sous InnovationS : la ligne IdEx (OPE-2024-0116, 102 410 €) n\'est ni affichée ni comptée, le projet garde 36 190 € des deux côtés, sans « Montant différent »', async function () {
        await loadPage(alumni(), { fin: 'inn' });
        toStructureOpen();
        const group = openOf('chef de projet alumni');
        assertTrue(!/OPE-2024-0116/.test(group.textContent), 'la ligne IdEx n\'apparaît nulle part dans le dossier : ' + norm(group.textContent).slice(0, 200));
        assertTrue(/OPE-2024-0021/.test(group.textContent), 'garde-fou : la ligne InnovationS est là');
        assertEqual(ubOf(group.querySelector('tr.cg-main')), 47000, 'total UB Invest du projet : 47 000, jamais 180 000');
        assertTrue(!/Montant différent/.test(group.textContent), 'pas d\'écart de montant fabriqué par la ligne IdEx');
        unloadPage();
      });
      it('sous IdEx : seule la ligne IdEx est là (102 410 €) ; avec « Les deux » : les deux lignes (138 600 €)', async function () {
        await loadPage(alumni(), { fin: 'idex' });
        toStructureOpen();
        let group = openOf('chef de projet alumni');
        assertTrue(/OPE-2024-0116/.test(group.textContent) && !/OPE-2024-0021/.test(group.textContent), 'sous IdEx : OPE-2024-0116 seule');
        assertEqual(ubOf(group.querySelector('tr.cg-main')), 133000);
        unloadPage();
        await loadPage(alumni(), { fin: 'both' });
        toStructureOpen();
        group = openOf('chef de projet alumni');
        assertTrue(/OPE-2024-0116/.test(group.textContent) && /OPE-2024-0021/.test(group.textContent), 'avec les deux : les deux lignes');
        assertEqual(ubOf(group.querySelector('tr.cg-main')), 180000);
        unloadPage();
      });
      it('une OPE cofinancée (InnovationS 770 + IdEx 500, Grist porte 1 155) : sous InnovationS une seule ligne et 770 compté, sans faux écart de montant ; avec les deux, 1 155 sans écart', async function () {
        await loadPage(undefined, { fin: 'inn' });
        toStructureOpen();
        let group = openOf('projet alpha');
        assertTrue(!Array.from(group.querySelectorAll('td.cg-rc')).some(cell => /IdEx/i.test(cell.textContent)), 'sous InnovationS : aucune cellule IdEx dans le dossier');
        assertTrue(!/Montant différent/.test(group.textContent), 'sous InnovationS : pas de faux écart (Grist porte le total de l\'OPE, 1 500)');
        unloadPage();
        await loadPage(undefined, { fin: 'both' });
        toStructureOpen();
        group = openOf('projet alpha');
        assertTrue(Array.from(group.querySelectorAll('td.cg-rc')).some(cell => /IdEx/i.test(cell.textContent)), 'avec les deux : la ligne IdEx est là');
        assertTrue(!/Montant différent/.test(group.textContent), 'avec les deux : 1 000 + 500 = 1 500, aucun écart');
        unloadPage();
      });
      // Balayage : chaque jeu d'essai, chaque financeur : aucune cellule d'un autre financeur, et la somme UB Invest d'un projet est la somme de ses lignes affichées.
      [['jeu de base', () => undefined], ['jeu de stress', stressTables], ['cas « Chef de projet Alumni »', alumni]].forEach(([name, make]) => ['inn', 'idex', 'both'].forEach(fin => it(`balayage « ${name} », financeur ${fin} : aucune ligne d'un autre financeur, et chaque total de projet = la somme de ses lignes affichées`, async function () {
        await loadPage(make(), { fin });
        toStructureOpen();
        Array.from(byId('cg-stbl').querySelectorAll('tr.cg-main')).forEach(row => click(row));
        const other = fin === 'inn' ? /idex/i : (fin === 'idex' ? /innovations/i : null);
        let checked = 0;
        Array.from(byId('cg-stbl').querySelectorAll('tbody.cg-st')).forEach(group => {
          const main = group.querySelector('tr.cg-main');
          const details = Array.from(group.querySelectorAll('tr.cg-sd:not(.cg-sw)')).filter(row => row.querySelector('td.is-r.cg-rc'));
          if (other) details.forEach(row => { const finCell = row.querySelectorAll('td.cg-rc')[1]; assertTrue(!finCell || !other.test(finCell.textContent.split('·')[0]), `${name} · ${fin} : une ligne d'un autre financeur est affichée (${norm(row.textContent).slice(0, 120)})`); });
          if (!details.length || /sans N° OPE/.test(main.textContent)) return;
          const sum = details.reduce((total, row) => total + ubOf(row), 0);
          assertEqual(ubOf(main), sum, `${name} · ${fin} · ${main.getAttribute('data-cg-srow')} : total UB Invest du projet = somme de ses lignes affichées`);
          checked += 1;
        });
        assertTrue(checked >= 1, 'garde-fou : des projets ont été vérifiés (' + checked + ')');
        unloadPage();
      })));
    });

    // Antoine, 08/12/2026 (capture « Boosters ») : « on a perdu le triangle à l'échelle d'un programme pour dire qu'il y a des soucis en dessous » : un programme dont les deux projets ont « Acronyme différent » montrait un ✓ vert.
    // Règle générale : l'indicateur d'un programme est au moins aussi grave que celui de son pire projet, sur tous les jeux d'essai (✓ · rien ; ≠ ? orange ; ✕ manque).
    describe('un programme n\'est jamais plus rassurant que son pire projet (vue Structure)', function () {
      const rankOf = glyph => (glyph.classList.contains('is-bad') ? 2 : (glyph.classList.contains('is-warn') ? 1 : 0));
      const verify = label => {
        const programmes = pgRows();
        assertTrue(programmes.length >= 2, 'garde-fou : plusieurs programmes à l\'écran (' + label + ')');
        let withGap = 0;
        programmes.forEach(row => {
          const kids = programmeKids(row).map(group => group.querySelector('tr.cg-main td.cg-mid .cg-gl')).filter(Boolean);
          const worst = kids.reduce((rank, glyph) => Math.max(rank, rankOf(glyph)), 0);
          const own = rankOf(row.querySelector('.cg-mid .cg-gl'));
          assertTrue(own >= worst, `${label} · programme « ${row.getAttribute('data-cg-spg')} » : indicateur ${own} moins grave que son pire projet (${worst}) — un ✓ vert ne se pose jamais sur un programme qui a un écart dessous`);
          if (worst > 0) { withGap += 1; assertTrue(/écart|régler/i.test(row.querySelector('.cg-mid .cg-gl').title), `${label} · « ${row.getAttribute('data-cg-spg')} » : le survol dit qu'il y a un écart dessous (« ${row.querySelector('.cg-mid .cg-gl').title} »)`); }
        });
        return withGap;
      };
      it('les deux projets d\'un programme ont « Acronyme différent » (cas « Boosters ») : le programme porte l\'indicateur orange, jamais le ✓', async function () {
        await loadPage({ Projets: PROJETS().map(project => Object.assign({}, project, { Acronyme: `${project.Acronyme} (autre nom)` })) });
        toStructureOpen();
        assertTrue(verify('acronymes différents') >= 1, 'garde-fou : au moins un programme a un projet avec écart');
        assertTrue(!!byId('cg-stbl').querySelector('.cg-pill.is-w'), 'garde-fou : les projets disent « Acronyme différent »');
        unloadPage();
      });
      it('sur tous les jeux d\'essai de la page (jeu de stress, import vide d\'écarts) : un parent n\'est jamais plus rassurant que son pire enfant', async function () {
        await loadPage(stressTables());
        toStructureOpen();
        verify('jeu de stress');
        unloadPage();
        await loadPage();
        toStructureOpen();
        verify('jeu de base');
        unloadPage();
      });
    });

    // 08/12/2026 (Antoine : « il a quoi comme jeu de test ton harnais ? les fixtures n'avaient pas une OPE partagée par 11 projets, ni de noms longs, ni d'acronymes coupés ») : le jeu commun `stressTables()`
    // passe à l'écran, à 1100 px, avec la police de la machine PUIS la police large de la CI. Chaque règle est générale (toute OPE partagée, tout nom long), pas seulement le cas signalé.
    describe('jeu commun « Antoine 08/12 » : OPE partagée par 11 projets, noms de 120 caractères, acronymes coupés ou de 50+ caractères', function () {
      const TOTAL = /72\D?382/;
      const openAll = () => { toStructureOpen(); Array.from(byId('cg-stbl').querySelectorAll('tr.cg-main')).forEach(row => click(row)); };
      const withoutPopovers = root => { const copy = root.cloneNode(true); copy.querySelectorAll('.cg-shp').forEach(el => el.remove()); return norm(copy.textContent); };
      const FONTS = [['police de la machine', null], ['police large (repli de la CI)', '"DejaVu Sans", Verdana, sans-serif']];

      FONTS.forEach(([fontName, font]) => it(`${fontName} : le cas d'Antoine se lit — 8 000 contre 8 000 sur le projet et sur l'OPE, « Partagée ×11 », jamais 55 734 sur une ligne, aucun débordement`, async function () {
        await withLayout1100(async () => {
          await loadPage(stressTables());
          openAll();
          const group = byId('cg-stbl').querySelector('tbody[data-cg-sgrp="fab lab coh bit"]');
          assertTrue(!!group, 'garde-fou : le dossier « Fab Lab Coh@bit » est affiché');
          const project = group.querySelector('tr.cg-main'), opeRows = Array.from(group.querySelectorAll('tr.cg-sd:not(.cg-sw)'));
          assertEqual(norm(project.querySelector('td.is-r.cg-lc').textContent), '8 000', 'projet, côté Grist : la part du projet');
          assertEqual(norm(project.querySelectorAll('td.is-r.cg-rc')[1].textContent), '8 000', 'projet, côté UB Invest : 4 000 + 4 000');
          assertEqual(opeRows.length, 2, 'l\'OPE a ses deux lignes d\'export');
          assertEqual(norm(opeRows[0].querySelector('td.is-r.cg-lc').textContent), '8 000', 'OPE, côté Grist : la part du projet, pas 55 734');
          const pill = group.querySelector('button[data-cg-shared]');
          assertTrue(!!pill && /Partagée ×11/.test(norm(pill.textContent)), 'la pastille dit « Partagée ×11 » : ' + (pill && pill.textContent));
          assertDeepEqual(opeRows.map(row => TOTAL.test(withoutPopovers(row))), [false, false], 'aucune ligne d\'OPE ne montre le total de l\'OPE (hors fenêtre « Partagée »)');
          assertTrue(!TOTAL.test(withoutPopovers(project)), 'la ligne du projet non plus');
          // Nulle part sur la page (hors fenêtre « Partagée ») : ni dans le tableau, ni dans « Seulement dans le Dashboard », ni dans les cartes.
          assertTrue(!TOTAL.test(withoutPopovers(byId('cg-root'))), '55 734 n\'apparaît ailleurs que dans la fenêtre « Partagée ×11 »');
          const problems = overflowing('jeu commun, tout déplié');
          click(pill);
          const popover = group.querySelector('.cg-shp:not([hidden])');
          assertTrue(!!popover, 'la fenêtre s\'ouvre au clic');
          const lines = Array.from(popover.querySelectorAll('.cg-shp-b ul:first-of-type li'));
          assertEqual(lines.length, 11, 'les 11 projets, chacun avec sa part');
          assertDeepEqual(lines.slice(0, 3).map(li => norm(li.querySelector('.is-r').textContent)), ['8 000', '6 000', '6 000'], 'la part de chaque projet, sur UNE ligne (jamais « 6 / 000 »)');
          lines.forEach(li => { const range = document.createRange(); range.selectNodeContents(li.querySelector('.is-r')); assertEqual(range.getClientRects().length, 1, 'une part tient sur une ligne : ' + norm(li.textContent).slice(0, 50)); });
          assertIncludes(norm(popover.querySelector('.cg-shp-t').textContent), '55 734', 'le total de l\'OPE n\'est dit que dans la fenêtre, en gris');
          assertTrue(popover.getBoundingClientRect().right <= 1100 && popover.getBoundingClientRect().left >= 0, 'la fenêtre reste dans les 1100 px');
          assertTrue(popover.getBoundingClientRect().height < 330, 'hauteur bornée, la liste défile (' + Math.round(popover.getBoundingClientRect().height) + ' px)');
          // Relecture indépendante du 08/12 : une liste qui défile doit le montrer (la 6e ligne coupée net se lisait comme la fin de la liste) et la pastille qui l'ouvre doit se reconnaître comme cliquable.
          const body = popover.querySelector('.cg-shp-b');
          assertTrue(body.scrollHeight > body.clientHeight + 1, 'garde-fou : la liste des 11 projets dépasse sa hauteur et défile');
          assertIncludes(getComputedStyle(body).backgroundImage, 'gradient', 'une liste qui défile porte un indice visible (ombres haut / bas)');
          assertIncludes(norm(popover.querySelector('.cg-shp-b h5').textContent), '(11)', 'le nombre de projets est dit en tête de liste');
          assertEqual(getComputedStyle(pill).textDecorationLine, 'underline', 'la pastille « Partagée ×N » est soulignée : elle s\'ouvre');
          assertDeepEqual(problems, [], 'rien ne déborde');
          unloadPage();
        }, font);
      }));

      FONTS.forEach(([fontName, font]) => it(`${fontName} : aucune ligne ne grandit sans borne — OPE ≤ 70 px, projet à nom de 120+ caractères ≤ 3 lignes, pas de vide entre les deux lignes d'UB Invest`, async function () {
        await withLayout1100(async () => {
          await loadPage(stressTables());
          openAll();
          const tall = [];
          byId('cg-stbl').querySelectorAll('tr.cg-sd:not(.cg-sw)').forEach(row => { const h = row.getBoundingClientRect().height; if (h > 70) tall.push(`OPE ${norm(row.textContent).slice(0, 40)} : ${Math.round(h)} px`); });
          byId('cg-stbl').querySelectorAll('tr.cg-main').forEach(row => { const h = row.getBoundingClientRect().height; if (h > 80) tall.push(`projet ${norm(row.textContent).slice(0, 40)} : ${Math.round(h)} px`); });
          assertDeepEqual(tall, [], 'aucune ligne de projet ni d\'OPE ne dépasse sa borne');
          const rows = Array.from(byId('cg-stbl').querySelectorAll('tbody[data-cg-sgrp="fab lab coh bit"] tr.cg-sd:not(.cg-sw)'));
          const gap = rows[1].getBoundingClientRect().top - rows[0].getBoundingClientRect().top;
          assertTrue(gap > 20 && gap < 50, 'les deux lignes d\'UB Invest se suivent (' + Math.round(gap) + ' px, plus de grand vide)');
          // Le nom long est raccourci par la mise en page mais dit en entier au survol ; l'OPE de 11 projets ne liste aucun projet dans sa cellule.
          const long = byId('cg-stbl').querySelector('tr.cg-main[data-cg-srow^="2025 institut evering"]');
          assertTrue(!!long, 'garde-fou : le dossier au nom de 120 caractères est affiché');
          assertIncludes(long.querySelector('td.cg-rc .cg-ref').getAttribute('title'), 'doctorantes et doctorants du site bordelais', 'le titre complet est au survol');
          const cell = byId('cg-stbl').querySelector('tbody[data-cg-sgrp="fab lab coh bit"] tr.cg-sd:not(.cg-sw) td.cg-proj.cg-lc');
          assertEqual(cell.querySelectorAll('.cg-ref').length, 1, 'la cellule de l\'OPE ne cite que l\'OPE : aucun des 10 autres projets');
          unloadPage();
        }, font);
      }));

      // Relecture indépendante n°2 (08/12) : l'acronyme de 56 caractères sans espace était entier côté Grist (colonne large) mais finissait par « … » côté UB Invest (colonne étroite, 140 px de vide à sa droite).
      // Règle : un nom qui tient en 3 lignes dans UNE colonne tient en 3 lignes dans l'autre ; seuls les noms de plus de 3 lignes (120 caractères et plus) sont raccourcis, et dits en entier au survol.
      // Mesuré avec la vraie police du widget (Manrope, hébergée dans le dépôt) : une police de repli plus large raccourcirait les deux côtés et masquerait l'écart.
      it('police du widget (Manrope) : un acronyme de 56 caractères sans espace s\'affiche en entier des deux côtés (jamais coupé par « … »)', async function () {
        const fontStyle = document.createElement('style');
        fontStyle.textContent = await (await fetch('../css/fonts.css', { cache: 'no-store' })).text();
        document.head.appendChild(fontStyle);
        try {
          await Promise.all([500, 600, 700, 800].map(weight => document.fonts.load(`${weight} 13px Manrope`)));
          await document.fonts.ready;
          assertTrue(document.fonts.check('700 13px Manrope'), 'garde-fou : la police Manrope est chargée, sinon la mesure serait faussée');
          await withLayout1100(async () => {
            byId('app-dom').style.width = '1050px';   // la vraie largeur du tableau dans un widget de 1100 px (la page a 25 px de marge de chaque côté) : 50 px de moins que le conteneur de test
            await loadPage(stressTables());
            openAll();
            const row = byId('cg-stbl').querySelector('tr.cg-main[data-cg-srow^="accompagnement regional"]');
            assertTrue(!!row, 'garde-fou : le dossier à l\'acronyme de 56 caractères est affiché');
            ['td.cg-proj.cg-lc .cg-ref', 'td.cg-rc .cg-ref'].forEach(selector => {
              const name = row.querySelector(selector);
              assertTrue(!!name, 'garde-fou : le nom est là (' + selector + ')');
              assertTrue(name.scrollHeight <= name.clientHeight + 1, `${selector} : le nom tient dans sa case, sans « … » (${name.scrollHeight} px de texte pour ${name.clientHeight} px)`);
              // MARGE (CI du 08/12) : le même acronyme a besoin de 173 px dans Chromium 158 (mon bac à sable) mais de 177 px dans Chromium 141 (celui de la CI, Playwright 1.56) ; la colonne de Grist n'avait que 4 px de reste,
              // d'où 4 lignes et un « … » sur la CI seulement. Le nom doit donc tenir avec au moins 8 px de reste, le double de l'écart vu entre deux versions du navigateur (mesuré par dichotomie, sans dépendre de la version).
              const before = name.style.width, fits = width => { name.style.width = width + 'px'; return name.scrollHeight <= name.clientHeight + 1; };
              const room = name.clientWidth;
              let low = 60, high = room;   // plus petite largeur de case où le nom tient encore sur 3 lignes (dichotomie)
              while (high - low > 1) { const mid = Math.floor((low + high) / 2); if (fits(mid)) high = mid; else low = mid; }
              name.style.width = before;
              assertTrue(room - high >= 8, `${selector} : le nom garde 8 px de marge (la case fait ${room} px, le nom tient dès ${high} px : ${room - high} px de reste ; sans marge, un rendu à peine plus large le coupe par « … ») — ${navigator.userAgent.replace(/^.*(Chrome\/[\d.]+).*$/, '$1')}`);
            });
            unloadPage();
          }, null);
        } finally { fontStyle.remove(); }
      });

      // Guide d'interface : « aucun paragraphe de plus de 2 lignes » (le long va dans une bulle « ? »). Relecture indépendante du 08/12 : la note de pied de la vue Montants en faisait 4, avec une phrase fausse sur le ✓.
      FONTS.forEach(([fontName, font]) => it(`${fontName} : la note « Lecture » de la vue Montants tient sur deux lignes au plus, et dit ce que veut dire le ✓ (identiques) et l'écart gris entre l'engagé et le payé`, async function () {
        await withLayout1100(async () => {
          await loadPage(stressTables());
          const note = byId('cg-root').querySelector('.cg-foot p');
          assertTrue(!!note, 'garde-fou : la note de pied est affichée');
          const range = document.createRange(); range.selectNodeContents(note);
          const lines = new Set(Array.from(range.getClientRects()).map(rect => Math.round(rect.top))).size;
          assertTrue(lines <= 2, 'la note tient sur 2 lignes au plus (' + lines + ')');
          assertIncludes(norm(note.textContent), 'montants identiques', 'le ✓ ne veut dire qu\'une chose : les deux montants sont identiques');
          assertIncludes(norm(note.textContent), 'pas encore tout payé', 'l\'écart gris entre engagé et payé est dit normal');
          assertFalse(/concordent/.test(note.textContent), 'plus de « concordent » devant des montants qui diffèrent');
          unloadPage();
        }, font);
      }));

      // Revue du 08/12 (relecture de mes propres captures) : des copies d'un même acronyme de 27 caractères sans espace (« Plusieurs candidats ») : le bouton de chaque candidat était coupé d'un caractère.
      FONTS.forEach(([fontName, font]) => it(`${fontName} : des candidats à acronyme long et sans espace passent à la ligne — aucun nom coupé en largeur, aucun débordement`, async function () {
        await withLayout1100(async () => {
          const acronym = 'BIOMED-SUD-OUEST-VALOR-2026';
          const copies = [60, 61, 62, 63].map(id => proj(id, acronym, { Projet: `Valorisation biomédicale du Sud-Ouest (copie ${id})`, Programme: 1, Ligne_OPE: ['L', 60 + id] }));
          await loadPage({
            Projets: PROJETS().concat(copies),
            Lignes_OPE: LIGNES().concat(copies.map(item => lg(60 + item.id, `OPE-COPIE-${item.id}`))),
            Import_Financements: ROWS().concat([exp(90, acronym, 'OPE-COPIE-NEW', 'InnovationS')])
          });
          openAll();
          const group = byId('cg-stbl').querySelector('tbody[data-cg-sgrp="biomed sud ouest valor 2026"]');
          assertTrue(!!group, 'garde-fou : le dossier est affiché');
          const cands = group.querySelectorAll('.cg-cands .cg-cand .cg-ref');
          assertTrue(cands.length >= 3, 'garde-fou : les candidats sont des références cliquables (' + cands.length + ')');
          assertDeepEqual(overflowing('candidats à acronyme long'), [], 'aucun nom coupé en largeur, rien ne déborde');
          unloadPage();
        }, font);
      }));

      it('un acronyme coupé par l\'import : « Acronyme coupé » (≈), jamais « Aucun écart » à côté de « Prendre UB Invest : nom complet » ; un nom long et complet n\'est ni coupé ni différent', async function () {
        await loadPage(stressTables());
        openAll();
        const cut = byId('cg-stbl').querySelector('tbody[data-cg-sgrp^="2025 institut evering"]'), long = byId('cg-stbl').querySelector('tbody[data-cg-sgrp="accompagnement regional des porteurs de projet innovants"]');
        assertTrue(!!cut && !!long, 'garde-fou : les deux dossiers sont affichés');
        const band = norm(cut.querySelector('tr.cg-sw').textContent);
        assertIncludes(band, 'Acronyme coupé'); assertIncludes(band, 'Prendre UB Invest');
        assertTrue(!/Aucun écart/.test(band), 'jamais « Aucun écart » quand le nom est coupé : ' + band);
        assertTrue(!/Acronyme (différent|identique)/.test(norm(cut.textContent)), 'un nom coupé n\'est pas un écart de nom');
        assertEqual(norm(cut.querySelector('tr.cg-main .cg-mid').textContent), '≈');
        assertEqual(norm(long.querySelector('tr.cg-main .cg-mid').textContent), '✓', 'un acronyme de 56 caractères identique à l\'export est conforme');
        assertIncludes(norm(long.querySelector('tr.cg-sw').textContent), 'Aucun écart');
        unloadPage();
      });

      it('« Seulement dans le Dashboard » : les 10 autres projets de l\'OPE partagée montrent LEUR part (4 620) et « Partagée ×11 », jamais 55 734', async function () {
        await loadPage(stressTables());
        toStructure();
        const rows = Array.from(byId('cg-root').querySelectorAll('table.cg-extra tbody tr')).filter(row => /PARTAGE-REGIONAL/.test(row.textContent));
        assertEqual(rows.length, 10, 'les 10 projets sans dossier propre sont listés');
        rows.forEach(row => {
          assertEqual(norm(row.querySelector('td.is-r').textContent), '6 000', 'la part du projet : ' + norm(row.textContent).slice(0, 60));
          assertTrue(/Partagée ×11/.test(norm(row.textContent)), 'la pastille : ' + norm(row.textContent).slice(0, 80));
          assertTrue(!TOTAL.test(norm(row.textContent)), 'jamais le total de l\'OPE');
          assertTrue(!!row.querySelector('.cg-ref'), 'le projet reste cliquable');
        });
        unloadPage();
      });

      it('aucune virgule ni point médian orphelin : les listes de projets citent au plus deux noms, un par ligne ou séparés sans reste au bord', async function () {
        await withLayout1100(async () => {
          await loadPage(stressTables(), {});
          openAll();
          const orphan = [];
          byId('cg-stbl').querySelectorAll('td, .cg-gt, small').forEach(el => {
            if (el.querySelector('td') || el.classList.contains('cg-mid')) return; // la colonne du milieu porte des symboles (✓ ≠ ≈ ·), pas des séparateurs
            const text = norm(el.textContent);
            if (/(^|\s)[,·]\s*$/.test(text) || /^\s*[,·]\s/.test(text) || /^[,·]$/.test(text)) orphan.push(`« ${text.slice(0, 70)} » (${el.tagName}.${el.className} dans ${el.parentElement.className})`);
          });
          assertDeepEqual(orphan, [], 'aucune ligne ne commence ou ne finit par un séparateur seul');
          // Une phrase du détail qui cite les porteurs d'une OPE n'en cite jamais plus de deux ; le reste est « et N autres ».
          const logic = S().compute(input({ projets: stressTables().Projets, lignes: stressTables().Lignes_OPE, rows: stressTables().Import_Financements.concat([exp(70, 'Projet Delta', 'OPE-2024-0609', 'InnovationS')]) }));
          const absent = logic.programmes.flatMap(group => group.projects).flatMap(node => node.opes).find(ope => ope.code === 'OPE-2024-0609' && ope.state === 'projet-absent');
          assertTrue(!absent || /et \d+ autres/.test(absent.detail), 'la phrase de l\'OPE portée par 11 projets : ' + (absent && absent.detail));
          unloadPage();
        });
      });
    });

    // 07/12/2026 (Antoine : « wtf UI cassé ça dépasse, tu n'as pas fait de tests ??? ») : à 1100 px, aucun texte ne déborde de sa cellule ni ne se fait couper, dans tous les états de la ligne du programme et du projet.
    // La même mesure avec la police de la machine, puis avec une police large (DejaVu Sans, celle de repli de la CI) : le résultat ne dépend plus des polices installées.
    [['police de la machine', null], ['police large (repli de la CI)', '"DejaVu Sans", Verdana, sans-serif']].forEach(([fontName, font]) => it(`mise en page à 1100 px, ${fontName} (CSS réel) : aucun texte ne déborde de sa cellule ni n\'est coupé (ligne du programme, ligne du projet, bande) dans l\'état de base, programme à renommer, détails ouverts, renommage posé au brouillon`, async function () {
      await withLayout1100(async () => {
        await loadPage(kicTables());
        toStructure();
        const frame = byId('cg-stbl');
        assertTrue(frame.clientWidth > 900 && frame.clientWidth <= 1100, `le tableau a bien sa largeur de 1100 px (${frame.clientWidth})`);
        const kicButton = pgOf('KIC Raw Materials').querySelector('button.cg-act');
        assertTrue(kicButton.getBoundingClientRect().width > 120, 'garde-fou : le bouton a une vraie taille (le CSS est bien chargé)');
        const problems = [];
        problems.push(...overflowing('programmes repliés'));
        click(byId('cg-spall'));
        problems.push(...overflowing('programmes dépliés'));
        ['projet kic', 'projet alpha', 'projet beta', 'projet epsilon'].forEach(key => { click(srow(key)); problems.push(...overflowing(`détail de ${key}`)); });
        // Renommage posé au brouillon : le bouton « Appliquer maintenant : Fare ».
        await window.ImportHistoriquePage.applyChoices('renommer KIC RawMaterials', stores => stores.edits.set('rename-programme|4', 'KIC Raw Materials') && true);
        CG().render();
        await waitFor(() => /Appliquer maintenant/.test(byId('cg-stbl').textContent), 'renommage posé au brouillon');
        problems.push(...overflowing('renommage posé'));
        assertDeepEqual(problems, [], 'rien ne déborde à 1100 px');
        unloadPage();
      }, font);
    }));

    // 07/12/2026 (code couleur unique d'Antoine, relayé : « orange = souci, bleu = modification, gris ou blanc = inchangé ; ni vert, ni rouge, ni violet, ni jaune, pas d'italique ») appliqué au contrôle de gestion.
    // Le test mesure les couleurs CALCULÉES (vraies feuilles de style) de tout ce que la page montre, puis lit la feuille du contrôle pour les états qu'elle ne montre pas (champ invalide…).
    const hueOf = css => {
      const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?\s*\)/.exec(css || '');
      if (!m) return null;
      const alpha = m[4] === undefined ? 1 : (String(m[4]).endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]));
      if (alpha < 0.05) return null;
      const [r, g, b] = [m[1], m[2], m[3]].map(v => parseFloat(v) / 255), max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
      if (d < 0.02 || (max > 0 && d / max < 0.05)) return null; // gris, blanc, noir (les fonds très pâles comptent : un fond rose pâle est rouge)
      const h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) : (max === g ? (b - r) / d + 2 : (r - g) / d + 4);
      return Math.round(h * 60);
    };
    const forbiddenHue = hue => hue !== null && (hue >= 338 || hue < 14 /* rouge */ || (hue >= 48 && hue < 178) /* jaune, vert */ || (hue >= 252 && hue < 338) /* violet, rose */);
    const colourOffenders = root => {
      const out = [], label = el => `${el.tagName.toLowerCase()}${typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).join('.') : ''} « ${norm(el.textContent).slice(0, 26)} »`;
      root.querySelectorAll('*').forEach(el => {
        if (!(el.offsetWidth || el.offsetHeight) || /^(SCRIPT|STYLE|SVG|PATH)$/i.test(el.tagName)) return;
        if (el.matches('.cg-gl.is-ok, .cg-rt.is-full')) return; // les seules exceptions : le ✓ vert « conforme » (Antoine, 07/12/2026) et le « 100 % » du taux AE / CP (le vert dit « validé », 08/12/2026)
        const css = getComputedStyle(el);
        if (css.fontStyle === 'italic') out.push(`${label(el)} : italique`);
        if (Array.from(el.childNodes).some(node => node.nodeType === 3 && node.textContent.trim()) && forbiddenHue(hueOf(css.color))) out.push(`${label(el)} : texte ${css.color}`);
        if (forbiddenHue(hueOf(css.backgroundColor))) out.push(`${label(el)} : fond ${css.backgroundColor}`);
        ['Top', 'Right', 'Bottom', 'Left'].forEach(side => { if (parseFloat(css[`border${side}Width`]) > 0 && css[`border${side}Style`] !== 'none' && forbiddenHue(hueOf(css[`border${side}Color`]))) out.push(`${label(el)} : liseré ${css[`border${side}Color`]}`); });
      });
      return Array.from(new Set(out));
    };

    // 07/12/2026 (Antoine : « elle reste de la même couleur que le reste de la ligne ») : la colonne du milieu (✓ / ✕ / ≠) n'a AUCUN fond propre ; elle prend celui de sa ligne (blanc sur une ligne blanche, gris sur la ligne de programme, gris sur un détail).
    // 07/12/2026 (Antoine : « la couleur d'une ligne en survol est la même que celle des lignes de programme, c'est confusant ») : le survol (et la ligne dépliée) est une teinte plus claire que le gris des lignes de programme et des détails,
    // jamais la même, et pas blanc non plus (on le voit). Le survol ne se simule pas : on lit la règle de la feuille et on mesure la couleur qu'elle donne.
    // 07/12/2026 (Antoine : « les programmes il me faudrait qu'ils ressortent, plus gros ou autre, pour bien identifier programme ou projet d'un coup d'œil » ; « renforcé quand il est déplié » ; « une micro indentation, la navigation
    // n'est pas super claire quand on a les yeux fatigués ») : le programme est plus gros et plus gras que ses projets, avec un filet au-dessus ; déplié, il est plus appuyé et un filet à gauche court le long de ses projets ; programme,
    // projet, détail sont de plus en plus indentés des deux côtés ; les colonnes de montants restent alignées d'une ligne à l'autre.
    // 07/12/2026 (Antoine, sur la maquette cliquable « plus fluide » : « top pour la version plus fluide ; seul retour : la ligne en hover doit être différente de la couleur de fond déjà utilisée sur les programmes ») :
    // « les grosses lignes c'est pas fou, l'ensemble reste terne, lourd ; plus fluide, sans ligne mais avec de l'indentation ». La vue Structure n'a plus aucun filet entre les rangées (ni ombre de filet, ni liseré de chaque côté de la colonne du milieu),
    // de l'air entre les programmes, le programme est un titre qui ne prend une teinte que déplié ou survolé, trois niveaux d'indentation avec un guide vertical pâle sous les chevrons, des montants alignés.
    it('vue Structure fluide : aucun filet entre les rangées, de l\'air entre les programmes, le programme est un titre (taille, graisse) teinté seulement déplié, guide vertical sous les chevrons, trois niveaux d\'indentation, montants alignés', async function () {
      await withLayout1100(async () => {
        await loadPage(kicTables());
        toStructureOpen();
        click(srow('projet kic'));
        const style = el => getComputedStyle(el);
        let table = byId('cg-stbl').querySelector('table.cg-split');
        const prog = table.querySelector('tr.cg-prog'), project = table.querySelector('tr.cg-main'), detail = table.querySelector('tr.cg-sd:not(.cg-sw)');
        assertTrue(!!prog && !!project && !!detail, 'garde-fou : un programme, un projet et un détail sont à l\'écran');
        const progName = prog.querySelector('td.cg-lc b'), projectName = project.querySelector('td.cg-proj.cg-lc b');
        assertTrue(parseFloat(style(progName).fontSize) >= parseFloat(style(projectName).fontSize) + 1, `nom du programme plus gros : ${style(progName).fontSize} / ${style(projectName).fontSize}`);
        assertTrue(Number(style(progName).fontWeight) > Number(style(projectName).fontWeight), `et plus gras : ${style(progName).fontWeight} / ${style(projectName).fontWeight}`);
        // Aucun filet : pas de liseré visible (haut, bas, gauche, droite) ni d'ombre intérieure sur aucune cellule du tableau, colonne du milieu comprise.
        const clear = css => css === 'rgba(0, 0, 0, 0)' || css === 'transparent';
        const lined = [];
        table.querySelectorAll(':scope > tbody > tr > td, :scope > thead th').forEach(cell => {
          const css = style(cell);
          // Une bande d'air blanche (10 px, au-dessus d'un projet ouvert : elle sépare deux blocs) n'est pas un filet ; toute autre bordure visible en est un.
          const air = side => side === 'Top' && cell.parentElement.classList.contains('cg-main') && cell.parentElement.getAttribute('aria-expanded') === 'true' && parseFloat(css.borderTopWidth) === 10 && css.borderTopColor === 'rgb(255, 255, 255)';
          ['Top', 'Right', 'Bottom', 'Left'].forEach(side => { if (parseFloat(css[`border${side}Width`]) > 0 && css[`border${side}Style`] !== 'none' && !clear(css[`border${side}Color`]) && !air(side)) lined.push(`${cell.className || cell.tagName} ${side} ${css[`border${side}Color`]}`); });
          if (css.boxShadow !== 'none') lined.push(`${cell.className || cell.tagName} ombre ${css.boxShadow}`);
        });
        assertDeepEqual(Array.from(new Set(lined)), [], 'aucun filet entre les rangées ni autour de la colonne du milieu');
        // Le programme est un titre : teinté déplié.
        const tintOf = el => style(el.querySelector('td')).backgroundColor;
        assertFalse(clear(tintOf(prog)), 'le programme déplié prend une teinte : ' + tintOf(prog));
        // Le guide vertical : un trait pâle sous le chevron, sur chaque ligne des projets (un sous le chevron du programme, un second sur les détails), jamais sur une cellule qui n'est pas la première du côté Grist.
        const guides = el => (style(el).backgroundImage.match(/linear-gradient/g) || []).length;
        const wrong = [];
        table.querySelectorAll('tbody.cg-st > tr').forEach(row => {
          const first = row.querySelector(':scope > td:first-child');
          if (first.classList.contains('cg-rc')) { if (guides(first)) wrong.push('trait au milieu du tableau : ' + row.className); return; }
          const wanted = row.classList.contains('cg-sd') ? 2 : 1;
          if (guides(first) !== wanted) wrong.push(`${row.className} : ${guides(first)} trait(s) au lieu de ${wanted}`);
        });
        assertDeepEqual(wrong, [], 'un guide sous le chevron du programme, un second sous celui du projet pour ses détails');
        assertEqual(guides(prog.querySelector('td:first-child')), 0, 'pas de guide sur la ligne du programme elle-même');
        // De l'air entre deux programmes : une rangée vide de 10 px, jamais entre l'en-tête et le premier programme.
        const gaps = Array.from(table.querySelectorAll('tbody.cg-air'));
        assertEqual(gaps.length, table.querySelectorAll('tbody.cg-pg').length - 1, 'une rangée d\'air entre deux programmes');
        gaps.forEach(gap => assertTrue(Math.round(gap.getBoundingClientRect().height) === 10 && gap.getAttribute('aria-hidden') === 'true', 'rangée d\'air de 10 px, cachée aux lecteurs d\'écran'));
        // Replié : plus de teinte, plus de ligne de projet.
        click(prog);
        const shut = pgRows()[0];
        assertEqual(shut.getAttribute('aria-expanded'), 'false', 'garde-fou : le programme est replié');
        assertTrue(clear(tintOf(shut)), 'replié, le programme n\'a aucune teinte : ' + tintOf(shut));
        click(pgRows()[0]); // rouvert (le tableau est redessiné : on relit ses lignes)
        table = byId('cg-stbl').querySelector('table.cg-split');
        // Indentation : programme < projet < détail, côté Grist et côté export (la marge gauche des cellules de nom).
        const pad = el => parseFloat(style(el).paddingLeft);
        const progNow = table.querySelector('tr.cg-prog'), projectNow = table.querySelector('tr.cg-main'), detailNow = table.querySelector('tr.cg-sd:not(.cg-sw)');
        const left = [pad(progNow.querySelector('td.cg-lc')), pad(projectNow.querySelector('td.cg-proj.cg-lc')), pad(detailNow.querySelector('td.cg-proj'))];
        const right = [pad(progNow.querySelector('td.cg-pgc')), pad(projectNow.querySelector('td.cg-proj.cg-rc')), pad(detailNow.querySelector('td.cg-proj.cg-rc'))];
        [['Grist', left], ['export', right]].forEach(([side, values]) => assertTrue(values[1] >= values[0] + 8 && values[2] >= values[1] + 8, `trois niveaux d'indentation côté ${side} : ${values.join(' < ')}`));
        // Le guide passe sous les chevrons : ses traits (16 et 34 px) tombent dans la largeur du chevron du programme puis de celui du projet.
        const chevron = el => { const box = el.querySelector('.cg-chev').getBoundingClientRect(), cell = el.getBoundingClientRect(); return [box.left - cell.left, box.right - cell.left]; };
        const [pl, pr] = chevron(progNow.querySelector('td.cg-lc')), [jl, jr] = chevron(projectNow.querySelector('td.cg-proj.cg-lc'));
        assertTrue(16 >= pl - 1 && 18 <= pr + 1 && 34 >= jl - 1 && 36 <= jr + 1, `les guides (16 et 34 px) passent sous les chevrons (${pl}–${pr} et ${jl}–${jr})`);
        // Les montants ne bougent pas : même bord droit sur la ligne du projet et sur ses détails, des deux côtés.
        const edge = el => Math.round(el.getBoundingClientRect().right);
        const gristEdges = new Set(Array.from(table.querySelectorAll('tr.cg-main > td.is-r.cg-lc, tr.cg-sd > td.is-r.cg-lc')).map(edge));
        const exportEdges = new Set(Array.from(table.querySelectorAll('tr.cg-main, tr.cg-sd:not(.cg-sw)')).map(row => Array.from(row.querySelectorAll(':scope > td.is-r.cg-rc')).pop()).filter(Boolean).map(edge)); // la dernière cellule de montant de chaque ligne : « Attribué »
        assertTrue(gristEdges.size === 1 && exportEdges.size <= 1, `colonnes de montants alignées : ${Array.from(gristEdges)} / ${Array.from(exportEdges)}`);
        unloadPage();
      });
    });

    // Survol : la teinte d'un projet (survol, bloc du projet déplié) n'est JAMAIS celle d'un programme (survolé, déplié, déplié et survolé), et on la distingue du blanc.
    // Le survol ne se simule pas : on lit la règle de la feuille et on mesure la couleur calculée de ce qu'elle donne.
    it('survol d\'une ligne de projet : une teinte plus claire que toutes celles d\'un programme (survolé, déplié, déplié et survolé), distincte du blanc ; le bloc du projet déplié aussi', async function () {
      await withLayout1100(async () => {
        await loadPage(kicTables());
        toStructureOpen();
        click(srow('projet kic'));
        const sheet = (await (await fetch('../css/controle-gestion.css', { cache: 'no-store' })).text()).replace(/\/\*[\s\S]*?\*\//g, '');
        const rules = sheet.split('}').map(rule => rule.split('{')).filter(([, body]) => body !== undefined);
        const rgb = css => (/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(css) || [0, 0, 0, 0]).slice(1, 4).map(Number);
        const light = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const toneOf = token => { const el = document.createElement('div'); el.setAttribute('style', `background:var(${token})`); byId('view-controle-gestion').appendChild(el); const value = rgb(getComputedStyle(el).backgroundColor); el.remove(); return value; };
        // La feuille donne bien une teinte à chaque état, avec le bon jeton.
        const tokenOf = selector => { const rule = rules.find(([name]) => name.trim() === selector); return rule ? (/background-color:\s*var\((--[a-z-]+)\)/.exec(rule[1]) || [])[1] : undefined; };
        assertEqual(tokenOf('.cg-split tr.cg-main:hover > td'), '--cg-row-hover', 'la feuille : survol d\'un projet');
        assertEqual(tokenOf('.cg-split tr.cg-prog:hover > td'), '--cg-prog-hover', 'la feuille : survol d\'un programme replié');
        assertEqual(tokenOf('.cg-split tr.cg-prog[aria-expanded="true"] > td'), '--cg-prog-open', 'la feuille : programme déplié');
        assertEqual(tokenOf('.cg-split tr.cg-prog[aria-expanded="true"]:hover > td'), '--cg-prog-open-hover', 'la feuille : programme déplié et survolé');
        const programme = [toneOf('--cg-prog-hover'), toneOf('--cg-prog-open'), toneOf('--cg-prog-open-hover')];
        const projectTones = { 'survol d\'un projet': toneOf('--cg-row-hover'), 'bloc du projet déplié': toneOf('--cg-block') };
        const darkestProject = Math.min(...Object.values(projectTones).map(light)), lightestProgramme = Math.max(...programme.map(light));
        assertTrue(darkestProject >= lightestProgramme + 6, `toute teinte de projet est plus claire que toute teinte de programme d'au moins 6 : ${JSON.stringify(projectTones)} / ${JSON.stringify(programme)}`);
        assertTrue(light(projectTones['survol d\'un projet']) < 253, 'mais on distingue le survol du blanc : ' + projectTones['survol d\'un projet']);
        assertTrue(light(programme[0]) > light(programme[1]) && light(programme[1]) > light(programme[2]), `programme : survolé ${programme[0]} > déplié ${programme[1]} > déplié et survolé ${programme[2]}`);
        // Ce que la page montre : projet déplié et détails = le bloc ; programme déplié = sa teinte ; aucune cellule de projet ne porte une teinte de programme.
        const same = (css, tone) => rgb(css).join() === tone.join();
        const table = byId('cg-stbl').querySelector('table.cg-split');
        assertTrue(same(getComputedStyle(table.querySelector('tr.cg-main[aria-expanded="true"] > td')).backgroundColor, projectTones['bloc du projet déplié']), 'le projet déplié est dans le bloc teinté');
        assertTrue(same(getComputedStyle(table.querySelector('tr.cg-sd > td')).backgroundColor, projectTones['bloc du projet déplié']), 'ses détails aussi');
        assertTrue(same(getComputedStyle(table.querySelector('tr.cg-prog > td')).backgroundColor, programme[1]), 'le programme déplié a sa teinte');
        const borrowed = Array.from(table.querySelectorAll('tbody.cg-st > tr > td')).filter(cell => programme.some(tone => same(getComputedStyle(cell).backgroundColor, tone)));
        assertEqual(borrowed.length, 0, 'aucune cellule de projet ni de détail ne porte une teinte de programme');
        unloadPage();
      });
    });

    // 07/12/2026 (Antoine, 14:50, deux projets ouverts d'affilée dont l'un avec un doublon : « giga pas clair de comprendre quelle ligne est en lien avec quoi, c'est très brouillon ») : chaque projet ouvert est UN bloc
    // (sa ligne, son détail, ses OPE : même teinte, un guide vertical sous son chevron, ses OPE plus indentées que son nom) et deux blocs voisins sont séparés par une bande blanche : aucune ligne ne flotte entre deux projets.
    it('deux projets ouverts d\'affilée : chacun est un bloc teinté (ligne, détail, OPE), ses OPE sont plus indentées que son nom, et une bande blanche de 10 px le sépare du bloc voisin', async function () {
      await withLayout1100(async () => {
        await loadPage(kicTables());
        toStructureOpen();
        click(srow('projet alpha')); click(srow('projet gamma'));
        const style = el => getComputedStyle(el), rgb = css => (/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(css) || [0, 0, 0, 0]).slice(1, 4).map(Number).join();
        const table = byId('cg-stbl').querySelector('table.cg-split');
        const blocks = Array.from(table.querySelectorAll('tbody.cg-st')).filter(group => group.querySelector('tr.cg-main[aria-expanded="true"]'));
        assertTrue(blocks.length >= 2, 'garde-fou : au moins deux projets ouverts : ' + blocks.length);
        const heads = new Set(), problems = [];
        blocks.forEach(group => {
          const head = group.querySelector('tr.cg-main'), name = head.getAttribute('data-cg-srow'), below = Array.from(group.querySelectorAll(':scope > tr.cg-sd'));
          if (!below.length) problems.push(name + ' : ouvert sans détail');
          const tone = rgb(style(head.querySelector('td')).backgroundColor);
          heads.add(tone);
          if (tone === '255,255,255' || tone === '0,0,0') problems.push(`${name} : la ligne du projet ouvert n'est pas teintée (${tone})`);
          below.forEach(row => { if (rgb(style(row.querySelector('td')).backgroundColor) !== tone) problems.push(`${name} : une ligne de détail n'a pas la teinte du bloc (${rgb(style(row.querySelector('td')).backgroundColor)} / ${tone})`); });
          const band = style(head.querySelector('td'));
          if (parseFloat(band.borderTopWidth) !== 10 || rgb(band.borderTopColor) !== '255,255,255') problems.push(`${name} : pas de bande blanche de 10 px au-dessus (${band.borderTopWidth} ${band.borderTopColor})`);
          const ope = group.querySelector('tr.cg-sd:not(.cg-sw) td.cg-proj.cg-lc, tr.cg-sd:not(.cg-sw) td.cg-lc');
          if (ope && parseFloat(style(ope).paddingLeft) < parseFloat(style(head.querySelector('td.cg-proj.cg-lc')).paddingLeft) + 20) problems.push(`${name} : les OPE ne sont pas nettement plus indentées que le nom du projet (${style(ope).paddingLeft} / ${style(head.querySelector('td.cg-proj.cg-lc')).paddingLeft})`);
        });
        assertDeepEqual(problems, [], 'chaque projet ouvert = un bloc lisible');
        assertEqual(heads.size, 1, 'tous les blocs ont la même teinte : ' + Array.from(heads).join(' | '));
        // Rien ne flotte entre deux blocs : toute rangée du tableau (hors programmes et rangées d'air) est la ligne d'un projet ou fait partie du tbody d'un projet.
        const orphans = Array.from(table.querySelectorAll(':scope > tbody > tr')).filter(row => !row.closest('tbody.cg-st') && !row.closest('tbody.cg-pg') && !row.closest('tbody.cg-air') && !row.closest('thead'));
        assertEqual(orphans.length, 0, 'aucune rangée hors d\'un programme, d\'un projet ou d\'une rangée d\'air');
        unloadPage();
      });
    });

    // 07/12/2026 (Antoine, 14:38 : « partout où l'on parle de nom, il faut bien préciser, comme pour les dates, si on travaille sur l'acronyme ou le nom complet ») : une colonne qui montre le nom d'un projet dit « Acronyme » ou « Titre complet »,
    // jamais « Projet » tout court ; la recherche aussi dit sur quoi elle porte. Côté Grist c'est l'acronyme (à défaut d'acronyme, le titre) ; côté export c'est le titre complet, tel qu'UB Invest l'écrit.
    // Antoine 08/12/2026 (capture : 155 481 → 153 681 avec un ✓ vert, vue Montants) : « jamais de ✓ entre deux montants qui diffèrent ». Balayage de TOUTES les lignes de la vue Structure (projets et OPE, dépliés) :
    // chaque ✓ de la colonne du milieu a, de part et d'autre, le même montant (le côté d'UB Invest d'une OPE étant la somme de ses financements) ; la vue Montants a son propre balayage dans suite-controle-gestion.js.
    it('balayage : aucun ✓ de la vue Structure entre deux montants qui diffèrent (projets et OPE, dépliés), sur un jeu qui mêle conforme, montant différent et OPE à plusieurs financements', async function () {
      await loadPage(kicTables());
      toStructureOpen();
      Array.from(byId('cg-stbl').querySelectorAll('tr.cg-main[data-cg-srow]')).forEach(row => { if (row.getAttribute('aria-expanded') !== 'true') click(row); });
      const money = cell => { const text = norm(cell ? cell.textContent : ''); return /^\d[\d ]*$/.test(text) ? Number(text.replace(/\D/g, '')) : null; };
      const lastRight = row => { const cells = row.querySelectorAll('td.is-r.cg-rc'); return money(cells[cells.length - 1]); };
      let compared = 0, ticks = 0;
      const wrong = [];
      Array.from(byId('cg-stbl').querySelectorAll('table.cg-split tbody tr')).forEach(row => {
        const mid = row.querySelector(':scope > td.cg-mid');
        if (!mid || !mid.querySelector('.cg-gl.is-ok')) return;
        ticks += 1;
        const left = money(row.querySelector(':scope > td.is-r.cg-lc'));
        const span = Number(mid.getAttribute('rowspan') || 1), rows = [row];
        for (let next = row.nextElementSibling; next && rows.length < span; next = next.nextElementSibling) rows.push(next);
        const rights = rows.map(lastRight);
        if (left === null || rights.some(value => value === null)) return; // un côté sans montant (« — ») : rien à comparer
        compared += 1;
        const right = rights.reduce((sum, value) => sum + value, 0);
        if (Math.abs(left - right) > 0.5) wrong.push(`${norm(row.textContent).slice(0, 40)} : ✓ entre ${left} et ${right}`);
      });
      assertDeepEqual(wrong, [], 'jamais de ✓ entre deux montants qui diffèrent');
      assertTrue(ticks >= 3 && compared >= 3, 'garde-fou : le balayage a bien lu des ✓ (' + ticks + ') et comparé des montants (' + compared + ')');
      unloadPage();
    });

    it('noms de projet : chaque colonne dit « Acronyme » ou « Titre complet » (Montants, Structure, Seulement dans le Dashboard), jamais « Projet » tout court ; la recherche dit sur quoi elle porte', async function () {
      await loadPage(kicTables());
      const heads = scope => Array.from(scope.querySelectorAll('th')).map(th => norm(th.textContent)).filter(Boolean);
      const bareProject = text => /^Projet( ·| \(|$)/.test(text);
      const montants = heads(byId('cg-tbl'));
      assertTrue(montants.includes('Acronyme · N° OPE'), 'Montants : la colonne des projets dit « Acronyme » : ' + montants.join(' | '));
      assertDeepEqual(montants.filter(bareProject), [], 'Montants : aucun en-tête « Projet » nu');
      assertIncludes(byId('cg-search').getAttribute('title'), 'acronyme', 'ce que la recherche lit est dit au survol (le champ est trop étroit pour le dire en entier)');
      toStructure();
      const structure = heads(byId('cg-stbl').querySelector('table.cg-split'));
      assertTrue(structure.includes('Acronyme · N° OPE'), 'Structure, côté Grist : « Acronyme · N° OPE » : ' + structure.join(' | '));
      assertTrue(structure.includes('Titre complet · N° OPE'), 'Structure, côté export : « Titre complet · N° OPE »');
      assertDeepEqual(structure.filter(bareProject), [], 'Structure : aucun en-tête « Projet » nu');
      const head = Array.from(byId('cg-stbl').querySelectorAll('table.cg-split thead th')).find(th => /Titre complet/.test(th.textContent));
      assertIncludes(head.getAttribute('title'), 'UB Invest', 'l\'infobulle dit d\'où vient le titre complet');
      assertIncludes(byId('cg-search').getAttribute('title'), 'Acronyme');
      assertIncludes(byId('cg-search').getAttribute('title'), 'titre complet');
      const extra = byId('cg-root').querySelector('table.cg-extra');
      assertTrue(!!extra, 'garde-fou : la section « Seulement dans le Dashboard » est à l\'écran');
      assertDeepEqual(heads(extra).filter(bareProject), [], 'Seulement dans le Dashboard : aucun en-tête « Projet » nu');
      assertTrue(heads(extra).includes('Acronyme (Grist)'), 'Seulement dans le Dashboard : « Acronyme (Grist) »');
      unloadPage();
    });

    it('colonne du milieu de la vue Structure : aucun fond propre, même couleur que le reste de sa ligne (ligne de programme, de projet repliée ou dépliée, détails) ; le ✓ « conforme » est vert', async function () {
      await withLayout1100(async () => {
        await loadPage(kicTables());
        toStructure();
        click(byId('cg-spall'));
        ['projet kic', 'projet alpha', 'projet beta', 'projet epsilon'].forEach(key => { if (srow(key)) click(srow(key)); });
        const table = byId('cg-stbl').querySelector('table.cg-split');
        const effective = cell => { for (let el = cell; el; el = el.parentElement) { const bg = getComputedStyle(el).backgroundColor; if (hueOf(bg) !== null || (bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent')) return bg; } return 'rgba(255, 255, 255, 1)'; };
        const rows = Array.from(table.querySelectorAll('tbody > tr')).filter(row => row.querySelector('td.cg-mid') && (row.offsetWidth || row.offsetHeight));
        assertTrue(rows.length >= 8, 'garde-fou : des lignes de tous les types sont à l\'écran (' + rows.length + ')');
        const kinds = new Set(rows.map(row => row.className.split(/\s+/).filter(name => /^cg-(prog|main|sd|sw)$/.test(name)).join('')));
        ['cg-prog', 'cg-main', 'cg-sd'].forEach(kind => assertTrue(kinds.has(kind), 'garde-fou : une ligne « ' + kind + ' » est à l\'écran'));
        const different = rows.filter(row => { const mid = row.querySelector('td.cg-mid'), first = row.querySelector('td:not(.cg-mid)'); return effective(mid) !== effective(first); }).map(row => row.className + ' : ' + effective(row.querySelector('td.cg-mid')) + ' ≠ ' + effective(row.querySelector('td:not(.cg-mid)')));
        assertDeepEqual(different, [], 'la colonne du milieu a la couleur de sa ligne');
        const header = table.querySelector('th.cg-mid');
        assertTrue(!!header && effective(header) === effective(header.parentElement.querySelector('th:not(.cg-mid)')) || getComputedStyle(header).backgroundColor === 'rgba(0, 0, 0, 0)', 'l\'en-tête du milieu n\'a pas de fond propre non plus');
        const sheet = (await (await fetch('../css/controle-gestion.css', { cache: 'no-store' })).text()).replace(/\/\*[\s\S]*?\*\//g, '');
        const ownBackground = sheet.split('}').map(rule => rule.split('{')).filter(([selector, body]) => body && /cg-mid/.test(selector) && /background/.test(body)).map(([selector]) => selector.trim());
        assertDeepEqual(ownBackground, [], 'aucune règle de la feuille ne donne un fond à la colonne du milieu');
        const tick = table.querySelector('.cg-gl.is-ok');
        assertTrue(!!tick, 'garde-fou : un ✓ « conforme » est à l\'écran');
        const hue = hueOf(getComputedStyle(tick).color);
        assertTrue(hue !== null && hue >= 100 && hue <= 170, 'le ✓ « conforme » est vert (teinte ' + hue + ')');
        unloadPage();
      });
    });

    it('code couleur : orange = souci, bleu = modification, gris ou blanc = inchangé ; ni vert, ni rouge, ni violet, ni jaune, pas d\'italique (vue Montants, vue Structure déployée, ligne d\'import prêtée) ; la feuille du contrôle ne nomme aucune de ces couleurs', async function () {
      await withLayout1100(async () => {
        const problems = [];
        await loadPage(kicTables(), { embed: true, schema: true });
        problems.push(...colourOffenders(byId('cg-root')).map(item => 'Montants · ' + item));
        toStructureOpen();
        ['projet kic', 'projet alpha', 'projet beta', 'projet epsilon', 'projet gamma'].forEach(key => { if (srow(key) && srow(key).getAttribute('aria-expanded') !== 'true') click(srow(key)); });
        await waitFor(() => !!byId('cg-stbl').querySelector('.cg-embed [data-ih-cell]') || !byId('cg-stbl').querySelector('.cg-embed-wait'), 'ligne d\'import prêtée affichée', 4000);
        problems.push(...colourOffenders(byId('cg-root')).map(item => 'Structure · ' + item));
        // Les états qui ne se voient que sur action : un clic sur « Totaux d'UB Invest » ouvre la fenêtre de saisie.
        const ub = byId('cg-root').querySelector('.cg-ubbtn');
        assertTrue(!!byId('cg-stbl').querySelector('.cg-pill.is-w') && !!byId('cg-stbl').querySelector('[data-cg-fix]') && !!byId('cg-stbl').querySelector('.cg-gl.is-bad'), 'garde-fou : la page montre bien des écarts (orange)');
        assertTrue(!!byId('cg-stbl').querySelector('[data-cg-write], [data-cg-blocked]'), 'garde-fou : un correctif réglé par « Écrire » (bouton qui ouvre la fenêtre) est à l\'écran');
        assertDeepEqual(problems, [], 'hors code couleur');
        unloadPage();
        const sheet = (await (await fetch('../css/controle-gestion.css', { cache: 'no-store' })).text()).replace(/\/\*[\s\S]*?\*\//g, ''); // sans les commentaires
        const named = ['--danger', 'italic', '#6d4fc2', 'violet'].filter(word => sheet.includes(word));
        assertDeepEqual(named, [], 'la feuille du contrôle ne nomme ni rouge, ni violet, ni italique');
        const greenRules = sheet.split('}').filter(rule => rule.includes('--success')).map(rule => rule.split('{')[0].trim());
        assertDeepEqual(greenRules, ['.cg-gl.is-ok', '.cg-rt.is-full'], 'le vert n\'existe que pour le ✓ « conforme » et le « 100 % » du taux (les états « validés », seules exceptions au code couleur)');
        assertTrue(ub === null || ub instanceof HTMLElement);
      });
    });

    it('garde-fou du test de couleur : un élément vert, rouge, violet ou en italique est bien repéré', async function () {
      await withLayout1100(async () => {
        await loadPage(kicTables());
        toStructure();
        const probe = document.createElement('p');
        probe.innerHTML = '<b style="color:#157a50">vert</b><b style="background:#fbe9e9">rouge</b><b style="border:1px solid #6d4fc2">violet</b><i>italique</i><b style="color:#b45309">orange</b><b style="color:#2f6fed">bleu</b><b style="color:#5c677d">gris</b>';
        byId('cg-root').appendChild(probe);
        const found = colourOffenders(probe).join(' | ');
        ['vert', 'rouge', 'violet', 'italique'].forEach(word => assertTrue(found.includes(word), `${word} repéré : ${found}`));
        ['orange', 'bleu', 'gris'].forEach(word => assertFalse(found.includes(`« ${word} »`), `${word} n'est pas un écart de couleur : ${found}`));
        probe.remove();
        unloadPage();
      });
    });

    it('garde-fou du test de mise en page : un bouton qui dépasse sa cellule est bien repéré (le test ne passe pas à vide)', async function () {
      await withLayout1100(async () => {
        await loadPage(kicTables());
        toStructure();
        const button = pgOf('KIC Raw Materials').querySelector('button.cg-act');
        button.style.maxWidth = '80px'; button.style.overflow = 'hidden'; button.style.display = 'inline-block'; button.style.whiteSpace = 'nowrap';
        assertTrue(overflowing('forcé').some(line => /texte coupé/.test(line) && /Prendre UB Invest/.test(line)), 'le bouton coupé est signalé');
        unloadPage();
      });
    });

    // 07/12/2026 (Antoine : « j'avais un projet nommé A1, je l'ai renommé par « Ouvrir … » en bas, sauvegardé et rafraîchi : le nom n'est pas à jour en haut ni en bas, mais le bon dans la colonne Projet du tableau d'import ;
    // à harmoniser et se baser au réel ») : un projet enregistré par sa fiche (titre, acronyme) se relit PARTOUT dans le contrôle, sans rechargement : la ligne du projet, ses rattachés, le lien « Ouvrir … » ET la ligne d'import
    // prêtée (qui gardait une copie lue à l'ouverture). Chaque endroit montre la valeur actuelle du champ qu'il montre : l'acronyme d'abord, sinon le titre (comme le Dashboard) ; la colonne « Projet » de l'import, le titre.
    describe('un projet renommé par sa fiche : chaque endroit lit le nom réel et actuel de Projets', function () {
      const slotOf = key => byId('cg-stbl').querySelector(`[data-cg-embed="${key}"]`);
      const srow = key => byId('cg-stbl').querySelector(`[data-cg-srow="${key}"]`);
      const embedded = key => waitFor(() => { const slot = slotOf(key); return !!slot && !!slot.querySelector('tr.ih-tr') && !slot.querySelector('.cg-embed-wait'); }, `ligne d'import de ${key}`);
      const saveProject = patches => {
        const rows = PROJETS().map(item => (patches[item.id] ? Object.assign({}, item, patches[item.id]) : item));
        window.__mockSetTable('Projets', columnar(rows));
        window.dispatchEvent(new CustomEvent('project-created')); // ce que fait la fiche projet après l'enregistrement
        return rows;
      };
      const labelOf = row => row.Acronyme || row.Projet;
      const places = rows => {
        const beta = rows.find(item => item.id === 2), reat = rows.find(item => item.id === 6), slot = slotOf('projet beta');
        const cell = id => norm(((slot && slot.querySelector(`[data-ih-cell="${id}"]`)) || { textContent: '' }).textContent);
        return {
          left: norm(srow('projet beta').querySelector('td.cg-lc b').textContent),
          // Toutes les références cliquables de Beta côté Dashboard (ligne du projet, OPE qu'il porte) : un seul libellé possible, le nom actuel. (Le titre de l'export, côté UB Invest, reste celui de l'export.)
          link: Array.from(new Set(Array.from(byId('cg-stbl').querySelectorAll('tbody[data-cg-sgrp="projet beta"] .cg-ref[data-cg-project="2"]')).filter(button => !button.closest('td.cg-rc')).map(button => norm(button.textContent)))).join(' | '),
          family: (srow('projet alpha').querySelector('.cg-none[title]') || { title: '' }).title,
          importName: cell('projet beta|name'), importAcr: cell('projet beta|acr'),
          want: { label: labelOf(beta), title: beta.Projet, acr: beta.Acronyme, reat: labelOf(reat) }
        };
      };
      const VARIANTS = [
        ['le titre seulement (l\'acronyme reste)', { 2: { Projet: 'Beta nouveau titre' }, 6: { Projet: 'Reat nouveau titre' } }],
        ['l\'acronyme seulement', { 2: { Acronyme: 'BETANEW' }, 6: { Acronyme: 'REATNEW' } }],
        ['le titre et l\'acronyme', { 2: { Projet: 'Beta titre 2', Acronyme: 'BETA2' }, 6: { Projet: 'Reat titre 2', Acronyme: 'REAT2' } }],
        ['un acronyme vidé (le titre prend le relais)', { 2: { Acronyme: '' }, 6: { Acronyme: '' } }]
      ];
      VARIANTS.forEach(([what, patches]) => it(`${what} : le contrôle (ligne du projet, rattachés, références cliquables) et la ligne d'import prêtée montrent tous le nom actuel, sans rechargement`, async function () {
        await loadPage(undefined, { embed: true });
        toStructureOpen();
        click(srow('projet beta'));
        await embedded('projet beta');
        const before = places(PROJETS());
        assertEqual(before.left, 'Projet Beta', 'garde-fou : le point de départ est l\'acronyme de Beta');
        assertIncludes(before.importName, 'Projet Beta', 'garde-fou : la ligne d\'import montre le titre');
        window.addEventListener('project-created', window.SuiviApp.refreshAfterProjectSaved);
        try {
          const rows = saveProject(patches);
          const want = places(rows).want;
          // On attend la relecture ; si elle n'arrive pas, les vérifications ci-dessous disent quel endroit est resté à l'ancien nom.
          await waitFor(() => { const now = places(rows); return now.left === want.label && now.link === want.label && now.family.includes(want.reat) && now.importName.includes(want.title); }, `les noms de Beta et de sa famille relus (${what})`, 5000).catch(() => null);
          const now = places(rows);
          assertEqual(now.left, want.label, 'la ligne du projet');
          assertEqual(now.link, want.label, 'les références cliquables du projet : ' + now.link);
          assertIncludes(now.family, want.reat, 'le projet rattaché (« +1 rattachée »)');
          assertIncludes(now.importName, want.title, 'la colonne « Projet » de la ligne d\'import');
          if (want.acr) assertIncludes(now.importAcr, want.acr, 'la colonne « Acronyme » de la ligne d\'import');
          if (patches[2].Projet) assertEqual(now.importName.startsWith('Projet Beta'), false, 'l\'ancien titre n\'est plus celui du projet de Grist : ' + now.importName);
        } finally { window.removeEventListener('project-created', window.SuiviApp.refreshAfterProjectSaved); }
        unloadPage();
      }));

      it('la relecture de la ligne d\'import suit les enregistrements venus d\'ailleurs, jamais ses propres écritures (déjà relues), et ne touche ni à l\'export ni au brouillon', async function () {
        await loadPage(undefined, { embed: true });
        toStructureOpen();
        click(srow('projet beta'));
        await embedded('projet beta');
        const grist = window.CoreGrist, realGet = grist.getTable;
        let projetsReads = 0;
        grist.getTable = function (name) { if (name === 'Projets') projetsReads += 1; return realGet.apply(this, arguments); };
        try {
          const page = window.ImportHistoriquePage, rowsBefore = page.state.rows, draftBefore = page.state.decisions;
          window.dispatchEvent(new CustomEvent('tables-refreshed', { detail: { source: 'import' } }));
          await new Promise(resolve => setTimeout(resolve, 400));
          assertEqual(projetsReads, 0, 'une écriture de l\'import a déjà relu ses tables : pas de seconde lecture');
          window.dispatchEvent(new CustomEvent('tables-refreshed', { detail: { source: '' } }));
          await waitFor(() => projetsReads > 0, 'relecture après un enregistrement venu d\'ailleurs', 4000);
          await waitFor(() => !!slotOf('projet beta') && !!slotOf('projet beta').querySelector('tr.ih-tr'), 'la ligne reste affichée');
          assertEqual(page.state.rows, rowsBefore, 'l\'export n\'est pas relu');
          assertEqual(page.state.decisions, draftBefore, 'les choix du brouillon sont gardés');
        } finally { grist.getTable = realGet; }
        unloadPage();
      });
    });

    describe('la ligne d\'import du dossier, prêtée au détail', function () {
      const slotOf = key => byId('cg-stbl').querySelector(`[data-cg-embed="${key}"]`);
      const srow = key => byId('cg-stbl').querySelector(`[data-cg-srow="${key}"]`);
      const embedded = key => waitFor(() => { const slot = slotOf(key); return !!slot && !!slot.querySelector('tr.ih-tr') && !slot.querySelector('.cg-embed-wait'); }, `ligne d'import de ${key}`);
      const setSelect = (el, value) => { el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); };

      it('un dossier à régler s\'ouvre avec sa ligne, la vraie du tableau d\'import (cellules modifiables, barre « Écrire »), une seule à la fois ; elle revient à sa vue quand le détail se ferme', async function () {
        await loadPage(undefined, { embed: true });
        toStructureOpen();
        click(srow('projet beta'));
        await embedded('projet beta');
        const root = byId('ih-root');
        assertEqual(root.parentElement, slotOf('projet beta'), '#ih-root est prêté au détail');
        assertEqual(slotOf('projet beta').querySelectorAll('tr.ih-tr').length, 1, 'une seule ligne : ce dossier');
        assertTrue(!!slotOf('projet beta').querySelector('[data-ih-cell="projet beta|prog"]'), 'les cellules du tableau d\'import');
        assertTrue(!!slotOf('projet beta').querySelector('#ih-write-open'), 'la barre d\'écriture de l\'import');
        assertEqual(slotOf('projet beta').querySelector('.ih-tally') !== null, true, 'le compteur est présent mais masqué par la mise en page');
        // 07/12/2026 (Antoine : « ça laisse "rien à écrire" » sans dire pourquoi) : la note de la barre nomme la case de CE dossier qui reste à trancher, un bouton l'ouvre.
        assertIncludes(norm(slotOf('projet beta').querySelector('.ih-actions-bar .ih-note').textContent), 'À trancher : Programme', 'la note parle de ce dossier, pas de tout l\'import, et nomme la case à régler');
        assertEqual(slotOf('projet beta').querySelector('.ih-actions-bar [data-ih-todo]').getAttribute('data-ih-todo'), 'projet beta|prog', 'le bouton ouvre la case Programme de ce dossier');
        assertEqual(byId('view-import-historique').contains(root), false, 'la vue d\'import ne le contient plus');
        click(srow('projet epsilon'));
        await embedded('projet epsilon');
        assertEqual(slotOf('projet beta'), null, 'une seule ligne d\'import à la fois');
        assertEqual(byId('ih-root').parentElement, slotOf('projet epsilon'));
        assertEqual(norm(byId('cg-stbl').querySelector('tbody[data-cg-sgrp="projet beta"] [data-cg-sembed]').textContent), 'Modifier la ligne ici', 'Beta peut la reprendre');
        click(srow('projet epsilon'));
        assertEqual(slotOf('projet epsilon'), null);
        assertEqual(byId('ih-root').parentElement, byId('view-import-historique'), 'rendue à sa vue');
        unloadPage();
      });

      // 23/12/2026 : le message d'un geste (4,5 s) remplaçait pour de bon la note de la ligne prêtée par celle de tout l'import : les boutons « À trancher » disparaissaient.
      it('après le message d\'un geste, la note de la ligne prêtée retrouve ses boutons « À trancher » ; un message cite un titre tel quel, sans jamais l\'interpréter', async function () {
        await loadPage(undefined, { embed: true });
        toStructureOpen();
        click(srow('projet beta'));
        await embedded('projet beta');
        const note = () => slotOf('projet beta').querySelector('.ih-actions-bar .ih-note'), realTimeout = window.setTimeout;
        let end = null;
        window.setTimeout = (fn, delay, ...rest) => { if (delay === 4500) { end = fn; return 0; } return realTimeout(fn, delay, ...rest); };
        try { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true })); } finally { window.setTimeout = realTimeout; }
        assertEqual(note().textContent, 'Rien à annuler.', 'le message du geste');
        assertTrue(!!end, 'le message ne reste que quelques secondes');
        end();
        assertIncludes(norm(note().textContent), 'À trancher : Programme');
        assertFalse(note().classList.contains('visually-hidden'), 'dans la ligne prêtée, la note reste visible');
        assertEqual(note().querySelector('[data-ih-todo]').getAttribute('data-ih-todo'), 'projet beta|prog', 'le bouton est revenu');
        const state = window.ImportHistoriquePage.state;
        state.flash = 'Annulé : « Santé <b>numérique</b> & IA »'; window.ImportHistoriquePage.render();
        try { assertEqual(note().textContent, 'Annulé : « Santé <b>numérique</b> & IA »'); assertEqual(note().querySelector('b'), null, 'aucune balise créée'); }
        finally { state.flash = ''; window.ImportHistoriquePage.render(); }
        click(srow('projet beta'));
      });

      it('« Modifier la ligne ici » / « Masquer la ligne » prête et rend la ligne ; un redessin du tableau (filtre, pli d\'un programme) ne la perd pas', async function () {
        await loadPage();
        toStructureOpen();
        click(srow('projet beta'));
        assertEqual(slotOf('projet beta'), null, 'sans l\'ouverture automatique : pas de ligne tant qu\'on ne la demande pas');
        click(byId('cg-stbl').querySelector('tbody[data-cg-sgrp="projet beta"] [data-cg-sembed]'));
        await embedded('projet beta');
        click(sChip('todo'));
        await embedded('projet beta');
        assertEqual(byId('ih-root').parentElement, slotOf('projet beta'), 'toujours dans le détail après un filtre');
        click(sChip('todo'));
        click(pgOf('SAT'));
        assertEqual(slotOf('projet beta'), null, 'programme replié : le détail disparaît');
        assertEqual(byId('ih-root').parentElement, byId('view-import-historique'), 'la ligne est rendue à sa vue, pas détruite avec le tableau');
        click(pgOf('SAT'));
        await embedded('projet beta');
        click(byId('cg-stbl').querySelector('tbody[data-cg-sgrp="projet beta"] [data-cg-sembed]'));
        assertEqual(slotOf('projet beta'), null);
        assertEqual(byId('ih-root').parentElement, byId('view-import-historique'));
        unloadPage();
      });

      it('un choix fait dans la ligne d\'import (cellule Programme) recalcule la comparaison : triangle, bande et cartes ; Ctrl+Z dans l\'import le défait ; rien n\'est écrit dans Grist', async function () {
        await loadPage(undefined, { embed: true });
        toStructureOpen();
        click(srow('projet beta'));
        await embedded('projet beta');
        assertEqual(String(sCount('todo')), '2');
        assertTrue(!!srow('projet beta').querySelector('.cg-todo'), 'triangle sur Beta');
        const writes = window.__TEST_CALLS__.length;
        slotOf('projet beta').querySelector('[data-ih-cell="projet beta|prog"]').click();
        const select = document.querySelector('[data-ih-in="projet beta|prog"]');
        assertTrue(!!select, 'le panneau d\'édition s\'ouvre dans le détail');
        setSelect(select, 'SAT');
        document.querySelector('[data-ih-edit-ok]').click();
        await waitFor(() => !srow('projet beta').querySelector('.cg-todo'), 'triangle retiré');
        await embedded('projet beta');
        assertEqual(String(sCount('todo')), '1', 'la carte est recalculée');
        assertIncludes(norm(byId('cg-stbl').querySelector('tbody[data-cg-sgrp="projet beta"] .cg-imp').textContent), 'Prêt à écrire');
        assertEqual(byId('ih-root').parentElement, slotOf('projet beta'), 'la ligne est revenue à sa place après le redessin');
        assertEqual(window.__TEST_CALLS__.slice(writes).filter(call => /applyUserActions/.test(JSON.stringify(call)) && !/Brouillon/.test(JSON.stringify(call))).length, 0, 'aucune écriture de données dans Grist');
        window.ImportHistoriquePage.stepHistory('undo');
        await waitFor(() => !!srow('projet beta').querySelector('.cg-todo'), 'triangle de retour');
        unloadPage();
      });

      it('« Ouvrir dans l\'import » : l\'import s\'ouvre sur ce dossier seul, « ← Contrôle de gestion » y ramène, « Tout afficher » rend tout le tableau', async function () {
        await loadPage();
        const page = window.ImportHistoriquePage;
        let back = 0;
        const ok = await page.openOnDossier(['projet beta'], { label: 'Projet Beta', back: () => { back += 1; }, backLabel: 'Contrôle de gestion' });
        assertEqual(ok, true);
        const root = byId('ih-root');
        assertDeepEqual(Array.from(root.querySelectorAll('tr.ih-tr')).map(tr => tr.getAttribute('data-ih-entry')), ['projet beta'], 'une seule ligne');
        assertEqual(norm(byId('ih-back').textContent), '← Contrôle de gestion');
        assertIncludes(norm(root.querySelector('.ih-dossier').textContent), 'Dossier « Projet Beta »');
        click(root.querySelector('.ih-dossier [data-ih-clear-filters]'));
        assertTrue(byId('ih-root').querySelectorAll('tr.ih-tr').length > 1, 'tout le tableau');
        assertEqual(page.state.dossier, null);
        assertEqual(byId('ih-back'), null, 'sans dossier, plus de bouton de retour : le sous-header du Dashboard fait le retour');
        await page.openOnDossier(['projet beta'], { label: 'Projet Beta', back: () => { back += 1; }, backLabel: 'Contrôle de gestion' });
        click(byId('ih-back'));
        assertEqual(back, 1, 'le retour rappelle le contrôle de gestion');
        assertEqual(page.state.dossier, null);
        assertEqual(await page.openOnDossier(['dossier inconnu'], { label: 'x' }), false, 'dossier absent du tableau : rien n\'est filtré');
        unloadPage();
      });

      // 07/12/2026 (Antoine : « j'ai validé l'écriture, je reviens sur la ligne et je ne sais pas si la commande est partie ») : l'écriture lancée depuis la ligne prêtée dit toujours ce qui s'est passé.
      const editBetaProgramme = async () => {
        slotOf('projet beta').querySelector('[data-ih-cell="projet beta|prog"]').click();
        setSelect(document.querySelector('[data-ih-in="projet beta|prog"]'), 'SAT');
        document.querySelector('[data-ih-edit-ok]').click();
        await waitFor(() => !srow('projet beta').querySelector('.cg-todo'), 'triangle retiré');
        await embedded('projet beta');
      };
      const writeFromBar = () => {
        click(slotOf('projet beta').querySelector('#ih-write-open'));
        const box = byId('ih-ack'); box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true }));
        click(byId('ih-write'));
      };
      const stripOf = () => { const slot = slotOf('projet beta'); return slot ? slot.querySelector('.ih-embed-result') : null; };

      it('après « Écrire » depuis la ligne : une ligne de retour dit le nombre de projets écrits et le lot, le bilan s\'ouvre à la demande (pas tout seul), la ligne passe à « à jour »', async function () {
        await loadPage(undefined, { embed: true });
        toStructureOpen();
        click(srow('projet beta'));
        await embedded('projet beta');
        await editBetaProgramme();
        assertEqual(stripOf(), null, 'aucun retour tant que rien n\'est écrit');
        writeFromBar();
        await waitFor(() => !!stripOf(), 'retour de l\'écriture');
        await embedded('projet beta');
        const strip = stripOf();
        assertFalse(strip.classList.contains('is-error'), 'pas rouge : l\'écriture est passée (vert, ou orange quand le bilan relève un projet à vérifier) : ' + norm(strip.textContent));
        assertTrue(/[✓⚠] \d+ projets? écrits? dans Grist à \d{2}:\d{2}/.test(norm(strip.textContent)), 'nombre de projets écrits et heure : ' + norm(strip.textContent));
        assertIncludes(norm(strip.textContent), 'Lot ', 'le lot du journal');
        assertIncludes(norm(strip.textContent), 'sur', 'relu depuis Grist : N sur M à jour');
        assertEqual(byId('ih-bilan-pop'), null, 'le bilan flottant ne s\'ouvre pas tout seul dans une ligne prêtée');
        const open = strip.querySelector('[data-ih-bilan-pop]');
        assertEqual(norm(open.textContent), 'Voir le bilan');
        click(open);
        assertTrue(!!byId('ih-bilan-pop'), 'le bilan s\'ouvre au clic');
        assertIncludes(norm(byId('ih-bilan-pop').textContent), 'Dernière écriture');
        click(byId('ih-bilan-pop').querySelector('[data-ih-bilan-close]'));
        assertEqual(byId('ih-root').parentElement, slotOf('projet beta'), 'la ligne est restée dans le détail');
        click(stripOf().querySelector('[data-ih-embed-dismiss]'));
        assertEqual(stripOf(), null, 'la croix ferme le retour');
        unloadPage();
      });

      // Grist a changé pendant que la ligne restait ouverte : le montant d'une ligne OPE que l'écriture complète n'est plus celui lu.
      const changeGristBehindTheBack = () => window.CoreGrist.gristInstance.docApi.applyUserActions([['UpdateRecord', 'Lignes_OPE', 1, { Montant_attribue: 777 }]]);

      it('un tableau lu depuis plus de 10 minutes : si ce qui sera écrit n\'a pas changé, « Écrire » relit puis écrit, sans refus de plus', async function () {
        await loadPage(undefined, { embed: true });
        toStructureOpen();
        click(srow('projet beta'));
        await embedded('projet beta');
        await editBetaProgramme();
        window.ImportHistoriquePage.state.readAt = Date.now() - 11 * 60 * 1000;
        writeFromBar();
        await waitFor(() => !!stripOf(), 'retour de l\'écriture');
        const strip = stripOf();
        assertFalse(strip.classList.contains('is-error'), 'pas de refus : Grist n\'a pas changé : ' + norm(strip.textContent));
        assertTrue(/[✓⚠] \d+ projets? écrits? dans Grist/.test(norm(strip.textContent)), norm(strip.textContent));
        unloadPage();
      });

      it('un tableau lu depuis plus de 10 minutes, et ce qui sera écrit a changé dans Grist : rien n\'est écrit, la ligne de retour dit pourquoi (plus de refus silencieux) ; un second « Écrire » passe', async function () {
        await loadPage(undefined, { embed: true });
        toStructureOpen();
        click(srow('projet beta'));
        await embedded('projet beta');
        await editBetaProgramme();
        await changeGristBehindTheBack();
        window.ImportHistoriquePage.state.readAt = Date.now() - 11 * 60 * 1000;
        const writes = window.__TEST_CALLS__.length;
        writeFromBar();
        await waitFor(() => !!stripOf(), 'retour du refus');
        const strip = stripOf();
        assertTrue(strip.classList.contains('is-error'), 'rouge');
        assertIncludes(norm(strip.textContent), 'Rien n\'a été écrit');
        assertIncludes(norm(strip.textContent), 'plus de 10 minutes');
        assertIncludes(norm(strip.textContent), 'a changé', 'dit ce qui s\'est passé');
        assertEqual(strip.querySelector('[data-ih-bilan-pop]'), null, 'pas de bilan : rien n\'a été écrit');
        assertEqual(window.__TEST_CALLS__.slice(writes).filter(call => /applyUserActions/.test(JSON.stringify(call)) && !/Brouillon/.test(JSON.stringify(call))).length, 0, 'aucune écriture de données dans Grist');
        await embedded('projet beta');
        writeFromBar();
        await waitFor(() => !!stripOf() && !stripOf().classList.contains('is-error'), 'second écriture');
        assertTrue(/[✓⚠] \d+ projets? écrits?/.test(norm(stripOf().textContent)), 'le second « Écrire » écrit');
        unloadPage();
      });

      it('après une écriture réussie depuis la ligne, l\'application relit Grist et la comparaison se recalcule d\'elle-même (manquants, compteurs, bande) : plus besoin de recharger', async function () {
        await loadPage(undefined, { embed: true });
        toStructureOpen();
        click(srow('projet beta'));
        await embedded('projet beta');
        await editBetaProgramme();
        const missing = () => sCount('finMissing');
        const before = missing();
        assertTrue(before > 0, 'des financements manquent avant l\'écriture (OPE-GAMMA2 est à créer)');
        // Comme dans l'application : « project-created » relit les tables, puis le dit.
        let refreshed = 0;
        const count = () => { refreshed += 1; };
        // Une relecture lente (plus d'1,5 s : tables nombreuses, réseau) : le recalcul attend la fin de la relecture au lieu de tomber sur les anciennes données.
        const grist = window.CoreGrist, realLoad = grist.loadAllTables;
        grist.loadAllTables = async function () { await new Promise(resolve => setTimeout(resolve, 1500)); return realLoad.apply(this, arguments); };
        window.addEventListener('tables-refreshed', count);
        window.addEventListener('project-created', window.SuiviApp.refreshAfterProjectSaved);
        try {
          writeFromBar();
          await waitFor(() => !!stripOf(), 'retour de l\'écriture');
          await waitFor(() => refreshed > 0, 'relecture des tables de Grist', 6000);
          await waitFor(() => missing() < before, 'comparaison recalculée sur les données relues', 3000);
        } finally {
          window.removeEventListener('project-created', window.SuiviApp.refreshAfterProjectSaved);
          window.removeEventListener('tables-refreshed', count);
          grist.loadAllTables = realLoad;
        }
        assertTrue(missing() < before, 'moins de financements manquants une fois l\'OPE créée : ' + before + ' → ' + missing());
        unloadPage();
      });

      // Point 21 (07/12/2026, Antoine : « J'ai une action ; je clique, je valide, je reviens à "Écrire 1 projet". Erreur silencieuse, aucun feedback. ») : le cycle « Écrire » depuis le contrôle, pour un dossier
      // « inchangé » dont seule la description s'écrit : la bande et la barre disent « prêt » (jamais « à jour »), le retour de l'écriture se lit dans la ligne (succès, ou la raison exacte du refus de Grist),
      // l'application relit Grist, et la bande, la barre et le bouton redisent l'état réel (rien de périmé comme « Écrire 1 projet »).
      const deltaTables = () => ({
        Import_Financements: ROWS().concat([exp(60, 'Projet Delta', 'OPE-DELTA', 'InnovationS', { Description_du_projet: 'Description nouvelle' })]),
        Projets: PROJETS().concat([proj(9, 'Projet Delta', { Ligne_OPE: ['L', 30], Description_UB_Invest: 'Ancienne description' })]),
        Lignes_OPE: withAmounts().concat([lg(30, 'OPE-DELTA', { Montant_attribue: 1000, Date_ouverture_OPE: UTC(2024, 1, 1) })])
      });
      const deltaBand = () => norm(byId('cg-stbl').querySelector('tbody[data-cg-sgrp="projet delta"] .cg-impbar').textContent);
      const deltaNote = () => norm(slotOf('projet delta').querySelector('.ih-actions-bar .ih-note').textContent);
      const deltaStrip = () => { const slot = slotOf('projet delta'); return slot ? slot.querySelector('.ih-embed-result') : null; };
      const deltaButton = () => norm(slotOf('projet delta').querySelector('#ih-write-open').textContent);
      const openDelta = async () => {
        window.ImportHistoriquePage.resetState(); // le retour d'une écriture d'un test précédent ne doit pas être lu comme celui-ci
        await loadPage(deltaTables(), { embed: true, schema: true });
        toStructureOpen();
        click(srow('projet delta'));
        click(byId('cg-stbl').querySelector('[data-cg-sembed="projet delta"]'));
        await embedded('projet delta');
      };
      const writeDelta = () => {
        click(slotOf('projet delta').querySelector('#ih-write-open'));
        const box = byId('ih-ack'); box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true }));
        click(byId('ih-write'));
      };
      const descriptionOf = async () => (await window.CoreGrist.getTable('Projets')).find(item => item.id === 9).Description_UB_Invest;

      it('cycle « Écrire depuis le contrôle → retour visible et état cohérent » : un dossier inchangé dont seule la description s\'écrit est dit prêt, l\'écriture dit ce qui s\'est passé, la bande et la barre redisent « à jour »', async function () {
        await openDelta();
        const page = window.ImportHistoriquePage, delta = page.state.table.rows.find(row => row.entry.name === 'Projet Delta');
        assertEqual(delta.state, 'same', 'aucune case du tableau d\'import ne change');
        assertIncludes(delta.writes.join('|'), 'Description UB Invest', '« Écrire » écrit sa description');
        assertIncludes(deltaBand(), 'Prêt à écrire', 'la bande « Dans l\'import » : prêt, pas « à jour » : ' + deltaBand());
        assertIncludes(deltaBand(), 'Description UB Invest'); assertFalse(deltaBand().includes('rien à écrire'), deltaBand());
        assertIncludes(deltaNote(), 'Prêt'); assertFalse(deltaNote().includes('À jour'), deltaNote());
        assertEqual(deltaButton(), `Écrire ${page.state.table.toWrite} projets…`, 'le bouton compte les projets que « Écrire » touche');
        assertEqual(deltaStrip(), null, 'aucun retour tant que rien n\'est écrit');
        // Comme dans l'application : « project-created » relit les tables, puis le dit.
        let refreshed = 0;
        const count = () => { refreshed += 1; };
        window.addEventListener('tables-refreshed', count);
        window.addEventListener('project-created', window.SuiviApp.refreshAfterProjectSaved);
        try {
          writeDelta();
          await waitFor(() => !!deltaStrip(), 'retour de l\'écriture');
          await waitFor(() => refreshed > 0, 'relecture des tables de Grist', 6000);
          await embedded('projet delta');
          await waitFor(() => !!deltaStrip() && /^À jour/.test(deltaNote()), 'ligne redessinée après la relecture');
        } finally {
          window.removeEventListener('project-created', window.SuiviApp.refreshAfterProjectSaved);
          window.removeEventListener('tables-refreshed', count);
        }
        const line = norm(deltaStrip().textContent);
        assertFalse(deltaStrip().classList.contains('is-error') || deltaStrip().classList.contains('is-warn'), 'vert : ' + line);
        assertTrue(/✓ \d+ projets? écrits? dans Grist à \d{2}:\d{2}/.test(line), 'le retour reste lisible après la relecture de l\'application : ' + line);
        assertIncludes(line, 'relu :');
        assertEqual(await descriptionOf(), 'Description nouvelle', 'Grist a la description');
        assertIncludes(deltaBand(), 'À jour dans l\'import'); assertFalse(deltaBand().includes('Prêt'), deltaBand()); // la phrase « rien à écrire » n'est pas répétée dans la bande : la pastille et la note de la ligne le disent
        assertEqual(deltaNote(), 'À jour : rien à écrire pour ce dossier.');
        assertEqual(deltaButton(), 'Rien à écrire', 'plus d\'« Écrire N projets » périmé');
        unloadPage();
      });

      it('cycle « Écrire depuis le contrôle → retour visible et état cohérent » : Grist refuse l\'écriture, la ligne dit la raison exacte (rouge), la bande et la barre restent « prêt », un nouvel essai passe', async function () {
        await openDelta();
        const api = window.CoreGrist.gristInstance.docApi, original = api.applyUserActions, reason = 'colonne Description_UB_Invest non écrivable : c\'est une formule';
        api.applyUserActions = function (actions, ...rest) {
          if (actions.some(action => action[0] === 'UpdateRecord' && action[1] === 'Projets' && action[3] && 'Description_UB_Invest' in action[3])) return Promise.reject(new Error(reason));
          return original.call(api, actions, ...rest);
        };
        try {
          writeDelta();
          await waitFor(() => !!deltaStrip() && !!window.ImportHistoriquePage.state.bilan && !window.ImportHistoriquePage.state.writing, 'retour du refus');
        } finally { api.applyUserActions = original; }
        const line = norm(deltaStrip().textContent);
        assertTrue(deltaStrip().classList.contains('is-error'), 'rouge : ' + line);
        assertIncludes(line, '✕'); assertIncludes(line, 'colonne Description_UB_Invest non écrivable', 'la raison exacte : ' + line);
        assertEqual(await descriptionOf(), 'Ancienne description', 'rien n\'a été écrit');
        assertIncludes(deltaBand(), 'Prêt à écrire'); assertIncludes(deltaNote(), 'Prêt');
        assertTrue(/^Écrire \d+ projets…$/.test(deltaButton()), 'il reste à écrire : ' + deltaButton());
        writeDelta();
        await waitFor(() => !!deltaStrip() && !deltaStrip().classList.contains('is-error') && !window.ImportHistoriquePage.state.writing, 'le nouvel essai passe');
        assertTrue(/✓ \d+ projets? écrits?/.test(norm(deltaStrip().textContent)), norm(deltaStrip().textContent));
        assertEqual(await descriptionOf(), 'Description nouvelle');
        unloadPage();
      });

      // Le cycle complet (Antoine, 07/12/2026 : « tant qu'à faire des tests un peu plus généralistes pour éviter les allers-retours ») : on écrit depuis le contrôle, l'application relit Grist, la comparaison se
      // recalcule : plus aucun écart corrigé ne doit rester affiché, ni côté Dashboard ni côté UB Invest, ni sur la ligne du projet ni sur celle du programme.
      const gapsOf = model => model.programmes.flatMap(group => group.projects.map(node => ({
        name: node.name, status: node.status, programme: node.programmeGap ? node.programmeGap.kind : '', opes: node.opes.filter(ope => ope.state !== 'ok' && ope.state !== 'projet-absent' && ope.state !== 'sans-numero').map(ope => `${ope.code}:${ope.state}`),
        extra: node.extraOpes.map(item => item.code), fixes: node.fixes.map(fix => `${fix.gap}:${fix.tone}`), amounts: node.project ? [node.gristAtt, node.ubAtt] : null, imp: node.imp.status
      })));

      it('cycle complet « Écrire depuis le contrôle → relecture → recalcul » : projet absent créé, montant, OPE manquantes créées et reliées, OPE en trop retirée, programme corrigé, projet créé sous un parent : plus aucun de ces écarts n\'est affiché, côtés Dashboard et UB Invest, lignes du projet et du programme', async function () {
        // Epsilon : projet absent (programme connu) ; Eta : projet absent, créé comme prolongation d'Alpha (parent) ; Alpha : montant différent ; Gamma : OPE absente / à relier / partagée ; Beta : programme et OPE en trop.
        const rows = ROWS().map(row => (row.Projet === 'Projet Epsilon' ? Object.assign({}, row, { Programme: 'FARE' }) : row)).concat([exp(60, 'Projet Eta', 'OPE-ETA', 'InnovationS', { Programme: 'FARE' })]);
        // Les lignes OPE de Grist portent 77 000 € chacune : tous les montants diffèrent de l'export avant l'écriture, et l'import les réécrit (somme des lignes d'export de chaque N° OPE).
        // OPE-RH reste portée par Projet Orphelin quand Gamma la reçoit : elle devient PARTAGÉE, et se compare part contre part (budget saisi dans le projet, par rang d'OPE). L'import n'écrit pas ces budgets : Gamma
        // les a saisis (770 € par rang), comme un utilisateur qui remplit sa fiche projet.
        const budgets = { c2026_M10_Fonctionnement: 1000, c2026_M10_Fonctionnement_2: 1000, c2026_M10_Fonctionnement_3: 1000, c2026_M10_Fonctionnement_4: 1000 };
        await loadPage({ Import_Financements: rows, Projets: PROJETS().map(item => (item.id === 3 ? Object.assign({}, item, budgets) : item)), Lignes_OPE: LIGNES().map(line => Object.assign({}, line, { Montant_attribue: 100000, Attribue_2025: 100000, totalCPConsomme: 1000, Consomme_AE: 2000 })) }, { embed: true, schema: true });
        toStructureOpen();
        click(srow('projet beta'));
        await embedded('projet beta');
        await editBetaProgramme(); // Beta : programme « SAT » dans l'export, « FARE » dans Grist
        await window.ImportHistoriquePage.applyChoices('retirer OPE-BETA-X et créer Eta sous Alpha', stores => {
          stores.edits.set(window.ImportSensInverse.dropKey(2, 5), 'remove');
          stores.decisions.set('projet eta', { mode: 'child', parentId: 1 });
          return true;
        });
        const find = (list, name) => list.find(item => item.name === name);
        await waitFor(() => { const eta = find(gapsOf(CG().state.sLast), 'Projet Eta'); return !!eta && eta.status === 'missing'; }, 'la comparaison prend en compte les choix posés');
        const before = gapsOf(CG().state.sLast);
        assertEqual(find(before, 'Projet Epsilon').status, 'missing', 'avant : Epsilon absent du Dashboard');
        assertEqual(find(before, 'Projet Eta').status, 'missing', 'avant : Eta absent du Dashboard');
        assertTrue(find(before, 'Projet Alpha').amounts[0] !== find(before, 'Projet Alpha').amounts[1], 'avant : le montant d\'Alpha diffère');
        assertDeepEqual(find(before, 'Projet Gamma').opes, ['OPE-GAMMA2:absente', 'OPE-FREE:a-relier', 'OPE-RH:autre'], 'avant : trois OPE à régler chez Gamma');
        assertDeepEqual([find(before, 'Projet Beta').programme, find(before, 'Projet Beta').extra], ['different', ['OPE-BETA-X']], 'avant : Beta en écart de programme, avec une OPE en trop');
        assertTrue(String(sCount('missing')) !== '0' && String(sCount('finMissing')) !== '0', 'avant : des compteurs allumés');
        // Comme dans l'application : « project-created » relit les tables et les données d'import, puis le dit.
        // Stockage local bloqué (iframe de Grist, navigation privée) : le Dashboard ne connaît le brouillon que par la copie de Grist (Import_Brouillon), relue avec les tables. C'est le cas qui laissait « Frugal Lab »
        // « absent du Dashboard » après son écriture : le brouillon d'avant (« créer ») était encore celui du contrôle.
        const W = window.ImportWaitingLogic, realLocal = W.readLocalDraft;
        await window.ImportHistoriquePage.flushDraft();
        await window.DashboardPage.reloadImportData(); // le brouillon de Grist, tel qu'il est avant l'écriture
        W.readLocalDraft = () => null;
        window.addEventListener('project-created', window.SuiviApp.refreshAfterProjectSaved);
        let refreshed = 0; const count = () => { refreshed += 1; }; window.addEventListener('tables-refreshed', count);
        try {
          writeFromBar();
          await waitFor(() => !!stripOf(), 'retour de l\'écriture');
          await waitFor(() => refreshed > 0, 'relecture des tables de Grist', 6000);
          await waitFor(() => !byId('cg-stbl').querySelector('.cg-pill.is-b') || !/Absent de Grist/.test(byId('cg-stbl').textContent), 'comparaison recalculée', 4000);
        } finally { W.readLocalDraft = realLocal; window.removeEventListener('project-created', window.SuiviApp.refreshAfterProjectSaved); window.removeEventListener('tables-refreshed', count); }
        const model = CG().state.sLast, after = gapsOf(model);
        assertIncludes(norm(stripOf().textContent), '5 projets écrits');
        after.forEach(item => {
          assertEqual(item.status, 'found', `${item.name} : retrouvé dans le Dashboard`);
          assertEqual(item.programme, '', `${item.name} : plus d'écart de programme`);
          assertDeepEqual(item.opes, [], `${item.name} : plus d'OPE à créer, relier ou rattacher`);
          assertDeepEqual(item.extra, [], `${item.name} : plus d'OPE en trop`);
          assertEqual(item.imp, 'same', `${item.name} : à jour dans l'import`);
          assertEqual(item.amounts[0], item.amounts[1], `${item.name} : le même attribué des deux côtés`);
          assertDeepEqual(item.fixes.filter(fix => fix !== 'financeur:choice'), [], `${item.name} : aucun correctif encore proposé (seul « Retirer IdEx du bailleur » reste possible)`);
        });
        assertEqual(after.length, 5);
        assertDeepEqual([model.counts.projects.missing, model.counts.projects.programmeGap, model.counts.financements.missing, model.counts.financements.extraOpes, model.counts.imp.todo], [0, 0, 0, 0, 0], 'les cartes sont recalculées');
        assertDeepEqual([model.counts.fixes.auto, model.counts.fixes.choice, model.counts.fixes.done], [0, 1, 0], 'plus de correctif auto ou posé ; reste « Retirer IdEx » à choisir, rien à la main');
        // Ce que l'écran montre : côté Dashboard (projet retrouvé, attribué) et côté UB Invest, ligne du projet comme ligne du programme.
        const table = byId('cg-stbl');
        if (srow('projet beta').getAttribute('aria-expanded') !== 'true') click(srow('projet beta'));
        assertDeepEqual(Array.from(table.querySelectorAll('[data-cg-fix]')).map(button => norm(button.textContent)), ['Prendre UB Invest : retirer IdEx'], 'un seul bouton à l\'écran : le bailleur en trop');
        // Seul reste l'IdEx noté sur OPE-BETA que l'export ne cite pas : un bouton le retire (le widget ne le retire jamais sans qu'on le demande).
        assertDeepEqual(Array.from(table.querySelectorAll('.cg-pill.is-w, .cg-pill.is-b')).map(item => [item.closest('tr').getAttribute('data-cg-srow'), norm(item.textContent)]), [['projet beta', '1 en trop']], 'aucune pastille d\'écart ni d\'absence, sauf le bailleur en trop de Beta');
        assertEqual(table.querySelectorAll('.cg-todo').length, 0, 'aucun triangle « à régler dans l\'import »');
        // Un programme n'est jamais plus rassurant que son pire projet (08/12/2026) : celui de Beta, qui garde son bailleur en trop (≠), porte le ≠ ; les autres gardent leur ✓.
        table.querySelectorAll('tr.cg-prog').forEach(row => {
          const hasBeta = !!row.closest('tbody.cg-pg').nextElementSibling && Array.from(programmeKids(row)).some(kid => kid.getAttribute('data-cg-sgrp') === 'projet beta');
          assertEqual(norm(row.querySelector('.cg-mid').textContent), hasBeta ? '≠' : '✓', `programme ${row.getAttribute('data-cg-spg')} : ${hasBeta ? '≠ (un projet dessous a un écart)' : '✓ des deux côtés'}`);
        });
        table.querySelectorAll('tr.cg-main').forEach(row => {
          assertEqual(norm(row.querySelector('.cg-mid').textContent), row.getAttribute('data-cg-srow') === 'projet beta' ? '≠' : '✓', `${row.getAttribute('data-cg-srow')} : ✓ (Beta garde son bailleur en trop, à la main : ≠)`);
          const cells = row.querySelectorAll('td');
          assertEqual(norm(cells[1].textContent), norm(cells[5].textContent), `${row.getAttribute('data-cg-srow')} : même attribué de chaque côté`);
        });
        assertEqual(String(sCount('missing')), '0');
        assertEqual(String(sCount('finMissing')), '0');
        unloadPage();
      });

      it('le retour d\'une écriture ne suit pas sous un autre dossier ; une relecture en cours est attendue, pas doublée', async function () {
        await loadPage(undefined, { embed: true });
        toStructureOpen();
        click(srow('projet beta'));
        await embedded('projet beta');
        await editBetaProgramme();
        await changeGristBehindTheBack();
        window.ImportHistoriquePage.state.readAt = Date.now() - 11 * 60 * 1000;
        writeFromBar();
        await waitFor(() => !!stripOf(), 'retour du refus');
        click(srow('projet epsilon'));
        await embedded('projet epsilon');
        assertEqual(slotOf('projet epsilon').querySelector('.ih-embed-result'), null, 'le message de Beta ne se lit pas sous Epsilon');
        const page = window.ImportHistoriquePage, grist = window.CoreGrist, real = grist.getTable;
        let reads = 0;
        grist.getTable = function (name) { if (name === page.SOURCE_TABLE) reads += 1; return real.apply(this, arguments); };
        try {
          const loading = page.load();
          const mounted = page.embedRow(slotOf('projet epsilon'), 'projet epsilon', {});
          await Promise.all([loading, mounted]);
        } finally { grist.getTable = real; }
        assertEqual(reads, 1, 'une seule lecture de ' + page.SOURCE_TABLE + ' : l\'affichage attend la lecture en cours');
        unloadPage();
      });

      it('ouvrir l\'import (menu, Alt+Maj+I, « Ouvrir dans l\'import ») rend la ligne à sa vue et affiche de nouveau tout le tableau', async function () {
        await loadPage(undefined, { embed: true });
        toStructureOpen();
        click(srow('projet beta'));
        await embedded('projet beta');
        await window.ImportHistoriquePage.open();
        assertEqual(byId('ih-root').parentElement, byId('view-import-historique'));
        assertEqual(window.ImportHistoriquePage.state.embed, null);
        assertEqual(window.ImportHistoriquePage.state.dossier, null, 'plus de filtre sur le dossier');
        assertEqual(window.ImportHistoriquePage.state.filter, 'all');
        assertTrue(byId('ih-root').querySelectorAll('tr.ih-tr').length > 1, 'tout le tableau');
        unloadPage();
      });
    });

    it('un dossier sans aucun écart est coché des deux côtés', async function () {
      await loadPage({ Import_Financements: [exp(1, 'Projet Gamma', 'OPE-GAMMA', 'InnovationS')] });
      toStructureOpen();
      const row = byId('cg-stbl').querySelector('[data-cg-srow="projet gamma"]');
      assertEqual(norm(row.children[2].textContent), '✓');
      assertIncludes(norm(row.children[6].textContent), 'OK');
      click(row);
      const rows = Array.from(byId('cg-stbl').querySelectorAll('tbody[data-cg-sgrp="projet gamma"] tr.cg-sd'));
      assertEqual(rows.length, 2, 'la ligne OPE, puis le bandeau d\'une seule ligne');
      assertIncludes(norm(rows[1].textContent), 'Aucun écart', 'le bandeau dit « Aucun écart »');
      assertIncludes(norm(rows[1].textContent), 'Dans l\'import', 'et l\'état de l\'import, sur la même ligne');
      assertEqual(norm(rows[0].querySelector('.cg-mid').textContent), '✓');
      unloadPage();
    });

    // Règle permanente d'Antoine (07/12/2026 : « OPE non clicable ? sans déconner ») : toute OPE et tout projet affiché ouvre sa modale, des deux côtés (Grist et UB Invest), dans toute la page.
    // On lit TOUS les textes affichés : un N° OPE ou le nom d'un projet qui n'est pas dans un bouton (ou un lien) fait échouer le test. Seuls les libellés d'action (« Relier OPE-FREE au projet »)
    // ne sont pas des références : ils disent quoi faire, et le N° OPE est cliquable juste à côté.
    describe('chaque OPE et chaque projet affiché est cliquable sur la page', function () {
      const CODE = /\bOPE-[A-Z0-9]+(?:-[A-Z0-9]+)*\b/;
      const LABELS = () => PROJETS().map(row => row.Acronyme).concat(['Projet Epsilon']);
      const unclickable = root => {
        const bad = [], walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const text = norm(node.nodeValue), el = node.parentElement;
          if (!text || !el || el.closest('button, a, [data-cg-ope-open], [data-cg-project], [data-cg-simport], .cg-flabel, .cg-fdone, thead, .cg-legend')) continue;
          const labelHit = LABELS().find(label => new RegExp(`(^|[^\\w])${label}($|[^\\w])`).test(text));
          if (CODE.test(text) || labelHit) bad.push(`« ${text} » (${el.className || el.tagName})`);
        }
        return bad;
      };
      it('vue Structure, tous les projets dépliés : lignes, deux côtés, bandeau, phrases du détail, tableau « seulement dans le Dashboard »', async function () {
        await loadPage();
        toStructureOpen();
        Array.from(byId('cg-stbl').querySelectorAll('tr.cg-main')).forEach(row => click(row));
        assertTrue(byId('cg-stbl').querySelectorAll('tr.cg-sd').length >= 8, 'garde-fou : les détails sont ouverts');
        assertTrue(byId('cg-stbl').querySelectorAll('.cg-ref').length >= 20, 'garde-fou : des références sont à l\'écran (' + byId('cg-stbl').querySelectorAll('.cg-ref').length + ')');
        assertDeepEqual(unclickable(byId('cg-stbl')), [], 'rien d\'affiché n\'est un texte mort');
        assertDeepEqual(unclickable(byId('cg-root').querySelector('#cg-h-extra').parentElement), [], 'le tableau du bas aussi');
        unloadPage();
      });

      it('vue Montants, lignes dépliées', async function () {
        await loadPage();
        click(byId('cg-root').querySelector('[data-cg-view="montants"]'));
        click(byId('cg-root').querySelector('[data-cg-pgall]')); // les programmes sont repliés à l'ouverture : « Tout déplier »
        Array.from(byId('cg-root').querySelectorAll('tr.cg-main[data-cg-row]')).slice(0, 6).forEach(row => click(row));
        assertTrue(byId('cg-root').querySelectorAll('tr.cg-main[data-cg-row] .cg-ref').length >= 6, 'garde-fou : des références dans les lignes');
        assertDeepEqual(unclickable(byId('cg-root').querySelector('.cg-tbl table')), [], 'N° OPE et projets cliquables dans le tableau');
        unloadPage();
      });

      it('un clic sur une référence ouvre sa modale (OPE : la ligne OPE de Grist ; projet : sa fiche ; absent de Grist : son dossier dans l\'import) sans déplier ni replier la ligne', async function () {
        await loadPage();
        toStructureOpen();
        const modalOpe = window.openEditOpeModal, modalProject = window.ProjectModal && window.ProjectModal.open, openedOpe = [], openedProject = [];
        window.openEditOpeModal = id => openedOpe.push(id);
        if (window.ProjectModal) window.ProjectModal.open = row => openedProject.push(row.Acronyme);
        try {
          const project = byId('cg-stbl').querySelector('tr.cg-main[data-cg-srow="projet gamma"]');
          click(project.querySelector('td.cg-lc .cg-ref'));
          assertDeepEqual(openedProject, ['Projet Gamma'], 'l\'acronyme du projet ouvre sa fiche');
          assertEqual(project.getAttribute('aria-expanded'), 'false', 'sans déplier la ligne');
          click(project.querySelector('td.cg-rc .cg-ref'));
          assertDeepEqual(openedProject, ['Projet Gamma', 'Projet Gamma'], 'le titre de l\'export ouvre le projet de Grist qui lui correspond');
          click(project);
          const group = byId('cg-stbl').querySelector('tbody[data-cg-sgrp="projet gamma"]');
          click(group.querySelector('tr.cg-sd td.cg-lc .cg-ref'));
          assertEqual(openedOpe.length, 1, 'le N° OPE du côté Grist ouvre sa ligne OPE');
          assertEqual(typeof openedOpe[0], 'number');
          click(group.querySelector('tr.cg-sd td.cg-rc .cg-ref'));
          assertEqual(openedOpe.length, 2, 'celui du côté UB Invest aussi');
          assertEqual(project.getAttribute('aria-expanded'), 'true', 'la ligne reste dépliée');
          // Une OPE que Grist ne connaît pas encore : son dossier dans l'import (il n'y a pas de ligne OPE à ouvrir).
          const absent = Array.from(group.querySelectorAll('tr.cg-sd:not(.cg-sw)')).find(row => /OPE-GAMMA2/.test(row.textContent)).querySelector('td.cg-rc .cg-ref');
          assertEqual(absent.getAttribute('data-cg-simport'), 'projet gamma', 'OPE absente de Grist : le dossier dans l\'import');
        } finally { window.openEditOpeModal = modalOpe; if (window.ProjectModal) window.ProjectModal.open = modalProject; }
        unloadPage();
      });

      it('le bandeau du projet déplié tient sur UNE ligne et vient après les OPE (Antoine, 07/12/2026)', async function () {
        await withLayout1100(async () => {
          await loadPage({ Import_Financements: [exp(1, 'Projet Gamma', 'OPE-GAMMA', 'InnovationS')] });
          toStructureOpen();
          click(byId('cg-stbl').querySelector('[data-cg-srow="projet gamma"]'));
          const group = byId('cg-stbl').querySelector('tbody[data-cg-sgrp="projet gamma"]');
          const rows = Array.from(group.children);
          assertEqual(rows[0].className.includes('cg-main'), true);
          assertEqual(rows[1].className.includes('cg-sw'), false, 'la ligne qui suit le projet est une OPE, pas le bandeau');
          const band = rows[rows.length - 1];
          assertTrue(band.classList.contains('cg-sw'), 'le bandeau est en dernier');
          assertEqual(band.querySelectorAll('section').length, 1, 'un seul bandeau (pas de carte « Aucun écart » à part)');
          const bar = band.querySelector('.cg-impbar'), kids = Array.from(bar.children).filter(el => el.getBoundingClientRect().width > 0);
          const centers = kids.map(el => el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2);
          assertTrue(Math.max(...centers) - Math.min(...centers) <= 4, 'tout le bandeau est sur la même ligne (écart de centres : ' + (Math.max(...centers) - Math.min(...centers)).toFixed(1) + ' px sur ' + kids.length + ' éléments)');
          assertTrue(bar.getBoundingClientRect().height <= 60, 'une ligne de ' + Math.round(bar.getBoundingClientRect().height) + ' px');
          const probe = document.createElement('i'); probe.style.background = 'var(--surface)'; document.body.appendChild(probe);
          assertEqual(getComputedStyle(band.querySelector('section')).backgroundColor, getComputedStyle(probe).backgroundColor, 'fond blanc (celui des cartes)'); probe.remove();
          unloadPage();
        });
      });
    });

    it('un projet absent du Dashboard le dit sans inventer de projet ; en bas de page, ce que Grist porte sans dossier d\'export', async function () {
      await loadPage();
      toStructureOpen();
      const row = byId('cg-stbl').querySelector('[data-cg-srow="projet epsilon"]');
      assertIncludes(norm(row.textContent), 'Absent de Grist');
      click(row);
      assertIncludes(norm(byId('cg-stbl').querySelector('tr.cg-sw[data-cg-sd="projet epsilon"]').textContent), 'Projet absent de Grist');
      assertEqual(byId('cg-stbl').querySelector('tbody[data-cg-sgrp="projet epsilon"]').querySelector('[data-cg-project]'), null, 'pas de projet à ouvrir');
      const opeRow = byId('cg-stbl').querySelectorAll('tbody[data-cg-sgrp="projet epsilon"] tr.cg-sd')[0];
      assertIncludes(norm(opeRow.querySelector('.cg-rc').textContent), 'OPE-NEW', 'le financement d\'UB Invest est là, à droite');
      assertEqual(norm(opeRow.querySelector('.cg-lc').textContent), '—', 'rien en face, à gauche');
      const extra = norm(byId('cg-root').querySelector('#cg-h-extra').parentElement.textContent);
      assertIncludes(extra, 'Projet Orphelin');
      assertIncludes(extra, 'OPE-ORPH, OPE-RH');
      assertIncludes(extra, 'ORPH');
      unloadPage();
    });

    it('« Ouvrir dans l\'import » ouvre l\'import sur ce dossier seul, avec un retour au contrôle de gestion ; sans cette fonction, il se rabat sur le Dashboard', async function () {
      await loadPage();
      toStructureOpen();
      click(byId('cg-stbl').querySelector('[data-cg-srow="projet epsilon"]'));
      const page = window.ImportHistoriquePage, original = page.openOnDossier, calls = [];
      page.openOnDossier = (keys, options) => { calls.push([keys, options]); return Promise.resolve(true); };
      try {
        const button = byId('cg-stbl').querySelector('tr[data-cg-sd="projet epsilon"] .cg-impgo');
        assertEqual(norm(button.textContent), 'Ouvrir dans l\'import');
        click(button);
        await wait(30);
        assertEqual(calls.length, 1);
        assertDeepEqual(calls[0][0], ['projet epsilon']);
        assertEqual(calls[0][1].label, 'Projet Epsilon');
        // Le retour ramène au contrôle de gestion (sans le fermer s'il l'est déjà).
        assertEqual(typeof calls[0][1].back, 'function');
        page.openOnDossier = undefined;
        const dash = window.DashboardPage, fallback = dash.openImportOn, seen = [];
        dash.openImportOn = keys => { seen.push(keys); };
        try { click(button); await wait(30); } finally { dash.openImportOn = fallback; }
        assertDeepEqual(seen, [['projet epsilon']], 'repli : l\'ouverture du Dashboard');
      } finally { page.openOnDossier = original; unloadPage(); }
    });

    it('revenir à « Montants » retrouve le tableau par N° OPE ; la vue Structure garde ses filtres d\'une visite à l\'autre', async function () {
      await loadPage();
      toStructureOpen();
      click(sChip('missing'));
      click(byId('cg-root').querySelector('[data-cg-view="montants"]'));
      assertTrue(!!byId('cg-tbl').querySelector('tr.cg-prog') && !!byId('cg-tbl').querySelector('tr.cg-tot'), 'tableau par N° OPE (programmes repliés, total en première ligne)');
      assertTrue(!!byId('cg-root').querySelector('[data-subnav-fin]'));
      toStructureOpen();
      assertEqual(sChip('missing').getAttribute('aria-checked'), 'true');
      assertDeepEqual(srows(), ['projet epsilon']);
      unloadPage();
    });

    it('lecture seule (rien n\'est écrit) ; sans export d\'UB Invest, un message clair et aucune erreur', async function () {
      await loadPage();
      toStructureOpen();
      const writes = window.__TEST_CALLS__.filter(call => /^(Add|Update|Remove|BulkAdd|BulkUpdate)/.test(call.action || call.type || ''));
      assertEqual(writes.filter(call => call.table !== 'Preferences_Widget').length, 0, 'lecture seule');
      unloadPage();
      await loadPage({ Import_Financements: [] });
      toStructureOpen();
      assertIncludes(norm(byId('cg-root').textContent), 'Aucun fichier d\'UB Invest dans Grist');
      assertEqual(byId('cg-stbl'), null);
      unloadPage();
    });
  });
  // Doublons de Projets (point 14, 07/12/2026) — Antoine : pas d'onglet « Doublons » ; une anomalie comme les autres sur la ligne du projet, avec son correctif « Fusionner… ».
  // 07/12/2026 (Antoine : « d'où ça apparaît vert ? rien ne correspond, le nom n'est pas le même, le budget n'est pas le même ») : à l'écran, un dossier retrouvé par son N° OPE mais dont le nom ou le montant diffère
  // n'a JAMAIS la coche verte (ni sur sa ligne, ni sur celle de son OPE) : un ≠ orange, une pastille qui dit quoi, et la ligne « Nom différent » / « montant attribué » dans le détail.
  describe('Page Contrôle de gestion — vue « Structure » : jamais de coche verte sur un nom ou un montant différent', function () {
    const tables = (exportName, grist, exported) => ({
      Programmes: [{ id: 1, Programme: 'FARE' }], Structures: [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire un' }], Grands_Programmes: [{ id: 1, Nom: 'InnovationS' }],
      Projets: [proj(1, 'Science et formation', { Ligne_OPE: ['L', 1] })],
      Lignes_OPE: [lg(1, 'OPE-SEF', { Montant_attribue: grist, Attribue_2025: grist, totalCPConsomme: 0, Consomme_AE: 0 })],
      Import_Financements: [exp(1, exportName, 'OPE-SEF', 'InnovationS', { Montant_attribue: exported })]
    });
    const withLayout1100 = fn => fn(); // les coches et pastilles sont lues dans le DOM : aucune mesure, donc aucun CSS à injecter
    const srow = key => byId('cg-stbl').querySelector(`[data-cg-srow="${key}"]`);
    const glyphs = () => {
      const row = byId('cg-stbl').querySelector('tr.cg-main');
      const ope = byId('cg-stbl').querySelector('tr.cg-sd:not(.cg-sw) td.cg-mid .cg-gl');
      return { project: norm(row.querySelector('td.cg-mid .cg-gl').textContent), projectTone: row.querySelector('td.cg-mid .cg-gl').className, ope: ope ? norm(ope.textContent) : null, pills: Array.from(row.querySelectorAll('.cg-pill')).map(pill => norm(pill.textContent)) };
    };
    it('même nom, même montant : ✓ vert sur le projet et sur son OPE (garde-fou : la coche existe toujours quand tout concorde)', async function () {
      await withLayout1100(async () => {
        await loadPage(tables('Science et formation', 3210, 3210));
        toStructureOpen();
        click(srow('science et formation'));
        const got = glyphs();
        assertEqual(got.project, '✓', 'projet conforme'); assertTrue(/is-ok/.test(got.projectTone));
        assertEqual(got.ope, '✓', 'OPE conforme');
        assertDeepEqual(got.pills.filter(text => /Nom|Montant/.test(text)), [], 'aucune pastille de valeur');
        assertEqual(String(sCount('valeurs')), '0');
        unloadPage();
      });
    });
    it('le cas d\'Antoine, nom ET montant différents : ≠ orange sur le projet et sur l\'OPE, pastille « Acronyme et montant », deux lignes dans le détail, puce « Acronyme ou montant différent » = 1', async function () {
      await withLayout1100(async () => {
        await loadPage(tables('Science et formation Rencontre', 3210, 555));
        toStructureOpen();
        const row = srow('science et formation rencontre');
        click(row);
        const got = glyphs();
        assertEqual(got.project, '≠', 'jamais ✓'); assertTrue(/is-warn/.test(got.projectTone) && !/is-ok/.test(got.projectTone), 'orange, pas vert : ' + got.projectTone);
        assertEqual(got.ope, '≠', 'la coche de l\'OPE non plus');
        assertTrue(got.pills.includes('Acronyme et montant'), 'la pastille dit quoi : ' + got.pills.join(' | '));
        const detail = norm(byId('cg-stbl').textContent);
        assertIncludes(detail, 'Acronyme différent'); assertIncludes(detail, 'montant attribué');
        assertEqual(String(sCount('valeurs')), '1');
        click(sChip('valeurs'));
        assertDeepEqual(srows(), ['science et formation rencontre'], 'le filtre retient ce dossier');
        unloadPage();
      });
    });
    it('un seul des deux écarts suffit : l\'acronyme seul, puis le montant seul, donnent chacun ≠ et la bonne pastille', async function () {
      await withLayout1100(async () => {
        await loadPage(tables('Science et formation Rencontre', 3210, 3210));
        toStructureOpen(); click(srow('science et formation rencontre'));
        let got = glyphs();
        assertEqual(got.project, '≠'); assertTrue(got.pills.includes('Acronyme différent'), got.pills.join(' | '));
        assertEqual(got.ope, '✓', 'le montant concorde : la coche de l\'OPE reste');
        unloadPage();
        await loadPage(tables('Science et formation', 3210, 555));
        toStructureOpen(); click(srow('science et formation'));
        got = glyphs();
        assertEqual(got.project, '≠'); assertTrue(got.pills.includes('Montant différent'), got.pills.join(' | '));
        assertEqual(got.ope, '≠');
        unloadPage();
      });
    });

    // Antoine (08/12) : « le nom a l'air le même, il a été tronqué par le widget lui-même » : un acronyme coupé à 40 caractères n'est ni conforme (✓) ni un écart de nom (≠) : signe gris ≈.
    it('un acronyme coupé à 40 caractères par l\'import : ≈ gris (ni ✓ ni ≠), pastille « Acronyme coupé », bouton « Prendre UB Invest : nom complet » ; jamais « Acronyme différent »', async function () {
      await withLayout1100(async () => {
        const FULL = '2025_INSTITUT EVERING_Création de portraits de la recherche', CUT = window.ImportHistoriqueLogic.legacyAcronyme(FULL);
        const data = tables(FULL, 3210, 3210); data.Projets = [proj(1, CUT, { Projet: FULL, Ligne_OPE: ['L', 1] })]; // l'import coupait l'acronyme seulement : le titre complet était écrit en entier
        await loadPage(data);
        toStructureOpen();
        const key = window.ImportHistoriqueLogic.normalize(FULL);
        click(srow(key));
        const got = glyphs();
        assertEqual(got.project, '≈', 'un signe gris, pas ✓ ni ≠'); assertTrue(/is-mute/.test(got.projectTone) && !/is-ok|is-warn/.test(got.projectTone), got.projectTone);
        assertTrue(got.pills.includes('Acronyme coupé'), 'la pastille le dit : ' + got.pills.join(' | '));
        assertTrue(!got.pills.some(text => /Acronyme (différent|identique)/.test(text)), 'jamais « Acronyme différent » : ' + got.pills.join(' | '));
        assertTrue(Array.from(byId('cg-stbl').querySelectorAll('[data-cg-fix]')).some(item => /Prendre UB Invest/.test(norm(item.textContent))), 'le nom complet est à rétablir en un clic');
        assertEqual(String(sCount('valeurs')), '0', 'pas compté dans « Acronyme ou montant différent »');
        unloadPage();
      });
    });

    // Antoine (15:18) : trois lignes au même acronyme recopié en face de _DIPLOMES, _PORTRAIT, _RENCONTRE, toutes vertes. Elles sont maintenant en orange, « Acronyme identique », avec leur acronyme d'export proposé.
    it('trois projets au même acronyme en face de trois dossiers : ≠ orange et « Acronyme identique » sur chaque ligne, le détail dit « à distinguer » et propose l\'acronyme du dossier', async function () {
      await withLayout1100(async () => {
        const names = ['_DIPLOMES', '_PORTRAIT', '_RENCONTRE'], amounts = [2137, 669, 555];
        await loadPage({
          Programmes: [{ id: 1, Programme: 'FARE' }], Structures: [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire un' }], Grands_Programmes: [{ id: 1, Nom: 'InnovationS' }],
          Projets: [1, 2, 3].map(id => proj(id, '2025_SCIENCES EDUCATION', { Ligne_OPE: ['L', id] })),
          Lignes_OPE: [1, 2, 3].map(id => lg(id, 'OPE-SCI' + id, { Montant_attribue: 3210, Attribue_2025: 3210, totalCPConsomme: 0, Consomme_AE: 0 })),
          Import_Financements: names.map((suffix, index) => exp(index + 1, '2025_SCIENCE DE LEDUCATION ET FORMATION' + suffix, 'OPE-SCI' + (index + 1), 'InnovationS', { Montant_attribue: amounts[index] }))
        });
        toStructureOpen();
        const rows = Array.from(byId('cg-stbl').querySelectorAll('tr.cg-main'));
        assertEqual(rows.length, 3);
        rows.forEach(row => {
          const glyph = row.querySelector('td.cg-mid .cg-gl');
          assertEqual(norm(glyph.textContent), '≠', 'jamais ✓ : ' + norm(row.textContent));
          assertTrue(/is-warn/.test(glyph.className) && !/is-ok/.test(glyph.className), 'orange, pas vert');
          assertTrue(Array.from(row.querySelectorAll('.cg-pill')).some(pill => /Acronyme (identique|et montant)/.test(norm(pill.textContent))), 'la pastille dit l\'acronyme : ' + norm(row.textContent));
        });
        click(rows[0]);
        const detail = norm(byId('cg-stbl').textContent);
        assertIncludes(detail, 'Acronyme identique, à distinguer');
        assertIncludes(detail, 'Prendre UB Invest : 2025_SCIENCE DE LEDUCATION ET FORMATION_DIP…', 'le bouton propose l\'acronyme du dossier, avec son côté');
        assertEqual(String(sCount('valeurs')), '3', 'la puce compte les trois');
        unloadPage();
      });
    });
  });

  describe('Page Contrôle de gestion — vue « Structure » : doublons de Projets', function () {
    it('un projet qui existe deux fois dans Grist porte la pastille « Doublon » ; son détail la dit dans « Écart | Correctif » avec « Fusionner… » ; le programme compte ses doublons', async function () {
      window.DuplicatesUI._reset();
      const twin = () => PROJETS().concat([proj(8, 'Projet Alpha', { Ligne_OPE: ['L', 1] })]);
      await loadPage({ Projets: twin(), Notifications: [], Historique_Suppressions: [] }, { schema: true });
      // Le schéma complet de Projets, comme dans le vrai Grist (la lecture des doublons lit isFormula, le type et le libellé de chaque colonne).
      const cols = { id: [], parentId: [], colId: [], type: [], isFormula: [], formula: [], visibleCol: [], label: [], widgetOptions: [], description: [] };
      Object.keys(columnar(twin())).filter(col => col !== 'id').forEach((col, at) => { cols.id.push(at + 1); cols.parentId.push(1); cols.colId.push(col); cols.type.push(col === 'Programme' ? 'Ref:Programmes' : (/^Ligne_OPE(_\d+)?$/.test(col) ? 'RefList:Lignes_OPE' : (col === 'Projet_Parent_le_cas_echeant_' ? 'Ref:Projets' : 'Text'))); cols.isFormula.push(false); cols.formula.push(''); cols.visibleCol.push(0); cols.label.push(col); cols.widgetOptions.push(''); cols.description.push(''); });
      window.__mockSetTable('_grist_Tables', { id: [1, 2], tableId: ['Projets', 'Lignes_OPE'] });
      window.__mockSetTable('_grist_Tables_column', cols);
      window.DuplicatesUI._reset();
      try {
        toStructureOpen();
        CG().render();
        toStructureOpen();
        await waitFor(() => !!byId('cg-stbl') && !!byId('cg-stbl').querySelector('[data-cg-srow="projet alpha"] .dup-flag'), 'pastille « Doublon » sur la ligne du projet');
        const alphaRow = byId('cg-stbl').querySelector('[data-cg-srow="projet alpha"]');
        assertEqual(norm(alphaRow.querySelector('.dup-flag').textContent).replace('?', '').trim(), 'Doublon');
        assertEqual(byId('cg-stbl').querySelector('[data-cg-srow="projet beta"] .dup-flag'), null, 'un projet sans doublon n\'a rien');
        assertTrue(Array.from(byId('cg-stbl').querySelectorAll('.dup-count')).some(node => /1 doublon/.test(node.textContent)), 'la ligne du programme compte ses doublons');
        assertEqual(Array.from(byId('cg-root').querySelectorAll('.cg-top [data-cg-view]')).map(button => button.getAttribute('data-cg-view')).join(','), 'montants,structure', 'aucune entrée « Doublons » dans la barre');
        click(alphaRow);
        const detail = byId('cg-stbl').querySelector('tr.cg-sw');
        assertTrue(!!detail, 'détail déplié');
        const gap = Array.from(detail.querySelectorAll('.cg-gap')).find(item => /Doublon/.test(item.textContent));
        assertTrue(!!gap, 'une ligne « Doublon » dans les écarts : ' + norm(detail.textContent));
        assertTrue(!/Choix à faire/.test(norm(gap.textContent)) && !!gap.querySelector('[data-dup-open]'), 'son correctif : « Fusionner… » sur place, sans pastille « Choix à faire »');
        click(gap.querySelector('[data-dup-open]'));
        await waitFor(() => !!document.querySelector('#dup-layer .dup-dlg'), 'fenêtre de fusion');
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      } finally { document.querySelectorAll('#dup-layer').forEach(el => el.remove()); window.DuplicatesUI._reset(); unloadPage(); }
    });
  });

  // Antoine, 07/12/2026 16:17 : « un acronyme volontairement différent du nom d'UB Invest : on garde, ça prend le nom Grist, et en dessous le nom UB Invest associé, sans alerte ». Le nom de l'export est retenu dans
  // Projets.Noms_UB_Invest (même mécanique que les programmes) ; la ligne garde le nom de Grist, le nom d'UB Invest est dit en petit dessous, en gris, et rien n'est « à régler ».
  describe('Contrôle de gestion — structure : un acronyme volontairement différent se garde (correspondance retenue)', function () {
    const GIST = 'Chargés de projets';
    const KEPT_EXPORT = 'Projet Alpha, intitulé complet UB Invest';
    // Alpha : acronyme de Grist « Chargés de projets », l'export le nomme autrement ; le dossier est retrouvé par son N° OPE.
    const withAcronym = (alias, extra) => Object.assign({
      projets: PROJETS().map(item => (item.id === 1 ? Object.assign({}, item, { Acronyme: GIST }, alias === undefined ? {} : { Noms_UB_Invest: alias }) : item)),
      rows: ROWS().map(row => (row.Projet === 'Projet Alpha' ? Object.assign({}, row, { Projet: KEPT_EXPORT }) : row))
    }, extra);
    const alpha = extra => nodeOf(S().compute(input(extra)), KEPT_EXPORT);
    const tablesOf = alias => { const data = withAcronym(alias); return { Projets: data.projets, Import_Financements: data.rows }; };

    it('avant de garder : écart d\'acronyme, avec deux gestes « Acronyme : … » et « Garder « Chargés de projets » » (le second écrit tout de suite la correspondance du projet)', function () {
      const node = alpha(withAcronym());
      assertTrue(!!node.nameGap && node.keptName === '', 'un écart, rien de gardé');
      const fix = node.fixes.find(item => item.gap === 'nom');
      assertDeepEqual(fix.acts.map(act => act.label), [`Prendre UB Invest : ${KEPT_EXPORT}`, `Garder Grist : ${GIST}`]);
      const keep = fix.acts[1];
      assertDeepEqual([keep.immediate, keep.now, keep.kind, keep.projectId, keep.exportName], [true, 'keep', 'proj', 1, KEPT_EXPORT]);
      assertDeepEqual([keep.change.type, keep.change.id, keep.change.value], ['edit', 'alias|proj|projet alpha intitule complet ub invest', '1']);
    });

    it('après « Garder » (nom d\'export dans Noms_UB_Invest, à la casse et aux accents près) : plus d\'écart, plus de pastille, plus de filtre « Acronyme ou montant différent » ; le nom d\'UB Invest est gardé pour l\'affichage', function () {
      ['Projet Alpha, intitulé complet UB Invest', 'PROJET ALPHA,   INTITULÉ COMPLET ub invest', 'Autre nom ; Projet Alpha, intitulé complet UB Invest'].forEach(alias => {
        const node = alpha(withAcronym(alias));
        assertEqual(node.nameGap, null, `« ${alias} » : plus d'écart`);
        assertEqual(node.keptName, KEPT_EXPORT, 'le nom d\'UB Invest associé');
        const base = nodeOf(S().compute(input()), 'Projet Alpha'); // le même dossier quand l'acronyme est le nom de l'export : ses autres écarts (financeur noté…) ne dépendent pas du nom
        assertTrue(node.gaps === base.gaps && !node.flags.has('valeurs') && !node.fixes.some(item => item.gap === 'nom'), `« ${alias} » : aucun écart de plus que le dossier au nom identique (${node.gaps} contre ${base.gaps}), sans correctif de nom`);
      });
    });

    it('le cas type : UB Invest nomme le projet par son TITRE complet, l\'acronyme de Grist est court et voulu : « Garder » retient ce titre (égal au titre de Grist) et l\'écart disparaît', function () {
      const title = 'Chargés de projets innovation';
      const data = { projets: PROJETS().map(item => (item.id === 1 ? Object.assign({}, item, { Acronyme: 'Chargés de projets', Projet: title, Noms_UB_Invest: title }) : item)), rows: ROWS().map(row => (row.Projet === 'Projet Alpha' ? Object.assign({}, row, { Projet: title }) : row)) };
      const node = nodeOf(S().compute(input(data)), title);
      assertEqual(node.nameGap, null); assertEqual(node.keptName, title);
      const open = nodeOf(S().compute(input(Object.assign({}, data, { projets: data.projets.map(item => (item.id === 1 ? Object.assign({}, item, { Noms_UB_Invest: '' }) : item)) }))), title);
      assertTrue(!!open.nameGap, 'sans la correspondance, l\'acronyme court est un écart');
      assertEqual(open.fixes.find(item => item.gap === 'nom').acts[1].act, 'keep', '« Garder » est proposé');
    });

    it('seul le projet qui porte la correspondance est concerné : un nom retenu sur un AUTRE projet ne masque pas l\'écart de celui-ci', function () {
      const input2 = withAcronym(undefined, {});
      input2.projets = input2.projets.map(item => (item.id === 3 ? Object.assign({}, item, { Noms_UB_Invest: KEPT_EXPORT }) : item));
      const node = nodeOf(S().compute(input(input2)), KEPT_EXPORT);
      assertTrue(!!node.nameGap, 'l\'alias du projet Gamma ne couvre pas Alpha');
    });

    it('acronyme identique sur plusieurs projets : pas de « Garder » (ce sont des copies à distinguer, pas un choix) ; un acronyme déjà égal au nom d\'UB Invest : rien à garder', function () {
      const copies = S().compute(input({
        projets: [1, 2, 3].map(id => proj(id, '2025_SCIENCE', { Ligne_OPE: ['L', id] })),
        lignes: [1, 2, 3].map(id => lg(id, 'OPE-SCI' + id)),
        rows: [['_A', 1], ['_B', 2], ['_C', 3]].map(([suffix, id]) => exp(id, '2025_SCIENCE' + suffix, 'OPE-SCI' + id, 'InnovationS'))
      }));
      copies.programmes.flatMap(group => group.projects).forEach(node => assertFalse(node.fixes.find(item => item.gap === 'nom').acts.some(act => act.act === 'keep'), node.name + ' : jamais de Garder sur une copie'));
      const same = nodeOf(S().compute(input()), 'Projet Alpha');
      assertEqual(same.nameGap, null); assertEqual(same.keptName, '', 'un nom identique n\'a rien à afficher en dessous');
    });

    it('la correspondance fait retrouver le dossier par son nom d\'export (sans N° OPE commun) : le projet qui porte ce nom d\'UB Invest est le candidat, jamais un « absent du Dashboard »', function () {
      const only = S().compute(input({
        projets: [proj(1, 'X', { Acronyme: GIST, Projet: 'Titre sans rapport', Noms_UB_Invest: 'Nom exact UB Invest', Programme: 1 })],
        lignes: [], rows: [exp(1, 'Nom exact UB Invest', 'OPE-NOUVELLE', 'InnovationS')]
      }));
      const node = nodeOf(only, 'Nom exact UB Invest');
      assertTrue(!!node.project && node.project.id === 1, 'retrouvé par le nom retenu : ' + node.status + ' / ' + (node.project ? node.project.id : 'aucun'));
    });

    describe('page', function () {
      const CAPTION = () => { const row = byId('cg-stbl').querySelector(`[data-cg-srow="${KEPT_EXPORT.toLowerCase().replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim()}"]`) || Array.from(byId('cg-stbl').querySelectorAll('tr.cg-main')).find(item => /Chargés de projets/.test(item.textContent)); return row; };
      const keepButtons = () => Array.from(byId('cg-root').querySelectorAll('[data-cg-fix]')).filter(button => /^Garder Grist/.test(norm(button.textContent)) && /Acronyme/.test(norm((button.closest('.cg-gap') || button).textContent))); // « Garder Grist : acronyme » sur la ligne de l'écart d'acronyme (« Garder Grist : titre » règle un autre écart)
      it('le nom d\'UB Invest apparaît en petit, en gris, sous le nom de Grist d\'un acronyme gardé (jamais de pastille ni d\'orange) ; la ligne ne grandit pas pour les autres projets', async function () {
        await loadPage(tablesOf(KEPT_EXPORT), { schema: true });
        toStructureOpen();
        const row = CAPTION(), small = row.querySelector('small.cg-kept');
        assertTrue(!!small, 'le nom d\'UB Invest sous celui de Grist');
        assertEqual(norm(small.textContent), `UB Invest : « ${KEPT_EXPORT} »`);
        assertEqual(norm(row.querySelector('td.cg-lc b').textContent), GIST, 'la ligne prend le nom de Grist');
        assertFalse(/Acronyme/.test(norm(row.textContent).replace(`UB Invest : « ${KEPT_EXPORT} »`, '')), 'aucune pastille « Acronyme différent » : ' + norm(row.textContent));
        const color = getComputedStyle(small).color, muted = getComputedStyle(document.documentElement).getPropertyValue('--text-muted').trim();
        assertTrue(!!color && !/^rgb\(180, 83, 9\)/.test(color), 'jamais orange : ' + color + ' (gris attendu ' + muted + ')');
        const others = Array.from(byId('cg-stbl').querySelectorAll('tr.cg-main')).filter(item => item !== row).map(item => item.querySelector('small.cg-kept'));
        assertTrue(others.every(item => !item), 'les autres lignes n\'ont pas de nom d\'UB Invest dessous');
        unloadPage();
      });
      it('« Garder » écrit tout de suite Noms_UB_Invest dans Projets (une cellule, journal et lot annulable) puis la ligne montre le nom d\'UB Invest et n\'a plus d\'alerte', async function () {
        await loadPage(tablesOf(), { schema: true });
        toStructureOpen();
        click(CAPTION());
        assertTrue(keepButtons().length >= 1, 'le bouton « Garder » est dans le détail : ' + norm(byId('cg-root').textContent).slice(0, 200));
        window.addEventListener('project-created', window.SuiviApp.refreshAfterProjectSaved);
        const writes = window.__TEST_CALLS__.length;
        try {
          click(keepButtons()[0]);
          await waitFor(() => !!CAPTION() && !!CAPTION().querySelector('small.cg-kept'), 'ligne relue avec le nom d\'UB Invest', 8000);
        } finally { window.removeEventListener('project-created', window.SuiviApp.refreshAfterProjectSaved); }
        const calls = window.__TEST_CALLS__.slice(writes).filter(call => /"(UpdateRecord|AddRecord)"/.test(JSON.stringify(call)) && !/Brouillon|Import_Journal|Import_Lots|_grist_Tables_column/.test(JSON.stringify(call)));
        assertEqual(calls.length, 1, 'un seul changement de données : ' + JSON.stringify(calls).slice(0, 500));
        assertDeepEqual([calls[0].table, calls[0].id, calls[0].fields], ['Projets', 1, { Noms_UB_Invest: KEPT_EXPORT }]);
        assertTrue(window.__TEST_CALLS__.slice(writes).some(call => /Import_Journal/.test(JSON.stringify(call))), 'le journal est écrit : annulable avec le lot');
        await waitFor(() => keepButtons().length === 0, 'plus de bouton « Garder » (la comparaison est redessinée)', 4000);
        assertEqual(keepButtons().length, 0, 'plus de bouton « Garder »');
        assertEqual(window.ImportHistoriquePage.state.edits.has('alias|proj|projet alpha intitule complet ub invest'), false, 'la correspondance a quitté le brouillon : elle est écrite');
        unloadPage();
      });
    });
  });
  // Les aides de cette suite, prêtées aux suites de bout en bout du contrôle (tests/suite-controle-ecrire-bout-en-bout.js) : mêmes données fictives, même page.
  window.__cgKit = { setSchema, stressTables, loadPage, unloadPage, toStructure, toStructureOpen, click, norm, byId, columnar, proj, lg, exp, PROJETS, LIGNES, ROWS, withAmounts, pgOf, srows };
})();
