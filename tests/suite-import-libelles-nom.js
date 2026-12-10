/**
 * Non-regression suite : un nom de projet dit TOUJOURS de quel nom il s'agit — « Titre complet » ou « Acronyme » — 07/12/2026 (point 20).
 *
 * Antoine : « partout où l'on parle de nom, il faut bien préciser, comme pour les dates, si on travaille sur l'acronyme (a priori oui partout où ce sont les noms complets) ».
 * Un projet a deux noms dans Grist (`Projets.Projet` = titre complet, `Projets.Acronyme` = acronyme) : aucun écran de l'import ne dit « Projet » ni « Nom » pour l'un ou l'autre.
 *
 * Test GÉNÉRAL : on parcourt tout ce que l'import montre — en-têtes du tableau, chaque fenêtre de chaque case, la fenêtre « Quel projet de Grist ? », le tableau de contexte, le récap d'écriture
 * (tous les tableaux, toutes les tuiles), le bloc « Dans Grist » — et on refuse tout en-tête qui dirait « Projet » / « Nom » / « Projet parent » à la place du titre complet.
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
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
  const norm = value => String(value || '').replace(/\s+/g, ' ').trim();
  const line = (id, extra) => Object.assign({
    id, Lot: '2026-12-07T09:00:00Z', Programme: 'Ingénierie InnovationS', Projet: 'Prospective Partenariale', Financeur: 'InnovationS', Financeurs_du_projet: 'InnovationS',
    N_OPE: 'OPE-2026-0676', Ligne_budgetaire: 'CRB / SO', Date_debut: UTC(2026, 3, 5), Date_fin: UTC(2028, 12, 31), N_decision: '20260921_4', Structure: 'DIESE', Montant_attribue: 50000
  }, extra);
  // Ce qu'un en-tête ne doit jamais dire seul : il ne dit pas lequel des deux noms du projet il montre.
  const FORBIDDEN = new Set(['projet', 'nom', 'projet parent', 'nom du projet', 'projet (ligne de grist)', 'projet de grist', 'nom complet', 'titre']);
  const heads = root => Array.from(root.querySelectorAll('thead th')).map(th => norm(th.textContent)).filter(Boolean); // les en-têtes de colonne (pas les cellules de tête de ligne, qui portent un titre de projet)
  const forbiddenIn = root => heads(root).filter(text => FORBIDDEN.has(text.toLowerCase()));

  // Deux projets de Grist citent le même N° décision (fenêtre « Quel projet de Grist ? » + tableau de contexte), un troisième s'appelle autrement que dans l'export (case « Titre complet » orange
  // + « Est-ce le même projet ? »), un quatrième est nouveau.
  async function setup() {
    window.__mockSetTable('Import_Financements', columnar([
      line(1, {}),
      line(2, { Projet: 'Plateforme Imagerie Santé', N_OPE: 'OPE-2026-0680', N_decision: '20260101_1' }),
      line(3, { Projet: 'Chaire Vigne et Climat', N_OPE: 'OPE-2026-0690', N_decision: '20260102_1' }),
      line(4, { Projet: 'Atelier Matériaux Durables', N_OPE: 'OPE-2026-0700', N_decision: '20260103_1' }),
      line(5, { Projet: 'Observatoire marin', N_OPE: 'OPE-2026-0710', N_decision: '20260104_1' })
    ]));
    window.__mockSetTable('Projets', columnar([
      { id: 10, Acronyme: 'CARTO', Projet: 'Cartographie et caractérisation du portefeuille brevet de l\'UB', Programme: 1, Ligne_OPE: ['L', 1], Statut_operationnel_projet: 'En cours', numero_descisions_OLD: '20260921_4' },
      { id: 11, Acronyme: 'PME', Projet: 'PME/ETI', Programme: 1, Ligne_OPE: ['L', 2], Statut_operationnel_projet: 'En cours', numero_descisions_OLD: '20260921_4' },
      { id: 12, Acronyme: 'IMASA', Projet: 'Plateforme Imagerie et Santé', Programme: 1, Ligne_OPE: ['L', 3], Statut_operationnel_projet: 'En cours' },
      { id: 13, Acronyme: 'MATDUR', Projet: 'Atelier Matériaux Durable', Programme: 1, Ligne_OPE: ['L'], Statut_operationnel_projet: 'En cours' },
      { id: 14, Acronyme: 'OBSMAR', Projet: 'observatoire marin', Programme: 1, Ligne_OPE: ['L'], Statut_operationnel_projet: 'En cours' }
    ]));
    window.__mockSetTable('Lignes_OPE', columnar([
      { id: 1, N_OPE: 'OPE-2026-ProspectivePartenarial', installe_chez: 1, Type_ligne_OPE: 'Projet' }, { id: 2, N_OPE: 'OPE-2026-0675', installe_chez: 1, Type_ligne_OPE: 'Projet' },
      { id: 3, N_OPE: 'OPE-2026-0680', installe_chez: 1, Type_ligne_OPE: 'Projet' }
    ]));
    window.__mockSetTable('Programmes', columnar([{ id: 1, Programme: 'Ingénierie InnovationS' }]));
    window.__mockSetTable('Structures', columnar([{ id: 1, Acronyme: 'DIESE', Nom_Complet: 'DIESE' }]));
    window.__mockSetTable('Grands_Programmes', columnar([{ id: 1, Nom: 'InnovationS' }]));
    window.__mockSetTable('Instances', columnar([])); window.__mockSetTable('Suivi_Instance', columnar([])); window.__mockSetTable('Import_Lots', columnar([]));
    P().resetState();
    await P().open();
    const all = document.querySelector('[data-ih-filter="all"]'); if (all) all.click();
  }
  const rowOf = name => P().state.table.rows.find(row => row.entry.name === name);
  const closeWindow = () => { P().state.editing = null; P().render(); };

  describe('Import — un nom de projet dit toujours « Titre complet » ou « Acronyme » (point 20)', function () {
    it('les libellés de la logique : « Titre complet » et « Acronyme », jamais « Projet » ni « Nom »', async function () {
      await setup();
      assertEqual(L().NAME_LABEL, 'Titre complet'); assertEqual(L().ACRONYM_LABEL, 'Acronyme');
      assertEqual(L().KIND_LABEL.name, 'Titre complet'); assertEqual(L().KIND_LABEL.acr, 'Acronyme');
      // La barre « À trancher : … » d'un dossier (libellé de la case) dit la même chose.
      const row = rowOf('Plateforme Imagerie Santé');
      assertEqual(row.cells.name.state, 'conf', 'le titre de l\'export diffère de celui de Grist');
      assertDeepEqual(L().unsettled(row).map(item => item.label), ['Titre complet']);
    });

    it('le tableau : « Titre complet » puis « Acronyme » ; aucun autre tableau de la page ne dit « Projet » ou « Nom » à la place ; la recherche dit titre complet et acronyme', async function () {
      await setup();
      const head = Array.from(document.querySelectorAll('.ih-t thead th')).map(th => norm(th.textContent));
      assertDeepEqual(head.slice(0, 3), ['Statut', 'Titre complet', 'Acronyme']);
      assertDeepEqual(forbiddenIn(byId('view-import-historique')), [], 'aucun en-tête de la page ne dit « Projet » / « Nom » : ' + heads(byId('view-import-historique')).join(' | '));
      assertIncludes(byId('ih-search').getAttribute('placeholder'), 'titre complet'); assertIncludes(byId('ih-search').getAttribute('placeholder'), 'acronyme');
    });

    it('chaque fenêtre de chaque case : aucun en-tête « Projet » / « Nom » ; une fenêtre qui n\'est pas celle du titre dit « Titre complet : … » devant le projet ; le choix « garder / prendre » dit le titre complet', async function () {
      await setup();
      const seen = [];
      const ids = Array.from(document.querySelectorAll('[data-ih-cell]')).map(el => el.getAttribute('data-ih-cell'));
      assertTrue(ids.length >= 12, 'beaucoup de cases à parcourir : ' + ids.length);
      ids.forEach(id => {
        const el = document.querySelector(`[data-ih-cell="${id}"]`);
        if (!el) return;
        click(el);
        const panel = byId('ih-edit');
        if (!panel) return;
        const title = norm(panel.querySelector('.ih-edit-title').firstChild && panel.querySelector('.ih-edit-title').firstChild.textContent);
        const sub = panel.querySelector('.ih-edit-title-sub');
        seen.push(title);
        assertFalse(FORBIDDEN.has(title.toLowerCase()), `le titre de la fenêtre « ${title} » ne dit pas lequel des deux noms (${id})`);
        assertDeepEqual(forbiddenIn(panel), [], `en-têtes de la fenêtre « ${title} » : ${heads(panel).join(' | ')}`);
        if (sub) assertTrue(norm(sub.textContent).startsWith('Titre complet : '), `le sous-titre dit de quel nom il s'agit : « ${norm(sub.textContent)} » (${title})`);
        if (id.endsWith('|name')) {
          assertEqual(title, 'Titre complet', 'la fenêtre de la case Titre complet');
          const options = Array.from(panel.querySelectorAll('select option')).map(option => norm(option.textContent));
          if (options.length && /Garder|Prendre/.test(options.join(' '))) {
            assertTrue(options.some(text => text.startsWith('Garder Grist : ')), 'garder : ' + options.join(' | '));
            assertTrue(options.some(text => text.startsWith('Prendre UB Invest : ')), 'prendre : ' + options.join(' | '));
            options.forEach(text => assertTrue(text.length <= 70, `libellé trop long pour la liste : « ${text} »`));
          }
        }
        closeWindow();
      });
      assertTrue(seen.includes('Titre complet'), 'la fenêtre du titre complet a été parcourue : ' + seen.join(' | '));
    });

    it('« Quel projet de Grist ? » : le tableau de contexte a son en-tête « Titre complet », les deux listes de projets se lisent « titre complet (acronyme) », la légende le dit une fois', async function () {
      await setup();
      const row = rowOf('Prospective Partenariale');
      assertEqual(row.state, 'tbd', 'le N° décision est cité par deux projets de Grist');
      click(document.querySelector(`[data-ih-cell="${row.key}|status"]`));
      const panel = byId('ih-edit');
      assertEqual(norm(panel.querySelector('.ih-edit-title').textContent), 'Quel projet de Grist ?');
      assertDeepEqual(heads(panel), ['Titre complet', 'OPE Grist', 'OPE UB Invest']);
      const text = norm(panel.textContent);
      assertIncludes(text, 'titre complet (acronyme)', 'la légende');
      assertEqual(text.split('titre complet (acronyme)').length - 1, 1, 'dite une seule fois');
      const options = Array.from(panel.querySelectorAll('select[data-ih-type="status"] option')).map(option => norm(option.textContent));
      assertTrue(options.some(item => item.startsWith('→ Cartographie et caractérisation du portefeuille brevet de l\'UB (CARTO)')), 'titre complet puis acronyme : ' + options.join(' | '));
      assertIncludes(text, 'le titre complet d\'UB Invest ne permet pas de choisir', 'la phrase dit « titre complet », pas « nom »');
      const others = Array.from(panel.querySelectorAll('select[data-ih-type="other"] option')).map(option => norm(option.textContent));
      assertTrue(others.some(item => item.startsWith('Cartographie et caractérisation du portefeuille brevet de l\'UB (CARTO)')), 'même ordre dans « Tous les projets de Grist » : ' + others.join(' | '));
      closeWindow();
    });

    it('« Est-ce le même projet ? » : le tableau de contexte, l\'échelle de la colonne (« toute la colonne « Titre complet » ») et les choix disent « titre complet »', async function () {
      await setup();
      const row = rowOf('Plateforme Imagerie Santé');
      click(document.querySelector(`[data-ih-cell="${row.cells.name.id}"]`));
      const panel = byId('ih-edit');
      assertDeepEqual(heads(panel), ['Titre complet', 'OPE Grist', 'OPE UB Invest']);
      const text = norm(panel.textContent);
      assertIncludes(text, 'Garder Grist : Plateforme Imagerie et Santé');
      assertIncludes(text, 'Prendre UB Invest : Plateforme Imagerie Santé');
      assertEqual(norm(panel.querySelector('.ih-edit-title').firstChild.textContent), 'Titre complet', 'les choix « Garder Grist » / « Prendre UB Invest » portent sur le champ que le titre de la fenêtre nomme');
      assertFalse(/Prendre l'export|Garder l'export/.test(text), 'jamais « l\'export » comme côté');
      closeWindow();
    });

    it('le récap d\'écriture : tous les tableaux de toutes les tuiles, le récap par projet et la version texte — aucun en-tête « Projet » / « Nom » / « Projet parent » ; la colonne qui montre un titre dit « Titre complet »', async function () {
      await setup();
      // Un choix fait (le projet de Grist, puis le titre de l'import) pour que le récap ait des projets complétés ; un projet nouveau pour « projets créés ».
      await P().applyChoices('projet', st => { st.decisions.set(rowOf('Prospective Partenariale').key, { mode: 'project', projectId: 10, confirmed: true }); return true; });
      // Le titre pris est celui d'une variante du même nom (« Plateforme Imagerie Santé » / « …et Santé ») : un nom plus court SANS rapport ne remplace jamais un titre (règle du 10/12/2026).
      await P().applyChoices('titre complet', st => { const cell = rowOf('Plateforme Imagerie Santé').cells.name; st.edits.set(cell.id, cell.alt); return true; });
      click(byId('ih-write-open'));
      const modal = () => byId('ih-write-modal'); // la fenêtre est redessinée à chaque clic : on la relit
      assertTrue(!!modal(), 'la fenêtre d\'écriture');
      const sections = window.ImportRecap.build(P().state.table).sections;
      const keys = Array.from(modal().querySelectorAll('[data-ih-recap]')).map(el => el.getAttribute('data-ih-recap')).filter(key => sections[key] && sections[key].total > 0);
      assertTrue(keys.length >= 3, 'des tuiles à parcourir : ' + keys.join(',') + ' / ' + Array.from(modal().querySelectorAll('[data-ih-recap]')).map(el => el.getAttribute('data-ih-recap') + ':' + (sections[el.getAttribute('data-ih-recap')] || {}).total).join(','));
      const allHeads = [];
      keys.forEach(key => {
        click(modal().querySelector(`[data-ih-recap="${key}"]`));
        const table = modal().querySelector(`[data-ih-rc="${key}"]`);
        assertTrue(!!table, 'le tableau de la tuile ' + key);
        const ths = heads(table);
        allHeads.push(...ths);
        assertDeepEqual(forbiddenIn(table), [], `en-têtes de « ${key} » : ${ths.join(' | ')}`);
        // Une colonne qui montre le nom d'un projet dit « Titre complet » (ou « Parent (titre complet) », « Rattachée à (titre complet) ») : le mot « projet » seul n'est jamais un en-tête de nom.
        ths.forEach(text => assertTrue(!/\bprojet\b/i.test(text) || text === 'Sur le projet', `« ${text} » ne dit pas lequel des deux noms du projet (${key})`));
      });
      assertTrue(allHeads.includes('Titre complet'), 'au moins un tableau montre la colonne « Titre complet » : ' + allHeads.join(' | '));
      // Le récap par projet (la vue d'ensemble, sans tuile).
      click(modal().querySelector('[data-ih-recap-back]'));
      assertEqual(modal().querySelector('[data-ih-rc="projets"]') ? 1 : 0, 1, 'le récap par projet est affiché');
      assertDeepEqual(forbiddenIn(modal()), [], 'aucun en-tête de la fenêtre : ' + heads(modal()).join(' | '));
      // Le « Champ » écrit dans « Projets complétés » dit « Titre complet » pour le nom (jamais « Nom »).
      const recap = window.ImportRecap.build(P().state.table);
      const fields = recap.sections.projetsLies.rows.map(item => norm(item.cells[1] && (item.cells[1].text || item.cells[1])));
      assertTrue(fields.some(text => text.includes('Titre complet')), 'le champ « Titre complet » : ' + JSON.stringify(fields));
      assertFalse(fields.some(text => /^Nom$/.test(text)), 'jamais « Nom » seul');
      click(modal().querySelector('[data-ih-write-cancel]'));
    });

    it('les raisons d\'un rapprochement « par le titre complet » le disent (fenêtre « Quel projet de Grist ? », barre, Contrôle de gestion), jamais « nom » : même titre complet / titre complet proche', async function () {
      await setup();
      const same = rowOf('Observatoire marin'), near = rowOf('Atelier Matériaux Durables');
      assertEqual(same.state, 'tbd'); assertEqual(near.state, 'tbd');
      assertTrue(same.match.reason.startsWith('même titre complet'), same.match.reason);
      assertTrue(near.match.reason.startsWith('titre complet proche'), near.match.reason);
      const reasons = P().state.table.rows.map(row => (row.match && row.match.reason) || '').filter(Boolean).join(' | ');
      assertFalse(/\bnom proche\b|\bmême nom\b|\bnom le plus proche\b|\ble nom de l'export\b/.test(reasons), 'les raisons disent « titre complet » : ' + reasons);
      // La phrase de la fenêtre, pour chacun.
      click(document.querySelector(`[data-ih-cell="${same.key}|status"]`));
      assertIncludes(norm(byId('ih-edit').textContent), 'porte le même titre complet que le projet');
      closeWindow();
      click(document.querySelector(`[data-ih-cell="${near.key}|status"]`));
      assertIncludes(norm(byId('ih-edit').textContent), 'Le titre complet de « Atelier Matériaux Durables » est proche');
      assertFalse(/\bnom\b/i.test(norm(byId('ih-edit').querySelector('.ih-edit-ask, .ih-edit-problem') ? byId('ih-edit').querySelector('.ih-edit-ask, .ih-edit-problem').textContent : '')), 'la phrase ne dit pas « nom »');
      closeWindow();
      // La ligne du tableau : la question « même projet que … ? » ne dit pas « nom » non plus.
      const cell = document.querySelector(`[data-ih-cell="${near.key}|status"]`);
      assertFalse(/\bnom proche\b/.test(norm(cell.textContent + ' ' + (cell.getAttribute('title') || ''))), 'ni la case ni son info-bulle');
    });
  });
})();
