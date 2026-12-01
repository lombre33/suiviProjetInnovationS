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
 *   - même mois : on met les deux points face à face (même ligne de la grille, au plus MAX_SHIFT lignes de décalage, la carte la plus
 *     courte est complétée de lignes vides) et un trait pointillé les joint ;
 *   - sinon : un trait pointillé à angle droit par l'une des LANES « voies » de la gouttière centrale ;
 *   - une séance repliée accroche tous ses liens à son en-tête.
 * LIENS POSÉS À LA MAIN (Antoine, 01/12/2026, option A de la maquette) : `Instance_Points.Lie_a` (voir instances-links.js) relie un point à celui dont il est la suite, souvent dans l'autre
 * instance, même sans projet commun. Ces liens s'AJOUTENT aux liens par projet (les deux se tracent) : même gabarit (face à face dans le même mois, sinon une voie de la
 * gouttière), mais en trait PLEIN bleu (`hand`) ; une paire déjà reliée par projet est tracée une seule fois, en plein. Un lien entre deux points de la MÊME instance n'a
 * pas de gouttière où passer : il n'est pas tracé, le point porte seulement son repère ⛓ (`links` sur chaque ligne) et son infobulle.
 * La grille est un seul CSS grid : colonne 1 = gauche, colonnes 2 à 6 = gouttière (5 × 10 px), colonne 7 = droite ; une ligne = un
 * point, un en-tête ou un pied de carte. Les traits sont des cellules de la grille (aucune mesure du DOM : indépendant des hauteurs de ligne).
 */
(function (global) {
  'use strict';
  const L = global.InstancesLogic || (typeof require === 'function' ? require('./instances-logic.js') : null);
  const IL = global.InstancesLinks || (typeof require === 'function' ? require('./instances-links.js') : null);

  const HORIZONS = [6, 12];
  const DENSITIES = ['detail', 'compact'];
  const MAX_SHIFT = 4;   // décalage maximal (en lignes) accepté pour mettre deux points reliés face à face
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
  const defaults = () => ({ actif: false, horizon: 6, dens: 'compact', passees: false, vides: true, liens: true, q: '' });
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
        o.liens = v.liens !== false;
        o.q = typeof v.q === 'string' ? v.q.slice(0, MAX_QUERY) : '';
      }
    } catch (err) { /* valeur illisible : réglages par défaut */ }
    return o;
  }
  const serialize = o => JSON.stringify({ v: PREFS_VERSION, actif: o.actif === true, horizon: o.horizon, dens: o.dens, passees: o.passees === true, vides: o.vides !== false, liens: o.liens !== false, q: String(o.q || '').slice(0, MAX_QUERY) });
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
  // `m` : le modèle de la page (instancesMain, projectsById, peopleById) ; o : { today, horizon, vides, folded, progress(inst, séance) }.
  // Une carte = une séance : rows = points ET sous-points, à plat, dans l'ordre de l'ordre du jour (heure de début calculée par
  // L.scheduleWithSubs, comme la page de la séance). side 0 = instance de gauche, 1 = instance de droite.
  function cardOf(m, inst, side, se, isNext, o) {
    const start = L.toMin(se.heure) || 0, key = inst.id + ':' + se.id;
    const sched = L.scheduleWithSubs(se.points, start);
    const y = Number(se.date.slice(0, 4)), mo = Number(se.date.slice(5, 7)), d = Number(se.date.slice(8, 10));
    const rows = sched.all.map((r, idx) => {
      const dur = Math.max(0, r.end - r.start), p = r.p;
      return {
        id: key + ':' + idx, pointId: p.id, parentId: r.sub ? r.parentId : 0, sub: !!r.sub, nature: p.nature, natureLabel: L.CHOICES.nature[p.nature] || '',
        title: String(p.titre || '').trim(), dur, durTxt: dur > 0 ? L.durTxt(dur) : '', start: L.hhmm(r.start), end: dur > 0 ? L.hhmm(r.end) : '',
        projKeys: (p.projets || []).slice(), ctx: false, links: IL ? IL.chips(m, p.id) : [],
        projs: (p.projets || []).map(id => { const pr = m.projectsById[id] || { acro: '?' }; return { id, acro: pr.acro, label: pr.label || pr.acro }; }),
        pres: (p.presentateurs || []).map(id => { const name = (m.peopleById[id] || { name: '?' }).name; return { id, name, ini: L.initials(name) }; }),
        grands: (p.grands || []).map(id => (m.grandsById || {})[id]).filter(Boolean) // grands programmes du point (01/12/2026) : cherchables, rappelés au survol de la ligne
      };
    });
    // Texte que la recherche parcourt, par point : titre, projets (acronyme, titre, type), présentateurs, nature
    rows.forEach((row, i) => {
      const p = sched.all[i].p;
      row.hay = L.normName([row.title].concat((p.projets || []).map(id => { const pr = m.projectsById[id] || {}; return [pr.acro, pr.titre, pr.typeText].join(' '); }), row.pres.map(x => x.name), row.grands.map(g => g.nom + ' ' + g.court), [row.natureLabel]).join(' '));
    });
    const sum = sched.top.reduce((t, r) => t + (r.end - r.start), 0), total = Number(inst.cfg.duree) || 0;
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
  //   { t: 'hdr' | 'pt' | 'none' | 'foot' | 'fill', side, row, card, r? } — en-tête de séance, point (r), « aucun point », pied, continuation (ligne de décalage)
  //   { t: 'face', row, hand }                                      — trait pointillé entre deux points face à face (plein si `hand` : lien posé à la main)
  //   { t: 'end', pos: 'top' | 'bottom', side, row, cols, hand }    — extrémité d'un lien par la gouttière (trait vers la voie, puis montée ou descente)
  //   { t: 'lane', col, r1, r2, hand }                              — segment vertical de la voie, de la ligne r1 à la ligne r2 (exclue)
  // `routes` : un lien par entrée { a, b, kind: 'face' | 'lane', lane, hand } (pour les tests) ; `o.hand` : les liens posés à la main (voir linkPairs) ; `rowAt` : identifiant de ligne → { row, side }.
  function layout(cards, o) {
    const links = !o || o.liens !== false ? linkPairs(cards, o && o.hand) : { list: [], set: new Set() };
    const cells = [], rowAt = {};
    const months = [];
    cards.forEach(c => {
      let g = months[months.length - 1];
      if (!g || g.ym !== c.ym) { g = { ym: c.ym, label: MONTHS_LONG[c.mo - 1] + ' ' + c.y, side: [[], []], now: false }; months.push(g); }
      g.side[c.side].push(c);
    });
    // Séances passées affichées : le premier mois qui compte une séance à venir est celui où la page s'ouvre (`now`)
    if (cards.some(c => c.past)) { const first = months.find(g => g.side[0].concat(g.side[1]).some(c => !c.past)); if (first) first.now = true; }
    // Suite de cellules d'une colonne : en-tête, points (ou « aucun point »), pied, pour chaque séance
    const seq = list => {
      const out = [];
      list.forEach(c => {
        out.push({ t: 'hdr', card: c });
        if (c.expanded) c.rows.forEach(r => out.push({ t: 'pt', card: c, r }));
        else if (c.empty) out.push({ t: 'none', card: c });
        out.push({ t: 'foot', card: c });
      });
      return out;
    };
    let R = 2;
    months.forEach(g => {
      cells.push({ t: 'month', row: R, label: g.label, now: g.now });
      R += 1;
      const seqs = [seq(g.side[0]), seq(g.side[1])];
      // Deux points reliés se font face (au plus MAX_SHIFT lignes de décalage) ; la colonne la plus courte est complétée de lignes vides.
      const rows = [], at = [0, 0];
      const put = (n0, n1) => {
        const n = Math.max(n0, n1);
        for (let k = 0; k < n; k++) rows.push([k < n0 ? seqs[0][at[0] + k] : null, k < n1 ? seqs[1][at[1] + k] : null]);
        at[0] += n0; at[1] += n1;
      };
      if (links.list.length) {
        for (let i = 0; i < seqs[0].length; i++) {
          if (seqs[0][i].t !== 'pt' || i < at[0]) continue;
          for (let j = at[1]; j < seqs[1].length; j++) {
            if (seqs[1][j].t === 'pt' && links.set.has(seqs[0][i].r.id + '|' + seqs[1][j].r.id)) {
              if (Math.abs((i - at[0]) - (j - at[1])) <= MAX_SHIFT) { put(i - at[0], j - at[1]); rows.push([seqs[0][at[0]], seqs[1][at[1]]]); at[0] += 1; at[1] += 1; }
              break;
            }
          }
        }
      }
      put(seqs[0].length - at[0], seqs[1].length - at[1]);
      const cur = [null, null]; // séance ouverte de chaque côté : sa carte se prolonge à travers les lignes de décalage
      rows.forEach((rw, i) => {
        const row = R + i;
        [0, 1].forEach(side => {
          const it = rw[side];
          if (!it) { if (cur[side]) cells.push({ t: 'fill', side, row, card: cur[side] }); return; }
          if (it.t === 'hdr') {
            cur[side] = it.card;
            if (!it.card.expanded) it.card.rows.forEach(x => { rowAt[x.id] = { row, side }; });
          } else if (it.t === 'pt') rowAt[it.r.id] = { row, side };
          else if (it.t === 'foot') cur[side] = null;
          cells.push({ t: it.t, side, row, card: it.card, r: it.r });
        });
      });
      R += rows.length;
    });
    // Traits : en face (même ligne) ou par une voie de la gouttière
    const routes = [];
    const found = links.list.map(l => ({ l, a: rowAt[l.a], b: rowAt[l.b] })).filter(x => x.a && x.b)
      .map(x => ({ l: x.l, top: x.a.row <= x.b.row ? x.a : x.b, bottom: x.a.row <= x.b.row ? x.b : x.a }))
      .sort((x, y) => x.top.row - y.top.row);
    const laneEnd = [];
    for (let k = 0; k <= LANES; k++) laneEnd.push(0);
    found.forEach(x => {
      const { top, bottom } = x;
      const hand = !!x.l.hand;
      if (top.row === bottom.row) { cells.push({ t: 'face', row: top.row, hand }); routes.push({ a: x.l.a, b: x.l.b, kind: 'face', lane: 0, hand }); return; }
      let lane = 1;
      while (lane < LANES && laneEnd[lane] >= top.row) lane += 1;
      laneEnd[lane] = bottom.row;
      const span = side => (side === 0 ? GUTTER_FROM + ' / ' + (GUTTER_FROM + lane) : (GUTTER_FROM + lane) + ' / ' + GUTTER_TO);
      cells.push({ t: 'end', pos: 'top', side: top.side, row: top.row, cols: span(top.side), hand });
      cells.push({ t: 'end', pos: 'bottom', side: bottom.side, row: bottom.row, cols: span(bottom.side), hand });
      if (bottom.row - top.row > 1) cells.push({ t: 'lane', col: GUTTER_FROM + lane, r1: top.row + 1, r2: bottom.row, hand });
      routes.push({ a: x.l.a, b: x.l.b, kind: 'lane', lane, hand });
    });
    return { cells, rowAt, routes, links: links.list, rows: R - 2 };
  }

  const api = { HORIZONS, DENSITIES, MAX_SHIFT, LANES, MAX_QUERY, PREFS_VERSION, COLS, defaults, parse, serialize, isSearch, addMonths, dowOf, cardOf, buildCards, searchCards, linkPairs, layout };
  global.InstancesRecap = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
