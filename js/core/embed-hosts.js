/**
 * Hôtes autorisés pour les widgets imbriqués (publipostage+, GFS, Grist-BI) — audit du 15/12/2026, constat M12 (lot 4, 17/12/2026).
 *
 * Le pont (js/core/grist-bridge.js) donne au widget imbriqué `applyUserActions` et `getAccessToken` : c'est-à-dire tous les droits de la personne sur le document. Les adresses de ces
 * widgets se remplacent par un paramètre de l'adresse de CE widget (`?publipostage=`, `?gristbi=`, `?gfs=`) et, pour GFS, par l'adresse d'une vue du document : jusqu'ici n'importe quel
 * hôte https était accepté, donc quiconque peut modifier l'adresse du widget dans Grist pouvait y faire tourner le code d'un autre site avec tous les droits.
 *
 * Désormais une adresse n'est acceptée que si son origine est :
 *   - un hôte de la LISTE FERMÉE ci-dessous (les widgets du dépôt de lombre33, en https) ;
 *   - ou celle de ce widget lui-même (même origine : essais d'un fork, pages de tests) ;
 *   - ou la machine locale (localhost, 127.0.0.1) pour un essai en local.
 * Toute autre adresse est IGNORÉE (l'adresse officielle sert alors), avec un avertissement dans la console.
 *
 * `?bridgeOrigin=*` (n'exiger que la fenêtre de l'iframe, pour un Grist qui sandboxe les widgets) ne s'applique plus qu'à une adresse acceptée : jamais « tout hôte + toute origine ».
 * Ajouter un hôte = une ligne dans TRUSTED_ORIGINS (et son test dans tests/suite-hotes-widgets-imbriques.js).
 */
(function (global) {
  'use strict';

  const TRUSTED_ORIGINS = ['https://lombre33.github.io'];
  const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

  // L'origine de ce widget (page ouverte dans Grist), ou '' quand elle n'est pas lisible.
  function ownOrigin() {
    try { const origin = global.location && global.location.origin; return origin && origin !== 'null' ? origin : ''; } catch (err) { return ''; }
  }

  // Une adresse (objet URL) dont l'origine est autorisée pour un widget imbriqué.
  function isTrusted(url) {
    if (!url) return false;
    if (url.protocol === 'https:') return TRUSTED_ORIGINS.includes(url.origin) || (!!ownOrigin() && url.origin === ownOrigin()) || LOCAL_HOSTS.includes(url.hostname);
    return url.protocol === 'http:' && (LOCAL_HOSTS.includes(url.hostname) || (!!ownOrigin() && url.origin === ownOrigin()));
  }

  // L'adresse (objet URL) si elle est http(s) ET d'un hôte autorisé ; null sinon (javascript:, data:, http hors machine locale, hôte inconnu…).
  function safeUrl(value) {
    try {
      const url = new URL(value);
      return isTrusted(url) ? url : null;
    } catch (err) { return null; }
  }

  // Pourquoi une adresse est refusée (pour la console) : '' si elle est acceptée.
  function refusalReason(value) {
    let url;
    try { url = new URL(value); } catch (err) { return 'adresse illisible'; }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return `schéma « ${url.protocol} » refusé : http(s) seulement`;
    return isTrusted(url) ? '' : `hôte « ${url.host} » absent de la liste des hôtes autorisés (${TRUSTED_ORIGINS.join(', ')}, ce widget, localhost)`;
  }

  // Origine que le pont acceptera pour `url` : l'origine de l'adresse, ou '*' (la fenêtre de l'iframe suffit) quand `?bridgeOrigin=*` est demandé — pour une adresse autorisée seulement,
  // ce que safeUrl garantit déjà ; la fonction le revérifie pour qu'aucun appelant ne puisse l'oublier.
  function bridgeOrigin(params, url) {
    return params && params.get('bridgeOrigin') === '*' && isTrusted(url) ? '*' : url.origin;
  }

  // L'adresse à imbriquer : le remplacement demandé (`override`) s'il est autorisé, sinon l'adresse officielle (`fallback`, toujours acceptée). Un remplacement refusé est dit dans la console.
  function resolve(override, fallback, label) {
    const asked = override ? safeUrl(override) : null;
    if (override && !asked && global.console) global.console.warn(`Paramètre ${label} ignoré : ${refusalReason(override)}. L'adresse officielle est utilisée.`);
    return asked || new URL(fallback);
  }

  global.CoreEmbed = { TRUSTED_ORIGINS, isTrusted, safeUrl, refusalReason, bridgeOrigin, resolve };
})(typeof window !== 'undefined' ? window : globalThis);
