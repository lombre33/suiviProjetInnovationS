/**
 * Non-regression suite : « Finance V2 », onglets « Import UB Invest » et « Notes » — 23/12/2026.
 *
 * Antoine, sur la maquette de la nouvelle page Finance : « ok pour la maquette, pour être non destructif, peux-tu me créer un onglet en haut financeV2 sans toucher à l'autre ? […] Les données sont
 * connectées des deux côtés proprement. »
 *
 * LES RÈGLES :
 *  1. UN fait dans UNE liste : une ligne du tableau est à régler, à signaler, prête à écrire ou sans rien à faire, jamais deux à la fois, jamais oubliée ; le nombre de l'onglet = la liste « À régler ».
 *  2. Zéro impasse : chaque ligne « À régler » a un geste ; chaque geste est essayé de bout en bout (la table a changé, un message le dit, la ligne quitte la liste, « Annuler » remet tout), et refusé par
 *     Grist il dit la raison exacte avec « Réessayer ». Le balayage lit les boutons à l'écran : un geste ajouté y passe sans rien écrire ici.
 *  3. Relire puis écrire : ce qui est montré est ce qui part, pour ces projets et eux seuls ; un plan changé depuis la lecture n'est pas écrit.
 *  4. Les filtres de la page valent pour les quatre listes, l'envoi et le BO.
 *  5. Les écrans prêtés (BO, ligne d'un projet) retournent à la page d'import ; les notes sont les mêmes textes que la page Finance.
 */
(function () {
  'use strict';

  const T = () => window.__fvKit, IMP = () => window.FinanceV2Import, IH = () => window.ImportHistoriquePage, V = () => window.FinanceV2Page;
  const LONG = 'Plateforme mutualisée de microscopie électronique avancée du campus de Carreire';
  // Chaque situation de l'import, une fois.
  const situations = (add, spent) => {
    const U = T().UTC;
    add('BETA', Object.assign({ att: 1000 }, spent));                                                                                 // rien à faire
    add('LIGNE', Object.assign({ att: 99000, fiche: 99000, ligne: 60000 }, spent));                                                   // ligne OPE pas à jour
    add('ATTEND', { att: 7000, ligne: null });                                                                                        // projet sans OPE, mais elle est dans l'envoi
    add('NOUVEAU-A', { att: 4200, projet: false, ligne: null });                                                                      // dans UB Invest seulement
    add('NOUVEAU-B', { att: 5300, projet: false, ligne: null, prog: 2 });
    add('ACRO', Object.assign({ att: 3100, nom: 'ACRO-2030' }, spent));                                                               // même OPE, autre acronyme
    add(LONG.slice(0, 40).trim(), Object.assign({ att: 6600, nom: LONG, p: { Projet: LONG } }, spent));                               // acronyme coupé par un ancien import
    add('PROG', Object.assign({ att: 4800, progUb: 'FARE Aquitaine' }, spent));                                                       // programme écrit autrement
    add('PRET', Object.assign({ att: 5400, l: { Date_fin_OPE: U(2026, 6, 30) }, e: { Date_fin: U(2027, 12, 31) } }, spent));          // une date qui a bougé : prêt à écrire
    add('Suivi des zoonoses', { att: 2300, projet: false, ligne: null, bare: true });                                                 // sans N° OPE, absent de Grist
    add('Cellules du vivant', { att: 0, fiche: 0, ligne: null, sent: false });                                                        // un projet de Grist…
    add('Cellule du vivant', { att: 3300, projet: false, ligne: null });                                                              // … et un nom d'UB Invest qui lui ressemble
    add('BUDGET', Object.assign({ att: 3000, fiche: 2000 }, spent));                                                                  // à signaler
    add('ABSENTE', { att: 4000, sent: false });                                                                                       // à signaler
    add('SUITE', Object.assign({ att: 1200, p: { Type_projet: 'Prolongation' } }, spent));                                            // une fiche à ranger
    add('IDEXPROJET', Object.assign({ att: 2500, fin: 'IdEx', l: { Bailleur: ['L', 2] }, prog: 2 }, spent));                          // l'autre financeur
    add('RETARD', { att: 8000, ae: 1000, cp: 700, bo: { 2025: [1000, 900], 2026: [0, 0] } });                                        // un retard, et un payé différent entre le BO et l'OPE
  };
  const TABLES = ['Projets', 'Lignes_OPE', 'Programmes'];
  // Ce que Grist porte vraiment, sans les cases vides (une colonne créée au passage ne compte pas).
  async function snap() {
    const out = {};
    for (const name of TABLES) {
      const data = await window.grist.docApi.fetchTable(name);
      out[name] = data.id.map((id, i) => [id, Object.keys(data).filter(col => col !== 'id' && !(data[col][i] === null || data[col][i] === undefined || data[col][i] === '' || data[col][i] === 0 || data[col][i] === false || (Array.isArray(data[col][i]) && data[col][i].length < 2))).sort().map(col => [col, data[col][i]])]);
    }
    return JSON.stringify(out);
  }
  const root = () => T().root(), click = el => T().click(el), toast = () => document.querySelector('#fv-toast .pc-toast'), lists = () => IMP().shown();
  const items = () => lists().groups.flatMap(group => group.items), itemEl = id => root().querySelector(`[data-fv-item="${CSS.escape(id)}"]`), tab = (attr, value) => root().querySelector(`[data-fv-${attr}="${value}"]`);
  async function openImport() { click(tab('tab', 'import')); await waitFor(() => lists() && root().querySelector('.fv-lists .fv-n'), 'les listes de l\'import', 8000); }
  const on = (run, options) => T().on(T().tables(situations), async () => { await openImport(); await T().withRefresh(run); }, Object.assign({ schema: true }, options));
  const settled = async what => { await waitFor(() => toast(), `${what} : une réponse`, 9000); await waitFor(() => !IH().state.writing && IH().state.phase === 'ready', `${what} : relu`, 9000); };
  // Une écriture que Grist refuse, avec ses mots : tout ce qui touche aux données, jamais le journal ni les réglages.
  async function refused(run) {
    const api = window.grist.docApi, original = api.applyUserActions;
    api.applyUserActions = function (actions) { return (actions || []).some(action => /Record$/.test(action[0]) && TABLES.includes(action[1])) ? Promise.reject(new Error('Blocked by table update access rules')) : original.apply(api, arguments); };
    try { await run(); } finally { api.applyUserActions = original; }
  }

  describe('Finance V2, import : quatre listes, un fait dans une seule (règles)', function () {
    it('chaque situation est dans SA liste, chaque ligne du tableau dans une seule, et le nombre de l\'onglet est celui de « À régler »', async function () {
      await T().on(T().tables(situations), async () => {
        await waitFor(() => tab('tab', 'import').querySelector('.fv-n'), 'le nombre de l\'onglet, sans ouvrir l\'import', 4000);
        const before = Number(tab('tab', 'import').querySelector('.fv-n').textContent);
        assertEqual(IH().state.phase, 'idle', 'compter n\'ouvre pas l\'import (sa lecture écrit)');
        await openImport();
        const byGroup = Object.fromEntries(lists().groups.map(group => [group.id, group.items.map(item => item.name)]));
        assertDeepEqual(byGroup, {
          ligne: ['LIGNE'], attend: ['ATTEND'], nouveau: ['NOUVEAU-A', 'NOUVEAU-B', 'Suivi des zoonoses'], projet: ['Cellule du vivant'], nom: ['ACRO'], coupe: [LONG], programme: ['FARE Aquitaine'], range: ['SUITE · Prolongation']
        });
        assertDeepEqual(lists().ready.map(item => item.name), ['PRET']);
        assertDeepEqual(lists().signal.map(row => row.name).sort(), ['ABSENTE', 'BUDGET']);
        assertDeepEqual(lists().none.map(row => row.name), ['BETA', 'RETARD'], 'un retard se suit, il ne se règle pas ici ; l\'autre financeur est hors filtre');
        assertEqual(before, lists().fix, 'le même nombre avant et après l\'ouverture de l\'import');
        assertEqual(items().length, before, 'le nombre = les lignes de la liste');
        ['fix', 'ready', 'signal', 'none'].forEach(key => { const n = { fix: lists().fix, ready: lists().ready.length, signal: lists().signal.length, none: lists().none.length }[key]; assertEqual(Number(tab('list-tab', key).querySelector('.fv-n').textContent), n, key); });
        // Jamais deux fois : le nom affiché d'une ligne du tableau n'est que dans une liste.
        const names = [].concat(items().filter(item => item.group !== 'coupe' && item.group !== 'programme').map(item => item.name), lists().ready.map(item => item.name), lists().signal.map(row => row.name), lists().none.map(row => row.name));
        assertEqual(new Set(names).size, names.length, names.join(', '));
        // Jamais oubliée : chaque ligne du Dashboard se retrouve.
        const seen = names.concat(byGroup.coupe.map(() => LONG.slice(0, 40).trim()), 'PROG');
        T().model().scoped.forEach(row => assertTrue(seen.includes(row.name), `« ${row.name} » n'est dans aucune liste`));
      });
    });

    it('zéro impasse : chaque ligne « À régler » a un geste visible, chaque ligne « À signaler » son message ; les boutons qui choisissent un côté le nomment', async function () {
      await on(async () => {
        items().forEach(item => {
          const buttons = Array.from(itemEl(item.id).querySelectorAll('.fv-do button'));
          assertTrue(buttons.length >= 1, `${item.name} (${item.group}) : aucun bouton`);
          assertTrue(buttons.length <= 2, `${item.name} : ${buttons.length} boutons`);
          buttons.forEach(button => assertDeepEqual(window.CoreLabels.lint(button.textContent, 'button'), [], button.textContent));
        });
        click(tab('list-tab', 'signal'));
        assertEqual(root().querySelectorAll('.fv-li [data-fv-mail]').length, lists().signal.length);
        click(root().querySelector('.fv-li [data-fv-mail]'));
        assertIncludes(document.getElementById('fv-mail').textContent, 'Bonjour');
        // Un geste qui n'a de sens que dans le Dashboard (déplier la ligne) ou qui ramène ici ne règle rien : « Sans projet parent » montre ses gestes tout de suite.
        click(tab('list-tab', 'fix')); assertEqual(root().querySelectorAll('.fv-li [data-fv-toggle-row], .fv-li [data-fv-import]').length, 0);
        const suite = items().find(item => item.name.startsWith('SUITE')); assertTrue(!!itemEl(suite.id).querySelector('[data-pc-attach], [data-pc-create]'), 'SUITE : rattacher ou créer son projet parent, ici');
      });
    });

    it('un programme écrit autrement se dit UNE fois, quel que soit le nombre de ses projets', async function () {
      const more = (add, spent) => { situations(add, spent); add('PROG-2', Object.assign({ att: 900, progUb: 'FARE Aquitaine' }, spent)); add('PROG-3', Object.assign({ att: 800, progUb: 'FARE Aquitaine' }, spent)); };
      await T().on(T().tables(more), async () => { await openImport(); const found = items().filter(item => item.group === 'programme'); assertEqual(found.length, 1); assertEqual(found[0].sub, '3 projets'); });
    });

    it('les filtres valent partout : recherche, programme, statut, financeur', async function () {
      await on(async () => {
        const set = change => { Object.assign(V().state.settings, change); V().render(); }, all = () => [].concat(items().map(item => item.name), lists().ready.map(item => item.name), lists().signal.map(row => row.name), lists().none.map(row => row.name));
        set({ q: 'nouveau' }); assertDeepEqual(all(), ['NOUVEAU-A', 'NOUVEAU-B']);
        set({ q: 'acro-2030' }); assertDeepEqual(all(), ['ACRO'], 'le nom d\'UB Invest se cherche aussi');
        set({ q: '', prog: ['ORPH'] }); assertDeepEqual(all(), ['NOUVEAU-B']);
        set({ prog: [], statut: ['statut inconnu'] }); assertDeepEqual(all(), [], 'un nouveau projet n\'a pas de statut : il ne répond à aucun');
        set({ statut: [], fin: 'idex' }); assertDeepEqual(all().filter(name => /NOUVEAU|LIGNE|ACRO/.test(name)), [], 'l\'autre financeur');
        assertIncludes(all().join(), 'IDEXPROJET');
      });
    });
  });

  describe('Finance V2, import : chaque geste écrit, se dit et s\'annule (bout en bout)', function () {
    // Les gestes se lisent à l'écran : [groupe, numéro du bouton].
    let GESTURES = null;
    const gestures = async () => { if (!GESTURES) await on(async () => { GESTURES = items().flatMap(item => item.acts.map((act, i) => [item.id, i, act.kind, act.label])).filter(([, , kind]) => !['pick', 'row'].includes(kind)); }); return GESTURES; };
    it('le balayage trouve les gestes de chaque groupe', async function () {
      const kinds = new Set((await gestures()).map(([id]) => id.split(':')[0]));
      ['ligne', 'attend', 'nouveau', 'projet', 'nom', 'coupe', 'programme'].forEach(group => assertTrue(kinds.has(group), group));
    });

    it('accepté : la table a changé (ou le choix attend sa relecture), un message le dit, la ligne quitte la liste ; « Annuler » remet tout', async function () {
      this.timeout && this.timeout(60000);
      for (const [id, i, , label] of await gestures()) {
        await on(async () => {
          const before = await snap(), what = `${id} « ${label} »`;
          click(itemEl(id).querySelector(`[data-fv-do="${i}"]`));
          await settled(what);
          assertTrue(!toast().classList.contains('is-bad'), `${what} : ${toast().textContent}`);
          assertTrue(!/\(lot|dans l'import\)/.test(toast().textContent), `${what} : le lot ne se dit pas, « Annuler » suffit : ${toast().textContent}`);
          await waitFor(() => lists() && !items().some(item => item.id === id), `${what} : la ligne est réglée`, 6000);
          const again = toast().querySelector('[data-fv-again]'), after = await snap();
          if (/à relire/.test(toast().textContent)) { // un choix : rien n'est écrit, il attend dans « Prêts à écrire »
            assertEqual(after, before, `${what} : rien n'est écrit avant la relecture`); assertEqual(again.textContent, 'Relire'); click(again);
            assertEqual(IMP().state.list, 'ready'); assertTrue(lists().ready.some(item => id.includes(item.node)), what);
            return;
          }
          if (/choix gardé/.test(toast().textContent)) { // il reste un choix sur ce dossier : rien n'est écrit, il est encore dans « À régler », sous son autre question
            assertEqual(after, before, what); const node = id.slice(id.indexOf(':') + 1); assertTrue(items().some(item => item.node === node), `${what} : le dossier ne disparaît pas : ${items().map(item => item.id).join(', ')}`); return;
          }
          assertTrue(after !== before, `${what} : la table n'a pas changé`);
          assertTrue(!!again && again.textContent === 'Annuler', `${what} : « Annuler » à côté du message : ${toast().textContent}`);
          click(again); await waitFor(() => toast() && /^Annulé|Annulé :/.test(T().norm(toast().textContent)), `${what} : annulé (${toast() && toast().textContent})`, 9000);
          await waitFor(() => lists() && items().some(item => item.id === id), `${what} : la ligne est de nouveau à régler`, 6000);
          assertEqual(await snap(), before, `${what} : tout est comme avant`);
        });
      }
    });

    it('refusé par Grist : la raison exacte, « Réessayer », rien d\'écrit, la ligne est toujours là', async function () {
      this.timeout && this.timeout(60000);
      for (const [id, i, kind, label] of await gestures()) {
        await on(async () => {
          const before = await snap(), what = `${id} « ${label} »`;
          await refused(async () => {
            click(itemEl(id).querySelector(`[data-fv-do="${i}"]`)); await settled(what);
            if (!toast().classList.contains('is-bad')) { assertTrue(kind === 'fix' && /à relire|choix gardé/.test(toast().textContent), `${what} : refusé sans le dire : ${toast().textContent}`); return; }
            assertIncludes(toast().textContent, 'Non écrit'); assertTrue(toast().textContent.length > 45, `${what} : la raison : ${toast().textContent}`);
            assertTrue(!!toast().querySelector('[data-fv-again]'), `${what} : Réessayer`); assertTrue(!!itemEl(id), `${what} : la ligne est toujours là`);
          });
          assertEqual(await snap(), before, `${what} : rien d'écrit`);
        });
      }
    });

    it('« Rattacher à… » : une recherche, le projet choisi attend sa relecture ; sans N° OPE, le lien s\'écrit tout de suite ; Échap et un clic ailleurs ferment', async function () {
      await on(async () => {
        const opener = name => itemEl(items().find(item => item.name === name).id).querySelector('[data-fv-pop]'), pop = () => document.getElementById('fv-pop');
        click(opener('NOUVEAU-A')); assertTrue(!pop().hidden);
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); assertTrue(pop().hidden, 'Échap');
        click(opener('NOUVEAU-A')); click(root().querySelector('.fv-lhead')); assertTrue(pop().hidden, 'un clic ailleurs');
        click(opener('Cellule du vivant')); assertEqual(T().norm(pop().querySelector('.fv-opt b').textContent), 'Cellules du vivant', 'ce qui lui ressemble d\'abord'); click(opener('Cellule du vivant'));
        const choose = async (name, project) => { click(opener(name)); const q = document.getElementById('fv-popq'); q.value = project; q.dispatchEvent(new Event('input', { bubbles: true })); assertEqual(pop().querySelectorAll('.fv-opt').length, 1, 'la recherche filtre'); click(pop().querySelector('.fv-opt')); await settled(name); };
        const before = await snap();
        await choose('NOUVEAU-A', 'beta');
        assertIncludes(toast().textContent, 'NOUVEAU-A est BETA'); assertEqual(await snap(), before, 'rien n\'est écrit avant la relecture');
        await waitFor(() => !items().some(item => item.name === 'NOUVEAU-A'), 'réglé'); V().state.toast = null; V().render();
        await choose('Suivi des zoonoses', 'beta');
        assertTrue(!toast().classList.contains('is-bad'), toast().textContent); assertTrue(await snap() !== before, 'le lien est écrit');
      });
    });

    it('« Relire les N » ne crée rien : les nouveaux projets passent dans « Prêts à écrire » ; écrits, ils y étaient tous et rien qu\'eux', async function () {
      await on(async () => {
        const before = await snap(), bulk = root().querySelector('[data-fv-bulk="nouveau"]');
        assertEqual(bulk.textContent, 'Relire les 2', 'le dossier sans N° OPE n\'est pas du lot : l\'import ne l\'écrit pas');
        click(bulk); await settled('Relire');
        assertEqual(await snap(), before); assertEqual(IMP().state.list, 'ready');
        assertDeepEqual(lists().ready.map(item => item.name), ['NOUVEAU-A', 'NOUVEAU-B', 'PRET']);
        assertTrue(root().querySelector('[data-fv-write]').disabled, 'pas d\'écriture sans relecture');
        const shown = lists().ready.flatMap(item => item.changes.map(change => change.after)), ack = () => document.getElementById('fv-ack');
        ack().checked = true; ack().dispatchEvent(new Event('change', { bubbles: true }));
        assertTrue(ack().checked && !root().querySelector('[data-fv-write]').disabled);
        V().state.toast = null; window.__TEST_CALLS__.length = 0;
        click(root().querySelector('[data-fv-write]')); await settled('Écrire');
        assertIncludes(toast().textContent, '3 projets écrits');
        const calls = T().dataWrites(), projects = (await window.grist.docApi.fetchTable('Projets')).Acronyme;
        ['NOUVEAU-A', 'NOUVEAU-B'].forEach(name => { assertEqual(projects.filter(item => item === name).length, 1, name); assertTrue(shown.includes(name), `${name} était montré`); });
        const touched = JSON.stringify(calls); ['LIGNE', 'ATTEND', 'ACRO-2030', 'Cellule du vivant'].forEach(name => assertTrue(!touched.includes(name), `${name} n'est pas de ce lot : ${touched}`));
        await waitFor(() => lists() && !lists().ready.length, 'plus rien à écrire');
        assertIncludes(root().querySelector('.fv-done').textContent, 'Rien à écrire');
      });
    });
  });

  describe('Finance V2, import : relire, puis écrire', function () {
    const ack = () => { const box = document.getElementById('fv-ack'); box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); };
    it('ce qui est montré est ce qui part : chaque valeur « Après » est dans l\'écriture, chaque colonne écrite est montrée', async function () {
      await on(async () => {
        const plan = IH().planOf(lists().readyKeys), changes = lists().ready.flatMap(item => item.changes);
        const cols = [].concat(plan.phase1, plan.phase2).flatMap(op => Object.keys(op.fields)).filter(col => !/^Attribue_\d{4}$/.test(col) && !window.ImportHistoriqueLogic.AMOUNT_META.includes(col));
        assertTrue(cols.length > 0, 'le plan écrit quelque chose');
        const same = [].concat(plan.phase1, plan.phase2).flatMap(op => Object.entries(op.fields).filter(([col, value]) => op.before && String(op.before[col] || '') === String(value || '')).map(([col]) => col));
        assertEqual(changes.filter(change => change.field !== 'Attribué par exercice').length, cols.length - same.length, JSON.stringify({ changes, cols }));
        const end = changes.find(change => change.field === 'Fin OPE'); assertDeepEqual([end.before, end.after], ['30/06/2026', '31/12/2027']);
        click(tab('list-tab', 'ready')); const text = T().norm(root().querySelector('.fv-lists').textContent); changes.forEach(change => assertIncludes(text, T().norm(change.after)));
      });
    });

    it('le plan change après la lecture : la coche tombe ; et si la page n\'a pas suivi, l\'import refuse d\'écrire et le dit', async function () {
      await on(async () => {
        click(tab('list-tab', 'ready')); ack(); assertTrue(document.getElementById('fv-ack').checked);
        const read = IMP().state.read, key = lists().readyKeys[0];
        await IH().applyChoices('autre fin', stores => { stores.decisions.set(items().find(item => item.name === 'NOUVEAU-A').node, { mode: 'new' }); return true; });
        V().render(); assertTrue(!document.getElementById('fv-ack').checked, 'la liste n\'est plus celle qui a été relue');
        const refusal = await IH().writeReadyNow([key], read + 'x'); assertEqual(refusal.ok, false); assertIncludes(refusal.message, 'relisez'); assertDeepEqual(T().dataWrites(), []);
      });
    });

    it('écrire quelques projets garde le « nouveau projet » choisi pour les autres', async function () {
      await on(async () => {
        const key = name => items().find(item => item.name === name).node, a = key('NOUVEAU-A'), b = key('NOUVEAU-B');
        await IH().applyChoices('nouveaux', stores => { [a, b].forEach(one => stores.decisions.set(one, { mode: 'new' })); return true; });
        const outcome = await IH().writeReadyNow([a]); assertTrue(outcome.ok, outcome.message);
        assertEqual((IH().state.decisions.get(b) || {}).mode, 'new', 'le choix fait pour l\'autre est gardé'); assertTrue(!(IH().state.decisions.get(a) || {}).mode || IH().state.decisions.get(a).mode !== 'new', 'celui qui est écrit est oublié');
      });
    });
  });

  describe('Finance V2, import : l\'envoi, le BO, les notes', function () {
    it('« Lire l\'envoi » : ses lignes sont toutes comptées, une fois ; son total est celui du tableau, à l\'euro', async function () {
      await on(async () => {
        click(root().querySelector('[data-fv-read]'));
        const rows = Array.from(root().querySelectorAll('.fv-envoi tbody tr')).map(tr => Array.from(tr.children).map(cell => T().norm(cell.textContent))), n = i => T().number(rows[i][1]), eur = i => T().number(rows[i][2]);
        assertDeepEqual(rows.map(row => row[0]), ['OPE dans Grist et financements sans N° OPE', 'OPE pas encore dans Grist', 'Total InnovationS du Dashboard, à comparer au site UB Invest filtré sur InnovationS', 'Autre financeur, hors filtres']);
        assertEqual(n(0) + n(1), n(2)); assertEqual(eur(0) + eur(1), eur(2)); assertEqual(eur(2), T().model().totals.shown.att, 'le même chiffre que l\'en-tête du Dashboard : les OPE pas encore dans Grist y sont');
        const sent = (await window.grist.docApi.fetchTable('Import_Financements')); assertEqual(n(2) + n(3), sent.id.length); assertEqual(eur(2) + eur(3), sent.Montant_attribue.reduce((a, b) => a + b, 0));
      });
    });

    it('BO : l\'écart avec l\'OPE est dit, « Voir la ligne » l\'ouvre dans le Dashboard ; l\'écran prêté retourne à la page d\'import', async function () {
      await on(async () => {
        click(tab('source-tab', 'bo')); await waitFor(() => root().querySelector('[data-fv-host="bo"] #ih-fd-pick'), 'le vrai écran BO', 6000);
        assertIncludes(T().norm(tab('source-tab', 'bo').textContent), '1 écart'); assertIncludes(T().norm(root().querySelector('.fv-lists').textContent), 'RETARD');
        assertTrue(!root().querySelector('#ih-root .ih-tabs, #ih-root [data-ih-tab]'), 'sans les onglets de sa page');
        click(root().querySelector('[data-fv-show]'));
        assertEqual(tab('tab', 'dash').getAttribute('aria-selected'), 'true'); assertTrue(root().querySelector('tr.is-open').textContent.includes('RETARD'));
        assertTrue(!!document.querySelector('#view-import-historique #ih-root') || !document.querySelector('#fv-root #ih-root'), 'l\'écran est rendu'); assertEqual(IH().state.tab, 'ubinvest');
      });
    });

    it('« Autre case à choisir » : la vraie ligne de l\'import s\'ouvre dans la page, et se referme', async function () {
      const fill = (add, spent) => { situations(add, spent); add('ILLISIBLE', Object.assign({ att: 700, l: { Date_fin_OPE: null }, e: { Date_fin: 'pas une date' } }, spent)); };
      await T().on(T().tables(fill), async () => {
        await openImport();
        const item = items().find(one => one.group === 'case'); if (!item) { assertTrue(IH().state.table.rows.every(row => !row.anomalies || items().some(one => one.node === row.key)), 'chaque dossier à régler a sa ligne'); return; }
        click(itemEl(item.id).querySelector('[data-fv-do]')); await waitFor(() => root().querySelector('.fv-host #ih-root .ih-t'), 'sa ligne', 6000);
        click(itemEl(item.id).querySelector('[data-fv-do]')); assertTrue(!root().querySelector('#ih-root'));
      });
    });

    it('chaque dossier que l\'import dit « à régler » a sa ligne ici, dans un groupe ou un autre', async function () {
      await on(async () => { IH().state.table.rows.filter(row => row.anomalies && !row.later && row.state !== 'skip').forEach(row => assertTrue(items().some(item => item.node === row.key) || lists().signal.length > 0, row.key)); });
    });

    it('notes : les mêmes textes que la page Finance, dans les deux sens ; ouvrir n\'écrit rien ; un texte en cours reste', async function () {
      await T().on(null, async () => {
        window.__mockSetTable('Plan_engagement', { id: [1], Annee: [2026], Texte: ['Plan de la page Finance'] }); window.__mockSetTable('Suivi_RH', { id: [1], Texte: ['RH de la page Finance'] });
        window.CoreGrist.invalidateTable('Plan_engagement'); window.CoreGrist.invalidateTable('Suivi_RH'); window.__TEST_CALLS__.length = 0;
        click(tab('tab', 'notes')); const area = id => document.getElementById(id); await waitFor(() => area('fv-plan-text') && area('fv-rh-text'), 'les deux textes', 6000);
        assertEqual(area('fv-rh-text').value, 'RH de la page Finance'); click(root().querySelector('[data-fnp-year="2026"]')); assertEqual(area('fv-plan-text').value, 'Plan de la page Finance');
        assertDeepEqual(T().dataWrites(), [], 'ouvrir les notes n\'écrit rien'); assertTrue(document.getElementById('fv-bar').hidden, 'pas de filtre ici : rien ne se filtre');
        area('fv-plan-text').value = 'Écrit dans V2'; area('fv-plan-text').dispatchEvent(new Event('input', { bubbles: true }));
        V().render(); click(tab('tab', 'dash')); click(tab('tab', 'notes')); await waitFor(() => area('fv-plan-text') && area('fv-plan-text').value === 'Écrit dans V2', 'le texte en cours reste', 6000);
        click(root().querySelector('#fv-plan-root [data-fnp-save]')); await waitFor(async () => (await window.grist.docApi.fetchTable('Plan_engagement')).Texte[0] === 'Écrit dans V2', 'enregistré', 6000);
        await window.PlanEngagementPage.load(); window.PlanEngagementPage.chooseYear(2026); assertEqual(document.getElementById('plan-text').value, 'Écrit dans V2', 'la page Finance lit le même texte');
      });
    });
  });

  // Antoine, 23/12/2026 : « est-ce que la V2 permettra aussi d'accéder à une vue contrôle de gestion côte à côte pour vérifier l'arborescence ? »
  describe('Finance V2, Structure : l\'arbre de Grist et celui d\'UB Invest, côte à côte', function () {
    const STR = () => window.FinanceV2Structure, tree = () => STR().shown(), rows = () => tree().groups.flatMap(group => group.rows), byName = name => rows().find(row => [row.grist && row.grist.name, row.ub && row.ub.name].includes(name));
    const lineOf = name => root().querySelector(`[data-fv-srow="${CSS.escape(byName(name).id)}"]`);
    // En plus des situations de l'import : ce qui n'est pas un écart sans être « le même » (attribué sans N° OPE, OPE payée par deux financeurs).
    const structTables = () => {
      const data = T().tables((add, spent) => { situations(add, spent); add('ATTENTE', { att: 75000, ligne: null, bare: true }); add('COFINANCE', Object.assign({ att: 5000, ligne: 8000 }, spent)); });
      const line = data.Import_Financements.find(row => row.Projet === 'COFINANCE'); data.Import_Financements.push(Object.assign({}, line, { id: 900, Financeur: 'IdEx', Montant_attribue: 3000, Attribue_2025: 3000 }));
      return data;
    };
    const onStruct = (run, options) => T().on(structTables(), async () => { click(tab('tab', 'struct')); await waitFor(() => tree() && root().querySelector('.fv-struct'), 'les deux arbres', 6000); await run(); }, Object.assign({ schema: true }, options));

    it('rien n\'est oublié, rien n\'est dit deux fois : chaque projet du dernier envoi à droite, chaque ligne du Dashboard à gauche, une fois ; ouvrir n\'écrit rien', async function () {
      await onStruct(async () => {
        const left = rows().filter(row => row.grist).map(row => row.grist.name), right = rows().filter(row => row.ub).map(row => row.ub.name);
        assertEqual(new Set(right).size, right.length); assertEqual(new Set(left).size, left.length, left.join(', '));
        const sent = await window.grist.docApi.fetchTable('Import_Financements');
        assertDeepEqual(right.slice().sort(), Array.from(new Set(sent.Projet.filter((name, i) => sent.Financeur[i] === 'InnovationS'))).sort());
        T().model().scoped.filter(row => row.projects.length).forEach(row => assertTrue(left.includes(row.name), `« ${row.name} » du Dashboard n'est pas à gauche`));
        assertDeepEqual(T().dataWrites(), []);
      });
    });

    it('les totaux : UB Invest = le total de l\'envoi pour ce financeur, à l\'euro ; chaque programme = la somme de ses lignes, à l\'écran comme dans le calcul', async function () {
      await onStruct(async () => {
        const sent = await window.grist.docApi.fetchTable('Import_Financements'), total = sent.Montant_attribue.reduce((sum, value, i) => sum + (sent.Financeur[i] === 'InnovationS' ? value : 0), 0);
        assertEqual(tree().u, total); assertEqual(T().number(root().querySelectorAll('.fv-chain .fv-amt')[1].textContent), total);
        click(root().querySelector('[data-fv-sfold]')); root().querySelectorAll('.fv-g > td:nth-child(2), .fv-r > td:nth-child(2), .fv-chain th:nth-child(2)').forEach(el => assertTrue(el.title.startsWith('Source : Grist, ligne OPE'), el.title)); root().querySelectorAll('.fv-g > td:nth-child(4), .fv-r > td:nth-child(4), .fv-chain th:nth-child(4)').forEach(el => assertTrue(el.title.startsWith('Source : UB Invest, '), el.title));
        tree().groups.forEach(group => { ['g', 'u'].forEach(side => { const own = group.rows.map(row => row[side === 'g' ? 'grist' : 'ub']).filter(Boolean).reduce((sum, item) => sum + (item.att || 0), 0); assertEqual(group[side] || 0, own, `${group.name} ${side}`); }); });
      });
    });

    it('chaque écart est dit du bon mot, en face de son vis-à-vis ; une ligne sans écart a sa coche ; le compteur, « Montrer » et les lignes sont les mêmes', async function () {
      await onStruct(async () => {
        const says = name => byName(name).gaps.map(gap => gap.label);
        assertDeepEqual(['BETA', 'LIGNE', 'NOUVEAU-A', 'ACRO', 'ABSENTE', LONG].map(says), [[], ['Ligne OPE pas à jour'], ['Absent de Grist'], ['Acronyme différent'], ['Pas dans l\'envoi'], ['Acronyme coupé']]);
        assertEqual(byName('ACRO').ub.name, 'ACRO-2030', 'les deux noms sont sur la même ligne'); assertTrue(says('ATTEND').length > 0); assertEqual(byName('ATTEND').grist.name, 'ATTEND', 'à confirmer : le projet de Grist est en face');
        assertEqual(byName('NOUVEAU-A').grist, null); assertEqual(byName('ABSENTE').ub, null);
        const programme = tree().groups.find(group => group.gap); assertEqual(programme.gap.label, 'Programme différent');
        click(root().querySelector('[data-fv-sfold]'));
        rows().forEach(row => { const cell = root().querySelector(`[data-fv-srow="${CSS.escape(row.id)}"] .fv-do`); if (row.gaps.length) assertTrue(!!cell.querySelector('button'), `${row.id} : un écart sans bouton`); else assertTrue(!!cell.querySelector('.is-ok') !== !!row.wait && !!cell.querySelector('button') === !!(row.wait && row.wait.show), row.id); });
        const n = Number(root().querySelectorAll('.fv-chain .fv-amt')[2].textContent); assertEqual(n, rows().filter(row => row.gaps.length).length + tree().groups.filter(group => group.gap).length);
        click(root().querySelector('[data-fv-sgaps]')); assertEqual(root().querySelectorAll('tr[data-fv-srow]').length + root().querySelectorAll('.fv-g .fv-do button').length, n, '« Montrer » : exactement ces lignes'); assertEqual(root().querySelectorAll('tr[data-fv-srow] .is-ok').length, 0);
        click(root().querySelector('[data-fv-sgaps]')); assertTrue(root().querySelectorAll('tr[data-fv-srow] .is-ok').length > 0, 'et retour');
      });
    });

    it('jamais de coche si les deux montants ne sont pas les mêmes : la raison est dite en gris, sans compter comme un écart ; sans ligne OPE dans Grist, « — » et jamais 0', async function () {
      await onStruct(async () => {
        click(root().querySelector('[data-fv-sfold]')); let ticks = 0;
        root().querySelectorAll('tr[data-fv-srow]').forEach(tr => { if (!tr.querySelector('.is-ok')) return; ticks += 1; assertEqual(T().norm(tr.children[1].textContent), T().norm(tr.children[3].textContent), T().norm(tr.textContent)); });
        assertTrue(ticks > 0); const cells = name => Array.from(lineOf(name).children).map(td => T().norm(td.textContent));
        assertDeepEqual([cells('ATTENTE')[1], cells('ATTENTE')[3], cells('ATTENTE')[4]], ['—', '75 000', 'Sans N° OPE']); assertDeepEqual([cells('COFINANCE')[1], cells('COFINANCE')[3], cells('COFINANCE')[4]], ['8 000', '5 000', 'OPE cofinancée']);
        assertEqual(cells('ATTEND')[1], '—'); assertTrue(byName('ATTEND').gaps[0].label !== 'À confirmer', 'le fait précis d\'abord');
        rows().filter(row => row.grist && row.grist.att === 0).forEach(row => assertTrue(row.funds.some(fund => fund.grist), `${row.grist.name} : 0 sans ligne OPE`));
      });
    });

    it('programme écrit autrement : c\'est le nom d\'UB Invest qui diffère qui s\'affiche, et « Régler » ouvre ce programme-là', async function () {
      await onStruct(async () => {
        const at = tree().groups.find(group => group.gap); assertEqual(at.ub, 'FARE Aquitaine'); assertEqual(at.grist, 'FARE');
        click(root().querySelector('.fv-g .fv-do [data-fv-sfix]')); await waitFor(() => root().querySelector('.fv-g + .fv-d [data-fv-item]'), 'ses gestes', 8000);
        assertEqual(root().querySelector('.fv-g + .fv-d [data-fv-item]').dataset.fvItem, 'programme:p|FARE Aquitaine'); assertTrue(!!root().querySelector('.fv-g + .fv-d [data-fv-do]'));
      });
    });

    it('une ligne s\'ouvre sur ses financements, face à face, et se referme ; un clic sur la ligne suffit', async function () {
      await onStruct(async () => {
        click(root().querySelector('[data-fv-sfold]')); click(lineOf('LIGNE').querySelector('td:nth-child(2)'));
        const next = lineOf('LIGNE').nextElementSibling; assertTrue(next.classList.contains('fv-sf')); assertDeepEqual(Array.from(next.children).slice(0, 4).map(td => T().norm(td.textContent)), ['OPE-2025-0002InnovationS', '60 000', 'OPE-2025-0002InnovationS · CRB / SO', '99 000']);
        click(lineOf('LIGNE').querySelector('[data-fv-stoggle]')); assertTrue(!lineOf('LIGNE').nextElementSibling.classList.contains('fv-sf'));
      });
    });

    // Fil expert, 23/12/2026 : on règle où l'on voit l'écart. « Régler » n'envoie plus dans un autre onglet.
    it('« Régler » ouvre les gestes SOUS la ligne, pour chaque ligne qui en a un ; un seul volet à la fois, « Refermer » le referme, rien n\'est écrit en l\'ouvrant', async function () {
      await onStruct(async () => {
        click(root().querySelector('[data-fv-sfold]'));
        const names = rows().filter(row => lineOfSafe2(row).querySelector('[data-fv-sfix]')).map(row => row.id); assertTrue(names.length >= 5, `${names.length} lignes à régler`);
        const before = await snap();
        for (const id of names) {
          const at = () => root().querySelector(`[data-fv-srow="${CSS.escape(id)}"]`), below = () => at().nextElementSibling;
          if (!at().querySelector('[data-fv-sfix]')) continue; // une fois l'import lu, un choix déjà gardé n'est plus « à régler » : il se relit
          click(at().querySelector('[data-fv-sfix]')); await waitFor(() => below().classList.contains('fv-d') && below().querySelector('button'), `${id} : ses gestes`, 8000);
          assertEqual(root().querySelectorAll('.fv-d').length, 1, 'un seul volet'); assertEqual(tab('tab', 'struct').getAttribute('aria-selected'), 'true', 'on reste dans Structure');
          assertEqual(T().norm(at().querySelector('[data-fv-sfix]').textContent), 'Refermer');
        }
        click(root().querySelector('[data-fv-sfix][aria-expanded="true"]')); assertEqual(root().querySelectorAll('.fv-d').length, 0);
        assertEqual(await snap(), before, 'ouvrir n\'écrit rien');
      });
    });
    const lineOfSafe2 = row => root().querySelector(`[data-fv-srow="${CSS.escape(row.id)}"]`);

    it('un geste fait sous la ligne écrit dans Grist, se dit, et la ligne a sa coche ; refusé : la raison exacte et « Réessayer », la ligne n\'a pas bougé', async function () {
      const amount = async () => { const data = await window.grist.docApi.fetchTable('Lignes_OPE'); return data.Montant_attribue[data.N_OPE.indexOf('OPE-2025-0002')]; };
      const go = async () => { click(root().querySelector('[data-fv-sfold]')); click(lineOf('LIGNE').querySelector('[data-fv-sfix]')); await waitFor(() => lineOf('LIGNE').nextElementSibling.querySelector('[data-fv-do]'), 'le geste', 8000); return lineOf('LIGNE').nextElementSibling.querySelector('[data-fv-do]'); };
      await onStruct(() => T().withRefresh(async () => {
        const take = await go(); assertIncludes(T().norm(take.textContent), 'Prendre UB Invest'); assertEqual(await amount(), 60000); click(take); await settled('écrit');
        assertEqual(await amount(), 99000); assertFalse(toast().classList.contains('is-bad'), toast().textContent);
        await waitFor(() => lineOf('LIGNE').querySelector('.is-ok'), 'la coche', 8000); assertEqual(root().querySelectorAll('.fv-d').length, 0, 'le volet se referme avec l\'écart'); assertEqual(tab('tab', 'struct').getAttribute('aria-selected'), 'true');
      }));
      await onStruct(() => T().withRefresh(async () => {
        const take = await go();
        await refused(async () => { click(take); await settled('refusé'); });
        assertTrue(toast().classList.contains('is-bad')); assertIncludes(toast().textContent, 'Blocked by table update access rules'); assertIncludes(toast().textContent, 'Réessayer');
        assertEqual(await amount(), 60000); assertFalse(!!lineOf('LIGNE').querySelector('.is-ok')); assertTrue(lineOf('LIGNE').nextElementSibling.classList.contains('fv-d'), 'le geste est toujours là');
      }));
    });

    it('pas de coche si le Dashboard a quelque chose sur cette ligne : dit en gris, hors compteur, avec « Voir la ligne » ; « Signaler » prépare le message ; les filtres de la page valent ici', async function () {
      await onStruct(async () => {
        const set = change => { Object.assign(V().state.settings, change); V().render(); };
        click(root().querySelector('[data-fv-sfold]'));
        const said = rows().filter(row => row.wait && row.wait.show); assertTrue(said.length > 0, 'le jeu a une fiche ≠ attribué dont la ligne OPE est juste');
        said.forEach(row => assertTrue(!row.gaps.length && !!lineOfSafe2(row).querySelector('.fv-do .fv-mu') && !!lineOfSafe2(row).querySelector('[data-fv-show]'), row.id));
        rows().forEach(row => { if (lineOfSafe2(row).querySelector('.is-ok') && row.row) assertTrue(!row.row.issue || row.row.issue.grey, `${row.id} : ✓ ici, « ${row.row.issue && row.row.issue.label} » dans le Dashboard`); });
        click(lineOf('ABSENTE').querySelector('[data-fv-mail]')); assertIncludes(document.getElementById('fv-mail').textContent, 'ABSENTE'); document.getElementById('fv-mail').querySelector('[data-cp-cancel]').click();
        set({ q: 'nouveau' }); assertDeepEqual(rows().map(row => row.ub.name), ['NOUVEAU-A', 'NOUVEAU-B']); set({ q: '', prog: ['ORPH'] }); assertDeepEqual(rows().map(row => row.ub.name), ['NOUVEAU-B']);
        set({ prog: [], fin: 'idex' }); assertDeepEqual(rows().map(row => row.ub && row.ub.name), ['COFINANCE', 'IDEXPROJET']); set({ q: 'rien de tel', fin: 'inn' }); assertTrue(!!root().querySelector('.fv-empty [data-fv-clear]'));
      });
    });
    const lineOfSafe = name => root().querySelector(`[data-fv-srow="${CSS.escape(byName(name).id)}"]`);
  });
})();
