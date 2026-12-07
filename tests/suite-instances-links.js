/**
 * Non-regression suite : liens posés à la main entre points d'ordre du jour (page Instances, Antoine, 01/12/2026 ; maquette validée le jour même, option A).
 * « Pour mieux lier les points entre ODJ de deux instances, car les projets ne suffisent pas : un bouton pour lier à un autre point avec une suggestion basée sur
 * les instances proches de celle-là et le nom. »
 *
 * Trois parties : la logique pure (js/pages/instances-links.js : index, puces, sens du lien, suggestions, séances proches, recherche) avec un petit modèle écrit à la main ;
 * la page (js/pages/page-instances.js + css/instances.css : groupe « ⛓ + », fenêtre, puces, annulation, mémoire de la portée) sur le jeu de données de suite-instances.js ;
 * le Récap (trait plein bleu, ⛓, un lien déjà tracé par projet ne l'est qu'une fois).
 *
 * Modèle : Instance_Points.Lie_a (référence) = « ce point fait suite à celui-là », écrit sur le point le plus RÉCENT ; l'inverse se déduit.
 */
(function () {
  'use strict';

  const IL = window.InstancesLinks;
  const RC = window.InstancesRecap;
  const L = window.InstancesLogic;
  const setup = opts => window.__instancesTestSetup(opts);

  // ---------------------------------------------------------------------------------------------
  // Partie 1 — logique pure
  // ---------------------------------------------------------------------------------------------
  const PROJ = { NOVA: 1, ALTEA: 2 };
  const pt = (id, titre, projets, extra) => Object.assign({ id, titre, nature: 'discussion', duree: 15, projets: (projets || []).map(a => PROJ[a]), presentateurs: [], invites: [], subs: [], lieA: 0 }, extra || {});
  // CTO Innovation : n°13 (26/10), n°14 (23/11), n°15 (14/12, la séance du point cherché), n°16 (11/01/2027) ; Comité innovation : n°20 (01/06), n°21 (12/10), n°22 (30/11), n°23 (25/01/2027), n°24 (01/03/2027).
  function fakeModel(patch) {
    const cto = { id: 1, nom: 'CTO Innovation', cfg: { duree: 105, steps: ['odj'] }, seances: [] }, com = { id: 2, nom: 'Comité innovation', cfg: { duree: 180, steps: ['odj'] }, seances: [] };
    const se = (inst, id, num, date, heure, points) => { const s = { id, instId: inst.id, num, date, heure, points }; inst.seances.push(s); return s; };
    se(cto, 13, '13', '2026-10-26', '09:30', [pt(130, 'Calendrier 2027'), pt(131, 'Suivi des dépenses', ['ALTEA'])]);
    se(cto, 14, '14', '2026-11-23', '09:30', [pt(140, 'Règlement des dépenses'), pt(141, 'Approbation du compte rendu')]);
    se(cto, 15, '15', '2026-12-14', '09:30', [pt(150, 'Règlement financier — version finale', ['NOVA'], { subs: [pt(151, 'Annexe dépenses', [], { parent: 150 })] }), pt(152, 'Bilan du trimestre')]);
    se(cto, 16, '16', '2027-01-11', '09:30', [pt(160, 'Point d\'étape')]);
    se(com, 20, '20', '2026-06-01', '09:00', [pt(200, 'Règlement financier — cadrage')]);
    se(com, 21, '21', '2026-10-12', '09:00', [pt(210, 'Suivi des dépenses', ['ALTEA'])]);
    se(com, 22, '22', '2026-11-30', '09:00', [pt(220, 'Règlement financier — première lecture', ['NOVA']), pt(221, 'Compte rendu et questions diverses')]);
    se(com, 23, '23', '2027-01-25', '09:00', [pt(230, 'Règlement financier : avenant')]);
    se(com, 24, '24', '2027-03-01', '09:00', [pt(240, 'Calendrier 2027')].concat(Array.from({ length: 12 }, (x, i) => pt(250 + i, 'Revue du lot ' + (i + 1)))));
    const m = { instances: [cto, com], projectsById: { 1: { id: 1, acro: 'NOVA', titre: 'Nouvelle offre', typeText: '' }, 2: { id: 2, acro: 'ALTEA', titre: 'Altéa', typeText: '' } } };
    if (patch) patch(m);
    return m;
  }
  // Cherche le point à la main (sans passer par l'index, mis en cache dès le premier appel : les retouches du modèle se font avant).
  const point = (m, id) => { let found = null; m.instances.forEach(i => i.seances.forEach(se => se.points.forEach(p => { if (p.id === id) found = p; (p.subs || []).forEach(x => { if (x.id === id) found = x; }); }))); return found; };
  const ids = list => list.map(x => (x.e || x).id);

  describe('Liens entre points — texte et dates', function () {
    it('les mots qui comptent : sans casse ni accents, au singulier, hors mots courants et intitulés de routine', function () {
      assertDeepEqual(IL.tokens('Règlements financiers des dépenses'), ['reglement', 'financier', 'depense']);
      assertDeepEqual(IL.tokens('Approbation du compte rendu'), [], 'tous les ordres du jour la portent : jamais une raison de relier');
      assertDeepEqual(IL.tokens('Points divers, questions'), []);
      assertDeepEqual(IL.tokens('Cœur de réacteur'), ['coeur', 'reacteur'], 'œ → oe');
      assertDeepEqual(IL.tokens('RH RH rh'), [], 'deux lettres : ignoré');
      assertDeepEqual(IL.tokens('Prêt prêts'), ['pret'], 'sans doublon');
    });

    it('dates : écart en jours, jour court', function () {
      assertEqual(IL.dayDiff('2026-12-14', '2026-11-30'), 14);
      assertEqual(IL.dayDiff('2026-11-30', '2026-12-14'), -14);
      assertEqual(IL.dayDiff('', '2026-11-30'), 99999, 'sans date : très loin');
      assertEqual(IL.dateShort('2026-12-14'), 'lun. 14/12');
      assertEqual(IL.dateShort(''), 'sans date');
    });

    it('mise en évidence : seuls les mots voulus, accents et casse ignorés', function () {
      const parts = IL.highlight('Règlement financier — Cœur', IL.hitTokens(['reglement', 'coeur']));
      assertDeepEqual(parts.filter(x => x.hit).map(x => x.t), ['Règlement', 'Cœur']);
      assertEqual(parts.map(x => x.t).join(''), 'Règlement financier — Cœur', 'le titre n\'est pas modifié');
      assertDeepEqual(IL.highlight('Règlement financier', IL.hitQuery(['fin'])).filter(x => x.hit).map(x => x.t), ['financier'], 'la recherche tapée : début de mot');
      assertDeepEqual(IL.highlight('Du compte', IL.hitTokens(['compte'])).filter(x => x.hit), [], 'un mot courant n\'est jamais mis en évidence');
    });
  });

  describe('Liens entre points — lecture des liens', function () {
    it('un lien se lit sur les DEUX points : « fait suite à » sur le plus récent, « repris dans » sur l\'autre', function () {
      const m = fakeModel(mm => { point(mm, 150).lieA = 220; point(mm, 230).lieA = 150; });
      const c150 = IL.chips(m, 150);
      assertDeepEqual(c150.map(c => c.text), ['← Comité n°22', '→ Comité n°23'], 'ce point fait suite au n°22 ; le n°23 lui fait suite');
      assertDeepEqual(c150.map(c => c.dir), ['prev', 'next']);
      assertDeepEqual(c150.map(c => c.owner), [150, 230], 'le point qui porte le lien (celui dont Lie_a se remet à zéro)');
      assertDeepEqual(c150.map(c => [c.id, c.seanceId, c.instId]), [[220, 22, 2], [230, 23, 2]]);
      assertTrue(c150[0].tip.indexOf('Fait suite à « Règlement financier — première lecture » · Comité innovation n°22 · lun. 30/11') === 0, c150[0].tip);
      assertTrue(c150[1].tip.indexOf('Repris dans « Règlement financier : avenant »') === 0);
      assertDeepEqual(IL.chips(m, 220).map(c => c.text), ['→ CTO n°15'], 'l\'inverse se déduit : aucune colonne de plus');
      assertDeepEqual(IL.chips(m, 230).map(c => c.text), ['← CTO n°15']);
      assertDeepEqual(IL.chips(m, 221), [], 'un point sans lien : aucune puce');
      assertDeepEqual(IL.pairs(m), [{ from: 220, to: 150 }, { from: 150, to: 230 }]);
    });

    it('les sous-points comptent aussi (la puce du point lié dit de quel point ouvrir les sous-points)', function () {
      const m = fakeModel(mm => { point(mm, 151).lieA = 220; });
      assertDeepEqual(IL.chips(m, 151).map(c => c.text), ['← Comité n°22']);
      const next = IL.chips(m, 220)[0];
      assertEqual(next.id, 151); assertEqual(next.parentId, 150, 'le sous-point se retrouve sous son point');
      assertEqual(IL.entryOf(m, 151).sub, true);
    });

    it('une référence qui ne mène nulle part (point supprimé) ou vers soi-même est ignorée', function () {
      const m = fakeModel(mm => { point(mm, 152).lieA = 9999; point(mm, 160).lieA = 160; });
      assertDeepEqual(IL.chips(m, 152), []);
      assertDeepEqual(IL.chips(m, 160), []);
      assertDeepEqual(IL.pairs(m), []);
      assertDeepEqual(IL.chips(m, 424242), [], 'point inconnu');
    });

    it('libellés : le premier mot de l\'instance ; deux instances qui commencent pareil gardent leur nom entier ; sans numéro, la date', function () {
      const m = fakeModel();
      assertEqual(IL.label(m, IL.entryOf(m, 150)), 'CTO n°15');
      assertEqual(IL.label(m, IL.entryOf(m, 220)), 'Comité n°22');
      const twins = fakeModel(mm => { mm.instances[0].nom = 'Comité scientifique'; });
      assertEqual(IL.label(twins, IL.entryOf(twins, 150)), 'Comité scientifique n°15');
      assertEqual(IL.label(twins, IL.entryOf(twins, 220)), 'Comité innovation n°22');
      const bare = fakeModel(mm => { mm.instances[0].seances[2].num = ''; });
      assertEqual(IL.label(bare, IL.entryOf(bare, 150)), 'CTO du lun. 14/12');
    });

    it('les points qui font suite à des points supprimés : à remettre à zéro, sans toucher aux points supprimés eux-mêmes', function () {
      const m = fakeModel(mm => { point(mm, 230).lieA = 150; point(mm, 160).lieA = 150; point(mm, 151).lieA = 150; });
      assertDeepEqual(IL.followersOf(m, [150, 151]).sort(), [160, 230], 'le sous-point 151 est supprimé avec son parent : rien à remettre à zéro');
      assertDeepEqual(IL.followersOf(m, [152]), []);
    });
  });

  describe('Liens entre points — poser, retirer, remplacer', function () {
    it('le lien s\'écrit sur le point le plus récent, quel que soit le point d\'où l\'on part', function () {
      const m = fakeModel();
      const a = IL.toggle(m, 150, 220); // 150 (14/12) fait suite à 220 (30/11)
      assertEqual(a.action, 'link'); assertEqual(a.owner, 150); assertEqual(a.lieA, 220); assertEqual(a.before, 0);
      const b = IL.toggle(m, 220, 150); // depuis le point plus ancien : même écriture
      assertEqual(b.action, 'link'); assertEqual(b.owner, 150); assertEqual(b.lieA, 220);
      const c = IL.toggle(m, 150, 230); // 230 (25/01/2027) est PLUS récent : c'est lui qui porte le lien
      assertEqual(c.owner, 230); assertEqual(c.lieA, 150);
      assertEqual(c.cand.id, 230);
    });

    it('le même point une seconde fois : le lien se retire ; l\'ancienne valeur permet d\'annuler', function () {
      const m = fakeModel(mm => { point(mm, 150).lieA = 220; });
      const r = IL.toggle(m, 150, 220);
      assertEqual(r.action, 'unlink'); assertEqual(r.owner, 150); assertEqual(r.lieA, 0); assertEqual(r.before, 220);
      const back = IL.toggle(m, 220, 150);
      assertEqual(back.action, 'unlink', 'depuis l\'autre point aussi');
      assertTrue(IL.isLinked(m, 150, 220) && IL.isLinked(m, 220, 150));
      assertFalse(IL.isLinked(m, 150, 230));
    });

    it('un point fait suite à UN SEUL point : en choisir un autre remplace le précédent (sans toucher aux autres liens)', function () {
      const m = fakeModel(mm => { point(mm, 150).lieA = 220; point(mm, 160).lieA = 150; });
      const r = IL.toggle(m, 150, 210);
      assertEqual(r.action, 'replace'); assertEqual(r.owner, 150); assertEqual(r.lieA, 210); assertEqual(r.before, 220);
      assertEqual(point(m, 160).lieA, 150, 'plusieurs points peuvent faire suite au même : celui-là reste lié');
      assertEqual(IL.toggle(m, 150, 160).action, 'unlink', 'et on peut le retirer depuis le point qui précède');
    });

    it('même séance, même point ou point inconnu : rien à lier', function () {
      const m = fakeModel();
      assertEqual(IL.toggle(m, 150, 152), null, 'deux points d\'une même séance');
      assertEqual(IL.toggle(m, 150, 151), null, 'un point et son sous-point');
      assertEqual(IL.toggle(m, 150, 150), null);
      assertEqual(IL.toggle(m, 150, 777), null);
    });

    it('même jour : l\'heure de la séance, puis son identifiant, donnent le sens', function () {
      const m = fakeModel(mm => {
        mm.instances[0].seances.push({ id: 30, instId: 1, num: '17', date: '2027-02-01', heure: '09:30', points: [pt(300, 'A')] });
        mm.instances[1].seances.push({ id: 31, instId: 2, num: '25', date: '2027-02-01', heure: '14:00', points: [pt(310, 'B')] });
        mm.instances[1].seances.push({ id: 32, instId: 2, num: '26', date: '2027-02-01', heure: '14:00', points: [pt(320, 'C')] });
      });
      assertEqual(IL.toggle(m, 310, 300).owner, 310, 'l\'après-midi fait suite au matin');
      assertEqual(IL.toggle(m, 320, 310).owner, 320, 'même heure : la séance créée en dernier');
    });
  });

  describe('Liens entre points — instances proposées et séances proches', function () {
    it('« autres instances » par défaut, « toutes » au choix ; sans autre instance, il ne reste que « toutes »', function () {
      const m = fakeModel(), src = IL.entryOf(m, 150);
      const other = IL.scope(m, src, 'other');
      assertEqual(other.scope, 'other'); assertEqual(other.hasOther, true); assertEqual(other.otherLabel, 'Comité innovation', 'une seule autre instance : son nom');
      assertDeepEqual(other.instances.map(i => i.id), [2]);
      assertDeepEqual(IL.scope(m, src, 'all').instances.map(i => i.id), [1, 2]);
      assertEqual(IL.scope(m, src, 'n\'importe quoi').scope, 'other', 'valeur inconnue : autres instances');
      assertEqual(IL.cleanPortee('all'), 'all'); assertEqual(IL.cleanPortee('?'), 'other'); assertEqual(IL.cleanPortee(''), 'other');
      const solo = { instances: [m.instances[0]], projectsById: m.projectsById };
      const sc = IL.scope(solo, IL.entryOf(solo, 150), 'other');
      assertEqual(sc.hasOther, false); assertEqual(sc.scope, 'all');
      const three = fakeModel(mm => { mm.instances.push({ id: 3, nom: 'COPIL', seances: [] }); });
      assertEqual(IL.scope(three, IL.entryOf(three, 150), 'other').otherLabel, 'Autres instances');
    });

    it('les 3 séances les plus proches en date de chaque instance proposée, hors la séance du point', function () {
      const m = fakeModel(), src = IL.entryOf(m, 150);
      assertDeepEqual(IL.near(m, src, 'other').map(o => o.se.id), [22, 23, 21], 'n°22 (14 j), n°23 (42 j), n°21 (63 j) ; n°24 (77 j) et n°20 (196 j) sont trop loin');
      assertDeepEqual(IL.near(m, src, 'all').map(o => o.se.id), [22, 14, 16, 23, 13, 21], 'avec « toutes » : les 3 plus proches du CTO en plus, sans la séance n°15');
      assertDeepEqual(IL.near(m, src, 'all').map(o => o.rank), [0, 1, 2, 3, 4, 5]);
    });

    it('les séances proches se listent de la plus ancienne à la plus récente, avec tous leurs points (sous-points compris) et leur état', function () {
      const m = fakeModel(), src = IL.entryOf(m, 150);
      const g = IL.groups(m, src, 'other', '2026-12-01');
      assertDeepEqual(g.map(x => x.name), ['Comité innovation n°21', 'Comité innovation n°22', 'Comité innovation n°23']);
      assertDeepEqual(g.map(x => x.meta), ['lun. 12/10 · passée · 1 point', 'lun. 30/11 · passée · 2 points', 'lun. 25/01 · à venir · 1 point']);
      assertDeepEqual(g[1].rows.map(e => e.id), [220, 221]);
      assertDeepEqual(IL.entriesOf(m, m.instances[0].seances[2]).map(e => e.id), [150, 151, 152], 'point, son sous-point, point suivant');
    });
  });

  describe('Liens entre points — suggestions et recherche', function () {
    it('suggestions : mots de titre communs et projet commun, les plus proches en date d\'abord ; les titres de routine ne comptent pas', function () {
      const m = fakeModel(), src = IL.entryOf(m, 150);
      const s = IL.suggestions(m, src, 'other');
      assertDeepEqual(ids(s), [220, 230], 'première lecture (titre ET projet NOVA, séance la plus proche) puis avenant (titre) ; « Suivi des dépenses » et « Compte rendu… » n\'ont rien en commun');
      assertDeepEqual(s[0].common, ['reglement', 'financier']); assertDeepEqual(s[0].sameProj, ['NOVA']);
      assertDeepEqual(s[1].common, ['reglement', 'financier']); assertDeepEqual(s[1].sameProj, []);
      assertTrue(s[0].score > s[1].score);
      assertEqual(s[0].score, 2 * 10 + 8 + 3, 'deux mots × 10 + un projet × 8 + bonus de proximité (rang 0 : 3)');
      assertEqual(s[1].score, 2 * 10 + 2, 'rang 1 : 2');
      // « toutes » : le CTO n°14 ressemble aussi (« Règlement »), en dernier
      assertDeepEqual(ids(IL.suggestions(m, src, 'all')), [220, 230, 140]);
    });

    it('un projet commun suffit, un titre sans mot commun ni projet commun n\'est jamais suggéré, trois suggestions au plus', function () {
      const m = fakeModel(mm => { mm.instances[1].seances[2].points.push(pt(222, 'Autre sujet', ['NOVA'])); mm.instances[1].seances[2].points.push(pt(223, 'Encore un point NOVA', ['NOVA'])); });
      const s = IL.suggestions(m, IL.entryOf(m, 150), 'other');
      assertEqual(s.length, 3, 'trois au plus');
      assertTrue(ids(s).indexOf(222) >= 0 || ids(s).indexOf(223) >= 0, 'projet commun seul');
      assertEqual(ids(IL.suggestions(m, IL.entryOf(m, 152), 'other')).length, 0, '« Bilan du trimestre » : rien en commun');
      assertEqual(IL.suggestions(m, IL.entryOf(m, 141), 'all').length, 0, 'titre de routine : aucune suggestion');
    });

    it('recherche : tous les mots, sans casse ni accents, dans le titre ou le projet ; les plus proches en date d\'abord ; toutes les séances des instances proposées', function () {
      const m = fakeModel(), src = IL.entryOf(m, 150);
      assertDeepEqual(ids(IL.search(m, src, 'other', 'REGLEMENT').entries.map(e => ({ id: e.id }))), [220, 230, 200], 'même une séance éloignée (n°20) : la recherche parcourt tout');
      assertDeepEqual(IL.search(m, src, 'other', 'financier lecture').entries.map(e => e.id), [220], 'tous les mots, dans le désordre');
      assertDeepEqual(IL.search(m, src, 'other', 'nova').entries.map(e => e.id), [220], 'le projet est cherché aussi (le point 150 est dans la séance du point : exclu)');
      assertDeepEqual(IL.search(m, src, 'other', 'dépense').entries.map(e => e.id), [210], 'une autre instance seulement…');
      assertDeepEqual(IL.search(m, src, 'all', 'dépense').entries.map(e => e.id), [140, 131, 210], '… avec « toutes » : le CTO aussi (le sous-point 151 de la séance du point est exclu)');
      assertDeepEqual(IL.search(m, src, 'other', '   ').entries, [], 'rien tapé : aucun résultat');
      assertEqual(IL.search(m, src, 'other', 'introuvable').entries.length, 0);
    });

    it('recherche : dix résultats au plus, le total est annoncé', function () {
      const m = fakeModel(), r = IL.search(m, IL.entryOf(m, 150), 'other', 'revue lot');
      assertEqual(r.entries.length, 10); assertEqual(r.total, 12); assertDeepEqual(r.words, ['revue', 'lot']);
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
  const page = () => window.InstancesPage;
  // Dans le jeu de suite-instances.js : CTO n°13 (séance 1), CTO n°14 (séance 2, affichée), Comité n°22 (séance 3, 30/11/2026). On y ajoute le Comité n°23 (séance 5, 25/01/2027).
  const ptRow = (id, seance, ordre, titre, projets, extra) => Object.assign({ id, Seance: seance, Ordre: ordre, Titre: titre, Nature: 'Discussion', Duree_min: 20, Projets: ['L'].concat(projets || []), Invites: ['L'], Lien_type: '', Lien: '' }, extra || {});
  function linkRows(d, extra) {
    d.Suivi_Instance.push({ id: 5, Nom: 'Comité innovation#23', Instance: 2, Numero: '23', date: gd('2027-01-25'), Heure: L.parisToEpoch('2027-01-25', '09:00'), Salle: 0, Mail_invitation_le: null, Mail_CR_le: null, CR_V0_le: null, CR_V0_par: 0, CR_PDF: null });
    d.Instance_Points.push(
      ptRow(20, 3, 1, 'INNOVX — financement', [10]), ptRow(21, 3, 2, 'Calendrier 2027', []),
      ptRow(22, 5, 1, 'INNOVX — avenant', [10])
    );
    if (extra) extra(d);
  }
  const lieAWrites = () => calls('UpdateRecord', 'Instance_Points').filter(c => 'Lie_a' in c.fields);
  const chipsOn = id => qa(`.in-pt[data-pt="${id}"] .in-tag.in-suite`).map(e => e.textContent.replace(/\s+/g, ' ').trim());
  const toast = () => document.getElementById('toast');
  const openMenu = id => click('menu', { v: 'suite:' + id });
  const rowsOf = () => qa('.in-suitem .in-suitebody .in-mi').map(b => b.querySelector('.in-sttl').textContent);

  describe('Lier à un autre point — dans la page Instances', function () {
    it('un bouton « ⛓ » sur la ligne de chaque point et sous-point, dans le même bloc que projets et présentateurs : aucune ligne de plus', async function () {
      await setup({ rows: d => linkRows(d, x => x.Instance_Points.push(ptRow(23, 2, 4, 'Sous-point', [], { Parent: 2 }))) });
      click('step', { v: 'odj' });
      click('sub-toggle', { id: 2 });
      [1, 2, 3].forEach(id => {
        const g = q(`.in-pt[data-pt="${id}"] .in-g-suite`);
        assertTrue(!!g, 'groupe sur le point ' + id);
        assertTrue(g.parentNode === q(`.in-pt[data-pt="${id}"] .in-g-proj`).parentNode, 'même bloc que les projets : pas de ligne de plus');
        assertTrue(!!g.querySelector('[data-act="menu"][data-v="suite:' + id + '"]'));
        assertEqual(chipsOn(id).length, 0, 'aucun lien au départ : le bouton seul');
      });
      assertTrue(!!q('.in-pt[data-sub="2"] .in-g-suite'), 'et sur les sous-points');
      assertFalse(!!q('.in-suitem'), 'fenêtre fermée');
      assertEqual(q('.in-g-suite .in-addb').getAttribute('aria-label'), 'Lier à un autre point');
    });

    it('la fenêtre : titre du point, recherche, instance proposée, suggestions avec leur raison, séances proches de la plus ancienne à la plus récente', async function () {
      await setup({ rows: linkRows });
      click('step', { v: 'odj' });
      openMenu(2);
      assertTrue(!!q('.in-suitem'), 'fenêtre ouverte');
      assertTrue(text('.in-sthead').indexOf('INNOVX — jalon') > 0 && text('.in-sthead').indexOf('CTO n°14') > 0, text('.in-sthead'));
      assertTrue(!!q('input[data-suite-q][data-autofocus]'), 'le curseur arrive dans la recherche');
      assertDeepEqual(qa('.in-suitem .in-seg button').map(b => b.textContent), ['Comité innovation', 'Toutes'], 'une seule autre instance : son nom');
      assertTrue(q('.in-suitem .in-seg button').classList.contains('in-on'), '« autres instances » par défaut');
      const sug = qa('.in-suitebody .in-mi').slice(0, 2);
      assertDeepEqual(sug.map(b => b.querySelector('.in-sttl').textContent), ['INNOVX — financement', 'INNOVX — avenant'], 'même projet et mot commun : le n°22 (le plus proche) puis le n°23');
      assertDeepEqual(Array.from(sug[0].querySelectorAll('.in-stw')).map(e => e.textContent), ['titre proche', 'même projet : INNOVX']);
      assertEqual(sug[0].querySelector('.in-hl').textContent, 'INNOVX', 'le mot commun est mis en évidence');
      assertTrue(sug[0].querySelector('.in-stm').textContent.indexOf('Comité n°22 · lun. 30/11 · à venir · après ce point') === 0, sug[0].querySelector('.in-stm').textContent);
      assertDeepEqual(qa('.in-suitebody .in-stg').map(e => e.textContent.replace(/\s+/g, ' ')), ['Comité innovation n°22lun. 30/11 · à venir · 2 points', 'Comité innovation n°23lun. 25/01 · à venir · 1 point']);
      assertTrue(!!q('.in-stnote'), 'rappel : le lien s\'affiche sur les deux points, un seul point précédent');
      assertEqual(q('.in-suitem [data-act="suite-pick"][data-id="2"][data-v="20"]').classList.contains('in-on'), false, 'rien n\'est lié encore');
    });

    it('un clic sur un point candidat : le lien s\'écrit sur le point le plus RÉCENT, la fenêtre se ferme, les puces se lisent sur les deux points', async function () {
      await setup({ rows: linkRows });
      click('step', { v: 'odj' });
      openMenu(2);
      click('suite-pick', { id: 2, v: 20 });
      await waitFor(() => lieAWrites().length === 1, 'lien écrit');
      const w = lieAWrites()[0];
      assertEqual(w.id, 20, 'le Comité n°22 (30/11) est plus récent que le CTO n°14 (23/11) : il fait suite au point 2'); assertEqual(w.fields.Lie_a, 2);
      assertFalse(!!q('.in-suitem'), 'la fenêtre se ferme');
      await waitFor(() => chipsOn(2).length === 1, 'puce sur le point d\'où l\'on est parti');
      assertDeepEqual(chipsOn(2), ['→ Comité n°22'], 'repris dans');
      assertEqual(q('.in-pt[data-pt="2"] .in-tag.in-suite').title.indexOf('Repris dans « INNOVX — financement » · Comité innovation n°22'), 0);
      await waitFor(() => toast().textContent.indexOf('Lié : ce point → « INNOVX — financement » (Comité n°22)') === 0, 'message d\'action');
      assertTrue(toast().textContent.indexOf('cliquez ici pour annuler') > 0, toast().textContent);
      assertFalse(toast().classList.contains('hidden'));
      // l'autre point, dans l'ordre du jour du Comité : « fait suite à » (on y va par la puce)
      fireMouse(q('.in-pt[data-pt="2"] .in-sgo'), 'click');
      await waitFor(() => chipsOn(20).length === 1, 'puce sur le point de l\'autre instance');
      assertDeepEqual(chipsOn(20), ['← CTO n°14']);
    });

    it('le message du bas annule d\'un clic : l\'ancienne valeur est réécrite', async function () {
      await setup({ rows: linkRows });
      click('step', { v: 'odj' });
      openMenu(2);
      click('suite-pick', { id: 2, v: 20 });
      await waitFor(() => chipsOn(2).length === 1, 'lien posé');
      await waitFor(() => toast().textContent.indexOf('Lié : ') === 0, 'message d\'action');
      fireMouse(toast(), 'click');
      await waitFor(() => lieAWrites().length === 2, 'annulation écrite');
      assertEqual(lieAWrites()[1].id, 20); assertTrue(!lieAWrites()[1].fields.Lie_a, 'retour à « aucun lien » (la valeur d\'avant : vide)');
      await waitFor(() => chipsOn(2).length === 0, 'puce disparue');
    });

    it('la croix d\'une puce retire le lien (annulable) ; le nom de la puce ouvre la séance liée, sous-points dépliés', async function () {
      await setup({ rows: d => linkRows(d, x => { x.Instance_Points.find(p => p.id === 20).Lie_a = 2; }) });
      click('step', { v: 'odj' });
      assertDeepEqual(chipsOn(2), ['→ Comité n°22'], 'lien déjà posé dans le document');
      click('suite-del', { id: 2, v: 20 });
      await waitFor(() => lieAWrites().length === 1, 'lien retiré');
      assertEqual(lieAWrites()[0].id, 20); assertEqual(lieAWrites()[0].fields.Lie_a, 0);
      await waitFor(() => toast().textContent.indexOf('Lien retiré avec « INNOVX — financement » (Comité n°22)') === 0, 'message d\'action');
      fireMouse(toast(), 'click');
      await waitFor(() => lieAWrites().length === 2 && lieAWrites()[1].fields.Lie_a === 2, 'annulation : l\'ancien lien est réécrit');
      await waitFor(() => chipsOn(2).length === 1, 'puce revenue');
      // ouvrir la séance du Comité n°22
      click('suite-go', { inst: 2, id: 3, pt: 20 });
      await waitFor(() => page().state.prefs.instanceId === 2, 'instance changée');
      assertEqual(page().state.prefs.seances[2], 3, 'la séance n°22');
      assertEqual(page().state.prefs.etape, 'odj', 'à l\'étape « Ordre du jour »');
      assertTrue(!!q('.in-pt[data-pt="20"]'), 'l\'ordre du jour du Comité n°22 est affiché');
    });

    it('lier un point déjà lié au même point le délie et laisse la fenêtre ouverte ; en choisir un autre remplace le lien', async function () {
      await setup({ rows: d => linkRows(d, x => { x.Instance_Points.find(p => p.id === 20).Lie_a = 2; }) });
      click('step', { v: 'odj' });
      openMenu(2);
      assertTrue(q('[data-act="suite-pick"][data-id="2"][data-v="20"]').classList.contains('in-on'), 'le point lié est marqué');
      assertEqual(q('[data-act="suite-pick"][data-id="2"][data-v="20"] .in-sta').textContent, 'Délier');
      click('suite-pick', { id: 2, v: 20 });
      await waitFor(() => lieAWrites().length === 1 && lieAWrites()[0].fields.Lie_a === 0, 'lien retiré');
      assertTrue(!!q('.in-suitem'), 'on en retire souvent plusieurs : la fenêtre reste ouverte');
      await waitFor(() => toast().textContent.indexOf('Lien retiré avec « INNOVX — financement »') === 0, 'message d\'action');
      await waitFor(() => q('[data-act="suite-pick"][data-id="2"][data-v="20"] .in-sta').textContent === 'Lier', 'redevenu liable');
      // le n°23 (25/01/2027) est plus récent : c'est lui qui porte le lien
      click('suite-pick', { id: 2, v: 22 });
      await waitFor(() => lieAWrites().length === 2, 'nouveau lien');
      assertEqual(lieAWrites()[1].id, 22); assertEqual(lieAWrites()[1].fields.Lie_a, 2);
    });

    it('un point qui fait déjà suite à un point : en choisir un autre remplace son lien (le message le dit)', async function () {
      await setup({ rows: d => linkRows(d, x => { x.Instance_Points.find(p => p.id === 22).Lie_a = 20; }) });
      click('step', { v: 'odj' });
      openMenu(2);
      click('suite-pick', { id: 2, v: 22 });
      await waitFor(() => lieAWrites().length === 1, 'écrit');
      assertEqual(lieAWrites()[0].id, 22); assertEqual(lieAWrites()[0].fields.Lie_a, 2, 'le point 22 faisait suite au 20 : il fait suite au 2');
      await waitFor(() => toast().textContent.indexOf('Lien remplacé : ce point → « INNOVX — avenant » (Comité n°23)') === 0, 'message d\'action');
      fireMouse(toast(), 'click');
      await waitFor(() => lieAWrites().length === 2 && lieAWrites()[1].fields.Lie_a === 20, 'annulation : le précédent lien est restauré');
    });

    it('la recherche : seul le corps de la fenêtre se redessine (le champ garde son focus) ; mots dans le désordre, accents ignorés ; Entrée choisit le premier résultat', async function () {
      await setup({ rows: linkRows });
      await withLayout(async () => {
      click('step', { v: 'odj' });
      openMenu(2);
      const input = q('input[data-suite-q]');
      assertEqual(document.activeElement, input, 'le curseur arrive dans la recherche');
      input.value = 'AVENANT innovx';
      fire(input, 'input');
      assertTrue(q('input[data-suite-q]') === input, 'le champ n\'est pas recréé');
      assertEqual(document.activeElement, input, 'le focus reste dans le champ');
      assertDeepEqual(rowsOf(), ['INNOVX — avenant']);
      assertDeepEqual(qa('.in-suitebody .in-hl').map(e => e.textContent).sort(), ['INNOVX', 'avenant']);
      assertEqual(page().state.ui.suiteQ, 'AVENANT innovx');
      input.value = 'zzz';
      fire(input, 'input');
      assertEqual(text('.in-suitebody'), '— Aucun point ne correspond —');
      input.value = 'financement';
      fire(input, 'input');
      assertTrue(q('.in-suitebody .in-mi').classList.contains('in-active'), 'le premier résultat est surligné');
      fireKey(input, 'Enter');
      await waitFor(() => lieAWrites().length === 1, 'Entrée = choisir');
      assertEqual(lieAWrites()[0].id, 20); assertEqual(lieAWrites()[0].fields.Lie_a, 2);
      // à la réouverture, la recherche repart à zéro
      openMenu(2);
      assertEqual(q('input[data-suite-q]').value, '');
      });
    });

    it('« Toutes » ajoute les séances de la même instance ; le choix est retenu par utilisateur (Inst_lien_portee) et revient à la réouverture', async function () {
      await setup({ rows: linkRows });
      click('step', { v: 'odj' });
      openMenu(2);
      assertDeepEqual(qa('.in-suitebody .in-stg').map(e => e.firstChild.textContent), ['Comité innovation n°22', 'Comité innovation n°23']);
      click('suite-portee', { v: 'all' });
      assertTrue(!!q('.in-suitem'), 'la fenêtre reste ouverte');
      assertDeepEqual(qa('.in-suitebody .in-stg').map(e => e.firstChild.textContent), ['CTO Innovation n°13', 'Comité innovation n°22', 'Comité innovation n°23'], 'le CTO n°13 s\'ajoute (la séance du point, n°14, est exclue)');
      assertTrue(qa('.in-suitem .in-seg button')[1].classList.contains('in-on'));
      await waitFor(() => (calls('UpdateRecord', 'Preferences_Widget').pop() || { fields: {} }).fields.Inst_lien_portee === 'all', 'portée enregistrée');
      assertEqual(page().state.prefs.suitePortee, 'all');
      // un point de la même instance se lie (le CTO n°13 est plus ancien que le n°14)
      click('suite-pick', { id: 2, v: 4 });
      await waitFor(() => lieAWrites().length === 1, 'lien écrit');
      assertEqual(lieAWrites()[0].id, 2); assertEqual(lieAWrites()[0].fields.Lie_a, 4, 'le point 2 (n°14) fait suite au point 4 (n°13)');
      assertDeepEqual(chipsOn(2), ['← CTO n°13']);
    });

    it('la portée est relue à l\'ouverture de la page (valeur inconnue : « autres instances »)', async function () {
      await setup({ rows: linkRows, noPrefs: true });
      await window.loadInstancesUserPreferences();
      await window.grist.docApi.applyUserActions([['UpdateRecord', 'Preferences_Widget', 1, { Inst_lien_portee: 'all' }]]);
      page()._reset();
      await window.loadInstancesUserPreferences();
      assertEqual(page().state.prefs.suitePortee, 'all');
      await window.grist.docApi.applyUserActions([['UpdateRecord', 'Preferences_Widget', 1, { Inst_lien_portee: 'n\'importe quoi' }]]);
      page()._reset();
      await window.loadInstancesUserPreferences();
      assertEqual(page().state.prefs.suitePortee, 'other');
    });

    it('supprimer un point remet à zéro le lien des points qui lui faisaient suite (pas de référence orpheline)', async function () {
      await setup({ rows: d => linkRows(d, x => { x.Instance_Points.find(p => p.id === 20).Lie_a = 2; }) });
      click('step', { v: 'odj' });
      click('pt-del', { id: 2 });
      await waitFor(() => calls('RemoveRecord', 'Instance_Points').some(c => c.id === 2), 'point supprimé');
      await waitFor(() => lieAWrites().length === 1, 'lien des points suivants remis à zéro');
      assertEqual(lieAWrites()[0].id, 20); assertEqual(lieAWrites()[0].fields.Lie_a, 0);
    });

    it('la colonne Lie_a est créée par le widget (référence vers Instance_Points affichant le titre) ; la portée a sa colonne de préférences', function () {
      const D = window.InstancesData;
      const table = D.NEW_TABLES.find(t => t.id === 'Instance_Points');
      const col = table.cols.find(c => c.id === 'Lie_a');
      assertTrue(!!col, 'Lie_a dans Instance_Points');
      assertEqual(col.type, 'Ref:Instance_Points', 'une référence, jamais du texte');
      assertEqual(col.display && col.display.column, 'Titre', 'elle affiche le titre du point');
      assertTrue(!!col.description, 'avec sa bulle d\'aide');
      assertTrue(D.PREFS_COLUMNS.some(c => c.id === 'Inst_lien_portee'));
    });
  });

  // ---------------------------------------------------------------------------------------------
  // Partie 3 — le Récap
  // ---------------------------------------------------------------------------------------------
  const cardsOf = m => RC.buildCards(m, { today: '2026-11-09', horizon: 6, vides: true, folded: {}, progress: () => ({ done: 0, total: 0 }) });

  describe('Liens posés à la main — dans le Récap', function () {
    it('un lien posé à la main entre les deux instances se trace en PLEIN (en face quand les deux lignes coïncident, voie de la gouttière sinon) ; une paire déjà reliée par projet n\'est tracée qu\'une fois', function () {
      const m = fakeModel(mm => { mm.instancesMain = mm.instances; point(mm, 230).lieA = 150; point(mm, 220).lieA = 140; });
      // aujourd'hui : 09/11/2026 ; horizon 6 mois : CTO n°14, n°15, n°16 ; Comité n°22, n°23 (le n°24, 01/03/2027, est dans l'horizon aussi)
      const cards = cardsOf(m);
      const hand = IL.pairs(m);
      const pairs = RC.linkPairs(cards, hand);
      const rowOf = id => cards.reduce((found, c) => found || (c.rows.find(r => r.pointId === id) || {}).id, undefined);
      assertEqual(pairs.list.filter(l => l.hand).length, 2, 'deux liens posés à la main');
      assertTrue(pairs.list.some(l => l.hand && l.a === rowOf(140) && l.b === rowOf(220)), 'CTO n°14 → Comité n°22 : plein');
      assertTrue(pairs.list.some(l => l.hand && l.a === rowOf(150) && l.b === rowOf(230)), 'CTO n°15 → Comité n°23 : plein');
      const grid = RC.layout(cards, { liens: true, hand });
      assertEqual(grid.routes.filter(r => r.hand).length, 2);
      assertTrue(grid.cells.filter(c => c.t === 'face' || c.t === 'end' || c.t === 'lane').some(c => c.hand), 'les cellules de trait portent `hand`');
      assertFalse(grid.cells.filter(c => c.t === 'face' || c.t === 'end' || c.t === 'lane').some(c => c.hand === undefined), 'toutes les cellules de trait le disent');
    });

    it('le lien par projet reste tracé en pointillé à côté ; la paire reliée des deux façons n\'est tracée qu\'une fois, en plein', function () {
      const m = fakeModel(mm => { mm.instancesMain = mm.instances; point(mm, 220).projets = [1]; point(mm, 150).projets = [1]; });
      const cards = cardsOf(m);
      const dotted = RC.linkPairs(cards, []).list;
      assertEqual(dotted.length, 1, 'NOVA : CTO n°15 ↔ Comité n°22 (consécutifs, deux instances)');
      assertFalse(!!dotted[0].hand);
      const both = RC.linkPairs(cards, [{ from: 220, to: 150 }]).list;
      assertEqual(both.length, 1, 'la même paire : un seul trait');
      assertEqual(both[0].hand, true, 'et il est plein : le lien posé à la main l\'emporte');
      const more = RC.linkPairs(cards, [{ from: 220, to: 150 }, { from: 140, to: 220 }]).list;
      assertEqual(more.length, 2, 'un autre lien posé à la main s\'ajoute : les deux se tracent');
    });

    it('un lien entre deux points de la MÊME instance n\'est pas tracé (pas de gouttière) ; ni un lien dont un point n\'est pas affiché ; le point garde son repère', function () {
      const m = fakeModel(mm => { mm.instancesMain = mm.instances; point(mm, 150).lieA = 140; point(mm, 230).lieA = 200; point(mm, 220).lieA = 131; });
      const cards = cardsOf(m);
      assertEqual(RC.linkPairs(cards, IL.pairs(m)).list.filter(l => l.hand).length, 0, 'CTO n°14 → CTO n°15 : même colonne ; Comité n°20 et CTO n°13 : séances passées, hors du récap');
      const row = id => cards.reduce((found, c) => found || c.rows.find(r => r.pointId === id), undefined);
      assertEqual(row(150).links.length, 1, 'mais le point garde son lien : le repère ⛓ et l\'infobulle');
      assertEqual(row(150).links[0].text, '← CTO n°14');
      assertEqual(row(220).links[0].text, '← CTO n°13', 'même si ce point-là est passé');
      assertEqual(row(152).links.length, 0);
    });

    it('un lien posé à la main relie aussi un point passé et un point à venir (avec « Passées »)', function () {
      const m = fakeModel(mm => { mm.instancesMain = mm.instances; point(mm, 220).lieA = 140; point(mm, 150).lieA = 220; });
      const cards = RC.buildCards(m, { today: '2026-12-01', horizon: 6, passees: true, vides: true, folded: {}, progress: () => ({ done: 0, total: 0 }) });
      const pairs = RC.linkPairs(cards, IL.pairs(m)).list;
      assertEqual(pairs.filter(l => l.hand).length, 2, 'CTO n°14 (passé) → Comité n°22 (passé) et Comité n°22 → CTO n°15 (à venir)');
      assertEqual(pairs.length, 3, 'plus le lien par projet ALTEA entre CTO n°13 et Comité n°21 (séances passées : tracé aussi)');
      assertFalse(pairs.filter(l => !l.hand).some(l => l.a.indexOf('1:14') === 0 || l.b.indexOf('1:14') === 0), 'le lien par projet NOVA est devenu plein : pas de doublon');
    });

    it('« Liens » désactivé : aucun trait, posé à la main ou par projet', function () {
      const m = fakeModel(mm => { mm.instancesMain = mm.instances; point(mm, 230).lieA = 150; });
      const grid = RC.layout(cardsOf(m), { liens: false, hand: IL.pairs(m) });
      assertEqual(grid.routes.length, 0);
      assertEqual(grid.cells.filter(c => c.t === 'face' || c.t === 'end' || c.t === 'lane').length, 0);
    });
  });

  const recapExtra = d => linkRows(d, x => {
    x.Instance_Points.find(p => p.id === 20).Lie_a = 2;  // CTO n°14 → Comité n°22 : déjà relié par le projet INNOVX (même mois : une seule paire)
    x.Instance_Points.find(p => p.id === 22).Lie_a = 3;  // CTO n°14 (« Notifications prêtes ») → Comité n°23 (janvier) : par la gouttière
  });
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
  describe('Liens posés à la main — le Récap dans la page', function () {
    it('traits pleins bleus pour les liens posés à la main, ⛓ sur les points liés, infobulle « Fait suite à… » ; le pointillé par projet n\'est pas doublé', async function () {
      await setup({ rows: recapExtra });
      click('recap-open');
      const lnSet = sel => new Set(qa(sel).map(e => e.dataset.ln)).size;
      assertEqual(lnSet('.in-rcface, .in-rcend, .in-rclane'), 2, 'INNOVX + lien posé à la main : un seul lien (la même paire) ; le lien vers le mois suivant : un autre');
      assertEqual(lnSet('.in-rcface.in-hand, .in-rcend.in-hand, .in-rclane.in-hand'), 2, 'les deux sont tracés en plein');
      assertTrue(qa('.in-rclane.in-hand').length >= 1 || qa('.in-rcend.in-hand').length >= 2, 'le lien du mois suivant passe par la gouttière, en plein aussi');
      assertEqual(qa('.in-rcface:not(.in-hand), .in-rclane:not(.in-hand), .in-rcend:not(.in-hand)').length, 0, 'aucun pointillé en plus');
      const mark = id => q(`.in-rcp[data-pt="${id}"] .in-rclk`);
      [2, 3, 20, 22].forEach(id => assertTrue(!!mark(id), 'repère ⛓ sur le point ' + id));
      assertFalse(!!mark(1) || !!mark(21), 'pas sur les points sans lien');
      assertTrue(q('.in-rcp[data-pt="20"]').title.indexOf('Fait suite à « INNOVX — jalon » (CTO n°14)') > 0, q('.in-rcp[data-pt="20"]').title);
      assertTrue(q('.in-rcp[data-pt="2"]').title.indexOf('Repris dans « INNOVX — financement » (Comité n°22)') > 0);
      assertEqual(qa('.in-lkon').length, 0, 'au repos, aucun trait n\'est montré : ils se dessinent au survol d\'un point');
      fireMouse(q('.in-rcp[data-pt="3"]'), 'mouseover');
      assertTrue(qa('.in-lkon').length >= 2, 'au survol du point 3, son lien est dessiné');
      assertTrue(q('.in-rcp[data-pt="22"]').parentNode.classList.contains('in-lkhl'), 'et le point relié (22) est en surbrillance');
      assertTrue(!!mark(2), 'le repère ⛓ est une donnée du point : il reste, survol ou non');
    });

    it('le trait plein est bleu et plein, le pointillé par projet reste gris ; le coude des liens par la gouttière a bien son trait vertical (mise en page réelle)', async function () {
      await setup({ rows: d => recapExtra(d) });
      await withLayout(async () => {
        click('recap-open');
        const style = el => getComputedStyle(el);
        const end = q('.in-rcend.in-hand');
        assertTrue(!!end, 'extrémité d\'un lien par la gouttière');
        const bars = Array.from(end.querySelectorAll('.in-rcbar0, .in-rcbar1'));
        assertEqual(bars.length, 1, 'un coude : une seule demi-case porte le trait vertical');
        const bar = style(bars[0]), side = bars[0].classList.contains('in-rcbar0') ? 'Right' : 'Left';
        assertEqual(bar['border' + side + 'Style'], 'solid', 'le coude est tracé (jusqu\'ici sa classe n\'existait plus dans le CSS : un trou d\'une demi-ligne)');
        assertEqual(bar['border' + side + 'Width'], '2px');
        assertEqual(style(q('.in-rclane.in-hand')).borderLeftStyle, 'solid');
        assertEqual(style(q('.in-rclane.in-hand')).borderLeftColor, 'rgb(47, 111, 237)', 'bleu de l\'accent');
        assertEqual(style(q('.in-rclane.in-hand')).opacity, '0', 'caché au repos (visible au survol)');
      });
    });

    it('le coude d\'un lien par projet (pointillé) est tracé aussi : la classe du CSS est celle du rendu', async function () {
      // INNOVX : CTO n°14 (23/11) → Comité n°22 (30/11) est un face à face ; on passe par la gouttière avec NOTIFY : point 3 (CTO n°14) → sous-point du Comité n°23 (janvier)
      await setup({ rows: d => linkRows(d, x => { x.Instance_Points.find(p => p.id === 22).Projets = ['L', 11]; }) });
      await withLayout(async () => {
        click('recap-open');
        const end = q('.in-rcend:not(.in-hand)');
        assertTrue(!!end, 'extrémité d\'un lien par projet par la gouttière');
        const bar = end.querySelector('.in-rcbar0, .in-rcbar1');
        assertTrue(!!bar, 'demi-case du trait vertical');
        const side = bar.classList.contains('in-rcbar0') ? 'Right' : 'Left';
        assertEqual(getComputedStyle(bar)['border' + side + 'Style'], 'dotted', 'pointillé discret');
      });
    });
  });
})();
