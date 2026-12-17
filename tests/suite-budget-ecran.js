/**
 * Non-regression suite : le budget de lisibilité d'un écran (docs/ui-guidelines.md §2 et §3) — 17/12/2026.
 *
 * Audit approfondi, constats M7 (Installation : 13 tailles de police, Import : 12, Kanban et Contrôle : 9 ; textes coupés sans bulle) et F5 (à 1100 px, le nom du programme est
 * coupé net, sans « … », dans l'Administratif) :
 *   - toute taille de police des feuilles de style appartient à l'échelle du guide (11, 12, 13, 16, 19, 20, 22 px) : jamais 10, 10,5, 11,5, 12,5, 13,5, 14, 15, 17, 18 ;
 *   - une boîte qui coupe son texte par « … » n'est jamais une boîte flex (les points ne se dessinent que dans un bloc) ;
 *   - un texte coupé dit son texte entier en infobulle (js/core/cut-tip.js), sans jamais écraser une infobulle écrite à la main.
 * Le parcours (`tests/run-parcours.js`, règles `police`, `couleur-ecran`, `coupe`, `barre`) mesure la même chose sur les vraies pages à 1100 px.
 */
(function () {
  'use strict';

  const SCALE = [11, 12, 13, 16, 19, 20, 22];
  const TOLERATED_EM = []; // aucune taille en em / rem / % : la taille d'un texte se lit dans la feuille de style, pas dans celle du parent
  const read = async path => (await fetch(path, { cache: 'no-store' })).text();
  const stripComments = css => css.replace(/\/\*[\s\S]*?\*\//g, '');
  async function sheets() {
    const html = await read('../index.html');
    const hrefs = (html.match(/<link[^>]+rel="stylesheet"[^>]*>/g) || []).map(tag => (tag.match(/href="([^"]+)"/) || [])[1]).filter(href => href && !/^https?:/.test(href));
    const out = {};
    for (const href of hrefs) out[href] = stripComments(await read('../' + href));
    return out;
  }
  // Toutes les tailles de police déclarées : « font-size: 12px » et le raccourci « font: 700 12px/1.4 … ».
  function fontSizes(css) {
    const found = [];
    (css.match(/font-size\s*:\s*[^;}]+/g) || []).forEach(decl => found.push(decl.replace(/\s*!important\s*$/, '').replace(/\s*:\s*/, ': ').replace(/\s+/g, ' ').trim()));   // « !important » ne change pas la taille
    (css.match(/(?<![-\w])font\s*:\s*[^;}]*?\d+(?:\.\d+)?px[^;}]*/g) || []).forEach(decl => { const m = decl.match(/(\d+(?:\.\d+)?)px/); if (m) found.push('font-size: ' + m[1] + 'px'); });
    return found;
  }
  const offScale = decl => { const m = decl.match(/^font-size:\s*(\d+(?:\.\d+)?)px$/); if (m) return !SCALE.includes(Number(m[1])); return !/^font-size:\s*(inherit|initial|unset|smaller|larger|0)$/.test(decl) && !TOLERATED_EM.includes(decl); };

  describe('Budget d\'écran : échelle typographique du guide, points de suspension, bulle des textes coupés (audit M7 et F5, 17/12/2026)', function () {
    it('toute taille de police des feuilles de style est dans l\'échelle du guide (11, 12, 13, 16, 19, 20, 22 px)', async function () {
      const all = await sheets(), offenders = [];
      assertTrue(Object.keys(all).length > 15, 'les feuilles de style de index.html sont lues : ' + Object.keys(all).length);
      Object.keys(all).forEach(file => fontSizes(all[file]).filter(offScale).forEach(decl => offenders.push(`${file} : ${decl}`)));
      const counted = {};
      offenders.forEach(line => { counted[line] = (counted[line] || 0) + 1; });
      assertDeepEqual(Object.keys(counted).map(line => `${line} (×${counted[line]})`), [], 'tailles hors échelle (guide §3 : 10, 10,5, 11,5, 12,5, 13,5, 14, 15, 17, 18 sont proscrites)');
    });

    it('garde-fou de l\'échelle : une taille hors échelle est repérée, une taille de l\'échelle non', function () {
      assertDeepEqual(fontSizes('a{font-size:10.5px} b{font:700 12.5px/1.4 Manrope} c{font-size:13px} d{font:12px/1.45 monospace} e{font-size:.7rem} f{font-size:13px!important} g{font-size:14px !important}').filter(offScale).sort(), ['font-size: .7rem', 'font-size: 10.5px', 'font-size: 12.5px', 'font-size: 14px']);
    });

    // Un texte bleu a UNE encre (--accent-hover-ink), un texte vert UNE encre (--success-text) : deux jetons de la même teinte donnent deux couleurs de texte sur un même
    // écran (parcours du 17/12 : l'onglet actif en #2f6fed, le contenu du Contrôle en #2558c4 = 6 couleurs au lieu de 5).
    const TEXT_INKS = { '--accent-ink': '--accent-hover-ink', '--success-ink': '--success-text' };
    const wrongInks = (css, file) => {
      const found = [];
      (css.match(/(?<![-\w])color\s*:\s*var\(\s*--[\w-]+/g) || []).forEach(decl => {
        const token = decl.match(/--[\w-]+/)[0];
        if (TEXT_INKS[token]) found.push(`${file} : « ${decl.replace(/\s+/g, ' ')} » → ${TEXT_INKS[token]}`);
      });
      return found;
    };

    it('un texte bleu ou vert prend toujours la même encre (--accent-hover-ink, --success-text) : jamais deux bleus ni deux verts de texte sur un écran', async function () {
      const all = await sheets(), offenders = [];
      Object.keys(all).forEach(file => offenders.push(...wrongInks(all[file], file)));
      assertEqual(offenders.length, 0, `${offenders.length} texte(s) avec une encre en trop :\n${offenders.slice(0, 20).join('\n')}`);
    });

    it('garde-fou des encres : --accent-ink et --success-ink en couleur de texte sont repérés, la bonne encre, une bordure et un fond non', function () {
      assertDeepEqual(wrongInks('a{color:var(--accent-ink)} b{color: var(--accent-ink, #2f6fed)} c{color:var(--success-ink)} d{color:var(--accent-hover-ink)} e{border-color:var(--accent-ink)} f{background:var(--accent-ink)} g{color:var(--success-text)}', 'x.css').length, 3);
    });

    it('aucune règle ne coupe son texte par « … » sur une boîte flex : les points ne se dessinent que dans un bloc', async function () {
      const all = await sheets(), offenders = [];
      Object.keys(all).forEach(file => (all[file].match(/[^{}]+\{[^{}]*\}/g) || []).forEach(rule => {
        const [selector, body] = [rule.split('{')[0].trim(), rule.split('{')[1]];
        if (/text-overflow\s*:\s*ellipsis/.test(body) && /display\s*:\s*(inline-)?(flex|grid)\b/.test(body)) offenders.push(`${file} : ${selector.replace(/\s+/g, ' ').slice(0, 80)}`);
      }));
      assertDeepEqual(offenders, [], 'règles qui demandent « … » sur une boîte flex ou grille');
    });

    // Les feuilles se combinent (la pastille de programme est « inline-flex » dans kanban.css, ses points de suspension viennent de administratif.css) : on mesure donc le rendu calculé.
    it('les pastilles qui coupent leur texte de l\'Administratif (programme, CTO) sont des blocs : « … » se dessine', async function () {
      const links = [];
      try {
        for (const href of ['../style.css', '../kanban.css', '../css/administratif.css']) await new Promise(resolve => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href + '?bud=' + Date.now(); l.onload = l.onerror = resolve; document.head.appendChild(l); links.push(l); });
        const box = document.createElement('div'); box.id = 'budget-ecran-box'; box.className = 'mode-rows'; box.style.cssText = 'position:absolute;left:0;top:0;width:200px;z-index:9999';
        box.innerHTML = '<span class="programme-badge">Soutien à l\'Accélération des Transferts de technologie</span><span class="admin-cto-badge">Comité technique et opérationnel de la très longue instance</span>';
        document.body.appendChild(box);
        Array.from(box.children).forEach(badge => {
          const style = getComputedStyle(badge);
          assertEqual(style.textOverflow, 'ellipsis', badge.className + ' : points de suspension demandés');
          assertTrue(/^(block|inline-block)$/.test(style.display), badge.className + ' : un bloc, pas « ' + style.display + ' » (les points ne se dessinent pas dans une boîte flex)');
          assertTrue(badge.scrollWidth > badge.clientWidth, badge.className + ' : le texte long est bien coupé dans 200 px');
        });
        box.remove();
      } finally { links.forEach(l => l.remove()); }
    });

    // Balayage du RENDU : les feuilles se combinent (« .install-chip » est inline-flex, « .install-chip-programme » ajoute « … » sans le dire : les points ne se dessinaient pas, vu au parcours à 1 000 px, 17/12/2026).
    // Pour chaque règle qui demande « text-overflow: ellipsis », un élément portant les classes de son dernier sélecteur est monté avec TOUTES les feuilles de index.html : il doit rendre un bloc.
    it('toute règle qui demande « … » rend un bloc (block ou inline-block) une fois toutes les feuilles combinées, jamais une boîte flex ou grille héritée d\'une autre règle', async function () {
      const all = await sheets(), links = [];
      const html = await read('../index.html');
      const hrefs = (html.match(/<link[^>]+rel="stylesheet"[^>]*>/g) || []).map(tag => (tag.match(/href="([^"]+)"/) || [])[1]).filter(href => href && !/^https?:/.test(href));
      const probes = [];
      Object.keys(all).forEach(file => (all[file].match(/[^{}]+\{[^{}]*text-overflow\s*:\s*ellipsis[^{}]*\}/g) || []).forEach(rule => {
        rule.slice(0, rule.indexOf('{')).split(',').forEach(selector => {
          const last = selector.trim().split(/[\s>+~]+/).pop();
          if (!last || last.includes('::') || /\[|:not|:is|:where|:has/.test(last)) return;
          const classes = (last.replace(/:[\w-]+(\([^)]*\))?/g, '').match(/\.[\w-]+/g) || []).map(c => c.slice(1));
          if (classes.length) probes.push({ file, selector: selector.trim(), classes });
        });
      }));
      assertTrue(probes.length > 15, probes.length + ' règles à « … » repérées');
      // Les classes réellement posées ENSEMBLE par le code (class="install-chip install-chip-programme") : la classe de base peut être flex sans que la règle à « … » le dise.
      const scripts = Array.from(new Set((html.match(/src="js\/[^"?]+\.js/g) || []).map(src => src.slice(5))));
      const lists = [];
      for (const file of scripts) (await read('../' + file)).replace(/class="([^"]*)"/g, (m, value) => { const tokens = value.split(/\s+/).filter(t => /^[\w-]+$/.test(t)); if (tokens.length > 1) lists.push(tokens); return m; });
      assertTrue(lists.length > 200, lists.length + ' listes de classes lues dans les scripts');
      probes.forEach(probe => { probe.sets = lists.filter(tokens => probe.classes.every(c => tokens.includes(c))).map(tokens => Array.from(new Set(tokens))); if (!probe.sets.length) probe.sets = [probe.classes]; });
      try {
        for (const href of hrefs) await new Promise(resolve => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '../' + href + '?bud=' + Date.now(); l.onload = l.onerror = resolve; document.head.appendChild(l); links.push(l); });
        const box = document.createElement('div'); box.style.cssText = 'position:absolute;left:0;top:0;width:200px;z-index:9999';
        document.body.appendChild(box);
        const offenders = [];
        probes.forEach(probe => probe.sets.forEach(set => {
          const el = document.createElement('span'); el.className = set.join(' '); el.textContent = 'Un texte très long qui ne tient pas dans la boîte de deux cents pixels';
          box.appendChild(el);
          const style = getComputedStyle(el);
          if (style.textOverflow === 'ellipsis' && /flex|grid/.test(style.display)) offenders.push(`${probe.file} : « ${probe.selector} » posée avec « ${set.join(' ')} » rend ${style.display}`);
          el.remove();
        }));
        box.remove();
        assertDeepEqual(Array.from(new Set(offenders)), [], 'règles à « … » qui rendent une boîte flex ou grille (les points ne se dessinent pas) : display:inline-block ou block');
      } finally { links.forEach(l => l.remove()); }
    });

    describe('infobulle d\'un texte coupé (js/core/cut-tip.js)', function () {
      let host = null;
      const CUT = 'display:block;width:60px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
      const mount = html => { host = document.createElement('div'); host.style.cssText = 'position:absolute;left:0;top:0;width:400px;z-index:9999;background:#fff'; host.innerHTML = html; document.body.appendChild(host); return host; };
      const unmount = () => { if (host) host.remove(); host = null; };
      it('un texte coupé reçoit son texte entier en infobulle ; un texte qui tient, une infobulle déjà écrite et un parent avec infobulle ne sont pas touchés', function () {
        try {
          mount(`<span id="ct-cut" style="${CUT}">Soutien à l'Accélération des Transferts</span><span id="ct-fit" style="${CUT}">Court</span><span id="ct-own" title="Mon titre" style="${CUT}">Un texte long qui sera coupé</span>`
            + `<div title="Bulle du parent"><span id="ct-child" style="${CUT}">Un autre texte long qui sera coupé</span></div><span id="ct-plain" style="display:block;width:60px;overflow:hidden;white-space:nowrap">Coupé net sans points de suspension</span>`);
          const n = CoreCutTip.sweep(host), get = id => host.querySelector('#' + id);
          assertEqual(n, 1, 'une seule infobulle ajoutée');
          assertEqual(get('ct-cut').getAttribute('title'), 'Soutien à l\'Accélération des Transferts', 'le texte entier');
          assertFalse(get('ct-fit').hasAttribute('title'), 'un texte qui tient n\'a pas de bulle');
          assertEqual(get('ct-own').getAttribute('title'), 'Mon titre', 'une infobulle écrite à la main n\'est jamais écrasée');
          assertFalse(get('ct-child').hasAttribute('title'), 'le parent dit déjà quelque chose');
          assertFalse(get('ct-plain').hasAttribute('title'), 'sans « … » prévus, ce n\'est pas ce module qui répare (le parcours le signale)');
          assertEqual(CoreCutTip.sweep(host), 0, 'un second passage n\'ajoute rien');
        } finally { unmount(); }
      });
      it('un rendu qui ajoute un texte coupé à la page reçoit son infobulle tout seul (sans appel)', async function () {
        try {
          mount('');
          const el = document.createElement('span'); el.id = 'ct-late'; el.style.cssText = CUT; el.textContent = 'Un nom de programme très long ajouté par un rendu';
          host.appendChild(el);
          await waitFor(() => el.hasAttribute('title'), 'infobulle ajoutée après le rendu', 2000);
          assertEqual(el.getAttribute('title'), 'Un nom de programme très long ajouté par un rendu');
        } finally { unmount(); }
      });
    });
  });
})();
