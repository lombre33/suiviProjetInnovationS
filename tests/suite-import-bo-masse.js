/**
 * Non-regression suite : import BO — la GRANDE MASSE d'une dépense se lit dans la colonne « Nature Dépenses » du fichier (Antoine, 08/12/2026) :
 *   FCT = fonctionnement, PRS = personnel, INV = investissement.
 *
 * Règles posées :
 *  - la masse se LIT à l'affichage (Dashboard, page OPE, relecture) ; elle n'est jamais stockée à la place de la nature : une ligne DÉJÀ importée est classée sans réimport, et réimporter le
 *    même fichier ne « modifie » aucune ligne (ni doublon, ni commentaire touché) ;
 *  - une nature inconnue (ou vide) n'est jamais classée au hasard ni perdue : la ligne reste telle quelle, sa case « Masse » est orange (« À régler »), et la personne choisit la masse de cette
 *    nature (une ligne par nature). Le choix va dans la colonne `Masse` (créée au premier choix, hors de la clé, jamais écrasée par l'import) : la nature et la clé de la ligne ne bougent pas ;
 *  - un fichier sans colonne « Nature Dépenses » le dit (aucune masse ne peut être reconnue) et propose d'en choisir un autre.
 * Tests GÉNÉRAUX : chaque code × chaque écriture (casse, espaces, suite), chaque nature inconnue, chaque masse, chaque chemin (lignes du fichier, lignes déjà dans Grist, Dashboard, page OPE).
 */
(function () {
  'use strict';

  const F = () => window.BoFixtures;
  const D = () => window.ImportDetailLogic;
  const DL = () => window.DashboardLogic;
  const P = () => window.ImportHistoriquePage;
  const byId = id => document.getElementById(id);
  const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  const grist = name => CoreGrist.getTable(name);
  const columnar = rows => {
    const keys = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(k => k !== 'id')));
    const out = { id: rows.map(row => row.id) };
    keys.forEach(k => { out[k] = rows.map(row => (row[k] === undefined ? null : row[k])); });
    return out;
  };
  const NAT = 'Nature Dépenses';
  const line = (code, ej, nature, extra) => F().dataRow(Object.assign({ 'Code Opération': code, 'N° EJ': ej, 'Libellé objet de gestion': 'Achat ' + ej, [NAT]: nature }, extra || {}));
  const LIGNES = [{ id: 1, N_OPE: 'OPE-001' }, { id: 2, N_OPE: 'OPE-002' }];
  const PROJETS = [{ id: 1, Acronyme: 'ALPHA', Projet: 'Alpha, le titre complet', Programme: 1, Ligne_OPE: ['L', 1] }, { id: 2, Acronyme: 'BETA', Projet: 'Beta', Programme: 1, Ligne_OPE: ['L', 2] }];

  async function open(depenses) {
    window.__mockSetTable('Import_Financements', { id: [], N_OPE: [] });
    window.__mockSetTable('Projets', columnar(PROJETS)); window.__mockSetTable('Lignes_OPE', columnar(LIGNES)); window.__mockSetTable('Programmes', columnar([{ id: 1, Programme: 'FARE' }]));
    if (depenses) window.__mockSetTable('Depenses_OPE', columnar(depenses));
    P().resetState();
    await P().open();
    click(document.querySelector('[data-ih-tab="bo"]'));
  }
  async function pick(rows, name = 'fd02.xlsx') {
    const original = window.XlsxReader.read;
    window.XlsxReader.read = async () => ({ sheetNames: ['Feuille'], sheetName: 'Feuille', rows });
    try {
      const input = byId('ih-file-fd02'), dt = new DataTransfer();
      dt.items.add(new File(['x'], name)); input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => !/Lecture de/.test(byId('ih-root').textContent), 'fichier lu');
    } finally { window.XlsxReader.read = original; }
  }
  const box = () => document.querySelector('[data-ih-box="detail"]');
  const ack = () => { const check = byId('ih-fd-ack'); check.checked = true; fire(check, 'change'); };
  const rowsOf = () => Array.from(box().querySelectorAll('tr.ih-fd-row'));
  const rowFor = ej => rowsOf().find(row => row.textContent.includes('Achat ' + ej));
  const masseCell = ej => rowFor(ej).querySelector('.ih-fd-ms');
  const gapRows = () => Array.from(box().querySelectorAll('.ih-fd-gaps tbody tr'));
  const gapButton = (nature, masse) => Array.from(box().querySelectorAll('[data-fd-masse]')).find(b => b.getAttribute('data-fd-masse') === nature && b.getAttribute('data-fd-masse-to') === masse);
  async function writeAll() { ack(); click(byId('ih-fd-write')); await waitFor(() => document.querySelector('.ih-banner.is-ok'), 'écriture'); }
  const writes = (table, type) => window.__TEST_CALLS__.filter(call => call.table === table && call.type === type);
  const norm = text => text.replace(/[\s  ]+/g, ' ').trim();
  const rowsGrist = async () => grist('Depenses_OPE');
  // Les lignes de Grist telles que l'import d'avant ce lot les a écrites depuis ce fichier : toutes les colonnes lues, la nature telle que dans le fichier, aucune colonne Masse.
  const alreadyImported = (rows, extras) => D().readFd02(rows, window.XlsxReader.excelDateToUnix).records.map((record, index) => {
    const row = Object.assign({ id: index + 1 }, record); delete row._line;
    return Object.assign(row, (extras || {})[record.Num_EJ]);
  });
  // Quelques lignes de Grist sans plus de détail (assez pour les écrans qui ne comparent rien) : l'import d'avant ce lot les a écrites : Nature_depense stockée telle que dans le fichier, aucune colonne Masse.
  const stored = (id, ope, ej, nature, extra) => Object.assign({ id, Exercice: 2026, Code_operation: ope, Type_objet: 'EJ', Num_EJ: ej, Nature_depense: nature, Sous_SO: '1028R-3', Destination: 'D115', Libelle_objet: 'Achat ' + ej, EJ_montant_budgetaire: 1500, AE_consomme: 1200, CP_consomme: 800 }, extra || {});

  // Les masses que le Dashboard donne aux dépenses d'une OPE de Grist (comme il les lit, sans rien réécrire).
  const dashboardMasses = depenses => {
    const projets = [{ id: 1, Acronyme: 'ALPHA', Projet: 'Alpha', Programme: 1, Statut_operationnel_projet: 'en cours', Ligne_OPE: ['L', 1] }];
    const model = DL().compute(DL().buildDataset({ projets, programmes: [{ id: 1, Programme: 'FARE' }], lignes: [{ id: 1, N_OPE: 'OPE-001' }], depenses }), { years: [2026] });
    const entry = model.groups.flatMap(group => group.projects).find(item => item.project.acronyme === 'ALPHA');
    return entry.opes.flatMap(ope => ope.expenses).map(e => e.masse).sort();
  };

  // ===========================================================================================================
  describe('Import BO — grande masse : FCT, INV, PRS (colonne « Nature Dépenses »)', function () {
    const CODES = { FCT: 'M10_Fonctionnement', INV: 'M20_Investissement', PRS: 'M30_Personnel' };

    it('chaque code × chaque écriture (casse, accents, espaces, suite) donne sa masse ; M10/M20/M30 et les libellés restent lus', function () {
      Object.keys(CODES).forEach(code => {
        [code, code.toLowerCase(), code[0] + code.slice(1).toLowerCase(), ' ' + code + ' ', code + ' - libellé', code + '-10', code + ' 01', code + '_x', code + '.'].forEach(value => {
          assertEqual(DL().masseOf(value), CODES[code], `« ${value} » → ${CODES[code]}`);
          assertEqual(DL().masseOfLine({ Nature_depense: value }), CODES[code]);
        });
      });
      assertEqual(DL().masseOf('M10'), 'M10_Fonctionnement'); assertEqual(DL().masseOf('M20 - Investissement'), 'M20_Investissement'); assertEqual(DL().masseOf('m30'), 'M30_Personnel');
      assertEqual(DL().masseOf('Personnel'), 'M30_Personnel'); assertEqual(DL().masseOf('Dépenses de fonctionnement'), 'M10_Fonctionnement');
    });

    it('ce qui n\'est pas un code n\'est pas classé : un autre mot qui commence pareil, une valeur voisine, un code comptable, le vide', function () {
      ['FCTX', 'FC', 'INVEST', 'IN', 'PRSX', 'PR', 'PRESTA', 'XYZ', 'Divers', '2031', 'AUT', '', '   ', null, undefined].forEach(value => assertEqual(DL().masseOf(value), '', `« ${value} » : non classé`));
    });

    it('la masse choisie à la main complète la nature inconnue ; la nature reconnue fait foi ; une valeur qui n\'est pas une masse est ignorée', function () {
      assertEqual(DL().masseOfLine({ Nature_depense: 'XYZ', Masse: 'M30_Personnel' }), 'M30_Personnel');
      assertEqual(DL().masseOfLine({ Nature_depense: '', Masse: 'M20_Investissement' }), 'M20_Investissement');
      assertEqual(DL().masseOfLine({ Nature_depense: 'FCT', Masse: 'M30_Personnel' }), 'M10_Fonctionnement', 'le fichier fait foi');
      assertEqual(DL().masseOfLine({ Nature_depense: 'XYZ', Masse: 'n\'importe quoi' }), '');
      assertEqual(DL().masseOfLine({ Nature_depense: 'XYZ' }), '');
      assertEqual(DL().masseOfLine(null), '');
    });

    it('Dashboard : des lignes DÉJÀ dans Grist (FCT / INV / PRS, aucune colonne Masse) sont rangées dans leurs trois blocs, rien dans « Autres »', function () {
      const depenses = [stored(1, 'OPE-001', 'E1', 'FCT'), stored(2, 'OPE-001', 'E2', 'INV'), stored(3, 'OPE-001', 'E3', 'PRS'), stored(4, 'OPE-001', 'E4', 'XYZ')];
      assertDeepEqual(dashboardMasses(depenses), ['', 'M10_Fonctionnement', 'M20_Investissement', 'M30_Personnel']);
    });

    it('page OPE : l\'indice « Dépenses RH » lit aussi PRS, et la masse choisie à la main', function () {
      const L = window.OpeTypesLogic;
      const ligne = { id: 1, N_OPE: 'OPE-X' }, proj = { id: 1, Acronyme: 'UN', Ligne_OPE: ['L', 1] };
      const why = depenses => L.compute({ lignes: [ligne], projets: [proj], structures: [], depenses }).rows.find(row => row.code === 'OPE-X').why;
      const dep = (nature, extra) => Object.assign({ id: Math.random(), Code_operation: 'OPE-X', Nature_depense: nature, CP_consomme: 100, AE_consomme: 100 }, extra || {});
      assertEqual(why([dep('PRS')]), 'Dépenses RH', 'PRS = personnel');
      assertEqual(why([dep('FCT')]), 'Projet unique'); assertEqual(why([dep('INV')]), 'Projet unique');
      assertEqual(why([dep('XYZ', { Masse: 'M30_Personnel' })]), 'Dépenses RH', 'masse choisie : personnel');
      assertEqual(why([dep('XYZ')]), 'Projet unique', 'nature inconnue sans choix : non classée');
    });
  });

  // ===========================================================================================================
  describe('Import BO — la masse dans la relecture et les lignes déjà importées', function () {
    const FILE = () => F().sheet([line('OPE-001', 'A1', 'FCT'), line('OPE-001', 'B1', 'INV'), line('OPE-002', 'C1', 'PRS')]);

    it('chaque ligne du fichier montre sa masse (Fonctionnement / Investissement / Personnel) ; aucune ligne n\'est « à régler », aucun bloc de natures inconnues', async function () {
      await open();
      await pick(FILE());
      assertEqual(norm(masseCell('A1').textContent), 'Fonctionnement'); assertEqual(norm(masseCell('B1').textContent), 'Investissement'); assertEqual(norm(masseCell('C1').textContent), 'Personnel');
      assertEqual(box().querySelectorAll('.ih-fd-gaps').length, 0, 'rien à régler');
      assertFalse(/À régler/.test(box().textContent), 'aucun « À régler »');
      assertEqual(box().querySelector('.ih-fd-table thead th:nth-child(5)').textContent.trim(), 'Masse');
    });

    it('lignes DÉJÀ importées (nature FCT / INV / PRS, sans colonne Masse) : sans fichier, l\'écran dit ce que le Dashboard en lit ; réimporter le même fichier ne change RIEN', async function () {
      await open(alreadyImported(FILE(), { A1: { Commentaire: 'à suivre' } }));
      assertIncludes(norm(box().querySelector('.ih-fd-masses').textContent), 'Fonctionnement 1 · Investissement 1 · Personnel 1', 'les lignes déjà dans Grist sont classées');
      assertEqual(box().querySelectorAll('.ih-fd-gaps').length, 0);
      await pick(FILE());
      assertEqual(rowsOf().length, 0, 'aucune ligne à relire : aucune n\'est « modifiée »'); assertIncludes(box().textContent, 'Rien à écrire');
      assertIncludes(norm(box().querySelector('.ih-fd-counts').textContent), '+0 nouvelle'); assertIncludes(norm(box().querySelector('.ih-fd-counts').textContent), '0 modifiée');
      assertEqual(writes('Depenses_OPE', 'AddRecord').length + writes('Depenses_OPE', 'UpdateRecord').length + writes('Depenses_OPE', 'BulkAddRecord').length + writes('Depenses_OPE', 'BulkUpdateRecord').length, 0, 'aucune écriture dans Depenses_OPE');
      const rows = await rowsGrist();
      assertEqual(rows.length, 3, 'aucun doublon'); assertEqual(rows.find(r => r.Num_EJ === 'A1').Commentaire, 'à suivre', 'le commentaire est resté sur sa ligne');
      assertDeepEqual(rows.map(r => r.Nature_depense), ['FCT', 'INV', 'PRS'], 'la nature n\'est pas réécrite');
    });

    it('un fichier sans la colonne « Nature Dépenses » le dit (aucune masse reconnue), avec « Choisir un autre fichier » ; pas de bloc de natures « vides »', async function () {
      await open();
      const rows = F().sheet([line('OPE-001', 'A1', 'FCT'), line('OPE-002', 'B1', 'INV')]).map(row => row.slice());   // copies : l'en-tête est partagé avec les autres suites
      const at = rows[2].indexOf(NAT);
      rows.forEach((row, index) => { if (index >= 2) row[at] = null; });   // le fichier n'a pas cette colonne (en-tête vide, cellules vides)
      await pick(rows);
      assertIncludes(box().textContent, 'n\'est pas dans ce fichier');
      assertTrue(!!box().querySelector('.ih-warn [data-ih-fd-retry]'), 'bouton « Choisir un autre fichier » dans l\'alerte');
      assertEqual(box().querySelectorAll('.ih-fd-gaps').length, 0, 'pas de bloc de natures vides à classer une à une');
      assertEqual(norm(masseCell('A1').textContent), '—');
    });
  });

  // ===========================================================================================================
  describe('Import BO — nature inconnue : jamais perdue, jamais classée au hasard, toujours réglable', function () {
    const FILE = () => F().sheet([line('OPE-001', 'A1', 'FCT'), line('OPE-001', 'B1', 'XYZ'), line('OPE-002', 'C1', 'xyz'), line('OPE-002', 'D1', 'AUT'), line('OPE-002', 'E1', '')]);

    it('toute valeur hors FCT / INV / PRS (M10…, libellés) est signalée : « À régler » sur la ligne, une ligne par nature dans le bloc, trois boutons de masse', async function () {
      await open();
      await pick(FILE());
      ['B1', 'C1', 'D1', 'E1'].forEach(ej => { assertEqual(norm(masseCell(ej).textContent), 'À régler', 'ligne ' + ej); assertTrue(!!masseCell(ej).querySelector('.ih-tag.is-maybe'), 'orange : ' + ej); });
      assertEqual(norm(masseCell('A1').textContent), 'Fonctionnement');
      const gaps = gapRows();
      assertEqual(gaps.length, 3, '« XYZ » et « xyz » = une seule nature ; « AUT » ; vide');
      assertDeepEqual(gaps.map(row => norm(row.querySelector('td').textContent)), ['« XYZ »', '« AUT »', 'vide']);
      gaps.forEach(row => assertDeepEqual(Array.from(row.querySelectorAll('button')).map(b => b.textContent.trim()), ['Fonctionnement', 'Investissement', 'Personnel'], 'les trois masses, un clic'));
      assertEqual(norm(gaps[0].querySelector('.ih-fd-num').textContent), '2');
    });

    it('choisir la masse d\'une nature règle TOUTES ses lignes ; elle s\'écrit avec elles (colonne Masse créée à ce moment), la nature et la clé ne bougent pas', async function () {
      await open();
      await pick(FILE());
      click(gapButton('xyz', 'M30_Personnel'));
      assertEqual(norm(masseCell('B1').textContent), 'Personnel'); assertEqual(norm(masseCell('C1').textContent), 'Personnel');
      assertEqual(norm(masseCell('D1').textContent), 'À régler', 'les autres natures attendent');
      assertEqual(gapRows().length, 2, 'la nature réglée quitte le bloc');
      assertFalse(byId('ih-fd-ack').checked, 'la relecture est à refaire : des lignes à écrire ont changé');
      await writeAll();
      const added = window.__TEST_CALLS__.find(call => call.type === 'AddColumn' && call.table === 'Depenses_OPE' && call.colId === 'Masse');
      assertTrue(!!added, 'colonne Masse créée au premier choix'); assertEqual(added.type_ !== undefined ? added.type_ : 'Text', 'Text');
      const rows = await rowsGrist();
      assertEqual(rows.length, 5, 'les 5 lignes sont écrites, aucune perdue (même celle à nature inconnue)');
      assertDeepEqual(rows.filter(r => r.Masse === 'M30_Personnel').map(r => r.Num_EJ).sort(), ['B1', 'C1']);
      assertTrue(rows.filter(r => !['B1', 'C1'].includes(r.Num_EJ)).every(r => !r.Masse), 'les autres lignes n\'ont aucune masse inventée');
      assertDeepEqual(rows.map(r => r.Nature_depense || '').sort(), ['', 'AUT', 'FCT', 'XYZ', 'xyz'], 'la nature écrite est celle du fichier');
    });

    it('après l\'écriture, ce qui reste sans masse reste visible dans Grist (jamais silencieux) et se règle depuis là, sans fichier', async function () {
      await open();
      await pick(FILE());
      await writeAll();
      const gaps = gapRows();
      assertEqual(gaps.length, 3, 'XYZ, AUT et vide sont écrits sans masse et signalés');
      assertIncludes(norm(box().querySelector('.ih-fd-masses').textContent), 'Fonctionnement 1');
      assertIncludes(norm(box().querySelector('.ih-fd-masses').textContent), 'À régler 4');
      const before = window.__TEST_CALLS__.length;
      click(gapButton('xyz', 'M10_Fonctionnement'));
      await waitFor(() => gapRows().length === 2, 'nature réglée');
      const calls = window.__TEST_CALLS__.slice(before).filter(call => call.table === 'Depenses_OPE' && /Update/.test(call.type));
      assertTrue(calls.length >= 1, 'enregistré tout de suite dans les lignes de Grist');
      calls.forEach(call => assertDeepEqual(Object.keys(call.fields || {}), ['Masse'], 'seule la colonne Masse est écrite'));
      const rows = await rowsGrist();
      assertDeepEqual(rows.filter(r => r.Masse === 'M10_Fonctionnement').map(r => r.Num_EJ).sort(), ['B1', 'C1']);
      assertDeepEqual(rows.filter(r => /xyz/i.test(r.Nature_depense)).map(r => r.Nature_depense).sort(), ['XYZ', 'xyz'], 'la nature n\'est jamais réécrite');
    });

    it('réimporter le même fichier après le choix : aucune ligne modifiée, aucun doublon, la masse choisie reste, plus rien à régler pour cette nature', async function () {
      await open();
      await pick(FILE());
      click(gapButton('xyz', 'M20_Investissement'));
      await writeAll();
      const count = (await rowsGrist()).length;
      await open(await rowsGrist());
      await pick(FILE());
      assertEqual(rowsOf().length, 0, 'aucune ligne modifiée ni ajoutée'); assertIncludes(box().textContent, 'Rien à écrire');
      assertEqual((await rowsGrist()).length, count, 'aucun doublon');
      assertEqual(gapRows().length, 2, 'XYZ est réglée, AUT et vide attendent encore');
      assertTrue(!gapRows().some(row => /XYZ/.test(row.textContent)));
      assertEqual((await rowsGrist()).filter(r => r.Masse === 'M20_Investissement').length, 2, 'le choix est resté sur ses lignes');
    });

    it('lignes déjà dans Grist à nature inconnue : le choix s\'enregistre dans ces lignes seules ; un refus de Grist est dit, rien n\'est classé, et on peut réessayer', async function () {
      await open([stored(1, 'OPE-001', 'A1', 'FCT'), stored(2, 'OPE-001', 'B1', 'QQQ'), stored(3, 'OPE-002', 'C1', 'QQQ')]);
      assertEqual(gapRows().length, 1); assertEqual(norm(gapRows()[0].querySelector('.ih-fd-num').textContent), '2');
      const original = CoreGrist.gristInstance.docApi.applyUserActions;
      CoreGrist.gristInstance.docApi.applyUserActions = async () => { throw new Error('Accès refusé par les règles de Grist'); };
      try {
        click(gapButton('qqq', 'M10_Fonctionnement'));
        await waitFor(() => /Non enregistré/.test(box().textContent), 'refus dit');
      } finally { CoreGrist.gristInstance.docApi.applyUserActions = original; }
      assertEqual(gapRows().length, 1, 'rien n\'est classé');
      assertTrue(!!gapButton('qqq', 'M10_Fonctionnement'), 'les boutons restent : on réessaie');
      assertFalse((await rowsGrist()).some(r => r.Masse), 'aucune masse écrite');
      click(gapButton('qqq', 'M10_Fonctionnement'));
      await waitFor(() => gapRows().length === 0, 'réglé au 2e essai');
      const rows = await rowsGrist();
      assertDeepEqual(rows.filter(r => r.Masse).map(r => r.Num_EJ).sort(), ['B1', 'C1']);
      assertEqual(rows.find(r => r.Num_EJ === 'A1').Masse || '', '', 'la ligne FCT n\'est pas touchée');
      assertIncludes(norm(box().querySelector('.ih-fd-masses').textContent), 'Fonctionnement 3');
    });

    it('le choix est lu partout : une ligne de Grist à nature inconnue + masse choisie est classée par le Dashboard', function () {
      const depenses = [stored(1, 'OPE-001', 'E1', 'QQQ', { Masse: 'M30_Personnel' }), stored(2, 'OPE-001', 'E2', 'QQQ')];
      assertDeepEqual(dashboardMasses(depenses), ['', 'M30_Personnel']);
    });

    it('module : masseGaps balaie toute valeur hors code (aucune n\'est classée en silence) et ne signale aucune écriture reconnue', function () {
      const record = nature => ({ Exercice: 2026, Code_operation: 'OPE-001', Num_EJ: 'E-' + nature, Nature_depense: nature, _line: 1 });
      ['XYZ', 'Divers', 'F', 'FC', 'INVEST', 'PR', '2031', 'M40', 'Autre'].forEach(value => assertEqual(D().masseGaps({ records: [record(value)], existing: [], blank: true }).length, 1, `« ${value} » est signalée`));
      ['FCT', 'fct', 'INV', 'PRS', 'prs - personnel', 'M10', 'M20', 'M30', 'Fonctionnement', 'Investissement', 'Personnel'].forEach(value => assertEqual(D().masseGaps({ records: [record(value)], existing: [], blank: true }).length, 0, `« ${value} » est reconnue`));
      assertEqual(D().masseGaps({ records: [record('')], existing: [], blank: true }).length, 1, 'vide : signalé quand la colonne est dans le fichier');
      assertEqual(D().masseGaps({ records: [record('')], existing: [], blank: false }).length, 0, 'vide sans colonne : un seul avertissement à la place');
    });
  });
  // ===========================================================================================================
  describe('Import BO — lignes déjà dans Grist SANS nature : le fichier les complète, jamais un doublon à côté', function () {
    const FILE = () => F().sheet([line('OPE-001', 'A1', 'FCT'), line('OPE-001', 'B1', 'PRS'), line('OPE-002', 'C1', 'QQQ')]);
    // Comme si ces lignes avaient été importées sans leur colonne « Nature Dépenses » : tout le reste est identique au fichier.
    const withoutNature = extras => alreadyImported(FILE(), extras).map(row => Object.assign(row, { Nature_depense: '' }));

    it('module : chaque ligne sans nature qui ne diffère que par elle est MODIFIÉE (nature ajoutée) ; aucune ajoutée, aucune « absente »', function () {
      const records = D().readFd02(FILE(), window.XlsxReader.excelDateToUnix).records;
      const plan = D().planDetail({ records, existing: withoutNature(), opeKeys: new Set(['OPE001', 'OPE002']) });
      assertEqual(plan.counts.ajoutees, 0, 'aucun doublon'); assertEqual(plan.counts.modifiees, 3); assertEqual(plan.counts.absentes, 0, 'aucune ligne de Grist laissée « absente »');
      assertEqual(plan.phase1.length, 3);
      plan.phase1.forEach(op => { assertEqual(op.kind, 'update'); assertDeepEqual(Object.keys(op.fields).filter(k => k !== 'Donnees_au'), ['Nature_depense'], 'seule la nature est écrite (et la date des données, comme pour toute modification)'); assertEqual(op.before.Nature_depense, '', 'avant : vide (annulable)'); });
      plan.changes.forEach(change => assertTrue(change.diffs.some(d => d.id === 'Nature_depense'), 'la relecture montre « Nature Dépenses » en bleu'));
    });

    it('une ligne de Grist ne sert qu\'une fois, une ligne qui diffère par autre chose que la nature reste une ligne à part', function () {
      const records = D().readFd02(F().sheet([line('OPE-001', 'A1', 'FCT'), line('OPE-001', 'A1', 'INV'), line('OPE-001', 'Z9', 'FCT')]), window.XlsxReader.excelDateToUnix).records;
      const existing = alreadyImported(F().sheet([line('OPE-001', 'A1', 'FCT')]), {}).map(row => Object.assign(row, { Nature_depense: '' }));
      const plan = D().planDetail({ records, existing, opeKeys: new Set(['OPE001']) });
      assertEqual(plan.counts.modifiees, 1, 'la ligne sans nature complétée par UNE seule ligne du fichier');
      assertEqual(plan.counts.ajoutees, 2, 'les autres sont de vraies lignes nouvelles');
    });

    it('page : réimporter le fichier complète les lignes (écrites en bleu), aucun doublon, les commentaires restent, puis le Dashboard classe tout', async function () {
      await open(withoutNature({ A1: { Commentaire: 'à suivre' } }));
      assertIncludes(norm(box().querySelector('.ih-fd-masses').textContent), 'À régler 3', 'avant : rien n\'est classé');
      await pick(FILE());
      assertEqual(rowsOf().length, 3); rowsOf().forEach(row => assertTrue(row.classList.contains('is-mod'), 'ligne modifiée (bleu)'));
      assertIncludes(norm(box().querySelector('.ih-fd-counts').textContent), '+0 nouvelle'); assertIncludes(norm(box().querySelector('.ih-fd-counts').textContent), '3 modifiées');
      assertEqual(box().querySelectorAll('.ih-fd-gaps tbody tr').length, 1, 'seule « QQQ » reste à régler (les lignes sans nature ne sont pas comptées deux fois)');
      await writeAll();
      const rows = await rowsGrist();
      assertEqual(rows.length, 3, 'aucun doublon'); assertDeepEqual(rows.map(r => r.Nature_depense).sort(), ['FCT', 'PRS', 'QQQ']);
      assertEqual(rows.find(r => r.Num_EJ === 'A1').Commentaire, 'à suivre', 'le commentaire est resté sur sa ligne');
      assertDeepEqual(dashboardMasses(rows.map(r => Object.assign({}, r, { Exercice: 2026, Code_operation: 'OPE-001' }))), ['', 'M10_Fonctionnement', 'M30_Personnel']);
    });
  });
})();
