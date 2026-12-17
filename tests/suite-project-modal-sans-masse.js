/**
 * Non-regression suite : la fiche projet montre « Sans masse » et les années d'avant 2026 / d'après 2029 SEULEMENT quand la colonne n'est pas vide — 10/12/2026.
 *
 * Antoine : « dans la modale projet, uniquement quand la colonne est non vide, la rajouter dans les tableaux de budget ». L'import UB Invest pose la part de chaque projet « sans masse »
 * (`c2026_M00_Sans_masse[_rang]`) et, pour les OPE d'avant 2026, sur les colonnes 2022-2025 : la fiche les affiche quand elles portent un montant, les compte dans les totaux (carte, bandeau,
 * total croisé), ne les écrit à l'enregistrement que si la personne les a changées, et les suit quand une OPE change de rang ou quitte le projet.
 */
(function () {
  'use strict';

  const O = () => window.CoreOpes;
  const modalEl = () => document.getElementById('cp-project-modal');
  const cards = () => Array.from(modalEl().querySelectorAll('.cp-ope'));
  const card = rank => modalEl().querySelector(`.cp-ope[data-ope-rank="${rank}"]`);
  const calls = type => window.__TEST_CALLS__.filter(call => call.type === type);
  const flat = text => text.replace(/[\s  ]+/g, ' ').trim();
  const input = column => modalEl().querySelector(`[data-fin="${column}"]`);
  const years = rank => Array.from(new Set(Array.from(card(rank).querySelectorAll('[data-fin]')).map(i => Number(i.dataset.year)))).sort();
  const projectRecord = id => window.CoreState.getTable('Projets').find(p => p.id === id);
  const summary = () => flat(modalEl().querySelector('[data-fin-summary]').textContent);
  const label = () => flat(modalEl().querySelector('.cp-fin-summary-label').textContent);
  const setFin = (column, value) => { const i = input(column); assertTrue(!!i, `champ ${column} introuvable`); setValue(i, String(value)); fire(i, 'input'); };

  async function loadFixtureState() {
    const tables = await window.CoreGrist.loadAllTables();
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
  }
  // Ajoute à Projets (magasin du mock) des colonnes de montants et leurs valeurs pour la ligne `id`, comme après un import.
  async function giveColumns(id, values, upTo = 1) {
    const table = await window.grist.docApi.fetchTable('Projets');
    const at = table.id.indexOf(id);
    for (let rank = 2; rank <= upTo; rank += 1) {
      O().createdColumnsOf(rank).forEach(col => { if (!table[col]) table[col] = table.id.map(() => (col.startsWith('Ligne_OPE') ? ['L'] : (/^c\d{4}_/.test(col) ? 0 : ''))); });
    }
    Object.entries(values).forEach(([col, value]) => {
      if (!table[col]) table[col] = table.id.map(() => (col.startsWith('Ligne_OPE') ? ['L'] : (/^c\d{4}_/.test(col) ? 0 : '')));
      table[col][at] = value;
    });
    window.__mockSetTable('Projets', table);
    await loadFixtureState();
  }
  const SANS = (year, rank) => O().noMassColumn(rank || 1, year);

  describe('Fiche projet — « Sans masse » et années en plus : visibles seulement quand ils portent un montant', function () {
    it('sans montant en plus : le tableau habituel (3 masses × 2026-2029), « Prévisionnel 2026–2029 », aucune ligne « Sans masse »', async function () {
      await loadFixtureState();
      window.ProjectModal.open(projectRecord(11));
      assertEqual(card(1).querySelector('[data-nature="S"]'), null, 'pas de ligne « Sans masse »');
      assertDeepEqual(years(1), [2026, 2027, 2028, 2029]);
      assertEqual(label(), 'Prévisionnel 2026–2029');
    });

    it('une colonne « sans masse » vide (ou à 0) ne montre rien : seule une colonne non vide s\'ajoute', async function () {
      await giveColumns(11, { [SANS(2026)]: 0 });
      window.ProjectModal.open(projectRecord(11));
      assertEqual(card(1).querySelector('[data-nature="S"]'), null);
      assertEqual(label(), 'Prévisionnel 2026–2029');
    });

    it('une colonne « sans masse » non vide ajoute la ligne « Sans masse » à la carte, avec sa valeur, son total et sa bulle ? ; le total de la carte et le bandeau la comptent', async function () {
      await giveColumns(11, { [SANS(2026)]: 1075300, c2026_M10_Fonctionnement: 1000 });
      window.ProjectModal.open(projectRecord(11));
      const row = card(1).querySelector('tr[data-nature="S"]');
      assertTrue(!!row, 'la ligne « Sans masse » est là');
      assertIncludes(flat(row.querySelector('th').textContent), 'Sans masse');
      assertEqual(input(SANS(2026)).value, '1075300');
      assertEqual(row.querySelectorAll('[data-fin]').length, 4, 'une case par année (2026-2029)');
      assertEqual(flat(row.querySelector('[data-row-total]').textContent), nb(1075300));
      assertEqual(flat(card(1).querySelector('[data-ope-sum]').textContent), '1 076 300 €');
      assertEqual(summary(), '1 076 300 €');
      const help = row.querySelector('th .help-icon');
      assertTrue(!!help, 'une bulle d\'aide « ? » explique la ligne, DANS sa cellule d\'intitulé');
      assertIncludes(help.dataset.helpText, 'masse');
      assertEqual(row.children.length, 6, 'intitulé + 4 années + total : la bulle ne décale aucune case');
    });

    it('une année d\'avant 2026 qui porte un montant s\'ajoute (2022 seule), pas les autres ; le bandeau dit « Prévisionnel 2022–2029 »', async function () {
      await giveColumns(11, { c2022_M30_Personnel: 500 });
      window.ProjectModal.open(projectRecord(11));
      assertDeepEqual(years(1), [2022, 2026, 2027, 2028, 2029]);
      assertEqual(input('c2022_M30_Personnel').value, '500');
      assertEqual(card(1).querySelectorAll('tr[data-nature]').length, 3, 'les trois masses seulement (pas de sans masse)');
      assertEqual(label(), 'Prévisionnel 2022–2029');
      assertIncludes(summary(), '500');
    });

    it('une année en plus, sans montant (colonne existante à 0) : rien n\'est ajouté', async function () {
      await giveColumns(11, { c2024_M10_Fonctionnement: 0, c2030_M10_Fonctionnement: 0 });
      window.ProjectModal.open(projectRecord(11));
      assertDeepEqual(years(1), [2026, 2027, 2028, 2029]);
    });

    it('chaque rang a sa propre forme : « sans masse » de l\'OPE 2 seulement, l\'OPE 1 garde son tableau habituel', async function () {
      await giveColumns(11, { Ligne_OPE_2: ['L', 2], [SANS(2027, 2)]: 40 }, 2);
      window.ProjectModal.open(projectRecord(11));
      assertEqual(card(1).querySelector('[data-nature="S"]'), null, 'OPE 1 : pas de ligne');
      assertTrue(!!card(2).querySelector('tr[data-nature="S"]'), 'OPE 2 : ligne « Sans masse »');
      assertEqual(input(SANS(2027, 2)).value, '40');
    });

    it('le total croisé (dès deux OPE) montre « Sans masse » et les années en plus quand l\'une des OPE les porte, et les compte', async function () {
      await giveColumns(11, { Ligne_OPE_2: ['L', 2], [SANS(2027, 2)]: 40, c2022_M10_Fonctionnement: 60, c2026_M10_Fonctionnement: 10 }, 2);
      window.ProjectModal.open(projectRecord(11));
      const cross = modalEl().querySelector('.cp-fin-cross');
      assertTrue(!!cross.querySelector('thead th:nth-child(2)') && flat(cross.querySelector('thead').textContent).includes('2022'), 'la colonne 2022 est dans le total croisé');
      assertTrue(Array.from(cross.querySelectorAll('tbody th')).some(th => flat(th.textContent) === 'Sans masse'), 'la ligne « Sans masse » est dans le total croisé');
      assertEqual(flat(cross.querySelector('[data-cross-grand]').textContent), '110');
      modalEl().querySelector('[data-total-mode="ope"]').click();
      assertEqual(flat(modalEl().querySelector('.cp-fin-cross [data-cross-grand]').textContent), '110');
      assertEqual(summary(), '110 €');
    });

    it('sans OPE qui porte « sans masse », le total croisé n\'a pas cette ligne', async function () {
      await giveColumns(11, { Ligne_OPE_2: ['L', 2], c2026_M10_Fonctionnement_2: 5 }, 2);
      window.ProjectModal.open(projectRecord(11));
      assertFalse(Array.from(modalEl().querySelectorAll('.cp-fin-cross tbody th')).some(th => flat(th.textContent) === 'Sans masse'));
      assertEqual(label().startsWith('Prévisionnel 2026–2029'), true);
    });

    it('rouvrir en création, ou sur un autre projet, retire la ligne et les années du projet précédent', async function () {
      await giveColumns(11, { [SANS(2026)]: 9, c2023_M10_Fonctionnement: 3 });
      window.ProjectModal.open(projectRecord(11));
      assertTrue(!!card(1).querySelector('[data-nature="S"]'));
      assertTrue(years(1).includes(2023));
      window.ProjectModal.open();
      assertEqual(card(1).querySelector('[data-nature="S"]'), null, 'création : pas de ligne « Sans masse »');
      assertDeepEqual(years(1), [2026, 2027, 2028, 2029]);
      assertEqual(label(), 'Prévisionnel 2026–2029');
      window.ProjectModal.open(projectRecord(10));
      assertEqual(card(1).querySelector('[data-nature="S"]'), null);
      assertDeepEqual(years(1), [2026, 2027, 2028, 2029]);
    });
  });

  describe('Fiche projet — « Sans masse » et années en plus : enregistrement', function () {
    it('un enregistrement qui n\'y touche pas n\'écrit AUCUNE colonne « en plus » et n\'en crée aucune (les montants importés restent intacts)', async function () {
      await giveColumns(11, { [SANS(2026)]: 1075300, c2022_M30_Personnel: 500 });
      window.ProjectModal.open(projectRecord(11));
      setFin('c2026_M10_Fonctionnement', 12); // une modification ordinaire
      await modalEl().querySelector('[data-cp-save]').onclick();
      assertEqual(modalEl().querySelector('#cp-project-error').textContent, '');
      assertEqual(calls('AddColumn').filter(call => /^c\d{4}_/.test(call.colId)).length, 0, 'aucune colonne de montant créée : ' + calls('AddColumn').map(c => c.colId).join(', '));
      const update = calls('UpdateRecord')[0];
      assertEqual(update.fields.c2026_M10_Fonctionnement, 12);
      assertFalse(Object.keys(update.fields).some(key => /M00_Sans_masse/.test(key) || key === 'c2022_M30_Personnel'), 'aucune colonne en plus écrite : ' + Object.keys(update.fields).join(', '));
    });

    it('changer le « sans masse » ou une année en plus l\'écrit (colonne existante : aucune création)', async function () {
      await giveColumns(11, { [SANS(2026)]: 1075300, c2022_M30_Personnel: 500 });
      window.ProjectModal.open(projectRecord(11));
      setFin(SANS(2026), 1000);
      setFin('c2022_M30_Personnel', 0);
      assertEqual(summary(), '1 000 €');
      await modalEl().querySelector('[data-cp-save]').onclick();
      assertEqual(calls('AddColumn').filter(call => /^c\d{4}_/.test(call.colId)).length, 0, 'aucune colonne de montant créée : ' + calls('AddColumn').map(c => c.colId).join(', '));
      const update = calls('UpdateRecord')[0];
      assertEqual(update.fields[SANS(2026)], 1000);
      assertEqual(update.fields.c2022_M30_Personnel, 0);
    });

    it('une colonne « en plus » calculée (formule) n\'est jamais écrite', async function () {
      await giveColumns(11, { [SANS(2026)]: 7 });
      const real = window.CoreGrist.isFormulaColumn;
      window.CoreGrist.isFormulaColumn = (table, col) => col === SANS(2026) || (real ? real(table, col) : false);
      try {
        window.ProjectModal.open(projectRecord(11));
        setFin(SANS(2026), 9);
        setValue(modalEl().querySelector('#cp-comment'), 'Un autre champ change : c\'est lui seul qui part'); // en modification, seule une colonne changée est écrite (audit E1)
        await modalEl().querySelector('[data-cp-save]').onclick();
        assertEqual(calls('UpdateRecord').length, 1, 'la fiche est enregistrée');
        assertFalse(Object.keys(calls('UpdateRecord')[0].fields).includes(SANS(2026)), 'la colonne calculée n\'est jamais écrite');
      } finally { window.CoreGrist.isFormulaColumn = real; }
    });

    it('retirer l\'OPE 2 qui porte du « sans masse » demande confirmation, puis vide ses colonnes « en plus » (rien ne reste dans Grist)', async function () {
      await giveColumns(11, { Ligne_OPE_2: ['L', 2], [SANS(2027, 2)]: 40, c2023_M10_Fonctionnement_2: 6 }, 2);
      window.ProjectModal.open(projectRecord(11));
      card(2).querySelector('.cp-ope-del').click();
      assertFalse(card(2).querySelector('.cp-ope-confirm').hidden, 'confirmation avant de perdre un montant « sans masse »');
      card(2).querySelector('[data-ope-confirm-go]').click();
      assertEqual(cards().length, 1);
      await modalEl().querySelector('[data-cp-save]').onclick();
      const update = calls('UpdateRecord')[0];
      assertEqual(update.fields[SANS(2027, 2)], 0);
      assertEqual(update.fields.c2023_M10_Fonctionnement_2, 0);
    });

    it('retirer l\'OPE 2 : l\'OPE 3 monte en rang avec son « sans masse » et ses années en plus, écrits dans les colonnes du rang 2 (créées si besoin), celles du rang 3 vidées', async function () {
      await giveColumns(11, { Ligne_OPE_2: ['L', 2], c2026_M10_Fonctionnement_2: 5, Ligne_OPE_3: ['L', 3], [SANS(2026, 3)]: 250, c2024_M20_Investissement_3: 8 }, 3);
      window.ProjectModal.open(projectRecord(11));
      assertEqual(cards().length, 3);
      card(2).querySelector('.cp-ope-del').click();
      card(2).querySelector('[data-ope-confirm-go]').click();
      assertEqual(cards().length, 2);
      assertTrue(!!card(2).querySelector('tr[data-nature="S"]'), 'l\'OPE 3 devenue OPE 2 garde sa ligne « Sans masse »');
      assertEqual(input(SANS(2026, 2)).value, '250');
      assertEqual(input('c2024_M20_Investissement_2').value, '8');
      await modalEl().querySelector('[data-cp-save]').onclick();
      assertEqual(modalEl().querySelector('#cp-project-error').textContent, '');
      const created = calls('AddColumn').map(call => call.colId);
      const update = calls('UpdateRecord')[0];
      assertEqual(update.fields[SANS(2026, 2)], 250);
      assertEqual(update.fields.c2024_M20_Investissement_2, 8);
      assertEqual(update.fields[SANS(2026, 3)], 0, 'le rang 3 est vidé');
      assertEqual(update.fields.c2024_M20_Investissement_3, 0);
      // Toute colonne écrite existe : celles du rang 2 absentes de Projets ont été créées AVANT l'écriture, en Numeric.
      Object.keys(update.fields).filter(key => /M00_Sans_masse|^c20(0\d|1\d|2[0-5]|3\d)_/.test(key)).forEach(key => {
        const existing = (window.CoreState.getTable('Projets')[0] || {});
        assertTrue(key in existing || created.includes(key), `la colonne ${key} existe ou a été créée`);
      });
      assertTrue(created.includes(SANS(2026, 2)), 'la colonne « sans masse » du rang 2 est créée');
      calls('AddColumn').filter(call => /M00_Sans_masse|c2024_/.test(call.colId)).forEach(call => assertEqual(call.colInfo.type, 'Numeric'));
    });

    it('création d\'un projet : aucune colonne « en plus » n\'est écrite ni créée', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      assertEqual(modalEl().querySelectorAll('[data-fin-extra]').length, 0);
      const fields = (() => { const m = modalEl(); return Array.from(m.querySelectorAll('[data-fin]')).map(i => i.dataset.fin); })();
      assertFalse(fields.some(col => /M00_Sans_masse/.test(col) || /^c20(2[0-5]|30)_/.test(col)), 'le tableau de création reste 2026-2029 × trois masses');
    });
  });

  describe('Modale ligne OPE — « Sans masse » de la fiche projet, seulement quand elle est remplie', function () {
    const flatTable = modal => Array.from(modal.querySelectorAll('[data-ope-budget] .cp-bud-table tr')).map(tr => Array.from(tr.children).map(cell => flat(cell.textContent)));
    async function setup(extra) {
      await loadFixtureState();
      const lignes = window.CoreState.getTable('Lignes_OPE');
      const target = lignes[0].id;
      window.CoreState.setTable('Projets', [Object.assign({ id: 1, Acronyme: 'ALPHA', Projet: 'ALPHA', Type_projet: 'Projet', Ligne_OPE: ['L', target], c2026_M10_Fonctionnement: 1000 }, extra || {})]);
      return target;
    }
    it('« sans masse » rempli : une ligne « Sans masse » entre les trois masses et le total, comptée dans le total du projet', async function () {
      const id = await setup({ [SANS(2026)]: 500 });
      const modal = window.openEditOpeModal(id);
      const rows = flatTable(modal);
      assertTrue(rows.some(cells => cells[0] === 'Sans masse'), 'la ligne « Sans masse » : ' + JSON.stringify(rows));
      assertEqual(rows.find(cells => cells[0] === 'Total').slice(-1)[0], flat('1 500 €'), 'le total du projet compte le « sans masse »');
    });
    it('« sans masse » vide : aucune ligne de plus', async function () {
      const id = await setup({ [SANS(2026)]: 0 });
      assertFalse(flatTable(window.openEditOpeModal(id)).some(cells => cells[0] === 'Sans masse'));
    });
  });

  const nb = value => flat(Number(value).toLocaleString('fr-FR'));
})();
