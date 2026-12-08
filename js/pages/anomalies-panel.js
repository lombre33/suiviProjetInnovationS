/**
 * Panneau « Anomalies » du contrôle de gestion (08/12/2026, variante A choisie par Antoine) : UN bouton dans la barre existante, un panneau à cases avec le nombre de lignes
 * concernées par anomalie, et les filtres actifs rappelés (puces retirables) dans la légende du tableau. Il remplace les grosses cartes du haut (Montants, puis Structure) :
 * « des filtres clairs, concis et efficaces ». Aucune ligne de plus : le bouton prend la place d'une bascule de la barre, le panneau se pose par-dessus la page.
 *
 * Composant d'AFFICHAGE seulement (aucun état, aucun accès à Grist) : la page hôte garde l'ensemble des filtres choisis, redessine, et branche les clics sur ces attributs :
 *   data-cg-abtn            le bouton (ouvre / ferme le panneau)
 *   data-cg-afilter="clé"   une case du panneau (coche / décoche l'anomalie)
 *   data-cg-aun="clé"       la croix d'une puce de la légende (retire l'anomalie)
 *   data-cg-aclear          « Tout effacer » (anomalies et recherche)
 *   data-cg-aclose          « Voir N lignes » (ferme le panneau)
 * Une vue qui veut le même panneau (la vue Structure) lui donne ses groupes :
 *   groups : [{ label, items: [{ key, label, glyph, tone ('bad' | 'warn' | 'info'), count, help }] }] ; notes : du HTML facultatif (lignes d'information grises sous les cases)
 */
(function (global) {
  'use strict';

  const esc = value => CoreUtils.escapeHtml(value);
  const items = groups => groups.flatMap(group => group.items);
  const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
  const glyph = item => `<span class="cg-gl is-${item.tone === 'info' ? 'info' : (item.tone === 'bad' ? 'bad' : 'warn')}" aria-hidden="true">${esc(item.glyph || '≠')}</span>`;

  // Le bouton : le nombre de lignes à vérifier (orange) tant qu'aucune anomalie n'est choisie, puis le nombre d'anomalies choisies (bleu).
  function buttonHtml({ selected, flagged, open }) {
    const picked = selected ? selected.size : 0;
    const title = picked ? `${plural(picked, 'anomalie choisie', 'anomalies choisies')} : ouvrir le choix` : 'Filtrer le tableau par anomalie';
    return `<button type="button" class="cg-ab${picked ? ' is-sel' : ''}" id="cg-abtn" data-cg-abtn aria-haspopup="dialog" aria-expanded="${!!open}" aria-controls="cg-apop" title="${esc(title)}">Anomalies <span class="cg-ab-n">${picked || flagged || 0}</span></button>`;
  }

  // Le panneau : une section par groupe, une case par anomalie avec son nombre de lignes ; « Voir N lignes » le referme.
  function popHtml({ groups, selected, shown, noun, notes }) {
    const word = noun || ['ligne', 'lignes'];
    const body = groups.map(group => `<h4 class="cg-ap-h">${esc(group.label)}</h4>${group.items.map(item => {
      const on = !!(selected && selected.has(item.key));
      return `<button type="button" class="cg-ao${item.count ? '' : ' is-zero'}" role="checkbox" aria-checked="${on}" data-cg-afilter="${esc(item.key)}" title="${esc(item.help || item.label)}">`
        + `<span class="cg-ax" aria-hidden="true">${on ? '✓' : ''}</span>${glyph(item)}<span class="cg-al">${esc(item.label)}</span><span class="cg-an">${item.count}</span></button>`;
    }).join('')}`).join('');
    // `notes` (facultatif) : des lignes d'information en gris sous les cases, sans case à cocher (la vue Structure y range ses bilans : dossiers retrouvés, prêts à écrire, correctifs).
    return `<div class="cg-ap" id="cg-apop" role="dialog" aria-label="Filtrer par anomalie">${body}${notes ? `<div class="cg-apn">${notes}</div>` : ''}`
      + `<div class="cg-apf"><button type="button" class="cg-apb" data-cg-aclear>Tout effacer</button><span class="cg-sp"></span><button type="button" class="cg-apb is-main" data-cg-aclose>Voir ${esc(plural(shown, word[0], word[1]))}</button></div></div>`;
  }

  // Les anomalies choisies, rappelées dans la légende du tableau : une puce bleue (c'est une sélection) que l'on retire d'un clic.
  function tagsHtml(groups, selected) {
    return items(groups).filter(item => selected && selected.has(item.key))
      .map(item => `<span class="cg-tag">${esc(item.label)}<button type="button" data-cg-aun="${esc(item.key)}" aria-label="Retirer le filtre ${esc(item.label)}">×</button></span>`).join('');
  }

  global.AnomaliesPanel = { buttonHtml, popHtml, tagsHtml };
})(window);
