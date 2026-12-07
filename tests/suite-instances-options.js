/**
 * Non-regression suite : glisser-déposer entre niveaux et points « en option » dans l'ordre du jour (page Instances, Antoine, 03/12/2026).
 * « Dans la partie ODJ, pouvoir 1) glisser un point pour le passer en sous-point ou en point classique en drag and drop et vice versa ;
 *   2) pour définir que certains points seront en "option" donc pas de timing, ils apparaissent en bas. »
 *
 * Modèle : une case `Instance_Points.En_option` (Bool, créée par le widget). Un point en option n'a ni horaire ni durée comptée (début = fin = la fin du dernier point chronométré), passe
 * après tous les autres et ne retarde rien ; un sous-point suit son point (la case n'a aucun effet sur lui). Glisser-déposer : sur le CENTRE d'une ligne = devient son sous-point, sur son tiers haut
 * ou bas = avant / après ; sur un sous-point = rejoint les sous-points de son point ; le sous-point glissé hors de son point devient un point. Un point qui porte des sous-points ne devient pas
 * sous-point (deux niveaux seulement). Tout s'écrit en un paquet et s'annule d'un clic (message du bas).
 */
(function () {
  'use strict';

  const L = window.InstancesLogic;
  const setup = opts => window.__instancesTestSetup(opts);
  const root = () => document.getElementById('instances-root');
  const q = sel => root().querySelector(sel);
  const qa = sel => Array.from(root().querySelectorAll(sel));
  const attrs = a => Object.keys(a || {}).map(k => `[data-${k}="${a[k]}"]`).join('');
  function click(act, a) {
    const el = q(`[data-act="${act}"]` + attrs(a));
    if (!el) throw new Error(`Bouton introuvable : ${act} ${JSON.stringify(a || {})}`);
    fireMouse(el, 'click');
  }
  const step = key => click('step', { v: key });
  const text = sel => (q(sel) ? q(sel).textContent.replace(/\s+/g, ' ').trim() : '');
  const calls = (type, table) => window.__TEST_CALLS__.filter(c => c.type === type && c.table === table);
  const sortKeys = o => Object.keys(o).sort().reduce((r, k) => { r[k] = o[k]; return r; }, {});
  // Les écritures de points, [id, champs] triées par id (champs triés : l'ordre des clés n'a pas d'importance)
  const writes = () => calls('UpdateRecord', 'Instance_Points').map(c => [c.id, sortKeys(c.fields)]).sort((a, b) => a[0] - b[0]);
  const lastFields = id => { const list = calls('UpdateRecord', 'Instance_Points').filter(c => c.id === id); return list.length ? sortKeys(list[list.length - 1].fields) : null; };
  const point = id => q(`.in-pt[data-pt="${id}"]`);
  const titles = () => qa('.in-pt .in-ptitle').map(e => e.value);
  const toast = () => document.getElementById('toast');
  const ptRow = (id, seance, ordre, titre, extra) => Object.assign({ id, Seance: seance, Ordre: ordre, Titre: titre, Nature: 'Discussion', Duree_min: 20, Projets: ['L'], Invites: ['L'], Lien_type: '', Lien: '' }, extra || {});
  const optionOf = (...ids) => d => ids.forEach(id => { d.Instance_Points.find(p => p.id === id).En_option = true; });
  // Dans le jeu de suite-instances.js : CTO n°14 (séance 2, 09:30) avec les points 1 « Approbation du compte rendu » (10 min), 2 « INNOVX — jalon » (30 min, invités Alice et Chloé) et
  // 3 « Notifications prêtes » (25 min). On y ajoute un sous-point (23) du point 2.
  const withSub = d => d.Instance_Points.push(ptRow(23, 2, 4, 'Sous-point', { Parent: 2 }));

  async function withLayout(fn) {
    const css = await (await fetch('../css/instances.css', { cache: 'no-store' })).text();
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    const host = document.getElementById('app-dom'), before = host.getAttribute('style');
    host.style.cssText = 'display:block;position:absolute;left:0;top:0;width:1600px';
    const view = document.getElementById('view-instances'), wasHidden = view.classList.contains('hidden');
    view.classList.remove('hidden');
    try { await fn(); } finally {
      view.classList.toggle('hidden', wasHidden);
      if (before == null) host.removeAttribute('style'); else host.setAttribute('style', before);
      style.remove();
    }
  }
  // Glisser-déposer simulé : dragstart sur la poignée, dragover / drop sur la cible à la hauteur `f` (0 = haut de la cible, 1 = bas).
  const at = (el, f) => { const r = el.getBoundingClientRect(); return r.top + r.height * f; };
  const dragStart = (id, dt) => point(id).querySelector('[data-drag]').dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
  const dragOver = (target, f, dt) => target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientY: at(target, f) }));
  const dropOn = (target, f, dt) => target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientY: at(target, f) }));
  const marks = () => qa('.in-drop,.in-drop-after,.in-drop-in,.in-drop-no,.in-dragging,.in-dragon').length;

  // ---------------------------------------------------------------------------------------------
  // Logique pure
  // ---------------------------------------------------------------------------------------------
  const P = (id, ordre, duree, extra) => Object.assign({ id, ordre, duree, titre: 'P' + id, option: false, invites: [], subs: [] }, extra || {});
  const fresh = () => [P(1, 1, 10), P(2, 2, 30, { subs: [P(21, 1, 10), P(22, 2, 0)] }), P(3, 3, 15), P(4, 4, 5, { option: true }), P(5, 5, 5, { option: true })];
  const planned = pl => pl.updates.map(u => [u.id, sortKeys(u.fields)]).sort((a, b) => a[0] - b[0]);

  describe('Points en option — règles pures (instances-logic.js)', function () {
    it('créneaux : un point en option passe après tous les autres, sans horaire ni durée (début = fin = la fin du dernier point chronométré) et ne retarde rien', function () {
      const rows = L.schedule([P(1, 1, 10), P(2, 2, 20, { option: true }), P(3, 3, 30)], 540);
      assertDeepEqual(rows.map(r => [r.p.id, r.start, r.end, !!r.option]), [[1, 540, 550, false], [3, 550, 580, false], [2, 580, 580, true]]);
      const none = L.schedule([P(1, 1, 10), P(3, 3, 30)], 540);
      assertFalse(none.some(r => 'option' in r), 'sans option : les lignes n\'ont pas de propriété « option » (rien ne change)');
    });

    it('sous-points d\'un point en option : eux non plus n\'ont pas d\'horaire ; le total et le dépassement du point ne comptent rien', function () {
      const pts = [P(1, 1, 10), P(2, 2, 40, { option: true, subs: [P(21, 1, 10), P(22, 2, 10)] }), P(3, 3, 30)];
      const sc = L.scheduleWithSubs(pts, 540);
      assertDeepEqual(sc.all.map(r => r.p.id), [1, 3, 2, 21, 22], 'ordre de lecture : les points chronométrés, puis le point en option et ses sous-points');
      const opt = sc.top.find(r => r.p.id === 2);
      assertTrue(opt.option && opt.subTotal === 0 && opt.subAll === false && opt.subOver === 0);
      assertDeepEqual(opt.subRows.map(r => [r.start, r.end, !!r.option, !!r.sub]), [[580, 580, true, true], [580, 580, true, true]]);
      assertDeepEqual(sc.top.filter(r => !r.option).map(r => [r.p.id, r.start, r.end]), [[1, 540, 550], [3, 550, 580]]);
    });

    it('conflits et horaire de passage : jamais sur un point en option (pas d\'horaire) ; un invité seulement sur des points en option n\'a pas d\'horaire de passage', function () {
      const guest = { id: 7, personneId: 1, reponse: 'viendra', dispoDe: '09:00', dispoA: '09:20', appel: '' };
      const timed = P(1, 1, 30, { invites: [7] }), opt = P(2, 2, 30, { invites: [7], option: true });
      const sc = L.scheduleWithSubs([timed, opt], 540);
      assertDeepEqual(Object.keys(L.computeConflicts(sc.all, { 7: guest }, () => 'Alice')), ['1'], 'le point chronométré est en conflit, pas celui en option');
      assertEqual(L.firstStartOf(sc.all, 7), '09:00');
      const only = L.scheduleWithSubs([P(1, 1, 30), P(2, 2, 30, { invites: [7], option: true })], 540);
      assertEqual(L.firstStartOf(only.all, 7), '', 'aucun horaire de passage');
      assertEqual(L.horaireState({ passageLe: null }, ''), 'none');
    });

    it('condition de l\'étape ODJ : « un titre et une durée pour chaque point » ne demande pas de durée à un point en option', function () {
      const ctxOf = pts => { const sc = L.scheduleWithSubs(pts, 540); return { seance: { heure: '09:00', points: pts }, cfg: {}, sched: sc.top, schedAll: sc.all, conflicts: {}, guests: [], relectures: {}, endMin: 720 }; };
      const cond = pts => L.stepConditions('odj', ctxOf(pts)).find(c => c.text === 'Un titre et une durée pour chaque point');
      assertFalse(cond([P(1, 1, 0)]).ok, 'un point chronométré sans durée : manque');
      assertTrue(cond([P(1, 1, 10), P(2, 2, 0, { option: true })]).ok, 'un point en option sans durée : rien à dire');
      assertFalse(cond([P(1, 1, 10), P(2, 2, 0, { option: true, titre: '' })]).ok, 'mais il lui faut un titre');
    });
  });

  describe('Glisser-déposer entre niveaux — planification (instances-logic.js)', function () {
    it('un point devient le DERNIER sous-point d\'un autre : Parent, rang resserré chez les points ; la durée du point qui reçoit son premier sous-point devient celle du sous-point (règle des sous-points), signalée', function () {
      const pl = L.planPlacement(fresh(), 3, { kind: 'in', id: 1 });
      assertTrue(pl.ok && pl.nested && !pl.promoted && !pl.noop);
      assertDeepEqual(planned(pl), [[3, { Ordre: 1, Parent: 1 }], [4, { Ordre: 3 }], [5, { Ordre: 4 }]], 'le point 3 part du premier niveau : les points en option remontent d\'un rang');
      assertDeepEqual(pl.durations, [{ id: 1, titre: 'P1', from: 10, to: 15 }], 'le point 1 prend le total de ses sous-points (15 min) au lieu de ses 10 min');
      assertEqual(pl.parentId, 1);
      const into = L.planPlacement(fresh(), 3, { kind: 'in', id: 2 });
      assertDeepEqual(planned(into), [[3, { Parent: 2 }], [4, { Ordre: 3 }], [5, { Ordre: 4 }]], 'après les deux sous-points déjà là (son rang, 3, ne change pas)');
      assertDeepEqual(into.durations, [], 'un sous-point reste vide dans le point 2 : il garde sa durée, rien ne change');
    });

    it('sur un sous-point : le point glissé rejoint les sous-points de ce point, avant ou après lui ; entre deux points : rien de changé pour l\'ordre', function () {
      const before = L.planPlacement(fresh(), 3, { kind: 'before', id: 22 });
      assertDeepEqual(planned(before), [[3, { Ordre: 2, Parent: 2 }], [4, { Ordre: 3 }], [5, { Ordre: 4 }], [22, { Ordre: 3 }]], 'entre les deux sous-points');
      const after = L.planPlacement(fresh(), 3, { kind: 'after', id: 22 });
      assertDeepEqual(planned(after), [[3, { Parent: 2 }], [4, { Ordre: 3 }], [5, { Ordre: 4 }]], 'après le dernier');
    });

    it('deux niveaux seulement : un point qui porte des sous-points ne devient pas sous-point (raison « subs »), ni sur un point, ni sur un sous-point d\'un autre ; sur ses propres sous-points : rien', function () {
      assertDeepEqual(L.planPlacement(fresh(), 2, { kind: 'in', id: 1 }), { ok: false, reason: 'subs' });
      const two = fresh(); two[2].subs = [P(31, 1, 5)];
      assertDeepEqual(L.planPlacement(two, 2, { kind: 'before', id: 31 }), { ok: false, reason: 'subs' });
      assertDeepEqual(L.planPlacement(fresh(), 2, { kind: 'before', id: 21 }), { ok: false, reason: 'target' }, 'sur ses propres sous-points');
      assertDeepEqual(L.planPlacement(fresh(), 2, { kind: 'in', id: 2 }), { ok: false, reason: 'target' }, 'sur lui-même');
      assertEqual(L.planPlacement(fresh(), 99, { kind: 'in', id: 1 }).reason, 'unknown');
      assertEqual(L.planPlacement(fresh(), 1, { kind: 'in', id: 99 }).reason, 'target');
      assertEqual(L.planPlacement(fresh(), 1, { kind: 'in', id: 21 }).reason, 'target', 'on ne devient pas sous-point d\'un sous-point');
    });

    it('un sous-point glissé hors de son point devient un point : Parent remis à zéro, rang parmi les points, 15 min s\'il n\'avait pas de durée ; son ancien point peut changer de durée (signalé)', function () {
      const pl = L.planPlacement(fresh(), 22, { kind: 'before', id: 1 });
      assertTrue(pl.ok && pl.promoted && !pl.nested);
      assertDeepEqual(planned(pl), [[1, { Ordre: 2 }], [2, { Ordre: 3 }], [3, { Ordre: 4 }], [4, { Ordre: 5 }], [5, { Ordre: 6 }], [22, { Duree_min: 15, Ordre: 1, Parent: 0 }]]);
      assertDeepEqual(pl.durations, [{ id: 2, titre: 'P2', from: 30, to: 10 }], 'le point 2 n\'a plus qu\'un sous-point, rempli : il prend ses 10 min');
      const keep = L.planPlacement(fresh(), 21, { kind: 'after', id: 3 });
      assertDeepEqual(planned(keep).filter(u => u[0] === 21), [[21, { Ordre: 4, Parent: 0 }]], 'avec une durée (10 min), elle est conservée : pas de Duree_min écrit');
      assertDeepEqual(planned(L.planPlacement(fresh(), 21, { kind: 'end' })).filter(u => u[0] === 21), [[21, { Ordre: 4, Parent: 0 }]], 'zone « tout en bas » : dernier des points chronométrés, devant ceux en option (4 et 5)');
    });

    it('réordonner les sous-points d\'un point ne change que les rangs ; passer d\'un point à un autre change Parent et resserre l\'ancienne fratrie', function () {
      const re = L.planPlacement(fresh(), 22, { kind: 'before', id: 21 });
      assertDeepEqual(planned(re), [[21, { Ordre: 2 }], [22, { Ordre: 1 }]]);
      assertFalse(re.nested || re.promoted || re.optionChanged);
      const two = fresh(); two[2].subs = [P(31, 1, 5)];
      const mv = L.planPlacement(two, 21, { kind: 'after', id: 31 });
      assertTrue(mv.nested, 'il change de point : le message le dit');
      assertDeepEqual(planned(mv), [[21, { Ordre: 2, Parent: 3 }], [22, { Ordre: 1 }]], 'son ancien point garde 22 en premier rang');
    });

    it('point en option : « début » ou « fin » de la liste des options, ou à côté d\'un point (il prend l\'état de la cible) ; les chronométrés restent devant', function () {
      const start = L.planPlacement(fresh(), 1, { kind: 'option', where: 'start' });
      assertDeepEqual(planned(start), [[1, { En_option: true, Ordre: 3 }], [2, { Ordre: 1 }], [3, { Ordre: 2 }]], 'devant les points 4 et 5, déjà en option');
      assertTrue(start.optionChanged && start.option);
      const end = L.planPlacement(fresh(), 1, { kind: 'option', where: 'end' });
      assertDeepEqual(planned(end), [[1, { En_option: true, Ordre: 5 }], [2, { Ordre: 1 }], [3, { Ordre: 2 }], [4, { Ordre: 3 }], [5, { Ordre: 4 }]]);
      const near = L.planPlacement(fresh(), 3, { kind: 'before', id: 5 });
      assertDeepEqual(planned(near), [[3, { En_option: true, Ordre: 4 }], [4, { Ordre: 3 }]], 'avant un point en option : il l\'est aussi');
      const back = L.planPlacement(fresh(), 4, { kind: 'before', id: 1 });
      assertDeepEqual(planned(back), [[1, { Ordre: 2 }], [2, { Ordre: 3 }], [3, { Ordre: 4 }], [4, { En_option: false, Ordre: 1 }]], 'avant un point chronométré : il retrouve un horaire');
      assertFalse(back.option);
    });

    it('un point en option qui devient sous-point : la case est remise à faux (un sous-point n\'a pas d\'état propre) ; un point sans durée qui sort d\'un point passe en option sans durée imposée', function () {
      const nest = L.planPlacement(fresh(), 4, { kind: 'in', id: 1 });
      assertDeepEqual(planned(nest).filter(u => u[0] === 4), [[4, { En_option: false, Ordre: 1, Parent: 1 }]]);
      assertDeepEqual(nest.durations, [{ id: 1, titre: 'P1', from: 10, to: 5 }]);
      const toOpt = L.planPlacement(fresh(), 22, { kind: 'option', where: 'end' });
      assertDeepEqual(planned(toOpt).filter(u => u[0] === 22), [[22, { En_option: true, Ordre: 6, Parent: 0 }]], 'en option : pas de Duree_min par défaut');
    });

    it('déposer au même endroit ne change rien (noop) ; une option déjà en option au même rang aussi', function () {
      assertTrue(L.planPlacement(fresh(), 1, { kind: 'before', id: 2 }).noop, 'le point 1 est déjà avant le point 2');
      assertTrue(L.planPlacement(fresh(), 1, { kind: 'before', id: 2 }).ok);
      assertTrue(L.planPlacement(fresh(), 5, { kind: 'option', where: 'end' }).noop, 'déjà le dernier des points en option');
      assertTrue(L.planPlacement(fresh(), 3, { kind: 'end' }).noop, 'déjà le dernier des points chronométrés');
    });
  });

  describe('Passer un point en option — planification (instances-logic.js)', function () {
    it('en option : dernier des points en option ; rétabli : dernier des points chronométrés ; déjà dans l\'état voulu : rien', function () {
      const on = L.planOption(fresh(), 3, true);
      assertDeepEqual(planned(on), [[3, { En_option: true, Ordre: 5 }], [4, { Ordre: 3 }], [5, { Ordre: 4 }]]);
      const off = L.planOption(fresh(), 4, false);
      assertDeepEqual(planned(off), [[4, { En_option: false }]], 'le point 4 est déjà au rang qui suit les points chronométrés : seule la case change');
      assertTrue(L.planOption(fresh(), 1, false).noop && L.planOption(fresh(), 4, true).noop);
    });

    it('rétabli sans durée : 15 min (un point chronométré en a besoin) ; un sous-point n\'a pas d\'état « option » propre', function () {
      const pts = fresh(); pts[3].duree = 0;
      assertDeepEqual(planned(L.planOption(pts, 4, false)), [[4, { Duree_min: 15, En_option: false }]]);
      assertDeepEqual(L.planOption(fresh(), 21, true), { ok: false, reason: 'sub' });
    });
  });

  // ---------------------------------------------------------------------------------------------
  // Dans la page Instances
  // ---------------------------------------------------------------------------------------------
  describe('Points en option — dans la page Instances', function () {
    it('lecture : un point dont la case est cochée passe après les autres, même avec un rang plus petit ; son horaire est « option », sa durée n\'est pas comptée ; un sous-point ignore la case', async function () {
      await setup({ rows: d => { optionOf(2)(d); withSub(d); d.Instance_Points.find(p => p.id === 23).En_option = true; } });
      step('odj');
      assertDeepEqual(titles(), ['Approbation du compte rendu', 'Notifications prêtes', 'INNOVX — jalon'], 'les points chronométrés d\'abord');
      assertEqual(text('.in-pt[data-pt="2"] .in-ptime'), 'option');
      assertTrue(point(2).classList.contains('in-opt'));
      assertEqual(text('.in-pt[data-pt="3"] .in-ptime'), '09:40–10:05', 'la durée du point en option (30 min) ne retarde pas le suivant');
      assertTrue(text('.in-toolbar .in-total').indexOf('3 points (dont 1 en option) · 35 min · fin 10:05') === 0, text('.in-toolbar .in-total'));
      assertFalse(!!point(2).querySelector('.in-pdur input'), 'pas de zone de durée');
      assertTrue(!!point(2).querySelector('.in-pdur.in-nodur'), 'seulement un tiret, durée saisie conservée');
      click('sub-toggle', { id: 2 });
      assertFalse(point(23).classList.contains('in-opt') && !!point(23).querySelector('.in-opttog'), 'le sous-point n\'a pas de bouton « option »');
      assertEqual(text('.in-pt[data-pt="23"] .in-ptime'), '–', 'et son horaire reste vide : il suit son point');
      assertFalse(!!point(23).querySelector('.in-opttog'));
      assertEqual(point(3).querySelector('.in-opttog').getAttribute('aria-pressed'), 'false');
      assertEqual(point(2).querySelector('.in-opttog').getAttribute('aria-pressed'), 'true');
    });

    it('l\'intitulé « En option » n\'existe que s\'il y a un point en option ; il compte les points ; les zones de dépôt du bas dépendent de la présence d\'options', async function () {
      const kinds = () => qa('.in-pts > *').map(e => (e.classList.contains('in-pt') ? 'pt' : (e.classList.contains('in-optgh') ? 'optgh' : (e.classList.contains('in-dropopt') ? 'dropopt' : (e.classList.contains('in-dropend') ? 'dropend' : '?')))));
      await setup();
      step('odj');
      assertFalse(!!q('.in-optgh'), 'aucun point en option : pas d\'intitulé');
      assertDeepEqual(kinds(), ['pt', 'pt', 'pt', 'dropend', 'dropopt'], 'zone « tout en bas » puis zone « en option »');
      await setup({ rows: optionOf(2, 3) });
      step('odj');
      assertTrue(text('.in-optgh').indexOf('En option2') === 0 && text('.in-optgh').indexOf('sans horaire ni durée') > 0, text('.in-optgh'));
      assertDeepEqual(kinds(), ['pt', 'optgh', 'pt', 'pt', 'dropopt'], 'l\'intitulé juste avant les points en option, la zone du bas (= dernier des points en option) après');
    });

    it('bouton « Mettre en option » : un clic écrit la case et les rangs (le point descend tout en bas), l\'intitulé apparaît, les horaires se resserrent, le conflit d\'invité du point disparaît ; le message annule d\'un clic', async function () {
      await setup();
      step('odj');
      assertTrue(point(2).classList.contains('in-flag'), 'au départ, le point 2 est en conflit de disponibilité (Chloé)');
      click('pt-opt', { id: 2 });
      assertDeepEqual(writes(), [[2, { En_option: true, Ordre: 3 }], [3, { Ordre: 2 }]]);
      await waitFor(() => !!q('.in-optgh'), 'intitulé « En option »');
      assertDeepEqual(titles(), ['Approbation du compte rendu', 'Notifications prêtes', 'INNOVX — jalon']);
      assertFalse(point(2).classList.contains('in-flag'), 'plus de conflit : pas d\'horaire');
      assertEqual(text('.in-pt[data-pt="3"] .in-ptime'), '09:40–10:05');
      await waitFor(() => toast().textContent.indexOf('« INNOVX — jalon » est en option : sans horaire ni durée, tout en bas') === 0, 'message');
      assertTrue(toast().textContent.indexOf('cliquez ici pour annuler') > 0, toast().textContent);
      window.__TEST_CALLS__.length = 0;
      fireMouse(toast(), 'click');
      await waitFor(() => !q('.in-optgh'), 'retour à l\'ordre d\'avant');
      assertFalse(!!lastFields(2).En_option, 'la case est remise à faux (valeur d\'avant : vide)');
      assertEqual(lastFields(2).Ordre, 2);
      assertEqual(lastFields(3).Ordre, 3);
      assertDeepEqual(titles(), ['Approbation du compte rendu', 'INNOVX — jalon', 'Notifications prêtes']);
    });

    it('bouton « En option » d\'un point en option : le rend chronométré, dernier des points chronométrés (avant les autres options) ; le message le dit', async function () {
      await setup({ rows: optionOf(2) });
      step('odj');
      click('pt-opt', { id: 2 });
      assertDeepEqual(writes(), [[2, { En_option: false, Ordre: 3 }], [3, { Ordre: 2 }]]);
      await waitFor(() => !q('.in-optgh'), 'plus d\'option');
      assertDeepEqual(titles(), ['Approbation du compte rendu', 'Notifications prêtes', 'INNOVX — jalon']);
      assertEqual(text('.in-pt[data-pt="2"] .in-ptime'), '10:05–10:35', 'il a retrouvé son horaire (30 min, après le point 3)');
      await waitFor(() => toast().textContent.indexOf('« INNOVX — jalon » retrouve un horaire') === 0, 'message');
    });

    it('flèches : un point chronométré ne passe jamais sous les options (flèche du bas grisée sur le dernier), un point en option se range parmi les options', async function () {
      await setup({ rows: optionOf(2, 3) });
      step('odj');
      const btn = (act, id) => q(`[data-act="${act}"][data-id="${id}"]`);
      assertTrue(btn('pt-down', 1).disabled, 'point 1 : seul point chronométré, la flèche du bas ne le fait pas passer sous les options');
      assertTrue(btn('pt-up', 1).disabled);
      assertTrue(btn('pt-up', 2).disabled && !btn('pt-down', 2).disabled, 'le premier des points en option ne remonte pas parmi les points chronométrés');
      assertTrue(!btn('pt-up', 3).disabled && btn('pt-down', 3).disabled);
      click('pt-down', { id: 2 });
      assertDeepEqual(writes(), [[2, { Ordre: 3 }], [3, { Ordre: 2 }]]);
      await waitFor(() => titles()[1] === 'Notifications prêtes', 'options permutées');
      assertDeepEqual(titles(), ['Approbation du compte rendu', 'Notifications prêtes', 'INNOVX — jalon']);
    });

    it('nouveau point : à la fin des points CHRONOMÉTRÉS (les options descendent d\'un rang) ; Entrée dans le titre d\'un point en option : le nouveau point est en option aussi', async function () {
      await setup({ rows: optionOf(3) });
      step('odj');
      click('pt-add');
      const added = await waitFor(() => calls('AddRecord', 'Instance_Points')[0], 'point ajouté');
      assertEqual(added.fields.Ordre, 3, 'après les deux points chronométrés');
      assertFalse('En_option' in added.fields, 'chronométré');
      assertEqual(lastFields(3).Ordre, 4, 'le point en option descend d\'un rang');
      window.__TEST_CALLS__.length = 0;
      await setup({ rows: optionOf(3) });
      step('odj');
      const ta = point(3).querySelector('.in-ptitle');
      ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      const add2 = await waitFor(() => calls('AddRecord', 'Instance_Points')[0], 'point ajouté après le point en option');
      assertEqual(add2.fields.En_option, true, 'après un point en option : en option');
      assertEqual(add2.fields.Ordre, 4);
    });

    it('vue d\'ensemble, Cellule op, invités : « option » à la place de l\'heure ; un invité seulement sur un point en option n\'a ni conflit ni horaire de passage', async function () {
      await setup({ rows: optionOf(2) });
      assertTrue(qa('.in-mrow .in-mt.in-opt').length === 1 && text('.in-mrow .in-mt.in-opt') === 'option', 'vue d\'ensemble : la ligne du point en option');
      step('cellule');
      assertEqual(qa('.in-cotime.in-opt').length, 1);
      assertEqual(text('.in-cotime.in-opt b'), 'option');
      assertEqual(qa('.in-copt .in-cottl').pop().textContent, 'INNOVX — jalon', 'les options en dernier');
      step('invites');
      const sj = qa('.in-sj').map(e => e.textContent);
      assertTrue(sj.some(t => t.indexOf('option · INNOVX') === 0), 'sujets des invités : ' + sj.join(' | '));
      assertEqual(qa('.in-grow.in-flag').length, 0, 'plus de conflit de disponibilité de Chloé');
    });

    it('un point qui porte des sous-points et qu\'on met en option : ses sous-points le suivent, sans horaire ; chronométré de nouveau, ils retrouvent leurs horaires', async function () {
      await setup({ rows: withSub });
      step('odj');
      click('pt-opt', { id: 2 });
      await waitFor(() => !!q('.in-optgh'), 'option');
      click('sub-toggle', { id: 2 });
      assertEqual(text('.in-pt[data-pt="23"] .in-ptime'), '–');
      assertFalse(!!point(23).querySelector('.in-pdur input'), 'pas de durée pour un sous-point sous une option');
      click('pt-opt', { id: 2 });
      await waitFor(() => !q('.in-optgh'), 'chronométré de nouveau');
      assertTrue(/^\d\d:\d\d/.test(text('.in-pt[data-pt="23"] .in-ptime')), text('.in-pt[data-pt="23"] .in-ptime'));
    });
  });

  describe('Glisser-déposer entre niveaux — dans la page Instances', function () {
    it('centre d\'une ligne : le point devient son sous-point (étiquette « Devient sous-point de ce point », la ligne ne grandit pas) ; tiers haut / bas : avant / après comme avant', async function () {
      await withLayout(async () => {
        await setup();
        step('odj');
        const dt = new DataTransfer(), h0 = point(1).getBoundingClientRect().height;
        dragStart(3, dt);
        dragOver(point(1), 0.15, dt);
        assertTrue(point(1).classList.contains('in-drop') && !point(1).classList.contains('in-drop-in'), 'tiers haut : trait au-dessus');
        dragOver(point(1), 0.9, dt);
        assertTrue(point(1).classList.contains('in-drop-after') && !point(1).classList.contains('in-drop'), 'tiers bas : trait dessous');
        dragOver(point(1), 0.5, dt);
        assertTrue(point(1).classList.contains('in-drop-in'), 'centre : entouré');
        assertFalse(point(1).classList.contains('in-drop') || point(1).classList.contains('in-drop-after'));
        assertEqual(getComputedStyle(point(1), '::after').content, '"Devient sous-point de ce point"');
        assertEqual(point(1).getBoundingClientRect().height, h0, 'rien ne grandit pendant le glissement');
        dragOver(point(3), 0.5, dt);
        assertEqual(qa('.in-drop-in,.in-drop,.in-drop-after').length, 0, 'sur lui-même : aucune marque');
      });
    });

    it('déposer au centre d\'un point : il devient son dernier sous-point (une écriture groupée), le point s\'ouvre sur lui ; le message dit la nouvelle durée et annule d\'un clic', async function () {
      await withLayout(async () => {
        await setup();
        step('odj');
        const dt = new DataTransfer();
        dragStart(3, dt);
        dragOver(point(1), 0.5, dt);
        dropOn(point(1), 0.5, dt);
        assertDeepEqual(writes(), [[3, { Ordre: 1, Parent: 1 }]]);
        await waitFor(() => !!q('.in-pt.in-sub[data-pt="3"]'), 'sous-point affiché');
        assertEqual(point(1).querySelector('.in-subtog').getAttribute('aria-expanded'), 'true', 'le point s\'est ouvert : le sous-point se voit arriver');
        assertEqual(point(1).querySelector('.in-subn').textContent, '1');
        assertEqual(marks(), 0, 'plus de marque de glissement');
        await waitFor(() => toast().textContent.indexOf('« Notifications prêtes » est devenu sous-point de « Approbation du compte rendu »') === 0, 'message');
        const msg = toast().textContent;
        assertTrue(msg.indexOf('« Approbation du compte rendu » dure maintenant 25 min (avant : 10 min)') > 0 && msg.indexOf('cliquez ici pour annuler') > 0, msg);
        window.__TEST_CALLS__.length = 0;
        fireMouse(toast(), 'click');
        await waitFor(() => !q('.in-pt.in-sub[data-pt="3"]') && qa('.in-pt').length === 3, 'annulé');
        assertEqual(lastFields(3).Ordre, 3); assertFalse(!!lastFields(3).Parent, 'plus de point parent (valeur d\'avant : vide)');
        assertDeepEqual(titles(), ['Approbation du compte rendu', 'INNOVX — jalon', 'Notifications prêtes']);
      });
    });

    it('un sous-point glissé hors de son point devient un point à l\'endroit visé ; sur un autre point, il en devient le sous-point ; entre ses frères, il change d\'ordre (sans message)', async function () {
      await withLayout(async () => {
        await setup({ rows: d => { withSub(d); d.Instance_Points.push(ptRow(24, 2, 5, 'Deuxième sous-point', { Parent: 2 })); } });
        step('odj');
        click('sub-toggle', { id: 2 });
        let dt = new DataTransfer();
        dragStart(24, dt);
        dragOver(point(23), 0.2, dt);
        assertTrue(point(23).classList.contains('in-drop'), 'entre ses frères : trait au-dessus du sous-point');
        dropOn(point(23), 0.2, dt);
        assertDeepEqual(writes(), [[23, { Ordre: 2 }], [24, { Ordre: 1 }]], 'simple changement d\'ordre : ni Parent ni message');
        await waitFor(() => qa('.in-pt.in-sub .in-ptitle').map(e => e.value).join() === 'Deuxième sous-point,Sous-point', 'sous-points permutés');
        window.__TEST_CALLS__.length = 0;
        // hors de son point : avant « Notifications prêtes »
        dt = new DataTransfer();
        dragStart(23, dt);
        dragOver(point(3), 0.15, dt);
        dropOn(point(3), 0.15, dt);
        const w = writes();
        assertDeepEqual(w.find(x => x[0] === 23)[1], { Ordre: 3, Parent: 0 }, 'le sous-point devient un point, avant le point 3');
        assertDeepEqual(w.find(x => x[0] === 3)[1], { Ordre: 4 });
        await waitFor(() => !!q('.in-pt:not(.in-sub)[data-pt="23"]'), 'devenu un point');
        await waitFor(() => toast().textContent.indexOf('« Sous-point » est devenu un point') === 0, 'message');
        assertTrue(toast().textContent.indexOf('« INNOVX — jalon » dure maintenant 20 min (avant : 40 min)') > 0, toast().textContent);
        // sur le centre d'un autre point : sous-point de celui-là
        window.__TEST_CALLS__.length = 0;
        dt = new DataTransfer();
        dragStart(24, dt);
        dragOver(point(1), 0.5, dt);
        dropOn(point(1), 0.5, dt);
        assertDeepEqual(lastFields(24), { Parent: 1 }, 'il passe d\'un point à un autre (son rang, 1, ne change pas)');
      });
    });

    it('un point qui porte des sous-points ne devient pas sous-point : pas de « centre » sur les autres lignes, la moitié haute = avant, la basse = après (jamais de refus, jamais une ligne où rien ne bouge)', async function () {
      await withLayout(async () => {
        await setup({ rows: withSub });
        step('odj');
        const dt = new DataTransfer();
        dragStart(2, dt);
        dragOver(point(1), 0.45, dt);
        assertTrue(point(1).classList.contains('in-drop') && !point(1).classList.contains('in-drop-in'), 'juste au-dessus du milieu : avant, pas « devient sous-point »');
        dragOver(point(3), 0.55, dt);
        assertTrue(point(3).classList.contains('in-drop-after') && !point(3).classList.contains('in-drop-in'), 'juste sous le milieu : après');
        dragOver(point(1), 0.55, dt);
        assertEqual(qa('.in-drop,.in-drop-after,.in-drop-in').length, 0, 'après le point 1 = où il est déjà : aucun trait');
        assertEqual(qa('.in-drop-no').length, 0, 'plus aucun trait rouge');
        dragOver(point(3), 0.9, dt);
        assertTrue(point(3).classList.contains('in-drop-after'), 'tiers bas : après, comme avant');
        dropOn(point(3), 0.9, dt);
        assertEqual(writes().filter(w => 'Parent' in w[1]).length, 0, 'jamais de sous-point');
        assertTrue(writes().length > 0, 'le point 2 passe après le point 3');
        await waitFor(() => titles()[2] === 'INNOVX — jalon', 'point 2 en dernier');
        assertEqual(marks(), 0);
      });
    });

    it('un point qui porte des sous-points, glissé sur un sous-point d\'un autre point : il se place après cet autre point, jamais au milieu de ses sous-points', async function () {
      await withLayout(async () => {
        await setup({ rows: d => { d.Instance_Points.push(ptRow(31, 2, 5, 'Sous-point du 3', { Parent: 3 }), ptRow(32, 2, 6, 'Sous-point du 1', { Parent: 1 })); } });
        step('odj');
        click('sub-toggle', { id: 3 });
        const dt = new DataTransfer();
        dragStart(1, dt);
        dragOver(point(31), 0.2, dt);
        assertFalse(point(31).classList.contains('in-drop'), 'pas de trait entre les sous-points');
        assertEqual(qa('.in-drop-after').length, 1, 'trait sous le bloc du point 3 (après ses sous-points)');
        dropOn(point(31), 0.2, dt);
        assertDeepEqual(writes(), [[1, { Ordre: 3 }], [2, { Ordre: 1 }], [3, { Ordre: 2 }]], 'le point 1 passe après le point 3, rien d\'autre : il reste un point');
      });
    });

    it('glisser un point sur l\'intitulé « En option » : il devient le premier des points en option ; sur la zone du bas : le dernier ; sur un point chronométré : une option retrouve un horaire', async function () {
      await withLayout(async () => {
        await setup({ rows: optionOf(3) });
        step('odj');
        let dt = new DataTransfer();
        dragStart(1, dt);
        const header = q('.in-optgh');
        dragOver(header, 0.5, dt);
        assertTrue(header.classList.contains('in-drop-in'), 'l\'intitulé s\'allume');
        dropOn(header, 0.5, dt);
        assertDeepEqual(writes(), [[1, { En_option: true, Ordre: 2 }], [2, { Ordre: 1 }]], 'premier des points en option, devant le point 3');
        await waitFor(() => text('.in-optgh').indexOf('En option2') === 0, 'deux points en option');
        assertDeepEqual(titles(), ['INNOVX — jalon', 'Approbation du compte rendu', 'Notifications prêtes']);
        window.__TEST_CALLS__.length = 0;
        dt = new DataTransfer();
        dragStart(2, dt);
        const zone = q('.in-dropopt');
        assertTrue(zone.getBoundingClientRect().height >= 30, 'la zone du bas s\'ouvre pendant le glissement : ' + zone.getBoundingClientRect().height);
        dragOver(zone, 0.5, dt);
        assertTrue(zone.classList.contains('in-drop-after'));
        dropOn(zone, 0.5, dt);
        assertDeepEqual(writes(), [[1, { Ordre: 1 }], [2, { En_option: true, Ordre: 3 }], [3, { Ordre: 2 }]], 'le point 2 passe en option, dernier');
        await waitFor(() => titles()[2] === 'INNOVX — jalon', 'point 2 en dernier');
        window.__TEST_CALLS__.length = 0;
        await setup({ rows: optionOf(3) });
        step('odj');
        dt = new DataTransfer();
        dragStart(3, dt);
        dragOver(point(1), 0.15, dt);
        dropOn(point(1), 0.15, dt);
        assertDeepEqual(writes(), [[1, { Ordre: 2 }], [2, { Ordre: 3 }], [3, { En_option: false, Ordre: 1 }]], 'avant un point chronométré : l\'option retrouve un horaire, en premier');
        await waitFor(() => !q('.in-optgh'), 'plus d\'option');
      });
    });

    it('zones de dépôt du bas : repliées hors glissement (aucune place perdue), « Déposer ici pour mettre en option (sans horaire) » pendant le glissement', async function () {
      await withLayout(async () => {
        await setup();
        step('odj');
        const zone = q('.in-dropopt');
        assertTrue(zone.getBoundingClientRect().height < 2, 'invisible hors glissement');
        dragStart(1, new DataTransfer());
        assertEqual(getComputedStyle(zone, '::before').content, '"Déposer ici pour mettre en option (sans horaire)"');
        assertEqual(getComputedStyle(q('.in-dropend:not(.in-dropopt)'), '::before').content, '"Déposer ici pour mettre en dernier"');
      });
    });
  });

  describe('Points en option — mise en page (CSS chargé)', function () {
    it('une ligne en option a la hauteur des autres et les mêmes colonnes ; le bouton « option » est dans la colonne d\'actions de la ligne, dans la carte, sans la faire grandir', async function () {
      await withLayout(async () => {
        await setup({ rows: optionOf(2) });
        step('odj');
        q('.in-pts').style.width = '1190px';
        window.dispatchEvent(new Event('resize'));
        await new Promise(r => setTimeout(r, 220));
        const box = (id, sel) => point(id).querySelector(sel).getBoundingClientRect();
        const h = id => Math.round(point(id).getBoundingClientRect().height);
        assertTrue(h(2) <= h(1) + 1, 'ligne en option : ' + h(2) + ' px contre ' + h(1) + ' px');
        assertTrue(h(1) < 56 && h(3) < 56, 'les autres lignes : ' + h(1) + ' et ' + h(3) + ' px');
        const left = id => Math.round(box(id, '.in-ptitle').left - point(id).getBoundingClientRect().left);
        assertEqual(left(2), left(1), 'le titre commence au même endroit : colonnes alignées');
        assertTrue(box(2, '.in-ptime').width < 70, 'la colonne des heures reste étroite (' + Math.round(box(2, '.in-ptime').width) + ' px)');
        // Le bouton « option » est rangé dans la colonne d'actions du point, à droite (Antoine, 03/12/2026 : la pastille sur le bord haut de la carte gênait) : déplacer, option, supprimer
        const acts = id => Array.from(point(id).querySelectorAll('.in-pact > .in-rel > .in-ibtn, .in-pact > .in-ibtn')).map(b => b.className.replace(/in-|\s+/g, ' ').trim().split(' ').filter(c => ['pmove', 'opttog', 'ptrash'].indexOf(c) >= 0)[0]);
        assertDeepEqual(acts(1), ['pmove', 'opttog', 'ptrash'], 'trois actions dans la colonne, la corbeille en dernier');
        assertDeepEqual(acts(2), ['pmove', 'opttog', 'ptrash']);
        const card = point(2).getBoundingClientRect(), pact = point(2).querySelector('.in-pact').getBoundingClientRect(), btn = point(2).querySelector('.in-opttog').getBoundingClientRect();
        assertTrue(pact.top >= card.top && pact.bottom <= card.bottom, 'la colonne d\'actions reste DANS la carte (' + Math.round(pact.top - card.top) + ' / ' + Math.round(card.bottom - pact.bottom) + ' px de marge)');
        assertTrue(btn.width >= 24 && btn.height >= 14, 'cible assez grande : ' + Math.round(btn.width) + ' × ' + Math.round(btn.height) + ' px');
        assertEqual(getComputedStyle(point(2).querySelector('.in-opttog')).opacity, '1', 'toujours visible, comme les autres actions');
        assertTrue(point(2).querySelector('.in-opttog').classList.contains('in-on'), 'allumé sur un point en option');
        assertFalse(point(1).querySelector('.in-opttog').classList.contains('in-on'), 'éteint sur un point chronométré');
        assertEqual(point(2).querySelectorAll('.in-opttog').length, 1);
        assertEqual(Array.from(point(2).children).filter(c => getComputedStyle(c).position === 'absolute').length, 0, 'plus de pastille posée sur la bordure de la carte');
        const op = getComputedStyle(point(2));
        assertEqual(op.borderTopStyle, 'dashed', 'bordure en pointillés');
        assertEqual(op.borderLeftStyle, 'solid', 'le bandeau de nature reste plein');
        assertTrue(q('.in-optgh').getBoundingClientRect().height < 40, 'l\'intitulé est discret : ' + q('.in-optgh').getBoundingClientRect().height + ' px');
      });
    });

    it('le titre garde sa largeur : le bouton « option » n\'ajoute rien à la ligne (même largeur de titre avec et sans lui, ligne unique)', async function () {
      await withLayout(async () => {
        await setup();
        step('odj');
        q('.in-pts').style.width = '1190px';
        window.dispatchEvent(new Event('resize'));
        await new Promise(r => setTimeout(r, 220));
        const w = id => Math.round(point(id).querySelector('.in-ptitle').getBoundingClientRect().width);
        const w1 = w(1), w3 = w(3);
        assertEqual(w1, w3);
        assertTrue(Math.round(point(1).getBoundingClientRect().height) < 56, 'une seule ligne');
        assertEqual(point(1).querySelector('.in-ttl').querySelectorAll('button').length, 2, 'dans la cellule du titre : seulement le repli des sous-points et la note (comme avant)');
      });
    });
  });
})();
