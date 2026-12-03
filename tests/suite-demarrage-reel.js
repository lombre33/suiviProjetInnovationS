/**
 * Non-regression suite: le widget doit DÉMARRER dans le vrai Grist (incident du 03/12/2026).
 *
 * Le commit b031ab8 avait posé une politique de sécurité de contenu (balise <meta http-equiv="Content-Security-Policy">) sur index.html :
 * elle passait toute la suite de tests et Grist Desktop, mais dans le Grist réel (Firefox, API des widgets servie par docs.getgrist.com)
 * elle faisait planter grist-plugin-api.js : cette API fait un `eval`, refusé faute de 'unsafe-eval' → window.grist jamais défini → écran
 * de chargement puis « Grist API non disponible après 10000 ms ». Elle a été retirée, puis rétablie AVEC 'unsafe-eval' après validation
 * dans le Grist réel, via la copie de test test-csp/ (rapport du panneau de diagnostic : window.grist présent, aucun blocage).
 *
 * Règle : la politique de index.html est EXACTEMENT celle validée en réel dans test-csp/index.html. Toute modification de la politique se
 * valide d'abord dans la copie de test, dans le Grist réel (Firefox compris), puis se reporte aux deux fichiers.
 */
(function () {
  'use strict';


  async function source(path) {
    const res = await fetch(path, { cache: 'no-store' });
    assertTrue(res.ok, `${path} introuvable (${res.status})`);
    return res.text();
  }

  describe('Démarrage dans le vrai Grist — politique de contenu validée en réel', () => {
    it('la politique de index.html est exactement celle validée en réel dans test-csp/index.html', async () => {
      const policy = html => (html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)"/i) || [])[1];
      const real = policy(await source('../index.html'));
      const tested = policy(await source('../test-csp/index.html'));
      assertTrue(!!real, 'index.html ne déclare plus de politique de contenu');
      assertEqual(real, tested, 'la politique de index.html a été modifiée sans passer par la copie de test (validation dans le Grist réel)');
      assertTrue(/script-src[^;]*'unsafe-eval'/.test(real), "sans 'unsafe-eval', grist-plugin-api.js plante dans le Grist réel (window.grist jamais défini)");
    });


    it('index.html charge toujours l\'API des widgets de Grist et le script d\'attentes d\'accès', async () => {
      const html = await source('../index.html');
      assertTrue(/<script[^>]+src="https:\/\/docs\.getgrist\.com\/grist-plugin-api\.js"/.test(html), 'grist-plugin-api.js n\'est plus chargé');
      assertTrue(/<script[^>]+src="js\/core\/access-expectations\.js"/.test(html), 'access-expectations.js n\'est plus chargé');
      assertTrue(/<script[^>]+src="js\/app\.js"/.test(html), 'js/app.js n\'est plus chargé');
    });

    it('la copie de test test-csp/ garde sa CSP et son panneau de diagnostic (elle sert à valider une modification de la CSP en réel)', async () => {
      const html = await source('../test-csp/index.html');
      assertTrue(/http-equiv\s*=\s*["']?content-security-policy/i.test(html), 'la copie de test n\'a plus de CSP : elle ne sert plus à rien');
      assertTrue(/<script src="csp-diagnostic\.js(\?[^"]*)?"><\/script>/.test(html), 'le panneau de diagnostic n\'est plus chargé');
      assertTrue(/<script src="\.\.\/js\/app\.js"><\/script>/.test(html), 'la copie de test ne charge plus le widget (../js/app.js)');
      const diag = await source('../test-csp/csp-diagnostic.js');
      assertTrue(/originalPolicy/.test(diag), 'le diagnostic n\'affiche plus le texte de la politique qui bloque');
    });

    it('le code du widget n\'emploie ni eval, ni new Function, ni setTimeout/setInterval avec du texte (une CSP avec \'unsafe-eval\' n\'est acceptable qu\'à cette condition)', async () => {
      const html = await source('../index.html');
      const urls = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map(m => m[1]).filter(u => !/^https?:/i.test(u)).concat(['signature/js/app.js', 'signature/js/pdf-stamp.js']);
      const patterns = [/\beval\s*\(/, /\bnew\s+Function\s*\(/, /(^|[^.\w])Function\s*\(/, /\bset(?:Timeout|Interval)\s*\(\s*['"`]/];
      const found = [];
      for (const url of urls) {
        const code = (await source('../' + url)).replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter(l => !l.trim().startsWith('//')).join('\n');
        patterns.forEach(re => { if (re.test(code)) found.push(url + ' ' + re); });
      }
      assertEqual(found.length, 0, 'code qui transforme du texte en code : ' + found.join(' | '));
    });

    it('tous les scripts du widget cités par index.html existent', async () => {
      const html = await source('../index.html');
      const urls = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map(m => m[1]).filter(u => !/^https?:/i.test(u));
      assertTrue(urls.length > 20, 'liste de scripts anormalement courte : ' + urls.length);
      for (const url of urls) {
        const res = await fetch('../' + url, { cache: 'no-store' });
        assertTrue(res.ok, `${url} (cité par index.html) est introuvable : ${res.status}`);
      }
    });
  });
})();
