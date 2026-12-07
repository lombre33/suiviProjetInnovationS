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
  // Un sujet qui a plusieurs faits (un projet complété sur plusieurs champs) : ses lignes, le sujet répété devant chacune (point 17 : une ligne de tableau par sujet, ses faits dessous).
  const linesOf = row => { const cells = row.cells || row; return [cells].concat((row.rest || []).map(line => [cells[0]].concat(line))).map(line => line.map(textOf)); };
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
      assertDeepEqual(created.columns, ['Titre complet', 'Parent (titre complet)', 'Type', 'Programme', 'OPE', 'Instance']);
      const row = rowText(created.rows[0]);
      assertIncludes(row[0], 'Projet B renouvelé'); assertEqual(row[1], 'Projet A'); assertEqual(row[3], 'SPARK-Bordeaux'); assertEqual(row[4], 'OPE-B');
      const filled = recap.sections.projetsLies.rows.flatMap(linesOf);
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
      assertEqual(recap.sections.projetsLies.total, c.projetsLies, 'un projet complété = UNE ligne, quel que soit le nombre de champs');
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
      const texts = recap.sections.textes.rows.flatMap(linesOf);
      assertDeepEqual(texts[0], ['Projet X FARE', 'Description UB Invest', 'Ancienne', 'Nouvelle description du projet X']);
      assertDeepEqual(rowText(recap.sections.seances.rows[0]), ['CTO', '01/06/2026', 'Séance']);
      assertDeepEqual(recap.sections.projetsLies.rows, [], 'le projet X n\'est pas « complété » : seule son instance et sa description changent (point 17)');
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
      assertDeepEqual(only.sections.montants.columns, ['N° OPE', 'Titre complet', 'Attribué']);
      assertDeepEqual(only.sections.montants.hidden, ['Consommé AE', 'Total CP consommé', 'Disponible AE', 'Disponible CP', 'Ouverture OPE', 'Fin OPE']);
      assertEqual(only.sections.montants.rows[0].length, 3, 'les lignes suivent les colonnes');
      const both = R().build(fake([
        { table: 'Lignes_OPE', kind: 'update', id: 3, fields: { Montant_attribue: 900 }, before: {}, entry: null },
        { table: 'Lignes_OPE', kind: 'update', id: 4, fields: { Consomme_AE: 120, Disponible_AE: 30 }, before: {}, entry: null }
      ]));
      assertDeepEqual(both.sections.montants.columns, ['N° OPE', 'Titre complet', 'Attribué', 'Consommé AE', 'Disponible AE']);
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
      assertDeepEqual(Array.from(overview.querySelectorAll('th')).map(th => th.textContent), ['Titre complet', 'Parent (titre complet)', 'Programme', 'Sur le projet', 'OPE', 'Autres écritures']);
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
      assertDeepEqual(Array.from(rc.querySelectorAll('th')).map(th => th.textContent), ['Titre complet', 'Champ', 'Avant', 'Après']);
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

  // ------------------------------------------------------------------------------------------------------------------------------------------------------
  // Point 17 (07/12/2026), Antoine : « quand on clique une ou deux fois sur "projet complété" en haut, ça fait apparaître / disparaître la liste des projets ; paradoxalement, c'est quand la carte apparaît
  // décochée que les projets sont affichés ». Causes : la tuile annonçait 1 « projet complété » (l'instance rattachée comptait) alors que le tableau n'avait aucune ligne (l'instance a son propre tableau) ;
  // la tuile restait allumée volet replié ; le récap disait « ajouté (vert) » alors que tout est bleu. Règle générale : le nombre d'une tuile EST le nombre de lignes de son tableau, et une tuile n'est
  // allumée que si son tableau est sous les yeux.
  // ------------------------------------------------------------------------------------------------------------------------------------------------------
  describe('Import — tuile et tableau : le même nombre, une tuile allumée = son tableau affiché', function () {
    const norm = value => String(value || '').replace(/\s+/g, ' ').trim();
    const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));
    const modal = () => byId('ih-write-modal');
    const detail = () => modal().querySelector('details.ih-wm-detail');
    const tiles = () => Array.from(modal().querySelectorAll('.ih-wm-kpis [data-ih-recap]'));
    const lit = () => tiles().filter(tile => tile.classList.contains('is-on') || tile.getAttribute('aria-pressed') === 'true').map(tile => tile.getAttribute('data-ih-recap'));
    const numberOf = tile => Number(norm(tile.querySelector('b').textContent));
    // Le détail est refermé « à la main » (la flèche du volet) : pas de nouvelle fenêtre, juste le volet qui se replie.
    const closeDetail = () => { detail().open = false; fire(detail(), 'toggle'); };
    const openDetail = () => { detail().open = true; fire(detail(), 'toggle'); };

    // Cas d'Antoine : le projet de Grist ne change que par son instance (séance de Grist) et ses textes UB Invest ; sa ligne OPE reçoit des montants.
    const INSTANCES = [{ id: 1, Instances: 'CTO' }];
    const SEANCES = [{ id: 7, Instance: 1, Numero: '2', date: UTC(2026, 3, 5), Nom: 'CTO#2 - 2026-03-05' }];
    async function setupInstanceEtTextes() {
      window.__mockSetTable('Import_Financements', columnar([Object.assign(exportLine(), { id: 1, Programme: 'FARE', Instance: 'CTO', Date_instance: '2026-03-05', Description_du_projet: 'Décrit le projet A.', Commentaire_financement: 'Solde à verser.' })]));
      window.__mockSetTable('Projets', columnar([{ id: 10, Acronyme: 'PA', Projet: 'Projet A', Programme: 1, Ligne_OPE: ['L', 1], Statut_operationnel_projet: 'En cours' }]));
      window.__mockSetTable('Lignes_OPE', columnar([{ id: 1, N_OPE: 'OPE-A', Type_ligne_OPE: 'Projet', installe_chez: 1, Date_fin_OPE: UTC(2027, 12, 31) }]));
      window.__mockSetTable('Programmes', columnar(PROGRAMMES)); window.__mockSetTable('Structures', columnar(STRUCTURES)); window.__mockSetTable('Grands_Programmes', columnar(GRANDS));
      window.__mockSetTable('Instances', columnar(INSTANCES)); window.__mockSetTable('Suivi_Instance', columnar(SEANCES)); window.__mockSetTable('Import_Lots', columnar([]));
      P().resetState();
      await P().open();
    }
    async function setupDefault() {
      window.__mockSetTable('Import_Financements', columnar(JOURNAL.map((row, i) => Object.assign({}, row, { id: i + 1 }))));
      window.__mockSetTable('Projets', columnar(PROJETS)); window.__mockSetTable('Lignes_OPE', columnar(LIGNES));
      window.__mockSetTable('Programmes', columnar(PROGRAMMES)); window.__mockSetTable('Structures', columnar(STRUCTURES)); window.__mockSetTable('Grands_Programmes', columnar(GRANDS));
      P().resetState();
      await P().open();
      const b = P().state.entries.find(entry => entry.name === 'Projet B renouvelé');
      P().state.decisions.set(b.key, { mode: 'child', parentId: 10 });
      P().state.table = null; await P().open();
    }
    // Pour CHAQUE tuile de la fenêtre : son nombre = le nombre inscrit dans l'en-tête de son tableau = le nombre de lignes (un sujet = une ligne) ; allumée seulement tableau affiché.
    function checkEveryTile(where) {
      click(byId('ih-write-open'));
      assertTrue(tiles().length >= 1, where + ' : des tuiles');
      assertDeepEqual(lit(), [], where + ' : volet replié, aucune tuile allumée');
      tiles().forEach(tile => {
        const key = tile.getAttribute('data-ih-recap'), n = numberOf(tile);
        assertTrue(n >= 1, where + ' : une tuile à zéro n\'existe pas (' + key + ')');
        click(modal().querySelector(`.ih-wm-kpis [data-ih-recap="${key}"]`));
        const rc = detail().querySelector(`[data-ih-rc="${key}"]`);
        assertTrue(!!rc, where + ' : la tuile « ' + key + ' » ouvre SON tableau, pas un tableau vide ni le récap par projet');
        assertEqual(Number(norm(rc.querySelector('.ih-rc-bar .ih-muted').textContent)), n, where + ' : ' + key + ' : l\'en-tête du tableau dit le nombre de la tuile');
        assertEqual(rc.querySelectorAll('tbody tr:not(.ih-rc-cont)').length, n, where + ' : ' + key + ' : le tableau a autant de lignes que la tuile annonce (un sujet = une ligne)');
        assertDeepEqual(lit(), [key], where + ' : ' + key + ' : seule la tuile dont le tableau est affiché est allumée');
        click(modal().querySelector(`.ih-wm-kpis [data-ih-recap="${key}"]`));
        assertTrue(!!detail().querySelector('[data-ih-rc="projets"]'), where + ' : un 2e clic revient au récap par projet');
        assertDeepEqual(lit(), [], where + ' : récap par projet affiché : aucune tuile allumée (' + key + ')');
      });
    }

    it('cas d\'Antoine : un projet dont seules l\'instance et les textes changent n\'est pas « complété » ; chaque tuile dit ce que son tableau contient', async function () {
      await setupInstanceEtTextes();
      const c = P().state.table.plan.counts;
      assertEqual(c.projetsLies, 0, 'le compteur du plan ne compte plus l\'instance rattachée comme « projet complété » : ' + JSON.stringify(c));
      assertEqual(c.instancesRattachees, 1); assertEqual(c.textesEcrits, 1);
      click(byId('ih-write-open'));
      assertEqual(modal().querySelector('[data-ih-recap="projetsLies"]'), null, 'pas de tuile « projet complété » : rien à lister');
      assertEqual(numberOf(modal().querySelector('[data-ih-recap="instances"]')), 1);
      assertEqual(numberOf(modal().querySelector('[data-ih-recap="textes"]')), 1);
      click(byId('ih-write-cancel') || modal().querySelector('[data-ih-write-cancel]'));
      checkEveryTile('instance + textes');
    });

    it('tuile = tableau sur le jeu principal (projet créé, projet complété, lignes OPE, montants, bailleurs…)', async function () {
      await setupDefault();
      checkEveryTile('jeu principal');
    });

    it('un projet complété sur plusieurs champs est UNE ligne, son nom une seule fois, ses champs dessous', function () {
      const ctxFor = () => L().buildContext({ projets: [{ id: 20, Acronyme: 'PX', Projet: 'Projet X', Programme: 1, Ligne_OPE: ['L', 3] }], lignes: [{ id: 3, N_OPE: 'OPE-X' }], programmes: PROGRAMMES, structures: STRUCTURES });
      const plan = { phase0: [], phase1: [], phase2: [
        { table: 'Projets', kind: 'update', id: 20, fields: { Acronyme: 'PX2', Programme: 2, Statut_operationnel_projet: 'Terminé' }, before: { Acronyme: 'PX', Programme: 1, Statut_operationnel_projet: 'En cours' }, entry: null },
        { table: 'Projets', kind: 'update', id: 20, fields: { Description_UB_Invest: 'Décrit', Commentaire_financement_UB_Invest: 'Solde' }, before: { Description_UB_Invest: '', Commentaire_financement_UB_Invest: '' }, entry: null }
      ] };
      const recap = R().build({ ctx: ctxFor(), rows: [], renames: [], plan });
      assertEqual(recap.sections.projetsLies.total, 1, 'trois champs d\'un même projet : une ligne');
      assertEqual(recap.sections.projetsLies.rows[0].rest.length, 2, 'les deux autres champs sont dessous');
      assertDeepEqual(linesOf(recap.sections.projetsLies.rows[0]).map(line => line[1]), ['Acronyme', 'Programme', 'Statut']);
      assertEqual(recap.sections.textes.total, 1, 'description + commentaire du même projet : une ligne');
      assertEqual(linesOf(recap.sections.textes.rows[0]).length, 2);
    });

    it('une tuile n\'est allumée que si son tableau est sous les yeux : le volet replié à la main ne laisse aucune tuile « cochée » (et le rouvrir la rallume)', async function () {
      await setupDefault();
      click(byId('ih-write-open'));
      click(modal().querySelector('[data-ih-recap="projetsLies"]'));
      assertDeepEqual(lit(), ['projetsLies']);
      closeDetail();
      assertDeepEqual(lit(), [], 'volet replié : plus rien d\'allumé alors que le tableau n\'est plus affiché');
      openDetail();
      assertDeepEqual(lit(), ['projetsLies'], 'volet rouvert sur le même tableau : la tuile se rallume');
      closeDetail();
      click(modal().querySelector('[data-ih-recap="projetsLies"]'));
      assertTrue(detail().open, 'un clic sur la tuile rouvre le volet');
      assertTrue(!!detail().querySelector('[data-ih-rc="projetsLies"]'), 'et montre SON tableau (il ne bascule pas vers le récap par projet : le clic « décochait » une tuile déjà décochée)');
      assertDeepEqual(lit(), ['projetsLies']);
    });

    it('un tableau choisi qui n\'a plus de ligne ne s\'affiche pas vide : le récap par projet prend la place, aucune tuile n\'est allumée', async function () {
      await setupInstanceEtTextes();
      click(byId('ih-write-open'));
      P().state.recapKey = 'projetsLies'; P().state.openBoxes.add('write-detail'); P().render();
      assertTrue(!!detail().querySelector('[data-ih-rc="projets"]'), 'tableau vide : on montre le récap par projet');
      assertEqual(detail().querySelector('[data-ih-rc="projetsLies"]'), null);
      assertDeepEqual(lit(), []);
    });

    it('le texte du récap par projet ne parle plus de « vert » : ajout et modification sont bleus', async function () {
      await setupDefault();
      click(byId('ih-write-open'));
      const intro = norm(detail().querySelector('[data-ih-rc="projets"] .ih-rc-intro').textContent);
      assertFalse(/vert/i.test(intro), intro);
      assertIncludes(intro, 'bleu');
    });
  });
})();
