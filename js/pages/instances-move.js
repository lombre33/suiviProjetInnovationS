/** Déplacer un point d'ordre du jour vers une autre séance (page Instances, demande d'Antoine du 01/12/2026) :
 * « Une fois que j'ai mis un sujet dans une instance, un bouton pour finalement le déplacer sur une autre instance. »
 *
 * Un point part AVEC ses sous-points, ses notes, ses projets, ses présentateurs, son dossier et ses liens ; il se place en dernier de l'ordre du jour de la séance choisie
 * (autre instance, ou autre date de la même). Un sous-point ne se déplace pas seul : il suit son point.
 *
 * Ce que le déplacement change à part la séance (`Instance_Points.Seance`) et le rang (`Ordre`) :
 *   - les INVITÉS DU POINT (`Instance_Points.Invites`) sont des lignes de `Instance_Invites`, propres à une séance : chacun est retrouvé (même personne) dans la séance d'arrivée, ou
 *     créé comme invité « ajouté sur un point » s'il n'y est pas ; ceux « ajoutés sur un point » de la séance de départ que plus aucun point ne retient (jamais écrits ni passés) en sont retirés ;
 *   - les LIENS posés à la main (`Instance_Points.Lie_a`, voir instances-links.js) : `Lie_a` est écrit sur le point le plus récent. Si le déplacement met les deux points dans la même séance,
 *     le lien est retiré ; s'il inverse leur ordre dans le temps, il est réécrit sur l'autre point (ou retiré si celui-ci fait déjà suite à un autre point : un seul précédent par point).
 *
 * Logique pure, sans DOM ni Grist : le modèle est celui de instances-data.js (`buildModel`) ; le rendu, les écritures et l'annulation sont dans page-instances.js.
 */
(function (global) {
  'use strict';
  const IL = global.InstancesLinks || (typeof require === 'function' ? require('./instances-links.js') : null);

  const MONTHS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
  const DOWS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  const dateWords = iso => {
    if (!iso) return ['sans', 'date'];
    const d = new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))));
    const dd = iso.slice(8, 10), mm = iso.slice(5, 7);
    return [dd, String(Number(dd)), mm, String(Number(mm)), iso.slice(0, 4), MONTHS[Number(mm) - 1], DOWS[d.getUTCDay()]];
  };
  // Ce qu'on peut taper pour retrouver une séance : le nom de l'instance, le numéro, le jour, le mois (en lettres ou en chiffres), l'année, le jour de la semaine.
  const hayOf = (inst, se) => IL.words(inst.nom || '').concat(IL.words(se.num ? 'n ' + se.num + ' ' + se.num : ''), dateWords(se.date));
  const matches = (hay, qWords) => qWords.every(w => hay.some(h => h.indexOf(w) === 0));

  // Séances d'arrivée possibles, par instance : à venir (aujourd'hui compris, puis sans date), hors la séance du point ; `query` (mots tapés) les filtre. La séance du point reste exclue
  // même passée, et les séances passées ne sont jamais proposées (un point ne revient pas dans le passé).
  // Renvoie { groups: [{ inst, current (instance du point), rows: [{ se, inst, count, hay }] }], total, all (nombre de séances à venir avant filtre) }.
  function targets(m, src, today, query) {
    const q = IL.words(query || '');
    let all = 0, total = 0;
    const groups = [];
    ((m && m.instances) || []).forEach(inst => {
      const upcoming = (inst.seances || []).filter(se => se.id !== src.se.id && (!se.date || se.date >= today))
        .sort((a, b) => (a.date && b.date ? (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) : (a.date ? -1 : b.date ? 1 : 0)) || (a.heure < b.heure ? -1 : a.heure > b.heure ? 1 : 0) || a.id - b.id);
      all += upcoming.length;
      const rows = upcoming.map(se => ({ se, inst, count: (se.points || []).reduce((n, p) => n + 1 + (p.subs || []).length, 0), hay: hayOf(inst, se) })).filter(r => matches(r.hay, q));
      total += rows.length;
      if (rows.length) groups.push({ inst, current: inst.id === src.inst.id, rows });
    });
    groups.sort((a, b) => (b.current ? 1 : 0) - (a.current ? 1 : 0)); // l'instance du point d'abord (le tri est stable : les autres gardent l'ordre du modèle)
    return { groups, total, all };
  }

  // Le plan d'un déplacement : tout ce qu'il faut écrire (voir l'en-tête). `null` si le point est inconnu, est un sous-point, ou si la séance visée est la sienne / inconnue.
  // {
  //   moved: [point, ...sous-points], ids, from: séance de départ, fromInst, to: séance d'arrivée, toInst,
  //   ordre: rang du point dans la séance d'arrivée,
  //   guestMap: { idInvitéDépart: idInvitéArrivée | { create: n° dans `create` } | null (invité introuvable : retiré du point) },
  //   create: [{ personId }]  (invités à créer dans la séance d'arrivée, « ajouté sur un point »),
  //   orphans: [invité de départ à retirer de la liste],
  //   links: { ops: [{ id, lieA, before }], dropped, flipped }
  // }
  function plan(m, pointId, toSeanceId) {
    const ix = IL.index(m), e = ix.byId[pointId];
    if (!e || e.sub) return null;
    const toSe = m.seanceById ? m.seanceById[toSeanceId] : null;
    if (!toSe || toSe.id === e.se.id) return null;
    const toInst = (m.instById && m.instById[toSe.instId]) || null;
    const moved = [e.p].concat(e.p.subs || []), ids = moved.map(p => p.id), movedSet = new Set(ids);
    const ordre = (toSe.points || []).reduce((n, p) => Math.max(n, Number(p.ordre) || 0), 0) + 1;

    // Invités du point
    const fromGuests = e.se.guests || [], toGuests = toSe.guests || [];
    const guestMap = {}, create = [], createdFor = {};
    moved.forEach(p => (p.invites || []).forEach(gid => {
      if (gid in guestMap) return;
      const g = fromGuests.find(x => x.id === gid);
      if (!g) { guestMap[gid] = null; return; }
      const t = toGuests.find(x => x.personneId === g.personneId);
      if (t) { guestMap[gid] = t.id; return; }
      if (!(g.personneId in createdFor)) { createdFor[g.personneId] = create.length; create.push({ personId: g.personneId }); }
      guestMap[gid] = { create: createdFor[g.personneId] };
    }));
    const stillUsed = new Set();
    (e.se.points || []).forEach(p => [p].concat(p.subs || []).forEach(q => { if (!movedSet.has(q.id)) (q.invites || []).forEach(g => stillUsed.add(g)); }));
    const orphans = fromGuests.filter(g => (String(g.id) in guestMap) && guestMap[g.id] !== null && g.origine === 'point' && !g.ecritLe && !g.passageLe && !stillUsed.has(g.id));

    // Liens posés à la main
    const seOf = id => (movedSet.has(id) ? toSe : ix.byId[id].se);
    const next = {}; // id -> nouvelle valeur de Lie_a
    const cur = id => (id in next ? next[id] : (ix.byId[id].p.lieA || 0));
    let dropped = 0, flipped = 0;
    IL.pairs(m).forEach(pr => {
      const older = pr.from, owner = pr.to;
      if (!movedSet.has(older) && !movedSet.has(owner)) return;
      if (cur(owner) !== older) return;
      const sa = seOf(older), sb = seOf(owner);
      if (sa.id === sb.id) { next[owner] = 0; dropped++; return; }
      if (IL.seanceBefore(sa, sb)) return; // le plus récent porte toujours le lien
      if (cur(older)) { next[owner] = 0; dropped++; return; } // il fait déjà suite à un autre point : un seul précédent
      next[owner] = 0; next[older] = owner; flipped++;
    });
    const ops = Object.keys(next).map(k => ({ id: Number(k), lieA: next[k], before: ix.byId[k].p.lieA || 0 })).filter(o => o.lieA !== o.before);

    return { moved, ids, from: e.se, fromInst: e.inst, to: toSe, toInst, ordre, guestMap, create, orphans, links: { ops, dropped, flipped } };
  }

  global.InstancesMove = { targets, plan, hayOf, matches };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.InstancesMove;
})(typeof window !== 'undefined' ? window : globalThis);
