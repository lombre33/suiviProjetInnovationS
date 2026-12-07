/**
 * Non-regression suite : un projet de Grist retrouvé par un dossier de l'export ne se donne pas en silence à d'autres dossiers — 07/12/2026.
 *
 * Antoine (point 14) : « j'ai un projet qui apparaît en triple » : le projet de Grist « NanoVectors » (14 000) se retrouvait en face de trois dossiers d'UB Invest différents
 * (« Nouvelles céramiques », « NanOVEctors_Lysoso », « NLOptics »). Ce n'est pas un triplon dans Grist : une seule ligne de Projets, retrouvée trois fois. « Nouvelles céramiques » la
 * retrouve par son N° OPE (lien solide : la ligne OPE est dans ce projet) ; les deux autres la retrouvaient seulement parce qu'elles citent le même N° de décision, que Projets
 * garde en texte (`numero_descisions_OLD`) : un N° de décision peut porter sur plusieurs projets, ce n'est pas une identité.
 *
 *  - `matchAll` : un seul dossier retrouve le projet par son N° OPE, d'autres (d'un autre nom) par un indice plus faible → ceux-là passent à « à confirmer » (« déjà pris par … ») ;
 *  - rien n'est refusé : confirmer le projet reste possible, un choix de la personne l'emporte ; créer aussi ;
 *  - ne sont pas touchés : plusieurs dossiers retrouvés tous par N° OPE (un projet qui porte plusieurs OPE de l'export), deux dossiers de même nom, un projet sans propriétaire par N° OPE ;
 *  - la page Contrôle de gestion dit « déjà pris par », en orange, avec « Créer le projet » ou « C'est … » ; de vrais doublons dans Grist ne donnent jamais trois « trouvé ».
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const S = () => window.StructureCompareLogic;
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const NOW = Date.UTC(2026, 11, 7);
  const DECISION = '20240101_12';
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }];
  const STRUCTURES = [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire un' }];
  const line = (id, projet, ope, extra) => Object.assign({
    id, Lot: '2026-12-01T09:00:00Z', Programme: 'FARE', Projet: projet, Financeur: 'InnovationS', Financeurs_du_projet: 'InnovationS', N_OPE: ope, Ligne_budgetaire: 'CRB / SO',
    Date_debut: UTC(2024, 1, 1), Date_fin: UTC(2027, 12, 31), Structure: 'LAB1', Montant_attribue: 1000, Statuts: 'Accepté', N_decision: DECISION
  }, extra);
  // Trois dossiers d'UB Invest qui citent la même décision ; une seule OPE (OPE-NANO) est déjà dans le projet de Grist.
  const ROWS = () => [line(1, 'Nouvelles céramiques', 'OPE-NANO', { Montant_attribue: 14000 }), line(2, 'NanOVEctors_Lysoso', 'OPE-LYS', { Montant_attribue: 13000 }), line(3, 'NLOptics', 'OPE-NLO', { Montant_attribue: 11700 })];
  const PROJETS = () => [{ id: 1, Acronyme: 'NanoVectors', Projet: 'NanoVectors', Programme: 1, Ligne_OPE: ['L', 1], Type_projet: 'Projet', numero_descisions_OLD: DECISION }];
  const LIGNES = () => [{ id: 1, N_OPE: 'OPE-NANO', installe_chez: 1, Type_ligne_OPE: 'Projet', Montant_attribue: 14000 }, { id: 2, N_OPE: 'OPE-LYS', installe_chez: 1, Type_ligne_OPE: 'Projet' }, { id: 3, N_OPE: 'OPE-NLO', installe_chez: 1, Type_ligne_OPE: 'Projet' }];

  function pure({ rows = ROWS(), projets = PROJETS(), lignes = LIGNES(), decisions } = {}) {
    const lines = L().latestVersions(rows).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
    const ctx = L().buildContext({ projets, lignes, programmes: PROGRAMMES, structures: STRUCTURES });
    const matches = L().matchAll(grouped.entries, ctx);
    const table = L().buildTable({ entries: grouped.entries, matches, decisions: decisions || new Map(), edits: new Map(), ctx, now: NOW });
    const by = name => grouped.entries.find(entry => entry.name === name);
    return { ctx, entries: grouped.entries, matches, table, by, match: name => matches.get(by(name).key), single: name => L().matchEntry(by(name), ctx) };
  }
  const control = extra => S().compute(Object.assign({
    rows: ROWS(), lots: [], projets: PROJETS(), lignes: LIGNES(), programmes: PROGRAMMES, structures: STRUCTURES, grandsProgrammes: [{ id: 1, Nom: 'InnovationS' }], now: NOW
  }, extra));
  const nodeOf = (model, name) => model.programmes.flatMap(group => group.projects).find(node => node.name === name);

  describe('Import — un projet de Grist retrouvé par un dossier n\'est pas donné en silence à d\'autres (point 14, « NanoVectors » en triple)', function () {
    it('la cause : sans le garde-fou, les trois dossiers retrouvent le même projet de Grist (un par N° OPE, deux par le N° de décision partagé)', function () {
      const m = pure();
      ['Nouvelles céramiques', 'NanOVEctors_Lysoso', 'NLOptics'].forEach(name => { assertEqual(m.single(name).projectId, 1, name); assertEqual(m.single(name).status, 'sure', name); });
      assertEqual(m.single('Nouvelles céramiques').rung, 1);
      assertEqual(m.single('NLOptics').rung, 2);
    });

    it('`matchAll` : le dossier qui porte la ligne OPE garde le projet ; les deux autres passent à « à confirmer », « déjà pris par … », avec le projet en première piste', function () {
      const m = pure();
      const owner = m.match('Nouvelles céramiques');
      assertEqual(owner.status, 'sure'); assertEqual(owner.projectId, 1); assertFalse(!!owner.claimedBy);
      ['NanOVEctors_Lysoso', 'NLOptics'].forEach(name => {
        const other = m.match(name);
        assertEqual(other.status, 'maybe', name + ' : à confirmer'); assertEqual(other.claimedBy.name, 'Nouvelles céramiques');
        assertEqual(other.projectId, 1, 'la piste reste proposée : rien n\'est refusé'); assertEqual(other.candidates[0].id, 1);
        assertTrue(other.reason.startsWith('Déjà pris par « Nouvelles céramiques »') && other.reason.length < 110, 'une ligne, qui nomme l\'autre dossier : ' + other.reason);
      });
    });

    it('rien n\'est refusé : confirmer le projet reste possible, créer aussi (le choix de la personne l\'emporte)', function () {
      const first = pure(), key = first.by('NLOptics').key;
      const confirmed = pure({ decisions: new Map([[key, { mode: 'project', projectId: 1, confirmed: true }]]) });
      assertEqual(confirmed.table.rows.find(row => row.key === key).target.id, 1, 'confirmé : le projet de Grist est la cible');
      const created = pure({ decisions: new Map([[key, { mode: 'new', confirmed: true }]]) });
      const row = created.table.rows.find(item => item.key === key);
      assertTrue(!row.target || row.target.id !== 1, 'créé : le projet de Grist n\'est pas touché');
      assertTrue(created.table.plan.phase2.some(op => op.table === 'Projets' && op.kind === 'add'), 'un projet est créé à « Écrire »');
    });

    it('sans effet quand tout va bien : plusieurs dossiers retrouvés chacun par un N° OPE du projet, deux dossiers de même nom, un projet sans propriétaire par N° OPE', function () {
      // un projet de Grist qui porte deux OPE de l'export, chacune citée par un dossier d'un autre nom : les deux le retrouvent par leur N° OPE
      const both = pure({ projets: [Object.assign(PROJETS()[0], { Ligne_OPE: ['L', 1, 2] })] });
      assertEqual(both.match('Nouvelles céramiques').status, 'sure'); assertEqual(both.match('NanOVEctors_Lysoso').status, 'sure');
      assertEqual(both.match('NanOVEctors_Lysoso').rung, 1);
      // aucun dossier ne retrouve le projet par un N° OPE : le N° de décision seul ne désigne pas de propriétaire, rien ne change
      const none = pure({ rows: ROWS().filter(item => item.Projet !== 'Nouvelles céramiques'), projets: [Object.assign(PROJETS()[0], { Ligne_OPE: null })], lignes: LIGNES().slice(1) });
      ['NanOVEctors_Lysoso', 'NLOptics'].forEach(name => { assertEqual(none.match(name).status, 'sure', name); assertFalse(!!none.match(name).claimedBy, name); });
      // deux entrées de même nom (réattribution, prolongation : lignes du même projet) : jamais « prises » l'une par l'autre
      const ctx = pure().ctx;
      const entry = (key, ope, extra) => Object.assign({ key, name: 'Nouvelles céramiques', opes: [{ key: ope, ope }], decisions: [DECISION] }, extra);
      const twin = L().matchAll([entry('a', 'OPE-NANO'), entry('b', 'OPE-LYS')], ctx);
      assertFalse(!!twin.get('b').claimedBy, 'même nom : même projet');
    });

    it('de vrais doublons dans Grist ne donnent jamais trois « trouvé » : trois lignes « NanoVectors » → « plusieurs candidats », rien de rapproché en silence', function () {
      const projets = [1, 2, 3].map(id => ({ id, Acronyme: 'NanoVectors', Projet: 'NanoVectors', Programme: 1, Type_projet: 'Projet', numero_descisions_OLD: DECISION }));
      const m = pure({ projets, lignes: LIGNES().map(item => Object.assign({}, item)) });
      const statuses = ['Nouvelles céramiques', 'NanOVEctors_Lysoso', 'NLOptics'].map(name => m.match(name).status);
      assertFalse(statuses.includes('sure'), 'aucun dossier n\'est rapproché en silence de l\'un des trois doublons : ' + statuses.join(', '));
    });
  });

  describe('Contrôle de gestion — un projet de Grist déjà pris par un autre dossier se signale et se règle', function () {
    it('le dossier qui porte la ligne OPE est trouvé ; les deux autres sont « à confirmer » et disent par qui le projet est pris', function () {
      const model = control();
      assertEqual(nodeOf(model, 'Nouvelles céramiques').status, 'found');
      ['NanOVEctors_Lysoso', 'NLOptics'].forEach(name => {
        const node = nodeOf(model, name);
        assertEqual(node.status, 'probable', name); assertEqual(node.claimedBy, 'Nouvelles céramiques', name);
        assertTrue(node.reason.includes('Nouvelles céramiques'), 'la raison nomme l\'autre dossier : ' + node.reason);
      });
    });

    it('le correctif propose de créer le projet ou de choisir (le projet pris compris), et les boutons posent le choix au brouillon', function () {
      const node = nodeOf(control(), 'NLOptics');
      const fix = node.fixes.find(item => item.gap === 'projet');
      assertTrue(!!fix && fix.tone === 'choice', 'un choix à faire (orange)');
      assertTrue(fix.label.includes('déjà pris par « Nouvelles céramiques »'), fix.label);
      const labels = fix.acts.map(act => act.label);
      assertEqual(labels[0], 'Créer le projet'); assertTrue(labels.some(text => text.includes('NanoVectors')), 'garder le projet reste possible : ' + labels.join(' | '));
      const create = fix.acts[0].change;
      assertEqual(create.type, 'decision'); assertEqual(create.key, node.key); assertEqual(create.patch.mode, 'new');
      const keep = fix.acts.find(act => act.label.includes('NanoVectors')).change;
      assertEqual(keep.patch.projectId, 1); assertTrue(keep.patch.confirmed);
    });

    it('un projet qui n\'est pas pris reste « trouvé » : le garde-fou ne touche pas les rapprochements ordinaires', function () {
      const model = control({ rows: ROWS().filter(item => item.Projet === 'Nouvelles céramiques') });
      const node = nodeOf(model, 'Nouvelles céramiques');
      assertEqual(node.status, 'found'); assertEqual(node.claimedBy, '');
      assertFalse(node.fixes.some(item => item.gap === 'projet'), 'rien à régler sur le projet');
    });
  });
})();
