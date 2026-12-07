/* Type d'une ligne OPE (RH / Projet / Reversement) : l'icône qui se lit à côté du N° OPE, partout où il s'affiche.
 *
 * Demande d'Antoine (07/12/2026, point 6.2) : « il faut qu'on tag les OPE RH / projet / reversement et que ça apparaisse plus clairement, peut-être avec une icône à côté
 * de leur nom ». La colonne existe déjà : `Lignes_OPE.Type_ligne_OPE` (Choice Reversement / RH / Projet, créée par le widget au premier enregistrement qui en a besoin,
 * voir CoreOpes.lineTypeColumn ; saisie dans la fiche de la ligne OPE ; lue par l'import UB Invest). Ce module ne fait qu'AFFICHER ce type :
 *  - une OPE sans type n'a pas d'icône (rien à dire) ;
 *  - l'icône est un petit pictogramme gris (RH = personne, Projet = boîte, Reversement = deux flèches), avec une bulle « RH : personnel… » au survol et un nom lisible
 *    pour les lecteurs d'écran ; la couleur n'est jamais seule (c'est la forme qui parle) ;
 *  - sans lien avec Grist : le type se retrouve par l'identifiant de la ligne OPE, ou à défaut par son N° OPE, dans la table `Lignes_OPE` déjà chargée (CoreState).
 *
 * Un seul endroit décide du style : `setStyle('letters')` remplace les pictogrammes par de petites étiquettes (RH, PRJ, REV), sans rien changer ailleurs.
 */
(function (global) {
  'use strict';

  const TYPES = Object.freeze(['RH', 'Projet', 'Reversement']);
  // Tracés de 24 px (jeu d'icônes Lucide, licence ISC) : une seule forme par type.
  const META = Object.freeze({
    RH: { name: 'RH', tip: 'personnel (postes, salaires)', letters: 'RH', path: 'M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2 M8 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0' },
    Projet: { name: 'Projet', tip: 'dépenses du projet', letters: 'PRJ', path: 'M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z M3.3 7l8.7 5 8.7-5 M12 22V12' },
    Reversement: { name: 'Reversement', tip: 'reversée à un partenaire', letters: 'REV', path: 'M16 3l4 4-4 4 M20 7H4 M8 21l-4-4 4-4 M4 17h16' }
  });

  let style = 'icon';
  const text = value => (value == null ? '' : String(value));
  const esc = value => text(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

  // Valeur d'une cellule Type_ligne_OPE → l'un des trois types, ou '' (vide, ou valeur ajoutée à la main dans Grist et que le widget ne connaît pas).
  function normalize(value) {
    const key = text(value).trim().toLowerCase();
    return TYPES.find(type => type.toLowerCase() === key) || '';
  }
  const typeOf = ligne => (ligne ? normalize(ligne.Type_ligne_OPE) : '');

  // Index de la table Lignes_OPE chargée (par identifiant et par N° OPE), refait quand la table change (setTable pose un nouveau tableau).
  let indexed = null, byId = new Map(), byCode = new Map();
  function index() {
    const table = (global.CoreState && typeof global.CoreState.getTable === 'function' && global.CoreState.getTable('Lignes_OPE')) || [];
    if (indexed === table && indexed.length === byId.size) return;
    indexed = table; byId = new Map(); byCode = new Map();
    table.forEach(ligne => {
      byId.set(Number(ligne.id), ligne);
      const code = text(ligne.N_OPE).trim();
      // Plusieurs lignes au même N° OPE : la première qui a un type l'emporte.
      if (code && (!byCode.has(code) || (!typeOf(byCode.get(code)) && typeOf(ligne)))) byCode.set(code, ligne);
    });
  }
  // Le type d'une ligne OPE désignée par `ref` : une ligne de Lignes_OPE, un identifiant, un numéro, ou { id, code } (l'identifiant d'abord).
  function typeFor(ref) {
    if (ref == null || ref === '') return '';
    if (typeof ref === 'object') {
      if (Object.prototype.hasOwnProperty.call(ref, 'Type_ligne_OPE')) return typeOf(ref);
      const own = text(ref.type) ? normalize(ref.type) : '';
      if (own) return own;
      index();
      const found = ref.id != null ? byId.get(Number(ref.id)) : null;
      if (found) return typeOf(found);
      return ref.code ? typeOf(byCode.get(text(ref.code).trim())) : '';
    }
    index();
    if (typeof ref === 'number') return typeOf(byId.get(ref));
    return typeOf(byCode.get(text(ref).trim()));
  }

  const svg = path => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"></path></svg>`;
  // L'icône d'un type (HTML), '' quand il n'y en a pas. `type` peut être la valeur brute de la colonne.
  function icon(type) {
    const t = normalize(type);
    if (!t) return '';
    const meta = META[t], letters = style === 'letters';
    return `<span class="ope-ty${letters ? ' ope-ty-letters' : ''}" data-ope-type="${t}" role="img" aria-label="OPE ${esc(meta.name)}" title="${esc(`${meta.name} : ${meta.tip}`)}">${letters ? esc(meta.letters) : svg(meta.path)}</span>`;
  }
  // L'icône d'une ligne OPE (voir typeFor pour ce que `ref` peut être).
  const iconFor = ref => icon(typeFor(ref));

  function setStyle(value) { style = value === 'letters' ? 'letters' : 'icon'; }

  global.OpeType = { TYPES, META, normalize, typeOf, typeFor, icon, iconFor, setStyle, style: () => style };
}(window));
