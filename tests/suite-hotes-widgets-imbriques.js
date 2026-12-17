/**
 * Hôtes autorisés pour les widgets imbriqués — audit du 15/12/2026, constat M12 (js/core/embed-hosts.js, CoreEmbed).
 *
 * Le pont donne au widget imbriqué applyUserActions et getAccessToken : tous les droits de la personne. Son adresse ne se remplace donc que par un hôte de la liste fermée
 * (lombre33.github.io), par l'origine de ce widget ou par la machine locale ; `?bridgeOrigin=*` ne s'applique qu'à une adresse acceptée.
 * Les trois pages (publipostage+, Grist-BI, GFS) passent par cette seule règle : suite-redaction.js, suite-dashboard-bi.js et suite-instances.js le vérifient de leur côté.
 */
(function () {
  'use strict';

  const E = () => window.CoreEmbed;

  describe('Widgets imbriqués — une seule liste d\'hôtes autorisés (CoreEmbed)', function () {
    const accepted = [
      'https://lombre33.github.io/publipostageGrist/', 'https://lombre33.github.io/Grist-BI/?x=1', 'https://lombre33.github.io/un-autre-widget/',
      'http://localhost:8000/x', 'http://127.0.0.1:8532/tests/fake-publipostage.html', 'https://localhost/x', 'http://[::1]:9/x'
    ];
    const refused = [
      'https://exemple.fr/x', 'https://exemple.github.io/x', 'https://lombre33.github.io.exemple.fr/x', 'https://exemple.fr/lombre33.github.io/', 'https://lombre33.github.io@exemple.fr/x',
      'https://sous.lombre33.github.io/x', 'http://lombre33.github.io/x', 'http://exemple.fr/x', 'javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'blob:https://lombre33.github.io/uuid', 'ftp://lombre33.github.io/x', '//exemple.fr/x', 'pas une adresse', ''
    ];

    it('accepte les hôtes de la liste, l\'origine de ce widget et la machine locale', function () {
      accepted.forEach(value => { const url = E().safeUrl(value); assertTrue(!!url && url.href, 'accepté : ' + value); assertEqual(E().refusalReason(value), '', 'aucune raison de refus : ' + value); });
      assertTrue(!!E().safeUrl(window.location.origin + '/index.html'), 'l\'origine de ce widget est acceptée (essais d\'un fork, pages de tests)');
    });

    it('refuse tout autre hôte, schéma ou forme piégée (sous-domaine, nom qui contient l\'hôte, identifiants dans l\'adresse), avec la raison', function () {
      refused.forEach(value => {
        assertEqual(E().safeUrl(value), null, 'refusé : ' + JSON.stringify(value));
        assertTrue(E().refusalReason(value).length > 0, 'la raison est dite : ' + JSON.stringify(value));
      });
      assertIncludes(E().refusalReason('https://exemple.fr/x'), 'exemple.fr');
      assertIncludes(E().refusalReason('javascript:alert(1)'), 'http(s) seulement');
    });

    it('resolve : le remplacement autorisé est repris, tout autre est ignoré (adresse officielle, avertissement dans la console, rien d\'affiché de plus)', function () {
      const fallback = 'https://lombre33.github.io/publipostageGrist/';
      const warnings = [], original = console.warn;
      console.warn = (...args) => { warnings.push(args.join(' ')); };
      try {
        assertEqual(E().resolve('https://lombre33.github.io/autre/', fallback, '?x=').href, 'https://lombre33.github.io/autre/');
        assertEqual(E().resolve('', fallback, '?x=').href, fallback, 'rien demandé : l\'adresse officielle, sans avertissement');
        assertEqual(warnings.length, 0, 'aucun avertissement pour un remplacement accepté ou absent');
        assertEqual(E().resolve('https://exemple.fr/x', fallback, '?x=').href, fallback);
        assertEqual(warnings.length, 1);
        assertIncludes(warnings[0], '?x=');
        assertIncludes(warnings[0], 'exemple.fr');
      } finally { console.warn = original; }
    });

    it('bridgeOrigin : « * » seulement quand il est demandé ET que l\'adresse est autorisée ; sinon l\'origine exacte de l\'adresse', function () {
      const ask = value => new URLSearchParams(value);
      const official = new URL('https://lombre33.github.io/publipostageGrist/');
      assertEqual(E().bridgeOrigin(ask(''), official), 'https://lombre33.github.io');
      assertEqual(E().bridgeOrigin(ask('bridgeOrigin=*'), official), '*');
      assertEqual(E().bridgeOrigin(ask('bridgeOrigin=oui'), official), 'https://lombre33.github.io', 'toute autre valeur est ignorée');
      assertEqual(E().bridgeOrigin(ask('bridgeOrigin=*'), new URL('http://127.0.0.1:9/x')), '*', 'essai local');
      // Un appelant qui oublierait de filtrer l'adresse ne contourne rien : « * » n'est jamais rendu pour un hôte hors liste.
      assertEqual(E().bridgeOrigin(ask('bridgeOrigin=*'), new URL('https://exemple.fr/x')), 'https://exemple.fr');
      assertEqual(E().bridgeOrigin(ask('bridgeOrigin=*'), new URL('https://lombre33.github.io.exemple.fr/x')), 'https://lombre33.github.io.exemple.fr');
    });

    it('balayage du code : plus aucune copie locale de la règle « n\'importe quel https » dans les pages qui imbriquent un widget', async function () {
      for (const file of ['js/pages/page-redaction.js', 'js/pages/dashboard-bi.js', 'js/pages/page-instances.js']) {
        const text = await (await fetch('../' + file, { cache: 'no-store' })).text();
        assertFalse(/url\.protocol === 'https:' \|\| \(url\.protocol === 'http:' && local\)/.test(text), file + ' : la règle http(s) quelconque est recopiée');
        assertFalse(/get\('bridgeOrigin'\) === '\*' \? '\*'/.test(text), file + ' : « * » est décidé sans passer par CoreEmbed.bridgeOrigin');
        assertTrue(/CoreEmbed\./.test(text), file + ' passe par CoreEmbed');
      }
    });
  });
})();
