/**
 * Non-regression suite : « Reversé à » sur les lignes OPE de reversement dans l'outil d'import financier — 30/11/2026.
 *
 * Antoine : « Tous les OPE liés à des conventions de reversement auront deux valeurs : elles sont généralement installées à la DR (ou à la DIESE) puis versées au partenaire de la
 * convention, normalement une OPE par partenaire. Il y a déjà ces infos dans plusieurs colonnes ; faut-il une colonne de plus pour clarifier les liens ? » — oui : `Lignes_OPE.Reverse_a`
 * (Ref:Structures), créée par le widget.
 *
 *  - ligne de reversement (Type_ligne_OPE = Reversement, ou sans type quand le projet a une convention de reversement) : l'export cite le PARTENAIRE ;
 *  - structure d'export égale à « Installé chez » OU à « Reversé à » : pas d'écart ;
 *  - autre structure connue, « Reversé à » vide : le partenaire est proposé (bleu) et écrit dans « Reversé à » ; « Installé chez » n'est jamais touchée ;
 *  - toute autre ligne : le comportement d'avant (écart orange).
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const P = () => window.ImportHistoriquePage;
  const byId = id => document.getElementById(id);
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));
  const columnar = rows => {
    const keys = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(k => k !== 'id')));
    const out = { id: rows.map(row => row.id) };
    keys.forEach(k => { out[k] = rows.map(row => (row[k] === undefined ? null : row[k])); });
    return out;
  };
  const NOW = Date.UTC(2026, 10, 30);
  const STRUCTURES = [{ id: 1, Acronyme: 'DR', Nom_Complet: 'Délégation régionale' }, { id: 2, Acronyme: 'SCPO', Nom_Complet: 'Sciences Po Bordeaux' }, { id: 3, Acronyme: 'BSA', Nom_Complet: 'Bordeaux Sciences Agro' }];
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }];
  const exportLine = (extra = {}) => Object.assign({
    id: 1, Lot: '2026-11-30T09:00:00Z', Programme: 'FARE', Projet: 'Projet partenaire', Financeur: 'InnovationS', N_OPE: 'OPE-REV', Ligne_budgetaire: 'CRB / SO', Date_debut: UTC(2024, 1, 1),
    Date_fin: UTC(2027, 12, 31), Structure: 'SCPO', Montant_attribue: 1000
  }, extra);
  const projet = (extra = {}) => Object.assign({ id: 10, Acronyme: 'PART', Projet: 'Projet partenaire', Programme: 1, Ligne_OPE: ['L', 1], Date_debut_Projet: UTC(2024, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31), Statut_operationnel_projet: 'En cours' }, extra);
  const ligne = (extra = {}) => Object.assign({ id: 1, N_OPE: 'OPE-REV', installe_chez: 1, Type_ligne_OPE: 'Reversement' }, extra);

  function build({ journal, projets, lignes, edits, confirm }) {
    const rows = journal.map((row, i) => Object.assign({ id: i + 1 }, row));
    const lines = L().latestVersions(rows).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
    const ctx = L().buildContext({ projets, lignes, programmes: PROGRAMMES, structures: STRUCTURES });
    const matches = new Map(grouped.entries.map(entry => [entry.key, L().matchEntry(entry, ctx)]));
    const decisions = new Map(confirm ? grouped.entries.map(entry => [entry.key, { mode: 'project', projectId: 10, confirmed: true }]) : []);
    const table = L().buildTable({ entries: grouped.entries, matches, decisions, edits: edits || new Map(), ctx, now: NOW });
    return { table, ctx, row: table.rows[0], line: table.rows[0].lines[0] };
  }
  const reverseOps = table => table.plan.phase1.filter(op => op.table === 'Lignes_OPE' && op.kind === 'update');

  describe('Import — « Reversé à » : lignes OPE de reversement', function () {
    it('ligne de reversement installée à la DR, export au partenaire : pas d\'écart ; le partenaire est proposé en bleu, « Installé chez » n\'est pas touchée', function () {
      const { table, row, line } = build({ journal: [exportLine()], projets: [projet()], lignes: [ligne()] });
      assertEqual(line.cell.state, 'same', 'pas d\'écart orange sur « Installé chez »'); assertEqual(line.cell.v, 'DR', 'la valeur de Grist est gardée');
      assertTrue(line.reverse.like); assertEqual(line.reverse.e, 'SCPO'); assertTrue(line.reverse.write); assertEqual(line.state, 'fill');
      assertEqual(row.state, 'mod'); assertEqual(row.anomalies, 0); assertEqual(table.ecarts, 0, 'aucun écart compté');
      const ops = reverseOps(table);
      assertEqual(ops.length, 1); assertDeepEqual(ops[0].fields, { Reverse_a: 2 }, 'seul « Reversé à » est écrit');
      assertDeepEqual(ops[0].before, { Reverse_a: 0 }); assertFalse('installe_chez' in ops[0].fields);
      assertTrue(table.plan.neededReverse); assertEqual(table.plan.counts.reversesEcrits, 1);
    });

    it('« Reversé à » déjà égal à la structure de l\'export : rien à écrire, aucun écart', function () {
      const { table, row, line } = build({ journal: [exportLine()], projets: [projet()], lignes: [ligne({ Reverse_a: 2 })] });
      assertEqual(line.cell.state, 'same'); assertFalse(line.reverse.write); assertEqual(line.reverse.g, 'SCPO');
      assertEqual(row.state, 'same'); assertEqual(reverseOps(table).length, 0); assertFalse(!!table.plan.neededReverse);
    });

    it('structure d\'export égale à « Installé chez » : rien à faire, « Reversé à » reste vide', function () {
      const { table, line } = build({ journal: [exportLine({ Structure: 'DR' })], projets: [projet()], lignes: [ligne()] });
      assertEqual(line.cell.state, 'same'); assertFalse(line.reverse.write); assertEqual(reverseOps(table).length, 0);
    });

    it('« Reversé à » rempli avec une AUTRE structure que celle de l\'export : l\'écart reste signalé (orange), rien n\'est écrit tout seul', function () {
      const { table, line } = build({ journal: [exportLine({ Structure: 'BSA' })], projets: [projet()], lignes: [ligne({ Reverse_a: 2 })] });
      assertEqual(line.cell.state, 'conf'); assertEqual(line.cell.alt, 'BSA'); assertFalse(line.reverse.write); assertEqual(reverseOps(table).length, 0);
    });

    it('ligne qui n\'est pas de reversement (type Projet, RH, ou sans type et projet sans convention) : le comportement d\'avant, écart orange, rien dans « Reversé à »', function () {
      ['Projet', 'RH', ''].forEach(type => {
        const { table, line } = build({ journal: [exportLine()], projets: [projet()], lignes: [ligne({ Type_ligne_OPE: type })] });
        assertEqual(line.cell.state, 'conf', `type « ${type} » : écart`); assertFalse(line.reverse.like); assertFalse(line.reverse.write); assertEqual(reverseOps(table).length, 0);
      });
    });

    it('sans type de ligne, un projet avec convention de reversement rend ses lignes « de reversement » ; un type Projet ou RH l\'emporte sur la convention', function () {
      const withConvention = type => build({ journal: [exportLine()], projets: [projet({ Convention_de_reversement: true })], lignes: [ligne({ Type_ligne_OPE: type })] }).line;
      assertTrue(withConvention('').reverse.like); assertTrue(withConvention('').reverse.write);
      assertFalse(withConvention('Projet').reverse.like); assertFalse(withConvention('RH').reverse.like);
      assertTrue(withConvention('Reversement').reverse.like);
    });

    it('structure d\'export inconnue de Grist : anomalie comme avant, « Reversé à » n\'est pas proposé', function () {
      const { row, line, table } = build({ journal: [exportLine({ Structure: 'PARTENAIRE INCONNU' })], projets: [projet()], lignes: [ligne()] });
      assertEqual(line.cell.state, 'bad'); assertFalse(line.reverse.write); assertEqual(row.anomalies, 1); assertEqual(reverseOps(table).length, 0);
    });

    it('une correction faite à la main sur la structure est respectée : le partenaire n\'est plus proposé', function () {
      const probe = build({ journal: [exportLine()], projets: [projet()], lignes: [ligne()] });
      const edited = build({ journal: [exportLine()], projets: [projet()], lignes: [ligne()], edits: new Map([[probe.line.cell.id, 'BSA']]) });
      assertFalse(edited.line.reverse.write); assertEqual(edited.line.cell.v, 'BSA'); assertEqual(edited.line.cell.state, 'fill', 'la correction remplace « Installé chez » (choix explicite)');
    });

    it('une ligne OPE créée par l\'import n\'a pas de « Reversé à » : sa structure est celle de l\'export, comme avant', function () {
      const { table, line } = build({ journal: [exportLine({ N_OPE: 'OPE-NEW' })], projets: [projet()], lignes: [ligne()], confirm: true });
      assertTrue(line.isNew); assertFalse(line.reverse.like); assertFalse(line.reverse.write);
      const add = table.plan.phase1.find(op => op.table === 'Lignes_OPE' && op.kind === 'add');
      assertEqual(add.fields.installe_chez, 2); assertFalse('Reverse_a' in add.fields);
    });

    it('la colonne est définie : Ref:Structures, jamais une formule, colonne affichée Acronyme, avec une description (bulle d\'aide)', function () {
      const def = L().reverseColumnDef();
      assertEqual(def.id, 'Reverse_a'); assertEqual(def.label, 'Reversé à'); assertEqual(def.type, 'Ref:Structures'); assertFalse(def.isFormula);
      assertDeepEqual(def.display, { like: 'installe_chez', column: 'Acronyme' }); assertIncludes(def.description, 'convention de reversement');
    });
  });

  describe('Import — « Reversé à » : la page', function () {
    async function setup({ lignes = [ligne()] } = {}) {
      window.__mockSetTable('Import_Financements', columnar([exportLine()]));
      window.__mockSetTable('Projets', columnar([projet()]));
      window.__mockSetTable('Lignes_OPE', columnar(lignes));
      window.__mockSetTable('Programmes', columnar(PROGRAMMES));
      window.__mockSetTable('Structures', columnar(STRUCTURES));
      P().resetState();
      await P().open();
    }

    it('la puce de la ligne montre « DR → SCPO » (en bleu : à renseigner), la fenêtre le compte, l\'écriture crée la colonne puis écrit le partenaire', async function () {
      await setup();
      const chip = document.querySelector('.ih-ln');
      assertIncludes(chip.textContent, 'DR'); assertIncludes(chip.querySelector('.ih-rev').textContent, '→ SCPO — Sciences Po Bordeaux');
      assertTrue(chip.querySelector('.ih-rev').classList.contains('is-fill')); assertIncludes(chip.querySelector('.ih-rev').title, 'sera écrit dans « Reversé à »');
      assertEqual(P().state.table.todo, 0); assertEqual(P().state.table.ready, 1);
      click(byId('ih-write-open'));
      assertIncludes(byId('ih-write-modal').textContent, '1 ligne OPE avec son partenaire de reversement');
      window.__TEST_CALLS__.length = 0;
      const box = byId('ih-ack'); box.checked = true; fire(box, 'change');
      click(byId('ih-write'));
      await waitFor(() => document.querySelector('.ih-banner'), 'résultat de l\'écriture');
      const added = window.__TEST_CALLS__.filter(call => call.type === 'AddColumn' && call.table === 'Lignes_OPE').map(call => call.colId);
      assertTrue(added.includes('Reverse_a'), 'la colonne « Reversé à » est créée : ' + added.join(', '));
      assertIncludes(document.querySelector('.ih-banner').textContent, 'Colonne « Reversé à » créée dans Lignes_OPE');
      const lignes = await CoreGrist.getTable('Lignes_OPE');
      assertEqual(lignes[0].Reverse_a, 2, 'le partenaire est écrit'); assertEqual(lignes[0].installe_chez, 1, '« Installé chez » n\'est pas touchée');
    });

    it('« Reversé à » déjà rempli : la puce montre « DR → SCPO » en gris, aucune colonne n\'est créée, rien à écrire', async function () {
      await setup({ lignes: [ligne({ Reverse_a: 2 })] });
      document.querySelector('[data-ih-filter="same"]').click(); // un projet déjà à jour n'est pas dans « À voir »
      const rev = document.querySelector('.ih-ln .ih-rev');
      assertTrue(!!rev && !rev.classList.contains('is-fill'));
      const plan = P().state.table.plan;
      assertFalse(!!plan.neededReverse, 'aucune colonne à créer'); assertEqual(plan.counts.reversesEcrits, 0); assertFalse(plan.phase1.some(op => op.fields && 'Reverse_a' in op.fields), '« Reversé à » n\'est pas réécrit');
    });

    it('le panneau de la structure donne « Reversé à » parmi les faits', async function () {
      await setup();
      document.querySelector('.ih-ln').click();
      assertIncludes(byId('ih-edit').textContent, 'Reversé à'); assertIncludes(byId('ih-edit').textContent, 'sera renseigné');
    });
  });
}());
