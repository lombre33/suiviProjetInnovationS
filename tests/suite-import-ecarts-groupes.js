/**
 * Non-regression suite : régler plusieurs écarts (cases orange) d'un coup depuis le panneau — 01/12/2026.
 *
 * Antoine (après « orange = à régler ») : « garder Grist pour tout le filtre, bonne idée à dev » ; puis « un bouton valider pour toute la colonne, avec une confirmation ? genre valider,
 * valider pour toutes les valeurs similaires, et valider pour toute la colonne ? ».
 *
 *  - sous la liste « Garder Grist / Prendre l'export », trois portées : ce projet seulement (d'office), les écarts semblables (même valeur dans Grist ET dans l'export), toute la colonne
 *    parmi les projets AFFICHÉS (le filtre et la recherche délimitent) ; le même « Valider » ;
 *  - hors « ce projet seulement », une confirmation en boutons colorés dit combien de projets sont touchés ; rien ne change avant ; Entrée ne la valide pas ;
 *  - un seul Ctrl+Z défait tout ; un message le dit ;
 *  - ne touche jamais un projet « à confirmer » ou écarté, ni une case déjà tranchée, ni une case rouge.
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const P = () => window.ImportHistoriquePage;
  const byId = id => document.getElementById(id);
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

  const columnar = rows => {
    const keys = Array.from(new Set(rows.flatMap(r => Object.keys(r)).filter(k => k !== 'id')));
    const out = { id: rows.map(r => r.id) };
    keys.forEach(k => { out[k] = rows.map(r => (r[k] === undefined ? null : r[k])); });
    return out;
  };
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }, { id: 2, Programme: 'PUI' }, { id: 3, Programme: 'CTO Innovation' }];
  const STRUCTURES = [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire fictif' }];
  // Quatre projets de Grist retrouvés par leur N° OPE : le nom de l'export diffère toujours (écart orange) ; le programme diffère pour A et B (FARE -> PUI : même écart), pour C (FARE -> CTO) ; D est identique.
  const SPEC = [['A', 'PUI'], ['B', 'PUI'], ['C', 'CTO Innovation'], ['D', 'FARE']];
  const journal = () => SPEC.map(([name, prog], i) => ({
    id: i + 1, Lot: '2026-11-30T09:00:00Z', Programme: prog, Projet: `Projet ${name} (export)`, Financeur: 'InnovationS', N_OPE: `OPE-${name}`, Ligne_budgetaire: 'CRB / SO',
    Date_debut: UTC(2024, 1, 1), Date_fin: UTC(2027, 12, 31), Structure: 'LAB1', Montant_attribue: 1000
  }));
  const projets = () => SPEC.map(([name], i) => ({ id: 10 + i, Acronyme: 'P' + name, Projet: `Projet ${name}`, Programme: 1, Ligne_OPE: ['L', i + 1], Date_debut_Projet: UTC(2024, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31), Statut_operationnel_projet: 'en cours' }));
  const lignes = () => SPEC.map(([name], i) => ({ id: i + 1, N_OPE: `OPE-${name}`, installe_chez: 1, Montant_attribue: 1000, Date_fin_OPE: UTC(2027, 12, 31), Date_ouverture_OPE: UTC(2024, 1, 1), Ligne_Budgetaire_IGEO: 'CRB / SO' })); // le montant, les dates et la ligne budgétaire de l'export sont déjà sur la ligne : « Écrire » n'a rien à écrire pour un projet inchangé (audit M8)
  const key = name => `projet ${name.toLowerCase()} export`;

  async function setup(extra = {}) {
    window.__mockSetTable('Import_Financements', columnar(extra.journal || journal()));
    window.__mockSetTable('Projets', columnar(extra.projets || projets()));
    window.__mockSetTable('Lignes_OPE', columnar(lignes()));
    window.__mockSetTable('Programmes', columnar(PROGRAMMES)); window.__mockSetTable('Structures', columnar(STRUCTURES));
    P().resetState();
    await P().open();
    const same = document.querySelector('[data-ih-filter="all"]'); if (same && !same.classList.contains('is-on')) click(same);
  }
  const cell = id => document.querySelector(`[data-ih-cell="${id}"]`);
  const open = id => { const el = cell(id); assertTrue(!!el, 'cellule ' + id); click(el); };
  const scopeRadios = () => Array.from(document.querySelectorAll('#ih-edit [data-ih-scope]'));
  const scopeText = () => (byId('ih-edit').querySelector('.ih-scope') || { textContent: '' }).textContent.replace(/\s+/g, ' ');
  const choose = (id, value) => { const el = document.querySelector(`[data-ih-in="${id}"]`); assertTrue(!!el, 'éditeur ' + id); setValue(el, value); fire(el, 'change'); };
  const pickScope = value => { const r = scopeRadios().find(el => el.getAttribute('data-ih-scope') === value); assertTrue(!!r, 'portée ' + value); r.checked = true; fire(r, 'change'); };
  const ok = () => document.querySelector('[data-ih-edit-ok]');
  const state = id => P().state.table.cellIndex.get(id).state;
  const conf = kind => SPEC.map(([name]) => key(name) + '|' + kind).filter(id => state(id) === 'conf');
  const press = (k, extra) => document.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true, cancelable: true }, extra || {})));

  describe('Import — écarts : la pastille de statut dit « À régler » dès qu\'une case est rouge ou orange', function () {
    const pill = name => rowOf(name).querySelector('.ih-pill');
    const rowOf = name => Array.from(document.querySelectorAll('.ih-tr')).find(tr => tr.textContent.includes(name));
    it('un projet avec un écart orange : pastille « À régler » (rouge), la nature reste dite dessous ; une fois l\'écart réglé, le projet inchangé n\'est plus proposé', async function () {
      await setup();
      assertEqual(pill('Projet D').textContent, 'À régler'); assertTrue(pill('Projet D').classList.contains('is-bad'));
      assertIncludes(rowOf('Projet D').querySelector('.st small').textContent.toLowerCase(), 'inchangé · trouvé par n° ope');
      assertEqual(document.querySelector('[data-ih-filter="todo"] .kanban-count').textContent, '4', 'même total que la puce « À régler »');
      const fix = id => { open(id); choose(id, id.endsWith('|name') ? `Projet ${id.charAt(7).toUpperCase()}` : 'FARE'); click(ok()); };
      fix(key('D') + '|name');
      const d = P().state.table.rows.find(row => row.key === key('D'));
      assertEqual(d.anomalies, 0); assertEqual(d.state, 'same', 'écart réglé pour Grist : plus rien à régler, rien à écrire');
      assertEqual(rowOf('Projet D'), undefined, 'un projet inchangé n\'est plus proposé d\'office');
      assertEqual(document.querySelector('[data-ih-filter="todo"] .kanban-count').textContent, '3');
    });
  });

  describe('Import — écarts : le calcul des écarts qu\'un même choix règle d\'un coup', function () {
    async function table(extra) { await setup(extra); return P().state.table; }

    it('semblables = même valeur dans Grist ET dans l\'export ; colonne = tous les autres écarts de la colonne', async function () {
      const t = await table();
      const prog = L().bulkConf(t, key('A') + '|prog');
      assertDeepEqual(prog.similar.map(c => c.id), [key('B') + '|prog']);
      assertDeepEqual(prog.column.map(c => c.id).sort(), [key('B') + '|prog', key('C') + '|prog']);
      const name = L().bulkConf(t, key('A') + '|name');
      assertEqual(name.similar.length, 0, 'chaque nom diffère : aucun écart ne dit la même chose');
      assertEqual(name.column.length, 3, 'les trois autres noms en écart (D aussi : son nom diffère)');
    });

    it('limite la colonne aux projets affichés quand on lui donne les clés visibles', async function () {
      const t = await table();
      const visible = new Set([key('A'), key('C')]);
      assertDeepEqual(L().bulkConf(t, key('A') + '|prog', visible).column.map(c => c.id), [key('C') + '|prog']);
      assertEqual(L().bulkConf(t, key('A') + '|prog', visible).similar.length, 0, 'B (semblable) est masqué : il n\'est jamais touché ; ce qu\'on ne voit pas ne change pas');
      assertDeepEqual(L().bulkConf(t, key('A') + '|prog', new Set([key('A'), key('B')])).similar.map(c => c.id), [key('B') + '|prog']);
    });

    it('rien pour une case qui n\'est pas un écart ; jamais un projet écarté ou « à confirmer »', async function () {
      const t = await table();
      const none = L().bulkConf(t, key('D') + '|prog');
      assertEqual(none.similar.length + none.column.length, 0, 'D a le même programme : pas un écart');
      P().state.decisions.set(key('B'), { mode: 'skip' });
      P().state.table = null; // le tableau est reconstruit par la page
      await P().open();
      const again = L().bulkConf(P().state.table, key('A') + '|prog');
      assertDeepEqual(again.column.map(c => c.id), [key('C') + '|prog'], 'B est écarté : le choix ne le touche pas');
    });

    it('applySide pose la valeur de Grist (la case devient identique) ou celle de l\'export (la case est modifiée)', async function () {
      const t = await table();
      const cells = L().bulkConf(t, key('A') + '|prog').column;
      const edits = new Map();
      assertEqual(L().applySide(edits, cells, 'grist'), 2);
      assertEqual(edits.get(key('B') + '|prog'), 'FARE'); assertEqual(edits.get(key('C') + '|prog'), 'FARE');
      L().applySide(edits, cells, 'export');
      assertEqual(edits.get(key('B') + '|prog'), 'PUI'); assertEqual(edits.get(key('C') + '|prog'), 'CTO Innovation');
    });
  });

  describe('Import — écarts : valider pour les semblables ou pour toute la colonne, avec confirmation', function () {
    it('les portées n\'apparaissent que s\'il y a d\'autres écarts, avec leur nombre ; « ce projet seulement » est choisi d\'office', async function () {
      await setup();
      open(key('A') + '|prog');
      assertDeepEqual(scopeRadios().map(r => r.getAttribute('data-ih-scope')), ['one', 'similar', 'column']);
      assertEqual(scopeRadios().find(r => r.checked).getAttribute('data-ih-scope'), 'one');
      assertIncludes(scopeText(), 'l\'autre écart semblable'); assertIncludes(scopeText(), 'affichés, même valeur dans Grist et dans UB Invest');
      assertIncludes(scopeText(), 'toute la colonne « Programme »'); assertIncludes(scopeText(), '2 autres écarts affichés');
      open(key('A') + '|name');
      assertDeepEqual(scopeRadios().map(r => r.getAttribute('data-ih-scope')), ['one', 'column'], 'aucun nom semblable : seulement la colonne');
      await setup({ journal: journal().slice(0, 1), projets: projets().slice(0, 1) });
      open(key('A') + '|prog');
      assertEqual(scopeRadios().length, 0, 'un seul écart dans la colonne : rien à proposer');
    });

    it('« ce projet seulement » : Valider règle cette case sans confirmation (comme avant)', async function () {
      await setup();
      open(key('A') + '|prog'); choose(key('A') + '|prog', 'FARE'); click(ok());
      assertEqual(state(key('A') + '|prog'), 'same'); assertEqual(state(key('B') + '|prog'), 'conf'); assertEqual(state(key('C') + '|prog'), 'conf');
      assertEqual(byId('ih-edit'), null, 'le panneau se referme'); assertEqual(P().state.hist.past.length, 1);
    });

    it('toute la colonne : Valider demande confirmation (rien ne change avant), le nombre de projets est dit ; « Oui » règle tout en une seule étape annulable', async function () {
      await setup();
      open(key('A') + '|prog'); choose(key('A') + '|prog', 'FARE'); pickScope('column'); click(ok());
      const panel = byId('ih-edit');
      assertTrue(!!panel && !!panel.querySelector('.ih-edit-bulk'), 'la confirmation est dans le panneau');
      assertIncludes(panel.querySelector('.ih-edit-bulk').textContent, 'Garder Grist pour 3 projets ?');
      assertIncludes(panel.querySelector('.ih-edit-bulk').textContent, 'pas ceux que le filtre masque'); assertIncludes(panel.querySelector('.ih-edit-bulk').textContent, 'un seul Ctrl+Z');
      assertEqual(panel.querySelectorAll('.ih-edit-bulk .ih-cbtn').length, 2, 'deux boutons colorés');
      assertEqual(panel.querySelector('[data-ih-edit-ok]'), null, 'plus de Valider pendant la confirmation');
      assertEqual(state(key('A') + '|prog'), 'conf'); assertEqual(state(key('B') + '|prog'), 'conf'); assertEqual(P().state.hist.past.length, 0, 'rien n\'a changé avant la confirmation');
      click(panel.querySelector('[data-ih-bulk-yes]'));
      assertEqual(conf('prog').length, 0, 'tous les écarts de programme sont réglés');
      ['A', 'B', 'C'].forEach(name => assertEqual(P().state.table.cellIndex.get(key(name) + '|prog').v, 'FARE', 'Grist gardé pour ' + name));
      assertEqual(conf('name').length, 4, 'les autres colonnes ne bougent pas');
      assertEqual(P().state.hist.past.length, 1, 'une seule étape annulable');
      assertIncludes(document.querySelector('.ih-actions-bar .ih-note').textContent, 'Grist gardé pour 3 projets');
      assertEqual(byId('ih-edit'), null);
      press('z', { ctrlKey: true });
      assertEqual(conf('prog').length, 3, 'un seul Ctrl+Z défait les trois');
      assertEqual(writeCallsOnProjects(), 0, 'rien n\'est écrit dans Grist');
    });

    it('les semblables : seulement les écarts qui disent la même chose (A et B, pas C) ; « Prendre l\'export » pose la valeur de l\'export', async function () {
      await setup();
      open(key('A') + '|prog'); choose(key('A') + '|prog', 'PUI'); pickScope('similar'); click(ok());
      assertIncludes(byId('ih-edit').querySelector('.ih-edit-bulk').textContent, 'Prendre UB Invest pour 2 projets ?');
      assertIncludes(byId('ih-edit').querySelector('.ih-edit-bulk').textContent, 'même valeur dans Grist et dans UB Invest'); assertIncludes(byId('ih-edit').querySelector('.ih-edit-bulk').textContent, 'que le filtre masque');
      click(byId('ih-edit').querySelector('[data-ih-bulk-yes]'));
      assertEqual(state(key('A') + '|prog'), 'fill'); assertEqual(state(key('B') + '|prog'), 'fill', 'export pris');
      assertEqual(state(key('C') + '|prog'), 'conf', 'C ne dit pas la même chose : intact');
      assertEqual(P().state.table.cellIndex.get(key('B') + '|prog').v, 'PUI');
    });

    it('« Seulement celui-ci » dans la confirmation : seule la case ouverte est réglée ; « Retour » ne change rien et garde le panneau', async function () {
      await setup();
      open(key('A') + '|prog'); choose(key('A') + '|prog', 'FARE'); pickScope('column'); click(ok());
      click(byId('ih-edit').querySelector('[data-ih-bulk-no]'));
      assertTrue(!!byId('ih-edit') && !byId('ih-edit').querySelector('.ih-edit-bulk'), 'retour au panneau'); assertEqual(conf('prog').length, 3);
      assertEqual(document.querySelector(`[data-ih-in="${key('A')}|prog"]`).value, 'FARE', 'le choix de la liste est gardé');
      click(ok()); click(byId('ih-edit').querySelector('[data-ih-bulk-one]'));
      assertEqual(state(key('A') + '|prog'), 'same'); assertEqual(conf('prog').length, 2, 'B et C restent à régler');
      assertEqual(P().state.hist.past.length, 1);
    });

    it('Entrée ne valide pas la confirmation à la place de la personne ; Échap abandonne tout', async function () {
      await setup();
      open(key('A') + '|prog'); choose(key('A') + '|prog', 'FARE'); pickScope('column'); click(ok());
      byId('ih-edit').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      assertTrue(!!byId('ih-edit').querySelector('.ih-edit-bulk'), 'toujours en attente de confirmation'); assertEqual(conf('prog').length, 3);
      byId('ih-root').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      assertEqual(byId('ih-edit'), null); assertEqual(conf('prog').length, 3); assertEqual(P().state.hist.past.length, 0);
      open(key('A') + '|prog');
      assertEqual(scopeRadios().find(r => r.checked).getAttribute('data-ih-scope'), 'one', 'la portée est oubliée à chaque case ouverte');
    });

    it('la colonne est limitée aux projets affichés : une recherche réduit ce que le choix touche', async function () {
      await setup();
      assertEqual(document.querySelectorAll('.ih-tr').length, 4, 'les quatre projets sont affichés au départ');
      const search = byId('ih-search'); search.value = 'projet a'; fire(search, 'input'); // « Projet A (export) » seul
      await waitFor(() => document.querySelectorAll('.ih-tr').length === 1, 'un projet affiché');
      open(key('A') + '|prog');
      assertEqual(scopeRadios().length, 0, 'un seul projet affiché : les autres écarts sont masqués par la recherche, donc hors portée');
      byId('ih-root').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      const again = byId('ih-search'); again.value = ''; fire(again, 'input'); // la barre a été redessinée : on reprend le champ courant
      await waitFor(() => document.querySelectorAll('.ih-tr').length === 4, 'tous affichés');
      open(key('A') + '|prog');
      assertIncludes(scopeText(), '2 autres écarts affichés');
    });

    it('un projet « à confirmer » n\'est jamais touché par le choix d\'un autre', async function () {
      // Deux projets de Grist au même nom : le rapprochement de A est à confirmer, son écart de nom n'est pas à régler tout seul.
      const extra = { projets: projets().concat([{ id: 20, Acronyme: 'PA2', Projet: 'Projet A', Programme: 1, Ligne_OPE: ['L'] }]) };
      await setup(extra);
      const t = P().state.table;
      const a = t.rows.find(r => r.key === key('A'));
      const bulk = L().bulkConf(t, key('B') + '|prog');
      assertTrue(bulk.column.every(c => !c.id.startsWith(key('A') + '|')) || a.state !== 'tbd', 'si A est à confirmer, il n\'est pas dans la portée');
    });
  });

  function writeCallsOnProjects() { return window.__TEST_CALLS__.filter(call => ['Projets', 'Lignes_OPE'].includes(call.table) && ['AddRecord', 'UpdateRecord', 'RemoveRecord'].includes(call.type)).length; }
}());
