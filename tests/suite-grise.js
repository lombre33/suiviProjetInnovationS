/**
 * Non-regression suite : « grisé », un seul rendu et toujours une raison (audit d'interface du 23/12/2026, lot 2).
 *
 * Mesuré avant : 14 sortes d'éléments grisés en 10 rendus, 11 sous 3:1 (1,69 au pire : le mot ne se lisait plus), 3 sans un mot d'explication, dont « Écrire 37 actions dans Grist ».
 *   1. une seule règle, dans style.css, habille ce qui est grisé : aucune autre feuille ne lui donne de couleur, de fond ni d'opacité ;
 *   2. toute classe de bouton ou de champ du widget, une fois grisée, a exactement ce rendu, lisible (≥ 4,5:1), en clair et en sombre ;
 *      le dessin, lui, s'éteint : une icône grisée ne ressemble jamais à une icône qui répond ;
 *   3. dans le code, « disabled » va toujours avec sa raison : `CoreUtils.greyOut(bouton, raison)`, ou `title` dans le même élément d'un gabarit ;
 *   4. quand la raison tombe, le bouton et son infobulle d'origine reviennent.
 * Le parcours (règle `grise`) vérifie la même chose sur les vraies pages.
 */
(function () {
  'use strict';

  const read = async path => (await fetch(path, { cache: 'no-store' })).text();
  const stripComments = css => css.replace(/\/\*[\s\S]*?\*\//g, '');
  async function sheets() {
    const hrefs = ((await read('../index.html')).match(/<link[^>]+rel="stylesheet"[^>]*>/g) || []).map(tag => (tag.match(/href="([^"]+)"/) || [])[1]).filter(href => href && !/^https?:/.test(href));
    const out = {};
    for (const href of hrefs) out[href] = stripComments(await read('../' + href));
    return out;
  }
  const rulesOf = css => (css.match(/[^{}]+\{[^{}]*\}/g) || []).map(rule => ({ selector: rule.slice(0, rule.indexOf('{')).trim(), body: rule.slice(rule.indexOf('{') + 1, -1) }));
  const GREY = /:disabled|\[disabled\]|\[aria-disabled(="true")?\]|\.in-off\b/;
  // Un sélecteur qui VISE un élément grisé (« :not(:disabled) » vise au contraire ceux qui répondent).
  const aimsAtGrey = selector => GREY.test(selector.replace(/:not\([^()]*\)/g, ''));
  const PAINT = /(^|;)\s*(color|background(-color)?|opacity|filter|border-color|box-shadow|cursor)\s*:/;
  const strayGreys = (file, css) => rulesOf(css).filter(rule => aimsAtGrey(rule.selector) && PAINT.test(rule.body)).map(rule => `${file} : ${rule.selector}`);

  const luminance = css => { const [r, g, b] = css.match(/[\d.]+/g).map(Number).map(v => v / 255).map(c => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };

  describe('Grisé — un seul rendu, dans style.css (lot 2, 23/12/2026)', function () {
    it('aucune feuille de style ne redonne une couleur, un fond ou une opacité à un élément grisé', async function () {
      const all = await sheets(), stray = [];
      assertTrue(Object.keys(all).length > 15, 'les feuilles de index.html sont lues');
      Object.keys(all).forEach(file => stray.push(...strayGreys(file, all[file])));
      const shared = stray.filter(line => /^style\.css/.test(line));
      assertEqual(shared.length, 3, 'style.css : la règle commune, le dessin qui s\'éteint, le curseur des cases à cocher (' + shared.join(' | ') + ')');
      assertDeepEqual(stray.filter(line => !/^style\.css/.test(line) && !/in-chip-n/.test(line)), [], 'le rendu grisé ne s\'écrit que dans style.css');
    });

    it('garde-fou du balayage : une règle qui repeint un bouton grisé est repérée, celle d\'un bouton qui répond non', function () {
      assertEqual(strayGreys('x', '.a:disabled { opacity:.4; }').length, 1);
      assertEqual(strayGreys('x', '.b[aria-disabled="true"]:hover { color:red }').length, 1);
      assertEqual(strayGreys('x', '.c:hover:not(:disabled) { color:red } .d:disabled { font-weight:800 }').length, 0);
    });

    // Toutes les classes qui habillent un bouton ou un champ : le dernier maillon de chaque sélecteur qui donne une couleur, un fond ou une opacité.
    async function dressed() {
      const all = await sheets(), found = new Map();
      Object.keys(all).forEach(file => rulesOf(all[file]).forEach(rule => {
        if (!/(^|;)\s*(color|background(-color)?|opacity|border-color)\s*:/.test(rule.body)) return;
        rule.selector.replace(/:(not|is|has|where)\([^()]*\)/g, '').split(',').forEach(one => {
          const last = one.trim().split(/[\s>+~]+/).pop() || '', classes = (last.match(/\.[\w-]+/g) || []).map(c => c.slice(1)), id = (last.match(/#[\w-]+/) || [''])[0].slice(1);
          const tag = (last.match(/^[a-z][a-z0-9]*/) || [''])[0];
          if (/::/.test(last) || (!classes.length && !id) || (tag && !/^(button|input|select|textarea)$/.test(tag))) return;
          found.set(`${tag}#${id}.${classes.join('.')}`, { tag: tag || 'button', id, classes });
        });
      }));
      return Array.from(found.values());
    }

    it('toute classe du widget, posée sur un bouton grisé, donne le même rendu lisible, en clair et en sombre', async function () {
      const list = await dressed();
      assertTrue(list.length > 400, 'les classes sont récoltées dans les feuilles : ' + list.length);
      const hrefs = Object.keys(await sheets()), frame = document.createElement('iframe');
      frame.setAttribute('aria-hidden', 'true'); frame.style.cssText = 'position:absolute;left:0;top:0;width:1100px;height:400px;border:0;visibility:hidden;pointer-events:none';
      const one = item => `<${item.tag} disabled ${item.id ? `id="${item.id}" ` : ''}class="${item.classes.join(' ')}">${item.tag === 'button' ? 'Écrire' : ''}${/input/.test(item.tag) ? '' : `</${item.tag}>`}`;
      frame.srcdoc = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8">${hrefs.map(href => `<link rel="stylesheet" href="../${href}">`).join('')}<style>*{transition:none!important;animation:none!important}</style></head><body>`
        + list.map(item => (item.classes.some(c => /^in-/.test(c)) ? `<div class="in-root">${one(item)}</div>` : one(item))).join('') + '</body></html>';
      document.body.appendChild(frame);
      try {
        await new Promise(resolve => { frame.addEventListener('load', resolve, { once: true }); });
        const doc = frame.contentDocument, win = frame.contentWindow;
        for (const theme of ['clair', 'sombre']) {
          if (theme === 'sombre') { doc.documentElement.style.setProperty('color-scheme', 'dark'); doc.documentElement.setAttribute('data-grist-appearance', 'dark'); }
          const looks = new Map();
          Array.from(doc.querySelectorAll(':disabled')).forEach(el => { const cs = win.getComputedStyle(el), look = [cs.color, cs.backgroundColor, cs.opacity, cs.cursor].join(' · '); if (!looks.has(look)) looks.set(look, []); looks.get(look).push(el.id || el.className); });
          const seen = Array.from(looks.entries()).sort((a, b) => b[1].length - a[1].length);
          assertEqual(seen.length, 1, `thème ${theme} : un seul rendu grisé (${seen.slice(1, 5).map(([look, who]) => `${who.slice(0, 3).join(', ')} → ${look}`).join(' | ')})`);
          const [ink, back, opacity, cursor] = seen[0][0].split(' · ');
          assertEqual(opacity, '1'); assertEqual(cursor, 'not-allowed');
          assertTrue(contrast(ink, back) >= 4.5, `thème ${theme} : le texte grisé se lit (${contrast(ink, back).toFixed(2)}:1)`);
        }
      } finally { frame.remove(); }
    });
  });

  describe('Grisé — une icône sans mot a l\'air éteinte (lot 2, 23/12/2026)', function () {
    // Une icône seule n'a pas de mot à lire : dans une barre grise (même fond que le grisé), il ne reste que son encre pour dire qu'elle ne répond pas.
    it('les flèches de l\'en-tête : grisée, l\'icône est nettement plus pâle que celle qui répond, en clair et en sombre', async function () {
      const hrefs = Object.keys(await sheets()), frame = document.createElement('iframe'), svg = '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M15 18l-6-6 6-6"/></svg>';
      frame.setAttribute('aria-hidden', 'true'); frame.style.cssText = 'position:absolute;left:0;top:0;width:600px;height:200px;border:0;visibility:hidden;pointer-events:none';
      frame.srcdoc = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8">${hrefs.map(href => `<link rel="stylesheet" href="../${href}">`).join('')}</head><body><button class="hist-btn">${svg}</button><button class="hist-btn" disabled>${svg}</button><button class="btn-primary" disabled>${svg} Écrire</button></body></html>`;
      document.body.appendChild(frame);
      try {
        await new Promise(resolve => { frame.addEventListener('load', resolve, { once: true }); });
        const doc = frame.contentDocument, win = frame.contentWindow, ground = () => win.getComputedStyle(doc.querySelectorAll('button')[1]).backgroundColor;
        const mix = (ink, back, a) => { const [i, b] = [ink, back].map(c => c.match(/[\d.]+/g).map(Number)); return `rgb(${[0, 1, 2].map(k => i[k] * a + b[k] * (1 - a)).join(',')})`; };
        for (const theme of ['clair', 'sombre']) {
          if (theme === 'sombre') doc.documentElement.setAttribute('data-grist-appearance', 'dark');
          const [on, off, worded] = Array.from(doc.querySelectorAll('button')).map(b => ({ ink: win.getComputedStyle(b).color, icon: Number(win.getComputedStyle(b.querySelector('svg')).opacity) }));
          const seen = side => contrast(mix(side.ink, ground(), side.icon), ground());
          assertEqual(on.icon, 1); assertTrue(seen(off) < seen(on) * 0.6, `thème ${theme} : éteinte ${seen(off).toFixed(2)}:1, allumée ${seen(on).toFixed(2)}:1`);
          assertTrue(contrast(worded.ink, ground()) >= 4.5, `thème ${theme} : le mot, lui, reste lisible`);
        }
      } finally { frame.remove(); }
    });
  });

  describe('Grisé — jamais sans sa raison (lot 2, 23/12/2026)', function () {
    async function scripts() {
      const srcs = ((await read('../index.html')).match(/<script[^>]+src="js\/[^"]+"/g) || []).map(tag => tag.match(/src="([^"]+)"/)[1].split('?')[0]), out = {};
      for (const src of srcs) out[src] = (await read('../' + src)).split('\n').filter(line => !/^\s*(\/\/|\*|\/\*)/.test(line)).join('\n');
      return out;
    }
    // Un élément de gabarit qui peut être grisé (« disabled » dans une chaîne) sans `title` dans le même élément.
    function silentTemplates(code) {
      const found = [], re = /(?<![\w.\-:[(])disabled(?!["\w=:\]]|\s*[=)&|?,;])/g; let hit;
      while ((hit = re.exec(code))) {
        const start = code.lastIndexOf('<', hit.index), next = code.indexOf('<', hit.index), piece = code.slice(start, next < 0 ? undefined : next);
        if (start < 0 || !/^<(button|input|select|textarea|span role="tab")\b/.test(piece)) continue;
        if (!/title=/.test(piece)) found.push(piece.replace(/\s+/g, ' ').slice(0, 110));
      }
      return found;
    }
    // Les endroits qui posent `.disabled` à la main : leur raison est écrite à côté, dans la même fonction.
    const BY_HAND = {
      'js/core/utils.js': 'greyOut lui-même', 'js/core/undo.js': '« Rien à annuler (Ctrl+Z) »', 'js/core/nav-history.js': '« Rien avant (Alt+←) »', 'js/core/perf-trace.js': 'outil de mesure, hors des pages',
      'js/components/search-select.js': 'ligne « aucun résultat » d\'une liste, pas un bouton', 'js/pages/page-controle-gestion.js': '« Aucun dossier de l\'import ne porte cette OPE ni ce projet. »'
    };

    it('dans les gabarits, un élément qui peut être grisé porte son infobulle', async function () {
      const all = await scripts(), silent = [];
      assertTrue(Object.keys(all).length > 60, 'les scripts de index.html sont lus');
      Object.keys(all).forEach(file => silentTemplates(all[file]).forEach(piece => silent.push(`${file} : ${piece}`)));
      assertDeepEqual(silent, [], 'grisé sans raison : ajouter `title` à côté de « disabled »');
    });

    it('dans le code, un bouton se grise par CoreUtils.greyOut, qui exige la raison', async function () {
      const all = await scripts(), stray = [];
      Object.keys(all).forEach(file => { const n = (all[file].match(/\.disabled\s*=(?!=)/g) || []).length; if (n && !BY_HAND[file]) stray.push(`${file} (×${n})`); });
      assertDeepEqual(stray, [], 'remplacer « x.disabled = … » par CoreUtils.greyOut(x, raison)');
      assertEqual((all['js/pages/page-controle-gestion.js'].match(/\.disabled\s*=(?!=)/g) || []).length, 1, 'une seule pose à la main dans le Contrôle, avec sa raison');
    });

    it('garde-fou du balayage : un gabarit muet est repéré, un gabarit qui explique ou une option de liste non', function () {
      assertEqual(silentTemplates("`<button type=\"button\"${busy ? ' disabled' : ''}>Écrire</button>`").length, 1);
      assertEqual(silentTemplates("`<button type=\"button\"${busy ? ' disabled title=\"En cours\"' : ''}>Écrire</button>`").length, 0);
      assertEqual(silentTemplates("'<select><option value=\"\" disabled hidden>Choisir</option></select>'").length, 0);
    });

    it('greyOut : la raison au survol, puis l\'infobulle d\'origine revient, quel que soit l\'ordre des gestes', function () {
      const host = document.createElement('div');
      host.innerHTML = '<button id="g1" title="Enregistrer (Ctrl+Entrée)">Enregistrer</button><button id="g2">Valider</button><button id="g3" disabled title="Cocher d\'abord la case">Écrire</button>';
      const [own, bare, born] = Array.from(host.children), grey = window.CoreUtils.greyOut;
      grey(own, 'Enregistrement en cours'); grey(own, 'Deuxième raison');
      assertTrue(own.disabled); assertEqual(own.title, 'Deuxième raison');
      grey(own, ''); assertFalse(own.disabled); assertEqual(own.title, 'Enregistrer (Ctrl+Entrée)');
      grey(own, ''); assertEqual(own.title, 'Enregistrer (Ctrl+Entrée)', 'rendre un bouton qui répond déjà ne change rien');
      grey(bare, 'Choisir d\'abord'); grey(bare, ''); assertFalse(bare.hasAttribute('title'), 'pas d\'infobulle vide');
      grey(born, ''); assertFalse(born.disabled); assertFalse(born.hasAttribute('title'), 'né grisé : sa raison part avec le grisé');
      grey(born, 'Cocher d\'abord la case'); assertEqual(born.title, 'Cocher d\'abord la case'); grey(born, ''); assertFalse(born.hasAttribute('title'));
      grey(null, 'rien'); // un bouton absent de la page n'est pas une erreur
    });
  });
})();
