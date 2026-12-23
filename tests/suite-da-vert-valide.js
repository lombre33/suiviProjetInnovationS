/**
 * Garde-fou de la règle de DA « le vert dit VALIDÉ, rien d'autre » (Antoine, 07/12/2026 21:27 : « le vert c'est pour les éléments validés, genre le tick pour dire que
 * c'est équivalent, les 100 % etc. », docs/ui-guidelines.md §5). Dans les feuilles de style des pages Finance (Dashboard, import UB Invest, contrôle de gestion, OPE, doublons,
 * notes), toute règle qui pose un vert (jeton --success… ou valeur littérale verte) doit viser un état « validé » : `.is-ok`, `.is-full`, `.is-ready` ou `.db-saved`.
 * Un vert posé ailleurs (fond de ligne, état en cours, étiquette « pour faire joli ») fait échouer ce test : il faut alors prendre l'une des couleurs du code (orange, bleu, gris)
 * ou, si c'est vraiment une validation, la nommer `.is-ok` / `.is-full` / `.is-ready`.
 */
(function () {
  'use strict';

  const FILES = ['css/dashboard.css', 'css/controle-gestion.css', 'css/import-historique.css', 'css/import-recap.css', 'css/import-correspondances.css', 'css/import-rattachements.css',
    'css/import-sens-inverse.css', 'css/ope.css', 'css/duplicates.css', 'css/parent-check.css', 'css/finance-notes.css', 'css/finance-v2.css'];
  const VALIDATED = /\.(is-ok|is-full|is-ready|db-saved)\b/;

  function hueSaturation(hex) {
    let h = hex.replace('#', '');
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    const r = parseInt(h.slice(0, 2), 16) / 255, g = parseInt(h.slice(2, 4), 16) / 255, b = parseInt(h.slice(4, 6), 16) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    if (!d) return { hue: 0, sat: 0 };
    const hue = (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
    return { hue, sat: d / max };
  }
  const isGreenBody = body => /var\(--success/.test(body) || (body.match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g) || []).some(hex => { const { hue, sat } = hueSaturation(hex); return sat > 0.35 && hue >= 80 && hue <= 170; });

  // Les sélecteurs qui posent un vert sans être un état « validé ».
  function violations(cssText) {
    const css = cssText.replace(/\/\*[\s\S]*?\*\//g, '');
    const out = [], rules = [];
    css.replace(/([^{}]+)\{([^{}]*)\}/g, (all, selector, body) => { rules.push({ selector: selector.trim().replace(/\s+/g, ' '), body }); return all; });
    rules.filter(rule => isGreenBody(rule.body)).forEach(rule => rule.selector.split(',').map(s => s.trim()).filter(s => s && !VALIDATED.test(s)).forEach(s => out.push(s)));
    return out;
  }
  const greenRules = cssText => { let n = 0; cssText.replace(/\/\*[\s\S]*?\*\//g, '').replace(/([^{}]+)\{([^{}]*)\}/g, (all, selector, body) => { if (isGreenBody(body)) n++; return all; }); return n; };

  describe('DA — le vert dit « validé » (docs/ui-guidelines.md §5)', function () {
    it('le détecteur : un vert sur un état validé passe, un vert ailleurs est signalé (jeton et valeur littérale)', function () {
      assertDeepEqual(violations('.x.is-ok { color:var(--success); } .y.is-full, .z.is-ready { color:#177245; } .db-saved { color: var(--success); }'), []);
      assertDeepEqual(violations('.db-foo { color:var(--success); }'), ['.db-foo']);
      assertDeepEqual(violations('.a.is-ok, .b { background:#2b9a66; }'), ['.b']);
      assertDeepEqual(violations('/* .c { color:var(--success) } */ .d { color:var(--text-muted); background:#ffffff; }'), [], 'un commentaire et un gris ne comptent pas');
      assertDeepEqual(violations('@media (max-width: 900px) { .e { border-color:var(--success-soft-border); } }'), ['.e'], 'dans une media query aussi');
    });

    FILES.forEach(file => {
      it(`${file} : aucun vert hors d'un état « validé » (.is-ok, .is-full, .is-ready, .db-saved)`, async function () {
        const text = await (await fetch('../' + file)).text();
        assertDeepEqual(violations(text), [], `${file} pose du vert sur autre chose qu'un état validé : prendre orange, bleu ou gris, ou nommer l'état .is-ok / .is-full / .is-ready`);
      });
    });

    it('le garde-fou n\'est pas vide : les verts « validés » connus (coche du contrôle, 100 %, enregistré, prêt) sont bien trouvés', async function () {
      let total = 0;
      for (const file of FILES) total += greenRules(await (await fetch('../' + file)).text());
      assertTrue(total >= 5, `${total} règle(s) vertes trouvées : le détecteur ne lit plus rien ?`);
    });
  });
})();
