/** Liens posés à la main entre deux points d'ordre du jour (page Instances, demande d'Antoine du 01/12/2026, maquette validée le même jour).
 * https://claude.ai/artifact/4hDyCs1XR2nUAZFXSuExvF
 *
 * « Les projets ne suffisent pas » pour retrouver, d'une instance à l'autre, la suite d'un point : un bouton « Lier à un autre point » (sur la ligne du point, dans l'ordre du
 * jour d'une séance) propose des points à relier, d'après les séances PROCHES en date et le NOM du point. Pas d'autocomplétion libre.
 *
 * MODÈLE (une seule colonne, créée par le widget : Instance_Points.Lie_a, référence vers Instance_Points affichant le titre) :
 *   - `Lie_a` = « ce point FAIT SUITE à celui-là » ; il est écrit sur le point le plus RÉCENT des deux (le sens se déduit de la date, puis de l'heure de la séance, puis de son
 *     identifiant) ; l'inverse (« repris dans ») se retrouve en cherchant les points qui pointent vers celui-ci : aucune colonne de plus, rien à tenir à jour des deux côtés ;
 *   - un point fait suite à UN SEUL point (poser un autre lien remplace le précédent) ; plusieurs points peuvent faire suite au même ;
 *   - points et sous-points sont tous deux concernés ; une référence qui ne mène nulle part (point supprimé) est ignorée.
 *
 * SUGGESTIONS : on regarde les 3 séances les plus proches en date de chaque instance proposée (hors la séance du point). Un point candidat marque
 *   dix points par mot de titre commun (sans accents ni casse, sans les mots courants ni ceux de tous les ordres du jour : « approbation du compte rendu »…),
 *   huit points par projet commun, et un petit bonus de proximité (3, 2, 1, 0 selon le rang de sa séance) ; les 3 meilleurs, s'ils ont au moins un mot ou un projet
 *   commun, sont les suggestions. Les « séances proches » listent tous les points de ces séances ; la recherche parcourt toutes les séances des instances proposées.
 *
 * Logique pure, sans DOM ni Grist (le rendu et les clics sont dans page-instances.js) ; le modèle est celui de instances-data.js (`buildModel`).
 */
(function (global) {
  'use strict';
  const L = global.InstancesLogic || (typeof require === 'function' ? require('./instances-logic.js') : null);

  const NEAR = 3;          // séances proches par instance proposée
  const MAX_SUGGESTIONS = 3;
  const MAX_RESULTS = 10;  // résultats de la recherche
  const NO_DATE = 99999;   // « distance » d'une séance sans date
  const PORTEES = ['other', 'all'];
  // Mots écartés de la comparaison des titres : mots courants et intitulés de presque tous les ordres du jour.
  const STOP = new Set(['des', 'les', 'une', 'aux', 'pour', 'sur', 'dans', 'par', 'avec', 'sans', 'est', 'qui', 'que', 'son', 'ses', 'point', 'points', 'approbation', 'compte', 'rendu', 'divers', 'questions']);
  const DOWS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];

  // --- Texte : sans casse ni accents (œ → oe, æ → ae), mots de lettres et de chiffres ---
  const deaccent = s => String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/œ/g, 'oe').replace(/æ/g, 'ae');
  const words = s => deaccent(s).split(/[^a-z0-9]+/).filter(Boolean);
  const norm = s => words(s).join(' ');
  const stem = w => w.replace(/(s|x)$/, '');
  const unique = list => list.filter((w, i) => list.indexOf(w) === i);
  // Mots qui comptent dans un titre : plus de 2 lettres, hors mots courants, au singulier (« dépenses » = « dépense »).
  const tokens = s => unique(words(s).filter(w => w.length > 2 && !STOP.has(w)).map(stem));

  // --- Dates ---
  const dayMs = iso => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
  const dayDiff = (a, b) => (a && b ? Math.round((dayMs(a) - dayMs(b)) / 86400000) : NO_DATE);
  const dateShort = iso => (iso ? DOWS[new Date(dayMs(iso)).getUTCDay()] + ' ' + Number(iso.slice(8, 10)) + '/' + iso.slice(5, 7) : 'sans date');
  const seanceKey = se => (se.date || '') + ' ' + (se.heure || '');
  // Vrai si la séance `a` est avant la séance `b` (date, puis heure, puis identifiant).
  const seanceBefore = (a, b) => { const x = seanceKey(a), y = seanceKey(b); return x !== y ? x < y : a.id < b.id; };

  // --- Index du modèle (reconstruit avec le modèle : un nouveau modèle = un nouvel index) ---
  const cache = typeof WeakMap === 'function' ? new WeakMap() : null;
  // { byId: { idPoint: { id, p, se, inst, sub, parentId } }, follow: { idPoint: [id des points qui lui font suite] }, short: { idInstance: libellé court } }
  function index(m) {
    const hit = cache && m && typeof m === 'object' ? cache.get(m) : null;
    if (hit) return hit;
    const byId = {}, follow = {}, short = {};
    const insts = (m && m.instances) || [];
    const first = {};
    insts.forEach(inst => { const w = String(inst.nom || '').trim().split(/[\s\-–—]+/)[0] || ''; first[w] = (first[w] || 0) + 1; });
    insts.forEach(inst => {
      const w = String(inst.nom || '').trim().split(/[\s\-–—]+/)[0] || '';
      short[inst.id] = first[w] === 1 ? w : String(inst.nom || '').trim(); // deux instances qui commencent par le même mot : leur nom entier
      (inst.seances || []).forEach(se => (se.points || []).forEach(p => {
        byId[p.id] = { id: p.id, p, se, inst, sub: false, parentId: 0 };
        (p.subs || []).forEach(s => { byId[s.id] = { id: s.id, p: s, se, inst, sub: true, parentId: p.id }; });
      }));
    });
    Object.keys(byId).forEach(k => {
      const e = byId[k], a = e.p.lieA;
      if (a && a !== e.id && byId[a]) (follow[a] = follow[a] || []).push(e.id);
    });
    Object.keys(follow).forEach(k => follow[k].sort((x, y) => (seanceBefore(byId[x].se, byId[y].se) ? -1 : seanceBefore(byId[y].se, byId[x].se) ? 1 : x - y)));
    const ix = { byId, follow, short };
    if (cache && m && typeof m === 'object') cache.set(m, ix);
    return ix;
  }
  const entryOf = (m, id) => index(m).byId[id] || null;
  // « CTO n°13 » : libellé court d'une séance (« CTO du mar. 8/12 » sans numéro).
  function label(m, e) {
    const sh = index(m).short[e.inst.id] || e.inst.nom || '';
    return e.se.num ? sh + ' n°' + e.se.num : sh + ' du ' + dateShort(e.se.date);
  }
  // « Comité innovation n°22 » : nom entier de l'instance.
  const seanceName = (inst, se) => (inst.nom || '') + (se.num ? ' n°' + se.num : ' du ' + dateShort(se.date));
  const titleOf = e => String(e.p.titre || '').trim() || '(sans titre)';

  // --- Liens existants ---
  // Les liens d'un point : « fait suite à » (au plus un) puis « repris dans » (autant que de points qui lui font suite). Chaque lien dit quel point le porte (`owner`,
  // le plus récent : c'est lui dont on remet `Lie_a` à zéro pour retirer le lien).
  function chips(m, id) {
    const ix = index(m), e = ix.byId[id];
    if (!e) return [];
    const make = (dir, o) => ({
      dir, id: o.id, seanceId: o.se.id, instId: o.inst.id, owner: dir === 'prev' ? e.id : o.id, parentId: o.parentId,
      short: label(m, o), text: (dir === 'prev' ? '← ' : '→ ') + label(m, o), title: titleOf(o),
      tip: (dir === 'prev' ? 'Fait suite à « ' : 'Repris dans « ') + titleOf(o) + ' » · ' + seanceName(o.inst, o.se) + ' · ' + dateShort(o.se.date) + ' — ouvrir la séance'
    });
    const out = [];
    if (e.p.lieA && e.p.lieA !== id && ix.byId[e.p.lieA]) out.push(make('prev', ix.byId[e.p.lieA]));
    (ix.follow[id] || []).forEach(fid => out.push(make('next', ix.byId[fid])));
    return out;
  }
  // Tous les liens du modèle : [{ from: point plus ancien, to: point plus récent (qui porte Lie_a) }] — ceux dont les deux points existent.
  function pairs(m) {
    const ix = index(m), out = [];
    Object.keys(ix.byId).forEach(k => { const e = ix.byId[k], a = e.p.lieA; if (a && a !== e.id && ix.byId[a]) out.push({ from: a, to: e.id }); });
    return out;
  }
  // Points (hors ceux de `ids`) qui font suite à l'un des points `ids` : leur Lie_a est à remettre à zéro quand ces points sont supprimés.
  function followersOf(m, ids) {
    const ix = index(m), out = [];
    (ids || []).forEach(id => (ix.follow[id] || []).forEach(f => { if (ids.indexOf(f) < 0 && out.indexOf(f) < 0) out.push(f); }));
    return out;
  }
  const isLinked = (m, aId, bId) => { const ix = index(m), a = ix.byId[aId], b = ix.byId[bId]; return !!(a && b && (a.p.lieA === bId || b.p.lieA === aId)); };

  // --- Poser ou retirer un lien : un clic sur un point candidat bascule ---
  // Renvoie null (même point, même séance, point inconnu) ou { action: 'link' | 'replace' | 'unlink', owner, lieA, before, earlier, later, cand } :
  // `owner` = le point à écrire (le plus récent), `lieA` = la valeur à y écrire (0 pour délier), `before` = ce qu'il contenait (pour annuler).
  function toggle(m, srcId, candId) {
    const ix = index(m), a = ix.byId[srcId], b = ix.byId[candId];
    if (!a || !b || a.id === b.id || a.se.id === b.se.id) return null;
    const aFirst = seanceBefore(a.se, b.se), earlier = aFirst ? a : b, later = aFirst ? b : a, before = later.p.lieA || 0;
    const base = { owner: later.id, before, earlier, later, cand: b };
    if (before === earlier.id) return Object.assign(base, { action: 'unlink', lieA: 0 });
    return Object.assign(base, { action: before ? 'replace' : 'link', lieA: earlier.id });
  }

  // --- Instances proposées ---
  // `portee` : 'other' (les autres instances) ou 'all' ; sans autre instance, « toutes » (la seule qui reste est celle du point).
  function scope(m, src, portee) {
    const insts = (m && m.instances) || [], others = insts.filter(i => i.id !== src.inst.id);
    const hasOther = others.length > 0, eff = portee === 'all' || !hasOther ? 'all' : 'other';
    return { scope: eff, hasOther, instances: eff === 'all' ? insts : others, otherLabel: others.length === 1 ? others[0].nom : 'Autres instances' };
  }
  const cleanPortee = v => (PORTEES.indexOf(v) >= 0 ? v : 'other');
  // Les 3 séances les plus proches en date de chaque instance proposée (hors la séance du point), de la plus proche à la plus lointaine (à distance égale, la plus ancienne).
  function near(m, src, portee) {
    const list = [];
    scope(m, src, portee).instances.forEach(inst => {
      (inst.seances || []).filter(se => se.date && se.id !== src.se.id)
        .map(se => ({ se, inst, dist: Math.abs(dayDiff(se.date, src.se.date)) }))
        .sort((x, y) => x.dist - y.dist || (seanceBefore(x.se, y.se) ? -1 : 1)).slice(0, NEAR).forEach(o => list.push(o));
    });
    return list.sort((x, y) => x.dist - y.dist || (seanceBefore(x.se, y.se) ? -1 : 1)).map((o, i) => Object.assign(o, { rank: i }));
  }
  // Entrées (points et sous-points, dans l'ordre de l'ordre du jour) d'une séance.
  function entriesOf(m, se) { const ix = index(m); return L.allPoints(se).map(p => ix.byId[p.id]).filter(Boolean); }

  // Texte où la recherche cherche : titre du point, projets (acronyme, titre, type).
  function hayOf(m, e) {
    const pr = (m && m.projectsById) || {};
    return norm([e.p.titre].concat((e.p.projets || []).map(id => { const x = pr[id] || {}; return [x.acro, x.titre, x.typeText].join(' '); })).join(' '));
  }
  const projLabels = (m, e) => (e.p.projets || []).map(id => { const x = ((m && m.projectsById) || {})[id]; return x ? x.acro : '?'; });

  // --- Suggestions : mots communs du titre et projets communs ---
  function suggestions(m, src, portee) {
    const nearList = near(m, src, portee), srcTk = tokens(src.p.titre), srcProj = src.p.projets || [];
    const out = [];
    nearList.forEach(o => entriesOf(m, o.se).forEach(c => {
      const tk = tokens(c.p.titre), common = srcTk.filter(w => tk.indexOf(w) >= 0), sameProj = srcProj.filter(id => (c.p.projets || []).indexOf(id) >= 0);
      if (!common.length && !sameProj.length) return;
      out.push({ e: c, common, sameProj: sameProj.map(id => (((m && m.projectsById) || {})[id] || { acro: '?' }).acro), dist: o.dist, score: common.length * 10 + sameProj.length * 8 + Math.max(0, NEAR - o.rank) });
    }));
    return out.sort((x, y) => y.score - x.score || x.dist - y.dist || x.e.id - y.e.id).slice(0, MAX_SUGGESTIONS);
  }
  // Les séances proches avec tous leurs points, de la plus ancienne à la plus récente.
  function groups(m, src, portee, today) {
    return near(m, src, portee).sort((x, y) => (seanceBefore(x.se, y.se) ? -1 : 1)).map(o => {
      const rows = entriesOf(m, o.se);
      return { seanceId: o.se.id, instId: o.inst.id, name: seanceName(o.inst, o.se), meta: dateShort(o.se.date) + ' · ' + (today ? (o.se.date < today ? 'passée' : 'à venir') : '') + (today ? ' · ' : '') + rows.length + ' point' + (rows.length > 1 ? 's' : ''), rows };
    });
  }
  // Recherche : tous les mots (sans casse ni accents, dans le désordre) dans le titre ou les projets du point, parmi les séances des instances proposées ; les plus proches en date d'abord.
  function search(m, src, portee, query) {
    const q = words(query);
    if (!q.length) return { entries: [], words: [], total: 0 };
    const all = [];
    scope(m, src, portee).instances.forEach(inst => (inst.seances || []).forEach(se => {
      if (!se.date || se.id === src.se.id) return;
      const dist = Math.abs(dayDiff(se.date, src.se.date));
      entriesOf(m, se).forEach(e => { const hay = hayOf(m, e); if (q.every(w => hay.indexOf(w) >= 0)) all.push({ e, dist }); });
    }));
    all.sort((x, y) => x.dist - y.dist || (seanceBefore(x.e.se, y.e.se) ? -1 : seanceBefore(y.e.se, x.e.se) ? 1 : 0) || x.e.id - y.e.id);
    return { entries: all.slice(0, MAX_RESULTS).map(o => o.e), words: q, total: all.length };
  }

  // Un titre découpé en morceaux (mot ou séparateur) ; `hit(mot sans accents ni casse)` désigne les mots à mettre en évidence.
  function highlight(title, hit) {
    return String(title == null ? '' : title).split(/([A-Za-zÀ-ÿŒœ0-9]+)/).filter(t => t !== '').map(t => ({ t, hit: /[A-Za-zÀ-ÿŒœ0-9]/.test(t) && !!hit(deaccent(t)) }));
  }
  // Mises en évidence usuelles : mots de titre communs (déjà au singulier, voir `tokens`), mots d'une recherche (début de mot).
  const hitTokens = list => w => list.indexOf(stem(w)) >= 0 && tokens(w).length > 0;
  const hitQuery = list => w => list.some(q => w.indexOf(q) === 0);

  const api = {
    NEAR, MAX_SUGGESTIONS, MAX_RESULTS, STOP, PORTEES,
    deaccent, words, norm, stem, tokens, dayDiff, dateShort, seanceBefore,
    index, entryOf, label, seanceName, titleOf, chips, pairs, followersOf, isLinked, toggle,
    scope, cleanPortee, near, entriesOf, hayOf, projLabels, suggestions, groups, search, highlight, hitTokens, hitQuery
  };
  global.InstancesLinks = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
