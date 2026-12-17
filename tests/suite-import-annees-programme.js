/**
 * Non-regression suite : l'import lit, compare et écrit l'attribué de TOUS les exercices du programme (2022 à 2030) — 17/12/2026, audit approfondi, constat C2.
 *
 * Avant ce correctif, les fichiers d'import portaient leur propre liste de cinq années (2022 à 2026) : le montant du premier financement de l'exercice 2027 (1er janvier 2027) n'était
 * ni créé dans Import_Financements ni lu dans l'envoi du script, ni comparé d'un envoi à l'autre, ni écrit sur la ligne OPE, et la vérification « somme des années = attribué » criait au faux.
 *
 * Règles (générales, pas seulement 2027) :
 *  - une colonne « Attribué AAAA » par exercice de la liste partagée js/core/program-years.js (CoreYears), de la table d'arrivée à Lignes_OPE : changer la liste change l'import ;
 *  - 2022 à 2026 restent obligatoires dans un fichier (ils y sont depuis le début) ; les exercices d'après sont FACULTATIFS : un fichier ou un envoi d'avant le 17/12/2026 se charge comme avant ;
 *  - l'attribué d'un exercice s'additionne d'une ligne de financement à l'autre, comme celui des autres ; un exercice absent de l'export n'écrit rien (jamais un 0) ;
 *  - un envoi se compare à l'envoi validé sur tous les exercices : un montant 2027 qui bouge est un écart ;
 *  - les colonnes de Lignes_OPE manquantes sont créées en NOMBRE juste avant l'écriture, et l'attribué d'un exercice à venir s'écrit par id de ligne.
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const K = () => window.ImportLotsLogic;
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const NOW = Date.UTC(2027, 0, 4);
  const years = () => window.CoreYears.list();
  const colOf = year => `Attribue_${year}`;
  const labelOf = year => `Attribué ${year}`;
  const byId = id => document.getElementById(id);
  const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));
  const withIds = rows => rows.map((row, i) => Object.assign({ id: i + 1 }, row));
  const columnar = rows => {
    const keys = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(k => k !== 'id')));
    const out = { id: rows.map(row => row.id) };
    keys.forEach(k => { out[k] = rows.map(row => (row[k] === undefined ? null : row[k])); });
    return out;
  };

  const OPE = 'OPE-2027-0001';
  const exportLine = (extra = {}, ope = OPE) => Object.assign({
    Programme: 'FARE', Projet: 'Chaire santé', Financeur: 'InnovationS', Financeurs_du_projet: 'InnovationS', N_OPE: ope, Ligne_budgetaire: 'CRB 1 / SO 2',
    Date_debut: UTC(2027, 1, 1), Date_fin: UTC(2029, 12, 31), Structure: 'AGRH'
  }, extra);
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }];
  const STRUCT = [{ id: 1, Acronyme: 'AGRH', Nom_Complet: 'Direction des ressources humaines' }];
  const projet = extra => Object.assign({ id: 10, Acronyme: 'CHAIRE', Projet: 'Chaire santé', Programme: 1, Ligne_OPE: ['L', 1], Statut_operationnel_projet: 'en cours' }, extra);
  // La ligne OPE de Grist : sans aucun montant, ni date : tout ce que l'export donne est à écrire.
  const bareLine = extra => Object.assign({ id: 1, N_OPE: OPE, installe_chez: 1 }, extra);

  function build({ journal, projets = [projet()], lignes = [bareLine()] }) {
    const lines = L().latestVersions(withIds(journal)).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
    const ctx = L().buildContext({ projets, lignes, programmes: PROGRAMMES, structures: STRUCT, withAmounts: true });
    const matches = L().matchAll(grouped.entries, ctx);
    const table = L().buildTable({ entries: grouped.entries, matches, decisions: new Map(), edits: new Map(), ctx, now: NOW });
    return { ctx, table, plan: table.plan };
  }
  const ligneOp = (plan, id = 1) => plan.phase1.find(op => op.table === 'Lignes_OPE' && op.id === id);

  describe('Import UB Invest : tous les exercices du programme (règles, audit C2)', function () {
    it('l\'import suit la liste partagée du programme : une colonne « Attribué AAAA » par exercice, de la table d\'arrivée à Lignes_OPE', function () {
      assertTrue(years().length >= 9 && years()[0] === 2022 && years()[years().length - 1] === 2030, 'la liste partagée couvre 2022 à 2030');
      assertDeepEqual(L().YEAR_COLUMNS, years().map(colOf), 'l\'import lit la même liste que le reste du widget');
      const source = new Map(L().SOURCE_COLUMNS.map(col => [col.id, col]));
      const amounts = new Map(L().AMOUNT_COLUMNS.map(col => [col.id, col]));
      years().forEach(year => {
        assertTrue(source.has(colOf(year)), `la table d'arrivée a ${colOf(year)}`);
        assertEqual(source.get(colOf(year)).type, 'Numeric'); assertEqual(source.get(colOf(year)).label, labelOf(year));
        assertTrue(amounts.has(colOf(year)), `Lignes_OPE reçoit ${colOf(year)}`);
        assertEqual(amounts.get(colOf(year)).type, 'Numeric'); assertEqual(amounts.get(colOf(year)).label, labelOf(year));
      });
    });

    it('un fichier d\'avant 2027 se charge comme avant (2022 à 2026 obligatoires, la suite facultative) ; un exercice à venir est lu en nombre quand il est là', function () {
      const base = ['Programme', 'Projet', 'Financeur', 'Financeurs du projet', 'N° OPE', 'Libellé opération', 'Ligne budgétaire', 'Date début', 'Date fin', 'Montant attribué', 'Part du projet',
        'Consommé AE', 'Consommé CP', 'Disponible AE', 'Disponible CP', 'Statuts', 'N° décision', 'Structure', 'Établissement'];
      const required = years().filter(year => year <= 2026).map(labelOf), later = years().filter(year => year > 2026).map(labelOf);
      const rowOf = headers => headers.map(h => (h === 'N° OPE' ? 'OPE-2027-0001' : h === 'Projet' ? 'P' : /^Attribué 2027$/.test(h) ? 25000 : /^Attribué/.test(h) ? 0 : /^Date/.test(h) ? '2027-01-01' : 0));
      const read = headers => L().readExport([headers, rowOf(headers)], new Date(Date.UTC(2027, 0, 4, 12, 0, 0)), () => UTC(2027, 1, 1));
      const old = read(base.concat(required));
      assertEqual(old.missing.length, 0, `un export sans ${later.join(', ')} reste accepté : ${old.missing.join(', ')}`);
      assertEqual(old.records.length, 1); assertEqual(old.records[0].Attribue_2027, undefined, 'colonne absente : rien à lire, jamais un 0');
      const recent = read(base.concat(required, later));
      assertEqual(recent.missing.length, 0); assertEqual(recent.records[0].Attribue_2027, 25000, 'l\'exercice 2027 est lu en nombre');
      assertEqual(recent.records[0].Attribue_2030, 0, 'et le dernier exercice du programme aussi');
      const lacking = read(base.concat(required.filter(label => label !== labelOf(2024)), later));
      assertDeepEqual(lacking.missing, [labelOf(2024)], 'un exercice qui a toujours été envoyé reste obligatoire : sans lui, le fichier est refusé et la colonne nommée');
    });

    it('la vérification « somme des années = montant attribué » compte tous les exercices : plus de faux avertissement quand l\'attribué court sur 2027', function () {
      const line = (extra) => withIds([exportLine(Object.assign({ Montant_attribue: 100000 }, extra))]);
      const issues = rows => L().checkLines(L().latestVersions(rows).lines).filter(issue => issue.check === 'annees');
      assertEqual(issues(line({ Attribue_2026: 60000, Attribue_2027: 40000 })).length, 0, '60 000 + 40 000 = 100 000');
      assertEqual(issues(line({ Attribue_2026: 60000 })).length, 1, 'sans l\'exercice 2027, la somme (60 000) ne fait pas 100 000 : l\'avertissement reste');
      assertEqual(issues(line({ Attribue_2027: 70000, Attribue_2030: 30000 })).length, 0, 'jusqu\'au dernier exercice du programme');
    });

    it('l\'attribué d\'un exercice à venir s\'additionne d\'une ligne de financement à l\'autre et s\'écrit sur la ligne OPE, par son id', function () {
      const { plan } = build({ journal: [
        exportLine({ Montant_attribue: 30000, Attribue_2027: 20000, Attribue_2028: 10000 }),
        exportLine({ Montant_attribue: 15000, Attribue_2027: 5000, Attribue_2030: 10000 }, OPE)
      ].map((line, i) => Object.assign({}, line, { Ligne_budgetaire: `CRB ${i} / SO` })) });
      const op = ligneOp(plan);
      assertTrue(!!op, 'une écriture sur la ligne OPE'); assertEqual(op.kind, 'update');
      assertEqual(op.fields.Montant_attribue, 45000);
      assertEqual(op.fields.Attribue_2027, 25000, 'les deux financements de l\'exercice 2027 s\'additionnent');
      assertEqual(op.fields.Attribue_2028, 10000); assertEqual(op.fields.Attribue_2030, 10000);
      assertFalse('Attribue_2029' in op.fields, 'un exercice absent de l\'export n\'écrit rien (jamais un 0)');
      assertFalse('Attribue_2026' in op.fields);
      assertTrue(plan.neededAmounts, 'les colonnes de montants sont à créer avant l\'écriture');
    });

    it('la part « sans masse » du projet lit TOUS les exercices du programme : 2027, 2028 et 2030 sont posés année par année, aucun reste « non réparti »', function () {
      // La règle « sans masse » n'est pas validée en écriture (CoreOpes.shareRule) : ce test garde la LECTURE (une liste d'exercices qui s'arrêterait à 2026 reverserait tout sur l'année du N° OPE).
      const journal = [exportLine({ Montant_attribue: 100000, Attribue_2027: 60000, Attribue_2028: 30000, Attribue_2030: 10000 })];
      const lines = L().latestVersions(withIds(journal)).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
      const ctx = L().buildContext({ projets: [projet()], lignes: [bareLine()], programmes: PROGRAMMES, structures: STRUCT, withAmounts: true, withShare: true, hasColumn: () => true, isFormula: () => false });
      const matches = L().matchAll(grouped.entries, ctx);
      const table = L().buildTable({ entries: grouped.entries, matches, decisions: new Map(), edits: new Map(), ctx, now: NOW });
      const share = table.rows[0].lines[0].share;
      assertEqual(share.on, true); assertEqual(share.why, '');
      years().forEach(year => assertEqual(share.wanted[year], { 2027: 60000, 2028: 30000, 2030: 10000 }[year], `part ${year} lue dans l'export`));
      assertEqual(share.unsplit, null, 'les exercices couvrent tout le total : rien n\'est rejeté sur l\'année du N° OPE');
      assertDeepEqual(share.cells.map(cell => [cell.column, cell.value]).sort(), [['c2027_M00_Sans_masse', 60000], ['c2028_M00_Sans_masse', 30000], ['c2030_M00_Sans_masse', 10000]]);
    });

    it('un attribué 2027 qui change entre deux envois est un écart : « Attribué 2027 » est dit, avant et après', function () {
      let nextId = 1;
      const row = (lot, extra) => Object.assign({ id: nextId++, Lot: lot, Cle_ligne: 'OPE-2027-0001|InnovationS|CRB 1 / SO 2', Exporte_le: 1, Montant_attribue: 25000 }, exportLine(extra));
      const before = [row('2026-12-30T10:00:00Z', { Attribue_2027: 25000 })], same = [row('2027-01-04T10:00:00Z', { Attribue_2027: 25000 })], moved = [row('2027-01-04T10:00:00Z', { Attribue_2027: 15000, Attribue_2028: 10000 })];
      assertEqual(K().compareLots(same, before).changed.length, 0, 'identique : rien');
      const diff = K().compareLots(moved, before);
      assertEqual(diff.changed.length, 1);
      const labels = diff.changed[0].diffs.map(d => d.label);
      assertIncludes(labels.join('|'), labelOf(2027)); assertIncludes(labels.join('|'), labelOf(2028));
      const d2027 = diff.changed[0].diffs.find(d => d.id === colOf(2027));
      assertEqual(d2027.before, 25000); assertEqual(d2027.after, 15000);
      assertDeepEqual(K().COMPARED.filter(([id]) => /^Attribue_/.test(id)).map(([id]) => id), years().map(colOf), 'la comparaison suit la liste partagée');
    });
  });

  describe('Import UB Invest : la page crée les colonnes des exercices à venir et y écrit (audit C2)', function () {
    async function setup() {
      window.__mockSetTable('Import_Financements', columnar(withIds([exportLine({ Montant_attribue: 25000, Attribue_2027: 25000 })])));
      window.__mockSetTable('Projets', columnar([projet()])); window.__mockSetTable('Lignes_OPE', columnar([bareLine()]));
      window.__mockSetTable('Programmes', columnar(PROGRAMMES)); window.__mockSetTable('Structures', columnar(STRUCT));
      window.__mockSetTable('Import_Lots', columnar([]));
      window.__TEST_CALLS__.length = 0;
      window.ImportHistoriquePage.resetState(); await window.ImportHistoriquePage.open();
    }
    async function write() {
      click(byId('ih-write-open'));
      const box = byId('ih-ack'); box.checked = true; fire(box, 'change');
      click(byId('ih-write'));
      await waitFor(() => document.querySelector('.ih-banner, .ih-bilan'), 'résultat de l\'écriture');
    }

    it('« Écrire » crée les colonnes d\'exercice qui manquent à Lignes_OPE en NOMBRE, y pose l\'attribué 2027 par id, et la relecture ne trouve plus rien à écrire', async function () {
      await setup();
      await write();
      const added = window.__TEST_CALLS__.filter(call => call.type === 'AddColumn' && call.table === 'Lignes_OPE').map(call => call);
      years().forEach(year => {
        const call = added.find(item => item.colId === colOf(year));
        assertTrue(!!call, `${colOf(year)} créée dans Lignes_OPE`);
        assertEqual(call.colInfo.type, 'Numeric', `${colOf(year)} en nombre`);
      });
      const lignes = await CoreGrist.getTable('Lignes_OPE');
      assertEqual(lignes.length, 1, 'aucune ligne OPE créée'); assertEqual(lignes[0].id, 1);
      assertEqual(lignes[0].Attribue_2027, 25000, 'l\'attribué de l\'exercice 2027 est sur la ligne OPE');
      assertEqual(lignes[0].Montant_attribue, 25000);
      assertEqual(window.ImportHistoriquePage.state.bilan.problems.length, 0, JSON.stringify(window.ImportHistoriquePage.state.bilan.problems));
      assertEqual(window.ImportHistoriquePage.state.table.plan.counts.montantsEcrits, 0, 'relu : plus rien à écrire');
    });
  });
})();
