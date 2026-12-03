/**
 * Non-regression suite : « Récap » des instances à venir (page Instances, Antoine, 30/11/2026 ; maquette A « Colonnes » + liens entre projets).
 *
 * Deux parties : la logique pure (js/pages/instances-recap.js : horizon, cartes, règle des liens, grille) avec un petit modèle écrit à la main, puis la page
 * (js/pages/page-instances.js + css/instances.css) avec le jeu de données de suite-instances.js complété ci-dessous. « Aujourd'hui » vaut 09/11/2026 :
 *   - CTO Innovation : n°14 (id 2, 23/11/2026, points 1 à 3), n°15 (id 5, 18/01/2027, point 6), n°16 (id 6, 15/02/2027, vide), n°20 (id 8, 13/09/2027, point 10) ;
 *   - Comité innovation : n°22 (id 3, 30/11/2026, points 9 et 5), n°23 (id 7, 29/03/2027, point 7 et son sous-point 8) ;
 *   - projets : INNOVX (10) au point 2 (CTO n°14), au point 5 (Comité n°22) et au point 6 (CTO n°15) ; NOTIFY (11) au point 3 (CTO n°14) et au sous-point 8 (Comité n°23).
 *   Liens attendus : INNOVX 2 ↔ 5 (même ligne de la grille par hasard : trait en face) ; INNOVX 5 ↔ 6 et NOTIFY 3 ↔ 8 (voies de la gouttière) ; jamais deux points de la même instance.
 *   Depuis le 01/12/2026 (15:31) : les traits ne sont plus affichés en permanence ni les points mis face à face — ils se dessinent au SURVOL d'une ligne reliée (`data-lns` / `data-ln`).
 *   Les sous-points sont repliés par défaut (bouton « n ▸ » : openSubs() les déplie dans les tests qui en ont besoin) ; le tri (Heure / Type / Programme) est un réglage global.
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
      assertDeepEqual(R.parse(''), { actif: false, horizon: 6, dens: 'compact', passees: false, vides: true, tri: 'heure', q: '' }, 'Compact par défaut (Antoine, 01/12/2026), sans séances passées, points par heure');
      assertDeepEqual(R.parse('pas du JSON'), R.defaults(), 'illisible : réglages par défaut');
      assertDeepEqual(R.parse('{"v":2,"actif":true,"horizon":9,"dens":"autre","passees":"oui","vides":false,"liens":false,"tri":"couleur","q":3}'), { actif: true, horizon: 6, dens: 'compact', passees: false, vides: false, tri: 'heure', q: '' }, 'horizon, densité, passées, tri et recherche inconnus ignorés (l\'ancien réglage « liens » aussi)');
      const o = { actif: true, horizon: 12, dens: 'detail', passees: true, vides: false, tri: 'programme', q: 'innovx étape' };
      assertDeepEqual(R.parse(R.serialize(o)), o, 'aller-retour : « Détail » choisi est retenu');
      assertEqual(JSON.parse(R.serialize(o)).v, R.PREFS_VERSION, 'la version est écrite');
    });

    it('un réglage enregistré avant le 01/12/2026 (sans version) ne garde pas « Détail » : Compact une fois ; les autres choix restent', function () {
      assertDeepEqual(R.parse('{"actif":true,"horizon":12,"dens":"detail","vides":false,"liens":false,"q":"innovx"}'), { actif: true, horizon: 12, dens: 'compact', passees: false, vides: false, tri: 'heure', q: 'innovx' });
      assertEqual(R.parse('{"actif":true,"dens":"detail","v":2}').dens, 'detail', 'depuis, « Détail » est un vrai choix');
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

  describe('Récap — recherche dans les ordres du jour passés (01/12/2026)', function () {
    const searchOf = (m, query, o) => R.searchCards(m, Object.assign({ today: '2026-11-30', query, folded: {}, progress: () => ({ done: 0, total: 6 }) }, o || {}));
    const rowTitles = c => c.rows.map(r => r.title);
    function history() {
      const f = fakeModel();
      f.m.projectsById[1].titre = 'Nouvelle offre de valorisation'; f.m.projectsById[1].typeText = 'prolongation';
      addSeance(f.cto, 27, '2026-09-14', '09:00', [pt('Point d’étape du programme', 'information', 15), pt('NOVA — demande', 'validation', 20, ['NOVA']), pt('Bilan', 'discussion', 20, [], [pt('Sous-point étape', 'information', 10)])]);
      addSeance(f.cto, 28, '2026-10-19', '09:00', [pt('ALTEA — avenant', 'validation', 20, ['ALTEA'])]);
      addSeance(f.com, 12, '2026-10-26', '14:00', [pt('NOVA — financement', 'validation', 30, ['NOVA'])]);
      addSeance(f.cto, 29, '2026-11-30', '09:00', [pt('Aujourd’hui NOVA', 'information', 10, ['NOVA'])]);
      addSeance(f.com, 13, '2026-12-17', '14:00', [pt('À venir NOVA', 'information', 10, ['NOVA'])]);
      return f;
    }

    it('une recherche est active dès qu\'il reste un mot (espaces, accents et signes ôtés)', function () {
      assertFalse(R.isSearch('')); assertFalse(R.isSearch('   ')); assertFalse(R.isSearch('—'));
      assertTrue(R.isSearch('nova')); assertTrue(R.isSearch(' é '));
      assertDeepEqual(searchOf(history().m, '  '), [], 'sans mot : aucune carte');
    });

    it('seules les séances passées (avant aujourd\'hui), la plus récente d\'abord, chacune gardant son instance et ne montrant que ses points trouvés', function () {
      const { m } = history();
      const cards = searchOf(m, 'nova');
      assertDeepEqual(cards.map(c => c.instName[0] + c.num), ['C12', 'C27'], 'ni la séance du jour ni celles à venir ; la plus récente en premier');
      assertDeepEqual(cards.map(c => c.side), [1, 0], 'le Comité à droite (1), le CTO à gauche (0)');
      assertDeepEqual(rowTitles(cards[1]), ['NOVA — demande'], 'les autres points de la séance sont masqués');
      assertEqual(cards[1].nPts, 1);
      assertTrue(cards[1].hasPts && cards[1].expanded && !cards[1].empty);
      assertDeepEqual(searchOf(m, 'nova', { folded: { ['1:1']: true } })[1].expanded, false, 'le repli d\'une carte vaut aussi en recherche');
    });

    it('sans casse ni accents ; chaque mot tapé doit se trouver (dans n\'importe quel ordre)', function () {
      const { m } = history();
      const c = searchOf(m, 'ETAPE')[0];
      assertDeepEqual(rowTitles(c), ['Point d’étape du programme', 'Bilan', 'Sous-point étape'], 'ÉTAPE ~ étape : le point, et le sous-point précédé de son point (repère)');
      assertDeepEqual(c.rows.map(r => r.ctx), [false, true, false]);
      assertEqual(searchOf(m, 'programme etape').length, 1, 'deux mots, dans le désordre');
      assertEqual(searchOf(m, 'étape inconnu').length, 0, 'un mot absent : rien');
    });

    it('trouve aussi par projet (acronyme, titre, type), par présentateur et par nature', function () {
      const { m } = history();
      m.peopleById[2] = { id: 2, name: 'Étienne Roux' };
      const se = m.instancesMain[0].seances.find(x => x.num === '28');
      se.points[0].presentateurs = [2];
      assertEqual(searchOf(m, 'valorisation').map(c => c.num).join(), '12,27', 'titre du projet NOVA (mot qui n\'est pas dans le titre du point)');
      assertEqual(searchOf(m, 'prolongation').length, 2, 'type du projet');
      assertEqual(searchOf(m, 'altea').map(c => c.num).join(), '28', 'acronyme du projet');
      assertEqual(searchOf(m, 'etienne').map(c => c.num).join(), '28', 'présentateur');
      assertEqual(searchOf(m, 'discussion').map(c => c.num).join(), '27', 'nature du point (Bilan est une discussion)');
    });

    it('un sous-point trouvé s\'affiche sous son point, en simple repère (non compté) ; les identifiants de ligne sont ceux de la carte entière', function () {
      const { m } = history();
      const full = R.cardOf(m, m.instancesMain[0], 0, m.instancesMain[0].seances.find(x => x.num === '27'), false, { folded: {} });
      const c = searchOf(m, 'sous-point')[0];
      assertDeepEqual(rowTitles(c), ['Bilan', 'Sous-point étape']);
      assertDeepEqual(c.rows.map(r => r.ctx), [true, false], 'le point parent est un repère');
      assertDeepEqual(c.rows.map(r => r.sub), [false, true]);
      assertEqual(c.nPts, 1, 'un seul point trouvé');
      assertDeepEqual(c.rows.map(r => r.id), full.rows.filter(r => r.title === 'Bilan' || r.title === 'Sous-point étape').map(r => r.id), 'mêmes identifiants (les liens s\'y accrochent)');
    });

    it('les liens relient les résultats entre eux, jamais un repère : chercher un projet montre son parcours d\'une instance à l\'autre', function () {
      const { m } = history();
      const cards = searchOf(m, 'nova');
      const g = R.layout(cards);
      assertDeepEqual(g.routes.map(r => r.kind), ['lane'], 'CTO n°27 (septembre) ~ Comité n°12 (octobre) : autre mois, par la gouttière');
      const f2 = history();
      f2.m.instancesMain[0].seances.find(x => x.num === '27').points[2].projets = [1]; // le point parent « Bilan » porte NOVA : c'est un repère quand on cherche le sous-point
      const ctx = searchOf(f2.m, 'sous-point');
      assertTrue(ctx[0].rows[0].ctx);
      assertEqual(R.linkPairs(ctx).list.length, 0, 'le repère ne crée aucun lien');
    });

    it('même mois : les deux résultats se font face', function () {
      const { m } = history();
      m.instancesMain[0].seances.find(x => x.num === '28').points[0].projets = [1]; // ALTEA -> NOVA, le 19/10 ; le Comité passe le 26/10
      const cards = searchOf(m, 'nova'), g = R.layout(cards);
      assertEqual(cards.length, 3);
      assertEqual(g.routes.filter(r => r.kind === 'face').length, 1, 'octobre : CTO n°28 ~ Comité n°12 en face');
    });
  });

  describe('Récap — séances passées affichées avec les séances à venir (01/12/2026)', function () {
    // « Aujourd'hui » = 30/11/2026 : horizon 6 mois = du 30/05/2026 au 30/05/2027 ; 12 mois = du 30/11/2025 au 30/11/2027.
    function span() {
      const { cto, com, m } = fakeModel();
      addSeance(cto, 25, '2025-12-01', '09:00', [pt('Très ancien', 'information', 10, ['NOVA'])]);
      addSeance(cto, 26, '2026-05-29', '09:00', [pt('Hors 6 mois', 'information', 10)]);
      addSeance(cto, 27, '2026-05-30', '09:00', [pt('Premier jour', 'information', 10, ['NOVA'])]);
      addSeance(com, 11, '2026-10-26', '14:00', [pt('Avis', 'validation', 20, ['NOVA'])]);
      addSeance(cto, 28, '2026-11-29', '09:00', []);
      addSeance(cto, 29, '2026-11-30', '09:00', [pt('Aujourd\'hui', 'discussion', 15, ['ALTEA'])]);
      addSeance(com, 12, '2026-12-17', '14:00', [pt('À venir', 'validation', 20, ['NOVA'])]);
      return m;
    }

    it('sans « Passées » rien ne change : seules les séances à venir ; aucune n\'est marquée passée', function () {
      const cards = cardsOf(span());
      assertDeepEqual(cards.map(c => c.num), ['29', '12']);
      assertTrue(cards.every(c => !c.past), 'aujourd\'hui n\'est pas passé');
    });

    it('« Passées » ajoute les séances des mois précédents, sur la même durée que l\'horizon, dans l\'ordre du temps', function () {
      const six = cardsOf(span(), { passees: true });
      assertDeepEqual(six.map(c => c.num), ['27', '11', '28', '29', '12'], '30/05 inclus, 29/05 exclu ; du plus ancien au plus récent');
      assertDeepEqual(six.map(c => c.past), [true, true, true, false, false], 'passée = avant aujourd\'hui (aujourd\'hui est à venir)');
      const douze = cardsOf(span(), { passees: true, horizon: 12 });
      assertDeepEqual(douze.map(c => c.num), ['25', '26', '27', '11', '28', '29', '12'], '12 mois en arrière : 01/12/2025 en fait partie');
    });

    it('« Prochaine » ne change pas ; « Séances vides » vaut aussi pour les séances passées', function () {
      const cards = cardsOf(span(), { passees: true });
      assertDeepEqual(cards.filter(c => c.isNext).map(c => c.num), ['29', '12']);
      assertDeepEqual(cardsOf(span(), { passees: true, vides: false }).map(c => c.num), ['27', '11', '29', '12'], 'la n°28 passée est vide : masquée');
    });

    it('les liens relient aussi les séances passées : NOVA passe du CTO n°27 au Comité n°11 ; sans « Passées », NOVA n\'a qu\'un passage affiché, donc aucun lien', function () {
      const withPast = R.linkPairs(cardsOf(span(), { passees: true }));
      assertEqual(withPast.list.length, 1, 'CTO n°27 → Comité n°11 ; Comité n°11 → Comité n°12 : même instance, jamais relié');
      assertEqual(R.linkPairs(cardsOf(span())).list.length, 0);
    });

    it('la grille s\'ouvre sur le mois de la prochaine séance : un seul mois est marqué `now`, seulement quand des séances passées sont affichées', function () {
      const cards = cardsOf(span(), { passees: true });
      const months = R.layout(cards).cells.filter(c => c.t === 'month');
      assertDeepEqual(months.map(c => c.label), ['mai 2026', 'octobre 2026', 'novembre 2026', 'décembre 2026']);
      assertDeepEqual(months.map(c => !!c.now), [false, false, true, false], 'novembre 2026 : la séance du jour');
      assertEqual(R.layout(cardsOf(span())).cells.filter(c => c.t === 'month' && c.now).length, 0, 'sans séance passée : rien à dépasser');
    });

    it('sans aucune séance à venir, aucun repère de saut n\'est inventé', function () {
      const { cto, m } = fakeModel();
      addSeance(cto, 1, '2026-10-05', '09:00', [pt('Seul', 'information', 10)]);
      const cards = cardsOf(m, { passees: true });
      assertEqual(cards.length, 1);
      assertEqual(R.layout(cards).cells.filter(c => c.t === 'month' && c.now).length, 0, 'aucune séance à venir : pas de saut');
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

    it('même mois : plus de décalage dans les cartes (les colonnes ne s\'alignent plus sur les liens) ; le trait passe par la gouttière et chaque ligne reliée porte le numéro du lien', function () {
      const { cto, com, m } = fakeModel();
      addSeance(cto, 30, '2026-12-14', '09:00', [pt('Un', 'information', 10), pt('NOVA CTO', 'validation', 20, ['NOVA']), pt('Trois', 'information', 10)]);
      addSeance(com, 14, '2026-12-17', '14:00', [pt('NOVA Comité', 'validation', 20, ['NOVA'])]);
      const cards = cardsOf(m), grid = R.layout(cards);
      assertEqual(rowOfTitle(grid, cards, 'NOVA CTO'), 5, 'CTO : mois (ligne 2), en-tête, « Un », puis « NOVA CTO » à la ligne 5 — rien n\'est décalé');
      assertEqual(rowOfTitle(grid, cards, 'NOVA Comité'), 4, 'Comité : juste sous son en-tête');
      assertEqual(cellsOf(grid, 'fill').length, 0, 'aucune ligne de décalage dans les cartes');
      assertDeepEqual(grid.routes.map(r => r.kind), ['lane'], 'lignes différentes : un trait par la gouttière');
      assertEqual(grid.rows, 1 + 5, 'le mois, puis la plus longue des deux colonnes : en-tête, trois points, pied (rien de plus)');
      const link = cellsOf(grid, 'end').concat(cellsOf(grid, 'lane'));
      assertTrue(link.length === 2 && link.every(c => c.ln === 0), 'les deux extrémités du trait (les lignes se touchent : pas de segment de voie) portent le numéro du lien (0)');
      const pts = cellsOf(grid, 'pt').filter(c => c.r.title.indexOf('NOVA') === 0);
      assertDeepEqual(pts.map(c => c.lns), [[0], [0]], 'les deux lignes reliées portent le numéro du lien');
      assertDeepEqual(cellsOf(grid, 'pt').filter(c => c.r.title.indexOf('NOVA') < 0).map(c => c.lns), [[], []], 'les autres lignes : aucun lien');
      const month = cellsOf(grid, 'month')[0];
      assertEqual(month.row, 2);
      assertEqual(month.label, 'décembre 2026');
    });

    it('deux points reliés qui tombent sur la même ligne de la grille : un trait en face', function () {
      const { cto, com, m } = fakeModel();
      addSeance(cto, 30, '2026-12-14', '09:00', [pt('Un', 'information', 10), pt('NOVA CTO', 'validation', 20, ['NOVA'])]);
      addSeance(com, 14, '2026-12-17', '14:00', [pt('Deux', 'information', 10), pt('NOVA Comité', 'validation', 20, ['NOVA'])]);
      const cards = cardsOf(m), grid = R.layout(cards);
      assertEqual(rowOfTitle(grid, cards, 'NOVA CTO'), rowOfTitle(grid, cards, 'NOVA Comité'), 'même ligne par hasard');
      assertDeepEqual(grid.routes.map(r => r.kind), ['face']);
      assertEqual(cellsOf(grid, 'face').length, 1);
      assertEqual(cellsOf(grid, 'face')[0].ln, 0);
    });

    it('la distance n\'a plus d\'importance : un lien par la gouttière, aussi loin soient les deux lignes', function () {
      const { cto, com, m } = fakeModel();
      const filler = n => Array.from({ length: n }, (_, i) => pt('F' + n + '-' + i, 'information', 5));
      addSeance(cto, 30, '2026-12-14', '09:00', filler(9).concat([pt('NOVA CTO', 'validation', 20, ['NOVA'])]));
      addSeance(com, 14, '2026-12-17', '14:00', [pt('NOVA Comité', 'validation', 20, ['NOVA'])]);
      const cards = cardsOf(m), grid = R.layout(cards);
      assertDeepEqual(grid.routes.map(r => r.kind), ['lane']);
      assertEqual(cellsOf(grid, 'fill').length, 0);
    });

    it('sous-points repliés : un sous-point relié accroche son lien à la ligne de son point ; une séance repliée, à son en-tête', function () {
      const { cto, com, m } = fakeModel();
      addSeance(cto, 30, '2026-12-14', '09:00', [pt('Parent', 'validation', 30, [], [pt('Sous NOVA', 'information', 10, ['NOVA'])])]);
      addSeance(com, 14, '2026-12-17', '14:00', [pt('NOVA Comité', 'validation', 20, ['NOVA'])]);
      let cards = cardsOf(m), grid = R.layout(cards);
      const parent = cards[0].rows.find(r => r.title === 'Parent'), sub = cards[0].rows.find(r => r.title === 'Sous NOVA');
      assertTrue(sub.hidden && !parent.hidden, 'le sous-point est replié par défaut');
      assertEqual(parent.subCount, 1);
      assertEqual(cellsOf(grid, 'pt').filter(c => c.r.title === 'Sous NOVA').length, 0, 'aucune ligne pour le sous-point replié');
      assertEqual(grid.rowAt[sub.id].row, grid.rowAt[parent.id].row, 'le lien se lit sur la ligne du point');
      assertDeepEqual(cellsOf(grid, 'pt').find(c => c.r.title === 'Parent').lns, [0], 'la ligne du point porte le numéro du lien de son sous-point');
      cards = cardsOf(m, { subsOpen: { [parent.pointId]: true } }); grid = R.layout(cards);
      assertEqual(cellsOf(grid, 'pt').filter(c => c.r.title === 'Sous NOVA').length, 1, 'déplié : la ligne du sous-point existe');
      assertDeepEqual(cellsOf(grid, 'pt').find(c => c.r.title === 'Parent').lns, [], 'le point ne porte plus le lien');
      assertDeepEqual(cellsOf(grid, 'pt').find(c => c.r.title === 'Sous NOVA').lns, [0]);
      cards = cardsOf(m, { folded: { '1:1': true } }); grid = R.layout(cards);
      const hdr = cellsOf(grid, 'hdr').find(c => c.card.key === '1:1');
      assertDeepEqual(hdr.lns, [0], 'séance repliée : son en-tête porte les liens de ses points');
    });

    it('tri des points de chaque séance : Heure (ordre de passage), Type (validation, discussion, information) ou Programme (ordre de la table, sans programme en dernier) ; un sous-point suit son point', function () {
      const { cto, m } = fakeModel();
      m.grands = [{ id: 7, nom: 'InnovationS', court: 'IS', tone: 0 }, { id: 8, nom: 'PUI', court: 'PUI', tone: 1 }];
      m.grandsById = { 7: m.grands[0], 8: m.grands[1] };
      const a = pt('A info', 'information', 10, [], [pt('A-sous', 'discussion', 5)]), b = pt('B valid', 'validation', 10), c = pt('C discu', 'discussion', 10), d = pt('D valid', 'validation', 10), e = pt('E', 'information', 10);
      a.grands = [8]; b.grands = [7, 8]; c.grands = [7]; d.grands = []; e.grands = [8, 7];
      addSeance(cto, 30, '2026-12-14', '09:00', [a, b, c, d, e]);
      const titles = tri => cardsOf(m, { tri })[0].rows.map(r => r.title);
      assertDeepEqual(titles('heure'), ['A info', 'A-sous', 'B valid', 'C discu', 'D valid', 'E'], 'ordre de passage');
      assertDeepEqual(titles('type'), ['B valid', 'D valid', 'C discu', 'A info', 'A-sous', 'E'], 'validation, discussion, information ; à égalité l\'ordre de passage ; le sous-point suit son point');
      assertDeepEqual(titles('programme'), ['B valid', 'C discu', 'E', 'A info', 'A-sous', 'D valid'], 'premier programme de la table : InnovationS (B, C, E), puis PUI (A) ; sans programme : D en dernier');
      assertDeepEqual(titles('inconnu'), titles('heure'), 'un tri inconnu se lit comme Heure');
      const idOf = (tri, title) => cardsOf(m, { tri })[0].rows.find(r => r.title === title).id;
      assertEqual(idOf('type', 'B valid'), idOf('heure', 'B valid'), 'les identifiants de ligne ne changent pas avec le tri (ordre de passage d\'origine)');
      const none = fakeModel(); addSeance(none.cto, 30, '2026-12-14', '09:00', [pt('X', 'information', 10), pt('Y', 'validation', 10)]);
      assertDeepEqual(cardsOf(none.m, { tri: 'programme' })[0].rows.map(r => r.title), ['X', 'Y'], 'sans table de programmes, « Programme » se lit comme Heure');
      assertEqual(R.effectiveTri('programme', none.m), 'heure'); assertEqual(R.effectiveTri('programme', m), 'programme'); assertEqual(R.effectiveTri('type', none.m), 'type');
    });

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
  // Les sous-points sont repliés par défaut : déplie tous les points qui en ont (un clic sur chaque bouton « n ▸ », le rendu est refait à chaque fois)
  const openSubs = () => { for (let n = 0; n < 20; n++) { const b = q('.in-rcsubt.in-shut'); if (!b) return; fireMouse(b, 'click'); } };
  const lanesOf = () => qa('.in-rclane, .in-rcend, .in-rcface');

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
      assertDeepEqual(qa('.in-band > .in-seg').map(g => g.getAttribute('aria-label')), ['Horizon', 'Densité des séances', 'Tri des points de chaque séance']);
      assertEqual(text('.in-band .in-seg[aria-label="Horizon"]'), '6 mois12 mois');
      assertTrue(!!q('.in-band [data-act="recap-vides"]') && !!q('.in-band [data-act="recap-tri"]'), 'séances vides et tri dans le même bandeau');
      assertFalse(!!q('[data-act="recap-liens"]'), 'plus de bouton « Liens » : les traits se dessinent au survol d\'un point');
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
      click('recap-dens', { v: 'detail' }); // l'heure, les initiales et les projets en étiquettes : le mode « Détail »
      openSubs();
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

    it('les points reliés par un même projet : un trait en face quand ils tombent sur la même ligne, sinon un trait pointillé par la gouttière, sur sa propre voie (cachés : ils se montrent au survol)', async function () {
      await openRecap();
      // INNOVX (10) : point 2 (CTO n°14, 23/11) et point 5 (Comité n°22, 30/11) : 2e ligne de chaque carte, donc en face (par hasard : plus aucun alignement)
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
      assertEqual(qa('.in-rcface, .in-rcend, .in-rclane').filter(e => e.classList.contains('in-lkon')).length, 0, 'aucun trait n\'est montré tant qu\'on ne survole rien');
    });

    it('au survol d\'un point : ses traits se dessinent et les points reliés sont en surbrillance ; en quittant, tout disparaît ; les autres liens ne bougent pas', async function () {
      await withLayout(async () => {
        await openRecap();
        const lns = id => ptBtn(id).parentNode.dataset.lns;
        assertEqual(lns(2) !== undefined && lns(5) !== undefined, true, 'les points reliés portent leurs numéros de lien');
        assertEqual(lns(1), undefined, 'un point sans lien n\'en porte pas');
        assertEqual(getComputedStyle(q('.in-rcface')).opacity, '0', 'trait invisible au repos');
        const row2 = ptBtn(2).parentNode;
        fireMouse(ptBtn(2), 'mouseover');
        assertTrue(q('.in-rcface').classList.contains('in-lkon'), 'le trait en face INNOVX 2 ↔ 5 est montré');
        await waitFor(() => getComputedStyle(q('.in-rcface')).opacity === '1', 'le trait apparaît (fondu de 0,1 s)');
        assertTrue(ptBtn(5).parentNode.classList.contains('in-lkhl'), 'le point 5, relié, est en surbrillance');
        assertFalse(row2.classList.contains('in-lkhl'), 'le point survolé n\'est pas « relié à lui-même »');
        assertFalse(ptBtn(6).parentNode.classList.contains('in-lkhl'), 'le point 6 (autre lien) n\'est pas touché');
        assertEqual(qa('.in-rclane.in-lkon, .in-rcend.in-lkon').length, 0, 'les autres traits restent cachés');
        fireMouse(ptBtn(1), 'mouseover');
        assertEqual(qa('.in-lkon, .in-lkhl').length, 0, 'sur un point sans lien : plus rien de montré');
        fireMouse(ptBtn(5), 'mouseover');
        assertTrue(q('.in-rcface').classList.contains('in-lkon'), 'le point 5 a un lien en face (avec 2)…');
        assertEqual(qa('.in-rcend.in-lkon').length, 2, '… et un lien par la gouttière (avec 6) : ses deux extrémités');
        assertTrue(ptBtn(2).parentNode.classList.contains('in-lkhl') && ptBtn(6).parentNode.classList.contains('in-lkhl'), 'les deux points reliés sont en surbrillance');
        assertFalse(ptBtn(3).parentNode.classList.contains('in-lkhl'), 'le point 3 (lien NOTIFY) n\'est pas touché');
        fireMouse(root(), 'mouseout');
        assertEqual(qa('.in-lkon, .in-lkhl').length, 0, 'en quittant la grille, tout disparaît');
      });
    });

    it('un sous-point compte pour le lien : NOTIFY relie le point 3 du CTO n°14 au sous-point 8 du Comité n°23 (replié, son lien se lit sur la ligne de son point 7)', async function () {
      await openRecap();
      assertFalse(!!ptBtn(8), 'le sous-point 8 est replié par défaut');
      assertEqual(qa('.in-rcend').map(e => parseInt(e.style.gridRow, 10)).indexOf(gridRow(ptBtn(7))) >= 0, true, 'replié : l\'extrémité est sur la ligne de son point (7)');
      fireMouse(ptBtn(7), 'mouseover');
      assertTrue(ptBtn(3).parentNode.classList.contains('in-lkhl'), 'au survol du point 7, le point 3 est en surbrillance');
      fireMouse(root(), 'mouseout');
      openSubs();
      const ends = qa('.in-rcend');
      const rows = ends.map(e => parseInt(e.style.gridRow, 10));
      assertTrue(rows.indexOf(gridRow(ptBtn(3))) >= 0, 'extrémité sur la ligne du point 3');
      assertTrue(rows.indexOf(gridRow(ptBtn(8))) >= 0, 'extrémité sur la ligne du sous-point 8');
    });

    it('« Séances vides » masque la séance n°16 ; « 12 mois » ajoute la n°20 ; « Compact » : une ligne par point ; le tri est global et tout est retenu par utilisateur', async function () {
      await openRecap();
      assertEqual(qa('.in-rcface').length, 1);
      assertTrue(q('[data-act="recap-tri"][data-v="heure"]').classList.contains('in-on'), 'Heure par défaut');
      click('recap-tri', { v: 'type' });
      assertTrue(q('[data-act="recap-tri"][data-v="type"]').classList.contains('in-on'));
      assertEqual(q('[data-act="recap-tri"][data-v="type"]').getAttribute('aria-pressed'), 'true');
      assertEqual(prefsNow().tri, 'type');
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
      assertDeepEqual([p.actif, p.horizon, p.dens, p.vides, p.tri], [true, 12, 'compact', false, 'type']);
    });

    it('au rechargement, le récap est retrouvé tel qu\'il a été laissé ; une valeur illisible redonne les réglages par défaut', async function () {
      await recapSetup();
      await window.grist.docApi.applyUserActions([['UpdateRecord', 'Preferences_Widget', 1, { Inst_recap: '{"actif":true,"horizon":12,"dens":"compact","vides":false,"liens":false,"tri":"type"}' }]]);
      await window.loadInstancesUserPreferences();
      window.InstancesPage.render();
      assertDeepEqual(cardTitles().sort(), ['n°14', 'n°15', 'n°20', 'n°22', 'n°23'], '12 mois, séances vides masquées');
      assertTrue(qa('.in-rcp.in-rcl').length > 0, 'compact');
      assertTrue(q('[data-act="recap-tri"][data-v="type"]').classList.contains('in-on'), 'le tri retenu est retrouvé');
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
      openSubs(); // les sous-points sont repliés par défaut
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
      assertEqual(prog(2).textContent.trim(), '1/7', 'CTO : 7 étapes, la première validée');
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

  // Historique pour la recherche (01/12/2026) : séances PASSÉES (« aujourd'hui » = 09/11/2026), en plus de la n°13 du jeu de base (id 1, 19/10, point 4).
  //   CTO n°12 (id 9, 14/09) : point 16 « Appel à projets — cadrage », point 17 « INNOVX — lancement » (projet 10) ;
  //   CTO n°13 (id 1, 19/10) : + point 12 « INNOVX — revue intermédiaire » (projet 10) ;
  //   Comité n°21 (id 10, 26/10) : point 13 « INNOVX — avis du comité » (projet 10, présenté par la personne 1), point 14 « Budget annuel » et son sous-point 15 « INNOVX — frais de mission » (projet 10).
  function histRows(d) {
    d.Suivi_Instance.push(seanceRow(9, 1, 12, '2026-09-14', '09:30'), seanceRow(10, 2, 21, '2026-10-26', '14:00'));
    d.Instance_Points.push(
      pointRow(12, 1, 2, 'INNOVX — revue intermédiaire', 'Discussion', 20, [10]),
      pointRow(13, 10, 1, 'INNOVX — avis du comité', 'Validation', 25, [10], { Presentateurs: ['L', 1] }),
      pointRow(14, 10, 2, 'Budget annuel', 'Discussion', 30),
      pointRow(15, 10, 2, 'INNOVX — frais de mission', 'Information', 10, [10], { Parent: 14 }),
      pointRow(16, 9, 1, 'Appel à projets — cadrage', 'Discussion', 30),
      pointRow(17, 9, 2, 'INNOVX — lancement', 'Validation', 20, [10])
    );
  }
  const openHist = opts => openRecap(Object.assign({}, opts, { rows: d => { histRows(d); if (opts && opts.rows) opts.rows(d); } }));
  const typeIn = value => { const el = q('.in-rcqin'); el.value = value; fire(el, 'input'); return el; };
  const shown = () => qa('.in-rcp:not(.in-ctx)').map(b => Number(b.dataset.pt)).sort((a, b) => a - b);

  describe('Récap — recherche dans les ordres du jour passés (page)', function () {
    it('le champ est dans le bandeau (aucune ligne de plus) ; sans recherche, rien ne change', async function () {
      await openHist();
      assertEqual(qa('.in-band').length, 1);
      assertTrue(!!q('.in-band .in-rcq .in-rcqin'), 'champ dans le bandeau du récap');
      assertEqual(q('.in-rcqin').value, '');
      assertFalse(q('.in-band').hasAttribute('data-q'), 'pas de recherche : horizon et séances vides actifs');
      assertDeepEqual(cardTitles().sort(), ['n°14', 'n°15', 'n°16', 'n°22', 'n°23'], 'les séances à venir comme avant');
      assertEqual(q('.in-rcqin').getAttribute('aria-label'), 'Chercher un point dans les ordres du jour passés');
    });

    it('taper un mot montre les points des ODJ PASSÉS qui correspondent, chacun dans la colonne de son instance et la carte de sa séance (la plus récente en haut)', async function () {
      await openHist();
      typeIn('innovx');
      assertDeepEqual(cardTitles().sort(), ['n°12', 'n°13', 'n°21'], 'les séances à venir disparaissent, seules les passées avec un point trouvé restent');
      assertDeepEqual(qa('.in-rcm').map(e => e.textContent), ['octobre 2026', 'septembre 2026'], 'le plus récent en haut');
      assertDeepEqual(shown(), [12, 13, 15, 17], 'les points trouvés ; « Appel à projets » (16) et l\'ancien point (4) sont masqués');
      assertEqual(gridCol(ptBtn(12)), 1, 'CTO n°13 : colonne de gauche'); assertEqual(gridCol(ptBtn(17)), 1);
      assertEqual(gridCol(ptBtn(13)), 7, 'Comité n°21 : colonne de droite'); assertEqual(gridCol(ptBtn(15)), 7);
      const heads = qa('.in-rchead').map(h => Array.from(h.querySelectorAll('.in-rcstat')).map(e => e.textContent.trim()));
      assertDeepEqual(heads, [['2 séances', '2 points'], ['1 séance', '2 points']], 'le point-repère « Budget annuel » n\'est pas compté');
      assertTrue(q('.in-band').hasAttribute('data-q'), 'horizon et séances vides n\'ont plus d\'effet : grisés');
      assertTrue(ptBtn(14).classList.contains('in-ctx') && ptBtn(14).title.indexOf('Point du sous-point trouvé') === 0, 'le point d\'un sous-point trouvé est un repère');
      assertTrue(ptBtn(15).parentNode.classList.contains('in-sub'), 'le sous-point reste indenté sous son point');
    });

    it('sans casse ni accents, tous les mots tapés doivent se trouver', async function () {
      await openHist();
      typeIn('APPEL a Projets');
      assertDeepEqual(shown(), [16]);
      typeIn('projets cadrage');
      assertDeepEqual(shown(), [16], 'mots dans le désordre');
      typeIn('cadrage lancement');
      assertDeepEqual(shown(), [], 'un mot par point, aucun point ne les a tous');
      assertIncludes(text('.in-rcnone.in-all'), 'Aucun point passé ne correspond à « cadrage lancement »');
    });

    it('trouve aussi par titre du projet et par présentateur', async function () {
      await openHist();
      const model = window.InstancesPage.state.model;
      assertEqual(model.projectsById[10].titre, 'Projet Instruction');
      typeIn('INSTRUCTION');
      assertDeepEqual(shown(), [12, 13, 15, 17], 'par le titre du projet (mot absent du titre des points)');
      typeIn(model.peopleById[1].name.split(' ')[0]);
      assertDeepEqual(shown(), [13], 'par le présentateur');
    });

    it('seuls les ODJ passés sont cherchés : un point à venir n\'est pas trouvé', async function () {
      await openHist();
      typeIn('jalon'); // point 2 « INNOVX — jalon » : séance n°14 du 23/11, à venir
      assertEqual(qa('.in-rcp').length, 0);
      assertIncludes(text('.in-rcnone.in-all'), 'Aucun point passé ne correspond à « jalon »');
    });

    it('les liens relient les résultats : INNOVX, CTO n°13 et Comité n°21 le même mois, sur la même ligne (trait en face au survol)', async function () {
      await openHist();
      typeIn('innovx');
      assertEqual(gridRow(ptBtn(12)), gridRow(ptBtn(13)), 'octobre : même ligne');
      assertEqual(qa('.in-rcface').length, 1);
      fireMouse(ptBtn(12), 'mouseover');
      assertTrue(q('.in-rcface').classList.contains('in-lkon') && ptBtn(13).parentNode.classList.contains('in-lkhl'), 'les liens se dessinent aussi au survol d\'un résultat de recherche');
      fireMouse(root(), 'mouseout');
      assertEqual(q('.in-rcqin').value, 'innovx', 'le champ garde sa valeur');
    });

    it('la recherche est retenue par utilisateur à la fin de la saisie, retrouvée au rechargement ; une valeur illisible l\'ignore', async function () {
      await openHist();
      const el = typeIn('innovx');
      assertEqual(window.InstancesPage.state.prefs.recap.q, 'innovx', 'tout de suite en mémoire');
      fire(el, 'change');
      await waitFor(() => prefsNow().q === 'innovx', 'recherche enregistrée');
      await window.loadInstancesUserPreferences();
      window.InstancesPage.render();
      assertEqual(q('.in-rcqin').value, 'innovx');
      assertDeepEqual(shown(), [12, 13, 15, 17], 'résultats retrouvés');
      await window.grist.docApi.applyUserActions([['UpdateRecord', 'Preferences_Widget', 1, { Inst_recap: '{"actif":true,"q":5}' }]]);
      await window.loadInstancesUserPreferences();
      window.InstancesPage.render();
      assertEqual(q('.in-rcqin').value, '');
      assertDeepEqual(cardTitles().sort(), ['n°14', 'n°15', 'n°16', 'n°22', 'n°23'], 'recherche illisible : les séances à venir');
    });

    it('effacer : la croix du champ et Échap remettent les séances à venir, et le retiennent', async function () {
      await withLayout(async () => {
        await openHist();
        const el = typeIn('innovx');
        el.focus();
        assertTrue(!!q('.in-rcqx') && getComputedStyle(q('.in-rcqx')).display !== 'none', 'la croix apparaît quand il y a une recherche');
        click('recap-q-clear');
        assertEqual(q('.in-rcqin').value, '');
        assertDeepEqual(cardTitles().sort(), ['n°14', 'n°15', 'n°16', 'n°22', 'n°23']);
        assertFalse(q('.in-band').hasAttribute('data-q'));
        await waitFor(() => prefsNow().q === '', 'effacement enregistré');
        assertTrue(document.activeElement === q('.in-rcqin'), 'le curseur revient dans le champ');
        assertEqual(getComputedStyle(q('.in-rcqx')).display, 'none', 'champ vide : pas de croix');
        const el2 = typeIn('innovx');
        el2.focus();
        fireKey(el2, 'Escape');
        assertEqual(q('.in-rcqin').value, '', 'Échap efface');
        assertDeepEqual(cardTitles().sort(), ['n°14', 'n°15', 'n°16', 'n°22', 'n°23']);
      });
    });

    it('la saisie ne fait pas perdre le focus du champ (seule la grille se redessine)', async function () {
      await withLayout(async () => {
        await openHist();
        const el = q('.in-rcqin');
        el.focus();
        el.value = 'inn'; fire(el, 'input');
        el.value = 'innovx'; fire(el, 'input');
        assertTrue(document.activeElement === el && q('.in-rcqin') === el, 'même champ, même focus');
        assertEqual(el.value, 'innovx');
        assertDeepEqual(shown(), [12, 13, 15, 17]);
      });
    });

    it('cliquer un résultat ouvre la séance passée à son ordre du jour ; en revenant au récap, la recherche est toujours là', async function () {
      await openHist();
      typeIn('innovx');
      click('recap-go', { inst: 2, id: 10, pt: 13 }); // Comité n°21
      assertIncludes(text('.in-band .in-sel'), 'n°21');
      assertTrue(!!q('.in-pt[data-pt="13"]'), 'le point cliqué est dans l\'ordre du jour');
      click('recap-open');
      assertEqual(q('.in-rcqin').value, 'innovx');
      assertDeepEqual(shown(), [12, 13, 15, 17]);
    });

    it('densité compacte et repli valent aussi pour les résultats', async function () {
      await openHist();
      typeIn('innovx');
      click('recap-dens', { v: 'compact' });
      assertTrue(qa('.in-rcp').length > 0 && qa('.in-rcp:not(.in-rcl)').length === 0);
      assertEqual(q('.in-rcqin').value, 'innovx');
      click('recap-fold', { id: '2:10' });
      assertFalse(!!ptBtn(13), 'la séance n°21 est repliée');
      assertTrue(!!ptBtn(12));
    });

    it('mise en page : le bandeau reste sur une ligne avec le champ ; les boutons gardent leur icône quand la place manque', async function () {
      await withLayout(async () => {
        await openHist();
        const band = q('.in-band');
        assertTrue(band.getBoundingClientRect().height < 60, 'une ligne : ' + band.getBoundingClientRect().height);
        const r = q('.in-rcq').getBoundingClientRect();
        assertTrue(r.width >= 139 && r.width <= 262, 'le champ : ' + r.width);
        const host = document.getElementById('app-dom'), before = host.style.width;
        host.style.width = '1050px';
        window.InstancesPage.render();
        const lab = q('[data-act="recap-vides"] .in-rcbl');
        assertEqual(getComputedStyle(lab).display, 'none', 'bandeau étroit : icône seule');
        assertEqual(q('[data-act="recap-vides"]').getAttribute('aria-label'), 'Séances vides', 'le nom reste lisible par les lecteurs d\'écran');
        assertEqual(getComputedStyle(q('[data-act="recap-tri"] .in-rcbl2')).display, 'none', 'le tri aussi : icônes seules (noms en infobulle)');
        assertTrue(!!q('[data-act="recap-tri"]').title, 'chaque bouton de tri a son nom en infobulle');
        host.style.width = before;
      });
    });
  });

  // Séances passées (« Passées ») et densité par défaut, 01/12/2026. « Aujourd'hui » = 09/11/2026 : 6 mois en arrière = du 09/05/2026 ; 12 mois = du 09/11/2025.
  //   + CTO n°9 (id 11, 09/03/2026, point 18, hors des 6 mois), CTO n°13 (id 1, 19/10), CTO n°12 (id 9, 14/09), Comité n°21 (id 10, 26/10) via histRows.
  const withPast = opts => openHist(Object.assign({}, opts, { rows: d => { d.Suivi_Instance.push(seanceRow(11, 1, 9, '2026-03-09', '09:30')); d.Instance_Points.push(pointRow(18, 11, 1, 'Lancement du programme', 'Information', 20)); if (opts && opts.rows) opts.rows(d); } }));
  const spyScroll = fn => {
    const seen = [], orig = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function () { seen.push(this); };
    return Promise.resolve().then(() => fn(seen)).finally(() => { Element.prototype.scrollIntoView = orig; });
  };

  describe('Récap — compact par défaut et séances passées (page)', function () {
    it('le récap s\'ouvre en Compact ; « Détail » se choisit et reste retenu', async function () {
      await openRecap();
      assertEqual(q('[data-act="recap-dens"][data-v="compact"]').getAttribute('aria-pressed'), 'true');
      assertTrue(qa('.in-rcp.in-rcl').length > 0 && qa('.in-rcp:not(.in-rcl)').length === 0, 'une ligne par point, sans colonne d\'heures');
      assertEqual(qa('.in-rct').length, 0);
      click('recap-dens', { v: 'detail' });
      assertTrue(qa('.in-rct').length > 0 && qa('.in-rcp.in-rcl').length === 0, 'le détail : heures, présentateurs');
      await waitFor(() => prefsNow().dens === 'detail', 'densité enregistrée');
      assertEqual(prefsNow().v, R.PREFS_VERSION);
      await window.loadInstancesUserPreferences();
      window.InstancesPage.render();
      assertEqual(q('[data-act="recap-dens"][data-v="detail"]').getAttribute('aria-pressed'), 'true', 'retrouvé au rechargement');
    });

    it('la préférence enregistrée avant le changement (« Détail » sans version) ouvre le récap en Compact', async function () {
      await recapSetup();
      await window.grist.docApi.applyUserActions([['UpdateRecord', 'Preferences_Widget', 1, { Inst_recap: '{"actif":false,"horizon":12,"dens":"detail","vides":false,"liens":true,"q":""}' }]]);
      await window.loadInstancesUserPreferences();
      window.InstancesPage.render();
      click('recap-open');
      assertEqual(q('[data-act="recap-dens"][data-v="compact"]').getAttribute('aria-pressed'), 'true');
      assertEqual(q('[data-act="recap-hz"][data-v="12"]').getAttribute('aria-pressed'), 'true', 'les autres choix sont gardés');
      assertEqual(q('[data-act="recap-vides"]').getAttribute('aria-pressed'), 'false');
    });

    it('le bouton « Passées » est dans le bandeau (aucune ligne de plus), éteint par défaut : seules les séances à venir', async function () {
      await withPast();
      assertEqual(qa('.in-band').length, 1);
      const b = q('.in-band [data-act="recap-passees"]');
      assertTrue(!!b, 'bouton dans le bandeau');
      assertEqual(b.getAttribute('aria-pressed'), 'false');
      assertEqual(b.getAttribute('aria-label'), 'Passées');
      assertIncludes(b.title, 'séances passées');
      assertDeepEqual(cardTitles().sort(), ['n°14', 'n°15', 'n°16', 'n°22', 'n°23']);
      assertEqual(qa('.in-rcard.in-past').length, 0);
    });

    it('« Passées » ajoute les séances des 6 mois précédents, dans l\'ordre du temps, en pâle ; l\'horizon vaut dans les deux sens', async function () {
      await withPast();
      click('recap-passees');
      assertEqual(q('[data-act="recap-passees"]').getAttribute('aria-pressed'), 'true');
      assertDeepEqual(qa('.in-rcm').map(e => e.textContent), ['septembre 2026', 'octobre 2026', 'novembre 2026', 'janvier 2027', 'février 2027', 'mars 2027'], 'du plus ancien au plus récent ; la n°9 de mars 2026 est hors des 6 mois');
      assertDeepEqual(cardTitles(), ['n°12', 'n°13', 'n°21', 'n°14', 'n°22', 'n°15', 'n°16', 'n°23']);
      assertDeepEqual(qa('.in-rcard.in-rch').map(c => c.classList.contains('in-past')), [true, true, true, false, false, false, false, false], 'seules les passées sont pâles');
      assertEqual(gridCol(ptBtn(12)), 1, 'chaque point reste dans la colonne de son instance'); assertEqual(gridCol(ptBtn(13)), 7);
      assertEqual(qa('.in-rctag').length, 2, '« Prochaine » : n°14 et n°22, comme avant');
      assertEqual(qa('.in-rcm[data-now]').length, 1);
      assertEqual(q('.in-rcm[data-now]').textContent, 'novembre 2026', 'le mois de la prochaine séance');
      click('recap-hz', { v: '12' });
      assertDeepEqual(qa('.in-rcm').map(e => e.textContent).slice(0, 2), ['mars 2026', 'septembre 2026'], '12 mois en arrière : la n°9 de mars 2026 apparaît');
      assertTrue(!!ptBtn(18), 'son point est là');
      click('recap-passees');
      assertEqual(qa('.in-rcard.in-past').length, 0, 'éteint : les séances à venir seulement');
      assertDeepEqual(cardTitles().sort(), ['n°14', 'n°15', 'n°16', 'n°20', 'n°22', 'n°23'].sort(), '12 mois à venir');
    });

    it('la page s\'ouvre sur le mois de la prochaine séance, une fois : au clic sur « Passées », au changement d\'horizon, à l\'ouverture du récap — pas aux autres réglages', async function () {
      await withPast();
      await spyScroll(async seen => {
        click('recap-passees');
        assertEqual(seen.length, 1, 'un saut');
        assertEqual(seen[0].textContent, 'novembre 2026');
        click('recap-tri', { v: 'type' });
        click('recap-dens', { v: 'detail' });
        assertEqual(seen.length, 1, 'les autres réglages ne bougent pas la page');
        click('recap-hz', { v: '12' });
        assertEqual(seen.length, 2, 'l\'horizon : le mois de la prochaine séance reste le point de départ');
        click('inst-pick', { id: 1 });
        click('recap-open');
        assertEqual(seen.length, 3, 'retour dans le récap');
      });
    });

    it('« Passées » est retenu par utilisateur ; une valeur illisible l\'ignore', async function () {
      await withPast();
      click('recap-passees');
      await waitFor(() => prefsNow().passees === true, 'enregistré');
      await window.loadInstancesUserPreferences();
      window.InstancesPage.render();
      assertEqual(q('[data-act="recap-passees"]').getAttribute('aria-pressed'), 'true');
      assertTrue(qa('.in-rcard.in-past').length > 0);
      await window.grist.docApi.applyUserActions([['UpdateRecord', 'Preferences_Widget', 1, { Inst_recap: '{"v":2,"actif":true,"passees":"oui"}' }]]);
      await window.loadInstancesUserPreferences();
      window.InstancesPage.render();
      assertEqual(q('[data-act="recap-passees"]').getAttribute('aria-pressed'), 'false');
    });

    it('« Séances vides » masque aussi les séances passées vides', async function () {
      await withPast({ rows: d => { d.Suivi_Instance.push(seanceRow(12, 2, 20, '2026-10-05', '14:00')); } }); // Comité n°20, passé, sans point
      click('recap-passees');
      assertTrue(cardTitles().indexOf('n°20') >= 0, 'séance passée vide affichée');
      click('recap-vides');
      assertFalse(cardTitles().indexOf('n°20') >= 0, 'masquée avec les autres séances vides');
      assertTrue(cardTitles().indexOf('n°12') >= 0);
    });

    it('en recherche, « Passées » est grisé et sans effet ; les résultats ne sont pas pâlis', async function () {
      await withPast();
      click('recap-passees');
      typeIn('innovx');
      assertTrue(q('[data-act="recap-passees"]').classList.contains('in-rcnoq'), 'grisé comme l\'horizon');
      assertTrue(q('.in-band').hasAttribute('data-q'));
      assertEqual(qa('.in-rcard.in-past').length, 0, 'les résultats gardent leur pleine couleur');
      assertEqual(qa('.in-rcm[data-now]').length, 0);
      assertDeepEqual(cardTitles().sort(), ['n°12', 'n°13', 'n°21']);
    });

    it('cliquer un point d\'une séance passée ouvre cette séance à son ordre du jour', async function () {
      await withPast();
      click('recap-passees');
      click('recap-go', { inst: 2, id: 10, pt: 13 });
      assertIncludes(text('.in-band .in-sel'), 'n°21');
      assertTrue(!!q('.in-pt[data-pt="13"]'));
    });

    it('mise en page : les séances passées sont plus pâles que les séances à venir ; le bandeau reste sur une ligne avec le nouveau bouton', async function () {
      await withLayout(async () => {
        await withPast();
        click('recap-passees');
        const past = q('.in-rcard.in-past.in-rch'), next = q('.in-rcard.in-rch.in-nx');
        assertTrue(!!past && !!next);
        assertTrue(getComputedStyle(past).backgroundColor !== getComputedStyle(next).backgroundColor, 'fond différent');
        assertTrue(Number(getComputedStyle(past.querySelector('.in-rcopen')).opacity) < 1, 'texte atténué');
        const host = document.getElementById('app-dom'), before = host.style.width;
        [1300, 1150].forEach(w => {
          host.style.width = w + 'px';
          window.InstancesPage.render();
          const h = q('.in-band').getBoundingClientRect().height;
          assertTrue(h < 60, 'bandeau sur une ligne à ' + w + ' px : ' + h);
        });
        host.style.width = before;
      });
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

  // ---------------------------------------------------------------------------------------------
  // Sous-points repliés, tri global, pastilles contenues (Antoine, 01/12/2026, 15:26 à 15:34)
  // ---------------------------------------------------------------------------------------------
  describe('Récap — sous-points repliés, tri global, pastilles contenues', function () {
    const leftIds = () => qa('.in-rcp').filter(b => gridCol(b) === 1).map(b => Number(b.dataset.pt));
    const rightIds = () => qa('.in-rcp').filter(b => gridCol(b) === 7).map(b => Number(b.dataset.pt));
    const withGrands = d => {
      d.Grands_Programmes = [{ id: 1, Nom: 'InnovationS' }, { id: 2, Nom: 'PUI' }];
      d.Instance_Points.find(p => p.id === 1).Grands_programmes = ['L', 2];
      d.Instance_Points.find(p => p.id === 2).Grands_programmes = ['L', 1];
    };

    it('sous-points repliés par défaut : une ligne par point, un bouton « n ▸ » sur celui qui en porte ; il les montre ou les cache, sans changer le compte de points de la séance', async function () {
      await openRecap();
      assertFalse(!!ptBtn(8), 'le sous-point « NOTIFY — retex » est replié');
      assertTrue(!!ptBtn(7), 'son point est là');
      const toggle = ptBtn(7).parentNode.querySelector('.in-rcsubt');
      assertTrue(!!toggle, 'bouton sur le point 7');
      assertEqual(toggle.textContent.trim(), '1');
      assertEqual(toggle.getAttribute('aria-expanded'), 'false');
      assertEqual(toggle.getAttribute('aria-label'), 'Afficher 1 sous-point');
      assertEqual(qa('.in-rcsubt').length, 1, 'aucun bouton sur les points sans sous-point');
      assertDeepEqual(qa('.in-rchead').map(h => Array.from(h.querySelectorAll('.in-rcstat')).map(e => e.textContent.trim())), [['3 séances', '4 points'], ['2 séances', '4 points']], 'le sous-point reste compté dans la séance');
      click('recap-subs', { id: 7 });
      assertTrue(!!ptBtn(8) && ptBtn(8).parentNode.classList.contains('in-sub'), 'déplié : le sous-point, en retrait');
      assertEqual(q('.in-rcsubt').getAttribute('aria-expanded'), 'true');
      assertEqual(q('.in-rcsubt').getAttribute('aria-label'), 'Masquer 1 sous-point');
      click('recap-subs', { id: 7 });
      assertFalse(!!ptBtn(8), 'replié de nouveau');
      assertEqual(qa('.in-rcsubt.in-shut').length, 1);
    });

    it('aller vers un sous-point depuis le récap reste possible une fois déplié ; le bouton « n ▸ » n\'ouvre pas la séance', async function () {
      await openRecap();
      click('recap-subs', { id: 7 });
      assertTrue(!!q('.in-rcg, .in-rcgrid'), 'toujours dans le récap après le clic sur le bouton');
      assertEqual(calls('UpdateRecord', 'Preferences_Widget').filter(c => c.fields.Inst_etape === 'odj').length, 0, 'aucune séance ouverte');
    });

    it('tri global : Type range validation, puis discussion, puis information dans CHAQUE séance ; Heure remet l\'ordre de passage ; le choix est retenu', async function () {
      await openRecap();
      assertDeepEqual(leftIds().slice(0, 3), [1, 2, 3], 'Heure : CTO n°14 dans l\'ordre de passage');
      assertDeepEqual(rightIds().slice(0, 2), [9, 5], 'Comité n°22 : Bilan (information) puis INNOVX (validation)');
      click('recap-tri', { v: 'type' });
      assertDeepEqual(leftIds().slice(0, 3), [1, 3, 2], 'CTO n°14 : validations (1, 3) puis discussion (2)');
      assertDeepEqual(rightIds().slice(0, 2), [5, 9], 'Comité n°22 : la validation d\'abord : un seul réglage pour toutes les séances');
      assertEqual(prefsNow().tri, 'type');
      assertEqual(qa('.in-rcp .in-pgm').length, 0, 'pas de pastille de programme hors du tri par programme');
      click('recap-tri', { v: 'heure' });
      assertDeepEqual(leftIds().slice(0, 3), [1, 2, 3]);
      assertEqual(prefsNow().tri, 'heure');
    });

    it('tri par programme : chaque point sous son premier programme (ordre de la table), sans programme en dernier, avec la pastille du programme sur la ligne ; sans table de programmes, pas de bouton', async function () {
      await openRecap({ rows: withGrands });
      click('recap-tri', { v: 'programme' });
      assertDeepEqual(leftIds().slice(0, 3), [2, 1, 3], 'CTO n°14 : InnovationS (2), puis PUI (1), puis le point sans programme (3)');
      assertDeepEqual(Array.from(ptBtn(2).querySelectorAll('.in-pgm')).map(e => e.textContent), ['IS'], 'pastille « IS » sur la ligne');
      assertDeepEqual(Array.from(ptBtn(1).querySelectorAll('.in-pgm')).map(e => e.textContent), ['PUI']);
      assertEqual(ptBtn(3).querySelectorAll('.in-pgm').length, 0);
      assertEqual(prefsNow().tri, 'programme');
    });

    it('sans table Grands_Programmes : pas de tri par programme (seulement Heure et Type)', async function () {
      await openRecap();
      assertFalse(!!q('[data-act="recap-tri"][data-v="programme"]'), 'sans table Grands_Programmes : pas de tri par programme');
      assertEqual(qa('[data-act="recap-tri"]').length, 2);
    });

    it('point en option (03/12/2026) : dernier de sa séance, « option » à la place de l\'heure et de la durée (Compact comme Détail), la charge de la séance ne le compte pas', async function () {
      await openRecap();
      const load = () => text('.in-rcard.in-rch .in-rcload');
      const before = load();
      await recapSetup({ rows: d => { d.Instance_Points.find(p => p.id === 1).En_option = true; } }); // rechargé : le récap reste ouvert (réglages retenus)
      if (q('[data-act="recap-open"]')) click('recap-open');
      assertDeepEqual(leftIds().slice(0, 3), [2, 3, 1], 'CTO n°14 : le point en option passe en dernier');
      assertTrue(ptBtn(1).classList.contains('in-opt'), 'ligne repérée');
      assertEqual(ptBtn(1).querySelector('.in-rcd').textContent, 'option', 'Compact : « option » à la place de la durée');
      assertTrue(ptBtn(1).title.indexOf('En option (sans horaire)') >= 0, ptBtn(1).title);
      assertFalse(ptBtn(2).classList.contains('in-opt'));
      assertTrue(load() !== before, 'la charge de la séance n\'est plus la même : le point en option (10 min) ne compte pas (' + before + ' → ' + load() + ')');
      click('recap-dens', { v: 'detail' });
      assertEqual(ptBtn(1).querySelector('.in-rct strong').textContent, 'option', 'Détail : « option » à la place de l\'heure');
      assertEqual(ptBtn(1).querySelector('.in-rcd').textContent, '', 'et pas de durée');
      assertEqual(ptBtn(2).querySelector('.in-rct strong').textContent, '09:30', 'les autres points commencent plus tôt : le point en option ne décale rien');
    });

    it('un tri « programme » retenu mais sans table de programmes se lit comme Heure, sans erreur', async function () {
      await recapSetup();
      await window.grist.docApi.applyUserActions([['UpdateRecord', 'Preferences_Widget', 1, { Inst_recap: '{"v":2,"actif":true,"horizon":6,"dens":"compact","tri":"programme"}' }]]);
      await window.loadInstancesUserPreferences();
      window.InstancesPage.render();
      assertDeepEqual(leftIds().slice(0, 3), [1, 2, 3]);
      assertTrue(q('[data-act="recap-tri"][data-v="heure"]').classList.contains('in-on'));
    });

    it('un sous-point suit son point quand le tri change ; replié, il ne compte pas dans l\'ordre affiché', async function () {
      await openRecap();
      click('recap-subs', { id: 7 });
      click('recap-tri', { v: 'type' });
      assertDeepEqual(rightIds().filter(id => id === 7 || id === 8), [7, 8], 'le sous-point 8 reste juste sous son point 7');
      assertTrue(ptBtn(8).parentNode.classList.contains('in-sub'));
    });

    it('pastilles de projet : au plus 2 en Compact (3 en Détail) puis « +N », la liste complète en infobulle ; elles restent dans la carte', async function () {
      await withLayout(async () => {
        await openRecap({ rows: d => { d.Instance_Points.push(pointRow(30, 5, 2, 'Point chargé en projets', 'Validation', 20, [10, 11, 12, 10, 11, 12])); } });
        const card = () => ptBtn(30).closest('.in-rcard');
        const inside = () => { const c = card().getBoundingClientRect(); return Array.from(ptBtn(30).querySelectorAll('*')).concat([ptBtn(30)]).every(e => e.getBoundingClientRect().right <= c.right + 0.5 && e.getBoundingClientRect().left >= c.left - 0.5); };
        assertEqual(ptBtn(30).querySelectorAll('.in-rcproj:not(.in-rcmore)').length, 2, 'Compact : deux pastilles');
        assertEqual(ptBtn(30).querySelector('.in-rcmore').textContent, '+4');
        assertTrue(ptBtn(30).querySelector('.in-rcmore').title.indexOf('INNOVX') >= 0 || ptBtn(30).querySelector('.in-rcmore').title.length > 0, 'la liste des autres projets en infobulle');
        assertTrue(inside(), 'Compact : tout reste dans la carte');
        assertTrue(ptBtn(30).getBoundingClientRect().height < 34, 'une ligne : ' + ptBtn(30).getBoundingClientRect().height);
        assertTrue(ptBtn(30).querySelector('.in-rclt').getBoundingClientRect().width >= 80, 'le titre garde de la place');
        click('recap-dens', { v: 'detail' });
        assertEqual(ptBtn(30).querySelectorAll('.in-rcproj:not(.in-rcmore)').length, 3, 'Détail : trois pastilles');
        assertEqual(ptBtn(30).querySelector('.in-rcmore').textContent, '+3');
        assertTrue(inside(), 'Détail : tout reste dans la carte');
      });
    });

    it('même avec une carte étroite, aucune pastille ne passe sur la séance voisine (la cellule coupe ce qui dépasse)', async function () {
      await withLayout(async () => {
        await openRecap({ rows: d => { d.Instance_Points.push(pointRow(30, 5, 2, 'Prolongations', 'Validation', 20, [10, 11, 12, 10, 11, 12])); } });
        const host = document.getElementById('app-dom'), before = host.style.width;
        host.style.width = '900px';
        window.InstancesPage.render();
        const c = ptBtn(30).closest('.in-rcard').getBoundingClientRect(), r = ptBtn(30).getBoundingClientRect();
        assertTrue(r.right <= c.right + 0.5, 'la ligne reste dans la carte : ' + r.right + ' / ' + c.right);
        assertEqual(getComputedStyle(ptBtn(30).parentNode).overflow, 'hidden', 'la cellule coupe ce qui irait au-delà');
        host.style.width = before;
      });
    });
  });
})();
