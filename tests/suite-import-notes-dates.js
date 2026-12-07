/**
 * Non-regression suite : les dates qui ne collent pas laissent une note dans le commentaire de la ligne OPE — 01/12/2026.
 *
 * Antoine : « quand j'ai des changements sur les dates qui ne matchent pas, peu importe le choix que je fais (garder Grist ou garder l'import), est-il possible d'avoir un commentaire
 * qui s'ajoute dans la colonne commentaire Ligne OPE et qui indique le choix fait et les deux valeurs ? (attention : si déjà des éléments dans la colonne, tu rajoutes après, tu n'effaces pas) »
 *
 *  - une phrase par date qui diffère (début, fin) : « Début : Grist 01/06/2023, import 01/01/2024 → Grist gardé. » (ou « import repris », ou « saisi : … ») ;
 *  - ajoutée à la suite du commentaire de la ligne OPE de plus petit rang (colonne de Projets) ; ce qui y est déjà n'est jamais effacé ;
 *  - une seule fois : une phrase déjà dans le commentaire n'est pas redite (un second import identique n'écrit rien) ;
 *  - rien pour un projet créé, une date vide dans Grist, des dates identiques, ou un projet pas encore décidé.
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const NOW = Date.UTC(2026, 11, 1);
  const STRUCTURES = [{ id: 1, Acronyme: 'DR', Nom_Complet: 'Délégation régionale' }];
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }];
  const exportLine = (extra = {}) => Object.assign({
    id: 1, Lot: '2026-11-30T09:00:00Z', Programme: 'FARE', Projet: 'Projet A', Financeur: 'InnovationS', N_OPE: 'OPE-A', Ligne_budgetaire: 'CRB / SO', Date_debut: UTC(2024, 1, 1),
    Date_fin: UTC(2027, 12, 31), Structure: 'DR', Montant_attribue: 1000
  }, extra);
  const projet = (extra = {}) => Object.assign({ id: 10, Acronyme: 'PA', Projet: 'Projet A', Programme: 1, Ligne_OPE: ['L', 1], Date_debut_Projet: UTC(2023, 6, 1), Date_de_fin_Projet: UTC(2027, 12, 31), Statut_operationnel_projet: 'en cours' }, extra);
  const ligne = (extra = {}) => Object.assign({ id: 1, N_OPE: 'OPE-A', installe_chez: 1 }, extra);

  function build({ journal = [exportLine()], projets = [projet()], lignes = [ligne()], edits = new Map(), decisions = new Map() } = {}) {
    const rows = journal.map((row, i) => Object.assign({}, row, { id: i + 1 }));
    const lines = L().latestVersions(rows).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
    const ctx = L().buildContext({ projets, lignes, programmes: PROGRAMMES, structures: STRUCTURES });
    const matches = new Map(grouped.entries.map(entry => [entry.key, L().matchEntry(entry, ctx)]));
    const table = L().buildTable({ entries: grouped.entries, matches, decisions, edits, ctx, now: NOW });
    return { table, row: table.rows[0], ctx };
  }
  const projetUpdate = table => table.plan.phase2.filter(op => op.table === 'Projets' && op.kind === 'update')[0];
  const START_NOTE = 'Début : Grist 01/06/2023, import 01/01/2024 → Grist gardé.';
  // Depuis le 01/12/2026 (Antoine : « si orange quelque part → à régler »), un écart de date non tranché garde le projet « à régler » : rien n'est écrit, ni la date ni la note.
  // La note ne part donc qu'une fois le choix fait ; ces helpers font le choix « garder Grist » (la date de Grist, saisie à la main).
  const keepStart = key => new Map([[key + '|start', '2023-06-01']]);
  const keepBoth = key => new Map([[key + '|start', '2023-06-01'], [key + '|end', '2027-06-30']]);

  describe('Import — dates qui ne collent pas : une note dans le commentaire de la ligne OPE', function () {
    it('écart de date non tranché : le projet est « à régler », rien n\'est écrit (ni la date, ni la note)', function () {
      const { table, row } = build();
      assertEqual(row.cells.start.state, 'conf'); assertEqual(row.anomalies, 1, 'la case orange est à régler');
      assertEqual(table.todo, 1); assertEqual(projetUpdate(table), undefined, 'un projet à régler n\'est pas écrit');
      assertEqual(row.lines[0].comment.note, '[01/12/2026] Import UB Invest, dates différentes de Grist. ' + START_NOTE, 'la note qui serait écrite reste visible');
    });

    it('Grist gardé (choisi) : la note dit les deux dates et le choix, la ligne OPE reçoit le commentaire, la date de Grist n\'est pas touchée', function () {
      const { table, row } = build({ edits: keepStart(build().row.key) });
      assertEqual(row.cells.start.state, 'same'); assertEqual(row.anomalies, 0);
      const comment = row.lines[0].comment;
      assertEqual(comment.note, '[01/12/2026] Import UB Invest, dates différentes de Grist. ' + START_NOTE);
      assertEqual(comment.final, comment.note, 'colonne vide : la note est tout le commentaire');
      assertTrue(comment.write); assertEqual(row.state, 'mod', 'une note à écrire : le projet est une modification');
      const op = projetUpdate(table);
      assertDeepEqual(Object.keys(op.fields), ['Commentaire_ligne_OPE'], 'seul le commentaire est écrit : Grist garde sa date');
      assertEqual(op.fields.Commentaire_ligne_OPE, comment.note);
      assertDeepEqual(op.before, { Commentaire_ligne_OPE: '' }, 'avant : vide (annulation du lot)');
      assertEqual(row.dateNote.column, 'Commentaire_ligne_OPE');
    });

    it('un commentaire déjà là n\'est jamais effacé : la note s\'ajoute après, sur une nouvelle ligne', function () {
      const projets = [projet({ Commentaire_ligne_OPE: 'Ligne vue avec la DR.' })];
      const { table, row } = build({ projets, edits: keepStart(build({ projets }).row.key) });
      const op = projetUpdate(table);
      assertTrue(op.fields.Commentaire_ligne_OPE.startsWith('Ligne vue avec la DR.\n[01/12/2026] Import UB Invest'), 'le texte de Grist reste, la note vient après');
      assertIncludes(op.fields.Commentaire_ligne_OPE, START_NOTE);
      assertEqual(op.before.Commentaire_ligne_OPE, 'Ligne vue avec la DR.', 'l\'ancien texte est gardé pour annuler');
      assertEqual(row.lines[0].comment.g, 'Ligne vue avec la DR.');
    });

    it('« garder l\'import » : la date est écrite ET la note dit « import repris » ; « garder Grist » choisi à la main : « Grist gardé »', function () {
      const first = build().row.key;
      const taken = build({ edits: new Map([[first + '|start', '2024-01-01']]) });
      assertEqual(taken.row.cells.start.state, 'fill');
      assertIncludes(taken.row.lines[0].comment.note, 'Début : Grist 01/06/2023, import 01/01/2024 → import repris.');
      const op = projetUpdate(taken.table);
      assertDeepEqual(Object.keys(op.fields).sort(), ['Commentaire_ligne_OPE', 'Date_debut_Projet']);
      assertEqual(op.fields.Date_debut_Projet, UTC(2024, 1, 1));
      const kept = build({ edits: new Map([[first + '|start', '2023-06-01']]) });
      assertEqual(kept.row.cells.start.state, 'same');
      assertIncludes(kept.row.lines[0].comment.note, '→ Grist gardé.');
      assertFalse('Date_debut_Projet' in projetUpdate(kept.table).fields, 'Grist gardé : la date n\'est pas écrite');
    });

    it('une date saisie à la main : la note la cite (« saisi : … ») avec les deux autres', function () {
      const first = build().row.key;
      const typed = build({ edits: new Map([[first + '|start', '2022-09-15']]) });
      assertIncludes(typed.row.lines[0].comment.note, 'Début : Grist 01/06/2023, import 01/01/2024 → saisi : 15/09/2022.');
    });

    it('début et fin qui diffèrent : une seule note, une phrase par date', function () {
      // 07/12/2026 : la fin est celle de l'OPE (`Lignes_OPE.Date_fin_OPE` de Grist, face à la fin d'UB Invest), plus la fin opérationnelle du projet ; UB Invest fait foi, donc « import repris ».
      const lignes = [ligne({ Date_fin_OPE: UTC(2027, 6, 30) })];
      const { row } = build({ lignes, edits: keepBoth(build({ lignes }).row.key) });
      const note = row.lines[0].comment.note;
      assertIncludes(note, START_NOTE);
      assertIncludes(note, 'Fin de l\'OPE : Grist 30/06/2027, import 31/12/2027 → import repris.');
      assertEqual(note.split('[01/12/2026]').length, 2, 'un seul horodatage');
    });

    it('une seule fois : la phrase déjà dans le commentaire n\'est pas redite, le projet redevient « inchangé » ; une nouvelle date qui diffère s\'ajoute', function () {
      const already = projet({ Commentaire_ligne_OPE: '[28/11/2026] Import UB Invest, dates différentes de Grist. ' + START_NOTE });
      const same = build({ projets: [already] });
      assertEqual(same.row.lines[0].comment.note, ''); assertFalse(same.row.lines[0].comment.write);
      assertEqual(same.row.state, 'same', 'second import identique : rien à écrire');
      const more = build({ projets: [already], lignes: [ligne({ Date_fin_OPE: UTC(2027, 6, 30) })] });
      assertIncludes(more.row.lines[0].comment.note, 'Fin de l\'OPE : Grist 30/06/2027');
      assertFalse(more.row.lines[0].comment.note.includes('Début :'), 'le début est déjà noté');
      assertTrue(more.row.lines[0].comment.final.startsWith('[28/11/2026]'), 'et l\'ancienne note reste');
    });

    it('rien à noter : dates identiques, date vide dans Grist (simple remplissage), projet créé, projet pas encore décidé', function () {
      assertEqual(build({ projets: [projet({ Date_debut_Projet: UTC(2024, 1, 1) })] }).row.dateNote, null);
      const empty = build({ projets: [projet({ Date_debut_Projet: null })] });
      assertEqual(empty.row.cells.start.state, 'fill'); assertEqual(empty.row.dateNote, null);
      const created = build({ projets: [], lignes: [] });
      assertEqual(created.row.state, 'add'); assertEqual(created.row.dateNote, null);
      const pending = build({ projets: [projet({ Projet: 'Projet A bis', Acronyme: 'PAB', Ligne_OPE: ['L'] }), projet({ id: 11, Projet: 'Projet A ter', Acronyme: 'PAT', Ligne_OPE: ['L'] })], lignes: [], journal: [exportLine({ N_OPE: 'OPE-Z' })] });
      assertEqual(pending.row.state, 'tbd'); assertEqual(pending.row.dateNote, null);
    });

    it('plusieurs OPE : la note va dans le commentaire de la ligne OPE de plus petit rang (OPE 1), pas dans une autre', function () {
      const projets = [projet({ Ligne_OPE: ['L', 1], Ligne_OPE_2: ['L', 2] })];
      const lignes = [ligne(), ligne({ id: 2, N_OPE: 'OPE-B' })];
      const journal = [exportLine(), exportLine({ N_OPE: 'OPE-B', Financeur: 'IDEX' })];
      const { table, row } = build({ journal, projets, lignes, edits: keepStart(build({ journal, projets, lignes }).row.key) });
      assertDeepEqual(row.lines.map(l => [l.ope, l.rank, l.comment.note !== '']), [['OPE-A', 1, true], ['OPE-B', 2, false]]);
      assertDeepEqual(Object.keys(projetUpdate(table).fields), ['Commentaire_ligne_OPE']);
    });

    it('un commentaire tapé dans le panneau et une note : le texte tapé d\'abord, la note ensuite ; vidé, la note reste seule', function () {
      const id = build().row.lines[0].comment.id;
      const typed = build({ edits: new Map([[id, 'Vu en CTO.']]) });
      const comment = typed.row.lines[0].comment;
      assertEqual(comment.edit, 'Vu en CTO.');
      assertTrue(comment.final.startsWith('Vu en CTO.\n[01/12/2026]'));
      const cleared = build({ projets: [projet({ Commentaire_ligne_OPE: 'Ancien' })], edits: new Map([[id, '']]) });
      assertEqual(cleared.row.lines[0].comment.final, cleared.row.lines[0].comment.note);
    });
  });

  describe('Import — dates qui ne collent pas : ce que montre la page', function () {
    const byId = id => document.getElementById(id);
    const columnar = rows => { const keys = Array.from(new Set(rows.flatMap(r => Object.keys(r)).filter(k => k !== 'id'))); const out = { id: rows.map(r => r.id) }; keys.forEach(k => { out[k] = rows.map(r => (r[k] === undefined ? null : r[k])); }); return out; };
    async function open(commentaire) {
      window.__mockSetTable('Import_Financements', columnar([Object.assign({ id: 1 }, exportLine())]));
      window.__mockSetTable('Projets', columnar([projet(commentaire ? { Commentaire_ligne_OPE: commentaire } : {})]));
      window.__mockSetTable('Lignes_OPE', columnar([ligne()]));
      window.__mockSetTable('Programmes', columnar(PROGRAMMES)); window.__mockSetTable('Structures', columnar(STRUCTURES));
      try { localStorage.removeItem('suiviProjetInnovationS:importBrouillon'); } catch (err) { /* sans copie locale */ }
      window.ImportHistoriquePage.resetState();
      document.getElementById('app-dom').style.display = 'block';
      await window.ImportHistoriquePage.open();
    }
    it('le panneau de la date dit que, quel que soit le choix, il est noté dans le commentaire de la ligne OPE à la suite de l\'existant ; la ligne OPE porte la bulle 💬', async function () {
      await open('Déjà là');
      const P = window.ImportHistoriquePage, row = P.state.table.rows[0];
      assertEqual(row.state, 'mod');
      assertTrue(!!byId('ih-root').querySelector('.ih-cmt'), 'bulle 💬 sur la ligne OPE : un commentaire est à écrire');
      byId('ih-root').querySelector(`[data-ih-cell="${row.cells.start.id}"]`).click();
      const panel = byId('ih-edit');
      assertIncludes(panel.querySelector('.ih-edit-added').textContent, 'Quel que soit ton choix');
      assertIncludes(panel.querySelector('.ih-edit-added').textContent, 'Début : Grist 01/06/2023, import 01/01/2024');
    });
  });
})();
