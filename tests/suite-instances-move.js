/**
 * Non-regression suite : déplacer un point d'ordre du jour vers une autre séance (page Instances, Antoine, 01/12/2026).
 * « Une fois que j'ai mis un sujet dans une instance, j'aimerais un bouton pour finalement le déplacer sur une autre instance. »
 *
 * Deux parties : la logique pure (js/pages/instances-move.js : séances proposées, recherche, plan d'un déplacement — invités, liens, rang) avec un petit modèle écrit à la main ;
 * la page (bouton, fenêtre, écritures, message d'annulation) sur le jeu de données de suite-instances.js.
 */
(function () {
  'use strict';

  const IM = window.InstancesMove;
  const IL = window.InstancesLinks;
  const L = window.InstancesLogic;
  const setup = opts => window.__instancesTestSetup(opts);

  // ---------------------------------------------------------------------------------------------
  // Partie 1 — logique pure
  // ---------------------------------------------------------------------------------------------
  const TODAY = '2026-12-01';
  const pt = (id, titre, extra) => Object.assign({ id, titre, ordre: 1, nature: 'discussion', duree: 15, projets: [], presentateurs: [], invites: [], subs: [], lieA: 0, parent: 0, notes: '' }, extra || {});
  const gu = (id, personneId, origine, extra) => Object.assign({ id, personneId, origine: origine || 'permanent', ecritLe: '', passageLe: '' }, extra || {});
  // CTO : n°13 (passée), n°15 (14/12, le point à déplacer), n°16 (11/01/2027), une séance sans date. Comité : n°22 (30/11, passée), n°25 (AUJOURD'HUI), n°23 (25/01/2027), n°24 (01/03/2027).
  function fakeModel(patch) {
    const cto = { id: 1, nom: 'CTO Innovation', seances: [] }, com = { id: 2, nom: 'Comité innovation', seances: [] };
    const se = (inst, id, num, date, heure, points, guests) => { const s = { id, instId: inst.id, num, date, heure, points: points || [], guests: guests || [] }; inst.seances.push(s); return s; };
    se(cto, 13, '13', '2026-10-19', '09:30', [pt(130, 'Ancien point')]);
    se(cto, 15, '15', '2026-12-14', '09:30',
      [pt(150, 'Règlement financier', { ordre: 1, invites: [10, 11], subs: [pt(151, 'Annexe dépenses', { parent: 150, ordre: 1, invites: [11, 12] })] }), pt(152, 'Bilan du trimestre', { ordre: 2, invites: [12] })],
      [gu(10, 1), gu(11, 3, 'point'), gu(12, 4, 'point')]);
    se(cto, 16, '16', '2027-01-11', '09:30', [pt(160, 'Point d\'étape', { ordre: 1 }), pt(161, 'Suite', { ordre: 2 })], [gu(20, 1)]);
    se(cto, 17, '', '', '09:30', []);
    se(com, 22, '22', '2026-11-30', '09:00', [pt(220, 'Première lecture')]);
    se(com, 25, '25', '2026-12-01', '14:00', []);
    se(com, 23, '23', '2027-01-25', '09:00', [pt(230, 'Avenant', { ordre: 1 }), pt(231, 'Divers', { ordre: 2 })], [gu(30, 1)]);
    se(com, 24, '24', '2027-03-01', '09:00', []);
    const m = { instances: [cto, com], instById: { 1: cto, 2: com }, seanceById: {} };
    m.instances.forEach(i => i.seances.forEach(s => { m.seanceById[s.id] = s; }));
    if (patch) patch(m);
    return m;
  }
  const point = (m, id) => { let found = null; m.instances.forEach(i => i.seances.forEach(se => se.points.forEach(p => { if (p.id === id) found = p; (p.subs || []).forEach(x => { if (x.id === id) found = x; }); }))); return found; };
  const names = t => t.groups.map(g => g.inst.nom + ' : ' + g.rows.map(r => r.se.num || 'sans date').join(','));
  const byId = ops => ops.slice().sort((a, b) => a.id - b.id);

  describe('Déplacer un point — séances proposées', function () {
    it('les séances À VENIR de toutes les instances, l\'instance du point d\'abord, la séance du point et les séances passées exclues, aujourd\'hui compris, sans date en dernier', function () {
      const m = fakeModel(), src = IL.entryOf(m, 150);
      const t = IM.targets(m, src, TODAY, '');
      assertDeepEqual(names(t), ['CTO Innovation : 16,sans date', 'Comité innovation : 25,23,24'], 'n°13 et n°22 sont passées, n°15 est celle du point');
      assertEqual(t.all, 5); assertEqual(t.total, 5);
      assertEqual(t.groups[0].current, true); assertEqual(t.groups[1].current, false);
      assertDeepEqual(t.groups[1].rows.map(r => r.count), [0, 2, 0], 'nombre de points de chaque ordre du jour (sous-points compris)');
      const withSub = fakeModel(mm => { point(mm, 230).subs = [pt(232, 'Sous-point', { parent: 230 })]; });
      assertEqual(IM.targets(withSub, IL.entryOf(withSub, 150), TODAY, '').groups[1].rows[1].count, 3);
      // vu d'un point du Comité : l'instance du Comité passe en premier
      const t2 = IM.targets(m, IL.entryOf(m, 230), TODAY, '');
      assertDeepEqual(names(t2), ['Comité innovation : 25,24', 'CTO Innovation : 15,16,sans date']);
    });

    it('la recherche : nom de l\'instance, numéro, jour, mois en lettres ou en chiffres, année, jour de la semaine — sans accents ni casse, dans le désordre', function () {
      const m = fakeModel(), src = IL.entryOf(m, 150);
      assertDeepEqual(names(IM.targets(m, src, TODAY, 'comité')), ['Comité innovation : 25,23,24']);
      assertDeepEqual(names(IM.targets(m, src, TODAY, 'n°24')), ['Comité innovation : 24']);
      assertDeepEqual(names(IM.targets(m, src, TODAY, '23')), ['Comité innovation : 23']);
      assertDeepEqual(names(IM.targets(m, src, TODAY, 'JANV')), ['CTO Innovation : 16', 'Comité innovation : 23'], 'le mois en lettres, début de mot');
      assertDeepEqual(names(IM.targets(m, src, TODAY, '2027 cto')), ['CTO Innovation : 16'], 'plusieurs mots : tous doivent se trouver');
      assertDeepEqual(names(IM.targets(m, src, TODAY, '25/01/2027')), ['Comité innovation : 23'], 'jour, mois et année en chiffres');
      assertDeepEqual(names(IM.targets(m, src, TODAY, '25/01')), ['Comité innovation : 25,23'], 'les mots se cherchent partout : « 25 » est aussi le numéro de la séance du jour');
      assertDeepEqual(names(IM.targets(m, src, TODAY, 'mardi')), ['Comité innovation : 25'], 'jour de la semaine');
      assertDeepEqual(names(IM.targets(m, src, TODAY, 'sans date')), ['CTO Innovation : sans date']);
      const none = IM.targets(m, src, TODAY, 'zzz');
      assertEqual(none.total, 0); assertEqual(none.all, 5, 'on sait qu\'il existe des séances, simplement aucune ne correspond');
    });
  });

  describe('Déplacer un point — le plan d\'un déplacement', function () {
    it('le point part avec ses sous-points et se place en dernier ; un sous-point, la même séance ou une séance inconnue : rien', function () {
      const m = fakeModel();
      const pl = IM.plan(m, 150, 23);
      assertDeepEqual(pl.ids, [150, 151]); assertEqual(pl.to.id, 23); assertEqual(pl.from.id, 15); assertEqual(pl.toInst.id, 2);
      assertEqual(pl.ordre, 3, 'après les 2 points du Comité n°23');
      assertEqual(IM.plan(m, 150, 24).ordre, 1, 'ordre du jour vide : premier');
      assertEqual(IM.plan(m, 151, 23), null, 'un sous-point suit son point');
      assertEqual(IM.plan(m, 150, 15), null, 'sa propre séance');
      assertEqual(IM.plan(m, 150, 999), null); assertEqual(IM.plan(m, 999, 23), null);
    });

    it('les invités du point : retrouvés dans la séance d\'arrivée (même personne), créés sinon ; ceux que plus rien ne retient au départ sont à retirer', function () {
      const m = fakeModel(), pl = IM.plan(m, 150, 23);
      assertEqual(pl.guestMap[10], 30, 'Alice est déjà invitée au Comité n°23 : on la retrouve');
      assertDeepEqual(pl.guestMap[11], { create: 0 }); assertDeepEqual(pl.guestMap[12], { create: 1 });
      assertDeepEqual(pl.create, [{ personId: 3 }, { personId: 4 }], 'une ligne par personne, même demandée par le point et son sous-point');
      assertDeepEqual(pl.orphans.map(g => g.id), [11], 'le n°12 reste invité à « Bilan du trimestre » ; le n°10 est un invité permanent');
      const written = fakeModel(mm => { mm.seanceById[15].guests.find(g => g.id === 11).ecritLe = '2026-11-02'; });
      assertDeepEqual(IM.plan(written, 150, 23).orphans, [], 'un invité déjà écrit n\'est jamais retiré');
      const passed = fakeModel(mm => { mm.seanceById[15].guests.find(g => g.id === 11).passageLe = '2026-11-02'; });
      assertDeepEqual(IM.plan(passed, 150, 23).orphans, [], 'ni un invité à qui l\'heure de passage a été envoyée');
      const unknown = fakeModel(mm => { point(mm, 152).invites = [12, 999]; });
      assertEqual(IM.plan(unknown, 152, 23).guestMap[999], null, 'un invité introuvable est simplement retiré du point');
      const noGuest = IM.plan(fakeModel(), 152, 23);
      assertDeepEqual(noGuest.create, [{ personId: 4 }]);
    });

    it('liens : le plus récent des deux points porte toujours le lien — retiré dans la même séance, réécrit si l\'ordre s\'inverse, retiré s\'il n\'y a plus de place', function () {
      // (a) 150 fait suite à 220 (Comité n°22, 30/11) ; déplacé au Comité n°23 (25/01/2027) il reste le plus récent
      const a = IM.plan(fakeModel(mm => { point(mm, 150).lieA = 220; }), 150, 23);
      assertDeepEqual(a.links, { ops: [], dropped: 0, flipped: 0 });
      // (b) déplacé dans la séance de son prédécesseur : plus de lien (deux points d'une même séance ne se lient pas)
      const b = IM.plan(fakeModel(mm => { point(mm, 150).lieA = 220; }), 150, 22);
      assertDeepEqual(b.links, { ops: [{ id: 150, lieA: 0, before: 220 }], dropped: 1, flipped: 0 });
      // (c) 160 (CTO n°16, 11/01/2027) fait suite à 150 ; 150 passe au Comité n°23 (25/01/2027) : 150 est maintenant le plus récent, il porte le lien
      const c = IM.plan(fakeModel(mm => { point(mm, 160).lieA = 150; }), 150, 23);
      assertDeepEqual(byId(c.links.ops), [{ id: 150, lieA: 160, before: 0 }, { id: 160, lieA: 0, before: 150 }]);
      assertEqual(c.links.flipped, 1); assertEqual(c.links.dropped, 0);
      // (d) même chose, mais 150 fait déjà suite à 220 : un seul précédent par point, le lien de 160 est retiré
      const d = IM.plan(fakeModel(mm => { point(mm, 150).lieA = 220; point(mm, 160).lieA = 150; }), 150, 23);
      assertDeepEqual(d.links, { ops: [{ id: 160, lieA: 0, before: 150 }], dropped: 1, flipped: 0 });
      // (e) le lien d'un sous-point suit son point
      const e = IM.plan(fakeModel(mm => { point(mm, 151).lieA = 220; }), 150, 23);
      assertDeepEqual(e.links.ops, []);
      const e2 = IM.plan(fakeModel(mm => { point(mm, 151).lieA = 220; }), 150, 22);
      assertDeepEqual(e2.links.ops, [{ id: 151, lieA: 0, before: 220 }], 'sous-point dans la même séance que son prédécesseur');
      // (f) un lien qui ne touche pas le point déplacé n'est pas touché
      const f = IM.plan(fakeModel(mm => { point(mm, 231).lieA = 230; point(mm, 161).lieA = 160; }), 150, 23);
      assertDeepEqual(f.links.ops, []);
    });
  });

  // ---------------------------------------------------------------------------------------------
  // Partie 2 — la page
  // ---------------------------------------------------------------------------------------------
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
  const gd = iso => Math.floor(Date.parse(iso + 'T00:00:00Z') / 1000);
  const toast = () => document.getElementById('toast');
  const ptWrites = id => calls('UpdateRecord', 'Instance_Points').filter(c => c.id === id);
  const mvRows = () => qa('.in-suitem .in-suitebody .in-mi').map(b => b.querySelector('.in-sttl').textContent.trim());
  const row = (id, seance, ordre, titre, extra) => Object.assign({ id, Seance: seance, Ordre: ordre, Titre: titre, Nature: 'Discussion', Duree_min: 20, Projets: ['L'], Invites: ['L'], Lien_type: '', Lien: '' }, extra || {});
  // Jeu de suite-instances.js (aujourd'hui = 09/11/2026) : CTO n°14 affichée (points 1, 2, 3 ; Alice et Chloé invitées sur le point 2), Comité n°22 (séance 3, 30/11 : point 20 et l'invité Alice), COPIL non présentée.
  // On ajoute le CTO n°16 (séance 6, 14/12), le Comité n°23 (séance 5, 25/01/2027) et un sous-point du point 2.
  function moveRows(d, extra) {
    d.Suivi_Instance.push(
      { id: 5, Nom: 'Comité innovation#23', Instance: 2, Numero: '23', date: gd('2027-01-25'), Heure: L.parisToEpoch('2027-01-25', '09:00'), Salle: 0, Mail_invitation_le: null, Mail_CR_le: null, CR_V0_le: null, CR_V0_par: 0, CR_PDF: null },
      { id: 6, Nom: 'CTO Innovation#16', Instance: 1, Numero: '16', date: gd('2026-12-14'), Heure: L.parisToEpoch('2026-12-14', '09:30'), Salle: 0, Mail_invitation_le: null, Mail_CR_le: null, CR_V0_le: null, CR_V0_par: 0, CR_PDF: null });
    d.Instance_Points.push(row(20, 3, 1, 'INNOVX — financement', { Projets: ['L', 10] }), row(23, 2, 4, 'Sous-point du jalon', { Parent: 2, Duree_min: 5 }));
    d.Instance_Invites.push({ id: 5, Seance: 3, Personne: 1, Origine: 'Liste permanente', Ecrit_le: null, Passage_envoye_le: null, Passage_envoye_heure: '', Reponse: 'À confirmer', Dispo_de: '', Dispo_a: '', Commentaire: '', Appel: '' });
    if (extra) extra(d);
  }
  const openMove = id => click('menu', { v: 'move:' + id });
  const pickDest = (id, seance) => click('pt-move-to', { id, v: seance });

  describe('Déplacer un point — dans la page Instances', function () {
    it('un bouton sur chaque POINT, au-dessus de la corbeille ; un sous-point n\'a que sa corbeille (il suit son point)', async function () {
      await setup({ rows: moveRows });
      click('step', { v: 'odj' });
      click('sub-toggle', { id: 2 });
      [1, 2, 3].forEach(id => {
        const b = q(`.in-pt[data-pt="${id}"] .in-pact .in-pmove`);
        assertTrue(!!b, 'bouton sur le point ' + id);
        assertEqual(b.getAttribute('aria-label'), 'Déplacer ce point vers une autre séance');
        assertTrue(b.parentNode.parentNode === q(`.in-pt[data-pt="${id}"] .in-pact`), 'dans la même colonne que la corbeille');
        assertTrue(!!q(`.in-pt[data-pt="${id}"] .in-pact .in-ptrash`), 'la corbeille est dans le même bloc');
      });
      assertEqual(q('.in-pt[data-pt="2"] .in-pmove').title, 'Déplacer ce point (avec ses sous-points) vers une autre séance', 'la bulle annonce les sous-points');
      assertFalse(!!q('.in-pt[data-pt="23"] .in-pmove'), 'pas de bouton sur un sous-point');
      assertTrue(!!q('.in-pt[data-pt="23"] .in-ptrash'), 'sa corbeille est toujours là');
      assertFalse(!!q('.in-suitem'), 'fenêtre fermée');
    });

    it('la fenêtre : titre du point, recherche, séances à venir par instance (celle du point d\'abord) avec heure, nombre de points et délai', async function () {
      await setup({ rows: moveRows });
      click('step', { v: 'odj' });
      openMove(2);
      assertTrue(!!q('.in-suitem'), 'fenêtre ouverte');
      assertTrue(text('.in-sthead').indexOf('Déplacer vers une autre séance') === 0 && text('.in-sthead').indexOf('INNOVX — jalon') > 0 && text('.in-sthead').indexOf('CTO n°14') > 0, text('.in-sthead'));
      assertTrue(!!q('input[data-suite-q][data-autofocus]'), 'le curseur arrive dans la recherche');
      assertDeepEqual(qa('.in-suitebody .in-stg').map(e => e.textContent.replace(/\s+/g, ' ')), ['CTO Innovationinstance de ce point · 1 séance', 'Comité innovation2 séances']);
      assertDeepEqual(mvRows(), ['n°16 · lun. 14/12/2026', 'n°22 · lun. 30/11/2026', 'n°23 · lun. 25/01/2027'], 'la séance du point (n°14) et la séance passée (n°13) ne sont pas proposées ; COPIL n\'est pas présentée');
      assertEqual(qa('.in-suitebody .in-stm')[0].textContent, '09:30 · 0 point (ordre du jour vide) · dans 35 j');
      assertEqual(qa('.in-suitebody .in-stm')[1].textContent, '09:00 · 1 point · dans 21 j');
      assertEqual(qa('.in-suitebody .in-sta')[0].textContent, 'Déplacer ici');
      assertTrue(text('.in-stnote').indexOf('sous-points, ses notes, ses projets et ses liens') > 0);
    });

    it('la recherche filtre les séances à chaque lettre (le champ garde le curseur), Entrée choisit la première ; à la réouverture elle repart à zéro', async function () {
      await setup({ rows: moveRows });
      click('step', { v: 'odj' });
      openMove(2);
      const input = q('input[data-suite-q]');
      input.value = 'comité';
      fire(input, 'input');
      assertTrue(q('input[data-suite-q]') === input, 'le champ n\'est pas recréé');
      assertDeepEqual(mvRows(), ['n°22 · lun. 30/11/2026', 'n°23 · lun. 25/01/2027']);
      input.value = 'janv';
      fire(input, 'input');
      assertDeepEqual(mvRows(), ['n°23 · lun. 25/01/2027'], 'le mois en lettres');
      input.value = 'zzz';
      fire(input, 'input');
      assertEqual(text('.in-suitebody'), '— Aucune séance ne correspond —');
      input.value = 'n°23';
      fire(input, 'input');
      assertTrue(q('.in-suitebody .in-mi').classList.contains('in-active'), 'le premier résultat est surligné');
      fireKey(input, 'Enter');
      await waitFor(() => ptWrites(2).length > 0, 'Entrée = choisir');
      assertEqual(ptWrites(2)[0].fields.Seance, 5);
      openMove(1);
      assertEqual(q('input[data-suite-q]').value, '');
    });

    it('sans autre séance à venir : la fenêtre l\'explique et dit quoi faire (jamais un bouton grisé sans raison)', async function () {
      await setup({ rows: d => { d.Suivi_Instance = d.Suivi_Instance.filter(s => s.id === 1 || s.id === 2); d.Instance_Points = d.Instance_Points.filter(p => p.Seance <= 2); d.Instance_Invites = d.Instance_Invites.filter(g => g.Seance <= 2); } });
      click('step', { v: 'odj' });
      openMove(2);
      assertEqual(qa('.in-suitebody .in-mi').length, 0);
      assertTrue(text('.in-suitebody').indexOf('Aucune autre séance à venir') === 0 && text('.in-suitebody').indexOf('Nouvelle séance') > 0, text('.in-suitebody'));
    });

    it('un clic sur une séance déplace le point ET ses sous-points : séance, rang (en dernier), invités de la séance d\'arrivée ; rien d\'autre n\'est touché', async function () {
      await setup({ rows: moveRows });
      click('step', { v: 'odj' });
      click('sub-toggle', { id: 2 });
      openMove(2);
      pickDest(2, 3);
      await waitFor(() => ptWrites(2).length > 0 && ptWrites(23).length > 0, 'déplacement écrit');
      // Alice (invitée au point 2) est déjà dans le Comité n°22 : la ligne 5 est reprise ; Chloé n'y est pas : une ligne « ajouté sur un point » est créée avant le point
      const added = calls('AddRecord', 'Instance_Invites');
      assertEqual(added.length, 1, 'un seul invité à créer');
      assertEqual(added[0].fields.Seance, 3); assertEqual(added[0].fields.Personne, 3); assertEqual(added[0].fields.Origine, 'Ajouté sur un point');
      const w = ptWrites(2)[0].fields;
      assertDeepEqual(w, { Seance: 3, Invites: ['L', 5, added[0].id] }, 'la séance et les invités du point suivent ; son rang (2, après le point 20 du Comité n°22) est celui qu\'il avait déjà : rien à réécrire (22/12/2026, écrire seulement ce qui change)');
      assertDeepEqual(ptWrites(23)[0].fields, { Seance: 3 }, 'le sous-point suit son point, sans changer de rang');
      assertDeepEqual(ptWrites(3).map(c => c.fields), [{ Ordre: 2 }], 'les points restants se renumérotent (plus de trou)');
      assertEqual(ptWrites(1).length, 0, 'le point 1 était déjà premier');
      ['Notes', 'Projets', 'Titre', 'Presentateurs', 'Lien', 'Lien_type', 'Nature', 'Duree_min'].forEach(k => assertFalse(k in w, k + ' n\'est pas touché'));
      // la page : le point a quitté l'ordre du jour, la fenêtre est fermée, le message annonce où il est parti
      await waitFor(() => qa('.in-pt').length === 2, 'le point n\'est plus dans cet ordre du jour');
      assertDeepEqual(qa('.in-pt .in-ptitle').map(e => e.value), ['Approbation du compte rendu', 'Notifications prêtes']);
      assertFalse(!!q('.in-suitem'));
      await waitFor(() => toast().textContent.indexOf('Déplacé : « INNOVX — jalon » → Comité innovation n°22 (lun. 30/11)') === 0, 'message d\'action');
      assertTrue(toast().textContent.indexOf('cliquez ici pour annuler') > 0, toast().textContent);
      assertFalse(toast().classList.contains('hidden'));
    });

    it('le point arrive dans l\'ordre du jour d\'arrivée, avec ses sous-points et ses notes', async function () {
      await setup({ rows: d => moveRows(d, x => { x.Instance_Points.find(p => p.id === 2).Notes = 'Revoir avec la DRFIP'; }) });
      click('step', { v: 'odj' });
      openMove(2);
      pickDest(2, 3);
      await waitFor(() => qa('.in-pt').length === 2, 'point parti');
      click('inst-pick', { id: 2 });
      await waitFor(() => !!q('.in-pt[data-pt="2"]'), 'le point est dans l\'ordre du jour du Comité');
      assertEqual(q('.in-pt[data-pt="2"] .in-ptitle').value, 'INNOVX — jalon');
      assertTrue(q('.in-pt[data-pt="2"] .in-notetog').classList.contains('in-has'), 'sa note l\'a suivi');
      assertEqual(q('.in-pt[data-pt="2"] .in-subtog .in-subn').textContent, '1', 'son sous-point aussi');
      assertDeepEqual(qa('.in-pt[data-pt] .in-ptitle').map(e => e.value).slice(0, 2), ['INNOVX — financement', 'INNOVX — jalon'], 'en dernier');
    });

    it('un invité « ajouté sur un point » que plus aucun point ne retient (jamais écrit ni passé) est retiré de la séance de départ', async function () {
      await setup({ rows: d => moveRows(d, x => { x.Instance_Invites.find(g => g.id === 3).Passage_envoye_le = null; }) });
      click('step', { v: 'odj' });
      openMove(2);
      pickDest(2, 3);
      await waitFor(() => ptWrites(2).length > 0, 'écrit');
      assertDeepEqual(calls('RemoveRecord', 'Instance_Invites').map(c => c.id), [3], 'Chloé n\'était là que pour ce point');
      // …et jamais un invité déjà passé ou écrit (ici : le jeu d'origine, Chloé a reçu son heure de passage)
      await setup({ rows: moveRows });
      click('step', { v: 'odj' });
      const before = calls('RemoveRecord', 'Instance_Invites').length;
      openMove(2);
      pickDest(2, 3);
      await waitFor(() => ptWrites(2).length > 0, 'écrit');
      assertEqual(calls('RemoveRecord', 'Instance_Invites').length, before, 'aucun invité retiré');
    });

    it('les liens posés à la main : retiré si les deux points se retrouvent dans la même séance, annoncé dans le message', async function () {
      await setup({ rows: d => moveRows(d, x => { x.Instance_Points.find(p => p.id === 20).Lie_a = 2; }) }); // point 20 (Comité n°22) fait suite au point 2 (CTO n°14)
      click('step', { v: 'odj' });
      openMove(2);
      pickDest(2, 3);
      await waitFor(() => ptWrites(20).length > 0, 'lien retiré');
      assertDeepEqual(ptWrites(20)[0].fields, { Lie_a: 0 }, 'les deux points seraient dans la même séance');
      await waitFor(() => toast().textContent.indexOf('1 lien retiré') > 0, 'message d\'action');
    });

    it('annuler d\'un clic (ou Ctrl+Z) : le point et son sous-point reviennent (séance, rang, invités), le lien retrouve sa valeur, l\'invité créé à l\'arrivée est retiré, Chloé revient sous son numéro', async function () {
      await setup({ rows: d => moveRows(d, x => { x.Instance_Points.find(p => p.id === 20).Lie_a = 2; x.Instance_Invites.find(g => g.id === 3).Passage_envoye_le = null; }) });
      click('step', { v: 'odj' });
      click('sub-toggle', { id: 2 });
      openMove(2);
      pickDest(2, 3);
      await waitFor(() => qa('.in-pt').length === 2 && ptWrites(20).length === 1, 'déplacé');
      await waitFor(() => toast().textContent.indexOf('Déplacé : ') === 0, 'message d\'action');
      const newGuest = calls('AddRecord', 'Instance_Invites')[0].id;
      const gone = calls('RemoveRecord', 'Instance_Invites').map(c => c.id);
      assertDeepEqual(gone, [3], 'Chloé est retirée de la séance de départ (orpheline)');
      assertEqual(window.CoreUndo.state().undo.length, 1, 'tout le déplacement est UN seul pas de la pile Ctrl+Z (invité ajouté, point, rangs, liens, invité retiré)');
      fireMouse(toast(), 'click');
      await waitFor(() => qa('.in-pt').length === 3, 'point revenu');
      // l'invité retiré est recréé SOUS SON NUMÉRO (le point le retrouve), avec ce qu'il avait
      const re = calls('AddRecord', 'Instance_Invites').filter(c => c.id === 3);
      assertEqual(re.length, 1, 'Chloé recréée dans la séance de départ, sous son numéro');
      assertEqual(re[0].fields.Seance, 2); assertEqual(re[0].fields.Personne, 3); assertEqual(re[0].fields.Commentaire, 'Part tôt', 'avec ce qu\'elle avait (commentaire, disponibilités)'); assertEqual(re[0].fields.Dispo_de, '09:30');
      const back = ptWrites(2).slice(-1)[0].fields;
      assertDeepEqual(back, { Seance: 2, Invites: ['L', 1, 3] }, 'séance et invités d\'avant (le rang 2 n\'a pas changé : rien à réécrire)');
      assertDeepEqual(ptWrites(23).slice(-1)[0].fields, { Seance: 2 });
      assertDeepEqual(ptWrites(3).slice(-1)[0].fields, { Ordre: 3 }, 'les rangs des points restants aussi');
      assertDeepEqual(ptWrites(20).slice(-1)[0].fields, { Lie_a: 2 }, 'le lien retrouve sa valeur');
      assertTrue(calls('RemoveRecord', 'Instance_Invites').some(c => c.id === newGuest), 'l\'invité ajouté à l\'arrivée par le déplacement est retiré');
      assertEqual(qa('.in-pt').map(e => e.dataset.pt).join(','), '1,2,3', 'à sa place dans l\'ordre du jour');
      assertTrue(toast().textContent.indexOf('Annulé : Point « INNOVX — jalon » déplacé vers Comité innovation n°22') === 0, toast().textContent);
      // Ctrl+Y : le point repart
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', ctrlKey: true, bubbles: true }));
      await waitFor(() => qa('.in-pt').length === 2, 'point reparti');
    });

    it('Ctrl+Z défait le déplacement même sans cliquer sur le message ; une modification faite ensuite s\'annule d\'abord (le message ne saute pas par-dessus)', async function () {
      await setup({ rows: moveRows });
      click('step', { v: 'odj' });
      openMove(2);
      pickDest(2, 3);
      await waitFor(() => ptWrites(2).length > 0, 'déplacé');
      await waitFor(() => toast().textContent.indexOf('Déplacé : ') === 0, 'message d\'action');
      const newGuest = calls('AddRecord', 'Instance_Invites')[0].id;
      // entre-temps, un autre geste : le Comité n°22 invite aussi cette personne sur un autre point (dans Grist, pas seulement à l'écran)
      window.CoreUndo._gesture();
      await window.CoreGrist.gristInstance.docApi.applyUserActions([['UpdateRecord', 'Instance_Points', 20, { Invites: ['L', newGuest] }]]);
      fireMouse(toast(), 'click');
      await wait(60);
      assertEqual(window.CoreUndo.state().undo.length, 2, 'le clic sur l\'ancien message ne défait pas le déplacement par-dessus le geste suivant');
      assertFalse(calls('RemoveRecord', 'Instance_Invites').some(c => c.id === newGuest), 'l\'invité reste : un autre point s\'en sert');
      // Ctrl+Z défait le geste le plus récent (l'invitation), puis le suivant le déplacement
      await window.CoreUndo.undo();
      assertTrue('Invites' in ptWrites(20).slice(-1)[0].fields, 'l\'invitation est défaite en premier');
      await window.CoreUndo.undo();
      await waitFor(() => qa('.in-pt').length === 3, 'revenu');
      assertTrue(calls('RemoveRecord', 'Instance_Invites').some(c => c.id === newGuest), 'une fois l\'autre point libéré, l\'invité du déplacement est retiré');
    });
  });

  describe('Déplacer un point — mise en page réelle', function () {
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

    it('le bouton ne change ni la hauteur des lignes ni la largeur du titre : trois petits boutons (déplacer, option, supprimer) empilés dans la colonne de la corbeille', async function () {
      await withLayout(async () => {
        await setup({ rows: moveRows });
        click('step', { v: 'odj' });
        click('sub-toggle', { id: 2 });
        [1, 2, 3].forEach(id => {
          const r = q(`.in-pt[data-pt="${id}"]`), pact = r.querySelector('.in-pact'), mv = r.querySelector('.in-pmove'), tr = r.querySelector('.in-ptrash');
          const rr = r.getBoundingClientRect(), mr = mv.getBoundingClientRect(), tb = tr.getBoundingClientRect(), pr = pact.getBoundingClientRect();
          // trois boutons (déplacer, option — 03/12/2026 —, supprimer) de 15 px : la colonne mesure 45 px mais compte pour 29 px dans la mise en page (marges négatives) et reste dans la carte
          assertTrue(pr.height <= 45.5 && pr.top >= rr.top && pr.bottom <= rr.bottom, 'les trois boutons tiennent dans la carte sans la faire grandir : ' + pr.height + ' px, marges ' + Math.round(pr.top - rr.top) + ' / ' + Math.round(rr.bottom - pr.bottom));
          assertTrue(mr.top >= rr.top && tb.bottom <= rr.bottom, 'à l\'intérieur de la ligne');
          assertTrue(mr.bottom <= tb.top + 1, 'le déplacement au-dessus de la corbeille, sans chevauchement');
          assertTrue(mr.width >= 20 && mr.height >= 14, 'cible assez grande : ' + mr.width + '×' + mr.height);
        });
        // une ligne à un seul titre sur une ligne reste à 48 px (comme avant le bouton)
        const h = id => Math.round(q(`.in-pt[data-pt="${id}"]`).getBoundingClientRect().height);
        assertTrue(h(3) <= 49 && h(2) <= 49, 'hauteur de ligne : ' + h(2) + ' / ' + h(3));
        // la colonne n'est pas plus large que celle d'un sous-point (corbeille seule)
        const sub = q('.in-pt[data-pt="23"] .in-ptrash').getBoundingClientRect(), mv = q('.in-pt[data-pt="2"] .in-pmove').getBoundingClientRect();
        assertTrue(mv.width <= sub.width, 'même largeur de colonne : ' + mv.width + ' / ' + sub.width);
      });
    });

    it('la fenêtre reste dans l\'écran (elle s\'ouvre vers la gauche, le bouton étant au bord droit) et ne coupe pas ses séances', async function () {
      await withLayout(async () => {
        await setup({ rows: moveRows });
        click('step', { v: 'odj' });
        openMove(2);
        const menu = q('.in-menu.in-suitem'), r = menu.getBoundingClientRect(), list = q('.in-pts').getBoundingClientRect();
        assertTrue(menu.classList.contains('in-right'), 'le bouton est au bord droit : la fenêtre s\'ouvre vers la gauche');
        assertTrue(r.left >= 0 && r.right <= list.right + 1, 'dans la liste, pas au-delà du bord droit : ' + r.left + ' → ' + r.right + ' / ' + list.right);
        assertTrue(r.width >= 380, 'assez large pour lire les séances : ' + r.width);
        assertTrue(qa('.in-suitebody .in-mi').length === 3 && Array.from(qa('.in-suitebody .in-mi')).every(b => b.getBoundingClientRect().height > 20), 'trois séances lisibles');
      });
    });
  });
})();
