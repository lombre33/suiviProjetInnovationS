/**
 * Non-regression suite : les dates de début et de fin dans l'import UB Invest — 07/12/2026.
 *
 * Antoine : « Il y a 3 dates de début, il faut harmoniser et clarifier à chaque fois, en haut de la colonne, de laquelle on parle : 1) la date de l'instance qui a validé le projet (début par défaut),
 * 2) Date_debut_Projet (stockée, en info), 3) la date de création de l'OPE dans UB Invest. » Et pour la fin : « 1) Date_de_fin_Projet : la fin opérationnelle, on s'en fiche, on ne la prend pas en
 * compte ; 2) la fin de l'OPE, via UB Invest ; 3) Date_limite_financement : normalement la fin de l'OPE, pas toujours (renouvellement), saisie dans la fiche projet. Il faut garder les deux, parfois
 * pouvoir les afficher, et savoir de quelle date on parle. L'import ne doit toucher QUE la fin d'OPE. »
 *
 *  - jamais écrites : `Projets.Date_de_fin_Projet` et `Projets.Date_limite_financement`, quel que soit le projet (créé ou de Grist), l'état des dates (vides, différentes) ou le choix fait ;
 *  - la colonne « Fin de l'OPE » met la fin d'UB Invest en face de `Lignes_OPE.Date_fin_OPE` de Grist : une information, plus une case à arbitrer ; la date limite de la fiche reste visible
 *    (colonne facultative et info-bulle), jamais modifiée ;
 *  - la fin de l'OPE, elle, est toujours écrite sur la ligne OPE ;
 *  - chaque en-tête et chaque libellé dit de quelle date il parle.
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const P = () => window.ImportHistoriquePage;
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const NOW = Date.UTC(2026, 11, 7);
  const byId = id => document.getElementById(id);
  const norm = text => String(text).replace(/\s+/g, ' ').trim();
  const NEVER = ['Date_de_fin_Projet', 'Date_limite_financement'];
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }];
  const STRUCTURES = [{ id: 1, Acronyme: 'DR', Nom_Complet: 'Délégation régionale' }];

  const exportLine = (extra = {}) => Object.assign({
    id: 1, Lot: '2026-12-07T09:00:00Z', Programme: 'FARE', Projet: 'Projet A', Financeur: 'InnovationS', N_OPE: 'OPE-A', Ligne_budgetaire: 'CRB / SO', Date_debut: UTC(2024, 1, 1),
    Date_fin: UTC(2028, 12, 31), Structure: 'DR', Montant_attribue: 1000
  }, extra);
  // Le projet de Grist porte une fin opérationnelle et une date limite de financement qui diffèrent de la fin de l'OPE d'UB Invest (renouvellement) : l'import n'y touche pas.
  const projet = (extra = {}) => Object.assign({ id: 10, Acronyme: 'PA', Projet: 'Projet A', Programme: 1, Ligne_OPE: ['L', 1], Date_debut_Projet: UTC(2023, 6, 1), Date_de_fin_Projet: UTC(2026, 3, 31),
    Date_limite_financement: UTC(2029, 6, 30), Statut_operationnel_projet: 'en cours' }, extra);
  const ligne = (extra = {}) => Object.assign({ id: 1, N_OPE: 'OPE-A', installe_chez: 1, Date_fin_OPE: UTC(2027, 12, 31) }, extra);

  // Le début diffère (Grist 01/06/2023, OPE créée 01/01/2024) : tant qu'il n'est pas tranché, le projet est « À régler » et rien n'est écrit. Par défaut on garde Grist.
  const KEEP_START = key => new Map([[key + '|start', '2023-06-01']]);
  const table0 = (grouped, matches, ctx) => L().buildTable({ entries: grouped.entries, matches, decisions: new Map(), edits: new Map(), ctx, now: NOW }).rows[0].key;
  function build({ journal = [exportLine()], projets = [projet()], lignes = [ligne()], edits, decisions = new Map() } = {}) {
    const rows = journal.map((row, i) => Object.assign({}, row, { id: i + 1 }));
    const lines = L().latestVersions(rows).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
    const ctx = L().buildContext({ projets, lignes, programmes: PROGRAMMES, structures: STRUCTURES, withAmounts: true });
    const matches = new Map(grouped.entries.map(entry => [entry.key, L().matchEntry(entry, ctx)]));
    const settle = edits || KEEP_START(table0(grouped, matches, ctx));
    const table = L().buildTable({ entries: grouped.entries, matches, decisions, edits: settle, ctx, now: NOW });
    return { table, row: table.rows[0], ctx };
  }
  const allOps = table => [].concat(table.plan.phase0 || [], table.plan.phase1 || [], table.plan.phase2 || []);
  const neverWritten = table => allOps(table).filter(op => op.table === 'Projets').flatMap(op => NEVER.filter(col => col in (op.fields || {}) || col in (op.before || {})));
  // Toutes les façons de régler les dates du projet : rien, garder Grist, prendre l'export, saisir à la main.
  const scenarios = key => ({
    'début : Grist gardé': new Map([[key + '|start', '2023-06-01']]),
    'début : OPE créée prise': new Map([[key + '|start', '2024-01-01']]),
    'début saisi à la main': new Map([[key + '|start', '2022-09-15'], [key + '|acr', 'PA2']])
  });
  const opesLigne = table => allOps(table).filter(op => op.table === 'Lignes_OPE');

  describe('Import — dates de fin : l\'import ne touche que la fin de l\'OPE', function () {
    it('un projet de Grist : ni Date_de_fin_Projet ni Date_limite_financement ne sont écrites, quel que soit le choix sur les dates', function () {
      const key = build({ edits: new Map() }).row.key;
      Object.entries(scenarios(key)).forEach(([name, edits]) => {
        const { table } = build({ edits });
        assertTrue(allOps(table).length > 0, name + ' : le plan n\'est pas vide (sinon le test ne prouverait rien)');
        assertDeepEqual(neverWritten(table), [], name);
      });
    });

    it('un projet de Grist dont les deux dates sont vides : elles restent vides (l\'import ne les « complète » pas)', function () {
      const empty = { Date_de_fin_Projet: null, Date_limite_financement: null };
      const key = build({ projets: [projet(empty)], edits: new Map() }).row.key;
      Object.entries(scenarios(key)).forEach(([name, edits]) => {
        const { table } = build({ projets: [projet(empty)], edits });
        assertTrue(allOps(table).length > 0, name + ' : le plan n\'est pas vide');
        assertDeepEqual(neverWritten(table), [], name);
      });
    });

    it('un projet créé par l\'import : ni fin opérationnelle ni date limite de financement (même quand l\'export donne une fin)', function () {
      const { table, row } = build({ projets: [], lignes: [] });
      assertEqual(row.state, 'add');
      const created = table.plan.phase2.find(op => op.table === 'Projets' && op.kind === 'add');
      assertTrue(!!created, 'le projet est bien créé');
      assertTrue('Date_debut_Projet' in created.fields, 'le début, lui, est écrit comme avant');
      assertDeepEqual(neverWritten(table), []);
    });

    it('le filet de sécurité : même poussées par un autre chemin, ces deux dates sont retirées de toute écriture sur Projets (et seulement elles)', function () {
      const ctx = L().buildContext({ projets: [projet()], lignes: [ligne()], programmes: PROGRAMMES, structures: STRUCTURES, withAmounts: true });
      assertDeepEqual(L().NEVER_WRITTEN.Projets, NEVER);
      const out = L().writable(ctx, 'Projets', { Date_de_fin_Projet: 1, Date_limite_financement: 2, Date_debut_Projet: 3 });
      assertDeepEqual(Object.keys(out), ['Date_debut_Projet'], 'seul le début passe');
    });

    it('la fin de l\'OPE, elle, est toujours écrite sur la ligne OPE (la plus tardive des lignes de financement d\'UB Invest)', function () {
      const { table } = build();
      const update = table.plan.phase1.find(op => op.table === 'Lignes_OPE' && op.kind === 'update' && op.id === 1);
      assertTrue(!!update, 'la fin de l\'export (31/12/2028) diffère de celle de Grist (31/12/2027)');
      assertEqual(update.fields.Date_fin_OPE, UTC(2028, 12, 31)); assertEqual(update.before.Date_fin_OPE, UTC(2027, 12, 31), 'l\'ancienne fin est gardée pour annuler');
    });

    it('la case « Fin de l\'OPE » : la fin d\'UB Invest en face de celle de Grist, la date limite à voir ; une information, jamais un écart à régler', function () {
      const { row } = build();
      const end = row.cells.end;
      assertEqual(end.kind, 'end'); assertTrue(end.info, 'une information');
      assertEqual(end.e, '2028-12-31', 'fin de l\'OPE dans UB Invest'); assertEqual(end.g, '2027-12-31', 'fin de l\'OPE dans Grist (Lignes_OPE.Date_fin_OPE), pas la fin opérationnelle du projet (31/03/2026)');
      assertEqual(end.v, '2028-12-31'); assertEqual(end.state, 'same'); assertTrue(end.differs);
      assertEqual(end.limit, '2029-06-30', 'la date limite de financement de la fiche projet, à part');
      assertEqual(build({ edits: new Map() }).row.anomalies, 1, 'seule la date de début (orange) reste à régler : la fin de l\'OPE ne bloque rien'); assertEqual(row.anomalies, 0, 'début tranché : plus rien à régler');
    });

    it('plusieurs OPE : la fin de Grist est la plus tardive de leurs fins ; sans fin d\'OPE dans Grist, rien n\'est comparé', function () {
      const two = build({ projets: [projet({ Ligne_OPE: ['L', 1, 2] })], lignes: [ligne(), ligne({ id: 2, N_OPE: 'OPE-B', Date_fin_OPE: UTC(2028, 6, 30) })] });
      assertEqual(two.row.cells.end.g, '2028-06-30');
      const none = build({ lignes: [ligne({ Date_fin_OPE: null })] });
      assertEqual(none.row.cells.end.g, null); assertEqual(none.row.cells.end.differs, false); assertEqual(none.row.cells.end.v, '2028-12-31');
    });

    it('une date limite de financement différente de la fin de l\'OPE n\'est pas un écart : renouvellement normal', function () {
      const { row } = build({ lignes: [ligne({ Date_fin_OPE: UTC(2028, 12, 31) })] });
      assertEqual(row.cells.end.differs, false, 'même fin d\'OPE des deux côtés');
      assertEqual(row.cells.end.limit, '2029-06-30', 'la date limite (30/06/2029) diffère de la fin de l\'OPE, c\'est normal : elle est seulement montrée');
    });
  });

  describe('Import — dates : chaque en-tête dit de quelle date il parle', function () {
    const columnar = rows => {
      const keys = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(k => k !== 'id')));
      const out = { id: rows.map(row => row.id) };
      keys.forEach(k => { out[k] = rows.map(row => (row[k] === undefined ? null : row[k])); });
      return out;
    };
    async function setup(stored) {
      window.__mockSetTable('Import_Financements', columnar([Object.assign({}, exportLine(), { id: 1 })]));
      window.__mockSetTable('Projets', columnar([projet()]));
      window.__mockSetTable('Lignes_OPE', columnar([ligne()]));
      window.__mockSetTable('Programmes', columnar(PROGRAMMES)); window.__mockSetTable('Structures', columnar(STRUCTURES));
      try { localStorage.removeItem('suiviProjetInnovationS:importColonnes'); } catch (err) { /* sans copie locale */ }
      if (stored) { try { localStorage.setItem('suiviProjetInnovationS:importColonnes', JSON.stringify(stored)); } catch (err) { /* sans copie locale */ } }
      P().resetState({ keepColumns: !!stored });
      await P().open();
    }
    const head = text => Array.from(document.querySelectorAll('.ih-t th')).find(th => th.textContent.trim() === text);

    it('« Début projet » et « Fin de l\'OPE » : le titre dit la date, l\'info-bulle dit laquelle est la date par défaut et qu\'aucune autre n\'est écrite', async function () {
      await setup();
      assertTrue(!!head('Début projet'), 'ni « Début » seul');
      assertTrue(!!head('Fin de l\'OPE'), 'ni « Fin » seul');
      assertEqual(head('Début'), undefined); assertEqual(head('Fin'), undefined);
      assertIncludes(head('Début projet').title, 'instance rattachée'); assertIncludes(head('Début projet').title, 'création de l\'OPE');
      assertIncludes(head('Fin de l\'OPE').title, 'date limite de financement'); assertIncludes(head('Fin de l\'OPE').title, 'n\'est jamais modifiée');
    });

    it('la case de fin n\'est pas cliquable (rien à arbitrer), son info-bulle nomme les trois dates ; « OPE créée » nomme la date d\'UB Invest en face du début', async function () {
      await setup();
      assertEqual(document.querySelector('[data-ih-cell$="|end"]'), null);
      const cell = document.querySelector('td.c-info');
      assertTrue(!!cell, 'la case de fin existe, en lecture');
      assertIncludes(cell.title, 'Fin de l\'OPE (UB Invest) : 31/12/2028');
      assertIncludes(cell.title, 'Fin de l\'OPE dans Grist : 31/12/2027');
      assertIncludes(cell.title, 'Date limite de financement (fiche projet) : 30/06/2029');
      assertIncludes(norm(cell.textContent), 'avant : 31/12/2027');
      const start = document.querySelector('[data-ih-cell$="|start"]');
      assertIncludes(norm(start.textContent), 'OPE créée : 01/01/2024');
      assertIncludes(start.title, 'Début projet (Grist) : 01/06/2023'); assertIncludes(start.title, 'OPE créée (UB Invest) : 01/01/2024');
    });

    it('colonne facultative « Date limite de financement » : la date de la fiche projet, à côté de la fin de l\'OPE, jamais écrite', async function () {
      await setup(['limit']);
      assertTrue(!!head('Date limite de financement'), 'la colonne est ajoutée');
      const td = document.querySelector('td.ih-xc-limit');
      assertIncludes(norm(td.textContent), '30/06/2029'); assertIncludes(norm(td.textContent), 'fin de l\'OPE 31/12/2028');
      assertFalse(td.classList.contains('is-write'), 'rien n\'est écrit dans cette colonne');
      assertIncludes(td.title, 'l\'import ne la modifie jamais');
    });

    it('la fenêtre de la case de début nomme ses deux dates : « Début projet (Grist) » et « OPE créée (UB Invest) »', async function () {
      await setup();
      document.querySelector('[data-ih-cell$="|start"]').click();
      const facts = Array.from(byId('ih-edit').querySelectorAll('.ih-edit-fact')).map(el => norm(el.textContent));
      assertTrue(facts.some(f => f.startsWith('Début projet (Grist)') && f.includes('01/06/2023')), facts.join(' | '));
      assertTrue(facts.some(f => f.startsWith('OPE créée (UB Invest)') && f.includes('01/01/2024')), facts.join(' | '));
    });
  });
})();
