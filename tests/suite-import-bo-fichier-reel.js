/**
 * Non-regression suite : import BO (export FD02) — le PREMIER fichier réel d'Antoine (08/12/2026).
 *
 * Le fichier « FD02 - Consommation détaillée des AE-407(1).xlsx » était refusé en entier : « Fichier non chargé : 1 valeur illisible. Ligne 147, « EJ-Montant Budgétaire » : Somme : ».
 * La ligne 147 est la ligne de TOTAUX du fichier (« Somme : » dans la colonne d'un montant, les sommes à côté). Règles posées :
 *  - une ligne de total ou de sous-total (« Somme », « Total »…, sans N° OPE ni EJ) n'est jamais une ligne de dépenses : elle est mise de côté, et ses sommes SERVENT DE CONTRÔLE
 *    (la somme des lignes chargées lui est égale : pastille verte « Totaux conformes », sinon orange avec l'écart par colonne) ;
 *  - une cellule illisible ne refuse JAMAIS le fichier : le reste est chargé, la ligne fautive est « À régler » (Corriger la cellule, ou Ignorer la ligne), jamais écrite à moitié ;
 *  - les montants se lisent comme on les écrit en France (« 353 314,89 », « -16 719,94 », « (1 234,50) ») ; lignes vides et en-têtes répétés sautés ;
 *  - seul un fichier qui n'est pas un FD02 (colonnes obligatoires absentes) est refusé, avec le bouton pour en choisir un autre.
 * Tests GÉNÉRAUX : chaque variante de libellé de total, chaque colonne de montant, chaque choix de la personne.
 */
(function () {
  'use strict';

  const D = () => window.ImportDetailLogic;
  const L = () => window.ImportHistoriqueLogic;
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const serial = (y, m, d) => Date.UTC(y, m - 1, d) / 86400000 + 25569;

  const HEAD = ['Exercice', 'CRB', 'SO', null, 'Sous SO', 'Nature Dépenses', 'Code Opération', 'Référence Externe Opération', null, null, 'Code Analytique', 'Destination', 'Libellé Destination',
    'N° EJ\nN° EJX\nN° Mission\nN° DPC\nN° Virement \nN° Réimputation Budgétaire', 'Type Objet', 'Libellé objet de gestion', 'Date création Objet', 'Fournisseur', 'Etat', 'Date validation',
    'EJ-Montant Budgetaire', 'Montant Budgétaire SF', 'AE consommé hors \nvirement/réimputation budgétaire', 'AE Consommé sur\nvirement/réimputation budgétaire', 'Total AE Consommé', 'Total CP consommé', 'Domaine'];
  const TITLE = [null, null, null, 'Consommation détaillée AE', null, null, null, null, null, 'Données au 16/06/2026 11:08:42 GMT+02:00'];
  const labelOf = h => (h.startsWith('N° EJ') ? 'N° EJ' : h.startsWith('AE consommé hors') ? 'AE consommé hors' : h.startsWith('AE Consommé sur') ? 'AE Consommé sur' : h);
  const dataRow = extra => {
    const values = Object.assign({
      Exercice: 2026, CRB: '101 SG', SO: '1028R DIPE', 'Sous SO': '1028R-3', 'Nature Dépenses': 'FCT', 'Code Opération': 'OPE-FICT-001', Destination: 'D115', 'Libellé Destination': 'Pilotage',
      'N° EJ': 'CDE-0001', 'Type Objet': 'EJ', 'Libellé objet de gestion': 'Achat fictif', 'Date création Objet': { excelDate: serial(2025, 9, 10) }, Fournisseur: 'FOURNISSEUR FICTIF', Etat: 'CLOS',
      'EJ-Montant Budgetaire': 1500, 'Montant Budgétaire SF': 1400, 'AE consommé hors': 1200, 'AE Consommé sur': 0, 'Total AE Consommé': 1200, 'Total CP consommé': 800, Domaine: 'Recherche'
    }, extra || {});
    return HEAD.map(h => (h == null ? null : (values[labelOf(h)] === undefined ? null : values[labelOf(h)])));
  };
  // La ligne de totaux : `label` dans la colonne de la cellule `at` (par défaut « EJ-Montant Budgétaire », comme dans le vrai fichier), les sommes dans leur colonne.
  const totalsRow = (sums, label = 'Somme :', at = 'EJ-Montant Budgetaire') => {
    const row = HEAD.map(() => null);
    row[HEAD.indexOf(at)] = label;
    Object.keys(sums).forEach(name => { row[HEAD.findIndex(h => h && labelOf(h) === name)] = sums[name]; });
    return row;
  };
  const sheet = rows => [[], TITLE, HEAD].concat(rows);
  const read = rows => D().readFd02(sheet(rows), XlsxReader.excelDateToUnix);
  window.BoFixtures = { HEAD, TITLE, dataRow, totalsRow, sheet, serial };   // repris par suite-import-bo-relecture.js (chargée après)
  // Un fichier de 3 lignes (montants différents) et ses vrais totaux.
  const THREE = () => [dataRow({ 'N° EJ': 'CDE-1', 'Total AE Consommé': 100, 'Total CP consommé': 60 }), dataRow({ 'N° EJ': 'CDE-2', 'Total AE Consommé': 250.5, 'Total CP consommé': -10.25 }), dataRow({ 'N° EJ': 'CDE-3', 'Total AE Consommé': 40, 'Total CP consommé': 0 })];
  const THREE_TOTALS = { 'Total AE Consommé': '390,50', 'Total CP consommé': '49,75' };

  // ===========================================================================================================
  describe('Import BO — la ligne de totaux du fichier (cas réel du 08/12/2026)', function () {
    it('« Somme : » dans la colonne d\'un montant n\'est pas une valeur illisible : la ligne est mise de côté, ses sommes en français sont lues', function () {
      const out = read(THREE().concat([totalsRow({ 'Montant Budgétaire SF': '353 314,89', 'AE Consommé sur': '-16 719,94', 'Total AE Consommé': '330795,67', 'Total CP consommé': 335974.28 })]));
      assertEqual(out.records.length, 3, 'les trois lignes de dépenses'); assertEqual(out.errorCount, 0, 'aucune valeur illisible'); assertEqual(out.pending.length, 0);
      assertEqual(out.totalRows, 1);
      assertEqual(out.totals.line, 7, 'la ligne du fichier'); assertEqual(out.totals.label, 'Somme');
      assertEqual(out.totals.values.Montant_budgetaire_SF, 353314.89); assertEqual(out.totals.values.AE_consomme_sur_virement, -16719.94, 'un total négatif');
      assertEqual(out.totals.values.AE_consomme, 330795.67); assertEqual(out.totals.values.CP_consomme, 335974.28);
      assertFalse('AE_consomme_hors_virement' in out.totals.values, 'une colonne vide n\'est pas contrôlée');
    });

    ['Somme :', 'Somme', 'SOMME:', 'Total', 'TOTAL', 'Total général', 'Total générale', 'Totaux :', 'Somme totale', 'Cumul', 'Grand total'].forEach(label => {
      it(`le libellé « ${label} » (dans n'importe quelle colonne, sans N° OPE) est une ligne de total, jamais une ligne de dépenses ni une erreur`, function () {
        ['EJ-Montant Budgetaire', 'Fournisseur', 'Libellé objet de gestion', 'Total CP consommé'].forEach(column => {
          const out = read(THREE().concat([totalsRow({ 'Total AE Consommé': 390.5 }, label, column)]));
          assertEqual(out.records.length, 3, `${label} dans « ${column} » : les trois lignes seulement`); assertEqual(out.errorCount, 0); assertEqual(out.totalRows, 1);
          assertTrue(!!out.totals, 'les sommes sont gardées pour le contrôle'); assertEqual(out.totals.values.AE_consomme, 390.5);
        });
      });
    });

    it('un sous-total est ignoré sans servir de contrôle : seul le total du fichier compte', function () {
      const out = read(THREE().slice(0, 2).concat([totalsRow({ 'Total AE Consommé': 350.5 }, 'Sous-total'), THREE()[2], totalsRow({ 'Total AE Consommé': 390.5 }, 'Total général')]));
      assertEqual(out.records.length, 3); assertEqual(out.totalRows, 2); assertEqual(out.totals.values.AE_consomme, 390.5); assertEqual(out.totals.label, 'Total général');
    });

    it('une vraie ligne de dépenses dont le libellé contient « Total » n\'est PAS prise pour un total (elle a un code opération et un N° EJ)', function () {
      const out = read([dataRow({ 'Libellé objet de gestion': 'Total refonte du site', 'N° EJ': 'CDE-9' }), dataRow({ 'N° EJ': 'CDE-8', Fournisseur: 'Somme Toute SARL' })]);
      assertEqual(out.records.length, 2); assertEqual(out.totalRows, 0); assertEqual(out.totals, null);
    });

    it('les lignes vides et l\'en-tête répété (saut de page, deux exports collés) sont sautés sans bruit', function () {
      const out = read([dataRow(), [], HEAD.slice(), [null, null], dataRow({ 'N° EJ': 'CDE-2' })]);
      assertEqual(out.records.length, 2); assertEqual(out.errorCount, 0); assertEqual(out.blank, 2); assertEqual(out.repeatedHeaders, 1);
    });

    it('une ligne sans code opération qui n\'est pas un total est ignorée et comptée, sans erreur', function () {
      const out = read([dataRow(), dataRow({ 'Code Opération': null, 'Libellé objet de gestion': 'ligne de commentaire' })]);
      assertEqual(out.records.length, 1); assertEqual(out.ignored, 1); assertEqual(out.errorCount, 0);
    });

    it('les montants se lisent comme en France : espaces (insécables aussi), virgule, point de milliers, €, signe moins typographique, parenthèses = négatif', function () {
      const read1 = value => read([dataRow({ 'Total CP consommé': value })]).records[0].CP_consomme;
      assertEqual(read1('353 314,89'), 353314.89); assertEqual(read1('353 314,89 €'), 353314.89); assertEqual(read1('1.234,56'), 1234.56); assertEqual(read1('-16 719,94'), -16719.94);
      assertEqual(read1('−16 719,94'), -16719.94, 'moins typographique'); assertEqual(read1('(1 234,50)'), -1234.5); assertEqual(read1('1234.5'), 1234.5); assertEqual(read1(12.5), 12.5);
    });
  });

  // ===========================================================================================================
  describe('Import BO — une cellule illisible ne refuse jamais le fichier', function () {
    // Une cellule de texte dans chaque sorte de colonne : montant, entier, date.
    [['Total CP consommé', 'beaucoup', 'CP_consomme'], ['Total AE Consommé', 'à voir', 'AE_consomme'], ['EJ-Montant Budgetaire', 'Somme :', 'EJ_montant_budgetaire'],
      ['Montant Budgétaire SF', 'n/a', 'Montant_budgetaire_SF'], ['Exercice', 'deux mille', 'Exercice'], ['Date création Objet', 'hier', 'Date_creation']].forEach(([column, bad, id]) => {
      it(`« ${bad} » dans « ${column} » : la ligne est mise de côté (colonne, ligne et valeur dites), les autres lignes sont chargées`, function () {
        const out = read([dataRow({ 'N° EJ': 'CDE-1' }), dataRow({ 'N° EJ': 'CDE-2', [column]: bad }), dataRow({ 'N° EJ': 'CDE-3' })]);
        assertEqual(out.missing.length, 0); assertEqual(out.records.length, 2, 'le reste du fichier est chargé');
        assertEqual(out.pending.length, 1); assertEqual(out.pending[0].line, 5); assertEqual(out.pending[0].cells[0].id, id); assertEqual(out.pending[0].cells[0].value, bad);
        assertEqual(out.pending[0].ope, 'OPE-FICT-001'); assertEqual(out.pending[0].partial.Num_EJ, 'CDE-2', 'ce qui est lisible de la ligne est gardé pour la corriger');
        assertFalse(out.records.some(r => r._line === 5), 'jamais lue à moitié');
      });
    });

    it('plusieurs cellules illisibles dans une ligne : une seule ligne à régler, chaque cellule nommée', function () {
      const out = read([dataRow({ 'Total CP consommé': 'x', 'Total AE Consommé': 'y' })]);
      assertEqual(out.pending.length, 1); assertEqual(out.pending[0].cells.length, 2); assertEqual(out.records.length, 0);
    });

    it('settle : corriger une cellule charge la ligne, vider la cellule la charge sans valeur, ignorer l\'écarte, rétablir la remet à régler', function () {
      const out = read([dataRow({ 'N° EJ': 'CDE-1' }), dataRow({ 'N° EJ': 'CDE-2', 'Total CP consommé': 'beaucoup' }), dataRow({ 'N° EJ': 'CDE-3', 'Total AE Consommé': 'zz' })]);
      let s = D().settle(out, new Map());
      assertEqual(s.records.length, 1); assertEqual(s.pending.length, 2); assertEqual(s.fixed, 0);
      s = D().settle(out, new Map([[5, { CP_consomme: { value: 1234.5 } }]]));
      assertEqual(s.records.length, 2); assertEqual(s.pending.length, 1); assertEqual(s.fixed, 1);
      assertEqual(s.records.map(r => r._line).join(), '4,5', 'dans l\'ordre du fichier'); assertEqual(s.records[1].CP_consomme, 1234.5);
      s = D().settle(out, new Map([[5, { CP_consomme: { skip: true } }]]));
      assertEqual(s.records.length, 2); assertFalse('CP_consomme' in s.records[1], 'cellule laissée vide');
      s = D().settle(out, new Map([[5, 'ignore'], [6, 'ignore']]));
      assertEqual(s.records.length, 1); assertEqual(s.pending.length, 0); assertEqual(s.ignored.length, 2); assertEqual(s.held.length, 2);
      s = D().settle(out, new Map([[5, 'ignore']]).set(5, undefined));
      assertEqual(s.pending.length, 2, 'rétablie : de nouveau à régler');
    });

    it('settle : une ligne à deux cellules illisibles reste à régler tant qu\'il en reste une', function () {
      const out = read([dataRow({ 'Total CP consommé': 'x', 'Total AE Consommé': 'y' })]);
      let s = D().settle(out, new Map([[4, { CP_consomme: { value: 1 } }]]));
      assertEqual(s.records.length, 0); assertEqual(s.pending.length, 1); assertEqual(s.pending[0].cells.length, 1); assertEqual(s.pending[0].cells[0].id, 'AE_consomme');
      s = D().settle(out, new Map([[4, { CP_consomme: { value: 1 }, AE_consomme: { value: 2 } }]]));
      assertEqual(s.records.length, 1); assertEqual(s.records[0].AE_consomme, 2);
    });

    it('parseFix lit ce que la personne tape comme dans le fichier : virgule décimale, date jj/mm/aaaa, vide = laissé vide, texte = refusé', function () {
      const cell = id => ({ id, type: ({ CP_consomme: 'Numeric', Exercice: 'Int', Date_creation: 'Date' })[id] });
      assertEqual(D().parseFix(cell('CP_consomme'), '1 234,5', XlsxReader.excelDateToUnix).value, 1234.5);
      assertEqual(D().parseFix(cell('Exercice'), '2026', XlsxReader.excelDateToUnix).value, 2026);
      assertEqual(D().parseFix(cell('Date_creation'), '10/09/2025', XlsxReader.excelDateToUnix).value, UTC(2025, 9, 10));
      assertTrue(!!D().parseFix(cell('CP_consomme'), '  ', XlsxReader.excelDateToUnix).skip);
      assertTrue(!!D().parseFix(cell('CP_consomme'), 'beaucoup', XlsxReader.excelDateToUnix).error);
    });

    it('seule la structure du fichier le refuse : colonnes obligatoires absentes ou autre fichier ; jamais un fichier dont toutes les lignes sont à régler', function () {
      const allBad = read([dataRow({ 'Total CP consommé': 'x' }), dataRow({ 'Total CP consommé': 'y' })]);
      assertEqual(allBad.missing.length, 0); assertEqual(allBad.records.length, 0); assertEqual(allBad.pending.length, 2);
      assertTrue(D().readFd02([['a', 'b'], [1, 2]], XlsxReader.excelDateToUnix).missing.length > 0);
    });
  });

  // ===========================================================================================================
  describe('Import BO — le contrôle des totaux du fichier', function () {
    const records = rows => read(rows);
    it('la somme des lignes chargées égale la ligne de totaux : conforme, colonne par colonne', function () {
      const out = records(THREE().concat([totalsRow(THREE_TOTALS)]));
      const control = D().control(out.totals, D().settle(out, new Map()).records);
      assertTrue(control.ok); assertEqual(control.columns.length, 2); assertEqual(control.bad.length, 0); assertEqual(control.line, 7);
      assertEqual(control.columns.find(c => c.id === 'AE_consomme').loaded, 390.5);
    });

    it('un écart est dit par colonne (fichier, chargé, écart signé) ; les centimes comptent', function () {
      const out = records(THREE().concat([totalsRow({ 'Total AE Consommé': '390,51', 'Total CP consommé': '49,75' })]));
      const control = D().control(out.totals, D().settle(out, new Map()).records);
      assertFalse(control.ok); assertEqual(control.bad.length, 1); assertEqual(control.bad[0].id, 'AE_consomme'); assertEqual(control.bad[0].diff, -0.01); assertEqual(control.bad[0].file, 390.51);
    });

    it('une ligne écartée (ignorée ou à régler) crée l\'écart ; la corriger le referme', function () {
      const rows = [dataRow({ 'N° EJ': 'CDE-1', 'Total CP consommé': 100 }), dataRow({ 'N° EJ': 'CDE-2', 'Total CP consommé': 'x', 'Total AE Consommé': 0 }), totalsRow({ 'Total CP consommé': 350 })];
      const out = records(rows);
      let control = D().control(out.totals, D().settle(out, new Map()).records);
      assertFalse(control.ok); assertEqual(control.bad[0].diff, -250);
      control = D().control(out.totals, D().settle(out, new Map([[5, { CP_consomme: { value: 250 } }]])).records);
      assertTrue(control.ok, 'la ligne corrigée est chargée : les totaux concordent');
      control = D().control(out.totals, D().settle(out, new Map([[5, 'ignore']])).records);
      assertFalse(control.ok, 'ignorée : l\'écart reste dit');
    });

    it('pas de ligne de totaux dans le fichier : pas de contrôle (jamais un faux « conforme »)', function () {
      const out = records(THREE());
      assertEqual(out.totals, null); assertEqual(D().control(out.totals, out.records), null);
    });

    it('planDetail : une ligne écartée garde sa clé (la numérotation #2 des autres ne bouge pas) et la ligne de Grist qui lui correspond n\'est pas « absente »', function () {
      const dup = [dataRow({ 'N° EJ': 'CDE-1', 'Total CP consommé': 10 }), dataRow({ 'N° EJ': 'CDE-1', 'Total CP consommé': 20 }), dataRow({ 'N° EJ': 'CDE-1', 'Total CP consommé': 30 })];
      const parsed = read(dup), all = D().planDetail({ records: parsed.records, existing: [] });
      assertEqual(all.counts.lignes, 3);
      // la 2e ligne est écartée : la 3e reste « #3 »
      const s = D().settle(parsed, new Map([[5, 'ignore']]));
      const plan = D().planDetail({ records: s.records, existing: [], held: s.held });
      assertEqual(plan.counts.lignes, 2); assertTrue(plan.phase1[1].tmp.endsWith('#3'), plan.phase1[1].tmp);
      const base = { Exercice: 2026, Code_operation: 'OPE-FICT-001', Type_objet: 'EJ', Num_EJ: 'CDE-1', Nature_depense: 'FCT', Sous_SO: '1028R-3', Destination: 'D115' };
      const existing = [Object.assign({ id: 7, CP_consomme: 10 }, base), Object.assign({ id: 8, CP_consomme: 20 }, base)];   // la 2e ligne de Grist = « #2 »
      const held = D().planDetail({ records: s.records, existing, held: s.held });
      assertEqual(held.counts.absentes, 0, 'la ligne de Grist « #2 » (celle de la ligne écartée) n\'est pas dite absente du fichier');
      assertFalse(held.phase1.some(op => op.kind === 'update' && op.id === 8), 'et elle n\'est pas écrasée par la ligne suivante : celle-ci reste « #3 », donc ajoutée');
      assertEqual(held.counts.ajoutees, 1);
      const loose = D().planDetail({ records: s.records, existing });   // sans la ligne écartée, la 3e prendrait la place de la 2e
      assertTrue(loose.phase1.some(op => op.kind === 'update' && op.id === 8), 'sans `held`, la ligne 6 écraserait la ligne « #2 » de Grist (c\'est ce que la ligne tenue évite)');
    });
  });

  // ===========================================================================================================
  describe('Import BO — la page : le fichier réel est chargé, la ligne fautive se règle', function () {
    const P = () => window.ImportHistoriquePage;
    const byId = id => document.getElementById(id);
    const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    const grist = name => CoreGrist.getTable(name);
    async function open() {
      window.__mockSetTable('Import_Financements', { id: [], N_OPE: [] });
      window.__mockSetTable('Projets', { id: [] }); window.__mockSetTable('Lignes_OPE', { id: [], N_OPE: [] });
      P().resetState();
      await P().open();
      click(document.querySelector('[data-ih-tab="bo"]'));
    }
    async function pick(rows, name = 'FD02 - Consommation détaillée des AE-407(1).xlsx') {
      const original = window.XlsxReader.read;
      window.XlsxReader.read = async () => ({ sheetNames: ['Consommation détaillée AE'], sheetName: 'Consommation détaillée AE', rows });
      try {
        const input = byId('ih-file-fd02'), dt = new DataTransfer();
        dt.items.add(new File(['x'], name)); input.files = dt.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
        await waitFor(() => !/Lecture de/.test(byId('ih-root').textContent), 'fichier lu');
      } finally { window.XlsxReader.read = original; }
    }
    const box = () => document.querySelector('[data-ih-box="detail"]');
    const ack = () => { const check = byId('ih-fd-ack'); check.checked = true; fire(check, 'change'); };
    const writeButton = () => (byId('ih-fd-write') ? byId('ih-fd-write').textContent.replace(/\s+/g, ' ').trim() : '');
    const fixCell = (line, id, value) => { const input = document.querySelector(`[data-fd-in="${line}|${id}"]`); input.value = value; click(document.querySelector(`[data-fd-fix="${line}|${id}"]`)); };

    it('le cas réel : le fichier avec sa ligne « Somme : » est chargé (pas de refus), les totaux sont conformes en vert, la ligne de totaux n\'est pas écrite', async function () {
      await open();
      await pick(sheet(THREE().concat([totalsRow({ 'Montant Budgétaire SF': '4 200,00', 'Total AE Consommé': '390,50', 'Total CP consommé': '49,75' })])));
      assertFalse(/Fichier non chargé|valeur illisible/.test(box().textContent), 'le fichier n\'est pas refusé');
      assertEqual(writeButton(), 'Écrire 3 lignes dans Depenses_OPE');
      const control = box().querySelector('.ih-fd-ctl');
      assertTrue(!!control && control.classList.contains('is-ok'), 'la pastille de contrôle est verte (validé)');
      assertIncludes(control.textContent, 'Totaux conformes'); assertIncludes(control.textContent, 'ligne 7');
      assertEqual(box().querySelectorAll('.ih-fd-pending').length, 0, 'rien à régler');
      ack(); click(byId('ih-fd-write'));
      await waitFor(() => document.querySelector('.ih-banner.is-ok'), 'écriture');
      const rows = await grist('Depenses_OPE');
      assertEqual(rows.length, 3, 'la ligne de totaux n\'est pas devenue une ligne de dépenses');
      assertFalse(rows.some(r => /somme/i.test(String(r.EJ_montant_budgetaire))), 'aucun « Somme : » dans Grist');
    });

    it('les totaux ne concordent pas : pastille orange, colonne par colonne (fichier, chargé, écart), le fichier reste chargeable', async function () {
      await open();
      await pick(sheet(THREE().concat([totalsRow({ 'Total AE Consommé': '400,00', 'Total CP consommé': '49,75' })])));
      const control = box().querySelector('.ih-fd-ctl');
      assertTrue(control.classList.contains('is-gap'), 'orange : un souci');
      assertIncludes(control.textContent, 'Écart de totaux'); assertIncludes(control.textContent, 'Total AE consommé'); assertIncludes(control.textContent, '400'); assertIncludes(control.textContent, '390,5'); assertIncludes(control.textContent, '-9,5');
      assertFalse(/Total CP consommé/.test(Array.from(control.querySelectorAll('tbody td:first-child')).map(td => td.textContent).join(' ')), 'seule la colonne en écart est listée');
      assertEqual(writeButton(), 'Écrire 3 lignes dans Depenses_OPE');
    });

    it('une cellule illisible : le reste est chargé, la ligne est « À régler » (orange) avec Corriger et Ignorer ; corriger la charge et referme l\'écart des totaux', async function () {
      await open();
      const rows = THREE(); rows[1] = dataRow({ 'N° EJ': 'CDE-2', 'Total AE Consommé': 250.5, 'Total CP consommé': 'beaucoup' });
      await pick(sheet(rows.concat([totalsRow(THREE_TOTALS)])));
      assertFalse(/Fichier non chargé/.test(box().textContent));
      assertEqual(writeButton(), 'Écrire 2 lignes dans Depenses_OPE', 'les deux lignes lisibles sont chargées');
      assertIncludes(box().querySelector('.ih-fd-counts').textContent, '1 à régler');
      const row = box().querySelector('.ih-fd-pending tr.is-pending');
      assertTrue(!!row, 'ligne orange'); assertIncludes(row.textContent, '5'); assertIncludes(row.textContent, 'OPE-FICT-001'); assertIncludes(row.textContent, 'Total CP consommé'); assertIncludes(row.textContent, 'beaucoup');
      assertTrue(!!row.querySelector('[data-fd-fix]') && !!row.querySelector('[data-fd-ignore]'), 'zéro impasse : corriger ou ignorer');
      assertTrue(box().querySelector('.ih-fd-ctl').classList.contains('is-gap'), 'la ligne écartée crée un écart de totaux');
      fixCell(5, 'CP_consomme', '-10,25');
      assertEqual(writeButton(), 'Écrire 3 lignes dans Depenses_OPE', 'la ligne corrigée est chargée');
      assertEqual(box().querySelectorAll('.ih-fd-pending tr.is-pending').length, 0);
      assertTrue(box().querySelector('.ih-fd-ctl').classList.contains('is-ok'), 'les totaux concordent de nouveau');
      assertTrue(!!box().querySelector('[data-fd-undo]'), 'une correction se défait');
      click(box().querySelector('[data-fd-undo]'));
      assertEqual(writeButton(), 'Écrire 2 lignes dans Depenses_OPE'); assertEqual(box().querySelectorAll('.ih-fd-pending tr.is-pending').length, 1);
    });

    it('une valeur corrigée illisible reste dite à côté du champ, avec toujours « Ignorer la ligne » ; Entrée valide ; une correction décoche « J\'ai relu »', async function () {
      await open();
      await pick(sheet([dataRow({ 'N° EJ': 'CDE-1' }), dataRow({ 'N° EJ': 'CDE-2', 'Total CP consommé': 'beaucoup' })]));
      ack(); assertTrue(byId('ih-fd-ack').checked);
      fixCell(5, 'CP_consomme', 'encore du texte');
      assertIncludes(box().querySelector('.ih-fd-bad').textContent, 'Illisible');
      assertTrue(!!box().querySelector('[data-fd-ignore="5"]'), 'pas d\'impasse');
      assertEqual(box().querySelectorAll('.ih-fd-pending tr.is-pending').length, 1, 'la ligne n\'a pas bougé');
      const input = document.querySelector('[data-fd-in="5|CP_consomme"]'); input.value = '12,5';
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      assertEqual(box().querySelectorAll('.ih-fd-pending tr.is-pending').length, 0, 'Entrée corrige');
      assertFalse(byId('ih-fd-ack').checked, 'ce qui sera écrit a changé : la relecture est à refaire');
    });

    it('ignorer une ligne l\'écarte (grise, « Rétablir ») ; rétablir la remet à régler ; la ligne ignorée n\'est jamais écrite', async function () {
      await open();
      await pick(sheet([dataRow({ 'N° EJ': 'CDE-1' }), dataRow({ 'N° EJ': 'CDE-2', 'Total CP consommé': 'beaucoup' })]));
      click(box().querySelector('[data-fd-ignore="5"]'));
      assertEqual(box().querySelectorAll('.ih-fd-pending tr.is-skip').length, 1); assertIncludes(box().querySelector('.ih-fd-pending tr.is-skip').textContent, 'Ignorée');
      assertFalse(/à régler/.test(box().querySelector('.ih-fd-counts').textContent), 'plus rien à régler');
      ack(); click(byId('ih-fd-write'));
      await waitFor(() => document.querySelector('.ih-banner.is-ok'), 'écriture');
      const rows = await grist('Depenses_OPE');
      assertEqual(rows.length, 1); assertEqual(rows[0].Num_EJ, 'CDE-1');
    });

    it('écrire avec des lignes encore à régler écrit le reste ; elles restent à l\'écran pour être réglées, puis écrites au second passage', async function () {
      await open();
      await pick(sheet([dataRow({ 'N° EJ': 'CDE-1' }), dataRow({ 'N° EJ': 'CDE-2', 'Total CP consommé': 'beaucoup' })]));
      ack(); click(byId('ih-fd-write'));
      await waitFor(() => document.querySelector('.ih-banner.is-ok'), 'premier passage');
      assertEqual((await grist('Depenses_OPE')).length, 1, 'le reste est écrit');
      assertEqual((await grist('Import_Lots'))[0].Anomalies, 1, 'le lot dit qu\'une ligne restait à régler');
      assertTrue(!!box().querySelector('[data-fd-fix="5|CP_consomme"]'), 'la ligne à régler est toujours là');
      assertTrue(byId('ih-fd-write').disabled, 'rien de plus à écrire tant que rien n\'est réglé');
      fixCell(5, 'CP_consomme', '77');
      assertEqual(writeButton(), 'Écrire 1 ligne dans Depenses_OPE', 'seule la ligne corrigée reste à écrire (l\'autre est déjà dans Grist)');
      ack(); click(byId('ih-fd-write'));
      await waitFor(() => P().state.fd === null, 'second passage : plus rien à régler, l\'écran se referme');
      const rows = await grist('Depenses_OPE');
      assertEqual(rows.length, 2); assertEqual(rows.find(r => r.Num_EJ === 'CDE-2').CP_consomme, 77);
    });

    it('un fichier qui n\'est pas un FD02 reste refusé, avec la raison et le bouton « Choisir un autre fichier » ; le reste du fichier n\'est jamais refusé pour une cellule', async function () {
      await open();
      await pick([['a', 'b'], [1, 2]]);
      assertTrue(!!box().querySelector('.ih-banner.is-error'), 'refusé'); assertTrue(!!byId('ih-fd-pick'), 'zéro impasse');
      await pick(sheet([dataRow({ 'Exercice': 'x', 'Total CP consommé': 'y' })]));
      assertFalse(!!box().querySelector('.ih-banner.is-error'), 'une ligne entièrement fautive ne refuse pas non plus le fichier : elle est à régler');
      assertTrue(!!box().querySelector('[data-fd-ignore="4"]'));
    });
  });
})();
