/**
 * Non-regression suite : « Plus tard » — mettre un projet à régler de côté — 03/12/2026.
 *
 * Antoine : « une option pour cliquer sur une ligne et la mettre en "à traiter plus tard" : elle n'apparaît donc pas dans À régler mais dans une nouvelle catégorie ; et là-bas je peux la traiter
 * mais aussi la renvoyer vers À régler ».
 *
 *  - un petit bouton ⏱ à côté de la pastille d'un projet à régler le met « Plus tard » : il sort de « À régler », entre dans la puce « Plus tard » (qui n'existe que quand il y en a) ;
 *  - un projet « Plus tard » n'est JAMAIS écrit tant qu'il a quelque chose à régler (règle orange / rouge = à régler) ; il se traite comme les autres (panneaux, choix) ;
 *  - le bouton ↩ le renvoie vers « À régler » ; Ctrl+Z annule l'un comme l'autre ;
 *  - c'est un choix du brouillon (retenu d'un import à l'autre) ; il ne vaut que pour un projet qui a quelque chose à régler (une fois tout réglé, le projet est prêt comme les autres) ;
 *  - l'envoi reste ouvert tant qu'il reste des projets « plus tard » ; le décompte, le pied de page, la confirmation et le bilan le disent.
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
    const keys = Array.from(new Set(rows.flatMap(r => Object.keys(r)).filter(k => k !== 'id')));
    const out = { id: rows.map(r => r.id) };
    keys.forEach(k => { out[k] = rows.map(r => (r[k] === undefined ? null : r[k])); });
    return out;
  };
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }];
  const STRUCTURES = [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire fictif' }];
  const line = (extra = {}) => Object.assign({
    id: 1, Lot: '2026-11-30T09:00:00Z', Programme: 'FARE', Projet: 'Projet A (export)', Financeur: 'InnovationS', N_OPE: 'OPE-A', Ligne_budgetaire: 'CRB / SO',
    Date_debut: UTC(2024, 1, 1), Date_fin: UTC(2027, 12, 31), Structure: 'LAB1', Montant_attribue: 1000
  }, extra);
  // Projet A : dans Grist, mais le nom de l'export diffère (écart orange : « À régler »). Observatoire marin : nouveau, rien à régler (prêt à écrire).
  const journal = () => [line(), line({ id: 2, Projet: 'Observatoire marin', N_OPE: 'OPE-N' })];
  const projets = () => [{ id: 10, Acronyme: 'PA', Projet: 'Projet A', Programme: 1, Ligne_OPE: ['L', 1], Date_debut_Projet: UTC(2024, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31), Statut_operationnel_projet: 'en cours' }];
  const lignes = () => [{ id: 1, N_OPE: 'OPE-A', installe_chez: 1, Type_ligne_OPE: 'Projet' }];
  const KEY = 'projet a export';

  async function setup() {
    window.__mockSetTable('Import_Financements', columnar(journal()));
    window.__mockSetTable('Projets', columnar(projets()));
    window.__mockSetTable('Lignes_OPE', columnar(lignes()));
    window.__mockSetTable('Programmes', columnar(PROGRAMMES)); window.__mockSetTable('Structures', columnar(STRUCTURES));
    P().resetState();
    await P().open();
  }
  const count = f => { const chip = document.querySelector(`[data-ih-filter="${f}"] .kanban-count`); return chip ? chip.textContent : null; };
  const rowOf = key => document.querySelector(`[data-ih-entry="${key}"]`);
  const laterBtn = key => rowOf(key) && rowOf(key).querySelector('[data-ih-later]');
  const unlaterBtn = key => rowOf(key) && rowOf(key).querySelector('[data-ih-unlater]');
  const showAll = () => { const all = document.querySelector('[data-ih-filter="all"]'); if (all && !all.classList.contains('is-on')) click(all); };
  async function write() {
    window.__TEST_CALLS__.length = 0;
    click(byId('ih-write-open'));
    const box = byId('ih-ack'); box.checked = true; fire(box, 'change');
    click(byId('ih-write'));
    await waitFor(() => document.querySelector('.ih-banner, .ih-bilan'), 'résultat de l\'écriture');
  }

  describe('Import — « Plus tard » : règles pures', function () {
    function build(edits = new Map()) {
      const rows = journal().map((row, i) => Object.assign({}, row, { id: i + 1 }));
      const lines = L().latestVersions(rows).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
      const ctx = L().buildContext({ projets: projets(), lignes: lignes(), programmes: PROGRAMMES, structures: STRUCTURES });
      const matches = new Map(grouped.entries.map(entry => [entry.key, L().matchEntry(entry, ctx)]));
      return L().buildTable({ entries: grouped.entries, matches, decisions: new Map(), edits, ctx, now: Date.UTC(2026, 11, 3) });
    }

    it('sans choix : le projet A est à régler (nom différent) et le projet N est prêt', function () {
      const table = build();
      assertEqual(table.todo, 1); assertEqual(table.later, 0); assertEqual(table.okAdd, 1);
      assertFalse(!!table.rows.find(row => row.key === KEY).later);
    });

    it('« Plus tard » : le projet sort de « À régler » (compté à part, ses anomalies aussi) et n\'est jamais écrit ; chaque projet reste compté une seule fois', function () {
      const table = build(new Map([[L().laterKey(KEY), '1']]));
      const row = table.rows.find(item => item.key === KEY);
      assertTrue(row.later); assertEqual(table.todo, 0); assertEqual(table.later, 1); assertEqual(table.left, 0); assertTrue(table.leftLater > 0);
      assertEqual(table.todo + table.later + table.okAdd + table.okMod + table.okSame + table.skip, table.projects, 'une seule case par projet');
      assertTrue(table.plan.notReady.some(item => item.entry.key === KEY), 'pas écrit');
      assertEqual(table.plan.counts.projetsCrees, 1, 'le projet prêt, lui, s\'écrit');
    });

    it('le choix ne vaut que pour un projet qui a quelque chose à régler : un projet prêt reste prêt', function () {
      const table = build(new Map([[L().laterKey('observatoire marin'), '1']]));
      const row = table.rows.find(item => item.key === 'observatoire marin');
      assertFalse(!!row.later); assertEqual(table.later, 0); assertEqual(table.okAdd, 1);
    });
  });

  describe('Import — « Plus tard » : la page', function () {
    it('⏱ met le projet de côté : la puce « Plus tard » apparaît, « À régler » tombe à 0, la pastille le dit, le pied de page aussi', async function () {
      await setup();
      assertEqual(count('later'), null, 'pas de puce « Plus tard » tant qu\'il n\'y en a pas');
      assertEqual(count('todo'), '1');
      click(laterBtn(KEY));
      assertEqual(count('todo'), '0'); assertEqual(count('later'), '1');
      showAll();
      assertIncludes(rowOf(KEY).querySelector('.ih-pill').textContent, 'Plus tard');
      assertTrue(rowOf(KEY).classList.contains('is-later'));
      assertIncludes(document.querySelector('.ih-tally').textContent, '1 plus tard');
      assertIncludes(document.querySelector('.ih-note').textContent, 'Plus tard'); // le message de l'action (puis, une fois effacé, « N projets plus tard ne seront pas écrits »)
      assertTrue(P().state.edits.has(L().laterKey(KEY)), 'un choix du brouillon');
    });

    it('la puce « Plus tard » liste le projet ; ↩ le renvoie vers « À régler » (et la puce disparaît)', async function () {
      await setup();
      click(laterBtn(KEY));
      click(document.querySelector('[data-ih-filter="later"]'));
      assertTrue(!!rowOf(KEY), 'visible dans « Plus tard »');
      assertFalse(!!rowOf('observatoire marin'), 'les autres n\'y sont pas');
      click(unlaterBtn(KEY));
      assertEqual(count('todo'), '1');
      assertEqual(count('later'), '0');
      assertEqual(P().state.table.later, 0);
    });

    it('Ctrl+Z annule « Plus tard » comme n\'importe quel choix', async function () {
      await setup();
      click(laterBtn(KEY));
      assertEqual(P().state.table.later, 1);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
      assertEqual(P().state.table.later, 0); assertEqual(P().state.table.todo, 1);
    });

    it('« Prochaine ↓ » ne mène pas aux cases d\'un projet mis de côté (et se grise quand il ne reste rien à régler)', async function () {
      await setup();
      assertFalse(byId('ih-next').disabled);
      click(laterBtn(KEY));
      assertTrue(byId('ih-next').disabled, 'plus rien à régler');
    });

    it('« Écrire » écrit les projets prêts, pas celui mis de côté ; la confirmation, le bilan et l\'envoi disent qu\'il reste', async function () {
      await setup();
      click(laterBtn(KEY));
      click(byId('ih-write-open'));
      assertIncludes(byId('ih-write-modal').textContent.replace(/\s+/g, ' '), '1 projet « plus tard » n\'est pas écrit');
      await write();
      const projets = await CoreGrist.getTable('Projets');
      assertTrue(projets.some(p => p.Projet === 'Observatoire marin'), 'le projet prêt est écrit');
      assertEqual(projets.find(p => p.id === 10).Projet, 'Projet A', 'le projet mis de côté n\'est pas touché');
      assertEqual(P().state.result.value.projetsPlusTard, 1);
      assertIncludes(document.querySelector('.ih-banner, .ih-bilan').textContent, 'plus tard');
    });

    it('un projet « Plus tard » se traite comme les autres : une fois sa case réglée, il redevient un projet prêt', async function () {
      await setup();
      click(laterBtn(KEY));
      showAll();
      click(document.querySelector(`[data-ih-cell="${KEY}|name"]`));
      const select = document.querySelector(`[data-ih-in="${KEY}|name"]`);
      setValue(select, 'Projet A'); fire(select, 'change');
      click(document.querySelector('[data-ih-edit-ok]'));
      assertEqual(P().state.table.later, 0, 'plus rien à régler : il n\'est plus « plus tard »');
      assertFalse(!!P().state.table.rows.find(row => row.key === KEY).anomalies);
    });
  });
}());
