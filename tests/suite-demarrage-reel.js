/**
 * Non-regression suite: le widget doit DÉMARRER dans le vrai Grist (incident du 03/12/2026).
 *
 * Le commit b031ab8 avait posé une politique de sécurité de contenu (balise <meta http-equiv="Content-Security-Policy">) sur index.html :
 * elle passait toute la suite de tests et Grist Desktop, mais dans le Grist réel (Firefox, API des widgets servie par docs.getgrist.com)
 * elle bloquait grist-plugin-api.js et les scripts du widget (« default-src 'none' », « Missing 'unsafe-eval' ») : écran vide, puis
 * « Grist API non disponible après 10000 ms ». Elle a été retirée (revert).
 *
 * Tant qu'une politique n'a pas été validée dans le Grist réel d'Antoine, aucune page servie à Grist ne doit en déclarer une :
 * ces tests le garantissent, et vérifient que tout script que la page charge existe bien. Pour la remettre un jour : la valider d'abord
 * en réel (Firefox compris), puis remplacer le premier test par l'attente de la politique validée.
 */
(function () {
  'use strict';

  // Page que Grist charge en cadre (widget principal). L'outil de signature (signature/index.html) avait déjà sa propre politique avant l'incident : inchangée.
  const PAGES = ['../index.html'];

  async function source(path) {
    const res = await fetch(path, { cache: 'no-store' });
    assertTrue(res.ok, `${path} introuvable (${res.status})`);
    return res.text();
  }

  describe('Démarrage dans le vrai Grist — pas de politique de contenu non validée', () => {
    it('index.html (page chargée par Grist) ne déclare aucune balise Content-Security-Policy', async () => {
      for (const path of PAGES) {
        const html = await source(path);
        assertTrue(!/http-equiv\s*=\s*["']?content-security-policy/i.test(html),
          `${path} déclare une politique de contenu : elle a cassé le widget dans le vrai Grist (03/12/2026). La valider en réel avant de la remettre.`);
      }
    });

    it('index.html charge toujours l\'API des widgets de Grist et le script d\'attentes d\'accès', async () => {
      const html = await source('../index.html');
      assertTrue(/<script[^>]+src="https:\/\/docs\.getgrist\.com\/grist-plugin-api\.js"/.test(html), 'grist-plugin-api.js n\'est plus chargé');
      assertTrue(/<script[^>]+src="js\/core\/access-expectations\.js"/.test(html), 'access-expectations.js n\'est plus chargé');
      assertTrue(/<script[^>]+src="js\/app\.js"/.test(html), 'js/app.js n\'est plus chargé');
    });

    it('la copie de test test-csp/ garde sa CSP et son panneau de diagnostic (elle sert à valider une CSP en réel sans toucher au widget)', async () => {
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
