/**
 * Non-regression suite : le cycle « Écrire » depuis la ligne d'import prêtée au Contrôle de gestion — 07/12/2026 (point 21).
 *
 * Antoine (dossier « Advancing Ebselen / SPARK », seule sa « Description UB Invest » change) :
 *  « J'ai une action ; je clique, je valide, je reviens à "Écrire 1 projet". Erreur silencieuse, aucun feedback. »
 *
 * Ce qui se passait : la barre disait « À jour : rien à écrire pour ce dossier » alors que « Écrire » avait une action pour lui (un projet « inchangé » dont seul un texte ou des montants
 * s'écrivent n'était ni compté « à écrire », ni dit « prêt »), et un texte écrit que Grist n'avait pas gardé revenait « relu : 1 sur 1 à jour ».
 *
 * Règles générales, pour TOUT dossier prêté :
 *  - le bouton, la fenêtre, le pied de page et la barre du dossier comptent les mêmes projets : ceux que « Écrire » touche (`table.toWrite`), pas seulement ceux dont une case change ;
 *  - un dossier que « Écrire » touche n'est jamais dit « à jour » (la barre dit quoi : « Prêt : « Écrire » l'écrit (Description UB Invest) ») ; un dossier que « Écrire » ne touche pas le dit,
 *    et dit ce que « Écrire » écrit d'autre ;
 *  - après « Écrire » il y a TOUJOURS un retour visible dans la ligne : succès (✓, nombre, lot, relu), erreur exacte (✕ et la raison de Grist), ou valeur non gardée (⚠, le projet et ce que
 *    Grist n'a pas gardé) ; la barre et le bouton redisent ensuite l'état réel de Grist (rien de périmé comme « Écrire 1 projet »).
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const P = () => window.ImportHistoriquePage;
  const byId = id => document.getElementById(id);
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));
  const columnar = rows => {
    const keys = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(k => k !== 'id')));
    const out = { id: rows.map(row => row.id) };
    keys.forEach(k => { out[k] = rows.map(row => (row[k] === undefined ? null : row[k])); });
    return out;
  };
  const norm = value => String(value || '').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();
  const LOT = '2026-12-07T09:00:00Z';
  const SPARK = 'Advancing Ebselen / SPARK';
  const exportLine = (id, extra) => Object.assign({
    id, Lot: LOT, Programme: 'FARE', Financeur: 'InnovationS', Financeurs_du_projet: 'InnovationS', Ligne_budgetaire: 'CRB / SO', Date_debut: UTC(2024, 1, 1), Date_fin: UTC(2027, 12, 31),
    Structure: 'LAB1', Montant_attribue: 1000
  }, extra);

  // Deux dossiers. SPARK : seule sa description diffère de Grist (les montants et les dates de sa ligne OPE sont ceux de l'export). « Autre projet » : à jour, ou avec ses montants à écrire (`otherAmounts`).
  async function setup(options) {
    const opts = Object.assign({ sparkText: true, otherAmounts: false }, options || {});
    // Une ligne OPE « à jour » porte aussi le libellé et la ligne budgétaire de l'export (l'import les copie depuis le 15/12/2026, sans interrupteur de test : le code joué ici est celui de la production).
    const info = { Libelle_Operation_IGEO: '', Ligne_Budgetaire_IGEO: 'CRB / SO' };
    const aligned = Object.assign({ Montant_attribue: 1000, Date_ouverture_OPE: UTC(2024, 1, 1) }, info);
    window.__mockSetTable('Import_Financements', columnar([
      exportLine(1, { Projet: SPARK, N_OPE: 'OPE-1', Description_du_projet: 'Nouvelle description UB Invest.' }),
      exportLine(2, { Projet: 'Autre projet', N_OPE: 'OPE-2' })
    ]));
    window.__mockSetTable('Projets', columnar([
      { id: 10, Acronyme: 'SPARK', Projet: SPARK, Programme: 1, Ligne_OPE: ['L', 1], Date_de_fin_Projet: UTC(2027, 12, 31), Statut_operationnel_projet: 'en cours', Description_UB_Invest: opts.sparkText ? 'Ancienne description.' : 'Nouvelle description UB Invest.' },
      { id: 11, Acronyme: 'AUTRE', Projet: 'Autre projet', Programme: 1, Ligne_OPE: ['L', 2], Date_de_fin_Projet: UTC(2027, 12, 31), Statut_operationnel_projet: 'en cours', Description_UB_Invest: '' }
    ]));
    window.__mockSetTable('Lignes_OPE', columnar([
      Object.assign({ id: 1, N_OPE: 'OPE-1', installe_chez: 1, Type_ligne_OPE: 'Projet', Date_fin_OPE: UTC(2027, 12, 31), Structure: 1, Bailleur: ['L', 1] }, aligned),
      Object.assign({ id: 2, N_OPE: 'OPE-2', installe_chez: 1, Type_ligne_OPE: 'Projet', Date_fin_OPE: UTC(2027, 12, 31), Structure: 1, Bailleur: ['L', 1] }, info, opts.otherAmounts ? {} : aligned)
    ]));
    window.__mockSetTable('Programmes', columnar([{ id: 1, Programme: 'FARE' }]));
    window.__mockSetTable('Structures', columnar([{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'LAB1' }]));
    window.__mockSetTable('Grands_Programmes', columnar([{ id: 1, Nom: 'InnovationS' }]));
    window.__mockSetTable('Import_Lots', columnar([]));
    P().resetState();
    await P().open();
  }
  const rowOf = name => P().state.table.rows.find(row => row.entry.name === name);
  let host = null;
  async function embed(name) {
    release();
    host = document.createElement('div'); document.body.appendChild(host);
    assertTrue(await P().embedRow(host, rowOf(name).key, {}), 'la ligne est prêtée à l\'écran qui l\'accueille');
  }
  function release() { if (P() && P().releaseEmbed) P().releaseEmbed(); if (host) host.remove(); host = null; }
  const barNote = () => norm((document.querySelector('.ih-actions-bar .ih-note') || {}).textContent);
  const writeBtn = () => byId('ih-write-open');
  const strip = () => document.querySelector('.ih-embed-result');
  const projectsOf = async () => await CoreGrist.getTable('Projets');
  function writeFromBar() {
    P().state.bilan = null;
    click(writeBtn());
    const box = byId('ih-ack'); box.checked = true; fire(box, 'change');
    click(byId('ih-write'));
    return waitFor(() => P().state.bilan && !P().state.writing && !!strip(), 'le retour de l\'écriture');
  }
  // Grist se comporte autrement le temps d'un test : `change(actions)` renvoie les actions à envoyer, ou lance l'erreur de Grist.
  async function withGrist(change, run) {
    const api = CoreGrist.gristInstance.docApi, original = api.applyUserActions;
    api.applyUserActions = function (actions, ...rest) { return Promise.resolve().then(() => original.call(api, change(actions), ...rest)); };
    try { return await run(); } finally { api.applyUserActions = original; }
  }
  const isTextWrite = action => action[0] === 'UpdateRecord' && action[1] === 'Projets' && action[3] && 'Description_UB_Invest' in action[3];

  describe('Import — cycle « Écrire » depuis la ligne prêtée : le bouton, la fenêtre, le pied de page et la barre disent la même chose', function () {
    it('un dossier « inchangé » dont seule la description s\'écrit est prêt : « Écrire 1 projet », jamais « à jour »', async function () {
      await setup();
      try {
        const t = P().state.table, spark = rowOf(SPARK);
        assertEqual(spark.state, 'same', 'aucune case du tableau ne change');
        assertDeepEqual(spark.writes, ['Description UB Invest'], 'mais « Écrire » écrit sa description');
        assertEqual(t.plan.actionCount, 1);
        assertEqual(t.ready, 0); assertEqual(t.toWrite, 1, 'un projet touché par « Écrire »'); assertEqual(t.pendingSame, 1);
        await embed(SPARK);
        assertEqual(norm(writeBtn().textContent), 'Écrire 1 projet…', 'le bouton compte ce projet');
        assertFalse(writeBtn().disabled, 'et il est actif');
        assertIncludes(barNote(), 'Prêt'); assertIncludes(barNote(), 'Description UB Invest'); assertFalse(barNote().includes('À jour'), 'la barre ne dit pas « à jour » : ' + barNote());
        const tally = norm(document.querySelector('.ih-tally').textContent);
        assertIncludes(tally, '1 à écrire'); assertIncludes(tally, '1 déjà à jour');
        assertEqual(t.todo + t.later + t.toWrite + t.okSame + t.skip, t.projects, 'chaque projet est compté une seule fois');
        click(writeBtn());
        assertIncludes(norm(byId('ih-write-modal').querySelector('.ih-wm-head').textContent), '1 projet prêt · 1 action dans Grist');
        assertIncludes(norm(byId('ih-write-modal').textContent), 'projet avec ses textes UB Invest');
        click(byId('ih-write-modal').querySelector('[data-ih-write-cancel]'));
      } finally { release(); }
    });

    it('un autre dossier, lui à jour, le dit ET dit ce que « Écrire » écrit d\'autre ; sans rien d\'autre à écrire il dit seulement « à jour »', async function () {
      await setup();
      try {
        await embed('Autre projet');
        assertEqual(norm(writeBtn().textContent), 'Écrire 1 projet…');
        assertIncludes(barNote(), 'Rien à écrire pour ce dossier'); assertIncludes(barNote(), '1 autre projet prêt');
        assertFalse(/^À jour/.test(barNote()), 'pas « À jour : rien à écrire » : le bouton écrit un autre projet : ' + barNote());
      } finally { release(); }
      await setup({ sparkText: false });
      try {
        assertEqual(P().state.table.toWrite, 0); assertEqual(P().state.table.plan.actionCount, 0);
        await embed(SPARK);
        assertEqual(barNote(), 'À jour : rien à écrire pour ce dossier.');
        assertEqual(norm(writeBtn().textContent), 'Rien à écrire'); assertTrue(writeBtn().disabled);
        assertIncludes(norm(document.querySelector('.ih-tally').textContent), '2 déjà à jour');
      } finally { release(); }
    });

    it('règle générale : pour chaque ligne du tableau, « Écrire a une action pour elle » ⇔ sa barre dit « Prêt » ; le bouton compte les projets touchés ; chaque projet est compté une fois', async function () {
      await setup({ otherAmounts: true });
      try {
        const t = P().state.table, plan = t.plan;
        const touched = new Set(plan.phase1.concat(plan.phase2).filter(op => op.entry).map(op => op.entry));
        assertEqual(t.toWrite, touched.size, 'toWrite = les projets que le plan touche');
        assertEqual(t.todo + t.later + t.toWrite + t.okSame + t.skip, t.projects);
        for (const row of t.rows) {
          assertEqual(row.writes.length > 0, touched.has(row.key), `${row.entry.name} : writes ⇔ une action dans le plan`);
          await embed(row.entry.name);
          assertEqual(norm(writeBtn().textContent), `Écrire ${t.toWrite} projets…`, `${row.entry.name} : le bouton compte les projets touchés`);
          if (touched.has(row.key)) { assertIncludes(barNote(), 'Prêt'); assertFalse(barNote().includes('À jour'), `${row.entry.name} : ${barNote()}`); }
          else assertFalse(/Prêt :/.test(barNote()), `${row.entry.name} : ${barNote()}`);
        }
        assertDeepEqual(rowOf(SPARK).writes, ['Description UB Invest'], 'les mots de la barre sont ceux du plan');
        assertDeepEqual(rowOf('Autre projet').writes, ['montants'], 'un projet « inchangé » dont seuls les montants s\'écrivent est prêt lui aussi');
      } finally { release(); }
    });
  });

  describe('Import — cycle « Écrire » depuis la ligne prêtée : retour visible et état cohérent', function () {
    it('succès : une ligne ✓ (nombre, heure, lot, relu), la barre passe à « à jour », le bouton à « Rien à écrire », Grist a la description', async function () {
      await setup();
      try {
        await embed(SPARK);
        assertEqual(strip(), null, 'aucun retour tant que rien n\'est écrit');
        await writeFromBar();
        const line = norm(strip().textContent);
        assertFalse(strip().classList.contains('is-error') || strip().classList.contains('is-warn'), 'vert : ' + line);
        assertTrue(/✓ 1 projet écrit dans Grist à \d{2}:\d{2}/.test(line), line);
        assertIncludes(line, 'Lot '); assertIncludes(line, 'relu : 1 sur 1 à jour');
        assertEqual((await projectsOf()).find(p => p.id === 10).Description_UB_Invest, 'Nouvelle description UB Invest.', 'Grist a la description');
        assertEqual(norm(writeBtn().textContent), 'Rien à écrire', 'plus d\'« Écrire 1 projet » périmé'); assertTrue(writeBtn().disabled);
        assertEqual(barNote(), 'À jour : rien à écrire pour ce dossier.');
        assertEqual(P().state.table.toWrite, 0); assertEqual(P().state.table.plan.actionCount, 0);
        assertEqual(P().state.bilan.problems.length, 0);
      } finally { release(); }
    });

    it('Grist refuse : une ligne ✕ avec la raison exacte, rien n\'est changé, la barre et le bouton disent toujours ce qui reste, un nouvel essai passe', async function () {
      await setup();
      try {
        await embed(SPARK);
        const reason = 'colonne Description_UB_Invest non écrivable : c\'est une formule';
        await withGrist(actions => { if (actions.some(isTextWrite)) throw new Error(reason); return actions; }, () => writeFromBar());
        const line = norm(strip().textContent);
        assertTrue(strip().classList.contains('is-error'), 'rouge : ' + line);
        assertEqual(strip().getAttribute('role'), 'alert', 'annoncé comme une alerte');
        assertIncludes(line, '✕'); assertIncludes(line, 'colonne Description_UB_Invest non écrivable', 'la raison exacte de Grist : ' + line);
        assertEqual((await projectsOf()).find(p => p.id === 10).Description_UB_Invest, 'Ancienne description.', 'rien n\'a été écrit');
        assertEqual(norm(writeBtn().textContent), 'Écrire 1 projet…', 'il reste à écrire : le bouton le dit'); assertFalse(writeBtn().disabled, 'et on peut réessayer');
        assertIncludes(barNote(), 'Prêt'); assertIncludes(barNote(), 'Description UB Invest');
        await writeFromBar();
        assertFalse(strip().classList.contains('is-error'), 'le nouvel essai passe : ' + norm(strip().textContent));
        assertIncludes(norm(strip().textContent), '✓ 1 projet écrit');
        assertEqual((await projectsOf()).find(p => p.id === 10).Description_UB_Invest, 'Nouvelle description UB Invest.');
        assertEqual(norm(writeBtn().textContent), 'Rien à écrire');
      } finally { release(); }
    });

    it('Grist accepte mais ne garde pas la valeur : une ligne ⚠ qui nomme le projet et ce qui n\'a pas été gardé, jamais « relu : 1 sur 1 à jour », la barre redit « Prêt »', async function () {
      await setup();
      try {
        await embed(SPARK);
        const keep = actions => actions.map(action => (isTextWrite(action) ? [action[0], action[1], action[2], Object.fromEntries(Object.entries(action[3]).filter(([col]) => col !== 'Description_UB_Invest'))] : action));
        await withGrist(keep, () => writeFromBar());
        const line = norm(strip().textContent);
        assertTrue(strip().classList.contains('is-warn'), 'orange : ' + line);
        assertIncludes(line, '⚠'); assertIncludes(line, 'relu : 0 sur 1 à jour'); assertFalse(line.includes('relu : 1 sur 1'), line);
        assertIncludes(line, SPARK); assertIncludes(line, 'n\'a pas gardé'); assertIncludes(line, 'Description UB Invest');
        assertEqual(P().state.bilan.problems.length, 1); assertEqual(P().state.bilan.problems[0].kind, 'ecrit');
        assertEqual((await projectsOf()).find(p => p.id === 10).Description_UB_Invest, 'Ancienne description.', 'Grist n\'a rien gardé');
        assertEqual(norm(writeBtn().textContent), 'Écrire 1 projet…', 'l\'état réel : il reste à écrire'); assertIncludes(barNote(), 'Prêt');
        await writeFromBar();
        assertFalse(strip().classList.contains('is-warn') || strip().classList.contains('is-error'), 'une fois Grist rétabli, l\'écriture se relit à jour : ' + norm(strip().textContent));
        assertIncludes(norm(strip().textContent), 'relu : 1 sur 1 à jour');
      } finally { release(); }
    });

    it('plusieurs projets écrits d\'un coup (description + montants d\'un autre) : le retour compte tous les projets et la barre revient à « à jour »', async function () {
      await setup({ otherAmounts: true });
      try {
        await embed(SPARK);
        assertEqual(norm(writeBtn().textContent), 'Écrire 2 projets…');
        await writeFromBar();
        const line = norm(strip().textContent);
        assertTrue(/✓ 2 projets écrits dans Grist/.test(line), line); assertIncludes(line, 'relu : 2 sur 2 à jour');
        assertEqual(barNote(), 'À jour : rien à écrire pour ce dossier.'); assertEqual(norm(writeBtn().textContent), 'Rien à écrire');
        assertEqual(P().state.table.toWrite, 0);
      } finally { release(); }
    });
  });

  describe('Import — bilan : un projet écrit n\'est « à jour » que s\'il n\'y a plus rien à lui écrire', function () {
    it('buildBilan : une description écrite que la relecture propose encore est « à vérifier » avec sa cause ; relue à l\'identique, elle est « à jour »', async function () {
      await setup();
      const before = P().state.table, plan = before.plan, result = { lot: 'LOT-X', ajouts: { Lignes_OPE: [], Projets: [] }, modifs: { Lignes_OPE: [], Projets: [10] }, journalise: 1, error: null };
      const notKept = L().buildBilan({ plan, tableBefore: before, tableAfter: before, result });
      assertEqual(notKept.written, 1); assertEqual(notKept.clean, 0, 'rien de plus à écrire = faux : la description est toujours proposée');
      assertEqual(notKept.problems.length, 1); assertIncludes(notKept.problems[0].cause, 'Description UB Invest');
      await setup({ sparkText: false });
      const after = P().state.table;
      const kept = L().buildBilan({ plan, tableBefore: before, tableAfter: after, result });
      assertEqual(kept.clean, 1); assertEqual(kept.problems.length, 0);
    });
  });

  // Audit approfondi du 15/12/2026, constat M8 : « Tous 31 » dans les puces, « 37 projets » au pied de page : la puce cachait les projets « inchangés » dont « Écrire » écrit quelque chose, que le pied compte « à écrire ».
  describe('Import — les nombres de projets s\'expliquent : la puce « Tous » et le pied de page comptent les mêmes projets', function () {
    const chipCount = id => { const chip = document.querySelector(`[data-ih-filter="${id}"]`); return chip ? Number(chip.querySelector('.kanban-count').textContent) : null; };
    const shownRows = () => document.querySelectorAll('tr[data-ih-entry]').length;
    const tallyText = () => norm((document.querySelector('.ih-actions-bar .ih-tally') || {}).textContent);

    const SCENES = [
      ['un projet inchangé à écrire (sa description) et un à jour', { sparkText: true, otherAmounts: false }],
      ['deux projets inchangés, tous les deux à écrire (description et montants)', { sparkText: true, otherAmounts: true }],
      ['aucun projet inchangé à écrire', { sparkText: false, otherAmounts: false }]
    ];
    SCENES.forEach(([label, options]) => {
      it(`${label} : « Tous » = les projets du pied de page sauf ceux déjà à jour = les lignes affichées`, async function () {
        await setup(options);
        const t = P().state.table;
        const all = chipCount('all');
        assertEqual(all, t.projects - t.okSame, 'la puce compte tout sauf les projets déjà à jour');
        assertEqual(all, t.todo + t.later + t.toWrite + t.skip, 'les mêmes projets que le pied de page : à régler + plus tard + à écrire + écartés');
        assertEqual(shownRows(), all, 'le tableau montre autant de lignes que la puce en annonce');
        assertIncludes(tallyText(), `${t.projects} ${t.projects > 1 ? 'projets' : 'projet'}`, 'le pied compte tous les projets');
        assertFalse(/affich/.test(tallyText()), 'aucun filtre d\'affichage : le pied n\'a rien à expliquer de plus : ' + tallyText());
        // « Inchangés » garde les projets sans différence d\'identité : ceux qui ont pourtant quelque chose à écrire le disent au survol.
        if (t.pendingSame) assertIncludes(document.querySelector('[data-ih-filter="same"]').title, 'à écrire');
      });
    });

    it('un filtre d\'affichage qui cache des projets le dit au pied de page avec le mot « affichés » (le nombre de la puce et celui du pied ne se contredisent plus)', async function () {
      await setup({ sparkText: true, otherAmounts: true });
      const t = P().state.table;
      assertEqual(t.projects, 2);
      const search = byId('ih-search'); search.value = 'SPARK'; fire(search, 'input');
      assertEqual(chipCount('all'), 1, 'la recherche ne garde qu\'un projet');
      assertEqual(shownRows(), 1);
      assertIncludes(tallyText(), '2 projets'); assertIncludes(tallyText(), '1 affiché', 'le pied dit combien sont affichés');
      assertIncludes(document.querySelector('[data-ih-tally-shown]').title, 'recherche');
      assertIncludes(tallyText(), '1 hors filtres', 'les projets que le filtre masque sont comptés dans « à écrire » et dits « hors filtres » (règle du 08/12)');
      const again = byId('ih-search'); again.value = ''; fire(again, 'input');   // la page se redessine : le champ d'avant n'existe plus
      assertFalse(/affich/.test(tallyText()), 'sans recherche, plus de note');
    });
  });
})();
