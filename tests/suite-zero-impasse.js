/**
 * Garde-fou « zéro impasse » (Antoine, 08/12/2026 : « zéro impasse, non ? … un bouton qui dit qu'il ne sert à rien et qui ne propose même pas de correction »).
 *
 * Règle : aucun message de refus ou d'alerte du widget (`role="alert"` / `role="alertdialog"`) ne laisse la personne sans action. Il porte un bouton ou un lien qui règle le
 * problème (supprimer, retirer du projet, réessayer, choisir un autre fichier…) ; « Compris » ou « Fermer » ne règlent rien. Seuls les messages de saisie d'une fenêtre
 * (`.cp-error` : le champ à corriger est l'action) s'en passent.
 *
 * Deux contrôles complémentaires :
 *   - ici, dans le code : chaque gabarit qui pose un `role="alert"` contient un bouton ou un lien. Les messages qui n'en avaient pas AVANT cette règle sont listés dans `DETTE`
 *     (fichier → nombre), avec ce qu'il manque ; ce nombre ne peut que baisser : un nouveau message sans action fait échouer le test, un message réglé oblige à baisser le nombre ;
 *   - à l'écran, dans le parcours réel (`node tests/run-parcours.js`, règle `impasse` de tests/parcours/audit-dom.js) : tout message affiché sans action est signalé.
 */
(function () {
  'use strict';

  // Messages d'alerte déjà là avant la règle, sans bouton ni lien : à corriger par le fil de chaque page (un bouton « Réessayer » ou l'action qui règle).
  const DETTE = {
    'js/pages/page-import-historique.js': 5,   // « non enregistré dans Grist » (ligne 233), « Écriture interrompue » (×2), message d'écriture en erreur, page en erreur de lecture : proposer de réécrire / de relire
    'js/pages/page-controle-gestion.js': 1,    // « Lecture impossible » : proposer « Réessayer »
    'js/pages/page-administratif.js': 1        // notice « points à compléter » du courrier de visa : l'action (« Ouvrir quand même ») est à côté, pas dedans (modèle absent : « Choisir un modèle », illisible : « Réessayer » sont faits)
  };
  const ACTION = /<button|<a\s|\bpick\(|\bagain\b/;
  const ALERT = /role=\\?["'](alert|alertdialog)\\?["']/g;

  // Fin du gabarit `…` qui contient la position `from` (les ${…} imbriqués sont sautés) ; au plus 2 000 caractères.
  function templateEnd(text, from) {
    let depth = 0;
    const limit = Math.min(text.length, from + 2000);
    for (let i = from; i < limit; i += 1) {
      const c = text[i];
      if (c === '\\') { i += 1; continue; }
      if (depth === 0 && c === '`') return i;
      if (c === '$' && text[i + 1] === '{') { depth += 1; i += 1; continue; }
      if (depth > 0 && c === '}') depth -= 1;
    }
    return limit;
  }
  // Les messages d'alerte d'un fichier : { line, ok, text }. `.cp-error` (saisie d'une fenêtre) n'en fait pas partie.
  function alertsOf(text) {
    const out = [];
    let match;
    ALERT.lastIndex = 0;
    while ((match = ALERT.exec(text))) {
      const lineStart = text.lastIndexOf('\n', match.index) + 1, lineEnd = text.indexOf('\n', match.index);
      const line = text.slice(lineStart, lineEnd === -1 ? text.length : lineEnd);
      if (/cp-error/.test(line)) continue;
      // Le gabarit entier (le bouton peut précéder le message dans la même ligne) et ses suites collées par « + » jusqu'à la fin de l'instruction.
      let end = templateEnd(text, match.index);
      if (/^\s*\+/.test(text.slice(end + 1, end + 40))) { const stop = text.indexOf(';\n', end); end = stop === -1 ? Math.min(text.length, end + 3000) : Math.min(stop, end + 3000); }
      const from = Math.max(lineStart, match.index - 600);
      out.push({ line: text.slice(0, match.index).split('\n').length, ok: ACTION.test(text.slice(from, end)), text: line.trim().slice(0, 100) });
    }
    return out;
  }
  async function sources() {
    const html = await (await fetch('../index.html', { cache: 'no-store' })).text();
    const files = Array.from(new Set((html.match(/src="js\/[^"?]+\.js/g) || []).map(src => src.slice(5))));
    const out = {};
    for (const file of files) out[file] = await (await fetch('../' + file, { cache: 'no-store' })).text();
    return out;
  }

  describe('Zéro impasse — aucun message d\'alerte sans bouton ni lien qui règle le problème', function () {
    it('le détecteur : un message avec un bouton passe, un message seul est signalé, un message de saisie (.cp-error) est ignoré', function () {
      assertDeepEqual(alertsOf('x = `<div role="alert">Refusé <button type="button">Réessayer</button></div>`;').map(item => item.ok), [true]);
      assertDeepEqual(alertsOf('x = `<div role="alert">Lecture impossible</div>`;').map(item => item.ok), [false]);
      assertDeepEqual(alertsOf('x = `<p class="cp-error" role="alert"></p>`;').length, 0, 'saisie d\'une fenêtre : ignoré');
      assertDeepEqual(alertsOf('x = `<div role="alert">${items.map(i => `<li>${i}</li>`).join(\'\')} <a href="#a">Voir</a></div>`;').map(item => item.ok), [true], 'gabarit imbriqué : le lien est trouvé');
      assertDeepEqual(alertsOf('a = `<div role="alert">Non</div>`; b = `<button>ailleurs</button>`;').map(item => item.ok), [false], 'un bouton d\'un AUTRE gabarit ne compte pas');
    });

    it('chaque fichier du widget respecte sa dette connue : aucun NOUVEAU message d\'alerte sans action, et la dette ne remonte jamais', async function () {
      const all = await sources();
      const files = Object.keys(all);
      assertTrue(files.length > 40, `${files.length} fichiers lus : index.html ne liste plus les scripts ?`);
      let total = 0;
      files.forEach(file => {
        const found = alertsOf(all[file]);
        total += found.length;
        const bad = found.filter(item => !item.ok), allowed = DETTE[file] || 0;
        assertTrue(bad.length <= allowed, `${file} : ${bad.length} message(s) d'alerte sans bouton ni lien (${allowed} toléré(s)) — ajouter l'action qui règle le problème (Réessayer, Supprimer, Retirer…) : ${bad.map(item => `ligne ${item.line} « ${item.text.slice(0, 60)} »`).join(' | ')}`);
        assertTrue(bad.length >= allowed, `${file} : la dette connue (${allowed}) est maintenant de ${bad.length} : baisser DETTE['${file}'] dans tests/suite-zero-impasse.js`);
      });
      assertTrue(total >= 10, `${total} message(s) d'alerte trouvés : le détecteur ne lit plus rien ?`);
    });

    it('la page OPE, dont les refus ont causé la règle, n\'a aucune dette : tous ses messages d\'alerte ont leur bouton', async function () {
      const all = await sources();
      const found = alertsOf(all['js/pages/page-ope.js']);
      assertTrue(found.length >= 3, `${found.length} messages trouvés dans page-ope.js`);
      assertDeepEqual(found.filter(item => !item.ok).map(item => item.line), []);
      assertEqual(DETTE['js/pages/page-ope.js'], undefined);
    });
  });
})();
