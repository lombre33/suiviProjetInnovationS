/**
 * Non-regression suite : aucun correctif du Contrôle de gestion n'ouvre une fenêtre ni ne se contente d'« Ouvrir » — 10/12/2026.
 *
 * Antoine (10/12, 2 captures) : « je comprends pas le besoin de « ouvrir » ici ? la modif ne peut pas être faite par un bouton d'action comme le reste ? » puis « ça m'ouvre la modale que je ne peux pas
 * valider… dans le cadre des imports, pour moi pas besoin de passer par la modale : l'outil fait les ajouts directement dans Grist, c'est tout l'intérêt de l'outil d'import. »
 *
 * Règle générale (jeux de situations, pas seulement les deux cas signalés) :
 *   1. un correctif ÉCRIT (tout de suite avec un lot annulable, ou au brouillon puis « Écrire ») : aucun bouton ne passe par la fenêtre projet, la fiche budget, la fenêtre d'une ligne OPE ni la création
 *      préremplie, et aucun ne se contente d'« Ouvrir » ;
 *   2. la SEULE exception est un correctif que le widget ne PEUT pas écrire (colonne en formule, chiffre qui ne se découpe pas, ligne illisible) : il porte `cannotWrite`, la raison exacte, DITE à l'écran
 *      à côté de son bouton (jamais en infobulle seule) ;
 *   3. à l'écran : tout bouton « Ouvrir… » d'un correctif est accompagné de cette raison.
 */
(function () {
  'use strict';

  const K = () => window.__cgKit;
  const S = () => window.StructureCompareLogic;

  const input = extra => Object.assign({
    rows: K().ROWS(), lots: [], projets: K().PROJETS(), lignes: K().LIGNES(), programmes: [{ id: 1, Programme: 'FARE' }, { id: 2, Programme: 'SAT' }, { id: 3, Programme: 'ORPH' }],
    structures: [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire un' }], grandsProgrammes: [{ id: 1, Nom: 'InnovationS' }, { id: 2, Nom: 'IdEx' }], now: Date.UTC(2026, 11, 10)
  }, extra);
  const fromTables = (tables, extra) => input(Object.assign({ rows: tables.Import_Financements, projets: tables.Projets, lignes: tables.Lignes_OPE }, tables.Programmes ? { programmes: tables.Programmes } : {}, extra));
  const allNodes = model => model.programmes.flatMap(group => group.projects);

  // Un dossier d'UB Invest sans aucun N° OPE : jamais rapproché de force (cas 2 d'Antoine), ou rapproché par son titre complet à 100 % sans être confirmé (cas 1 : « À confirmer : même titre complet (100 %) »).
  const BARE = 'Un dossier sans financement ni N° OPE';
  const SAME_TITLE = 'formation des personnels à l\'innovation 2027';
  const bare = (id, name, programme) => K().exp(id, name, '', '', { Programme: programme || 'FARE', Montant_attribue: null, Ligne_budgetaire: '', Financeur: '' });
  const withBare = () => K().ROWS().concat([bare(90, BARE), bare(92, SAME_TITLE, 'SAT')]);
  // Un projet de Grist au titre PROCHE (pas identique) : « À confirmer ». Au titre identique, le dossier est retrouvé tout de suite (rien à confirmer).
  const NEAR_TITLE = SAME_TITLE + ' (Bordeaux)';
  const withLookalike = () => K().PROJETS().concat([K().proj(70, 'Programmation 2027 - formation innovation', { Projet: NEAR_TITLE, Programme: 1 })]);
  const withSameTitle = () => K().PROJETS().concat([K().proj(70, 'Programmation 2027 - formation innovation', { Projet: SAME_TITLE, Programme: 1 })]);
  // Le même dossier une fois « C'est le même projet » écrit : retrouvé par la correspondance retenue, avec un titre et un programme qui diffèrent encore.
  const withAlias = () => K().PROJETS().concat([K().proj(70, 'Programmation 2027 - formation innovation', { Projet: 'Un autre titre complet', Programme: 1, Noms_UB_Invest: SAME_TITLE })]);

  // « PHENIRS4Stevia » (Antoine, 10/12) : un dossier sans N° OPE dont le nom est l'ACRONYME d'un projet de Grist (titre complet très différent) : retrouvé tout de suite, sans « À confirmer » ni alerte de nom.
  const ACRO = 'PHENIRS4Stevia', ACRO_TITLE = 'Phénotypage haut débit et réduction des intrants chez la stévia : vers une filière régionale';
  const withAcronym = () => K().PROJETS().concat([K().proj(72, ACRO, { Projet: ACRO_TITLE, Programme: 1 })]);
  const withTwoAcronyms = () => withAcronym().concat([K().proj(73, ACRO, { Projet: ACRO_TITLE + ' (copie)', Programme: 1 })]);
  const withAcronymRow = () => K().ROWS().concat([bare(94, ACRO)]);
  // Fil des imports (10/12) : un dossier sans N° OPE dont le projet de Grist porte 3 OPE : « Retirer OPE-… » s'écrit tout de suite (jeu de tests/suite-retirer-ope-dossier-sans-numero.js).
  const DELTA = 'Projet Delta';
  const deltaTables = () => ({
    Projets: K().PROJETS().concat([K().proj(9, DELTA, { Ligne_OPE: ['L', 30], Ligne_OPE_2: ['L', 31], Ligne_OPE_3: ['L', 32], c2025_M10_Fonctionnement: 4000 })]),
    Lignes_OPE: K().LIGNES().concat([K().lg(30, 'OPE-DELTA-1'), K().lg(31, 'OPE-DELTA-2'), K().lg(32, 'OPE-DELTA-3')]),
    Import_Financements: K().ROWS().concat([bare(95, DELTA)])
  });
  // OPE partagée ×2 (le 3e cas d'Antoine, OPE-2022-0452) : UB Invest attribue 1 175 300 € à ce projet SANS le répartir par année, la fiche du projet n'a aucun budget sur l'OPE.
  const RH = 'Pilotage RH InnovationS', RH_OPE = 'OPE-2022-0452';
  const sharedTables = (expExtra, projExtra) => {
    const k = K();
    return {
      Projets: k.PROJETS().concat([k.proj(50, RH, Object.assign({ Ligne_OPE: ['L', 51] }, projExtra || {})), k.proj(51, 'Autre projet RH', { Ligne_OPE: ['L', 51], c2022_M30_Personnel: 160000 })]),
      Lignes_OPE: k.withAmounts().concat([k.lg(51, RH_OPE, { Type_ligne_OPE: 'RH', Bailleur: ['L', 1], Montant_attribue: 1335300 })]),
      Import_Financements: k.ROWS().concat([k.exp(90, RH, RH_OPE, 'InnovationS', Object.assign({ Montant_attribue: 1175300, Ligne_budgetaire: 'INNOVATIONS · RH' }, expExtra)), k.exp(91, 'Autre projet RH', RH_OPE, 'InnovationS', { Montant_attribue: 160000, Attribue_2022: 160000, Ligne_budgetaire: 'INNOVATIONS · RH' })])
    };
  };
  const amountFixOf = model => allNodes(model).find(node => node.name === RH).fixes.find(fix => fix.gap === 'montant');

  const SCENARIOS = () => [
    { nom: 'jeu de base', model: () => S().compute(input()) },
    { nom: 'dossier sans N° OPE, sans projet de Grist', model: () => S().compute(input({ rows: withBare() })) },
    { nom: 'dossier sans N° OPE, titre proche (À confirmer)', model: () => S().compute(input({ rows: withBare(), projets: withLookalike() })) },
    { nom: 'dossier sans N° OPE, même titre complet à 100 % (retrouvé)', model: () => S().compute(input({ rows: withBare(), projets: withSameTitle() })) },
    { nom: 'dossier sans N° OPE dont le nom est l\'acronyme d\'un projet de Grist (PHENIRS4Stevia)', model: () => S().compute(input({ rows: withAcronymRow(), projets: withAcronym() })) },
    { nom: 'dossier sans N° OPE dont le nom est l\'acronyme de DEUX projets de Grist', model: () => S().compute(input({ rows: withAcronymRow(), projets: withTwoAcronyms() })) },
    { nom: 'dossier sans N° OPE dont le projet de Grist porte 3 OPE (retrait immédiat)', model: () => S().compute(fromTables(deltaTables())) },
    { nom: 'dossier sans N° OPE retrouvé par la correspondance retenue', model: () => S().compute(input({ rows: withBare(), projets: withAlias() })) },
    { nom: 'colonne Programme de Programmes en formule', model: () => S().compute(input({ isFormula: (table, column) => table === 'Programmes' && column === 'Programme' })) },
    { nom: 'colonne Ligne_OPE_2 de Projets en formule', model: () => S().compute(input({ isFormula: (table, column) => table === 'Projets' && column === 'Ligne_OPE_2' })) },
    { nom: 'toutes les colonnes de Projets et Programmes en formule', model: () => S().compute(input({ rows: withBare(), projets: withAlias(), isFormula: table => table === 'Projets' || table === 'Programmes' })) },
    { nom: 'OPE partagée ×2, UB Invest sans répartition par année, fiche sans budget (3e cas)', model: () => S().compute(fromTables(sharedTables({}))) },
    { nom: 'OPE partagée ×2, fiche déjà répartie sur deux masses', model: () => S().compute(fromTables(sharedTables({ Attribue_2022: 1175300 }, { c2022_M10_Fonctionnement: 20000, c2022_M30_Personnel: 30000 }))) },
    { nom: 'jeu de stress (OPE partagée ×11, noms longs, acronymes coupés)', model: () => S().compute(fromTables(K().stressTables())) },
    { nom: 'jeu de stress + dossiers sans N° OPE', model: () => { const t = K().stressTables(); t.Import_Financements = t.Import_Financements.concat([bare(91, BARE), bare(93, SAME_TITLE, 'SAT')]); return S().compute(fromTables(t)); } }
  ];

  // Ce qui n'écrit pas : une fenêtre (fiche projet, fiche budget, ligne OPE), la création préremplie, ou le dossier à ouvrir dans l'import ; et tout libellé qui dit « Ouvrir ».
  const OPENING = ['project', 'budget', 'ope', 'create', 'import'];
  const opens = act => OPENING.includes(act.local) || /^Ouvrir( |$)/.test(act.label || '');
  // Les manquements d'un correctif ; vide = conforme.
  const violations = fix => {
    const out = [], openers = fix.acts.filter(opens), reason = String(fix.cannotWrite || '');
    if (openers.length && reason.length < 20) out.push(`« ${openers.map(act => act.label).join(' | ')} » ouvre une fenêtre au lieu d'écrire, sans dire pourquoi le widget ne peut pas écrire`);
    if (reason && !openers.length && !fix.acts.length) out.push('une raison « impossible d\'écrire » sans aucun bouton');
    return out;
  };

  // La règle qui répartit le montant d'UB Invest dans la fiche du projet n'est pas validée par Antoine (fil expert, 10/12/2026) : en production « Prendre UB Invest : X € » n'écrit rien ; ce scénario lève l'interrupteur le temps du test.
  const itRule = (title, body) => it(title, async function () { const before = window.CoreOpes.shareRule.validated; window.CoreOpes.shareRule.validated = true; try { await body.call(this); } finally { window.CoreOpes.shareRule.validated = before; } });
  describe('Contrôle de gestion — aucun correctif n\'ouvre une fenêtre ni ne se contente d\'« Ouvrir »', function () {
    it('général : dans chaque situation, aucun correctif ne passe par une fenêtre ou un « Ouvrir » sauf quand le widget ne peut pas écrire, et alors la raison est dite', function () {
      let seen = 0, excused = 0;
      SCENARIOS().forEach(scenario => {
        const model = scenario.model();
        assertTrue(model.ready, `${scenario.nom} : la comparaison est prête`);
        allNodes(model).forEach(node => node.fixes.forEach(fix => {
          seen += 1;
          if (fix.cannotWrite) excused += 1;
          assertDeepEqual(violations(fix), [], `${scenario.nom} / ${node.name} / ${fix.gap} : « ${fix.label} »`);
        }));
      });
      assertTrue(seen >= 90, `${seen} correctifs examinés : les situations ne produisent plus rien ?`);
      assertTrue(excused >= 3, `${excused} correctifs « impossible d'écrire » : les situations en formule n'en produisent plus ?`);
    });

    itRule('3e cas (OPE-2022-0452 partagée ×2, 1 175 300 € chez UB Invest, aucun budget dans la fiche) : un bouton « Prendre UB Invest : 1 175 300 € » qui écrit dans la colonne « sans masse » de l\'année (jamais une masse devinée, jamais « Ouvrir la fiche budget ») ; le reste non réparti va sur l\'année de l\'OPE', function () {
      const fix = amountFixOf(S().compute(fromTables(sharedTables({}))));
      assertTrue(!!fix, 'l\'écart de montant est là');
      assertDeepEqual(fix.acts.map(act => act.label), ['Prendre UB Invest : 1 175 300 €'], 'un seul bouton, qui écrit');
      assertEqual(fix.cannotWrite, '', 'rien d\'impossible');
      const take = fix.acts[0].take;
      assertDeepEqual(take.cells.map(cell => [cell.column, cell.value]), [['c2022_M00_Sans_masse', 1175300]], 'tout le montant sur 2022, colonne « sans masse » (UB Invest ne donne aucune masse)');
      assertTrue(take.cells.every(cell => !/M10|M20|M30/.test(cell.column)), 'aucune masse saisie n\'est visée : ' + take.cells.map(cell => cell.column).join(', '));
      assertDeepEqual(take.unsplit, { year: 2022, amount: 1175300 }, 'le reste non réparti est dit');
      const partial = amountFixOf(S().compute(fromTables(sharedTables({ Attribue_2023: 300000 }))));
      assertDeepEqual(partial.acts[0].take.cells.map(cell => [cell.column, cell.value]), [['c2022_M00_Sans_masse', 875300], ['c2023_M00_Sans_masse', 300000]], 'ce qu\'UB Invest répartit est repris tel quel, le reste va sur 2022');
      // La fiche répartit déjà le budget sur deux masses : ce qui est saisi n'est jamais touché, « sans masse » prend la différence ; plus aucun « Ouvrir ».
      const masses = amountFixOf(S().compute(fromTables(sharedTables({ Attribue_2022: 1175300 }, { c2022_M10_Fonctionnement: 20000, c2022_M30_Personnel: 30000 }))));
      assertEqual(masses.cannotWrite, '', 'rien d\'impossible : ' + masses.cannotWrite);
      assertDeepEqual(masses.acts.map(act => act.local || ''), [''], 'aucune fenêtre');
      assertDeepEqual(masses.acts[0].take.cells.map(cell => [cell.column, cell.value]), [['c2022_M00_Sans_masse', 1125300]], 'part de l\'année moins les masses déjà saisies (1 175 300 − 50 000)');
    });

    it('général (Antoine, FdR « coproduits viti-vini » / Terhumen) : relier un dossier à un projet (Dossiers_UB_Invest) ne règle JAMAIS l\'acronyme : écart orange tant que le nom n\'est pas retenu (Noms_UB_Invest) ; jamais « Aucun écart » avec des acronymes différents', function () {
      const proj = extra => K().PROJETS().concat([K().proj(70, 'Programmation 2027 - formation innovation', Object.assign({ Projet: 'Un autre titre complet', Programme: 1 }, extra))]);
      const nodeOf = (projets, rows) => allNodes(S().compute(input({ rows: rows || withBare(), projets }))).find(node => node.name === SAME_TITLE);
      // Relié seulement : le dossier est retrouvé, mais l'acronyme de Grist n'est pas le nom d'UB Invest → écart, avec les trois gestes.
      const linked = nodeOf(proj({ Dossiers_UB_Invest: SAME_TITLE }));
      assertEqual(linked.status, 'found', 'le lien retrouve le dossier');
      assertTrue(!!linked.nameGap, 'l\'écart d\'acronyme reste : ' + JSON.stringify(linked.gaps));
      assertTrue(linked.gaps > 0 || (linked.gaps && linked.gaps.length > 0), 'le dossier compte un écart (jamais vert)');
      const fix = linked.fixes.find(item => item.gap === 'nom');
      assertTrue(!!fix, 'un correctif sur le nom : ' + linked.fixes.map(item => item.gap).join(' | '));
      assertTrue(fix.acts.some(act => /^Garder Grist/.test(act.label)), 'avec « Garder Grist : … » : ' + fix.acts.map(act => act.label).join(' | '));
      assertTrue(fix.acts.some(act => /^Prendre UB Invest/.test(act.label)), 'avec « Prendre UB Invest : … » : ' + fix.acts.map(act => act.label).join(' | '));
      const undo = fix.acts.find(act => act.now === 'unlink');
      assertTrue(!!undo && undo.immediate && /^Pas le même projet/.test(undo.label), 'et « Pas le même projet » qui détache, tout de suite : ' + fix.acts.map(act => act.label).join(' | '));
      assertEqual(fix.acts.filter(act => act.local).length, 0, 'aucune fenêtre');
      // Nom retenu (« Garder Grist ») : l'écart disparaît, le nom d'UB Invest reste visible en gris.
      const kept = nodeOf(proj({ Dossiers_UB_Invest: SAME_TITLE, Noms_UB_Invest: SAME_TITLE }));
      assertEqual(kept.status, 'found');
      assertTrue(!kept.nameGap, 'nom retenu : plus d\'écart d\'acronyme');
      // Le nom d'UB Invest est l'acronyme de Grist (casse, accents, espaces près) : lien ou pas, aucun écart.
      const same = nodeOf(proj({ Dossiers_UB_Invest: SAME_TITLE }).map(row => row.id === 70 ? Object.assign({}, row, { Acronyme: 'FORMATION des personnels à l\'innovation  2027' }) : row));
      assertEqual(same.status, 'found');
      assertTrue(!same.nameGap, 'acronyme = nom d\'UB Invest : aucun écart');
      // Détaché (lien retiré) : plus relié, la question « quel projet » revient.
      const detached = nodeOf(proj({ Dossiers_UB_Invest: '' }).map(row => row.id === 70 ? Object.assign({}, row, { Projet: NEAR_TITLE }) : row));
      assertTrue(detached.status !== 'found' || !detached.linked, 'sans lien, le dossier n\'est pas relié');
    });

    it('général (Antoine, « Clinical diagnostic tool » : « aucun dossier de ce nom dans UB Invest ») : le côté UB Invest n\'affiche JAMAIS que des valeurs de l\'export (nom du dossier, « Prendre UB Invest : X »), même quand Grist porte, ailleurs, un projet de ce nom ou que les noms sont croisés', function () {
      const k = K();
      const lignes = k.LIGNES().concat([k.lg(80, 'OPE-2026-0697', { Montant_attribue: 75000 }), k.lg(81, 'OPE-SPARK-INCIA', { Montant_attribue: 40000 })]);
      const ex = (id, name, ope, att) => k.exp(id, name, ope, 'InnovationS', { Montant_attribue: att });
      const variants = {
        'un projet de Grist porte le nom qu\'UB Invest n\'a pas (SPARK)': {
          projets: k.PROJETS().concat([k.proj(88, 'Clinical diagnostic tool', { Programme: 1, Ligne_OPE: ['L', 81] }), k.proj(89, 'Advancing Ebselen', { Programme: 1, Ligne_OPE: ['L', 80] })]),
          rows: k.ROWS().concat([ex(70, 'Advancing Ebselen', 'OPE-2026-0697', 75000), ex(71, 'SPARK Bordeaux', 'OPE-SPARK-INCIA', 40000)])
        },
        'noms croisés': {
          projets: k.PROJETS().concat([k.proj(88, 'Advancing Ebselen', { Programme: 1, Ligne_OPE: ['L', 81] }), k.proj(89, 'Clinical diagnostic tool', { Programme: 1, Ligne_OPE: ['L', 80] })]),
          rows: k.ROWS().concat([ex(70, 'Advancing Ebselen', 'OPE-2026-0697', 75000), ex(71, 'SPARK Bordeaux', 'OPE-SPARK-INCIA', 40000)])
        },
        'doublon (#88 saisi à la main et « Advancing Ebselen » portent la MÊME ligne OPE)': {
          projets: k.PROJETS().concat([k.proj(88, 'Clinical diagnostic tool', { Programme: 1, Ligne_OPE: ['L', 80] }), k.proj(89, 'Advancing Ebselen', { Programme: 1, Ligne_OPE: ['L', 80] })]),
          rows: k.ROWS().concat([ex(70, 'Advancing Ebselen', 'OPE-2026-0697', 75000), ex(71, 'SPARK Bordeaux', 'OPE-SPARK-INCIA', 40000)])
        },
        'même acronyme des deux côtés du croisement': {
          projets: k.PROJETS().concat([k.proj(88, 'Clinical diagnostic tool', { Programme: 1, Ligne_OPE: ['L', 80] }), k.proj(89, 'Clinical diagnostic tool', { Programme: 1, Ligne_OPE: ['L', 81] })]),
          rows: k.ROWS().concat([ex(70, 'Advancing Ebselen', 'OPE-2026-0697', 75000), ex(71, 'SPARK Bordeaux', 'OPE-SPARK-INCIA', 40000)])
        }
      };
      Object.keys(variants).forEach(name => {
        const v = variants[name], exportNames = new Set(v.rows.map(row => String(row.Projet)));
        const model = S().compute(input({ rows: v.rows, projets: v.projets, lignes }));
        assertTrue(model.ready, name + ' : la comparaison est prête');
        let seen = 0;
        allNodes(model).forEach(node => {
          seen += 1;
          assertTrue(exportNames.has(node.name), `${name} : le nom du côté UB Invest « ${node.name} » n'est pas une valeur de l'export`);
          node.fixes.forEach(fix => (fix.acts || []).forEach(act => {
            const taken = /^Prendre UB Invest : (.+?)(?: · .*)?$/.exec(act.label || '');
            if (taken && fix.gap === 'nom') assertTrue(exportNames.has(taken[1]), `${name} : « ${act.label} » propose une valeur qui n'est pas dans l'export`);
          }));
        });
        assertTrue(seen >= 2, name + ' : des dossiers sont comparés');
        const ebselen = allNodes(model).find(node => node.name === 'Advancing Ebselen');
        assertTrue(!!ebselen && ebselen.opes.some(ope => ope.code === 'OPE-2026-0697'), name + ' : le dossier « Advancing Ebselen » est devant son OPE');
        assertTrue(!allNodes(model).some(node => node.name === 'Clinical diagnostic tool'), name + ' : « Clinical diagnostic tool » n\'est pas un dossier d\'UB Invest');
      });
    });

    it('PHENIRS4Stevia : un dossier sans N° OPE dont le nom est l\'acronyme d\'un projet de Grist est retrouvé tout de suite, sans « À confirmer », sans alerte de nom (titre complet très différent) ; avec deux projets aux titres proches, la question est posée avec un bouton par projet', function () {
      const one = allNodes(S().compute(input({ rows: withAcronymRow(), projets: withAcronym() }))).find(node => node.name === ACRO);
      assertTrue(!!one, 'le dossier est dans la vue');
      assertEqual(one.status, 'found', 'retrouvé par son acronyme : rien à confirmer');
      assertEqual(one.project && one.project.label, ACRO);
      assertTrue(!one.nameGap && !one.titleGap, 'aucune alerte de nom : le nom d\'UB Invest est l\'acronyme de Grist');
      assertDeepEqual(one.fixes.filter(fix => ['projet', 'nom', 'titre'].includes(fix.gap)).map(fix => fix.gap), [], 'aucun correctif de nom ni de projet');
      // Deux projets de Grist aux titres proches : le widget ne devine pas, un bouton « C'est le même projet » par candidat (+ créer), tous écrivent.
      const lookalikes = K().PROJETS().concat([K().proj(70, 'Programmation 2027 - formation innovation', { Projet: NEAR_TITLE, Programme: 1 }), K().proj(71, 'Programmation 2027 bis', { Projet: SAME_TITLE + ' (Paris)', Programme: 1 })]);
      const two = allNodes(S().compute(input({ rows: withBare(), projets: lookalikes }))).find(node => node.name === SAME_TITLE);
      assertTrue(!!two && two.status !== 'found', 'deux projets lui ressemblent : le widget ne devine pas (' + (two && two.status) + ')');
      // « Pourquoi le faire en deux étapes ? » (Antoine, 10/12) : UNE ligne par projet proposé, ses deux boutons « Garder Grist : A » et « Prendre UB Invest : X » relient ET règlent le nom en un clic ; plus d'étape « C'est le même projet ».
      const choice = two.fixes.find(fix => fix.gap === 'projet');
      assertTrue(!!choice, 'une question est posée');
      assertTrue(choice.acts.filter(act => act.act !== 'attach').every(act => act.immediate), 'tout ce qui n\'ouvre pas la ligne d\'import écrit tout de suite, aucune fenêtre');
      assertTrue(choice.acts.some(act => act.act === 'attach' && /^Rattacher à un projet de Grist/.test(act.label)), 'et « Rattacher à un projet de Grist… » est proposé');
      assertTrue(choice.acts.some(act => /^Créer dans Grist/.test(act.label)), 'et « Créer dans Grist » reste proposé');
      const rows = two.fixes.filter(fix => fix.gap === 'candidat');
      assertDeepEqual(rows.map(fix => fix.who.id).sort(), [70, 71], 'une ligne par projet proposé : ' + rows.map(fix => fix.who && fix.who.label).join(' | '));
      rows.forEach(fix => {
        assertDeepEqual(fix.acts.map(act => act.act), ['link-keep', 'link-take'], 'deux gestes par projet : ' + fix.acts.map(act => act.label).join(' | '));
        assertTrue(/^Garder Grist : /.test(fix.acts[0].label) && /^Prendre UB Invest : /.test(fix.acts[1].label), 'le côté est dit : ' + fix.acts.map(act => act.label).join(' | '));
        assertTrue(fix.acts.every(act => act.immediate && act.applyOnly && act.projectId === fix.who.id && act.exportName === SAME_TITLE), 'chaque bouton écrit tout de suite, pour CE projet et CE dossier');
      });
      assertFalse(two.fixes.some(fix => fix.acts.some(act => /^C'est le même projet/.test(act.label))), 'plus de « C\'est le même projet » (acronymes différents) : l\'étape intermédiaire n\'existe plus');
    });

    it('dossier sans N° OPE dont le projet de Grist porte 3 OPE : chaque « Retirer OPE-… » écrit tout de suite (jamais un choix de brouillon que rien n\'écrit, jamais « Ouvrir la fiche »)', function () {
      const delta = allNodes(S().compute(fromTables(deltaTables()))).find(node => node.name === DELTA);
      assertTrue(!!delta && delta.bare && !!delta.project, 'le dossier est rapproché de son projet de Grist');
      const fixes = delta.fixes.filter(fix => fix.gap === 'extra');
      assertEqual(fixes.length, 3, 'une ligne par OPE en trop');
      fixes.forEach(fix => {
        const remove = fix.acts.find(act => /retirer/i.test(act.label));
        assertTrue(!!remove && remove.immediate === true, `${fix.code} : « Retirer » s'écrit tout de suite`);
        assertEqual(fix.acts.filter(opens).length, 0, `${fix.code} : aucun bouton qui ouvre une fiche ou une fenêtre`);
      });
    });

    it('le détecteur : une fenêtre ou un « Ouvrir » sans raison est signalé ; avec la raison, un bouton qui écrit ou un correctif automatique ne l\'est pas', function () {
      const reason = 'la colonne Programme de la table Programmes est une formule : le widget ne peut pas y écrire';
      assertEqual(violations({ acts: [{ label: 'Ouvrir la fiche du projet', local: 'project' }] }).length, 1, 'fiche projet sans raison');
      assertEqual(violations({ acts: [{ label: 'Ouvrir la fiche budget', local: 'budget' }] }).length, 1, 'fiche budget sans raison');
      assertEqual(violations({ acts: [{ label: 'Ouvrir la ligne OPE-1', local: 'ope' }] }).length, 1, 'ligne OPE sans raison');
      assertEqual(violations({ acts: [{ label: 'Créer dans Grist : X', local: 'create' }] }).length, 1, 'création préremplie (fenêtre) sans raison');
      assertEqual(violations({ acts: [{ label: 'Corriger dans l\'import', local: 'import' }] }).length, 1, 'ouvrir le dossier dans l\'import sans raison');
      assertEqual(violations({ acts: [{ label: 'Ouvrir « X »' }] }).length, 1, 'un libellé « Ouvrir » sans geste connu');
      assertEqual(violations({ acts: [{ label: 'Ouvrir la fiche du projet', local: 'project' }], cannotWrite: reason }).length, 0, 'avec la raison');
      assertEqual(violations({ acts: [{ label: 'Créer dans Grist : X', immediate: true }] }).length, 0, 'un bouton qui écrit');
      assertEqual(violations({ acts: [{ label: 'Prendre UB Invest : 1 000 € sur OPE-1', local: 'write' }] }).length, 0, 'la fenêtre « Écrire » de l\'import est la confirmation de l\'écriture, pas une fenêtre de saisie');
      assertEqual(violations({ acts: [] }).length, 0, 'un correctif automatique');
    });

    // Le parcours (tests/run-parcours.js) applique la même règle à l'écran réel : sa règle `ouvrir` voit un « Ouvrir… » sans raison, jamais un bouton qui écrit ni un « Ouvrir » accompagné de sa raison.
    it('la règle `ouvrir` du parcours signale un « Ouvrir… » sans raison, jamais un bouton qui écrit ni un « Ouvrir » avec sa raison', async function () {
      if (!window.__auditDom) await new Promise((resolve, reject) => { const script = document.createElement('script'); script.src = 'parcours/audit-dom.js'; script.onload = resolve; script.onerror = () => reject(new Error('audit-dom.js introuvable')); document.head.appendChild(script); });
      const host = document.createElement('div');
      const gap = inner => `<div class="cg-gap"><div class="cg-gf">${inner}</div></div>`;
      host.innerHTML = gap('<button type="button" class="cg-act">Ouvrir la fiche budget</button>')
        + gap('<span class="cg-bwhy">« Prendre UB Invest » n\'est pas possible : la fiche répartit déjà ce budget sur plusieurs masses</span><button type="button" class="cg-act">Ouvrir la fiche budget</button>')
        + gap('<button type="button" class="cg-act">Prendre UB Invest : 1 175 300 €</button>');
      document.body.appendChild(host);
      try {
        const found = window.__auditDom().filter(item => item.kind === 'ouvrir').map(item => item.detail);
        assertEqual(found.length, 1, 'un seul « Ouvrir » sans raison : ' + found.join(' | '));
        assertTrue(/sans la raison/.test(found[0]), found[0]);
      } finally { host.remove(); }
    });

    it('à l\'écran : tout bouton « Ouvrir… » d\'un correctif a sa raison à côté de lui ; aucun bouton qui écrit ne s\'appelle « Ouvrir »', async function () {
      const tables = K().stressTables();
      tables.Import_Financements = tables.Import_Financements.concat([bare(91, BARE), bare(93, SAME_TITLE, 'SAT')]);
      tables.Projets = tables.Projets.concat([K().proj(71, 'Programmation 2027 - formation innovation', { Projet: NEAR_TITLE, Programme: 1 })]);
      K().unloadPage();
      await K().loadPage(tables, { schema: true });
      K().toStructureOpen();
      Array.from(K().byId('cg-stbl').querySelectorAll('tr.cg-main')).forEach(row => { if (row.getAttribute('aria-expanded') !== 'true') K().click(row.querySelector('.cg-chev') || row); });
      const cells = Array.from(K().byId('cg-stbl').querySelectorAll('.cg-gf'));
      assertTrue(cells.length >= 10, `${cells.length} correctifs affichés : les dossiers sont dépliés ?`);
      let openers = 0;
      cells.forEach(cell => Array.from(cell.querySelectorAll('button')).forEach(button => {
        if (!/^Ouvrir( |$)/.test(button.textContent.trim())) return;
        openers += 1;
        assertTrue(!!cell.querySelector('.cg-bwhy') && cell.querySelector('.cg-bwhy').textContent.trim().length > 20, `« ${button.textContent.trim()} » sans la raison à côté : ${K().norm(cell.textContent).slice(0, 200)}`);
      }));
      const created = cells.some(cell => /Créer dans Grist : formation des personnels/.test(cell.textContent));
      assertTrue(created, 'le dossier sans N° OPE propose « Créer dans Grist : … » : ' + cells.map(cell => K().norm(cell.textContent).slice(0, 60)).filter(text => /formation/.test(text)).join(' | '));
      assertTrue(cells.some(cell => /Garder Grist : Programmation 2027/.test(cell.textContent)) && cells.some(cell => /Prendre UB Invest : formation des personnels/.test(cell.textContent)), 'et « Garder Grist : … » / « Prendre UB Invest : … » sur la ligne du projet proposé (jamais « Ouvrir « … » »)');
      K().unloadPage();
    });
  });
})();
