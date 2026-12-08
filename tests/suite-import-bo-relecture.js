/**
 * Non-regression suite : import BO — la relecture des lignes de dépenses (demandes d'Antoine, 08/12/2026, après son premier import réel de 143 lignes).
 *
 *  1. le N° OPE est cliquable (ouvre sa ligne OPE) ; 2. les projets associés à l'OPE sont là, cliquables (acronyme) ; 3. le programme ; 4. les montants (AE engagé, AE consommé, CP consommé) ;
 *  5. un commentaire libre par ligne de dépenses, stocké dans Depenses_OPE.Commentaire (colonne créée par le widget au premier enregistrement) et JAMAIS perdu d'un import à l'autre ;
 *  + l'alerte « même clé qu'une autre ligne » ne laisse pas d'impasse : elle montre les lignes, explique, et propose « Ignorer la ligne ».
 * Règles générales : toute OPE de Grist affichée est un bouton, toute OPE absente de Grist est du texte ; chaque projet est dit une fois ; un commentaire survit à tout import.
 */
(function () {
  'use strict';

  const F = () => window.BoFixtures;
  const D = () => window.ImportDetailLogic;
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
  const sheet = rows => F().sheet(rows);
  const line = (code, ej, extra) => F().dataRow(Object.assign({ 'Code Opération': code, 'N° EJ': ej, 'Libellé objet de gestion': 'Achat ' + ej }, extra || {}));

  // Grist : OPE-001 (projet ALPHA), OPE-002 (BETA et un projet sans acronyme), OPE-003 (aucun projet) ; OPE-404 n'est pas dans Grist.
  const LIGNES = [{ id: 1, N_OPE: 'OPE-001' }, { id: 2, N_OPE: 'OPE-002' }, { id: 3, N_OPE: 'OPE-003' }];
  const PROJETS = [
    { id: 1, Acronyme: 'ALPHA', Projet: 'Alpha, le titre complet', Programme: 1, Ligne_OPE: ['L', 1] },
    { id: 2, Acronyme: 'BETA', Projet: 'Beta, le titre complet', Programme: 1, Ligne_OPE: ['L', 2] },
    { id: 3, Acronyme: '', Projet: 'Gamma sans acronyme', Programme: 2, Ligne_OPE: ['L', 2] }
  ];
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }, { id: 2, Programme: 'Idex' }];

  async function open(extra) {
    window.__mockSetTable('Import_Financements', { id: [], N_OPE: [] });
    window.__mockSetTable('Projets', columnar(PROJETS)); window.__mockSetTable('Lignes_OPE', columnar(LIGNES)); window.__mockSetTable('Programmes', columnar(PROGRAMMES));
    if (extra) Object.keys(extra).forEach(name => window.__mockSetTable(name, extra[name]));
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
  const cells = row => ({ ope: row.querySelector('.ih-fd-ope'), projets: row.querySelector('.ih-fd-pj'), programme: row.querySelector('.ih-fd-pg'), objet: row.querySelector('.ih-fd-obj'), nums: Array.from(row.querySelectorAll('.ih-fd-num')).map(td => td.textContent.replace(/[\s\u00a0\u202f]+/g, ' ').trim()) });
  async function writeAll() {
    ack(); click(byId('ih-fd-write'));
    await waitFor(() => document.querySelector('.ih-banner.is-ok'), 'écriture');
  }
  const writes = (table, type) => window.__TEST_CALLS__.filter(call => call.table === table && call.type === type);
  const FILE = () => sheet([line('OPE-001', 'A1', { 'Total AE Consommé': 1000, 'Total CP consommé': 400 }), line('OPE-002', 'B1'), line('OPE-003', 'C1'), line('OPE-404', 'D1')]);

  // ===========================================================================================================
  describe('Import BO — relecture : OPE cliquable, projets, programme, montants', function () {
    it('chaque ligne montre N° OPE, projets, programme, objet et trois montants libellés (AE engagé, AE consommé, CP consommé)', async function () {
      await open();
      await pick(FILE());
      const heads = Array.from(box().querySelectorAll('.ih-fd-table thead th')).map(th => th.textContent.trim());
      assertDeepEqual(heads, ['N° OPE', 'Projets', 'Programme', 'Objet de gestion', 'Masse', 'AE engagé', 'AE consommé', 'CP consommé', '']);
      assertEqual(rowsOf().length, 4);
      const a = cells(rowFor('A1'));
      assertEqual(a.ope.textContent.trim(), 'OPE-001'); assertEqual(a.programme.textContent.trim(), 'FARE'); assertIncludes(a.objet.textContent, 'Achat A1'); assertIncludes(a.objet.textContent, 'EJ A1');
      assertDeepEqual(a.nums, ['1 500 €', '1 000 €', '400 €']);
    });

    it('le N° OPE d\'une OPE de Grist est un bouton qui ouvre sa ligne OPE ; une OPE absente de Grist reste du texte (balayage : toutes les lignes)', async function () {
      await open();
      await pick(FILE());
      const opened = [], real = window.openEditOpeModal;
      window.openEditOpeModal = (id, done) => { opened.push(id); if (done) done({ id }); };
      try {
        const inGrist = new Map([['OPE-001', 1], ['OPE-002', 2], ['OPE-003', 3]]);
        rowsOf().forEach(row => {
          const { ope } = cells(row), code = ope.textContent.trim(), button = ope.querySelector('button[data-ih-open-ope]');
          if (inGrist.has(code)) { assertTrue(!!button, `${code} est dans Grist : un bouton`); assertEqual(button.getAttribute('data-ih-open-ope'), String(inGrist.get(code))); }
          else assertFalse(!!button, `${code} n'est pas dans Grist : du texte`);
        });
        click(cells(rowFor('A1')).ope.querySelector('button')); click(cells(rowFor('B1')).ope.querySelector('button'));
        assertDeepEqual(opened, [1, 2], 'le clic ouvre la modale de la ligne OPE');
        assertTrue(!!box(), 'la page est intacte après les clics');
      } finally { window.openEditOpeModal = real; }
    });

    it('un projet associé : son acronyme (sinon son titre), cliquable ; plusieurs : « N projets » qui se déplie, chacun une seule fois ; aucun : un tiret', async function () {
      await open();
      await pick(FILE());
      const opened = [], real = window.ProjectModal.open;
      window.ProjectModal.open = project => { opened.push(project.id); };
      try {
        const one = cells(rowFor('A1')).projets.querySelector('button[data-ih-open-project]');
        assertEqual(one.textContent.trim(), 'ALPHA', 'l\'acronyme, jamais le titre complet'); click(one);
        assertDeepEqual(opened, [1]);
        const many = cells(rowFor('B1')).projets;
        assertEqual(many.textContent.trim(), '2 projets', 'jamais deux noms de projet à la suite : on dit leur nombre');
        click(many.querySelector('[data-fd-projects]'));
        const list = cells(rowFor('B1')).projets;
        assertDeepEqual(Array.from(list.querySelectorAll('button[data-ih-open-project]')).map(b => b.textContent.trim()), ['BETA', 'Gamma sans acronyme'], 'chaque projet une fois, cliquable ; sans acronyme : le titre');
        click(list.querySelectorAll('button[data-ih-open-project]')[1]);
        assertDeepEqual(opened, [1, 3]);
        assertEqual(cells(rowFor('C1')).projets.textContent.trim(), '—', 'OPE sans projet');
        assertEqual(cells(rowFor('D1')).projets.textContent.trim(), '—', 'OPE absente de Grist');
      } finally { window.ProjectModal.open = real; }
    });

    it('le programme : celui du projet ; deux projets de deux programmes : les deux, une fois chacun ; sans projet : un tiret', async function () {
      await open();
      await pick(FILE());
      assertEqual(cells(rowFor('A1')).programme.textContent.trim(), 'FARE');
      assertDeepEqual(Array.from(cells(rowFor('B1')).programme.querySelectorAll('.ih-fd-clip')).map(el => el.textContent), ['FARE', 'Idex']);
      assertEqual(cells(rowFor('C1')).programme.textContent.trim(), '—');
    });

    it('une ligne modifiée montre, par montant, l\'ancienne valeur grise barrée puis la nouvelle en gras ; les autres montants restent simples', async function () {
      await open();
      await pick(sheet([line('OPE-001', 'A1', { 'Total AE Consommé': 1000, 'Total CP consommé': 400 })]));
      await writeAll();
      await pick(sheet([line('OPE-001', 'A1', { 'Total AE Consommé': 1000, 'Total CP consommé': 650 })]));
      const a = rowFor('A1');
      assertTrue(a.classList.contains('is-mod'), 'ligne modifiée : bleu');
      const [engage, ae, cp] = Array.from(a.querySelectorAll('.ih-fd-num'));
      assertEqual(cp.querySelector('s.ih-fd-was').textContent, '400 €'); assertEqual(cp.querySelector('.ih-fd-new').textContent, '650 €');
      assertFalse(!!ae.querySelector('s'), 'un montant qui ne change pas reste simple'); assertFalse(!!engage.querySelector('s'));
    });

    it('une OPE du fichier absente de Grist ne laisse pas d\'impasse : l\'alerte propose de la créer (modale commune) et la ligne se relit à la fermeture', async function () {
      await open();
      await pick(FILE());
      const create = box().querySelector('.ih-warn [data-fd-create-ope]');
      assertTrue(!!create, 'une action sur l\'alerte'); assertIncludes(create.textContent, 'Créer'); assertIncludes(create.textContent, '404');
      const asked = [], real = window.openCreateOpeModal;
      window.openCreateOpeModal = code => { asked.push(code); };
      try { click(create); } finally { window.openCreateOpeModal = real; }
      assertDeepEqual(asked, [create.getAttribute('data-fd-create-ope')], 'la modale de création reçoit le N° OPE du fichier');
      // l'OPE est créée dans Grist puis la modale se ferme : la relecture se refait, l'OPE est cliquable et l'alerte a disparu
      window.__mockSetTable('Lignes_OPE', columnar(LIGNES.concat([{ id: 4, N_OPE: 'OPE-404' }]))); CoreGrist.invalidateTable('Lignes_OPE');
      const probe = document.createElement('div'); document.body.appendChild(probe); probe.remove();
      await waitFor(() => !box().querySelector('[data-fd-create-ope]'), 'relecture après la création');
      assertTrue(!!cells(rowFor('D1')).ope.querySelector('button[data-ih-open-ope="4"]'), 'l\'OPE créée est cliquable');
    });

    it('à 1100 px, avec des noms de 150 signes : le tableau ne déborde pas (rien de coupé sans titre au survol)', async function () {
      await open();
      const long = 'Un objet de gestion très long '.repeat(6).trim();
      await pick(sheet([line('OPE-002', 'LONG-1', { 'Libellé objet de gestion': long, 'Total AE Consommé': 12345678.9, 'EJ-Montant Budgetaire': 98765432.1 }), line('OPE-001', 'LONG-2')]));
      const wrap = box().querySelector('.ih-fd-lines');
      assertTrue(wrap.scrollWidth <= wrap.clientWidth + 1, `pas de défilement horizontal : ${wrap.scrollWidth} > ${wrap.clientWidth}`);
      rowsOf().forEach(row => row.querySelectorAll('.ih-fd-clip').forEach(el => { if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) assertTrue(!!el.title, 'un texte coupé porte son titre complet'); }));
    });
  });

  // ===========================================================================================================
  describe('Import BO — un commentaire par ligne de dépenses, lié à la ligne', function () {
    const commentOf = async ej => (await grist('Depenses_OPE')).find(r => r.Num_EJ === ej).Commentaire;
    const comment = async (key, value, how) => {
      click(document.querySelector(`[data-fd-comment="${key}"]`));
      const input = byId('ih-fd-cin'); input.value = value;
      if (how === 'enter') input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      else click(document.querySelector(`[data-fd-save="${key}"]`));
    };
    const keyOf = ej => rowFor(ej).querySelector('[data-fd-comment]').getAttribute('data-fd-comment');

    it('sur une ligne pas encore écrite : le commentaire est écrit AVEC la ligne, la colonne Commentaire (Texte) est créée à ce premier enregistrement', async function () {
      await open();
      await pick(FILE());
      window.__TEST_CALLS__.length = 0;
      await comment(keyOf('A1'), 'Facture reçue le 3/12, à solder', 'save');
      assertEqual(window.__TEST_CALLS__.filter(call => call.table === 'Depenses_OPE').length, 0, 'rien n\'est écrit avant « Écrire »');
      assertIncludes(rowFor('A1').nextElementSibling.textContent, 'Facture reçue le 3/12, à solder'); assertEqual(rowFor('A1').querySelector('[data-fd-comment]').textContent.trim(), 'Modifier');
      await writeAll();
      const added = window.__TEST_CALLS__.find(call => call.type === 'AddColumn' && call.table === 'Depenses_OPE' && call.colId === 'Commentaire');
      assertTrue(!!added, 'la colonne est créée par le widget'); assertEqual(added.colInfo.type, 'Text', 'le bon type');
      assertEqual(await commentOf('A1'), 'Facture reçue le 3/12, à solder'); assertFalse(!!(await commentOf('B1')), 'les autres lignes n\'ont pas de commentaire');
    });

    it('Entrée enregistre, Échap abandonne (rien n\'est gardé), un commentaire vidé est retiré', async function () {
      await open();
      await pick(FILE());
      await comment(keyOf('A1'), 'brouillon', 'enter');
      assertIncludes(rowFor('A1').nextElementSibling.textContent, 'brouillon'); assertFalse(!!byId('ih-fd-cin'), 'l\'éditeur est refermé');
      click(document.querySelector(`[data-fd-comment="${keyOf('B1')}"]`));
      byId('ih-fd-cin').value = 'abandonné';
      byId('ih-fd-cin').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      assertFalse(!!byId('ih-fd-cin')); assertFalse(rowFor('B1').nextElementSibling && rowFor('B1').nextElementSibling.classList.contains('ih-fd-sub'), 'Échap n\'a rien gardé');
      await comment(keyOf('A1'), '   ', 'save');
      assertFalse(!!rowFor('A1').nextElementSibling && rowFor('A1').nextElementSibling.classList.contains('ih-fd-sub'), 'vidé : retiré');
      await writeAll();
      assertFalse(!!(await commentOf('A1')));
    });

    async function withImported() {
      await open();
      await pick(FILE());
      await comment(keyOf('A1'), 'À suivre avec la DAF', 'save');
      await comment(keyOf('B1'), 'Engagement soldé', 'save');
      await writeAll();
    }

    it('sur une ligne déjà dans Grist (aucun fichier chargé) : on cherche, on commente, c\'est enregistré tout de suite dans la ligne', async function () {
      await withImported();
      click(byId('ih-fd-cancel') || document.body);   // l'écran de relecture est refermé après l'écriture
      assertTrue(rowsOf().length === 4, 'les lignes de Grist sont listées sans fichier');
      assertIncludes(rowFor('A1').nextElementSibling.textContent, 'À suivre avec la DAF', 'le commentaire retrouvé');
      const search = byId('ih-fd-search'); search.value = 'daf'; fire(search, 'input');
      assertEqual(rowsOf().length, 1, 'la recherche lit aussi les commentaires'); assertIncludes(rowsOf()[0].textContent, 'A1');
      byId('ih-fd-search').value = 'beta'; fire(byId('ih-fd-search'), 'input');
      assertEqual(rowsOf().length, 1, 'et les projets'); byId('ih-fd-search').value = ''; fire(byId('ih-fd-search'), 'input');
      window.__TEST_CALLS__.length = 0;
      await comment(keyOf('C1'), 'Pas de projet : à rattacher', 'enter');
      await waitFor(() => !byId('ih-fd-cin'), 'enregistré');
      const update = writes('Depenses_OPE', 'UpdateRecord');
      assertEqual(update.length, 1); assertDeepEqual(Object.keys(update[0].fields), ['Commentaire']); assertEqual(await commentOf('C1'), 'Pas de projet : à rattacher');
      assertIncludes(rowFor('C1').nextElementSibling.textContent, 'Pas de projet : à rattacher');
    });

    it('un refus de Grist est dit à côté du champ, avec « Réessayer » (le commentaire tapé n\'est pas perdu) ; réessayer l\'enregistre', async function () {
      await withImported();
      const docApi = CoreGrist.gristInstance.docApi, real = docApi.applyUserActions;
      docApi.applyUserActions = async () => { throw new Error('Accès refusé à Depenses_OPE'); };
      try {
        click(document.querySelector(`[data-fd-comment="${keyOf('C1')}"]`)); byId('ih-fd-cin').value = 'à garder';
        click(document.querySelector(`[data-fd-save="${keyOf('C1')}"]`));
        await waitFor(() => document.querySelector('.ih-fd-bad'), 'message');
        assertIncludes(document.querySelector('.ih-fd-bad').textContent, 'Non enregistré');
        assertEqual(document.querySelector('[data-fd-save]').textContent.trim(), 'Réessayer'); assertEqual(byId('ih-fd-cin').value, 'à garder', 'le texte tapé est gardé');
      } finally { docApi.applyUserActions = real; }
      click(document.querySelector('[data-fd-save]'));
      await waitFor(() => !byId('ih-fd-cin'), 'enregistré au second essai');
      assertEqual(await commentOf('C1'), 'à garder');
    });

    // ----- le commentaire reste lié à la ligne d'un import à l'autre -----
    it('réimporter le MÊME fichier ne touche à aucun commentaire : rien à écrire, aucune écriture dans la colonne', async function () {
      await withImported();
      window.__TEST_CALLS__.length = 0;
      await pick(FILE());
      assertIncludes(box().textContent, 'Rien à écrire'); assertTrue(byId('ih-fd-write').disabled);
      assertEqual(writes('Depenses_OPE', 'UpdateRecord').length + writes('Depenses_OPE', 'AddRecord').length, 0);
      assertEqual(await commentOf('A1'), 'À suivre avec la DAF'); assertEqual(await commentOf('B1'), 'Engagement soldé');
    });

    it('le mois suivant (montants modifiés, nouvelle ligne, ligne disparue du fichier) : les commentaires restent sur leur ligne, la mise à jour n\'écrit jamais la colonne Commentaire', async function () {
      await withImported();
      // A1 : montant modifié ; B1 : absente du fichier ; E1 : nouvelle ligne
      await pick(sheet([line('OPE-001', 'A1', { 'Total AE Consommé': 1000, 'Total CP consommé': 900 }), line('OPE-003', 'C1'), line('OPE-404', 'D1'), line('OPE-002', 'E1')]));
      window.__TEST_CALLS__.length = 0;
      assertIncludes(rowFor('A1').nextElementSibling.textContent, 'À suivre avec la DAF', 'le commentaire de la ligne modifiée est montré avec elle');
      await writeAll();
      const updates = writes('Depenses_OPE', 'UpdateRecord');
      assertTrue(updates.length >= 1); updates.forEach(call => assertFalse('Commentaire' in call.fields, 'l\'import n\'écrit jamais Commentaire : ' + JSON.stringify(call.fields)));
      assertEqual(await commentOf('A1'), 'À suivre avec la DAF', 'ligne modifiée : commentaire gardé'); assertEqual(await commentOf('B1'), 'Engagement soldé', 'ligne absente du fichier : gardée avec son commentaire');
      assertFalse(!!(await commentOf('E1')));
      assertEqual((await grist('Depenses_OPE')).find(r => r.Num_EJ === 'A1').CP_consomme, 900, 'et le montant est bien à jour');
    });

    it('annuler le lot qui a modifié une ligne remet ses montants d\'avant et laisse son commentaire', async function () {
      await withImported();
      await pick(sheet([line('OPE-001', 'A1', { 'Total AE Consommé': 1000, 'Total CP consommé': 900 }), line('OPE-002', 'B1'), line('OPE-003', 'C1'), line('OPE-404', 'D1')]));
      await writeAll();
      click(document.querySelector('[data-ih-undo]'));
      await waitFor(() => document.querySelector('[data-ih-undo-confirm]'), 'confirmation');
      click(document.querySelector('[data-ih-undo-confirm]'));
      await waitFor(() => /Lot annulé/.test(document.querySelector('.ih-banner').textContent), 'annulation');
      const a = (await grist('Depenses_OPE')).find(r => r.Num_EJ === 'A1');
      assertEqual(a.CP_consomme, 400, 'montant d\'avant'); assertEqual(a.Commentaire, 'À suivre avec la DAF', 'commentaire gardé');
    });

    it('la comparaison ne lit ni n\'écrit jamais Commentaire : un commentaire n\'est pas un « changement » du fichier', function () {
      assertFalse(D().FIELDS.some(field => field[0] === 'Commentaire'), 'Commentaire n\'est pas une colonne du fichier');
      const record = Object.assign({}, D().readFd02(sheet([line('OPE-001', 'A1')]), XlsxReader.excelDateToUnix).records[0]);
      const base = { id: 3, Exercice: 2026, Code_operation: 'OPE-001', Type_objet: 'EJ', Num_EJ: 'A1', Nature_depense: 'FCT', Sous_SO: '1028R-3', Destination: 'D115', Libelle_objet: 'Achat A1' };
      const plan = D().planDetail({ records: [record], existing: [Object.assign({}, base, { Commentaire: 'note' })] });
      assertEqual(plan.phase1.length === 0 || plan.phase1.every(op => !('Commentaire' in op.fields)), true);
      assertEqual(plan.changes.length === 0 || plan.changes[0].comment === 'note', true, 'le commentaire existant est porté par la ligne à l\'écran');
    });
  });

  // ===========================================================================================================
  describe('Import BO — « même clé qu\'une autre ligne » : jamais d\'impasse', function () {
    const TWO = () => sheet([line('OPE-001', 'DUP', { 'Total CP consommé': 10 }), line('OPE-002', 'B1'), line('OPE-001', 'DUP', { 'Total CP consommé': 20 })]);
    const warn = () => Array.from(box().querySelectorAll('.ih-warn')).find(el => /même clé/.test(el.textContent));

    it('l\'alerte nomme le nombre de lignes, propose « Voir » et une bulle qui explique ; chaque ligne concernée porte « Même clé » et « Ignorer la ligne »', async function () {
      await open();
      await pick(TWO());
      assertTrue(!!warn(), 'alerte');
      assertIncludes(warn().textContent, '2 lignes ont la même clé');
      assertTrue(!!warn().querySelector('[data-fd-see-same]'), 'une action : Voir');
      assertIncludes(warn().querySelector('.ih-q').title, 'Ignorer la ligne'); assertIncludes(warn().querySelector('.ih-q').title, 'deux versements');
      const same = rowsOf().filter(row => row.classList.contains('has-same'));
      assertEqual(same.length, 2);
      same.forEach(row => { const sub = row.nextElementSibling; assertIncludes(sub.textContent, 'Même clé'); assertTrue(!!sub.querySelector('[data-fd-ignore]'), 'zéro impasse : une action sur chaque ligne'); });
      assertIncludes(same[0].nextElementSibling.textContent, 'ligne 6'); assertIncludes(same[1].nextElementSibling.textContent, 'ligne 4');
      assertEqual(rowsOf().length, 3, 'les trois lignes sont écrites (deux versements distincts)');
    });

    it('« Voir » met la ligne en évidence ; « Ignorer la ligne » l\'écarte : l\'alerte se règle, l\'autre ligne reste, « Rétablir » la ramène', async function () {
      await open();
      await pick(TWO());
      click(warn().querySelector('[data-fd-see-same]'));
      assertTrue(rowsOf().some(row => row.classList.contains('flash')), 'une ligne clignote');
      click(box().querySelector('[data-fd-ignore="6"]'));
      assertFalse(!!warn(), 'plus de même clé : l\'alerte a disparu');
      assertEqual(rowsOf().length, 2); assertFalse(rowsOf().some(row => row.classList.contains('has-same')));
      assertEqual(box().querySelectorAll('.ih-fd-pending tr.is-skip').length, 1); assertIncludes(box().querySelector('.ih-fd-pending tr.is-skip').textContent, 'Ignorée');
      await (async () => { ack(); click(byId('ih-fd-write')); await waitFor(() => document.querySelector('.ih-banner.is-ok'), 'écriture'); })();
      assertEqual((await grist('Depenses_OPE')).length, 2, 'la ligne ignorée n\'est pas écrite');
    });

    it('rétablir une ligne ignorée remet l\'alerte', async function () {
      await open();
      await pick(TWO());
      click(box().querySelector('[data-fd-ignore="6"]'));
      click(box().querySelector('[data-fd-restore="6"]'));
      assertTrue(!!warn()); assertEqual(rowsOf().length, 3);
    });

    it('deux lignes de même clé déjà dans Grist et inchangées : aucune alerte (rien à écrire, rien à signaler)', async function () {
      await open();
      await pick(TWO());
      ack(); click(byId('ih-fd-write')); await waitFor(() => document.querySelector('.ih-banner.is-ok'), 'écriture');
      await pick(TWO());
      assertFalse(!!warn(), 'le fichier est déjà dans Grist : pas d\'alerte'); assertIncludes(box().textContent, 'Rien à écrire');
    });
  });
})();
