/**
 * Non-regression suite : « Finance V2 », la nouvelle page Finance à côté de l'actuelle — 23/12/2026.
 *
 * Antoine, sur la maquette : « ok pour la maquette, pour être non destructif, peux-tu me créer un onglet en haut financeV2 sans toucher à l'autre ? comme ça j'ai le temps de bien tester en
 * profondeur […] Les données sont connectées des deux côtés proprement. »
 *
 * LES RÈGLES :
 *  1. MÊMES CHIFFRES : à filtre égal, chaque total de Finance V2 est celui que le Contrôle de gestion affiche, à l'euro ; un montant qui change dans le dernier envoi bouge des deux côtés, un envoi
 *     plus ancien ne compte pas.
 *  2. L'AUTRE PAGE NE BOUGE PAS : aucun réglage de l'une ne passe à l'autre ; ouvrir Finance V2 n'écrit rien ; seuls ses propres réglages s'écrivent, dans sa colonne, au premier changement.
 *  3. UNE ligne, UNE chose à faire : la plus en amont de la chaîne ; ce qui s'écrit a un bouton qui écrit, ce qui se signale a un message à copier, un retard est gris. Jamais d'impasse.
 *  4. Un montant pas reçu est « — », jamais 0 ; rien n'est comparé sur une vue par exercice.
 *  5. Tout bouton qui écrit est essayé de bout en bout : la table a changé ET un message le dit ; refusé, la raison exacte et « Réessayer ».
 */
(function () {
  'use strict';

  const K = () => window.__cgKit, L = () => window.DashboardLogic, F = () => window.FinanceV2Logic, V = () => window.FinanceV2Page, P = () => window.DashboardPage;
  const byId = id => document.getElementById(id), root = () => byId('fv-root'), norm = text => String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
  const NOW = 2026, TODAY = '2026-12-23', UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  const PROGRAMMES = [{ id: 1, Programme: 'FARE', Axe_InnovationS: 'Axe 1' }, { id: 2, Programme: 'ORPH', Axe_InnovationS: 'Axe 2' }];

  // Un document où chaque situation existe une fois : fiche (Grist), ligne OPE (Grist), dernier envoi (UB Invest), Import BO.
  // `fill(add)` : d'autres situations (tests/suite-finance-v2-import.js), avec le même outil.
  function tables(fill) {
    const k = K(), projets = [], lignes = [], lines = [], bo = [];
    let id = 0;
    const add = (name, o) => {
      id += 1;
      const code = o.code || `OPE-2025-${String(id).padStart(4, '0')}`, hasLine = o.ligne !== null;
      if (o.projet !== false) projets.push(k.proj(id, name, Object.assign({ Programme: o.prog || 1, Ligne_OPE: hasLine ? ['L', id] : null, c2025_M10_Fonctionnement: o.fiche === undefined ? o.att : o.fiche }, o.p)));
      if (hasLine) lignes.push(k.lg(id, code, Object.assign({ Montant_attribue: o.ligne === undefined ? o.att : o.ligne, Consomme_AE: o.ae || 0, totalCPConsomme: o.cp || 0, Date_ouverture_OPE: UTC(2025, 1, 1) }, o.l)));
      if (o.sent !== false && !o.bare) lines.push(k.exp(id, o.nom || name, code, o.fin || 'InnovationS', Object.assign({ Programme: o.progUb || (o.prog === 2 ? 'ORPH' : 'FARE'), Montant_attribue: o.att, Attribue_2025: o.att, Installe: o.inst === undefined ? o.att : o.inst, Consomme_AE: o.ae || 0, Consomme_CP: o.cp || 0, Date_debut: UTC(2025, 1, 1) }, o.e)));
      if (o.bare) lines.push(k.exp(id, o.nom || name, '', 'InnovationS', { Programme: 'FARE', Montant_attribue: o.att, Attribue_2025: o.att }));
      Object.entries(o.bo || {}).forEach(([year, [ae, cp]]) => bo.push({ id: bo.length + 1, Code_operation: code, Exercice: Number(year), AE_consomme: ae, CP_consomme: cp, Donnees_au: UTC(2026, 12, 1) }));
    };
    const spent = { ae: 500, cp: 200, bo: { 2025: [300, 100], 2026: [200, 100] } };
    if (fill) fill(add, spent); else {
    add('BETA', Object.assign({ att: 1000 }, spent));                                                    // rien à dire
    add('LIGNE', Object.assign({ att: 99999, fiche: 99999, ligne: 60000 }, spent));                      // la copie de Grist n'est plus celle du dernier envoi
    add('SANSOPE', { att: 0, fiche: 5000, ligne: null, sent: false });                                    // un budget, aucune OPE nulle part
    add('ATTEND', { att: 7000, ligne: null });                                                            // son OPE est dans l'envoi, pas encore dans Grist
    add('BUDGET', Object.assign({ att: 3000, fiche: 2000 }, spent));                                      // fiche ≠ attribué
    add('INSTALLE', Object.assign({ att: 5000, inst: 4000 }, spent));                                     // installé ≠ attribué
    add('ENGAGE', { att: 1000, ae: 1500, cp: 200, bo: { 2026: [1500, 200] } });                          // engagé > attribué
    add('PAYE', { att: 9000, ae: 300, cp: 800, bo: { 2026: [300, 800] } });                              // payé > engagé
    add('ABSENTE', { att: 4000, sent: false });                                                           // N° OPE que le dernier envoi ne porte pas
    add('IDEXPROJET', Object.assign({ att: 2500, fin: 'IdEx', l: { Bailleur: ['L', 2] }, prog: 2 }, spent)); // l'autre financeur
    add('NEGATIF', Object.assign({ att: -800, fiche: 500, ligne: -800, prog: 2 }, {}));                   // une recette d'un autre programme, tenue par un petit budget de fiche (sans lui, masquée, l'OPE n'est pas listée du tout : R4, 23/12)
    add('SUITE', Object.assign({ att: 1200, p: { Type_projet: 'Prolongation' } }, spent));               // prolongation sans projet parent
    add('SANSNUMERO', { att: 6000, ligne: null, bare: true });                                            // attribué sans N° OPE
    add('ORPHELINE', Object.assign({ att: 1300, projet: false }, spent));                                 // une OPE sans projet
    add('RETARDAE', { att: 8000, ae: 1000, cp: 1000, bo: { 2025: [1000, 1000] } });                      // rien d'engagé cette année
    add('RETARDCP', { att: 8000, ae: 2000, cp: 500, bo: { 2025: [500, 500], 2026: [1500, 0] } });        // engagé, rien de payé cette année
    add('CLOTURE', { att: 8000, ae: 1000, cp: 1000, bo: { 2025: [1000, 1000] }, p: { Statut_operationnel_projet: 'Clôturé' } }); // projet fermé : aucun retard
    add('PASRECU', { att: 1100, inst: null, e: { Consomme_AE: null, Consomme_CP: null } });               // installé et consommés pas reçus
    }
    return { Projets: projets, Programmes: PROGRAMMES, Lignes_OPE: lignes, Import_Financements: lines, Depenses_OPE: bo, Import_Journal: [], Grands_Programmes: [{ id: 1, Nom: 'InnovationS', Grand_Programme: 'InnovationS' }, { id: 2, Nom: 'Idex', Grand_Programme: 'Idex' }] };
  }
  const columnar = rows => K().columnar(rows);

  // Le vrai chemin : les tables dans Grist, l'application qui les lit, puis la page affichée.
  async function load(extra, options) {
    const data = Object.assign(tables(), extra || {});
    Object.entries(data).forEach(([name, rows]) => window.__mockSetTable(name, columnar(rows.length ? rows : [{ id: 1 }])));
    if (!data.Import_Journal.length) window.__mockSetTable('Import_Journal', { id: [], Lot: [] });
    window.__mockSetTable('_grist_Tables', { id: [1], tableId: ['Projets'] });
    window.__mockSetTable('_grist_Tables_column', { id: [], parentId: [], colId: [], type: [], widgetOptions: [], description: [] });
    if (options && options.schema) K().setSchema(data); // comme dans le vrai Grist : ses colonnes sont connues (sans cela, l'import n'écrit aucune colonne de Projets)
    if (!(options && options.keepPrefs)) window.__mockSetTable('Preferences_Widget', { id: [], Utilisateur: [] });
    window.CoreGrist.invalidateTable('Preferences_Widget'); await window.CoreGrist.loadColumnDescriptions();
    Object.entries(await window.CoreGrist.loadAllTables()).forEach(([name, rows]) => window.CoreState.setTable(name, rows));
    P().resetState(); P().resetPrefsRow(); window.ControlGestionPage.resetState(); window.ImportHistoriquePage.resetState(); V().resetState(); if (window.ParentCheckUI) window.ParentCheckUI._reset();
    window.__TEST_CALLS__.length = 0;
  }
  const show = view => document.querySelectorAll('.view').forEach(el => el.classList.toggle('hidden', el.id !== view));
  async function open(extra, options) {
    await load(extra, options);
    show('view-finance-v2');
    await waitFor(() => V().state.status !== 'idle' && V().state.status !== 'loading' && !!root().querySelector('.fv-table, .fv-empty b'), 'Finance V2 affichée', 6000);
  }
  const unfold = () => { const all = root().querySelector('[data-fv-fold]'); if (/déplier/.test(all.textContent)) click(all); };
  function leave() { V().resetState(); P().resetState(); window.ControlGestionPage.resetState(); byId('view-finance-v2').classList.add('hidden'); document.querySelectorAll('.fv-mail').forEach(el => el.remove()); }
  const on = async (extra, run, options) => { await open(extra, options); try { unfold(); await run(); } finally { leave(); } };
  const model = () => V().state.model, rowOf = name => model().scoped.find(row => row.name === name || row.name.startsWith(name)), trOf = name => root().querySelector(`[data-fv-row="${CSS.escape(rowOf(name).id)}"]`);
  const doing = name => trOf(name).querySelector('.fv-do'), detail = name => { if (!trOf(name).classList.contains('is-open')) click(trOf(name).querySelector('[data-fv-toggle-row]')); return trOf(name).nextElementSibling; };
  const toast = () => norm((byId('fv-toast') || {}).textContent);
  const number = text => (/\d/.test(text) ? (/^\s*[−-]/.test(text) ? -1 : 1) * Number(String(text).replace(/[^\d]/g, '')) : null);
  const heads = () => Array.from(root().querySelectorAll('.fv-chain .fv-amt')).slice(0, 5).map(el => number(norm(el.textContent)));
  const writes = () => window.__TEST_CALLS__.flatMap(call => call.actions || [call]).map(action => (Array.isArray(action) ? { type: action[0], table: action[1], id: action[2], fields: action[3] } : action)).filter(call => /^(Bulk)?(Add|Update|Remove)Record$|^(Add|Remove|Modify)(Column|Table)$/.test(call.type));
  const dataWrites = () => writes().filter(call => /Record$/.test(call.type) && !/^(Import_Journal|Import_Lots|Preferences_Widget|_grist)/.test(call.table));
  const gristRow = async (table, id) => { const data = await window.grist.docApi.fetchTable(table), at = data.id.indexOf(id); return Object.keys(data).reduce((acc, col) => Object.assign(acc, { [col]: data[col][at] }), {}); };
  const withRefresh = async run => { window.addEventListener('project-created', window.SuiviApp.refreshAfterProjectSaved); try { await run(); } finally { window.removeEventListener('project-created', window.SuiviApp.refreshAfterProjectSaved); } };
  // Une écriture refusée par Grist, avec ses mots.
  async function refused(run) {
    const api = window.grist.docApi, original = api.applyUserActions;
    api.applyUserActions = function (actions) { return JSON.stringify(actions).includes('"Lignes_OPE"') ? Promise.reject(new Error('Blocked by row update access rules')) : original.apply(api, arguments); };
    try { await run(() => { api.applyUserActions = original; }); } finally { api.applyUserActions = original; }
  }
  // Le modèle seul, à une date fixe (les retards se jugent sur l'exercice en cours).
  const rawOf = data => {
    const L0 = L(), rows = data.Import_Financements, lots = data.Import_Lots || [], latest = L0.latestExport ? L0.latestExport(rows, lots) : null;
    return { projets: data.Projets, programmes: data.Programmes, lignes: data.Lignes_OPE, depenses: data.Depenses_OPE, grands: data.Grands_Programmes, refNames: {}, exportRaw: latest ? latest.lines : rows.filter(row => row.N_OPE), noOpeRaw: L0.noOpeLinesRaw(rows, lots) };
  };
  window.__fvKit = { tables, load, open, leave, on, show, model, rowOf, toast, writes, dataWrites, gristRow, withRefresh, refused, click, norm, root, byId, UTC, number };
  const build = (settings, options) => F().build(rawOf(tables()), F().clean(settings || {}), Object.assign({ now: NOW, today: TODAY }, options || {}));
  const issues = built => Object.fromEntries(built.every.map(row => [row.name.split(' ·')[0], row.issue ? row.issue.key : '']).sort());
  const sorted = object => Object.fromEntries(Object.entries(object).sort());

  const S = window; // raccourci des modules du widget dans les tests de page

  describe('Finance V2 : une ligne par OPE, une chose à faire, la plus en amont de la chaîne (règles pures)', function () {
    it('chaque situation donne SA chose à faire ; rien à dire = rien', function () {
      assertDeepEqual(issues(build({ fin: 'both' })), sorted({
        BETA: '', LIGNE: 'ligne', SANSOPE: 'sans-ope', ATTEND: 'attend', BUDGET: 'budget', INSTALLE: 'install', ENGAGE: 'ae', PAYE: 'cp', ABSENTE: 'gone', IDEXPROJET: '', SUITE: 'sans-parent',
        SANSNUMERO: 'bare', ORPHELINE: 'sans-projet', RETARDAE: 'late-ae', RETARDCP: 'late-cp', CLOTURE: '', PASRECU: '', NEGATIF: ''
      }));
      // Le silence se dit aussi : l'infobulle de la coche donne sa raison.
      const quiet = name => build().every.find(row => row.name === name).quiet;
      assertIncludes(quiet('BETA'), 'aucun retard'); assertIncludes(quiet('CLOTURE'), 'clôturé'); assertIncludes(quiet('PASRECU'), 'installé, engagé, payé pas reçu');
      assertIncludes(build({}, { now: 2027, today: '2027-01-15' }).every.find(row => row.name === 'BETA').quiet, 'n\'a rien pour 2027');
    });

    it('zéro impasse, et le bon ton : ce qui se signale a un message complet, un retard est gris, une OPE absente de l\'envoi est orange (Antoine, 23/12), tout constat dit sa cause en chiffres', function () {
      const seen = build({ fin: 'both' }).every.filter(row => row.issue);
      assertTrue(seen.length >= 11, 'toutes les situations sont là');
      seen.forEach(row => {
        const issue = row.issue;
        assertTrue(['moi', 'autre', 'suivi'].includes(issue.who) && ['', 'att', 'inst', 'ae', 'cp'].includes(issue.step), `${row.name} : ${JSON.stringify(issue)}`);
        assertTrue(issue.label.length <= 24 && issue.why.length > 20, `${row.name} : un constat court, une cause : ${issue.label} / ${issue.why}`);
        assertEqual(!!issue.grey, ['bare', 'late-ae', 'late-cp'].includes(issue.key), `${row.name} : gris = un retard, jamais une anomalie`);
        if (issue.who === 'autre') { const message = F().messageOf(row); assertTrue(/^Bonjour,/.test(message) && message.includes(issue.ask) && message.includes(row.name) && !/undefined|null|NaN/.test(message), `${row.name} : ${message}`); }
      });
      assertIncludes(F().messageOf(seen.find(row => row.name === 'ABSENTE')), 'ABSENTE : OPE-2025-0009 n\'est pas dans le dernier envoi', 'un N° OPE garde ses majuscules');
      assertIncludes(F().messageOf(seen.find(row => row.name === 'BUDGET')), 'la fiche porte 2 000 €, UB Invest attribue 3 000 €');
    });

    it('un projet sans OPE dont le financement est accepté sans N° : UNE ligne, ses deux montants, « Attribué sans N° OPE » en gris (jamais « Sans OPE » en orange à côté)', function () {
      const row = build().every.filter(item => item.name.startsWith('SANSNUMERO'));
      assertEqual(row.length, 1);
      assertDeepEqual([row[0].values.g, row[0].values.att, row[0].values.ae], [6000, 6000, null]);
      assertDeepEqual(F().yearsOf(row[0]).years, [{ year: 2025, att: 6000, ae: 0, cp: 0 }]);
      assertDeepEqual(F().fundsOf(row[0], build().ctx).map(item => item.amount), [6000]);
    });

    it('les retards se jugent sur l\'exercice en cours, et se taisent si l\'Import BO ne le couvre pas, si le projet est clôturé, si l\'OPE n\'est pas ouverte cette année, ou s\'il ne reste rien à engager', function () {
      const late = built => built.every.filter(row => /^late/.test(row.issue && row.issue.key)).map(row => `${row.name} ${row.issue.label}`).sort();
      assertDeepEqual(late(build()), ['RETARDAE Rien d\'engagé en 2026', 'RETARDCP Rien de payé en 2026']);
      assertDeepEqual(late(build({ years: [2025] })), late(build()), 'le filtre des exercices ne change pas l\'exercice en cours');
      assertDeepEqual(late(build({}, { now: 2027, today: '2027-01-15' })), [], 'aucune dépense de 2027 dans l\'Import BO : la page ne sait pas, elle se tait');
      const change = (fn, options) => { const data = tables(); fn(data); return late(F().build(rawOf(data), F().defaults(), Object.assign({ now: NOW, today: TODAY }, options))); };
      const lineOf = (data, code) => data.Import_Financements.find(row => row.N_OPE === code);
      const code = build().every.find(row => row.name === 'RETARDAE').codes[0];
      assertDeepEqual(change(data => { lineOf(data, code).Date_debut = UTC(2027, 1, 1); }), ['RETARDCP Rien de payé en 2026'], 'une OPE qui n\'a pas commencé');
      assertDeepEqual(change(data => { lineOf(data, code).Date_fin = UTC(2025, 6, 30); }), ['RETARDCP Rien de payé en 2026'], 'une OPE finie avant cette année');
      assertDeepEqual(change(data => { const line = lineOf(data, code); line.Consomme_AE = 8000; data.Lignes_OPE.find(row => row.N_OPE === code).Consomme_AE = 8000; }), ['RETARDCP Rien de payé en 2026'], 'tout est engagé');
    });

    it('un montant pas reçu est « pas reçu », jamais 0 : ni l\'installé, ni l\'engagé, ni le payé ; une OPE absente de l\'envoi n\'a aucun montant UB Invest', function () {
      const row = name => build().every.find(item => item.name === name).values;
      assertDeepEqual(row('PASRECU'), { g: 1100, att: 1100, inst: null, ae: null, cp: null });
      assertDeepEqual(row('ABSENTE'), { g: 4000, att: null, inst: null, ae: null, cp: null });
    });

    it('par exercice : l\'attribué de ces années, l\'engagé et le payé de l\'Import BO ; installé, taux et choses à faire restent ceux de tous les exercices', function () {
      const all = build(), part = build({ years: [2026] }), row = (built, name) => built.every.find(item => item.name === name);
      assertDeepEqual(row(part, 'BETA').shown, { g: 0, att: 0, inst: 1000, ae: 200, cp: 100 });
      assertDeepEqual(row(build({ years: [2025] }), 'BETA').shown, { g: 1000, att: 1000, inst: 1000, ae: 300, cp: 100 });
      const planned = tables(); Object.assign(planned.Projets.find(item => item.Acronyme === 'BETA'), { c2025_M10_Fonctionnement: 400, c2026_M10_Fonctionnement: 600 });
      assertDeepEqual([[2025], [2026], []].map(years => row(F().build(rawOf(planned), F().clean({ years }), { now: NOW, today: TODAY }), 'BETA').shown.g), [400, 600, 1000], 'le budget de la fiche se lit par exercice quand elle le répartit');
      assertDeepEqual(issues(part), issues(all), 'aucune anomalie ne naît ni ne disparaît avec le filtre des exercices');
      assertDeepEqual(part.totals.rate, all.totals.rate);
      assertEqual(row(part, 'PASRECU').shown.ae, null, 'ni consommé reçu, ni ligne de l\'Import BO : inconnu, pas 0');
      assertDeepEqual([row(build({ years: [2028] }), 'BETA').shown.ae, build({ years: [2028] }).totals.shown.cp], [null, null], 'l\'Import BO n\'a rien pour cet exercice : pas reçu, jamais 0');
    });

    it('négatifs masqués : ni montant, ni chose à faire, ni ligne « pas à jour » ; affichés : un projet comme les autres, sans « Engagé > attribué » ni taux', function () {
      const hidden = build({ fin: 'both' }).every.find(row => row.name === 'NEGATIF'), shown = build({ fin: 'both', neg: true }).every.find(row => row.name === 'NEGATIF');
      assertEqual(hidden.values.att, 0); assertEqual(hidden.issue, null);
      assertEqual(shown.values.att, -800); assertEqual(shown.issue.key, 'budget', 'la fiche se compare');
      const data = tables(); data.Projets.find(row => row.Acronyme === 'NEGATIF').c2025_M10_Fonctionnement = -800;
      assertEqual(F().build(rawOf(data), F().clean({ fin: 'both', neg: true }), { now: NOW, today: TODAY }).every.find(row => row.name === 'NEGATIF').issue, null, 'même montant : rien, et surtout pas « Engagé > attribué »');
      assertEqual(build({ fin: 'both' }).totals.shown.att - build({ fin: 'both', neg: true }).totals.shown.att, 800);
    });

    it('les réglages relus sont toujours complets : une valeur inconnue, un texte cassé ou une version future reprennent la valeur de départ', function () {
      const start = F().defaults();
      ['', 'null', '[]', '{cassé', '{"fin":"autre","years":"2025","group":3,"neg":"oui","prog":[null,""]}', null, 12].forEach(raw => assertDeepEqual(F().clean(raw), start, String(raw)));
      assertDeepEqual(F().clean('{"fin":"both","neg":true,"years":[2026,"2025",1999],"q":"a","prog":["FARE"],"statut":["en cours"],"type":["RH"],"group":"axe"}'), { fin: 'both', neg: true, years: [2025, 2026], q: 'a', prog: ['FARE'], statut: ['en cours'], type: ['RH'], group: 'axe', bo: false, planYear: 0 });
      assertDeepEqual([undefined, true, 'oui', 1].map(bo => F().clean({ bo }).bo), [false, true, false, false], '« Détail BO » : éteint tant qu\'on ne l\'a pas allumé');
      assertDeepEqual(F().clean({ years: S.CoreYears.list() }).years, [], 'toutes les années = tous les exercices');
    });
  });

  describe('Finance V2 : mêmes chiffres que le Contrôle de gestion, à l\'euro', function () {
    // La ligne « Total » du Contrôle, telle qu'elle s'affiche : fiche, attribué, installé, engagé, payé (sans les mentions en petit qu'elle range sous un montant).
    const controlTotals = () => {
      const cells = Array.from(byId('cg-root').querySelector('.cg-tot').children);
      return [1, 3, 5, 6, 8].map(at => { const copy = cells[at].cloneNode(true); copy.querySelectorAll('small, .cg-unr, .cg-sub').forEach(el => el.remove()); return number(norm(copy.textContent)); });
    };
    async function both(settings) {
      S.NegativeAmounts.setMode(settings.neg ? 'inclus' : 'ecartes'); P().setBailleurs(settings.fin);
      await S.ControlGestionPage.open();
      await waitFor(() => S.ControlGestionPage.state.status === 'ready' && !!byId('cg-root').querySelector('.cg-tot'), 'Contrôle affiché');
      const control = controlTotals();
      V().state.settings = F().clean(settings);
      show('view-finance-v2'); await V().load(false);
      return { control, v2: heads() };
    }
    const undo = () => { S.NegativeAmounts.setMode('ecartes'); leave(); };

    it('à filtre égal (financeur × négatifs), l\'en-tête de Finance V2 affiche les totaux que le Contrôle affiche', async function () {
      await load();
      try {
        for (const neg of [false, true]) for (const fin of ['inn', 'idex', 'both']) {
          const seen = await both({ fin, neg });
          assertTrue(seen.control.every(value => value !== null), `${fin} : le total du Contrôle se lit : ${seen.control}`);
          assertDeepEqual(seen.v2, seen.control, `financeur ${fin}, négatifs ${neg ? 'affichés' : 'masqués'}`);
        }
      } finally { undo(); }
    });

    it('un montant qui change dans le DERNIER envoi bouge des deux côtés pareil ; le même changement dans un envoi plus ancien ne bouge rien', async function () {
      const lot = day => `2026-12-${String(day).padStart(2, '0')}T08:00:00Z`, sends = change => {
        const rows = tables().Import_Financements, older = rows.map((row, i) => Object.assign({}, row, { id: 100 + i, Lot: lot(4) }, change.old && row.Projet === 'BETA' ? { Montant_attribue: 777777, Consomme_AE: 5555 } : {}));
        return { Import_Financements: older.concat(rows.map(row => Object.assign({}, row, { Lot: lot(20) }, change.last && row.Projet === 'BETA' ? { Montant_attribue: 51000, Installe: 51000, Consomme_AE: 4500, Consomme_CP: 3200 } : {}))), Import_Lots: [{ id: 1, Lot: lot(4), Statut: 'Valide' }, { id: 2, Lot: lot(20), Statut: 'Valide' }] };
      };
      const run = async change => { await load(sends(change)); const seen = await both({ fin: 'inn', neg: false }); assertDeepEqual(seen.v2, seen.control, JSON.stringify(change)); return seen.v2; };
      try {
        const before = await run({}), old = await run({ old: true }), last = await run({ last: true });
        assertDeepEqual(old, before, 'un envoi plus ancien n\'est pas UB Invest');
        assertDeepEqual(last.map((value, i) => value - before[i]), [0, 50000, 50000, 4000, 3000], 'l\'attribué, l\'installé, l\'engagé et le payé suivent le dernier envoi ; la fiche ne bouge pas');
      } finally { undo(); }
    });

    it('chaque total est la somme des lignes montrées ; un compteur cliqué ne garde que ses lignes et les totaux suivent ; recliquer remet tout', async function () {
      await on({}, async () => {
        const cells = at => Array.from(root().querySelectorAll('.fv-r')).reduce((sum, tr) => sum + (number(norm(tr.children[at].textContent)) || 0), 0);
        const check = where => [1, 2, 3, 4, 5].forEach(at => assertEqual(cells(at), heads()[at - 1] || 0, `${where}, colonne ${at}`));
        check('tout');
        const every = heads(), total = root().querySelectorAll('.fv-r').length;
        for (const step of ['att', 'inst', 'ae', 'cp', 'late-ae', 'all']) {
          const flag = root().querySelector(`[data-fv-step="${step}"]`);
          assertTrue(!!flag, `compteur ${step}`);
          click(flag);
          const rows = root().querySelectorAll('.fv-r').length;
          assertTrue(rows > 0 && rows < total, `${step} : ${rows} lignes`);
          assertEqual(rows, model().counts[step], 'le compteur dit le nombre de lignes montrées');
          assertIncludes(norm(root().querySelector('.fv-act').textContent), `${rows} ligne${rows > 1 ? 's' : ''} sur ${total}`);
          check(step);
          click(root().querySelector(`[data-fv-step="${step}"]`));
          assertDeepEqual(heads(), every, `${step} : recliquer remet tout`);
        }
      });
    });
  });

  // Antoine, 23/12/2026, sur ses données : « là il dit ok deuxième colonne alors que pas les mêmes montants ? » (✓ sous « Installé », total différent d'« Attribué »).
  describe('Finance V2 : une coche veut dire « les mêmes montants », sinon l\'écart et ses causes sont dits (Antoine, 23/12/2026)', function () {
    const SITUATIONS = {
      conforme: (add, spent) => add('CONFORME', Object.assign({ att: 1000 }, spent)),
      double: (add, spent) => add('DOUBLE', Object.assign({ att: 3000, fiche: 2000, inst: 2500 }, spent)),        // la fiche ET l'installé diffèrent : la première chose à faire est à la fiche
      sansNumero: add => add('SANSNUMERO', { att: 6000, ligne: null, bare: true }),
      pasRecu: add => add('PASRECU', { att: 1100, inst: null, e: { Consomme_AE: null, Consomme_CP: null } }),
      installe: (add, spent) => add('INSTALLE', Object.assign({ att: 5000, inst: 5400.25 }, spent)),
      absente: add => add('ABSENTE', { att: 4000, sent: false }),
      sansOpe: add => add('SANSOPE', { att: 0, fiche: 5000, ligne: null, sent: false }),
      suite: (add, spent) => add('SUITE', Object.assign({ att: 1200, p: { Type_projet: 'Prolongation' } }, spent)),
      cloture: add => add('CLOTURE', { att: 8000, ae: 1000, cp: 1000, bo: { 2025: [1000, 1000] }, p: { Statut_operationnel_projet: 'Clôturé' } })
    };
    const only = names => tables((add, spent) => names.forEach(name => SITUATIONS[name](add, spent)));
    const head = at => root().querySelector('thead .fv-chain').children[at], tick = el => /✓/.test(el.textContent), pill = at => head(at).querySelector('[data-fv-pop]');
    const same = (a, b) => a !== null && b !== null && Math.abs(a - b) <= 0.5;

    it('dans tout mélange de situations : ✓ sous une colonne = chaque ligne et le total ont le montant du maillon d\'avant ; jamais sous Engagé ni Payé ; sans ✓, l\'écart est dit', async function () {
      const keys = Object.keys(SITUATIONS), sets = [[]].concat(keys.slice(1).map(key => [key]), [keys.slice(1)]).map(list => ['conforme'].concat(list));
      let ticks = 0;
      for (const names of sets) {
        await on(only(names), async () => {
          V().state.settings.bo = true; V().render(); unfold();
          const label = names.join(' + '), m = model();
          [['att', 2, 'g'], ['inst', 3, 'att']].forEach(([key, at, from]) => {
            const equal = m.rows.every(row => (row.values[from] === null && row.values[key] === null) || same(row.values[from], row.values[key])) && same(m.totals.shown[from], m.totals.shown[key]);
            if (tick(head(at))) { ticks += 1; assertTrue(equal, `${label} : ✓ sous « ${key} » avec ${m.totals.shown[from]} puis ${m.totals.shown[key]}`); }
            else assertTrue(!!head(at).querySelector('.fv-flag'), `${label} : ni ✓ ni écart sous « ${key} »`);
          });
          [4, 5].forEach(at => assertFalse(tick(head(at)), `${label} : ✓ sous la colonne ${at}`));
          m.rows.forEach(row => { if (tick(trOf(row.name).querySelector('.fv-do'))) assertTrue(same(row.values.g, row.values.att) && same(row.values.att, row.values.inst), `${label} : ✓ sur ${row.name}`); });
          root().querySelectorAll('.fv-g').forEach((tr, i) => { if (tick(tr.lastElementChild)) assertTrue(same(m.groups[i].totals.shown.att, m.groups[i].totals.shown.inst) && m.groups[i].rows.every(row => !row.issue && !row.missing.length), `${label} : ✓ sur le programme ${m.groups[i].name}`); });
          if (tick(root().querySelector('thead .fv-chain').lastElementChild)) assertTrue(m.rows.every(row => !row.issue && !row.missing.length), `${label} : ✓ sous « À faire »`);
        });
      }
      assertTrue(ticks >= 2, `le balayage montre bien des coches (${ticks})`);
    });

    it('« Installé » : l\'écart avec l\'attribué s\'ouvre sur ses causes, leur somme est l\'écart au centime, chaque cause montre ses lignes', async function () {
      await on(only(Object.keys(SITUATIONS)), async () => {
        const m = model(), bridge = window.FinanceV2Logic.bridge(m.rows, 'inst'), cents = value => Math.round(value * 100) / 100, amount = text => Number(norm(text).replace(/[\s\u202f\u00a0]/g, '').replace('−', '-').replace(',', '.'));
        assertEqual(bridge.delta, cents(m.totals.shown.inst - m.totals.shown.att)); assertEqual(cents(bridge.causes.reduce((sum, cause) => sum + cause.delta, 0)), bridge.delta, 'la somme des causes est l\'écart, au centime');
        assertEqual(amount(pill(3).textContent), Math.round(bridge.delta), 'la pastille dit l\'écart, à l\'euro comme toute la page');
        assertEqual(pill(3).getAttribute('aria-expanded'), 'false'); click(pill(3));
        const pop = () => root().querySelector('.fv-pop'), lines = Array.from(pop().querySelectorAll('tr')).map(tr => Array.from(tr.children).map(td => norm(td.textContent)));
        assertDeepEqual(lines.map(line => line[0]), ['Attribué, UB Invest', 'Attribué sans N° OPE', 'Installé pas reçu', 'Installé ≠ attribué', 'Installé, UB Invest']);
        assertDeepEqual(lines.map(line => amount(line[2])), [m.totals.shown.att, -6000, -1100, -100, m.totals.shown.inst].map(Math.round));
        // Échap et un clic ailleurs ferment, sans rien filtrer.
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); assertTrue(pop().hidden, 'Échap ferme');
        click(pill(3)); assertFalse(pop().hidden); click(document.body); assertTrue(pop().hidden, 'un clic ailleurs ferme');
        for (const [step, names] of [['inst:bare', ['SANSNUMERO']], ['inst:unread', ['PASRECU']], ['inst:off', ['DOUBLE', 'INSTALLE']]]) {
          click(pill(3)); click(root().querySelector(`.fv-pop [data-fv-step="${step}"]`));
          assertTrue(pop().hidden, 'la bulle se ferme');
          assertDeepEqual(Array.from(root().querySelectorAll('.fv-r')).map(tr => model().rows.find(row => row.id === tr.dataset.fvRow).name).sort(), names, step);
          assertIncludes(norm(root().querySelector('.fv-act').textContent), `${names.length} ligne${names.length > 1 ? 's' : ''} sur ${m.rows.length}`);
          V().state.step = ''; V().render();
        }
      });
    });

    // Fil expert, 23/12/2026 : « une OPE cofinancée ou partagée, son Montant total vaut pour toute l'OPE » : l'attribué de la page aussi (tous ses financeurs, tous ses projets), la comparaison est donc juste, sans prorata.
    it('OPE cofinancée (InnovationS + Idex) ou partagée par deux projets : attribué et installé portent tous deux sur l\'OPE entière, ✓ si égaux, l\'écart de l\'OPE sinon', async function () {
      for (const [inst, off] of [[8000, []], [6500, ['inst']]]) {
        const data = tables((add, spent) => { add('COFINANCE', Object.assign({ att: 5000, fiche: 8000, ligne: 8000, inst }, spent)); add('PARTAGE-A', Object.assign({ att: 3000, fiche: 3000, ligne: 8000, inst }, spent)); });
        data.Import_Financements.push(Object.assign({}, data.Import_Financements[0], { id: 900, Financeur: 'IdEx', Montant_attribue: 3000, Attribue_2025: 3000 }), Object.assign({}, data.Import_Financements[1], { id: 901, Projet: 'PARTAGE-B', Montant_attribue: 5000, Attribue_2025: 5000 }));
        data.Projets.push(Object.assign({}, data.Projets[1], { id: 50, Acronyme: 'PARTAGE-B', Projet: 'PARTAGE-B', c2025_M10_Fonctionnement: 5000 }));
        await on(data, async () => {
          assertEqual(V().state.settings.fin, 'inn'); assertEqual(model().rows.length, 2);
          model().rows.forEach(row => { assertDeepEqual([row.values.g, row.values.att, row.values.inst], [8000, 8000, inst], row.name); assertDeepEqual(row.off, off, row.name); });
          assertEqual(tick(head(3)), !off.length); assertEqual(window.FinanceV2Logic.bridge(model().rows, 'inst').delta, 2 * (inst - 8000));
        });
      }
    });

    it('un projet avec deux montants en cause : les deux cellules sont orange, les deux compteurs le comptent, « +1 » le dit et la ligne ouverte donne les deux raisons', async function () {
      await on(only(['conforme', 'double']), async () => {
        const tr = trOf('DOUBLE'); assertDeepEqual([1, 2, 3].map(at => !!tr.children[at].querySelector('.fv-dif')), [false, true, true]);
        assertEqual(norm(root().querySelector('[data-fv-step="att"]').textContent), '1 écart'); assertEqual(norm(root().querySelector('[data-fv-step="inst"]').textContent), '1 écart');
        assertIncludes(norm(doing('DOUBLE').textContent), 'Fiche ≠ attribué +1');
        click(tr.querySelector('[data-fv-row], [data-fv-open]') || tr);
        const why = Array.from(root().querySelectorAll('.fv-why')).map(el => norm(el.textContent)).join(' | ');
        assertIncludes(why, 'La fiche porte'); assertIncludes(why, 'Installé ≠ attribué');
      });
    });
  });

  describe('Finance V2 : le compteur d\'une colonne, sa liste et ses cellules orange sont les mêmes lignes (recette du fil expert, 23/12/2026)', function () {
    it('sous chaque maillon : « n écarts » = les cellules orange de la colonne, sans aucun gris ; les retards ont leur compteur gris', async function () {
      await on({}, async () => {
        const orange = at => Array.from(root().querySelectorAll('.fv-r')).filter(tr => tr.children[at].querySelector('.fv-dif')).map(tr => tr.dataset.fvRow).sort();
        ['att', 'inst', 'ae', 'cp'].forEach((step, i) => {
          const cells = orange(i + 2), flag = () => root().querySelector(`[data-fv-step="${step}"]`);
          assertTrue(cells.length > 0, `${step} : le jeu a un écart sur ce maillon`);
          assertEqual(norm(flag().textContent), `${cells.length} écart${cells.length > 1 ? 's' : ''}`); assertFalse(flag().classList.contains('is-grey'));
          click(flag());
          assertDeepEqual(Array.from(root().querySelectorAll('.fv-r')).map(tr => tr.dataset.fvRow).sort(), cells, `${step} : la liste`);
          // Tout chiffre suit le filtre (Antoine, 08/12) : les autres compteurs ne parlent plus des lignes cachées.
          assertDeepEqual(Array.from(root().querySelectorAll('thead .fv-flag')).map(el => el.dataset.fvStep), [step, 'all'], `${step} : aucun autre compteur`);
          click(flag());
        });
        assertEqual(orange(1).length, 0, 'la fiche Grist n\'a pas de compteur, donc pas d\'orange');
        const late = root().querySelector('[data-fv-step="late-ae"]');
        assertTrue(late.classList.contains('is-grey') && /retard/.test(late.textContent), norm(late.textContent));
        root().querySelectorAll('.fv-r').forEach(tr => { const row = model().rows.find(item => item.id === tr.dataset.fvRow); assertEqual(tr.querySelectorAll('.fv-dif').length, row.off.length, `${row.name} : une cellule orange par montant en cause`); });
      });
    });

    it('« pas reçu » s\'écrit dans la cellule d\'une OPE du dernier envoi, « — » dans celle d\'une ligne sans OPE ; jamais de ✓ quand un maillon manque, ni sur la ligne ni sur son programme', async function () {
      await on({}, async () => {
        const cells = name => Array.from(trOf(name).children).map(td => norm(td.textContent));
        assertDeepEqual(cells('PASRECU').slice(3, 6), ['pas reçu', 'pas reçu', 'pas reçu']); assertEqual(norm(doing('PASRECU').textContent), 'Installé pas reçu');
        assertDeepEqual(cells('SANSNUMERO').slice(3, 6), ['—', '—', '—']);
        assertDeepEqual(cells('ABSENTE').slice(2, 6), ['—', '—', '—', '—']);
        model().rows.forEach(row => assertEqual(/✓/.test(trOf(row.name).querySelector('.fv-do').textContent), !row.issue && !row.missing.length, row.name));
        V().state.settings.q = 'PASRECU'; V().render();
        assertIncludes(norm(root().querySelector('.fv-g').lastElementChild.textContent), '1 pas reçu');
      });
    });

    it('« Ligne OPE pas à jour » est dit à côté de son bouton ; une vue par exercice ne montre ni compteur, ni orange, ni 0 à la place d\'un exercice sans attribution', async function () {
      await on({}, async () => {
        assertIncludes(norm(doing('LIGNE').textContent), 'Ligne OPE pas à jour');
        const under = () => norm(Array.from(root().querySelectorAll('thead th')).pop().querySelector('.fv-src').textContent);
        assertTrue(/^sur \d+ lignes$/.test(under()), under());
        V().state.settings.years = [2026]; V().state.settings.bo = true; V().render();
        assertEqual(root().querySelectorAll('.fv-dif, [data-fv-step="att"], [data-fv-step="late-ae"]').length, 0);
        const cells = Array.from(trOf('BETA').children).map(td => norm(td.textContent));
        assertDeepEqual(cells.slice(1, 6), ['—', '—', '1 000', '200', '100']);
        assertEqual(under(), 'tous exercices', 'les choses à faire ne suivent pas l\'exercice choisi : la colonne le dit');
        assertFalse(/à confirmer/.test(root().textContent), 'le diviseur du taux est tranché : l\'attribué total');
        const note = norm(root().querySelector('.fv-note').textContent);
        assertIncludes(note, 'pas celui du financement dépensé'); assertIncludes(note, 'Import BO, données au 01/12/2026');
        V().state.settings.years = [2028]; V().render();
        assertDeepEqual(Array.from(trOf('BETA').children).map(td => norm(td.textContent)).slice(4, 6), ['pas reçu', 'pas reçu']);
      });
    });

    it('d\'où vient chaque chiffre : au survol de tout en-tête et de toute cellule, la source, sa date et les exercices ; l\'en-tête garde « UB Invest » quand un exercice est choisi (Antoine, 23/12/2026)', async function () {
      await on({}, async () => {
        const sourceOf = el => (el.closest('td, th').title || '').split('\n'), all = () => Array.from(root().querySelectorAll('.fv-chain th, tbody tr:not(.fv-d) > td')).filter(el => el.cellIndex > 0 && el.cellIndex < el.parentElement.cells.length - 1 && !(el.tagName === 'TD' && el.cellIndex === el.parentElement.cells.length - 2));
        const read = window.DashboardLogic.exportReading(window.DashboardPage.state.importRows, window.DashboardPage.state.importLots), day = new Date(read.date * 1000);
        for (const years of [[], [2025], [2025, 2026]]) {
          for (const bo of [false, true]) {
            Object.assign(V().state.settings, { years, bo }); V().render(); assertTrue(all().length > 20);
            all().forEach(el => { const says = sourceOf(el); assertTrue(says.length === 3 && /^Source : (UB Invest, |Grist, |Import BO)/.test(says[0]), `${norm(el.parentElement.textContent)} / colonne ${el.cellIndex} : « ${el.title} »`); });
            const heads = Array.from(root().querySelectorAll('.fv-chain th')), head = label => heads.find(th => norm(th.querySelector('.fv-st').textContent) === label);
            assertTrue(head('Attribué').title.includes(`UB Invest, ${read.date ? `envoi du ${String(day.getDate()).padStart(2, '0')}/${String(day.getMonth() + 1).padStart(2, '0')}/${day.getFullYear()}` : 'dernier envoi'}`), head('Attribué').title);
            assertTrue(head('Attribué').title.endsWith(years.length ? years.join(', ') : 'Tous les exercices')); assertTrue(head('Installé').title.endsWith('Tous les exercices'), 'l\'installé ne suit jamais l\'exercice');
            assertEqual(norm(head('Attribué').querySelector('.fv-src').textContent), years.length ? `UB Invest, ${years.length > 1 ? '2 ans' : years[0]}` : 'UB Invest');
            if (years.length && bo) ['Engagé', 'Payé'].forEach(label => assertTrue(head(label).title.startsWith('Source : Import BO, données au 01/12/2026'), head(label).title));
          }
        }
        Object.assign(V().state.settings, { years: [], bo: true }); V().render(); Array.from(detail('BETA').querySelectorAll('.fv-mini thead th')).slice(1).forEach(th => assertIncludes(th.title, 'Source : '));
      });
    });
  });

  describe('Finance V2 : à côté de Finance, sans y toucher', function () {
    it('l\'onglet « Finance V2 » est dans l\'en-tête, juste après « Finance » ; la page vide « Suivi opérationnel » n\'y est plus', async function () {
      const doc = new DOMParser().parseFromString(await (await fetch('../index.html', { cache: 'no-store' })).text(), 'text/html');
      const names = Array.from(doc.querySelectorAll('.nav .nav-btn')).map(el => norm(el.textContent));
      assertDeepEqual(names, ['Finance', 'Finance V2', 'Projets', 'Administratif', 'Installation des fonds', 'To Do', 'Instances', 'Annuaire']);
      doc.querySelectorAll('.nav .nav-btn').forEach(el => assertTrue(!!doc.getElementById(el.dataset.view), `${el.textContent} ouvre une page qui existe`));
      assertEqual(typeof S.SuiviApp.VIEW_RENDERERS['view-finance-v2'], 'function', 'l\'application sait la redessiner');
    });

    it('ouvrir la page n\'écrit rien : ni donnée, ni préférence, ni colonne', async function () {
      await on({}, async () => { await wait(50); assertDeepEqual(writes().map(call => `${call.type} ${call.table}`), []); });
    });

    it('un réglage changé ici s\'écrit dans SA colonne et revient à la réouverture ; ceux de Finance ne bougent pas, et inversement', async function () {
      const old = () => JSON.stringify([P().bailleurMode(), S.NegativeAmounts.mode(), P().state.years && Array.from(P().state.years), P().state.query || '']);
      await on({}, async () => {
        const before = old();
        click(root().querySelector('[data-fv-pop="fin"]')); click(root().querySelector('[data-fv-fin="both"]'));
        click(root().querySelector('[data-fv-pop="filters"]')); click(root().querySelector('[data-fv-neg]')); click(root().querySelector('[data-fv-toggle="prog"][data-value="ORPH"]'));
        await V().savePreferences();
        assertEqual(old(), before, 'financeur, négatifs, années et recherche de Finance : inchangés');
        const touched = writes().filter(call => call.table === 'Preferences_Widget' && /Update/.test(call.type));
        assertTrue(touched.length >= 1, 'enregistré');
        touched.forEach(call => assertDeepEqual(Object.keys(call.fields), ['Finance_V2'], 'seulement sa colonne'));
        const saved = JSON.parse(touched.pop().fields.Finance_V2);
        assertDeepEqual([saved.fin, saved.neg, saved.prog], ['both', true, ['ORPH']]);
        P().setBailleurs('idex');
        assertEqual(V().state.settings.fin, 'both', 'le financeur de Finance ne change pas celui-ci');
        P().setBailleurs('inn');
      });
      await open({}, { keepPrefs: true });
      try { assertDeepEqual([V().state.settings.fin, V().state.settings.neg, V().state.settings.prog], ['both', true, ['ORPH']], 'retrouvé à la réouverture'); } finally { leave(); }
    });

    it('lecture impossible : la page dit la raison et « Réessayer » la relance', async function () {
      await load();
      const page = P(), original = page.loadExpenses;
      let broken = true;
      page.loadExpenses = async force => { if (broken) { page.state.expensesState = 'error'; page.state.expensesError = 'délai dépassé'; return undefined; } return original(force); };
      try {
        show('view-finance-v2');
        await waitFor(() => /délai dépassé/.test(root().textContent), 'la raison est affichée');
        broken = false;
        click(root().querySelector('[data-fv-reload]'));
        await waitFor(() => !!root().querySelector('.fv-table'), 'le tableau revient');
      } finally { page.loadExpenses = original; leave(); }
    });

    it('sans aucun envoi d\'UB Invest : la page le dit et mène à l\'import', async function () {
      await open({ Lignes_OPE: [], Import_Financements: [], Projets: [], Depenses_OPE: [] });
      try { assertTrue(!!root().querySelector('.fv-empty [data-fv-goimport], .fv-empty [data-fv-clear]'), norm(root().textContent)); } finally { leave(); }
    });
  });

  describe('Finance V2 : chercher, filtrer, ouvrir une ligne', function () {
    it('la recherche filtre à la frappe sans perdre le champ ; vide de résultat, un bouton efface les filtres', async function () {
      await on({}, async () => {
        const field = byId('fv-q'), type = value => { field.value = value; field.dispatchEvent(new Event('input', { bubbles: true })); };
        type('budg');
        assertDeepEqual(model().rows.map(row => row.name), ['BUDGET']); assertEqual(byId('fv-q'), field, 'le même champ, le curseur reste');
        type(model().rows[0].codes[0]); assertDeepEqual(model().rows.map(row => row.name), ['BUDGET'], 'par N° OPE');
        type('introuvable');
        const clear = root().querySelector('.fv-empty [data-fv-clear]');
        assertTrue(!!clear, 'un résultat vide a sa sortie'); click(clear);
        assertEqual(byId('fv-q').value, ''); assertTrue(root().querySelectorAll('.fv-g').length > 1);
      });
    });

    it('programme, statut, type, axe : chaque choix se voit au-dessus du tableau et se retire d\'un clic', async function () {
      await on({}, async () => {
        const all = model().scoped.length;
        const choose = (key, value) => { if (byId('fv-pop').hidden) click(root().querySelector('[data-fv-pop="filters"]')); click(root().querySelector(`#fv-pop [data-fv-toggle="${key}"][data-value="${value}"]`)); };
        choose('prog', 'ORPH');
        assertTrue(model().rows.length > 0 && model().rows.every(row => row.programme === 'ORPH'));
        click(root().querySelector('.fv-act [data-fv-off="prog"]')); assertEqual(model().scoped.length, all);
        choose('statut', 'Clôturé'); assertDeepEqual(model().rows.map(row => row.name), ['CLOTURE']);
        click(root().querySelector('.fv-act [data-fv-clear]')); assertEqual(model().scoped.length, all);
        if (byId('fv-pop').hidden) click(root().querySelector('[data-fv-pop="filters"]'));
        click(root().querySelector('#fv-pop [data-fv-group]'));
        assertTrue(model().groups.some(group => group.name === 'Axe 1'), model().groups.map(group => group.name).join());
        assertDeepEqual(heads().length, 5);
      });
    });

    it('dix programmes ou plus : la liste a son champ de recherche', async function () {
      const data = tables(), programmes = PROGRAMMES.concat(Array.from({ length: 10 }, (_, i) => ({ id: 10 + i, Programme: `PROGRAMME ${i}`, Axe_InnovationS: 'Axe 1' })));
      data.Projets.slice(0, 10).forEach((row, i) => { row.Programme = 10 + i; });
      await on({ Programmes: programmes, Projets: data.Projets }, async () => {
        click(root().querySelector('[data-fv-pop="filters"]'));
        const field = byId('fv-popq');
        assertTrue(!!field, 'un champ de recherche');
        field.value = 'programme 7'; field.dispatchEvent(new Event('input', { bubbles: true }));
        assertDeepEqual(Array.from(root().querySelectorAll('#fv-popl [data-fv-toggle]')).map(el => el.textContent), ['PROGRAMME 7']);
      });
    });

    it('les menus se ferment au clic ailleurs (en-tête compris) et à Échap, qui rend le focus au bouton', async function () {
      await on({}, async () => {
        for (const kind of ['fin', 'years', 'filters']) {
          const opener = () => root().querySelector(`[data-fv-pop="${kind}"]`);
          click(opener()); assertFalse(byId('fv-pop').hidden, kind); assertEqual(opener().getAttribute('aria-expanded'), 'true');
          click(byId('btn-dashboard').parentElement); assertTrue(byId('fv-pop').hidden, `${kind} : clic ailleurs`); assertEqual(opener().getAttribute('aria-expanded'), 'false');
          click(opener()); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
          assertTrue(byId('fv-pop').hidden, `${kind} : Échap`);
        }
      });
    });

    it('la ligne s\'ouvre sur place et se referme : ses exercices, ses financements, son projet, son OPE ; l\'engagé d\'UB Invest et celui de l\'Import BO ne sont jamais mêlés', async function () {
      await on({}, async () => {
        V().state.settings.bo = true; V().render(); // « Détail BO » allumé : les deux sources sont là, chacune à son nom
        const text = norm(detail('LIGNE').textContent);
        ['Par exercice', 'Financements d\'UB Invest', 'Son projet, fiche Grist', 'L\'OPE', '2025', '2026', '99 999', 'OPE, UB Invest'].forEach(part => assertIncludes(text, part));
        assertIncludes(text, 'Ligne OPE dans Grist : attribué 60 000 €. Dernier envoi d\'UB Invest : 99 999 €.');
        assertIncludes(text, '01/01/2025', 'l\'ouverture que l\'envoi donne');
        click(trOf('LIGNE').querySelector('[data-fv-toggle-row]'));
        assertEqual(root().querySelectorAll('.fv-d').length, 0, 'refermée');
        model().rows.map(row => row.name).forEach(name => { const cell = detail(name); assertTrue(cell && cell.classList.contains('fv-d') && !/undefined|NaN|null/.test(cell.textContent), `${name} : ${norm(cell && cell.textContent)}`); });
      });
    });

    it('le nom d\'un projet se copie et sert aux flèches « projet précédent / suivant » comme partout ailleurs', async function () {
      await on({}, async () => {
        const name = trOf('BETA').querySelector('.fv-nm');
        assertTrue(name.matches(S.CoreCopy.PROJECT_REFS), 'reconnu comme un projet');
        assertEqual(S.CoreCopy.targetOf(name).text || S.CoreCopy.targetOf(name).value, 'BETA');
      });
    });
  });

  describe('Finance V2 : les boutons, de bout en bout', function () {
    it('chaque ligne a sa sortie : un bouton qui écrit ou qui mène, un message à copier, ou un retard en gris ; jamais « Ouvrir », deux pastilles au plus', async function () {
      await on({}, async () => {
        model().rows.filter(row => row.issue).forEach(row => {
          const cell = trOf(row.name).querySelector('.fv-do'), buttons = Array.from(cell.querySelectorAll('button')), who = row.issue.who;
          assertEqual(buttons.length, who === 'suivi' ? 0 : 1, `${row.name} : ${norm(cell.textContent)}`);
          buttons.forEach(el => { assertFalse(/Ouvrir|Compris/.test(el.textContent), el.textContent); assertTrue(!/Grist|UB Invest/.test(el.textContent) || !S.CoreLabels.lint(el.textContent, 'button').length, el.textContent); });
          if (row.issue.grey) assertEqual(cell.querySelectorAll('.fv-wr').length, 0, `${row.name} : gris`);
        });
        assertEqual(norm(doing('LIGNE').querySelector('button').textContent), 'Prendre UB Invest : 99 999 €');
      });
    });

    it('« Prendre UB Invest » : un clic, une ligne OPE écrite par son id, un message, et la ligne est à jour ; le budget de la fiche ne bouge pas', async function () {
      await on({}, async () => withRefresh(async () => {
        const id = Number(rowOf('LIGNE').unit.lineIds[0]), sheet = JSON.stringify(await gristRow('Projets', id));
        click(doing('LIGNE').querySelector('[data-fv-take]'));
        await waitFor(() => /✓/.test(toast()), 'le message', 8000);
        assertDeepEqual(dataWrites().map(call => `${call.type} ${call.table} ${call.id}`), [`UpdateRecord Lignes_OPE ${id}`]);
        assertEqual((await gristRow('Lignes_OPE', id)).Montant_attribue, 99999);
        assertEqual(JSON.stringify(await gristRow('Projets', id)), sheet, 'la fiche projet n\'est pas touchée');
        assertIncludes(toast(), '99 999');
        await waitFor(() => rowOf('LIGNE') && !rowOf('LIGNE').issue, 'la ligne est à jour');
        assertEqual(norm(doing('LIGNE').textContent), '✓');
      }));
    });

    it('« Prendre UB Invest » refusé par Grist : la raison exacte, rien d\'écrit, « Réessayer » écrit une fois le droit rendu', async function () {
      await on({}, async () => withRefresh(async () => {
        const id = Number(rowOf('LIGNE').unit.lineIds[0]);
        await refused(async allow => {
          click(doing('LIGNE').querySelector('[data-fv-take]'));
          await waitFor(() => /Non écrit/.test(toast()), 'le refus se dit', 8000);
          assertTrue(/access rules|règles d'accès|droit/i.test(toast()), toast());
          assertEqual((await gristRow('Lignes_OPE', id)).Montant_attribue, 60000);
          assertFalse(doing('LIGNE').querySelector('[data-fv-take]').disabled, 'le bouton répond encore');
          allow();
          click(byId('fv-toast').querySelector('[data-fv-again]'));
          await waitFor(() => /✓/.test(toast()), 'réessayé', 8000);
          assertEqual((await gristRow('Lignes_OPE', id)).Montant_attribue, 99999);
        });
      }));
    });

    it('le type d\'une OPE se change dans la ligne ouverte : une colonne écrite, un message ; recliquer le même type n\'écrit rien ; refusé, la raison se lit', async function () {
      await on({}, async () => withRefresh(async () => {
        const id = Number(rowOf('BETA').unit.lineIds[0]), button = type => detail('BETA').querySelector(`[data-fv-type="${type}"]`);
        click(button('Projet')); await wait(30); assertDeepEqual(dataWrites(), [], 'déjà ce type');
        await refused(async () => { click(button('RH')); await waitFor(() => /Non écrit/.test(toast()), 'refus dit', 4000); });
        assertEqual((await gristRow('Lignes_OPE', id)).Type_ligne_OPE, 'Projet');
        window.__TEST_CALLS__.length = 0;
        click(button('RH'));
        await waitFor(() => /✓/.test(toast()), 'message', 4000);
        assertDeepEqual(dataWrites().filter(call => call.table === 'Lignes_OPE').map(call => [call.type, call.id, Object.keys(call.fields)]), [['UpdateRecord', id, ['Type_ligne_OPE']]]);
        await waitFor(() => button('RH').getAttribute('aria-pressed') === 'true', 'le type choisi se voit');
        assertIncludes(norm(trOf('BETA').textContent), 'RH');
      }));
    });

    it('« Signaler » : un message prêt à copier, à la bonne personne ; rien n\'est écrit ni envoyé ; Échap, le voile et « Fermer » referment', async function () {
      await on({}, async () => {
        const go = () => click(doing('BUDGET').querySelector('[data-fv-mail]')), dialog = () => byId('fv-mail');
        go();
        assertIncludes(norm(dialog().textContent), 'Signaler à la personne qui suit le projet');
        assertEqual(byId('fv-mail-m').textContent, F().messageOf(rowOf('BUDGET')));
        click(dialog().querySelector('[data-cp-cancel]')); assertFalse(!!dialog(), 'Fermer');
        go(); click(dialog()); assertFalse(!!dialog(), 'le voile');
        const original = S.CoreCopy.copyText; let copied = '';
        S.CoreCopy.copyText = async text => { copied = text; return true; };
        try { go(); click(dialog().querySelector('[data-fv-copy]')); await waitFor(() => /copié/.test(toast()), 'message copié'); } finally { S.CoreCopy.copyText = original; }
        assertIncludes(copied, 'Peux-tu porter le budget de la fiche à 3 000 € ?'); assertFalse(!!dialog());
        assertDeepEqual(writes(), [], 'aucune écriture');
      });
    });

    it('OPE absente de l\'envoi : trois personnes peuvent répondre ; le choix change le titre et la demande', async function () {
      await on({}, async () => {
        click(doing('ABSENTE').querySelector('[data-fv-mail]'));
        const said = () => `${byId('fv-mail-t').textContent} / ${byId('fv-mail-m').textContent.split('\n\n')[2]}`, choices = byId('fv-mail').querySelectorAll('[data-fv-ask]');
        assertEqual(choices.length, 3);
        assertEqual(said(), 'Signaler à la DR / Peux-tu vérifier qu\'elle est bien rattachée à son projet ?');
        click(choices[1]); assertEqual(said(), 'Signaler à la gestion / Peux-tu vérifier le numéro de cette OPE ?');
        click(choices[2]); assertEqual(said(), 'Signaler à la personne qui suit le projet / Peux-tu vérifier le N° OPE de la fiche projet ?');
        assertDeepEqual(Array.from(choices).map(el => el.getAttribute('aria-pressed')), ['false', 'false', 'true']);
        const facts = Array.from(choices).map(el => { click(el); return byId('fv-mail-m').textContent.split('\n\n')[1]; });
        assertEqual(new Set(facts).size, 3, 'chaque demande a son constat');
        assertTrue(/n'est pas dans le dernier envoi/.test(facts[0]) && !/numéro|N°|fiche/.test(facts[0]), facts[0]); assertTrue(/N°/.test(facts[1]) && !/rattach|fiche/.test(facts[1]), facts[1]); assertTrue(/fiche/.test(facts[2]) && !/rattach|numéro/.test(facts[2]), facts[2]);
      });
    });

    it('prolongation sans projet parent : « Régler » ouvre la ligne sur les gestes communs (rattacher, créer le projet initial)', async function () {
      await on({}, async () => {
        click(doing('SUITE').querySelector('[data-fv-toggle-row]'));
        const why = trOf('SUITE').nextElementSibling.querySelector('.fv-why');
        assertTrue(!!why.querySelector('[data-pc-pick], [data-pc-attach], [data-pc-create]'), norm(why.textContent));
        assertEqual(doing('SUITE').querySelectorAll('button').length, 0, 'le bouton n\'est pas dit deux fois');
      });
    });

    it('« Dans l\'import » mène à l\'onglet Import de la page, sur CETTE ligne ; « Dashboard » ramène au tableau', async function () {
      await on({}, async () => {
        click(doing('ATTEND').querySelector('[data-fv-import]'));
        await waitFor(() => root().querySelector('.fv-li.is-focus'), 'sa ligne, marquée', 8000);
        assertEqual(root().querySelector('[data-fv-tab="import"]').getAttribute('aria-selected'), 'true'); assertEqual(norm(root().querySelector('.fv-li.is-focus .fv-who b').textContent), 'ATTEND');
        assertTrue(!byId('view-finance-v2').classList.contains('hidden'), 'sans quitter la page');
        click(root().querySelector('[data-fv-tab="dash"]')); assertTrue(!!root().querySelector('.fv-table'));
      });
    });

    // Antoine, 23/12/2026 : « dans l'un des 3 filtres déjà présents en haut, avoir une option pour activer ou pas le détail BO, et par défaut on ne l'a pas, ni les deux colonnes, ni le détail sur les projets ».
    it('« Détail BO » : éteint au départ, ni colonne ni détail de l\'Import BO ; allumé, les deux y sont ; il se retient, et rien d\'autre ne change', async function () {
      await on({}, async () => {
        const seen = () => ({ cols: Array.from(root().querySelectorAll('.fv-chain .fv-st')).slice(1, -2).map(el => norm(el.textContent)), detail: Array.from(detail('BETA').querySelectorAll('.fv-mini thead th')).map(el => norm(el.textContent)), bo: /\bBO\b/.test(norm(root().querySelector('#fv-body').textContent)) });
        const pick = attr => { if (byId('fv-pop').hidden) click(root().querySelector('[data-fv-pop="years"]')); click(byId('fv-pop').querySelector(attr)); };
        const chain = ['Projet', 'Attribué', 'Installé', 'Engagé', 'Payé'], all = JSON.stringify(heads());
        assertDeepEqual(seen(), { cols: chain, detail: ['Exercice', 'Attribué'], bo: false }, 'tous les exercices : l\'engagé et le payé d\'UB Invest restent');
        pick('[data-fv-year="2026"]');
        assertDeepEqual(seen(), { cols: chain.slice(0, 3), detail: ['Exercice', 'Attribué'], bo: false }, 'un exercice : ni les deux colonnes, ni le détail');
        assertEqual(new Set(Array.from(root().querySelectorAll('.fv-table tr:not(.fv-d)')).filter(tr => tr.closest('.fv-table') === root().querySelector('.fv-table') && !tr.closest('.fv-mini')).map(tr => tr.children.length)).size, 1, 'chaque rangée a le même nombre de cellules');
        const totals = T => JSON.stringify([T.att, T.inst, T.g]), off = totals(model().totals.shown);
        pick('[data-fv-bo]');
        assertDeepEqual(seen(), { cols: chain, detail: ['Exercice', 'Attribué', 'Engagé, BO', 'Payé, BO'], bo: true }); assertEqual(totals(model().totals.shown), off, 'les autres montants ne bougent pas');
        assertIncludes(norm(root().querySelector('[data-fv-pop="years"]').textContent), 'BO', 'allumé, il se voit sans ouvrir le menu');
        await V().savePreferences(); assertEqual(JSON.parse((await window.grist.docApi.fetchTable('Preferences_Widget')).Finance_V2[0]).bo, true, 'retenu');
        pick('[data-fv-year="all"]'); assertEqual(JSON.stringify(heads()), all, 'tous les exercices : les mêmes totaux, Détail BO allumé ou non');
        pick('[data-fv-bo]'); assertEqual(JSON.stringify(heads()), all);
      });
    });

    it('les menus de réglages sont des listes à cocher : un choix par ligne, son nom entier, jamais une pastille', async function () {
      await on({}, async () => {
        ['fin', 'years', 'filters'].forEach(kind => {
          click(root().querySelector(`[data-fv-pop="${kind}"]`));
          const pop = byId('fv-pop'), all = Array.from(pop.querySelectorAll('button'));
          assertTrue(all.length > 1, kind); assertEqual(pop.querySelectorAll('.fv-chip').length, 0, `${kind} : pas de pastille`);
          all.forEach(el => { assertTrue(el.classList.contains('fv-ck') && ['true', 'false'].includes(el.getAttribute('aria-pressed')), `${kind} : ${norm(el.textContent)}`); });
          click(root().querySelector(`[data-fv-pop="${kind}"]`));
        });
      });
    });
  });

  describe('Finance V2 : lisible de 1 000 à 1 280 px, avec des montants de 13 millions', function () {
    it('rien ne déborde de sa colonne, la barre de filtres tient sur une ligne, les totaux ne sont jamais coupés', async function () {
      const data = tables();
      data.Import_Financements.forEach(row => { if (row.Projet === 'LIGNE') { row.Montant_attribue = 10108224.18; row.Attribue_2025 = 10108224.18; row.Installe = 10108224.18; row.Consomme_AE = 11111111; row.Consomme_CP = 10222222; } if (row.Projet === 'ORPHELINE') row.Projet = 'UN-NOM-DE-PROJET-VRAIMENT-TRES-LONG-DANS-UB-INVEST'; });
      // Une vraie fenêtre de cette largeur (les paliers y réagissent), avec les feuilles et la police du widget ; la page y est recopiée telle quelle.
      const frame = document.createElement('iframe');
      frame.style.cssText = 'position:absolute;left:0;top:0;width:1280px;height:700px;border:0;visibility:hidden';
      frame.srcdoc = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8">${['fonts.css', '../style.css', 'theme.css', 'finance-v2.css'].map(name => `<link rel="stylesheet" href="../css/${name}">`).join('')}</head><body><div class="container"><section id="view-finance-v2" class="view"></section></div></body></html>`;
      document.body.appendChild(frame);
      try {
        await new Promise(resolve => { frame.addEventListener('load', resolve, { once: true }); });
        const doc = frame.contentDocument;
        await Promise.all([500, 600, 700, 800].map(weight => doc.fonts.load(`${weight} 13px Manrope`)));
        await open(data);
        V().state.settings.fin = 'both'; V().render(); unfold(); detail('LIGNE');
        doc.getElementById('view-finance-v2').innerHTML = root().outerHTML;
        const page = doc.getElementById('fv-root');
        assertTrue(page.querySelectorAll('.fv-r').length > 10);
        for (const width of [1366, 1280, 1100, 1091, 1090, 1000]) {
          frame.style.width = `${width}px`;
          const out = [];
          page.querySelectorAll('.fv-chain th, .fv-g > td, .fv-r > td').forEach(cell => { const box = cell.getBoundingClientRect(); cell.querySelectorAll('*').forEach(el => { const at = el.getBoundingClientRect(); if (at.width && (at.left < box.left - 1 || at.right > box.right + 1)) out.push(`${width} : ${el.className} « ${norm(el.textContent).slice(0, 40)} » ${Math.round(at.left - box.left)} ${Math.round(at.right - box.right)}`); }); });
          assertDeepEqual(out, []);
          const bar = doc.getElementById('fv-bar').getBoundingClientRect();
          assertTrue(bar.height <= 40 && bar.right <= width, `${width} : barre de ${bar.height} px`);
          assertTrue(doc.documentElement.scrollWidth <= width, `${width} : la page défile de côté`);
        }
      } finally { frame.remove(); leave(); }
    });
  });
  describe('Finance V2 et Contrôle de gestion : les mêmes mots pour « Signaler » (recette du fil expert, 23/12/2026)', function () {
    it('R4 : une OPE toute négative que rien ne tient (aucun budget de fiche) n\'a pas de ligne tant que les négatifs sont écartés ; affichés, elle est listée comme un projet ordinaire', function () {
      const data = tables(); data.Projets.find(row => row.Acronyme === 'NEGATIF').c2025_M10_Fonctionnement = 0;
      const rowOf = settings => F().build(rawOf(data), F().clean(settings), { now: NOW, today: TODAY }).every.find(item => item.name === 'NEGATIF');
      assertEqual(rowOf({ fin: 'both' }), undefined, 'masquée : ni ligne, ni montant');
      assertEqual(rowOf({ fin: 'both', neg: true }).values.att, -800, 'affichée : un projet comme les autres');
    });

    it('une OPE absente du dernier envoi propose, ici et au Contrôle, les trois mêmes demandes et le même message (une seule source : CoreSignal)', function () {
      const row = build({ fin: 'both' }).every.find(item => item.name === 'ABSENTE');
      assertEqual(row.issue.key, 'gone');
      const wanted = window.CoreSignal.asks('absente', { codes: row.codes });
      assertDeepEqual(row.issue.asks, wanted);
      assertDeepEqual(row.issue.asks.map(item => item.to), ['la DR', 'la gestion', 'la personne qui suit le projet']);
      // Le message copié ici est celui que le Contrôle copie pour la même demande (à la ligne près).
      wanted.forEach((item, which) => assertEqual(F().messageOf(row, row.issue.asks[which]), window.CoreSignal.message('absente', { codes: row.codes, name: row.name }, which)));
    });
  });
})();
