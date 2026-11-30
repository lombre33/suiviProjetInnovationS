/**
 * Non-regression suite : « Récap » des instances à venir (page Instances, Antoine, 30/11/2026 ; maquette A « Colonnes » + liens entre projets).
 *
 * Deux parties : la logique pure (js/pages/instances-recap.js : horizon, cartes, règle des liens, grille) avec un petit modèle écrit à la main, puis la page
 * (js/pages/page-instances.js + css/instances.css) avec le jeu de données de suite-instances.js complété ci-dessous. « Aujourd'hui » vaut 09/11/2026 :
 *   - CTO Innovation : n°14 (id 2, 23/11/2026, points 1 à 3), n°15 (id 5, 18/01/2027, point 6), n°16 (id 6, 15/02/2027, vide), n°20 (id 8, 13/09/2027, point 10) ;
 *   - Comité innovation : n°22 (id 3, 30/11/2026, points 9 et 5), n°23 (id 7, 29/03/2027, point 7 et son sous-point 8) ;
 *   - projets : INNOVX (10) au point 2 (CTO n°14), au point 5 (Comité n°22) et au point 6 (CTO n°15) ; NOTIFY (11) au point 3 (CTO n°14) et au sous-point 8 (Comité n°23).
 *   Liens attendus : INNOVX 2 ↔ 5 (même mois : face à face) ; INNOVX 5 ↔ 6 et NOTIFY 3 ↔ 8 (autres mois : voies de la gouttière) ; jamais deux points de la même instance.
 */
(function () {
  'use strict';

  const R = window.InstancesRecap;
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
  const text = sel => (q(sel) ? q(sel).textContent.replace(/\s+/g, ' ').trim() : '');
  const calls = (type, table) => window.__TEST_CALLS__.filter(c => c.type === type && c.table === table);
  const lastFields = (type, table, id) => { const list = calls(type, table).filter(c => id == null || c.id === id); return list.length ? list[list.length - 1].fields : null; };
  const prefsNow = () => JSON.parse(lastFields('UpdateRecord', 'Preferences_Widget').Inst_recap);
  const gd = iso => Math.floor(Date.parse(iso + 'T00:00:00Z') / 1000);
  const TODAY = '2026-11-09';

  // ---------------------------------------------------------------------------------------------
  // Partie 1 — logique pure
  // ---------------------------------------------------------------------------------------------
  let pid = 0;
  const projs = { NOVA: 1, ALTEA: 2, BIOSCAN: 3 };
  const pt = (titre, nature, duree, projets, subs) => ({ id: ++pid, titre, nature, duree, projets: (projets || []).map(a => projs[a]), presentateurs: [], subs: subs || [] });
  const mkInst = (id, nom, duree) => ({ id, nom, cfg: { duree, steps: ['odj'] }, seances: [] });
  let sid = 0;
  const addSeance = (inst, num, date, heure, points) => { const se = { id: ++sid, instId: inst.id, num: String(num), date, heure, points, validations: {} }; inst.seances.push(se); return se; };
  function fakeModel() {
    pid = 0; sid = 0;
    const cto = mkInst(1, 'CTO Innovation', 105), com = mkInst(2, 'Comité innovation', 180);
    const projectsById = {}; Object.keys(projs).forEach(a => { projectsById[projs[a]] = { id: projs[a], acro: a }; });
    return { cto, com, m: { instancesMain: [cto, com], projectsById, peopleById: { 1: { id: 1, name: 'Sophie Marchand' } } } };
  }
  const cardsOf = (m, o) => R.buildCards(m, Object.assign({ today: '2026-11-30', horizon: 6, vides: true, folded: {}, progress: () => ({ done: 1, total: 6 }) }, o || {}));

  describe('Récap — réglages et horizon', function () {
    it('« dans n mois » : même quantième, ramené à la fin du mois quand il n\'existe pas', function () {
      assertEqual(R.addMonths('2026-11-30', 6), '2027-05-30');
      assertEqual(R.addMonths('2026-11-30', 12), '2027-11-30');
      assertEqual(R.addMonths('2026-08-31', 6), '2027-02-28');
      assertEqual(R.addMonths('2027-08-30', 6), '2028-02-29', 'année bissextile');
      assertEqual(R.addMonths('2026-12-31', 2), '2027-02-28');
    });

    it('réglages : valeurs par défaut, lecture tolérante d\'une valeur illisible, aller-retour', function () {
      assertDeepEqual(R.parse(''), { actif: false, horizon: 6, dens: 'detail', vides: true, liens: true });
      assertDeepEqual(R.parse('pas du JSON'), R.defaults(), 'illisible : réglages par défaut');
      assertDeepEqual(R.parse('{"actif":true,"horizon":9,"dens":"autre","vides":false,"liens":false}'), { actif: true, horizon: 6, dens: 'detail', vides: false, liens: false }, 'horizon et densité inconnus ignorés');
      const o = { actif: true, horizon: 12, dens: 'compact', vides: false, liens: true };
      assertDeepEqual(R.parse(R.serialize(o)), o);
    });

    it('seules les séances à venir (aujourd\'hui compris) de l\'horizon, par date ; la première de chaque instance est « Prochaine » même si un filtre la masque', function () {
      const { cto, com, m } = fakeModel();
      addSeance(cto, 29, '2026-11-02', '09:00', [pt('Passé', 'information', 10)]);
      addSeance(cto, 30, '2026-11-30', '09:00', [pt('Aujourd\'hui', 'information', 10)]);
      addSeance(cto, 31, '2027-05-30', '09:00', [pt('Dernier jour', 'information', 10)]);
      addSeance(cto, 32, '2027-05-31', '09:00', [pt('Hors horizon', 'information', 10)]);
      addSeance(cto, 0, '', '09:00', [pt('Sans date', 'information', 10)]);
      addSeance(com, 14, '2026-12-17', '14:00', []);
      addSeance(com, 15, '2027-01-28', '14:00', [pt('Un point', 'validation', 20)]);
      const six = cardsOf(m);
      assertDeepEqual(six.map(c => c.instName[0] + c.num), ['C30', 'C14', 'C15', 'C31'], 'trié par date, de gauche et de droite ensemble');
      assertDeepEqual(six.filter(c => c.isNext).map(c => c.instName[0] + c.num), ['C30', 'C14'], 'une « Prochaine » par instance');
      const sans = cardsOf(m, { vides: false });
      assertDeepEqual(sans.map(c => c.num), ['30', '15', '31'], 'séances vides masquées');
      assertDeepEqual(sans.filter(c => c.isNext).map(c => c.num), ['30'], 'la « Prochaine » du Comité (vide) est masquée : aucune autre ne la remplace');
      assertDeepEqual(six.map(c => c.side), [0, 1, 1, 0], 'côté 0 = première instance principale (CTO), 1 = la seconde');
    });

    it('points et sous-points à plat dans l\'ordre de l\'ordre du jour, avec leur heure ; jauge = somme des durées des points / durée de l\'instance', function () {
      const { cto, m } = fakeModel();
      addSeance(cto, 30, '2026-12-14', '09:00', [
        pt('Premier', 'validation', 20, ['NOVA']),
        pt('Retex', 'discussion', 30, [], [pt('BIOSCAN', 'information', 10, ['BIOSCAN']), pt('', 'information', 0)]),
        pt('Dernier', 'information', 15)
      ]);
      const c = cardsOf(m)[0];
      assertDeepEqual(c.rows.map(r => [r.title, r.sub, r.start, r.end, r.durTxt]), [
        ['Premier', false, '09:00', '09:20', '20 min'], ['Retex', false, '09:20', '09:50', '30 min'], ['BIOSCAN', true, '09:20', '09:30', '10 min'], ['', true, '09:30', '', ''], ['Dernier', false, '09:50', '10:05', '15 min']
      ]);
      assertEqual(c.rows[2].parentId, c.rows[1].pointId, 'le sous-point connaît son point');
      assertEqual(c.hours, '09:00 → 10:45', 'plage de la séance : début + durée de l\'instance');
      assertEqual(c.load.sum, 65, 'les sous-points ne comptent pas deux fois');
      assertEqual(c.load.txt, '1 h 05 / 1 h 45');
      assertFalse(c.load.over);
      assertEqual(c.rows[0].projs[0].acro, 'NOVA');
    });

    it('séance trop chargée : la jauge le dit ; séance vide : seule la durée de l\'instance', function () {
      const { cto, m } = fakeModel();
      addSeance(cto, 30, '2026-12-14', '09:00', [pt('Long', 'discussion', 120)]);
      addSeance(cto, 31, '2027-01-18', '09:00', []);
      const [a, b] = cardsOf(m);
      assertTrue(a.load.over);
      assertEqual(a.load.pct, 100, 'la jauge ne dépasse pas 100 %');
      assertEqual(b.load.txt, '1 h 45');
      assertTrue(b.empty && !b.hasPts && !b.expanded);
    });
  });

  describe('Récap — règle des liens entre points d\'un même projet', function () {
    const idsOf = (cards, title) => { const out = []; cards.forEach(c => c.rows.forEach(r => { if (r.title === title) out.push(r.id); })); return out; };
    const linkTitles = (cards, links) => {
      const title = {}; cards.forEach(c => c.rows.forEach(r => { title[r.id] = c.instName[0] + c.num + ':' + r.title; }));
      return links.list.map(l => title[l.a] + ' ~ ' + title[l.b]);
    };

    it('deux passages consécutifs d\'un projet dans deux instances différentes sont reliés, du plus ancien au plus récent', function () {
      const { cto, com, m } = fakeModel();
      addSeance(cto, 30, '2026-12-14', '09:00', [pt('NOVA CTO', 'validation', 20, ['NOVA'])]);
      addSeance(com, 14, '2026-12-17', '14:00', [pt('NOVA Comité', 'validation', 20, ['NOVA'])]);
      assertDeepEqual(linkTitles(cardsOf(m), R.linkPairs(cardsOf(m))), ['C30:NOVA CTO ~ C14:NOVA Comité']);
    });

    it('jamais deux points de la même instance ; la chaîne passe d\'une instance à l\'autre (pas de produit cartésien)', function () {
      const { cto, com, m } = fakeModel();
      addSeance(cto, 30, '2026-12-14', '09:00', [pt('A1', 'validation', 20, ['NOVA']), pt('A2', 'validation', 20, ['NOVA'])]);
      addSeance(cto, 31, '2027-01-18', '09:00', [pt('A3', 'validation', 20, ['NOVA'])]);
      addSeance(com, 14, '2027-02-18', '14:00', [pt('B1', 'validation', 20, ['NOVA'])]);
      addSeance(cto, 32, '2027-03-18', '09:00', [pt('A4', 'validation', 20, ['NOVA'])]);
      const cards = cardsOf(m);
      assertDeepEqual(linkTitles(cards, R.linkPairs(cards)), ['C31:A3 ~ C14:B1', 'C14:B1 ~ C32:A4'], 'seul le dernier passage avant le changement d\'instance est relié, puis le suivant');
    });

    it('un sous-point compte comme un point ; un projet n\'est relié qu\'à lui-même ; une ligne reliée aux deux projets donne deux liens', function () {
      const { cto, com, m } = fakeModel();
      addSeance(cto, 30, '2026-12-14', '09:00', [pt('Retex', 'discussion', 30, [], [pt('Sous BIOSCAN', 'information', 10, ['BIOSCAN'])]), pt('Double', 'validation', 20, ['NOVA', 'ALTEA'])]);
      addSeance(com, 14, '2026-12-17', '14:00', [pt('BIOSCAN Comité', 'validation', 20, ['BIOSCAN']), pt('NOVA Comité', 'validation', 20, ['NOVA']), pt('ALTEA Comité', 'validation', 20, ['ALTEA']), pt('Sans projet', 'validation', 20)]);
      const cards = cardsOf(m);
      assertDeepEqual(linkTitles(cards, R.linkPairs(cards)).sort(), ['C30:Double ~ C14:ALTEA Comité', 'C30:Double ~ C14:NOVA Comité', 'C30:Sous BIOSCAN ~ C14:BIOSCAN Comité'].sort());
      assertEqual(idsOf(cards, 'Sans projet').length, 1);
    });

    it('le lien suit l\'heure, pas seulement la date : deux séances le même jour', function () {
      const { cto, com, m } = fakeModel();
      addSeance(com, 14, '2026-12-17', '14:00', [pt('Après', 'validation', 20, ['NOVA'])]);
      addSeance(cto, 30, '2026-12-17', '09:00', [pt('Avant', 'validation', 20, ['NOVA'])]);
      const cards = cardsOf(m), l = R.linkPairs(cards).list;
      assertEqual(l.length, 1);
      assertEqual(linkTitles(cards, R.linkPairs(cards))[0], 'C30:Avant ~ C14:Après', 'a = le plus tôt');
    });
  });

  describe('Récap — grille : face à face et voies de la gouttière', function () {
    const cellsOf = (grid, t) => grid.cells.filter(c => c.t === t);
    const rowOfTitle = (grid, cards, title) => { let row = 0; cards.forEach(c => c.rows.forEach(r => { if (r.title === title) row = grid.rowAt[r.id].row; })); return row; };

    it('même mois : les deux points sont sur la même ligne (la colonne la plus courte est complétée), un trait les joint', function () {
      const { cto, com, m } = fakeModel();
      addSeance(cto, 30, '2026-12-14', '09:00', [pt('Un', 'information', 10), pt('NOVA CTO', 'validation', 20, ['NOVA']), pt('Trois', 'information', 10)]);
      addSeance(com, 14, '2026-12-17', '14:00', [pt('NOVA Comité', 'validation', 20, ['NOVA'])]);
      const cards = cardsOf(m), grid = R.layout(cards);
      assertEqual(rowOfTitle(grid, cards, 'NOVA CTO'), rowOfTitle(grid, cards, 'NOVA Comité'), 'face à face');
      assertDeepEqual(grid.routes.map(r => r.kind), ['face']);
      assertEqual(cellsOf(grid, 'face').length, 1);
      assertTrue(cellsOf(grid, 'fill').length >= 1, 'la carte du Comité est prolongée par des lignes de décalage (bordures latérales)');
      const month = cellsOf(grid, 'month')[0];
      assertEqual(month.row, 2);
      assertEqual(month.label, 'décembre 2026');
    });

    it('au-delà de 4 lignes de décalage, pas de face à face : le lien passe par la gouttière', function () {
      const { cto, com, m } = fakeModel();
      const filler = n => Array.from({ length: n }, (_, i) => pt('F' + n + '-' + i, 'information', 5));
      addSeance(cto, 30, '2026-12-14', '09:00', filler(MAX + 1).concat([pt('NOVA CTO', 'validation', 20, ['NOVA'])]));
      addSeance(com, 14, '2026-12-17', '14:00', [pt('NOVA Comité', 'validation', 20, ['NOVA'])]);
      const cards = cardsOf(m), grid = R.layout(cards);
      assertDeepEqual(grid.routes.map(r => r.kind), ['lane'], 'décalage trop grand');
      assertTrue(rowOfTitle(grid, cards, 'NOVA CTO') !== rowOfTitle(grid, cards, 'NOVA Comité'));
      // à la limite : encore face à face
      const b = fakeModel();
      addSeance(b.cto, 30, '2026-12-14', '09:00', filler(MAX).concat([pt('NOVA CTO', 'validation', 20, ['NOVA'])]));
      addSeance(b.com, 14, '2026-12-17', '14:00', [pt('NOVA Comité', 'validation', 20, ['NOVA'])]);
      const cards2 = cardsOf(b.m);
      assertDeepEqual(R.layout(cards2).routes.map(r => r.kind), ['face'], 'jusqu\'à 4 lignes de décalage');
    });
    const MAX = R.MAX_SHIFT;

    it('autre mois : trait à angle droit par une voie ; deux extrémités et un segment vertical, chaque trait sur sa voie tant qu\'ils se chevauchent', function () {
      const { cto, com, m } = fakeModel();
      addSeance(cto, 30, '2026-12-14', '09:00', [pt('NOVA CTO', 'validation', 20, ['NOVA']), pt('ALTEA CTO', 'validation', 20, ['ALTEA'])]);
      addSeance(com, 14, '2027-01-28', '14:00', [pt('ALTEA Comité', 'validation', 20, ['ALTEA']), pt('NOVA Comité', 'validation', 20, ['NOVA'])]);
      const cards = cardsOf(m), grid = R.layout(cards);
      assertDeepEqual(grid.routes.map(r => r.kind), ['lane', 'lane']);
      assertDeepEqual(grid.routes.map(r => r.lane).sort(), [1, 2], 'deux traits qui se chevauchent : deux voies');
      assertEqual(cellsOf(grid, 'end').length, 4);
      assertEqual(cellsOf(grid, 'end').filter(c => c.pos === 'top').length, 2);
      assertEqual(cellsOf(grid, 'lane').length, 2);
      cellsOf(grid, 'lane').forEach(l => assertTrue(l.r2 > l.r1 && l.col >= 3 && l.col <= 6, 'segment vertical dans la gouttière'));
      const ends = cellsOf(grid, 'end');
      ends.forEach(e => { if (e.side === 0) assertTrue(/^2 \/ [3-6]$/.test(e.cols), 'côté gauche : de la 1re colonne de la gouttière à la voie'); else assertTrue(/^[3-6] \/ 7$/.test(e.cols), 'côté droit : de la voie à la dernière colonne'); });
    });

    it('des traits qui ne se chevauchent pas réutilisent la même voie', function () {
      const { cto, com, m } = fakeModel();
      addSeance(cto, 30, '2026-12-14', '09:00', [pt('NOVA CTO', 'validation', 20, ['NOVA'])]);
      addSeance(com, 14, '2027-01-28', '14:00', [pt('NOVA Comité', 'validation', 20, ['NOVA'])]);
      addSeance(cto, 31, '2027-03-18', '09:00', [pt('ALTEA CTO', 'validation', 20, ['ALTEA'])]);
      addSeance(com, 15, '2027-04-22', '14:00', [pt('ALTEA Comité', 'validation', 20, ['ALTEA'])]);
      const grid = R.layout(cardsOf(m));
      assertDeepEqual(grid.routes.map(r => r.lane), [1, 1]);
    });

    it('séance repliée : tous ses liens s\'accrochent à son en-tête ; sans les liens, aucun trait et aucun décalage', function () {
      const { cto, com, m } = fakeModel();
      addSeance(cto, 30, '2026-12-14', '09:00', [pt('Un', 'information', 10), pt('NOVA CTO', 'validation', 20, ['NOVA'])]);
      addSeance(com, 14, '2026-12-17', '14:00', [pt('NOVA Comité', 'validation', 20, ['NOVA'])]);
      const open = cardsOf(m);
      const folded = cardsOf(m, { folded: { ['1:1']: true } });
      const g = R.layout(folded);
      assertFalse(folded[0].expanded);
      assertEqual(g.cells.filter(c => c.t === 'pt' && c.side === 0).length, 0, 'plus de points affichés à gauche');
      const hdrRow = g.cells.find(c => c.t === 'hdr' && c.side === 0).row;
      assertEqual(g.rowAt[folded[0].rows[1].id].row, hdrRow, 'le point replié se lit sur la ligne de l\'en-tête');
      assertEqual(g.routes.length, 1);
      const none = R.layout(open, { liens: false });
      assertEqual(none.routes.length, 0);
      assertEqual(none.cells.filter(c => c.t === 'face' || c.t === 'end' || c.t === 'lane').length, 0);
      assertEqual(none.cells.filter(c => c.t === 'fill').length, 0, 'sans liens, pas de lignes de décalage');
    });

    it('chaque mois a son intitulé et ses lignes ; une séance sans point affiche « aucun point »', function () {
      const { cto, com, m } = fakeModel();
      addSeance(cto, 30, '2026-12-14', '09:00', []);
      addSeance(com, 14, '2027-01-28', '14:00', [pt('Seul', 'validation', 20)]);
      const g = R.layout(cardsOf(m));
      assertDeepEqual(cellsOf(g, 'month').map(c => c.label), ['décembre 2026', 'janvier 2027']);
      assertEqual(cellsOf(g, 'none').length, 1);
      assertEqual(cellsOf(g, 'hdr').length, 2);
      assertEqual(cellsOf(g, 'foot').length, 2);
      assertTrue(cellsOf(g, 'month')[1].row > cellsOf(g, 'foot')[0].row, 'les mois se suivent sans chevauchement');
    });
  });

  // ---------------------------------------------------------------------------------------------
  // Partie 2 — la page
  // ---------------------------------------------------------------------------------------------
  const heure = (iso, t) => L.parisToEpoch(iso, t);
  const seanceRow = (id, inst, num, iso, t) => ({ id, Nom: (inst === 1 ? 'CTO Innovation#' : 'Comité innovation#') + num, Instance: inst, Numero: String(num), date: gd(iso), Heure: heure(iso, t), Salle: 0, Mail_invitation_le: null, Mail_CR_le: null, CR_V0_le: null, CR_V0_par: 0, CR_PDF: null });
  const pointRow = (id, seance, ordre, titre, nature, duree, projets, extra) => Object.assign({ id, Seance: seance, Ordre: ordre, Titre: titre, Nature: nature, Duree_min: duree, Projets: ['L'].concat(projets || []), Invites: ['L'], Presentateurs: ['L'], Lien_type: '', Lien: '' }, extra || {});
  function recapRows(d) {
    d.Suivi_Instance.push(
      seanceRow(5, 1, 15, '2027-01-18', '10:45'), seanceRow(6, 1, 16, '2027-02-15', '10:45'), seanceRow(7, 2, 23, '2027-03-29', '14:00'), seanceRow(8, 1, 20, '2027-09-13', '09:30')
    );
    d.Instance_Points.push(
      pointRow(5, 3, 2, 'INNOVX — financement', 'Validation', 30, [10], { Presentateurs: ['L', 1] }),
      pointRow(9, 3, 1, 'Bilan du trimestre', 'Information', 15),
      pointRow(6, 5, 1, 'INNOVX — avenant', 'Validation', 20, [10]),
      pointRow(7, 7, 1, 'Retour d\'expérience', 'Discussion', 30),
      pointRow(8, 7, 1, 'NOTIFY — retex', 'Information', 10, [11], { Parent: 7 }),
      pointRow(10, 8, 1, 'Revue 2027', 'Discussion', 45)
    );
  }
  const recapSetup = opts => setup(Object.assign({ rows: d => { recapRows(d); if (opts && opts.rows) opts.rows(d); } }, opts && opts.tables ? { tables: opts.tables } : {}));
  const openRecap = async opts => { await recapSetup(opts); click('recap-open'); };
  const cardTitles = () => qa('.in-rcard.in-rch .in-rcl1 strong').map(e => e.textContent);
  const gridRow = el => parseInt(el.parentNode.style.gridRow, 10);
  const gridCol = el => parseInt(el.parentNode.style.gridColumn, 10);
  const ptBtn = id => q(`.in-rcp[data-pt="${id}"]`);

  // Le CSS de la page (non chargé par les tests) et la page visible : pour la mise en page réelle et le focus clavier ; tout est remis comme avant.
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
  describe('Récap — dans la page Instances', function () {
    it('« Récap » est le 3e segment du choix d\'instance du bandeau ; il remplace la ligne des étapes sans ajouter de ligne', async function () {
      await recapSetup();
      const radios = qa('.in-instsw [role="radio"]');
      assertDeepEqual(radios.map(b => b.textContent.trim()), ['CTO Innovation', 'Comité innovation', 'Récap']);
      assertEqual(radios.filter(b => b.getAttribute('aria-checked') === 'true').length, 1, 'un seul segment coché');
      assertEqual(radios[0].getAttribute('aria-checked'), 'true', 'l\'instance affichée');
      assertTrue(!!q('.in-stepper'), 'les étapes de la séance sont là tant qu\'on n\'est pas dans le récap');
      click('recap-open');
      assertEqual(qa('.in-instsw [role="radio"]').map(b => b.getAttribute('aria-checked')).join(), 'false,false,true', 'Récap est coché, aucune instance ne l\'est');
      assertFalse(!!q('.in-stepper'), 'plus d\'étapes de séance');
      assertEqual(qa('.in-band').length, 1, 'un seul bandeau : aucune ligne de plus');
      assertDeepEqual(qa('.in-band > .in-seg').map(g => g.getAttribute('aria-label')), ['Horizon', 'Densité des séances']);
      assertEqual(text('.in-band .in-seg[aria-label="Horizon"]'), '6 mois12 mois');
      assertTrue(!!q('.in-band [data-act="recap-vides"]') && !!q('.in-band [data-act="recap-liens"]'), 'séances vides et liens dans le même bandeau');
      assertEqual(q('[data-region="viewer"]').hidden, true, 'ni GFS ni PDF dans le récap');
    });

    it('deux colonnes : CTO Innovation à gauche, Comité innovation à droite, avec leurs séances à venir sur 6 mois et le nombre de points', async function () {
      await openRecap();
      const heads = qa('.in-rchead');
      assertDeepEqual(heads.map(h => h.querySelector('.in-rcname').textContent), ['CTO Innovation', 'Comité innovation']);
      assertDeepEqual(heads.map(h => parseInt(h.style.gridColumn, 10)), [1, 7], 'CTO à gauche (colonne 1), Comité à droite (colonne 7)');
      assertDeepEqual(heads.map(h => Array.from(h.querySelectorAll('.in-rcstat')).map(e => e.textContent.trim())), [['3 séances', '4 points'], ['2 séances', '4 points']], 'CTO : n°14, 15, 16 ; Comité : n°22, 23 (sous-point compris)');
      assertDeepEqual(cardTitles().sort(), ['n°14', 'n°15', 'n°16', 'n°22', 'n°23'], 'la séance n°20 (septembre 2027) est hors des 6 mois');
      assertDeepEqual(qa('.in-rcm').map(e => e.textContent), ['novembre 2026', 'janvier 2027', 'février 2027', 'mars 2027']);
      // « Prochaine » : n°14 (CTO) et n°22 (Comité)
      assertDeepEqual(qa('.in-rctag').map(e => e.closest('.in-rcl1').querySelector('strong').textContent).sort(), ['n°14', 'n°22']);
    });

    it('chaque point : heure, titre, présentateurs (initiales), projets, durée ; la teinte suit la nature ; un sous-point est indenté ; un titre vide est signalé', async function () {
      await openRecap({ rows: d => { d.Instance_Points.push(pointRow(11, 6, 1, '', 'Discussion', 15)); } });
      const b = ptBtn(5);
      assertTrue(b.classList.contains('in-n-validation'), 'validation : bleu');
      assertTrue(ptBtn(9).classList.contains('in-n-information'));
      assertTrue(ptBtn(7).classList.contains('in-n-discussion'));
      assertEqual(b.querySelector('.in-rct strong').textContent, '09:15', 'démarre après « Bilan du trimestre » (15 min) : 09:00 + 15');
      assertEqual(b.querySelector('.in-rct span').textContent, '09:45');
      assertEqual(b.querySelector('.in-rctt').textContent, 'INNOVX — financement');
      assertEqual(b.querySelector('.in-rcproj').textContent, 'INNOVX');
      const person = window.InstancesPage.state.model.peopleById[1];
      assertEqual(b.querySelector('.in-rcpres').textContent, L.initials(person.name), 'initiales du présentateur');
      assertEqual(b.querySelector('.in-rcpres').title, person.name, 'nom complet en infobulle');
      assertEqual(b.querySelector('.in-rcd').textContent, '30 min');
      assertTrue(b.title.indexOf('Validation') === 0 && b.title.indexOf('INNOVX') > 0, 'infobulle : nature et projets');
      assertTrue(ptBtn(8).parentNode.classList.contains('in-sub'), 'sous-point indenté');
      assertTrue(ptBtn(8).title.indexOf('Sous-point') === 0);
      assertEqual(ptBtn(11).querySelector('.in-rctt').textContent, 'Titre du point', 'titre vide : repère, pas un trou');
      assertTrue(ptBtn(11).querySelector('.in-rctt').classList.contains('in-ph'));
    });

    it('les points reliés par un même projet : face à face le même mois ; sinon un trait pointillé par la gouttière, sur sa propre voie', async function () {
      await openRecap();
      // INNOVX (10) : point 2 (CTO n°14, 23/11) et point 5 (Comité n°22, 30/11) = même mois = face à face
      assertEqual(gridRow(ptBtn(2)), gridRow(ptBtn(5)), 'même ligne de la grille');
      assertEqual(gridCol(ptBtn(2)), 1); assertEqual(gridCol(ptBtn(5)), 7);
      assertEqual(qa('.in-rcface').length, 1);
      // INNOVX 5 ↔ 6 (Comité n°22 → CTO n°15, janvier) et NOTIFY 3 ↔ sous-point 8 (CTO n°14 → Comité n°23, mars) : deux voies
      assertTrue(gridRow(ptBtn(6)) > gridRow(ptBtn(5)));
      assertEqual(qa('.in-rcend').length, 4, 'deux extrémités par lien');
      assertEqual(qa('.in-rclane').length, 2);
      const cols = qa('.in-rclane').map(e => e.style.gridColumn).sort();
      assertEqual(cols[0] !== cols[1], true, 'deux voies différentes (les liens se chevauchent)');
      // jamais de lien entre deux points de la même instance : INNOVX 2 (CTO) n'est pas relié à 6 (CTO)
      assertEqual(qa('.in-rcface, .in-rcend').length, 5);
    });

    it('un sous-point compte pour le lien : NOTIFY relie le point 3 du CTO n°14 au sous-point 8 du Comité n°23', async function () {
      await openRecap();
      const ends = qa('.in-rcend');
      const rows = ends.map(e => parseInt(e.style.gridRow, 10));
      assertTrue(rows.indexOf(gridRow(ptBtn(3))) >= 0, 'extrémité sur la ligne du point 3');
      assertTrue(rows.indexOf(gridRow(ptBtn(8))) >= 0, 'extrémité sur la ligne du sous-point 8');
    });

    it('« Liens » masque les traits et les décalages ; « Séances vides » masque la séance n°16 ; « 12 mois » ajoute la n°20 ; « Compact » : une ligne par point ; tout est retenu par utilisateur', async function () {
      await openRecap();
      click('recap-liens');
      assertEqual(qa('.in-rcface, .in-rcend, .in-rclane').length, 0, 'aucun trait');
      assertFalse(q('[data-act="recap-liens"]').classList.contains('in-on'));
      assertEqual(q('[data-act="recap-liens"]').getAttribute('aria-pressed'), 'false');
      assertEqual(prefsNow().liens, false);
      click('recap-liens');
      assertEqual(qa('.in-rcface').length, 1);
      click('recap-vides');
      assertDeepEqual(cardTitles().sort(), ['n°14', 'n°15', 'n°22', 'n°23'], 'la séance vide n°16 est masquée');
      assertEqual(prefsNow().vides, false);
      click('recap-hz', { v: '12' });
      assertDeepEqual(cardTitles().sort(), ['n°14', 'n°15', 'n°20', 'n°22', 'n°23']);
      assertEqual(prefsNow().horizon, 12);
      assertEqual(qa('.in-instsw [aria-checked="true"]').length, 1);
      assertTrue(q('[data-act="recap-hz"][data-v="12"]').classList.contains('in-on'), 'l\'horizon choisi est en valeur');
      click('recap-dens', { v: 'compact' });
      assertEqual(qa('.in-rcp.in-rcl').length > 0 && qa('.in-rcp:not(.in-rcl)').length === 0, true, 'chaque point tient sur une ligne');
      assertEqual(qa('.in-rct').length, 0, 'plus d\'heure empilée');
      const p = prefsNow();
      assertDeepEqual([p.actif, p.horizon, p.dens, p.vides, p.liens], [true, 12, 'compact', false, true]);
    });

    it('au rechargement, le récap est retrouvé tel qu\'il a été laissé ; une valeur illisible redonne les réglages par défaut', async function () {
      await recapSetup();
      await window.grist.docApi.applyUserActions([['UpdateRecord', 'Preferences_Widget', 1, { Inst_recap: '{"actif":true,"horizon":12,"dens":"compact","vides":false,"liens":false}' }]]);
      await window.loadInstancesUserPreferences();
      window.InstancesPage.render();
      assertDeepEqual(cardTitles().sort(), ['n°14', 'n°15', 'n°20', 'n°22', 'n°23'], '12 mois, séances vides masquées');
      assertTrue(qa('.in-rcp.in-rcl').length > 0, 'compact');
      assertEqual(qa('.in-rcface, .in-rcend').length, 0, 'liens masqués');
      await window.grist.docApi.applyUserActions([['UpdateRecord', 'Preferences_Widget', 1, { Inst_recap: 'pas du JSON' }]]);
      await window.loadInstancesUserPreferences();
      window.InstancesPage.render();
      assertFalse(!!q('.in-rcgrid'), 'illisible : retour à la page de la séance');
      assertTrue(!!q('.in-stepper'));
    });

    it('la colonne Inst_recap est créée par le widget dans Preferences_Widget', async function () {
      await recapSetup();
      assertTrue(window.InstancesData.PREFS_COLUMNS.some(c => c.id === 'Inst_recap'), 'colonne déclarée');
      assertEqual(window.InstancesData.PREFS_COLUMNS.find(c => c.id === 'Inst_recap').type, 'Text');
    });

    it('cliquer une séance l\'ouvre sur l\'étape Ordre du jour de SON instance (retenu) ; le récap n\'est plus actif', async function () {
      await openRecap();
      click('recap-go', { inst: 2, id: 3 }); // Comité n°22
      assertFalse(!!q('.in-rcgrid'));
      assertEqual(text('.in-instsw [aria-checked="true"]'), 'Comité innovation');
      assertIncludes(text('.in-band .in-sel'), 'n°22');
      assertTrue(!!q('.in-panel') && !!q('.in-pt[data-pt="5"]'), 'l\'ordre du jour de la séance');
      const p = lastFields('UpdateRecord', 'Preferences_Widget');
      assertEqual(p.Inst_etape, 'odj');
      assertEqual(p.Inst_instance, 2, 'la dernière instance est retenue comme référence (le numéro de sa ligne)');
      assertEqual(JSON.parse(p.Inst_seances)['2'], 3);
      assertEqual(JSON.parse(p.Inst_recap).actif, false);
    });

    it('cliquer un point amène à ce point ; un sous-point déplie son point', async function () {
      await openRecap();
      click('recap-go', { inst: 2, id: 7, pt: 8, sub: 7 }); // sous-point « NOTIFY — retex » du Comité n°23
      assertIncludes(text('.in-band .in-sel'), 'n°23');
      assertTrue(!!q('.in-pt[data-pt="8"]'), 'le sous-point est visible (son point est déplié)');
      assertEqual(window.InstancesPage.state.ui.recapScroll, 0, 'amené à l\'écran une seule fois');
    });

    it('« + Point » d\'une séance vide : ouvre la séance et y ajoute un point', async function () {
      await openRecap();
      assertTrue(!!q('.in-rcnone [data-act="recap-add"][data-id="6"]'), 'la séance vide n°16 (id 6) propose « + Point »');
      assertIncludes(text('.in-rcnone'), 'Aucun point inscrit');
      click('recap-add', { inst: 1, id: 6 });
      await waitFor(() => lastFields('AddRecord', 'Instance_Points'), 'point ajouté');
      assertEqual(lastFields('AddRecord', 'Instance_Points').Seance, 6);
      assertIncludes(text('.in-band .in-sel'), 'n°16');
      assertFalse(!!q('.in-rcgrid'));
    });

    it('choisir une instance depuis le récap quitte le récap (et le retient)', async function () {
      await openRecap();
      click('inst-pick', { id: 2 });
      assertFalse(!!q('.in-rcgrid'));
      assertEqual(text('.in-instsw [aria-checked="true"]'), 'Comité innovation');
      assertEqual(JSON.parse(lastFields('UpdateRecord', 'Preferences_Widget').Inst_recap).actif, false);
      click('recap-open');
      assertTrue(!!q('.in-rcgrid'));
      click('inst-pick', { id: 2 }); // même instance qu'avant le récap : on revient quand même à sa page
      assertFalse(!!q('.in-rcgrid'));
    });

    it('au clavier, les flèches du groupe de choix d\'instance passent aussi sur « Récap », qui garde le focus', async function () {
      await withLayout(async () => {
        await recapSetup();
        const opt = q('.in-instsw .in-inst-opt[data-act="inst-pick"]');
        opt.focus();
        fireKey(opt, 'ArrowRight');
        assertTrue(!!q('.in-rcgrid'), 'flèche droite depuis Comité innovation : le récap s\'ouvre');
        assertEqual(document.activeElement.textContent.trim(), 'Récap', 'le focus est sur le segment coché');
        assertEqual(document.activeElement.getAttribute('aria-checked'), 'true');
        fireKey(document.activeElement, 'ArrowLeft');
        assertFalse(!!q('.in-rcgrid'));
        assertEqual(text('.in-instsw [aria-checked="true"]'), 'Comité innovation');
      });
    });

    it('replier une séance masque ses points ; le lien reste (sur l\'en-tête) ; déplier les rend', async function () {
      await openRecap();
      assertTrue(!!ptBtn(2));
      click('recap-fold', { id: '1:2' }); // CTO n°14
      assertFalse(!!ptBtn(2), 'points repliés');
      assertEqual(q('[data-act="recap-fold"][data-id="1:2"]').getAttribute('aria-expanded'), 'false');
      assertEqual(qa('.in-rcface, .in-rcend').length > 0, true, 'les liens restent accrochés à l\'en-tête');
      click('recap-fold', { id: '1:2' });
      assertTrue(!!ptBtn(2));
      assertEqual(q('[data-act="recap-fold"][data-id="1:2"]').getAttribute('aria-expanded'), 'true');
    });

    it('une séance sans point n\'a pas de bouton de repli ; la progression « n/total » vient des étapes validées de l\'instance', async function () {
      await openRecap({ rows: d => { d.Instance_Validations.push({ id: 1, Seance: 2, Etape: 'Ordre du jour', Date: gd('2026-11-05'), Par: 0 }); } });
      assertFalse(!!q('[data-act="recap-fold"][data-id="1:6"]'), 'n°16 est vide');
      const prog = id => q(`[data-act="recap-go"][data-id="${id}"]`).closest('.in-rch').querySelector('.in-rcprog');
      assertEqual(prog(2).textContent.trim(), '1/6', 'CTO : 6 étapes, la première validée');
      assertTrue(prog(2).classList.contains('in-part'));
      assertEqual(prog(3).textContent.trim(), '0/4', 'Comité innovation : 4 étapes');
      assertFalse(prog(3).classList.contains('in-part'));
    });

    it('seule une instance principale : la colonne de droite le dit, rien ne casse', async function () {
      await recapSetup({ rows: d => { d.Instances.splice(1, 1); d.Suivi_Instance = d.Suivi_Instance.filter(s => s.Instance !== 2); d.Instance_Points = d.Instance_Points.filter(p => p.Seance !== 3 && p.Seance !== 7); } });
      click('recap-open');
      const heads = qa('.in-rchead .in-rcname').map(e => e.textContent);
      assertEqual(heads.length, 2);
      assertEqual(heads[0], 'CTO Innovation');
      assertEqual(heads[1], 'Aucune autre instance');
    });

    it('aucune séance sur l\'horizon : un message, pas de grille vide', async function () {
      await recapSetup({ rows: d => { d.Suivi_Instance.forEach(s => { s.date = gd('2026-01-10'); s.Heure = heure('2026-01-10', '09:30'); }); } });
      click('recap-open');
      assertIncludes(text('.in-rcnone.in-all'), 'Aucune séance sur cet horizon');
      assertEqual(qa('.in-rcard').length, 0);
    });

    it('le paramétrage reste accessible depuis le récap (instance mémorisée)', async function () {
      await openRecap();
      click('settings-open');
      assertIncludes(text('.in-dlg'), 'Paramétrage · CTO Innovation');
      click('settings-close');
      assertTrue(!!q('.in-rcgrid'), 'on revient au récap');
    });

    it('les clics d\'une page de séance ne sont pas gênés : le récap quitté, l\'étape retrouvée est celle du clic', async function () {
      await openRecap();
      click('recap-go', { inst: 1, id: 2 });
      assertTrue(!!q('.in-stepper'));
      click('step', { v: 'macro' });
      assertTrue(!!q('.in-macro, .in-panel, .in-ov') || qa('.in-wrap *').length > 10);
      assertEqual(lastFields('UpdateRecord', 'Preferences_Widget').Inst_etape, 'macro');
    });
  });

  describe('Récap — mise en page (CSS chargé)', function () {
    const mid = el => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; };

    it('deux points reliés se font face : leurs centres sont alignés ; les deux colonnes sont de largeur égale ; le trait pointillé a une épaisseur et passe entre les deux', async function () {
      await withLayout(async () => {
        await openRecap();
        const a = ptBtn(2), b = ptBtn(5);
        assertTrue(Math.abs(mid(a) - mid(b)) < 2, 'centres alignés : ' + mid(a) + ' / ' + mid(b));
        const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
        assertTrue(ra.right < rb.left, 'CTO à gauche, Comité à droite');
        assertTrue(Math.abs(ra.width - rb.width) < 4, 'colonnes de même largeur');
        assertTrue(ra.width > 300 && rb.width > 300, 'les points occupent leur colonne (une classe homonyme les avait écrasés à 16 px) : ' + ra.width + ' / ' + rb.width);
        const card = ptBtn(2).closest('.in-rcard').getBoundingClientRect();
        assertTrue(card.width > 300, 'la carte occupe sa colonne : ' + card.width);
        const face = q('.in-rcface'), fr = face.getBoundingClientRect();
        assertEqual(getComputedStyle(face).borderTopStyle, 'dotted');
        assertTrue(fr.left >= ra.right - 1 && fr.right <= rb.left + 1, 'le trait relie les deux cartes');
        assertTrue(Math.abs(fr.top - mid(a)) < 3, 'à hauteur des deux points');
      });
    });

    it('un trait par la gouttière relie bien les deux lignes : extrémité haute, voie verticale, extrémité basse', async function () {
      await withLayout(async () => {
        await openRecap();
        const lanes = qa('.in-rclane');
        assertEqual(lanes.length, 2);
        const lane = lanes[0], lr = lane.getBoundingClientRect();
        assertTrue(lr.height > 10, 'segment vertical visible');
        assertEqual(getComputedStyle(lane).borderLeftStyle, 'dotted');
        // les voies sont dans la gouttière : entre la colonne CTO et la colonne Comité
        const cto = ptBtn(2).getBoundingClientRect(), com = ptBtn(5).getBoundingClientRect();
        lanes.forEach(l => { const r = l.getBoundingClientRect(); assertTrue(r.left > cto.right && r.left < com.left, 'voie dans la gouttière'); });
      });
    });

    it('le bandeau du récap ne grandit pas : même hauteur que celui de la page d\'une séance', async function () {
      await withLayout(async () => {
        await recapSetup();
        const h0 = q('.in-band').getBoundingClientRect().height;
        click('recap-open');
        const h1 = q('.in-band').getBoundingClientRect().height;
        assertTrue(h1 <= h0 + 2, 'bandeau : ' + h0 + ' px → ' + h1 + ' px');
        assertTrue(h1 < 60, 'une seule ligne : ' + h1 + ' px');
      });
    });

    it('la hauteur d\'une carte ne dépend pas de la place du voisin : les cartes d\'une même colonne ne se chevauchent pas et se touchent jamais', async function () {
      await withLayout(async () => {
        await openRecap();
        const hdrs = qa('.in-rcard.in-rch').filter(e => gridCol(e.firstChild) === 1 || e.style.gridColumn === '1').map(e => e.getBoundingClientRect());
        for (let i = 1; i < hdrs.length; i++) assertTrue(hdrs[i].top > hdrs[i - 1].bottom, 'séances successives dans l\'ordre, sans chevauchement');
      });
    });
  });
})();
