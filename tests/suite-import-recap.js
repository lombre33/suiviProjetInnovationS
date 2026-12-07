/**
 * Non-regression suite : le récap en tableau de la fenêtre « Écrire dans Grist » — 07/12/2026.
 *
 * Antoine : « j'aime bien les cartes pour le récap, mais au clic sur une carte ou sur les détails il faut que ce soit plus clair, en mode tableau récap : quels projets (parents ?), OPE, programme,
 * etc. Un petit récap clair de ce qui est ajouté / modifié. »
 *
 *  - « Voir le détail » ouvre le récap PAR PROJET : projet, projet parent, programme, ce qui change sur le projet (créé / complété), ses OPE (créée, structure, montants, bailleur…), autres écritures ;
 *  - un clic sur une tuile ouvre le tableau de ce qu'elle compte, avec l'avant et l'après de chaque valeur (projets créés, projets complétés, lignes OPE créées / complétées, montants, bailleurs,
 *    instances, rattachements, OPE retirées, correspondances retenues…) ; un second clic (ou « Récap par projet ») revient au récap par projet ;
 *  - le récap se déduit du plan d'écriture : il montre exactement ce qui partira ; l'ancien texte reste dans « Version texte ».
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const R = () => window.ImportRecap;
  const P = () => window.ImportHistoriquePage;
  const byId = id => document.getElementById(id);
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  const columnar = rows => {
    const keys = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(k => k !== 'id')));
    const out = { id: rows.map(row => row.id) };
    keys.forEach(k => { out[k] = rows.map(row => (row[k] === undefined ? null : row[k])); });
    return out;
  };
  const NOW = Date.UTC(2026, 11, 7);
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }, { id: 2, Programme: 'SPARK-Bordeaux' }];
  const STRUCTURES = [{ id: 1, Acronyme: 'DR', Nom_Complet: 'Délégation régionale' }, { id: 2, Acronyme: 'LAB2', Nom_Complet: 'Laboratoire deux' }];
  const GRANDS = [{ id: 1, Nom: 'InnovationS' }, { id: 5, Nom: 'IdEx' }];
  const exportLine = (extra = {}) => Object.assign({
    id: 1, Lot: '2026-12-07T09:00:00Z', Programme: 'FARE', Projet: 'Projet A', Financeur: 'IdEx', N_OPE: 'OPE-A', Ligne_budgetaire: 'CRB / SO', Date_debut: UTC(2025, 1, 1),
    Date_fin: UTC(2027, 12, 31), Structure: 'DR', Montant_attribue: 1000
  }, extra);
  // Projet A existe sans programme ni dates, sa ligne OPE-A sans structure ni bailleur : l'import les complète. Projet B (nouveau) est une suite de Projet A.
  const JOURNAL = [exportLine(), exportLine({ id: 2, Projet: 'Projet B renouvelé', Programme: 'SPARK-Bordeaux', N_OPE: 'OPE-B', Structure: 'LAB2', Financeur: 'InnovationS', Montant_attribue: 500 })];
  const PROJETS = [{ id: 10, Acronyme: 'PA', Projet: 'Projet A', Ligne_OPE: ['L', 1], Statut_operationnel_projet: 'En cours' }];
  const LIGNES = [{ id: 1, N_OPE: 'OPE-A', Type_ligne_OPE: 'Projet' }];

  function build({ journal = JOURNAL, projets = PROJETS, lignes = LIGNES, child = true } = {}) {
    const rows = journal.map((row, i) => Object.assign({}, row, { id: i + 1 }));
    const lines = L().latestVersions(rows).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
    const ctx = L().buildContext({ projets, lignes, programmes: PROGRAMMES, structures: STRUCTURES, withAmounts: true, withBailleur: true, grandsProgrammes: GRANDS });
    const matches = new Map(grouped.entries.map(entry => [entry.key, L().matchEntry(entry, ctx)]));
    const decisions = new Map();
    const b = grouped.entries.find(entry => entry.name === 'Projet B renouvelé');
    if (b && child) decisions.set(b.key, { mode: 'child', parentId: 10 });
    const table = L().buildTable({ entries: grouped.entries, matches, decisions, edits: new Map(), ctx, now: NOW });
    return { table, ctx, recap: R().build(table) };
  }
  const textOf = cell => (Array.isArray(cell) ? cell.map(textOf).join(' ') : cell && typeof cell === 'object' ? ('n' in cell ? [cell.n].concat(cell.tags || []).join(' ') : [cell.t, cell.sub].filter(Boolean).join(' ')) : String(cell));
  const rowText = row => (row.cells || row).map(textOf);
  const find = (section, needle) => section.rows.map(rowText).find(cells => cells[0].includes(needle));

  describe('Import — récap en tableau : ce qui sera écrit, déduit du plan', function () {
    it('par projet : le projet créé montre son parent, son programme et ses OPE ; le projet de Grist complété montre ce qui change', function () {
      const { recap } = build();
      assertEqual(recap.overview.rows.length, 2);
      const b = recap.overview.rows.map(rowText).find(cells => cells[0].includes('Projet B renouvelé')), a = recap.overview.rows.map(rowText).find(cells => cells[0].startsWith('Projet A'));
      assertEqual(b[1], 'Projet A', 'le parent du projet créé');
      assertEqual(b[2], 'SPARK-Bordeaux'); assertIncludes(b[3], 'Créé'); assertIncludes(b[4], 'OPE-B'); assertIncludes(b[4], 'créée'); assertIncludes(b[4], 'montants');
      assertIncludes(a[3], 'Complété'); assertIncludes(a[3], 'Programme'); assertFalse(a[3].includes('Début'), '07/12/2026 : le début du projet (instance) n\'est pas écrit dans Projets, le récap n\'en parle pas');
      assertEqual(a[2], 'FARE');
      assertIncludes(a[4], 'OPE-A'); assertIncludes(a[4], 'structure'); assertIncludes(a[4], 'bailleur'); assertIncludes(a[4], 'montants');
    });

    it('un tableau par tuile : projets créés (parent, type, programme, OPE, instance), projets complétés champ par champ avec l\'avant et l\'après', function () {
      const { recap } = build();
      const created = recap.sections.projetsCrees;
      assertDeepEqual(created.columns, ['Projet', 'Projet parent', 'Type', 'Programme', 'OPE', 'Instance']);
      const row = rowText(created.rows[0]);
      assertIncludes(row[0], 'Projet B renouvelé'); assertEqual(row[1], 'Projet A'); assertEqual(row[3], 'SPARK-Bordeaux'); assertEqual(row[4], 'OPE-B');
      const filled = recap.sections.projetsLies.rows.map(rowText);
      assertTrue(filled.some(cells => cells[0].startsWith('Projet A') && cells[1] === 'Programme' && cells[2] === '—' && cells[3] === 'FARE'), 'programme posé : ' + JSON.stringify(filled));
      assertFalse(filled.some(cells => /^Début|^Fin projet/.test(cells[1])), '07/12/2026 : Date_debut_Projet et Date_de_fin_Projet ne sont jamais écrites par l\'import');
    });

    it('lignes OPE : créées (projet, structure, bailleur, attribué), complétées (structure), montants (après, avant en petit), bailleurs (après, avant)', function () {
      const { recap } = build();
      const created = rowText(recap.sections.opesCreees.rows[0]);
      assertEqual(created[0], 'OPE-B'); assertIncludes(created[1], 'Projet B'); assertEqual(created[2], 'LAB2'); assertEqual(created[3], 'InnovationS'); assertIncludes(created[4], '500');
      const filled = rowText(recap.sections.opesCompletees.rows[0]);
      assertEqual(filled[0], 'OPE-A'); assertIncludes(filled[1], 'Projet A'); assertIncludes(filled[2], 'DR');
      const amounts = recap.sections.montants.rows.map(rowText);
      assertEqual(amounts.length, 2); assertTrue(amounts.some(cells => cells[0] === 'OPE-A' && cells[2].includes('1')), JSON.stringify(amounts));
      const cols = recap.sections.montants.columns, a1 = amounts.find(cells => cells[0] === 'OPE-A');
      assertEqual(a1[cols.indexOf('Ouverture OPE')], '01/01/2025', '07/12/2026 : l\'ouverture de l\'OPE (UB Invest) écrite dans la ligne OPE, sous ce nom'); assertEqual(a1[cols.indexOf('Fin OPE')], '31/12/2027');
      assertFalse(cols.includes('Fin de l\'OPE') || cols.includes('Début projet'), 'aucun autre nom de date');
      const bail = recap.sections.bailleurs.rows.map(rowText);
      assertTrue(bail.some(cells => cells[0] === 'OPE-A' && cells[2] === 'IdEx' && cells[3] === '—'), JSON.stringify(bail));
      assertTrue(bail.some(cells => cells[0] === 'OPE-B' && cells[2] === 'InnovationS'));
    });

    it('seules les sections qui ont des lignes existent (une tuile à zéro n\'a pas de tableau)', function () {
      const { recap } = build();
      assertDeepEqual(recap.order.filter(id => ['correspondances', 'renommes', 'retirees', 'seances', 'instances', 'textes'].includes(id)), []);
      assertTrue(recap.order.includes('projetsCrees') && recap.order.includes('opesCompletees'));
    });

    it('les nombres des tuiles et les lignes des tableaux disent la même chose', function () {
      const { table, recap } = build();
      const c = table.plan.counts;
      assertEqual(recap.sections.projetsCrees.total, c.projetsCrees);
      assertEqual(recap.sections.opesCreees.total, c.opesCreees);
      assertEqual(recap.sections.opesCompletees.total, c.opesCompletees);
      assertEqual(recap.sections.montants.total, c.montantsEcrits);
      assertEqual(recap.sections.bailleurs.total, c.bailleursEcrits);
    });

    it('correspondances retenues et programmes renommés : nature, nom d\'export, élément de Grist', function () {
      const { table } = build();
      table.correspondances = { list: [{ kindLabel: 'Programme', raw: 'SPARK', targetLabel: 'SPARK-Bordeaux', source: 'choix' }, { kindLabel: 'Structure', raw: 'Labo B', targetLabel: 'LAB2', source: 'oublie' }, { kindLabel: 'Programme', raw: 'SPK', targetLabel: 'FARE', source: 'grist' }], ops: [] };
      table.renames = [{ from: 'Frais de gestion', to: 'Frais de gestion InnovationS' }];
      const recap = R().build(table);
      const co = recap.sections.correspondances.rows.map(rowText);
      assertEqual(co.length, 2, 'les correspondances déjà dans Grist ne sont pas des écritures');
      assertDeepEqual(co[0].slice(0, 3), ['Programme', '« SPARK »', 'SPARK-Bordeaux']); assertIncludes(co[1][3], 'retiré');
      assertDeepEqual(rowText(recap.sections.renommes.rows[0]), ['Frais de gestion', 'Frais de gestion InnovationS']);
    });
  });

  describe('Import — récap en tableau : OPE retirées, instances, textes, rattachements', function () {
    // Un plan écrit à la main : les opérations que le récap lit, sans passer par l'export.
    function fake(phase2, phase1 = [], phase0 = []) {
      const ctx = L().buildContext({
        projets: [{ id: 20, Acronyme: 'PX', Projet: 'Projet X', Programme: 1, Ligne_OPE: ['L', 3], Ligne_OPE_2: ['L', 4] }, { id: 21, Acronyme: 'PY', Projet: 'Projet Y', Programme: 2, Type_projet: 'reattribution' }],
        lignes: [{ id: 3, N_OPE: 'OPE-X' }, { id: 4, N_OPE: 'OPE-Y' }], programmes: PROGRAMMES, structures: STRUCTURES,
        seances: [{ id: 7, Instance: 1, Numero: '2', date: UTC(2026, 3, 5), Nom: 'CTO#2 - 2026-03-05' }], instanceTypes: [{ id: 1, Instances: 'CTO' }], withInstance: true
      });
      return { ctx, rows: [], renames: [], plan: { phase0, phase1, phase2 } };
    }

    it('une OPE retirée d\'un projet de Grist : le projet, l\'OPE, le rang (la ligne OPE n\'est pas supprimée)', function () {
      const recap = R().build(fake([{ table: 'Projets', kind: 'update', id: 20, fields: { Ligne_OPE: ['L', 3], Ligne_OPE_2: ['L'] }, before: { Ligne_OPE: ['L', 3], Ligne_OPE_2: ['L', 4] }, entry: null, moved: true }]));
      const rows = recap.sections.retirees.rows.map(rowText);
      assertDeepEqual(rows, [['Projet X FARE', 'OPE-Y', 'OPE 2']]); // 07/12/2026 : le programme du projet suit son nom
      assertFalse(recap.order.includes('projetsLies'), 'rien d\'autre n\'est « complété » sur ce projet');
      assertIncludes(rowText(recap.overview.rows[0]).join(' '), 'OPE-Y'); assertIncludes(rowText(recap.overview.rows[0]).join(' '), 'retirée du projet');
    });

    it('instance rattachée (séance de Grist ou séance créée dans le même lot), textes UB Invest avec avant / après', function () {
      const recap = R().build(fake([
        { table: 'Projets', kind: 'update', id: 20, fields: { Instance_ratachee: 7, Description_UB_Invest: 'Nouvelle description du projet X' }, before: { Instance_ratachee: 0, Description_UB_Invest: 'Ancienne' }, entry: null },
        { table: 'Projets', kind: 'update', id: 21, fields: { Instance_ratachee: { tmp: 'seance:1' } }, before: { Instance_ratachee: 0 }, entry: null }
      ], [{ table: 'Suivi_Instance', kind: 'add', tmp: 'seance:1', fields: { Instance: 1, date: UTC(2026, 6, 1), Numero: '' }, label: 'Séance CTO du 2026-06-01' }]));
      const inst = recap.sections.instances.rows.map(rowText);
      assertDeepEqual(inst[0], ['Projet X FARE', '—', 'CTO#2 - 2026-03-05']); assertEqual(inst[1][2], 'Séance CTO du 2026-06-01');
      const texts = recap.sections.textes.rows.map(rowText);
      assertDeepEqual(texts[0], ['Projet X FARE', 'Description UB Invest', 'Ancienne', 'Nouvelle description du projet X']);
      assertDeepEqual(rowText(recap.sections.seances.rows[0]), ['Séance', 'CTO', '01/06/2026']);
    });

    it('rattachement et type d\'une ligne de Grist : « rattachée à », avec le type avant / après ; une ligne sans ligne d\'export va en fin de récap par projet', function () {
      const recap = R().build(fake([{ table: 'Projets', kind: 'update', id: 21, fields: { Projet_Parent_le_cas_echeant_: 20, Type_projet: 'prolongation' }, before: { Projet_Parent_le_cas_echeant_: 0, Type_projet: 'reattribution' }, entry: null }]));
      assertDeepEqual(recap.sections.rattaches.rows.map(rowText)[0].slice(0, 3), ['Projet Y SPARK-Bordeaux · Réattribution', '—', 'Projet X']);
      assertDeepEqual(recap.sections.types.rows.map(rowText)[0].slice(1), ['Réattribution', 'Prolongation']);
      const loose = recap.overview.rows.map(rowText)[0];
      assertIncludes(loose[0], 'Projet Y'); assertIncludes(loose[5], 'Rattaché à Projet X');
    });

    it('tableau des montants : une colonne où aucune ligne n\'écrit rien disparaît (pas de rangée de « — »), une colonne remplie reste', function () {
      const only = R().build(fake([{ table: 'Lignes_OPE', kind: 'update', id: 3, fields: { Montant_attribue: 900 }, before: { Montant_attribue: 800 }, entry: null }]));
      assertDeepEqual(only.sections.montants.columns, ['N° OPE', 'Projet', 'Attribué']);
      assertDeepEqual(only.sections.montants.hidden, ['Consommé AE', 'Total CP consommé', 'Disponible AE', 'Disponible CP', 'Ouverture OPE', 'Fin OPE']);
      assertEqual(only.sections.montants.rows[0].length, 3, 'les lignes suivent les colonnes');
      const both = R().build(fake([
        { table: 'Lignes_OPE', kind: 'update', id: 3, fields: { Montant_attribue: 900 }, before: {}, entry: null },
        { table: 'Lignes_OPE', kind: 'update', id: 4, fields: { Consomme_AE: 120, Disponible_AE: 30 }, before: {}, entry: null }
      ]));
      assertDeepEqual(both.sections.montants.columns, ['N° OPE', 'Projet', 'Attribué', 'Consommé AE', 'Disponible AE']);
      assertEqual(both.sections.montants.rows[1][2], '—', 'une case vide d\'une colonne gardée reste un tiret');
    });

    it('un gros plan reste borné : 400 lignes au plus par tableau, avec le total', function () {
      const phase2 = []; const projets = [];
      for (let i = 0; i < 450; i++) phase2.push({ table: 'Projets', kind: 'add', tmp: 'p' + i, fields: { Projet: 'Projet ' + i, Ligne_OPE: ['L'] }, entry: null });
      const recap = R().build(fake(phase2));
      assertEqual(recap.sections.projetsCrees.total, 450); assertEqual(recap.sections.projetsCrees.rows.length, R().MAX_ROWS);
    });
  });

  describe('Import — récap en tableau : la fenêtre', function () {
    async function setup() {
      window.__mockSetTable('Import_Financements', columnar(JOURNAL.map((row, i) => Object.assign({}, row, { id: i + 1 }))));
      window.__mockSetTable('Projets', columnar(PROJETS));
      window.__mockSetTable('Lignes_OPE', columnar(LIGNES));
      window.__mockSetTable('Programmes', columnar(PROGRAMMES)); window.__mockSetTable('Structures', columnar(STRUCTURES)); window.__mockSetTable('Grands_Programmes', columnar(GRANDS));
      P().resetState();
      await P().open();
      const b = P().state.entries.find(entry => entry.name === 'Projet B renouvelé');
      P().state.decisions.set(b.key, { mode: 'child', parentId: 10 });
      P().state.table = null; await P().open();
    }
    const modal = () => byId('ih-write-modal');
    const openModal = () => { click(byId('ih-write-open')); return modal(); };
    const detail = () => modal().querySelector('details.ih-wm-detail');
    const tileOf = key => modal().querySelector(`[data-ih-recap="${key}"]`);

    it('les tuiles sont des boutons ; « Voir le détail » montre le récap par projet (parent, programme, OPE) sans autre clic', async function () {
      await setup();
      openModal();
      const tile = tileOf('projetsCrees');
      assertTrue(!!tile && tile.tagName === 'BUTTON', 'la tuile « projets créés » est un bouton');
      assertEqual(tile.getAttribute('aria-pressed'), 'false');
      assertIncludes(detail().querySelector('summary').textContent, 'projet par projet');
      const overview = detail().querySelector('[data-ih-rc="projets"]');
      assertTrue(!!overview, 'le récap par projet est dans le détail');
      assertDeepEqual(Array.from(overview.querySelectorAll('th')).map(th => th.textContent), ['Projet', 'Projet parent', 'Programme', 'Sur le projet', 'OPE', 'Autres écritures']);
      const text = overview.textContent.replace(/\s+/g, ' ');
      assertIncludes(text, 'Projet B renouvelé'); assertIncludes(text, 'SPARK-Bordeaux'); assertIncludes(text, 'OPE-B'); assertIncludes(text, 'Complété');
      assertTrue(overview.querySelectorAll('tbody tr').length === 2, 'une ligne par projet écrit');
    });

    it('un clic sur une tuile ouvre le détail sur son tableau (avant / après) ; le même clic, ou « Récap par projet », revient au récap par projet', async function () {
      await setup();
      openModal();
      assertFalse(detail().open, 'replié au départ');
      click(tileOf('projetsLies')); // « Projets complétés »
      assertTrue(detail().open, 'le clic ouvre le détail');
      const rc = detail().querySelector('[data-ih-rc="projetsLies"]');
      assertTrue(!!rc, 'le tableau des projets complétés');
      assertDeepEqual(Array.from(rc.querySelectorAll('th')).map(th => th.textContent), ['Projet', 'Champ', 'Avant', 'Après']);
      assertIncludes(rc.textContent, 'Programme'); assertIncludes(rc.textContent, 'FARE');
      assertEqual(tileOf('projetsLies').getAttribute('aria-pressed'), 'true'); assertTrue(tileOf('projetsLies').classList.contains('is-on'));
      assertFalse(modal().hidden, 'la fenêtre reste ouverte');
      click(tileOf('opesCreees'));
      assertTrue(!!detail().querySelector('[data-ih-rc="opesCreees"]'), 'une autre tuile change de tableau');
      assertIncludes(detail().querySelector('[data-ih-rc="opesCreees"]').textContent, 'OPE-B');
      click(tileOf('opesCreees'));
      assertTrue(!!detail().querySelector('[data-ih-rc="projets"]'), 'même tuile : retour au récap par projet');
      click(tileOf('projetsCrees'));
      click(detail().querySelector('[data-ih-recap-back]'));
      assertTrue(!!detail().querySelector('[data-ih-rc="projets"]'), '« Récap par projet » revient aussi');
    });

    it('chaque tuile non nulle ouvre un tableau (aucune tuile sans détail) ; « Version texte » garde l\'ancien récapitulatif', async function () {
      await setup();
      openModal();
      const tiles = Array.from(modal().querySelectorAll('.ih-wm-kpis [data-ih-recap]'));
      assertTrue(tiles.length >= 6, 'les tuiles de l\'écriture : ' + tiles.length);
      tiles.forEach(tile => {
        click(modal().querySelector(`[data-ih-recap="${tile.getAttribute('data-ih-recap')}"]`));
        const key = tile.getAttribute('data-ih-recap');
        assertTrue(!!detail().querySelector(`[data-ih-rc="${key}"]`), 'la tuile « ' + key + ' » a son tableau');
        assertTrue(detail().querySelectorAll(`[data-ih-rc="${key}"] tbody tr`).length >= 1, 'et il a des lignes : ' + key);
        click(modal().querySelector(`[data-ih-recap="${key}"]`));
      });
      assertIncludes(detail().querySelector('details.ih-rc-text').textContent, 'Prêt à écrire :');
    });

    it('relire le tableau (case « J\'ai relu ») ne referme ni le détail ni le tableau choisi', async function () {
      await setup();
      openModal();
      click(tileOf('opesCompletees'));
      const ack = byId('ih-ack'); ack.checked = true; ack.dispatchEvent(new Event('change', { bubbles: true }));
      assertTrue(detail().open, 'le détail reste ouvert');
      assertTrue(!!detail().querySelector('[data-ih-rc="opesCompletees"]'), 'le tableau choisi reste affiché');
    });
  });
})();
