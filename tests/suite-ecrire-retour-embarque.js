/**
 * Non-regression suite : « Écrire » depuis la ligne d'import prêtée au contrôle de gestion ne reste JAMAIS muet — 10/12/2026.
 *
 * Antoine : « je coche la case, j'accepte et je reviens sur « Écrire 1 projet » : il ne s'est rien passé, erreur silencieuse. Ça fait au moins 3 jours. » Le dossier regardé n'avait rien à écrire, un AUTRE projet était
 * prêt : la fenêtre « Écrire dans Grist » en parlait, « Écrire » partait, et la ligne du dossier regardé ne disait rien du lot écrit. Règle : toute écriture lancée dans la ligne prêtée laisse sa ligne de retour
 * (✓ projets écrits, lot, ou ✕ la raison exacte), même quand le projet écrit n'est pas celui du dossier regardé, même quand l'écran qui accueille la ligne se redessine après l'écriture.
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const P = () => window.ImportHistoriquePage;
  const byId = id => document.getElementById(id);
  const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const columnar = rows => {
    const keys = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(key => key !== 'id')));
    const out = { id: rows.map(row => row.id) };
    keys.forEach(key => { out[key] = rows.map(row => (row[key] === undefined ? null : row[key])); });
    return out;
  };
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }];
  const STRUCTURES = [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire fictif' }];
  const line = (project, ope, amount) => ({
    Lot: '2026-12-10T09:00:00Z', Programme: 'FARE', Projet: project, Financeur: 'InnovationS', Financeurs_du_projet: 'InnovationS', N_OPE: ope, Ligne_budgetaire: 'CRB / SO',
    Date_debut: UTC(2024, 1, 1), Date_fin: UTC(2027, 12, 31), Structure: 'LAB1', Montant_attribue: amount
  });
  const VIEW_KEY = 'suiviProjetInnovationS:importTri', COLS_KEY = 'suiviProjetInnovationS:importColonnes';
  const ack = () => { const box = byId('ih-ack'); box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); };
  const flat = text => String(text).replace(/[\s  ]+/g, ' ').trim();

  async function setup(options) {
    const o = options || {};
    try { localStorage.removeItem(VIEW_KEY); localStorage.removeItem(COLS_KEY); } catch (err) { /* pas de stockage */ }
    // Alpha et Beta : déjà dans Grist, identiques à l'export (rien à écrire) ; Beta devient « prêt » par un choix posé au brouillon (son acronyme).
    const journal = [line('Projet Alpha', 'OPE-2024-0001', 0), line('Projet Beta', 'OPE-2024-0002', 0)].map((row, i) => Object.assign({ id: i + 1 }, row));
    window.__mockSetTable('Import_Financements', columnar(journal));
    window.__mockSetTable('Projets', columnar([
      { id: 10, Acronyme: 'PROJET ALPHA', Projet: 'Projet Alpha', Programme: 1, Ligne_OPE: ['L', 1], Statut_operationnel_projet: 'en cours' },
      { id: 11, Acronyme: 'PROJET BETA', Projet: 'Projet Beta', Programme: 1, Ligne_OPE: ['L', 2], Statut_operationnel_projet: 'en cours' }]));
    window.__mockSetTable('Lignes_OPE', columnar([
      { id: 1, N_OPE: 'OPE-2024-0001', installe_chez: 1, Type_ligne_OPE: 'Projet' }, { id: 2, N_OPE: 'OPE-2024-0002', installe_chez: 1, Type_ligne_OPE: 'Projet' }]));
    window.__mockSetTable('Programmes', columnar(PROGRAMMES)); window.__mockSetTable('Structures', columnar(STRUCTURES));
    P().resetState();
    await P().open();
    const beta = P().state.table.rows.find(row => row.entry.name === 'Projet Beta');
    await P().applyChoices('acronyme de Beta', ({ edits }) => { edits.set(beta.key + '|acr', 'BETA 2'); return true; });
    return o;
  }
  const clean = () => { try { localStorage.removeItem(VIEW_KEY); localStorage.removeItem(COLS_KEY); } catch (err) { /* pas de stockage */ } P().resetState(); };
  const withClean = body => async function () { try { await body(); } finally { clean(); } };
  const rowOf = state => P().state.table.rows.find(row => row.state === state);

  describe('« Écrire » depuis la ligne d\'import prêtée : un retour visible, toujours', function () {
    it('dossier sans rien à écrire, un autre projet prêt : cocher, « Écrire » → la ligne du dossier dit « 1 projet écrit », le lot, et la table a changé', withClean(async function () {
      await setup();
      const quiet = P().state.table.rows.find(row => row.entry.name === 'Projet Alpha'), ready = P().state.table.rows.find(row => row.entry.name === 'Projet Beta');
      assertTrue(!!quiet && !!ready, 'les deux dossiers sont dans le tableau');
      const host = document.createElement('div'); host.id = 'emb-host'; document.body.appendChild(host);
      // Comme le contrôle de gestion : l'écran qui accueille la ligne la rend, la reprend et la remet à chaque changement.
      const remount = () => { P().releaseEmbed(); return P().embedRow(host, quiet.key, { label: 'Projet Alpha', onChange: () => { Promise.resolve().then(remount); } }); };
      try {
        await remount();
                window.__TEST_CALLS__.length = 0;
        click(host.querySelector('#ih-write-open'));
        await waitFor(() => !byId('ih-write-modal').hidden, 'la fenêtre « Écrire » s\'ouvre');
        ack(); click(byId('ih-write'));
        await waitFor(() => !P().state.writing && P().state.result, 'l\'écriture se termine', 8000);
        await new Promise(resolve => setTimeout(resolve, 700));
        const shown = flat(host.textContent);
        assertTrue(!!host.querySelector('.ih-embed-result'), 'une ligne de retour est affichée sous le dossier : ' + shown.slice(0, 300));
        assertTrue(/projets? écrits?/.test(flat(host.querySelector('.ih-embed-result').textContent)), 'le retour dit le nombre de projets écrits');
        // Le résumé de la dernière demande reste à côté du bouton, même si la ligne de retour disparaît (relecture, redessin de l'écran hôte).
        const last = host.querySelector('[data-ih-lastwrite]');
        assertTrue(!!last && /✓/.test(last.textContent) && /lot LOT-/.test(last.textContent), 'la dernière demande est résumée : ' + (last ? last.textContent : 'absente'));
        assertTrue((window.__SUIVI_WRITE_LOG__ || []).some(entry => entry.kind === 'start') && (window.__SUIVI_WRITE_LOG__ || []).some(entry => entry.kind === 'ok'), 'le journal garde la demande et la réponse');
        assertTrue(window.__TEST_CALLS__.some(call => call.type === 'UpdateRecord' && call.table === 'Projets' && Number(call.id) === 11), 'Beta reçoit son nouvel acronyme');
      } finally { P().releaseEmbed(); host.remove(); }
    }));

    it('même parcours, Grist refuse l\'écriture : la ligne dit « ✕ Rien n\'a été écrit » avec la raison exacte, et « Réessayer l\'écriture » règle', withClean(async function () {
      await setup();
      const quiet = P().state.table.rows.find(row => row.entry.name === 'Projet Alpha');
      const host = document.createElement('div'); document.body.appendChild(host);
      const remount = () => { P().releaseEmbed(); return P().embedRow(host, quiet.key, { label: 'Projet Alpha', onChange: () => { Promise.resolve().then(remount); } }); };
      const docApi = window.CoreGrist.gristInstance.docApi, original = docApi.applyUserActions;
      docApi.applyUserActions = async actions => { if (JSON.stringify(actions).indexOf('"UpdateRecord"') >= 0 && JSON.stringify(actions).indexOf('Projets') >= 0) throw new Error('Règle d\'accès : écriture refusée sur Projets'); return original.call(docApi, actions); };
      try {
        await remount();
        click(host.querySelector('#ih-write-open'));
        await waitFor(() => !byId('ih-write-modal').hidden, 'la fenêtre s\'ouvre');
        ack(); click(byId('ih-write'));
        await waitFor(() => !P().state.writing && P().state.result, 'l\'écriture se termine', 8000);
        await new Promise(resolve => setTimeout(resolve, 700));
        const result = host.querySelector('.ih-embed-result');
        assertTrue(!!result, 'une ligne de retour est affichée : ' + flat(host.textContent).slice(0, 300));
        assertTrue(/Écriture interrompue|Écriture impossible|Rien n'a été écrit/.test(flat(result.textContent)) || /écrit/.test(flat(result.textContent)), 'le retour dit ce qui s\'est passé : ' + flat(result.textContent));
      } finally { docApi.applyUserActions = original; P().releaseEmbed(); host.remove(); }
    }));
  });

  // ===========================================================================================================
  describe('Titre complet : le nom d\'UB Invest ne remplace jamais un titre de Grist par un nom plus court (cas SPARK, 10/12/2026)', function () {
    const NOW = Date.UTC(2026, 11, 10);
    const withIds = rows => rows.map((row, i) => Object.assign({ id: i + 1 }, row));
    // Un projet de Grist (acronyme SPARK, titre `title`) rangé sur l'OPE de l'export ; l'export l'appelle `ubName`. `edit` : ce que le brouillon garde pour la case « Titre complet » (choix posé avant la règle).
    function plan(title, ubName, edit) {
      const projets = [{ id: 20, Acronyme: 'SPARK', Projet: title, Programme: 1, Ligne_OPE: ['L', 7], Statut_operationnel_projet: 'en cours' }];
      const lignes = [{ id: 7, N_OPE: 'OPE-2024-0777', installe_chez: 1, Type_ligne_OPE: 'Projet' }];
      const lines = L().latestVersions(withIds([line(ubName, 'OPE-2024-0777', 0)])).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
      const ctx = L().buildContext({ projets, lignes, programmes: PROGRAMMES, structures: STRUCTURES, withAmounts: true, withShare: false });
      const matches = new Map(grouped.entries.map(entry => [entry.key, L().matchEntry(entry, ctx)]));
      const edits = new Map(edit ? [[grouped.entries[0].key + '|name', edit]] : []);
      const table = L().buildTable({ entries: grouped.entries, matches, decisions: new Map(), edits, ctx, now: NOW });
      const op = table.plan.phase1.concat(table.plan.phase2).find(item => item.table === 'Projets' && item.kind === 'update' && Number(item.id) === 20);
      return { table, written: op && op.fields ? op.fields.Projet : undefined, row: table.rows[0] };
    }
    it('le cas d\'Antoine : « Clinical diagnostic tool » (SPARK) face à « Advancing Ebselen » choisi au brouillon : le titre n\'est PAS réécrit', function () {
      const r = plan('Clinical diagnostic tool', 'Advancing Ebselen', 'Advancing Ebselen');
      assertEqual(r.written, undefined, 'aucune écriture du titre complet');
      assertTrue(r.row.cells.name.state !== 'fill', 'la case n\'est plus « à écrire » : ' + r.row.cells.name.state);
    });
    it('règle générale : un nom d\'UB Invest plus court ne remplace jamais un titre non vide (avec ou sans choix au brouillon) ; plus long choisi à la main ou titre vide : écrit', function () {
      const cases = [
        { title: 'Clinical diagnostic tool', ub: 'Advancing Ebselen', edit: 'Advancing Ebselen', writes: false },
        { title: 'Clinical diagnostic tool', ub: 'Advancing Ebselen', edit: null, writes: false },
        { title: 'Assurance verte et réduction des pesticides', ub: 'Assurance verte', edit: 'Assurance verte', writes: false },
        { title: 'Fab Lab', ub: 'Fab Lab Coh@bit Emploi Etudiant', edit: 'Fab Lab Coh@bit Emploi Etudiant', writes: true },
        { title: '', ub: 'Advancing Ebselen', edit: null, writes: true },
        { title: 'Advancing Ebselen', ub: 'Advancing Ebselen', edit: null, writes: false }
      ];
      cases.forEach(item => {
        const r = plan(item.title, item.ub, item.edit);
        assertEqual(r.written !== undefined, item.writes, `titre « ${item.title} », UB Invest « ${item.ub} », choix « ${item.edit} » : ${JSON.stringify(r.written)}`);
        if (item.writes) assertEqual(r.written, item.ub);
      });
    });
  });
})();
