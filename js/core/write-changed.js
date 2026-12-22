/* Écrire SEULEMENT ce qui change (règle d'Antoine, 22/12/2026 : « les fiches Personne et Poste réécrivent tout à chaque enregistrement : à limiter à ce qui
   change… sur l'ensemble des modales et des actions »).

   Pourquoi : une colonne réécrite avec sa propre valeur n'est pas « sans effet ». Elle prend un nouvel horodatage de modification, elle efface un changement fait
   entre-temps par une autre personne ou une autre synchronisation (Sync+ recopie la ligne ENTIÈRE la plus récente), et elle remplit la pile Ctrl+Z de pas qui ne
   changent rien. Une fiche enregistrée sans rien toucher n'écrit donc rien.

   Un seul endroit sait comparer (`same`) : une référence vaut son identifiant (objet `{ id }`, nombre ou texte), vide = `null` = `''` = `[]` = `['L']`, et `0` est
   vide pour une référence. Chaque fiche dit d'où elle part (`before` : ce qu'elle a affiché à l'ouverture, jamais ce que Grist porte maintenant : celui qui n'a
   rien touché ne réécrit rien). `tests/suite-ecrit-le-modifie-partout.js` le vérifie fiche par fiche. */
(function (global) {
  'use strict';

  const isBlank = value => value == null || value === '';
  const idOf = value => (value && typeof value === 'object' && !Array.isArray(value) && 'id' in value ? value.id : value);

  // Forme comparable d'une valeur de cellule.
  function canon(value, isRef) {
    const v = idOf(value);
    if (Array.isArray(v)) {
      const items = (v[0] === 'L' ? v.slice(1) : v).map(item => canon(item, isRef));
      return items.length ? JSON.stringify(items) : '';
    }
    if (isRef && (v === 0 || v === '0')) return '';
    if (isBlank(v)) return '';
    return typeof v === 'object' ? JSON.stringify(v) : String(v);
  }

  const same = (a, b, options) => canon(a, !!(options && options.ref)) === canon(b, !!(options && options.ref));

  // Les colonnes de `wanted` dont la valeur diffère de `before`. Une colonne absente de `before` se compare au vide : vide sur vide n'est pas un changement
  // (et n'envoie pas une colonne que la table n'a peut-être pas). `options.refs` : colonnes qui sont des références (0 = vide).
  function changedFields(before, wanted, options) {
    const refs = new Set((options && options.refs) || []);
    const base = before || {};
    const out = {};
    Object.keys(wanted || {}).forEach(column => {
      if (!same(base[column], wanted[column], { ref: refs.has(column) })) out[column] = wanted[column];
    });
    return out;
  }

  // Écrit une ligne : seules les colonnes changées partent, en UNE action ; rien de changé = aucun appel à Grist.
  // Rend `{ applied, changed, result }` (`applied` false : rien n'a été écrit parce que rien n'a changé).
  async function updateRow(table, id, wanted, options) {
    const opts = options || {};
    const changed = changedFields(opts.before, wanted, opts);
    if (!Object.keys(changed).length) return { applied: false, changed, result: null };
    const api = global.CoreGrist && global.CoreGrist.gristInstance;
    if (!api) throw new Error('API Grist indisponible. Rechargez la page puis réessayez.');
    const action = ['UpdateRecord', table, Number(id), changed];
    const result = await (opts.undo ? api.docApi.applyUserActions([action], { undo: opts.undo }) : api.docApi.applyUserActions([action]));
    return { applied: true, changed, result };
  }

  global.CoreWrite = { same, changedFields, updateRow };
})(typeof window !== 'undefined' ? window : globalThis);
