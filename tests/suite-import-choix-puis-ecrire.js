/**
 * Non-regression suite : des choix faits dans le tableau d'import, puis « Écrire » — 07/12/2026.
 *
 * Antoine (ligne d'import prêtée au Contrôle de gestion, « Projet Labcom@Bordeaux », OPE-2023-0473) :
 *  « j'ai modifié la colonne projet en mettant "prendre l'import", mais ça ne me proposait pas d'écrire : ça laisse "rien à écrire" », puis, l'instance réglée,
 *  « 1 projet écrit, 1 à vérifier, relu : 0 sur 1 à jour » alors que la ligne revenait « Inchangé ».
 *
 *  - un choix « prendre l'export » posé sur une séance À CRÉER gardait son libellé d'avant l'écriture (« … (nouvelle séance) ») : une fois la séance créée, la relecture lisait « Séance inconnue de
 *    Grist » (case rouge, projet « À régler », « à vérifier » dans le bilan d'un lot pourtant écrit) ;
 *  - règle générale : tout ce qui se choisit dans le tableau et s'écrit (nom, séance à créer, instance à créer, financeur à ajouter, programme renommé) revient « déjà à jour » à la relecture,
 *    sans « à vérifier » et sans rien de plus à écrire (aucune création en double au « Écrire » suivant) ;
 *  - la barre d'un dossier qui reste « à régler » dit QUELLE case reste à trancher, et un clic dessus ouvre la fenêtre de cette case.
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
  const norm = value => String(value || '').replace(/\s+/g, ' ').trim();
  const LOT = '2026-12-07T09:00:00Z';
  const exportLine = (id, extra) => Object.assign({
    id, Lot: LOT, Programme: 'Événementiel InnovationS', Financeur: 'InnovationS', Financeurs_du_projet: 'InnovationS', Ligne_budgetaire: 'CRB / SO', Date_debut: UTC(2023, 9, 20), Date_fin: UTC(2024, 12, 31),
    Structure: 'DIESE', Montant_attribue: 40000, Consomme_CP: 12000
  }, extra);

  // Le cas réel (Antoine) : le projet de Grist s'appelle autrement que dans l'export, il porte la séance du 20/12/2023 (l'export dit 20/09/2023), et une seconde ligne de Grist lui est rattachée.
  const LABCOM = [exportLine(1, { Projet: 'Projet Labcom@Bordeaux', N_OPE: 'OPE-2023-0473', Instance: 'CoDirOp Innovation', Date_instance: '2023-09-20', N_decision: '23-0001' })];
  async function setLabcom(extra) {
    extra = extra || {};
    window.__mockSetTable('Import_Financements', columnar(LABCOM.concat(extra.lines || [])));
    window.__mockSetTable('Projets', columnar([
      { id: 10, Acronyme: 'Chargé de projet LabCom', Projet: 'Chargé de projet LabCom\'UP', Programme: 1, Ligne_OPE: ['L', 1], Statut_operationnel_projet: 'En attente des dispositifs', Instance_ratachee: 8, Date_de_fin_Projet: UTC(2024, 12, 31) },
      { id: 11, Acronyme: 'LabCom 2', Projet: 'Chargé de projet LabCom\'UP', Programme: 1, Ligne_OPE: ['L'], Type_projet: 'Réattribution', Projet_Parent_le_cas_echeant_: 10 }
    ].concat(extra.projets || [])));
    window.__mockSetTable('Lignes_OPE', columnar([{ id: 1, N_OPE: 'OPE-2023-0473', installe_chez: 1, Type_ligne_OPE: 'Projet', Date_fin_OPE: UTC(2024, 12, 31), Structure: 1, Bailleur: ['L', 1] }].concat(extra.lignes || [])));
    window.__mockSetTable('Programmes', columnar([{ id: 1, Programme: 'Événementiel InnovationS' }].concat(extra.programmes || [])));
    window.__mockSetTable('Structures', columnar([{ id: 1, Acronyme: 'DIESE', Nom_Complet: 'DIESE' }]));
    window.__mockSetTable('Grands_Programmes', columnar([{ id: 1, Nom: 'InnovationS' }]));
    window.__mockSetTable('Instances', columnar([{ id: 1, Instances: 'CoDirOp Innovation' }]));
    window.__mockSetTable('Suivi_Instance', columnar([{ id: 8, Instance: 1, Numero: '8', date: UTC(2023, 12, 20), Nom: 'CoDirOp Innovation#8 - 2023-12-20' }]));
    window.__mockSetTable('Import_Lots', columnar([]));
    P().resetState();
    await P().open();
  }
  const rowOf = name => P().state.table.rows.find(row => row.entry.name === name) || P().state.table.rows[0];
  async function writeAll() {
    click(byId('ih-write-open'));
    const box = byId('ih-ack'); box.checked = true; fire(box, 'change');
    click(byId('ih-write'));
    await waitFor(() => P().state.bilan, 'le bilan de l\'écriture');
  }
  const note = () => norm((document.querySelector('.ih-actions-bar .ih-note') || {}).textContent);
  // La ligne d'un dossier dans un autre écran (Contrôle de gestion) : le vrai tableau, filtré sur ce dossier, dans un conteneur.
  let host = null;
  async function embed(name) {
    host = document.createElement('div'); document.body.appendChild(host);
    assertTrue(await P().embedRow(host, rowOf(name).key, {}), 'la ligne est prêtée à l\'écran qui l\'accueille');
  }
  function release() { if (window.ImportHistoriquePage && window.ImportHistoriquePage.releaseEmbed) window.ImportHistoriquePage.releaseEmbed(); if (host) host.remove(); host = null; }
  const pick = (label, set) => P().applyChoices(label, st => { set(st.edits, st.table); return true; });

  describe('Import — choisir « prendre l\'import » sur le nom, puis écrire (cas Labcom@Bordeaux)', function () {
    it('« prendre l\'import » sur le nom ne suffit pas tant que l\'instance reste orange : la barre dit laquelle, un clic l\'ouvre', async function () {
      await setLabcom();
      await embed('Projet Labcom@Bordeaux');
      try {
        const row = rowOf('Projet Labcom@Bordeaux');
        assertEqual(row.cells.name.state, 'conf'); assertEqual(row.cells.inst.state, 'conf');
        assertDeepEqual(L().unsettled(row).map(item => item.label), ['Titre complet', 'Instance'], 'les deux cases orange');
        await pick('nom : prendre l\'import', edits => edits.set(row.key + '|name', row.entry.name));
        const after = rowOf('Projet Labcom@Bordeaux');
        assertEqual(after.cells.name.state, 'fill', 'le nom est un choix fait (bleu : une modification)'); assertEqual(after.state, 'mod', 'le projet compte comme modification');
        assertEqual(after.anomalies, 1, 'il reste l\'instance');
        assertEqual(byId('ih-write-open').textContent.trim(), 'Rien à écrire');
        assertIncludes(note(), 'À trancher'); assertIncludes(note(), 'Instance');
        const todo = Array.from(document.querySelectorAll('.ih-actions-bar [data-ih-todo]'));
        assertDeepEqual(todo.map(button => norm(button.textContent)), ['Instance'], 'un bouton par case qui reste à trancher, rien d\'autre');
        click(todo[0]);
        assertEqual(P().state.editing, row.key + '|inst', 'la fenêtre de la case s\'ouvre');
        assertTrue(!!byId('ih-edit'), 'et elle est affichée');
      } finally { release(); }
    });

    it('nom « pris dans l\'import » + séance « prise dans l\'export » : « Écrire » écrit les deux, la relecture revient « déjà à jour » (aucun « à vérifier »)', async function () {
      await setLabcom();
      await embed('Projet Labcom@Bordeaux');
      try {
        const row = rowOf('Projet Labcom@Bordeaux');
        await pick('nom : prendre l\'import', edits => edits.set(row.key + '|name', row.entry.name));
        const inst = rowOf('Projet Labcom@Bordeaux').cells.inst;
        await pick('instance : prendre l\'export', edits => edits.set(inst.id, inst.alt));
        assertEqual(rowOf('Projet Labcom@Bordeaux').anomalies, 0);
        assertEqual(byId('ih-write-open').textContent.trim(), 'Écrire 1 projet…');
        await writeAll();
        const projets = await CoreGrist.getTable('Projets');
        assertEqual(projets.find(p => p.id === 10).Projet, 'Projet Labcom@Bordeaux', 'le nom de l\'import est écrit');
        const created = (await CoreGrist.getTable('Suivi_Instance')).find(s => s.id !== 8);
        assertTrue(!!created, 'la séance du 20/09/2023 est créée');
        assertEqual(projets.find(p => p.id === 10).Instance_ratachee, created.id, 'et rattachée au projet');
        const b = P().state.bilan;
        assertEqual(b.problems.length, 0, 'aucun « à vérifier » : ' + JSON.stringify(b.problems));
        assertEqual(b.clean, b.written, 'relu : tout est à jour');
        assertEqual(rowOf('Projet Labcom@Bordeaux').state, 'same'); assertEqual(rowOf('Projet Labcom@Bordeaux').anomalies, 0);
        assertEqual(P().state.table.plan.actionCount, 0, 'plus rien à écrire');
        const line = norm((document.querySelector('.ih-embed-result') || {}).textContent);
        assertIncludes(line, '1 projet écrit'); assertIncludes(line, 'relu : 1 sur 1 à jour'); assertFalse(line.includes('à vérifier'), line);
      } finally { release(); }
    });
  });

  // Règle générale : tout ce qui se choisit dans le tableau ET s'écrit revient « déjà à jour » à la relecture, sans « à vérifier » et sans rien de plus à écrire (donc aucune création en double au « Écrire »
  // suivant). Un tableau qui montre chaque sorte de choix : nom pris dans l'import, séance à créer, instance inconnue créée, financeur ajouté à Grands programmes, programme renommé comme l'export.
  describe('Import — tout ce qui est choisi puis écrit revient « déjà à jour » à la relecture', function () {
    const EXTRA = {
      lines: [
        exportLine(2, { Projet: 'Comité projet', N_OPE: 'OPE-B', Instance: 'Comité X', Date_instance: '2026-04-09', N_decision: '26-0002' }),
        exportLine(3, { Projet: 'Projet MESRI', N_OPE: 'OPE-C', Financeur: 'MESRI', Financeurs_du_projet: 'MESRI' }),
        exportLine(4, { Projet: 'Projet Fare', N_OPE: 'OPE-D', Programme: 'Fare 2027' })
      ],
      projets: [
        { id: 12, Acronyme: 'COMITE', Projet: 'Comité projet', Programme: 1, Ligne_OPE: ['L', 2], Statut_operationnel_projet: 'En cours' },
        { id: 13, Acronyme: 'MESRI', Projet: 'Projet MESRI', Programme: 1, Ligne_OPE: ['L', 3], Statut_operationnel_projet: 'En cours' },
        { id: 14, Acronyme: 'FARE', Projet: 'Projet Fare', Programme: 2, Ligne_OPE: ['L', 4], Statut_operationnel_projet: 'En cours' }
      ],
      lignes: [
        { id: 2, N_OPE: 'OPE-B', installe_chez: 1, Type_ligne_OPE: 'Projet', Date_fin_OPE: UTC(2024, 12, 31), Structure: 1, Bailleur: ['L', 1] },
        { id: 3, N_OPE: 'OPE-C', installe_chez: 1, Type_ligne_OPE: 'Projet', Date_fin_OPE: UTC(2024, 12, 31), Structure: 1, Bailleur: ['L'] },
        { id: 4, N_OPE: 'OPE-D', installe_chez: 1, Type_ligne_OPE: 'Projet', Date_fin_OPE: UTC(2024, 12, 31), Structure: 1, Bailleur: ['L', 1] }
      ],
      programmes: [{ id: 2, Programme: 'FARE' }]
    };

    it('nom, séance créée, instance créée, financeur ajouté, programme renommé : « Écrire » puis relecture, plus rien à régler ni à écrire', async function () {
      await setLabcom(EXTRA);
      const t0 = P().state.table, labcom = rowOf('Projet Labcom@Bordeaux');
      assertEqual(t0.todo, 3, 'trois projets à régler au départ (le financeur absent n\'est pas une case orange) : ' + t0.rows.map(r => r.entry.name + ' ' + L().unsettled(r).map(i => i.label).join('+')).join(' | '));
      await pick('nom : prendre l\'import', edits => edits.set(labcom.key + '|name', labcom.entry.name));
      const inst = rowOf('Projet Labcom@Bordeaux').cells.inst;
      await pick('instance : prendre l\'export', edits => edits.set(inst.id, inst.alt));
      await pick('instance Comité X : la créer', edits => edits.set(L().INSTANCE_TYPE_PREFIX + L().normalize('Comité X'), 'new'));
      await pick('financeur MESRI : l\'ajouter', edits => edits.set(L().bailleurAddKey('MESRI'), '1'));
      const prog = rowOf('Projet Fare').cells.prog;
      await pick('programme : renommer comme l\'export', (edits, table) => L().renameProgramme(table, edits, prog.id, 2, 'Fare 2027'));
      const t1 = P().state.table;
      assertEqual(t1.todo, 0, 'tout est tranché : ' + t1.rows.filter(r => r.anomalies).map(r => r.entry.name + ' ' + L().unsettled(r).map(i => i.label).join('+')).join(' | '));
      assertEqual(t1.ready, 3, 'trois projets à écrire (le programme renommé est une écriture à part, son projet reste « inchangé ») : ' + t1.rows.map(r => r.entry.name + ' ' + r.state + (r.noOpWhy ? ' (' + r.noOpWhy + ')' : '')).join(' | '));
      await writeAll();
      const b = P().state.bilan, t = P().state.table;
      assertEqual(b.written, 4, 'projets écrits (le programme renommé compte pour le sien) : ' + JSON.stringify(b.items.map(item => item.name)));
      assertEqual(b.problems.length, 0, 'aucun « à vérifier » : ' + JSON.stringify(b.problems));
      assertEqual(b.clean, 4, 'relu : les projets écrits sont à jour');
      assertEqual(t.okSame, 4, 'et les quatre projets reviennent « déjà à jour »');
      assertEqual(t.todo, 0, 'rien à régler : ' + t.rows.filter(r => r.anomalies).map(r => L().rowCause(r)).join(' | '));
      assertEqual(t.plan.actionCount, 0, 'plus rien à écrire (aucune création en double au « Écrire » suivant) : ' + JSON.stringify(t.plan.counts));
      // Chaque chose créée l'a été une seule fois.
      const instances = await CoreGrist.getTable('Instances'), seances = await CoreGrist.getTable('Suivi_Instance');
      assertEqual(instances.filter(i => i.Instances === 'Comité X').length, 1, 'l\'instance « Comité X » est créée une fois');
      assertEqual(seances.length, 3, 'la séance 8, celle du 20/09/2023 et celle du 09/04/2026');
      assertEqual((await CoreGrist.getTable('Grands_Programmes')).filter(g => g.Nom === 'MESRI').length, 1, 'MESRI ajouté une fois');
      assertEqual((await CoreGrist.getTable('Programmes')).find(p => p.id === 2).Programme, 'Fare 2027', 'le programme est renommé');
    });
  });

  // Point 18 (07/12/2026), Antoine, fenêtre « Quel projet de Grist ? » : « il faut à la fois rattacher "Prospective Partenariale" au projet "Cartographie et caractérisation du portefeuille brevet de l'UB" ET changer son
  // nom pour prendre celui de l'import : en une étape ? en deux, on est sûr que ça me le proposera après ? » puis, après essai : « deux étapes, ça a fonctionné, c'est peut-être bien ainsi, sauf si la proposition en une
  // étape ne complexifie pas l'UI ». Décision : deux étapes, SANS variante « … et prendre le nom de l'import » sous chaque projet (la liste doublerait). Ce test garde le chemin : le rattachement fait passer
  // le nom en orange avec « Prendre l'export » proposé, puis « Écrire » écrit le rattachement ET le nouveau nom (bleu dans le récap), et la relecture revient « déjà à jour ».
  describe('Import — rattacher à un projet de Grist puis prendre le nom de l\'import (deux étapes)', function () {
    const NAME_GRIST = 'Cartographie et caractérisation du portefeuille brevet de l\'UB';
    async function setupProspective() {
      window.__mockSetTable('Import_Financements', columnar([exportLine(1, { Programme: 'Ingénierie InnovationS', Projet: 'Prospective Partenariale', N_OPE: 'OPE-2026-0676', N_decision: '20260921_4', Structure: 'DIESE' })]));
      window.__mockSetTable('Projets', columnar([
        { id: 10, Acronyme: 'CARTO', Projet: NAME_GRIST, Programme: 1, Ligne_OPE: ['L', 1], Statut_operationnel_projet: 'En cours', numero_descisions_OLD: '20260921_4' },
        { id: 11, Acronyme: 'PME', Projet: 'PME/ETI', Programme: 1, Ligne_OPE: ['L', 2], Statut_operationnel_projet: 'En cours', numero_descisions_OLD: '20260921_4' }
      ]));
      window.__mockSetTable('Lignes_OPE', columnar([{ id: 1, N_OPE: 'OPE-2026-ProspectivePartenarial', installe_chez: 1, Type_ligne_OPE: 'Projet' }, { id: 2, N_OPE: 'OPE-2026-0675', installe_chez: 1, Type_ligne_OPE: 'Projet' }]));
      window.__mockSetTable('Programmes', columnar([{ id: 1, Programme: 'Ingénierie InnovationS' }]));
      window.__mockSetTable('Structures', columnar([{ id: 1, Acronyme: 'DIESE', Nom_Complet: 'DIESE' }]));
      window.__mockSetTable('Grands_Programmes', columnar([{ id: 1, Nom: 'InnovationS' }]));
      window.__mockSetTable('Instances', columnar([])); window.__mockSetTable('Suivi_Instance', columnar([])); window.__mockSetTable('Import_Lots', columnar([]));
      P().resetState();
      await P().open();
    }
    const rowP = () => rowOf('Prospective Partenariale');
    const optionsOf = select => Array.from(select.options).map(option => norm(option.textContent));

    it('« Quel projet de Grist ? » : rattacher à un candidat, puis le nom passe en orange et propose « Prendre l\'export » ; « Écrire » écrit le rattachement et le nom ; la fenêtre ne propose pas de variante en une étape', async function () {
      await setupProspective();
      let row = rowP();
      assertEqual(row.state, 'tbd', 'le N° décision est cité par deux projets de Grist : à trancher'); assertEqual(row.match.status, 'conflict');
      assertDeepEqual(row.match.candidates.map(c => c.id).sort(), [10, 11]);
      // Étape 0 : la fenêtre offre les deux candidats et les choix habituels, rien de plus (pas de « … et prendre le nom de l'import » sous chaque projet : la liste doublerait).
      document.querySelector(`[data-ih-cell="${row.key}|status"]`).click();
      const options = optionsOf(byId('ih-edit').querySelector('[data-ih-type="status"]'));
      assertEqual(options.filter(text => text.startsWith('→')).length, 2, 'un choix par projet candidat : ' + options.join(' | '));
      assertFalse(options.some(text => /nom de l.import|renomm/i.test(text)), 'pas de variante « et prendre le nom de l\'import » : ' + options.join(' | '));
      assertDeepEqual(options.slice(2), ['Créer un nouveau projet', 'Créer une ligne fille (prolongation, réattribution)…', 'Autre projet…', 'Écarter ce projet', 'Retirer de la file d\'attente…'], 'puis les choix habituels, rien de plus');
      P().state.editing = null; P().render();

      // Étape 1 : rattacher au projet de Grist « Cartographie… ».
      await P().applyChoices('projet : ' + NAME_GRIST, st => { st.decisions.set(row.key, { mode: 'project', projectId: 10, confirmed: true }); return true; });
      row = rowP();
      assertEqual(row.target && row.target.id, 10, 'rattachée au projet choisi');
      assertEqual(row.cells.name.state, 'conf', 'le nom de Grist et celui de l\'import diffèrent : la case Nom est orange (la proposition vient maintenant)');
      assertEqual(row.cells.name.alt, 'Prospective Partenariale', 'et propose le nom de l\'import');
      assertEqual(byId('ih-write-open').textContent.trim(), 'Rien à écrire', 'tant que le nom n\'est pas tranché, le projet n\'est pas écrit');
      // Étape 2 : la fenêtre de la case Nom propose « Garder Grist » / « Prendre l'export ».
      document.querySelector(`[data-ih-cell="${row.cells.name.id}"]`).click();
      const nameWindow = norm(byId('ih-edit').textContent);
      assertIncludes(nameWindow, 'Prendre le titre complet de l\'export : Prospective Partenariale'); assertIncludes(nameWindow, 'Garder le titre complet de Grist');
      P().state.editing = null; P().render();
      await P().applyChoices('nom : prendre l\'import', st => { st.edits.set(rowP().cells.name.id, rowP().cells.name.alt); return true; });
      row = rowP();
      assertEqual(row.cells.name.state, 'fill', 'le nom est un choix fait : bleu (modification)'); assertEqual(row.anomalies, 0);
      assertEqual(byId('ih-write-open').textContent.trim(), 'Écrire 1 projet…');
      // Le récap d'écriture : le nom change, en bleu (« Nom », l'ancien nom, le nouveau).
      click(byId('ih-write-open'));
      click(document.querySelector('#ih-write-modal [data-ih-recap="projetsLies"]'));
      const rc = document.querySelector('#ih-write-modal [data-ih-rc="projetsLies"]');
      assertTrue(!!rc, 'le tableau « Projets complétés »');
      const rcText = norm(rc.textContent);
      assertIncludes(rcText, 'Titre complet'); assertIncludes(rcText, NAME_GRIST); assertIncludes(rcText, 'Prospective Partenariale');
      assertTrue(Array.from(rc.querySelectorAll('.ih-rc-line.is-add')).some(el => norm(el.textContent).includes('Prospective Partenariale')), 'le nouveau nom est en bleu (ajout / modification)');
      click(document.querySelector('#ih-write-modal [data-ih-write-cancel]'));
      // « Écrire » : le rattachement (la ligne OPE entre dans le projet) ET le nouveau nom.
      await writeAll();
      const projets = await CoreGrist.getTable('Projets'), lignes = await CoreGrist.getTable('Lignes_OPE');
      const carto = projets.find(p => p.id === 10), newLigne = lignes.find(l => l.N_OPE === 'OPE-2026-0676');
      assertEqual(carto.Projet, 'Prospective Partenariale', 'le nom de l\'import est écrit');
      assertTrue(!!newLigne, 'la ligne OPE de l\'export est créée');
      const ids = Object.keys(carto).filter(col => /^Ligne_OPE(_\d+)?$/.test(col)).flatMap(col => (Array.isArray(carto[col]) ? carto[col].filter(v => typeof v === 'number') : []));
      assertTrue(newLigne && ids.includes(newLigne.id), 'et rangée dans le projet (rattachée) : ' + JSON.stringify(ids));
      assertEqual(projets.find(p => p.id === 11).Projet, 'PME/ETI', 'l\'autre candidat n\'est pas touché');
      const b = P().state.bilan;
      assertEqual(b.problems.length, 0, 'aucun « à vérifier » : ' + JSON.stringify(b.problems)); assertEqual(b.clean, b.written, 'relu : tout est à jour');
      assertEqual(rowP().state, 'same'); assertEqual(P().state.table.plan.actionCount, 0, 'plus rien à écrire');
    });
  });
})();
