/** Récap des instances à venir (page Instances, demande d'Antoine du 30/11/2026, maquette A « Colonnes » + liens).
 * https://claude.ai/artifact/LT8JaSDYrppVN9P8dyTENb
 *
 * RÉGLAGES (Antoine, 01/12/2026, après essai) : la densité par défaut est « Compact » ; un bouton « Passées » ajoute à la grille les séances PASSÉES de la même durée que
 * l'horizon (6 ou 12 mois en arrière), dans l'ordre du temps (le plus ancien en haut) ; la grille s'ouvre alors sur le mois de la prochaine séance (`now`), les séances
 * passées sont en gris clair (`past`). Une préférence enregistrée sans `v` (avant ce changement) ne garde pas sa densité : elle repasse au défaut, une seule fois.
 *
 * RECHERCHE (Antoine, 01/12/2026) : un champ dans le bandeau retrouve, dans les ordres du jour PASSÉS des deux instances, les points (et sous-points) qui
 * correspondent — titre, projet (acronyme, titre, type), grand programme (nom et abréviation), présentateur, nature ; sans casse ni accents, chaque mot tapé doit s'y trouver. Les résultats gardent
 * leur instance (colonne gauche ou droite) et leur séance (carte, la plus récente en haut) ; un sous-point trouvé s'affiche sous son point (en gris, simple repère).
 * Les liens entre points relient les résultats entre eux : chercher un projet montre son parcours d'une instance à l'autre.
 *
 * Logique pure, sans DOM ni Grist : les séances à venir des deux instances principales (CTO Innovation à gauche, Comité innovation
 * à droite) sur un horizon de 6 ou 12 mois, avec leur ordre du jour, et la grille qui les range en regard l'une de l'autre. Le rendu
 * (HTML, clics) est dans page-instances.js ; l'apparence dans css/instances.css (classes « in-rc… »).
 *
 * LIENS entre points : un projet repasse d'une instance à l'autre. Règle (à confirmer par Antoine) : pour chaque projet, on trie ses
 * passages (points OU sous-points reliés à ce projet, Instance_Points.Projets) par date et heure ; deux passages CONSÉCUTIFS qui sont
 * dans deux instances différentes sont reliés. Jamais deux passages de la même instance (pas de produit cartésien).
 * LIENS AU SURVOL (Antoine, 01/12/2026 15:31 : « les liens c'était une mauvaise idée, plutôt avoir au survol d'un point on dessine le lien et surbrillance du ou des autres points reliés ») :
 * les traits ne sont plus affichés en permanence et les points reliés ne sont plus mis face à face (cela creusait de grands vides dans les cartes). La grille garde pourtant les
 * cellules de traits, cachées : chacune porte le numéro de son lien (`ln`), et chaque ligne reliée (ou séance repliée, ou point dont un sous-point replié est relié) porte les numéros
 * des siens (`lns`) ; au survol, la page montre ces traits (un trait pointillé à angle droit par l'une des LANES « voies » de la gouttière centrale, ou en face quand les deux
 * lignes tombent sur la même ligne de la grille) et met en surbrillance les autres lignes concernées.
 * LIENS POSÉS À LA MAIN (Antoine, 01/12/2026, option A de la maquette) : `Instance_Points.Lie_a` (voir instances-links.js) relie un point à celui dont il est la suite, souvent dans l'autre
 * instance, même sans projet commun. Ces liens s'AJOUTENT aux liens par projet : même gabarit, mais en trait PLEIN bleu (`hand`) ; une paire déjà reliée par projet n'est tracée qu'une fois, en
 * plein. Un lien entre deux points de la MÊME instance n'a pas de gouttière où passer : il n'est pas tracé, le point porte seulement son repère ⛓ (`links` sur chaque ligne) et son infobulle.
 * TRI (Antoine, 01/12/2026) : un réglage GLOBAL (le même pour toutes les séances, retenu par utilisateur : `tri`) range les points de CHAQUE séance par heure (défaut, ordre de passage), par
 * type de décision (validation, discussion, information) ou par grand programme (ordre de la table, sans programme en dernier) ; un sous-point suit son point. SOUS-POINTS REPLIÉS par
 * défaut : une ligne par point, avec un petit bouton « n ▸ » quand il porte des sous-points ; ils restent comptés dans la séance.
 * La grille est un seul CSS grid : colonne 1 = gauche, colonnes 2 à 6 = gouttière (5 × 10 px), colonne 7 = droite ; une ligne = un
 * point, un en-tête ou un pied de carte. Les traits sont des cellules de la grille (aucune mesure du DOM : indépendant des hauteurs de ligne).
 */
(function (global) {
  'use strict';
  const L = global.InstancesLogic || (typeof require === 'function' ? require('./instances-logic.js') : null);
  const IL = global.InstancesLinks || (typeof require === 'function' ? require('./instances-links.js') : null);

  const HORIZONS = [6, 12];
  const DENSITIES = ['detail', 'compact'];
  const TRIS = ['heure', 'type', 'programme']; // tri des points de chaque séance (01/12/2026)
  const LANES = 4;       // voies de la gouttière pour les liens d'un mois à l'autre
  const MAX_QUERY = 80;  // longueur de la recherche retenue
  const PREFS_VERSION = 2; // 2 : densité « Compact » par défaut, bouton « Passées » (01/12/2026)
  const GUTTER_FROM = 2, GUTTER_TO = 7; // colonnes de la grille : gouttière = 2 à 6 (« 2 / 7 »), droite = 7
  const COLS = [1, 7];
  const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  const MONTHS_LONG = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  const DOWS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
  const pad2 = n => (n < 10 ? '0' : '') + n;

  // --- Réglages retenus par utilisateur (Preferences_Widget.Inst_recap, JSON) ---
  const defaults = () => ({ actif: false, horizon: 6, dens: 'compact', passees: false, vides: true, tri: 'heure', q: '' });
  function parse(raw) {
    const o = defaults();
    try {
      const v = JSON.parse(raw || '{}');
      if (v && typeof v === 'object') {
        o.actif = v.actif === true;
        if (HORIZONS.indexOf(v.horizon) >= 0) o.horizon = v.horizon;
        if (v.v >= PREFS_VERSION && DENSITIES.indexOf(v.dens) >= 0) o.dens = v.dens; // avant la version 2, « Détail » n'était pas un choix : défaut
        o.passees = v.passees === true;
        o.vides = v.vides !== false;
        if (TRIS.indexOf(v.tri) >= 0) o.tri = v.tri; // (l'ancien réglage « liens » n'existe plus : les liens se dessinent au survol)
        o.q = typeof v.q === 'string' ? v.q.slice(0, MAX_QUERY) : '';
      }
    } catch (err) { /* valeur illisible : réglages par défaut */ }
    return o;
  }
  const serialize = o => JSON.stringify({ v: PREFS_VERSION, actif: o.actif === true, horizon: o.horizon, dens: o.dens, passees: o.passees === true, vides: o.vides !== false, tri: TRIS.indexOf(o.tri) >= 0 ? o.tri : 'heure', q: String(o.q || '').slice(0, MAX_QUERY) });
  const isSearch = q => !!L.normName(q); // une recherche est active dès qu'il reste un mot une fois les espaces, accents et signes ôtés

  // --- Dates ---
  // « Dans n mois » : même quantième, ramené au dernier jour du mois quand il n'existe pas (30/08 + 6 mois = 28/02 ou 29/02).
  function addMonths(iso, n) {
    const y = Number(iso.slice(0, 4)), mo = Number(iso.slice(5, 7)) - 1, d = Number(iso.slice(8, 10));
    const t = y * 12 + mo + n, ny = Math.floor(t / 12), nm = t % 12;
    const last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
    return ny + '-' + pad2(nm + 1) + '-' + pad2(Math.min(d, last));
  }
  const dowOf = iso => DOWS[new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)))).getUTCDay()];

  // --- Séances → cartes ---
  // `m` : le modèle de la page (instancesMain, projectsById, peopleById) ; o : { today, horizon, vides, folded, tri, subsOpen, progress(inst, séance) }.
  // Une carte = une séance : rows = points ET sous-points, à plat, dans l'ordre de l'ordre du jour (heure de début calculée par
  // L.scheduleWithSubs, comme la page de la séance), puis rangés selon `o.tri` (voir orderRows). side 0 = instance de gauche, 1 = instance de droite.
  // Chaque ligne porte `subCount` (ses sous-points) et `hidden` (un sous-point dont le point n'est pas déplié dans `o.subsOpen` : { identifiant du point: true }).
  function cardOf(m, inst, side, se, isNext, o) {
    const start = L.toMin(se.heure) || 0, key = inst.id + ':' + se.id;
    const sched = L.scheduleWithSubs(se.points, start);
    const y = Number(se.date.slice(0, 4)), mo = Number(se.date.slice(5, 7)), d = Number(se.date.slice(8, 10));
    const rows = orderRows(sched.all.map((r, idx) => {
      const dur = Math.max(0, r.end - r.start), p = r.p, opt = !!r.option; // point en option (03/12/2026) : ni horaire ni durée, repéré par « option » à la place de l'heure
      const row = {
        id: key + ':' + idx, pointId: p.id, parentId: r.sub ? r.parentId : 0, sub: !!r.sub, nature: p.nature, natureLabel: L.CHOICES.nature[p.nature] || '', option: opt,
        title: String(p.titre || '').trim(), dur, durTxt: dur > 0 ? L.durTxt(dur) : '', start: opt ? 'option' : L.hhmm(r.start), end: dur > 0 ? L.hhmm(r.end) : '',
        projKeys: (p.projets || []).slice(), ctx: false, links: IL ? IL.chips(m, p.id) : [],
        subCount: r.sub ? 0 : (r.subRows || []).length, hidden: !!r.sub && !(o.subsOpen && o.subsOpen[r.parentId]),
        projs: (p.projets || []).map(id => { const pr = m.projectsById[id] || { acro: '?' }; return { id, acro: pr.acro, label: pr.label || pr.acro }; }),
        pres: (p.presentateurs || []).map(id => { const name = (m.peopleById[id] || { name: '?' }).name; return { id, name, ini: L.initials(name) }; }),
        grands: (p.grands || []).map(id => (m.grandsById || {})[id]).filter(Boolean) // grands programmes du point (01/12/2026) : cherchables, rappelés au survol de la ligne
      };
      // Texte que la recherche parcourt, par point : titre, projets (acronyme, titre, type), présentateurs, grands programmes, nature
      row.hay = L.normName([row.title].concat((p.projets || []).map(id => { const pr = m.projectsById[id] || {}; return [pr.acro, pr.titre, pr.typeText].join(' '); }), row.pres.map(x => x.name), row.grands.map(g => g.nom + ' ' + g.court), [row.natureLabel]).join(' '));
      return row;
    }), m, o.tri);
    const sum = sched.top.reduce((t, r) => t + (r.end - r.start), 0), total = L.seanceDuree(se, inst.cfg);
    const folded = !!(o.folded && o.folded[key]), hasPts = rows.length > 0;
    return {
      key, side, instId: inst.id, instName: inst.nom, seanceId: se.id, num: se.num, date: se.date, time: se.heure,
      ym: y * 100 + mo, y, mo, day: d, dow: dowOf(se.date), mon: MONTHS[mo - 1], dateLong: dowOf(se.date) + ' ' + d + ' ' + MONTHS[mo - 1],
      hours: se.heure + ' → ' + L.hhmm(start + total), isNext,
      prog: o.progress ? o.progress(inst, se) : { done: 0, total: 0 },
      load: { sum, total, pct: total > 0 ? Math.min(100, Math.round(sum * 100 / total)) : 0, over: total > 0 && sum > total, txt: hasPts ? L.durTxt(sum) + ' / ' + L.durTxt(total) : L.durTxt(total) },
      rows, nPts: rows.length, hasPts, empty: !hasPts, folded, expanded: hasPts && !folded
    };
  }
  // Tri des points d'une séance (réglage global `tri`) : 'heure' garde l'ordre de passage ; 'type' range validation, puis discussion, puis information ; 'programme' range selon le PREMIER
  // grand programme du point (ordre de la table), les points sans programme en dernier. Un sous-point suit son point ; à clé égale, l'ordre de passage est conservé (tri stable). Sans table de
  // programmes, 'programme' se lit comme 'heure'.
  function effectiveTri(tri, m) { return tri === 'programme' && !(m && m.grands && m.grands.length) ? 'heure' : (TRIS.indexOf(tri) >= 0 ? tri : 'heure'); }
  function orderRows(rows, m, tri) {
    const mode = effectiveTri(tri, m);
    if (mode === 'heure') return rows;
    const rank = {}; ((m && m.grands) || []).forEach((g, i) => { rank[g.id] = i; });
    const groups = [];
    rows.forEach(r => { if (!r.sub || !groups.length) groups.push([r]); else groups[groups.length - 1].push(r); });
    const key = g => {
      const r = g[0];
      if (mode === 'type') { const i = L.NATURE_ORDER.indexOf(r.nature); return i < 0 ? L.NATURE_ORDER.length : i; }
      const ranks = r.grands.map(x => rank[x.id]).filter(x => x != null);
      return ranks.length ? Math.min.apply(null, ranks) : 1e6;
    };
    return groups.map((g, i) => ({ g, i, k: key(g) })).sort((a, b) => a.k - b.k || a.i - b.i).reduce((out, x) => out.concat(x.g), []);
  }
  // Les séances à venir (aujourd'hui compris) des deux instances principales, dans l'horizon, par date puis heure. Avec `o.passees`, aussi les séances passées
  // des `o.horizon` mois précédents (`past` : avant aujourd'hui).
  function buildCards(m, o) {
    const end = addMonths(o.today, o.horizon), from = o.passees ? addMonths(o.today, -o.horizon) : o.today;
    const sides = (m.instancesMain || []).slice(0, 2), cards = [];
    sides.forEach((inst, side) => {
      const next = L.groupSeances(inst.seances, o.today).next; // « Prochaine » : la première à venir, même si l'horizon ou le filtre la masque
      inst.seances.filter(se => se.date && se.date >= from && se.date <= end).forEach(se => {
        const c = cardOf(m, inst, side, se, se === next, o);
        c.past = se.date < o.today;
        if (o.vides !== false || c.nPts > 0) cards.push(c);
      });
    });
    return cards.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.time < b.time ? -1 : a.time > b.time ? 1 : a.side - b.side || a.seanceId - b.seanceId)));
  }

  // Recherche : les points des séances PASSÉES (avant aujourd'hui) qui correspondent, une carte par séance concernée, la plus récente d'abord. Une carte ne garde que
  // ses points trouvés (+ le point d'un sous-point trouvé, marqué `ctx`) ; les identifiants de ligne sont ceux de la carte entière, donc stables. Sans mot : aucune carte.
  function searchCards(m, o) {
    const q = L.normName(o.query);
    if (!q) return [];
    const cards = [];
    (m.instancesMain || []).slice(0, 2).forEach((inst, side) => {
      inst.seances.filter(se => se.date && se.date < o.today).forEach(se => {
        const c = cardOf(m, inst, side, se, false, o);
        const hit = c.rows.filter(r => L.matchesSearch(r.hay, q));
        if (!hit.length) return;
        const keep = new Set(hit.map(r => r.id));
        hit.forEach(r => {
          if (!r.sub) return;
          const par = c.rows.find(x => !x.sub && x.pointId === r.parentId);
          if (par && !keep.has(par.id)) { keep.add(par.id); par.ctx = true; }
        });
        c.rows = c.rows.filter(r => keep.has(r.id));
        c.rows.forEach(r => { r.hidden = false; r.subCount = 0; }); // une recherche montre ses résultats tels quels : ni sous-point replié, ni bouton pour les déplier
        c.nMatch = hit.length; c.nPts = hit.length; c.hasPts = true; c.empty = false; c.expanded = !c.folded;
        cards.push(c);
      });
    });
    return cards.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (a.time < b.time ? 1 : a.time > b.time ? -1 : b.side - a.side || b.seanceId - a.seanceId)));
  }

  // --- Liens entre points : d'un même projet, et posés à la main ---
  // { list: [{ a, b, hand? }] (identifiants de ligne, a avant b dans le temps ; `hand` : lien posé à la main), set: Set de 'a|b' et 'b|a' }
  // `hand` : [{ from, to }] identifiants de POINTS (voir InstancesLinks.pairs) ; seuls comptent ceux dont les deux points sont affichés, dans les deux instances.
  function linkPairs(cards, hand) {
    const passages = {};
    let n = 0;
    cards.forEach(c => c.rows.forEach(r => (r.ctx ? [] : (r.projKeys || [])).forEach(pid => {
      (passages[pid] = passages[pid] || []).push({ rowId: r.id, side: c.side, key: c.date + ' ' + c.time, n: n++ });
    })));
    const list = [], set = new Set();
    Object.keys(passages).forEach(pid => {
      const l = passages[pid].slice().sort((x, y) => (x.key < y.key ? -1 : x.key > y.key ? 1 : x.n - y.n));
      for (let i = 0; i + 1 < l.length; i++) {
        if (l[i].side === l[i + 1].side || l[i].rowId === l[i + 1].rowId) continue;
        const k = l[i].rowId + '|' + l[i + 1].rowId;
        if (set.has(k)) continue;
        set.add(k); set.add(l[i + 1].rowId + '|' + l[i].rowId);
        list.push({ a: l[i].rowId, b: l[i + 1].rowId });
      }
    });
    if (hand && hand.length) {
      const at = {};
      cards.forEach(c => c.rows.forEach(r => { if (!r.ctx) at[r.pointId] = { rowId: r.id, side: c.side, key: c.date + ' ' + c.time }; }));
      hand.forEach(h => {
        let x = at[h.from], y = at[h.to];
        if (!x || !y || x.side === y.side || x.rowId === y.rowId) return;
        if (x.key > y.key) { const t = x; x = y; y = t; } // a avant b dans le temps
        const found = list.find(l => (l.a === x.rowId && l.b === y.rowId) || (l.a === y.rowId && l.b === x.rowId));
        if (found) { found.hand = true; return; }
        set.add(x.rowId + '|' + y.rowId); set.add(y.rowId + '|' + x.rowId);
        list.push({ a: x.rowId, b: y.rowId, hand: true });
      });
    }
    return { list, set };
  }

  // --- Grille ---
  // Rend les cellules de la grille (ligne 1 = titres des colonnes, posée par la page ; les mois et les séances commencent à la ligne 2) :
  //   { t: 'month', row, label }                                    — intitulé du mois, sur toute la largeur
  //   { t: 'hdr' | 'pt' | 'none' | 'foot', side, row, card, r?, lns? } — en-tête de séance, point (r), « aucun point », pied ; `lns` : numéros des liens de la ligne (voir ci-dessous)
  //   { t: 'face', row, hand, ln }                                  — trait pointillé entre deux points qui tombent sur la même ligne (plein si `hand` : lien posé à la main)
  //   { t: 'end', pos: 'top' | 'bottom', side, row, cols, hand, ln } — extrémité d'un lien par la gouttière (trait vers la voie, puis montée ou descente)
  //   { t: 'lane', col, r1, r2, hand, ln }                          — segment vertical de la voie, de la ligne r1 à la ligne r2 (exclue)
  // LIENS AU SURVOL (01/12/2026) : les deux colonnes ne sont plus alignées sur les liens (aucune ligne de décalage dans les cartes) ; chaque cellule de trait porte `ln`, le numéro du lien dans
  // `links` ; chaque ligne visible porte `lns`, les numéros des liens qu'elle représente : ceux de son point, ceux de ses sous-points repliés (accrochés au point), ceux de tous les points d'une
  // séance repliée (accrochés à son en-tête). La page cache les traits et les montre (avec les lignes liées en surbrillance) au survol d'une ligne qui a `lns`.
  // `routes` : un lien par entrée { a, b, kind: 'face' | 'lane', lane, hand, ln } (pour les tests) ; `o.hand` : les liens posés à la main (voir linkPairs) ; `o.liens === false` : aucun lien ;
  // `rowAt` : identifiant de ligne → { row, side } (un sous-point replié : la ligne de son point ; une séance repliée : sa ligne d'en-tête).
  function layout(cards, o) {
    const links = !o || o.liens !== false ? linkPairs(cards, o && o.hand) : { list: [], set: new Set() };
    const cells = [], rowAt = {}, anchor = {};
    const months = [];
    cards.forEach(c => {
      let g = months[months.length - 1];
      if (!g || g.ym !== c.ym) { g = { ym: c.ym, label: MONTHS_LONG[c.mo - 1] + ' ' + c.y, side: [[], []], now: false }; months.push(g); }
      g.side[c.side].push(c);
    });
    // Séances passées affichées : le premier mois qui compte une séance à venir est celui où la page s'ouvre (`now`)
    if (cards.some(c => c.past)) { const first = months.find(g => g.side[0].concat(g.side[1]).some(c => !c.past)); if (first) first.now = true; }
    // Suite de cellules d'une colonne : en-tête, points visibles (ou « aucun point »), pied, pour chaque séance
    const seq = list => {
      const out = [];
      list.forEach(c => {
        out.push({ t: 'hdr', card: c });
        if (c.expanded) c.rows.forEach(r => { if (!r.hidden) out.push({ t: 'pt', card: c, r }); });
        else if (c.empty) out.push({ t: 'none', card: c });
        out.push({ t: 'foot', card: c });
      });
      return out;
    };
    let R = 2;
    months.forEach(g => {
      cells.push({ t: 'month', row: R, label: g.label, now: g.now });
      R += 1;
      const seqs = [seq(g.side[0]), seq(g.side[1])], n = Math.max(seqs[0].length, seqs[1].length);
      for (let k = 0; k < n; k++) {
        [0, 1].forEach(side => {
          const it = seqs[side][k];
          if (!it) return;
          const row = R + k;
          if (it.t === 'hdr' && !it.card.expanded) it.card.rows.forEach(x => { rowAt[x.id] = { row, side }; anchor[x.id] = 'h:' + it.card.key; });
          else if (it.t === 'pt') { rowAt[it.r.id] = { row, side }; anchor[it.r.id] = it.r.id; }
          cells.push({ t: it.t, side, row, card: it.card, r: it.r });
        });
      }
      R += n;
    });
    // Un sous-point replié se lit sur la ligne de son point
    cards.forEach(c => { if (c.expanded) c.rows.forEach(r => {
      if (!r.hidden) return;
      const par = c.rows.find(x => !x.sub && x.pointId === r.parentId);
      if (par && rowAt[par.id]) { rowAt[r.id] = rowAt[par.id]; anchor[r.id] = par.id; }
    }); });
    // Traits : en face (même ligne) ou par une voie de la gouttière
    const routes = [], lns = {};
    const found = links.list.map((l, ln) => ({ l, ln, a: rowAt[l.a], b: rowAt[l.b] })).filter(x => x.a && x.b)
      .map(x => ({ l: x.l, ln: x.ln, top: x.a.row <= x.b.row ? x.a : x.b, bottom: x.a.row <= x.b.row ? x.b : x.a }))
      .sort((x, y) => x.top.row - y.top.row);
    const laneEnd = [];
    for (let k = 0; k <= LANES; k++) laneEnd.push(0);
    found.forEach(x => {
      const { top, bottom, ln } = x;
      const hand = !!x.l.hand;
      [x.l.a, x.l.b].forEach(id => { const at = anchor[id]; if (at) { const list = lns[at] = lns[at] || []; if (list.indexOf(ln) < 0) list.push(ln); } });
      if (top.row === bottom.row) { cells.push({ t: 'face', row: top.row, hand, ln }); routes.push({ a: x.l.a, b: x.l.b, kind: 'face', lane: 0, hand, ln }); return; }
      let lane = 1;
      while (lane < LANES && laneEnd[lane] >= top.row) lane += 1;
      laneEnd[lane] = bottom.row;
      const span = side => (side === 0 ? GUTTER_FROM + ' / ' + (GUTTER_FROM + lane) : (GUTTER_FROM + lane) + ' / ' + GUTTER_TO);
      cells.push({ t: 'end', pos: 'top', side: top.side, row: top.row, cols: span(top.side), hand, ln });
      cells.push({ t: 'end', pos: 'bottom', side: bottom.side, row: bottom.row, cols: span(bottom.side), hand, ln });
      if (bottom.row - top.row > 1) cells.push({ t: 'lane', col: GUTTER_FROM + lane, r1: top.row + 1, r2: bottom.row, hand, ln });
      routes.push({ a: x.l.a, b: x.l.b, kind: 'lane', lane, hand, ln });
    });
    cells.forEach(c => { if (c.t === 'pt') c.lns = lns[c.r.id] || []; else if (c.t === 'hdr' && !c.card.expanded) c.lns = lns['h:' + c.card.key] || []; });
    return { cells, rowAt, routes, links: links.list, lns, rows: R - 2 };
  }

  const api = { HORIZONS, DENSITIES, TRIS, LANES, MAX_QUERY, PREFS_VERSION, COLS, defaults, parse, serialize, isSearch, effectiveTri, orderRows, addMonths, dowOf, cardOf, buildCards, searchCards, linkPairs, layout };
  global.InstancesRecap = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
