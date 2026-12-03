/**
 * Rapport des blocages de la politique de sécurité de contenu (CSP) de la page.
 *
 * `index.html` déclare une CSP (balise <meta http-equiv="Content-Security-Policy">) qui limite d'où le widget peut charger du code, où il peut
 * envoyer des requêtes et quelles pages il peut afficher en cadre. Si une adresse légitime n'est pas dans la liste (autre serveur Grist, autre
 * hôte de pièces jointes…), le navigateur bloque l'appel EN SILENCE : sans ce rapport, la personne ne verrait qu'une visionneuse de PDF qui
 * échoue ou un envoi de fichier qui ne part pas. Ici, chaque blocage est noté, signalé une fois dans la console et dans une bulle qui dit quoi
 * faire, et reste consultable (`CoreCsp.violations()`), notamment par la suite de tests, qui échoue au moindre blocage.
 *
 * À charger en tout premier (index.html, tests/index.html) : un blocage survenu avant l'installation de l'écouteur ne serait pas vu.
 */
(function (global) {
  'use strict';

  const violations = [];
  const told = new Set();

  // Le nom d'hôte d'une adresse bloquée (ou le mot que le navigateur donne à la place : « inline », « eval », « data »…).
  function hostOf(blocked) {
    try { return new URL(blocked).host || blocked; } catch (err) { return blocked || '(inconnu)'; }
  }

  function describe(v) {
    const what = v.blockedHost && v.blockedHost !== '(inconnu)' ? `« ${v.blockedHost} »` : 'une ressource';
    return `Règle de sécurité du widget : ${what} a été bloqué (${v.directive}). Si cette adresse est légitime, elle doit être ajoutée à la politique de sécurité de la page (balise Content-Security-Policy de index.html).`;
  }

  function onViolation(event) {
    const v = {
      directive: event.effectiveDirective || event.violatedDirective || '',
      blocked: event.blockedURI || '',
      blockedHost: hostOf(event.blockedURI || ''),
      source: event.sourceFile || '',
      line: event.lineNumber || 0,
    };
    violations.push(v);
    const key = v.directive + '|' + v.blockedHost;
    if (told.has(key)) return;
    told.add(key);
    console.warn('[CSP] ' + describe(v), v);
    // Une bulle seulement quand une ADRESSE a été refusée (il y a alors quelque chose à ajouter à la liste). Un script ou un gestionnaire
    // d'événement « en ligne » refusé (blockedURI « inline », « eval ») est la protection qui fonctionne face à un contenu piégé : console seulement.
    if (/^https?:\/\//i.test(v.blocked) && global.CoreUtils && typeof global.CoreUtils.showToast === 'function') global.CoreUtils.showToast(describe(v), true, { duration: 15000 });
  }

  if (global.document) global.document.addEventListener('securitypolicyviolation', onViolation);

  global.CoreCsp = {
    violations() { return violations.slice(); },
    clear() { violations.length = 0; told.clear(); },
    // Oublie les blocages notés après le n-ième (pour un test qui en provoque exprès sans effacer ceux des autres suites).
    truncate(n) { violations.length = Math.min(violations.length, Math.max(0, n)); },
    describe,
  };
})(typeof window !== 'undefined' ? window : globalThis);
