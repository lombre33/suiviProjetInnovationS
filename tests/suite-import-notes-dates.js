/**
 * Non-regression suite : les dates qui ne collent pas laissent une note dans le commentaire de la ligne OPE — 01/12/2026.
 *
 * Antoine : « quand j'ai des changements sur les dates qui ne matchent pas, peu importe le choix que je fais (garder Grist ou garder l'import), est-il possible d'avoir un commentaire
 * qui s'ajoute dans la colonne commentaire Ligne OPE et qui indique le choix fait et les deux valeurs ? (attention : si déjà des éléments dans la colonne, tu rajoutes après, tu n'effaces pas) »
 *
 *  - une phrase par date qui diffère : depuis le 07/12/2026 seule la fin de l'OPE (le début est la date de l'instance, jamais comparée) : « Fin de l'OPE : Grist 30/06/2027, import 31/12/2027 → import repris. » ;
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
  // 07/12/2026 (Antoine : « date début projet (opérationnel) : on s'en contre-fout, jamais traité par notre widget ; date début : récupérer sur l'instance ») : le début n'est plus un écart à arbitrer, donc
  // plus de note. La seule date que l'import réécrit en écartant celle de Grist est la FIN de l'OPE (UB Invest fait foi) : la note garde la trace de l'ancienne valeur.
  const GRIST_END = UTC(2027, 6, 30);
  const lignesFin = () => [ligne({ Date_fin_OPE: GRIST_END })];
  const END_NOTE = 'Fin de l\'OPE : Grist 30/06/2027, import 31/12/2027 → import repris.';
  const NOTE = '[01/12/2026] Import UB Invest, dates différentes de Grist. ' + END_NOTE;

  describe('Import — dates qui ne collent pas : une note dans le commentaire de la ligne OPE', function () {
    it('une fin d\'OPE qui diffère n\'est pas un écart à régler : le projet n\'est pas « à régler », le commentaire garde les deux dates (la fin d\'UB Invest est écrite sur la ligne OPE avec les montants : suite des dates de fin)', function () {
      const { table, row } = build({ lignes: lignesFin() });
      assertTrue(row.cells.end.info, 'une information, pas un choix'); assertEqual(row.anomalies, 0); assertEqual(table.todo, 0);
      assertEqual(row.dateNote.text, NOTE);
      const comment = row.lines[0].comment;
      assertEqual(comment.note, NOTE); assertEqual(comment.final, NOTE, 'colonne vide : la note est tout le commentaire');
      assertTrue(comment.write); assertEqual(row.state, 'mod', 'une note à écrire : le projet est une modification');
      const op = projetUpdate(table);
      assertDeepEqual(Object.keys(op.fields), ['Commentaire_ligne_OPE'], 'Projets ne reçoit que le commentaire : jamais une date');
      assertEqual(op.fields.Commentaire_ligne_OPE, NOTE);
      assertDeepEqual(op.before, { Commentaire_ligne_OPE: '' }, 'avant : vide (annulation du lot)');
      assertEqual(row.dateNote.column, 'Commentaire_ligne_OPE');
    });

    it('le début n\'est jamais noté : un Date_debut_Projet de Grist qui diffère de l\'export ne produit ni écart, ni note, ni écriture', function () {
      const { table, row } = build({ projets: [projet({ Date_debut_Projet: UTC(2020, 1, 1) })] });
      assertEqual(row.dateNote, null); assertEqual(row.anomalies, 0); assertEqual(row.state, 'same');
      assertEqual(projetUpdate(table), undefined);
    });

    it('un commentaire déjà là n\'est jamais effacé : la note s\'ajoute après, sur une nouvelle ligne', function () {
      const projets = [projet({ Commentaire_ligne_OPE: 'Ligne vue avec la DR.' })];
      const { table, row } = build({ projets, lignes: lignesFin() });
      const op = projetUpdate(table);
      assertTrue(op.fields.Commentaire_ligne_OPE.startsWith('Ligne vue avec la DR.\n[01/12/2026] Import UB Invest'), 'le texte de Grist reste, la note vient après');
      assertIncludes(op.fields.Commentaire_ligne_OPE, END_NOTE);
      assertEqual(op.before.Commentaire_ligne_OPE, 'Ligne vue avec la DR.', 'l\'ancien texte est gardé pour annuler');
      assertEqual(row.lines[0].comment.g, 'Ligne vue avec la DR.');
    });

    it('une seule fois : la phrase déjà dans le commentaire n\'est pas redite, le projet redevient « inchangé » ; une fin qui change encore s\'ajoute', function () {
      const already = projet({ Commentaire_ligne_OPE: '[28/11/2026] Import UB Invest, dates différentes de Grist. ' + END_NOTE });
      const same = build({ projets: [already], lignes: lignesFin() });
      assertEqual(same.row.lines[0].comment.note, ''); assertFalse(same.row.lines[0].comment.write);
      const more = build({ projets: [already], lignes: [ligne({ Date_fin_OPE: UTC(2027, 8, 15) })] });
      assertIncludes(more.row.lines[0].comment.note, 'Fin de l\'OPE : Grist 15/08/2027, import 31/12/2027 → import repris.');
      assertFalse(more.row.lines[0].comment.note.includes('30/06/2027'), 'l\'ancienne phrase n\'est pas redite');
      assertTrue(more.row.lines[0].comment.final.startsWith('[28/11/2026]'), 'et l\'ancienne note reste');
    });

    it('rien à noter : fins identiques, fin vide dans Grist (premier import), projet créé, projet pas encore décidé', function () {
      assertEqual(build({ lignes: [ligne({ Date_fin_OPE: UTC(2027, 12, 31) })] }).row.dateNote, null);
      const empty = build();
      assertEqual(empty.row.cells.end.g, null); assertEqual(empty.row.dateNote, null);
      const created = build({ projets: [], lignes: [] });
      assertEqual(created.row.state, 'add'); assertEqual(created.row.dateNote, null);
      const pending = build({ projets: [projet({ Projet: 'Projet A bis', Acronyme: 'PAB', Ligne_OPE: ['L'] }), projet({ id: 11, Projet: 'Projet A ter', Acronyme: 'PAT', Ligne_OPE: ['L'] })], lignes: [], journal: [exportLine({ N_OPE: 'OPE-Z' })] });
      assertEqual(pending.row.state, 'tbd'); assertEqual(pending.row.dateNote, null);
    });

    it('plusieurs OPE : la note va dans le commentaire de la ligne OPE de plus petit rang (OPE 1), pas dans une autre', function () {
      const projets = [projet({ Ligne_OPE: ['L', 1], Ligne_OPE_2: ['L', 2] })];
      const lignes = [ligne({ Date_fin_OPE: GRIST_END }), ligne({ id: 2, N_OPE: 'OPE-B', Date_fin_OPE: GRIST_END })];
      const journal = [exportLine(), exportLine({ N_OPE: 'OPE-B', Financeur: 'IDEX' })];
      const { table, row } = build({ journal, projets, lignes });
      assertDeepEqual(row.lines.map(l => [l.ope, l.rank, l.comment.note !== '']), [['OPE-A', 1, true], ['OPE-B', 2, false]]);
      assertDeepEqual(Object.keys(projetUpdate(table).fields), ['Commentaire_ligne_OPE']);
    });

    it('un commentaire tapé dans le panneau et une note : le texte tapé d\'abord, la note ensuite ; vidé, la note reste seule', function () {
      const id = build({ lignes: lignesFin() }).row.lines[0].comment.id;
      const typed = build({ lignes: lignesFin(), edits: new Map([[id, 'Vu en CTO.']]) });
      const comment = typed.row.lines[0].comment;
      assertEqual(comment.edit, 'Vu en CTO.');
      assertTrue(comment.final.startsWith('Vu en CTO.\n[01/12/2026]'));
      const cleared = build({ projets: [projet({ Commentaire_ligne_OPE: 'Ancien' })], lignes: lignesFin(), edits: new Map([[id, '']]) });
      assertEqual(cleared.row.lines[0].comment.final, cleared.row.lines[0].comment.note);
    });
  });

  describe('Import — dates qui ne collent pas : ce que montre la page', function () {
    const byId = id => document.getElementById(id);
    const columnar = rows => { const keys = Array.from(new Set(rows.flatMap(r => Object.keys(r)).filter(k => k !== 'id'))); const out = { id: rows.map(r => r.id) }; keys.forEach(k => { out[k] = rows.map(r => (r[k] === undefined ? null : r[k])); }); return out; };
    async function open(commentaire) {
      window.__mockSetTable('Import_Financements', columnar([Object.assign({ id: 1 }, exportLine())]));
      window.__mockSetTable('Projets', columnar([projet(commentaire ? { Commentaire_ligne_OPE: commentaire } : {})]));
      window.__mockSetTable('Lignes_OPE', columnar(lignesFin()));
      window.__mockSetTable('Programmes', columnar(PROGRAMMES)); window.__mockSetTable('Structures', columnar(STRUCTURES));
      try { localStorage.removeItem('suiviProjetInnovationS:importBrouillon'); } catch (err) { /* sans copie locale */ }
      window.ImportHistoriquePage.resetState();
      document.getElementById('app-dom').style.display = 'block';
      await window.ImportHistoriquePage.open();
    }
    it('la fin d\'OPE qui diffère n\'ouvre aucune fenêtre (rien à choisir) ; la ligne OPE porte la bulle 💬 : un commentaire est à écrire à la suite de l\'existant', async function () {
      await open('Déjà là');
      const P = window.ImportHistoriquePage, row = P.state.table.rows[0];
      assertEqual(row.state, 'mod');
      assertTrue(!!byId('ih-root').querySelector('.ih-cmt'), 'bulle 💬 sur la ligne OPE : un commentaire est à écrire');
      assertEqual(byId('ih-root').querySelector(`[data-ih-cell="${row.cells.end.id}"]`), null, 'la fin de l\'OPE n\'est pas une case à régler');
      assertEqual(byId('ih-root').querySelector(`[data-ih-cell="${row.cells.start.id}"]`), null, 'le début (instance) non plus');
      assertIncludes(row.dateNote.text, END_NOTE);
    });
  });
})();
