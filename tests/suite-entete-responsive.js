/**
 * Non-regression suite : l'en-tête du widget tient sur UNE ligne à toute largeur utile d'un PC portable (11/12/2026).
 *
 * Antoine (capture d'un PC portable, widget d'environ 1 000 px) : « le titre passe sur 4 lignes et déborde, les onglets sur deux lignes (« Installation des fonds », « To Do »)
 * et la barre sort de l'écran (Annuaire coupé) ». Cause : titre, flèches et huit onglets sommaient 1 268 px et rien n'était prévu en dessous (seule la page d'import compactait
 * son en-tête). Remède (style.css) : paliers qui se remplacent dans l'ordre, sans jamais passer à la ligne : nom du widget réduit à « S » (≤ 1 340 px), marges et onglets resserrés
 * (≤ 1 110 px), noms courts des deux onglets longs (≤ 1 010 px), deux rangées (≤ 880 px).
 *
 * Ces tests mesurent le VRAI balisage de index.html avec les VRAIES feuilles de style et la vraie police (Manrope), dans une iframe dont on change la largeur : les media queries
 * y réagissent comme dans le widget (une mesure dans la page de test, large de 1 280 px, ne les verrait pas). Rien ici ne dépend de la police de la machine.
 * Chaque largeur est éprouvée avec et sans la pastille ⚠ d'accès (la plus large des pièces conditionnelles) et avec 15 px de moins (une barre de défilement verticale les mange en vrai).
 */
(function () {
  'use strict';

  const SHEETS = ['../css/fonts.css', '../style.css', '../css/access.css', '../css/import-historique.css'];
  const BADGE = '<button type="button" id="access-badge" class="access-badge"><svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"></path></svg><span class="access-count">12</span></button>';
  let markup = null;

  // Le balisage réel de l'en-tête et du sous-header (index.html reste l'unique source).
  async function realMarkup() {
    if (markup) return markup;
    const html = await (await fetch('../index.html', { cache: 'no-store' })).text();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const subnav = doc.getElementById('subnav');
    subnav.hidden = false;
    markup = { header: doc.getElementById('header').outerHTML, subnav: subnav.outerHTML };
    return markup;
  }

  // Une iframe dont on règle la largeur ; `scrollbar` retire 15 px de largeur utile (barre de défilement verticale), `importPage` allume la page d'import (son en-tête est plus bas).
  async function withFrame({ badge, scrollbar, importPage, neg }, run) {
    const { header, subnav } = await realMarkup();
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:absolute;left:0;top:0;width:1280px;height:400px;border:0;visibility:hidden;pointer-events:none';
    const h = badge ? header.replace('</h1>', BADGE + '</h1>') : header;
    const s = neg ? subnav.replace('<div class="subnav-neg" role="group" aria-label="Montants négatifs"></div>', '<div class="subnav-neg" role="group" aria-label="Montants négatifs"><button type="button" class="neg-chip is-set">Négatifs affichés ×</button></div>') : subnav;
    frame.srcdoc = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8">${SHEETS.map(href => `<link rel="stylesheet" href="${href}">`).join('')}` +
      `<style>${scrollbar ? 'html{padding-right:15px}' : ''}</style></head><body><div id="main-container" class="container">${h}${s}${importPage ? '<section id="view-import-historique" class="view"></section>' : ''}</div></body></html>`;
    document.body.appendChild(frame);
    try {
      await new Promise(resolve => { frame.addEventListener('load', resolve, { once: true }); });
      const doc = frame.contentDocument;
      await Promise.all([500, 600, 700, 800].map(weight => doc.fonts.load(`${weight} 13px Manrope`)));
      await doc.fonts.ready;
      if (!doc.fonts.check('700 13px Manrope')) throw new Error('police Manrope introuvable : la mesure de mise en page serait faussée');
      const at = width => { frame.style.width = width + 'px'; return measure(frame.contentDocument, width); };
      await run(at, frame);
    } finally { frame.remove(); }
  }

  const rect = el => el.getBoundingClientRect();
  function measure(doc, width) {
    const header = doc.getElementById('header'), h1 = header.querySelector('h1'), nav = header.querySelector('.nav'), hist = header.querySelector('.hist');
    const buttons = Array.from(nav.querySelectorAll('.nav-btn'));
    const subnav = doc.getElementById('subnav');
    const everything = Array.from(header.querySelectorAll('*')).concat(Array.from(subnav.querySelectorAll('*'))).filter(el => { const r = rect(el); return r.width > 2 && r.height > 2; });
    return {
      width, header: rect(header), h1: rect(h1), nav: rect(nav), hist: rect(hist), subnav: rect(subnav),
      buttons: buttons.map(button => ({ text: button.textContent.trim(), rect: rect(button), more: !!button.querySelector('.nav-more'), moreWidth: button.querySelector('.nav-more') ? rect(button.querySelector('.nav-more')).width : 0 })),
      brandName: rect(h1.querySelector('.brand-name')),
      outside: everything.filter(el => { const r = rect(el); return r.right > width + 0.5 || r.left < -0.5; }).map(el => `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} ${Math.round(rect(el).left)}→${Math.round(rect(el).right)}`),
      pageScroll: doc.documentElement.scrollWidth
    };
  }
  const label = (variant, width) => `${width} px${variant.badge ? ' + ⚠' : ''}${variant.scrollbar ? ' − 15 px' : ''}${variant.importPage ? ' (import)' : ''}`;

  // Largeurs : tous les 10 px de 890 à 1 500, et de part et d'autre de chaque palier (le défaut se cache toujours à un pas d'une limite).
  const WIDTHS = [];
  for (let w = 890; w <= 1500; w += 10) WIDTHS.push(w);
  [881, 889, 1009, 1010, 1011, 1109, 1110, 1111, 1339, 1340, 1341, 1000, 1100, 1280, 1366].forEach(w => { if (!WIDTHS.includes(w)) WIDTHS.push(w); });
  WIDTHS.sort((a, b) => a - b);

  describe('En-tête responsive : une ligne à toute largeur utile (style.css)', function () {
    const VARIANTS = [{}, { badge: true }, { badge: true, scrollbar: true }, { badge: true, importPage: true }];

    it('de 881 à 1 500 px, avec ou sans pastille ⚠ et barre de défilement : le titre sur une ligne, chaque onglet sur une ligne, l\'en-tête de 62 px (46 sur l\'import), rien qui sorte ni se chevauche', async function () {
      for (const variant of VARIANTS) {
        await withFrame(variant, async at => {
          for (const width of WIDTHS) {
            const m = at(width), where = label(variant, width);
            const expected = variant.importPage ? 46 : 62;
            assertTrue(Math.abs(m.header.height - expected) <= 1, `${where} : en-tête de ${Math.round(m.header.height)} px au lieu de ${expected} (un élément passe à la ligne)`);
            assertTrue(m.h1.height <= 34, `${where} : le titre fait ${Math.round(m.h1.height)} px de haut (il passe à la ligne)`);
            m.buttons.forEach(button => assertTrue(button.rect.height <= 36, `${where} : l'onglet « ${button.text} » fait ${Math.round(button.rect.height)} px de haut (il passe à la ligne)`));
            assertDeepEqual(m.outside, [], `${where} : des éléments sortent de la fenêtre`);
            assertTrue(m.h1.right <= m.hist.left + 1, `${where} : le titre (${Math.round(m.h1.right)}) recouvre les flèches (${Math.round(m.hist.left)})`);
            assertTrue(m.hist.right <= m.nav.left + 13, `${where} : les flèches recouvrent la barre d'onglets`);
            assertTrue(m.nav.right <= width - (variant.scrollbar ? 15 : 0) + 0.5, `${where} : la barre d'onglets finit à ${Math.round(m.nav.right)} px (largeur utile ${width - (variant.scrollbar ? 15 : 0)})`);
            assertTrue(m.pageScroll <= width + 1, `${where} : la page défile de côté (${m.pageScroll} px)`);
          }
        });
      }
    });

    it('le sous-header Finance tient sur une ligne de 881 à 1 500 px, et ne sort jamais de la fenêtre même avec la puce « Négatifs affichés »', async function () {
      await withFrame({ badge: true }, async at => {
        for (const width of WIDTHS) { const m = at(width); assertTrue(m.subnav.height <= 40, `${width} px : sous-header de ${Math.round(m.subnav.height)} px de haut`); assertDeepEqual(m.outside, [], `${width} px`); }
      });
      await withFrame({ badge: true, neg: true }, async at => {
        for (const width of [700, 820, 880, 1000, 1100, 1280, 1366]) { const m = at(width); assertDeepEqual(m.outside, [], `${width} px avec la puce : des éléments sortent`); assertTrue(m.pageScroll <= width + 1, `${width} px avec la puce : défilement latéral`); }
      });
    });

    it('paliers : le nom du widget se réduit à « S » sous 1 340 px, les onglets longs prennent leur nom court sous 1 010 px — jamais sans que le nom entier reste lu (lecteurs d\'écran, survol)', async function () {
      await withFrame({ badge: true }, async (at, frame) => {
        const wide = at(1400), laptop = at(1100), narrow = at(1000);
        assertTrue(wide.brandName.width > 100, 'à 1 400 px le nom du widget est affiché');
        assertTrue(laptop.brandName.width <= 2, 'à 1 100 px le nom du widget est réduit à « S »');
        const long = result => result.buttons.filter(button => button.more);
        assertDeepEqual(long(wide).map(button => button.text), ['Installation des fonds', 'Suivi opérationnel'], 'deux onglets ont un nom court, et le texte entier reste dans le bouton à toute largeur');
        assertTrue(long(laptop).every(button => button.moreWidth > 30), 'à 1 100 px, noms entiers');
        assertTrue(long(narrow).every(button => button.moreWidth <= 2), 'à 1 000 px, noms courts');
        const h1 = frame.contentDocument.querySelector('#header h1');
        assertEqual(h1.getAttribute('title'), 'Suivi Projet InnovationS', 'le nom du widget reste au survol');
        assertIncludes(h1.textContent, 'Suivi Projet Innovation S', 'le texte du titre est toujours dans la page (lecteurs d\'écran), même réduit à « S »');
      });
    });

    it('sous 880 px (fenêtre étroite) : deux rangées — marque et flèches, puis les onglets sur une ligne — sans rien qui sorte, jusqu\'à 720 px', async function () {
      await withFrame({ badge: true }, async at => {
        for (const width of [880, 860, 820, 780, 740, 720]) {
          const m = at(width), where = `${width} px`;
          assertTrue(m.nav.top >= m.h1.bottom - 1, `${where} : la barre d'onglets passe sous le titre`);
          m.buttons.forEach(button => assertTrue(button.rect.height <= 36, `${where} : l'onglet « ${button.text} » passe à la ligne`));
          assertDeepEqual(m.outside, [], `${where} : des éléments sortent`);
          assertTrue(m.header.height <= 110, `${where} : en-tête de ${Math.round(m.header.height)} px`);
        }
        const phone = at(560);
        assertDeepEqual(phone.outside, [], '560 px : rien ne sort');
        assertTrue(phone.pageScroll <= 561, '560 px : pas de défilement latéral');
      });
    });
  });

  describe('Workflow CI (.github/workflows/tests.yml) : un YAML que GitHub accepte', function () {
    // 11/12/2026 : le 1er push de la passe responsive a donné « failure » sans aucun job : un nom d'étape non guillemeté contenait « : »
    // (« … (PC portable) : rien ne déborde »), donc YAML invalide, donc la CI n'a pas tourné du tout. Ce test relit le fichier tel quel.
    const loadWorkflow = async () => (await (await fetch('../.github/workflows/tests.yml', { cache: 'no-store' })).text()).split('\n');

    it('aucune valeur non guillemetée ne contient « : » ni « # » (un « name: … : … » casse tout le fichier)', async function () {
      const lines = await loadWorkflow();
      assertTrue(lines.length > 10, 'le fichier du workflow se lit');
      const bad = [];
      lines.forEach((line, index) => {
        const match = line.match(/^\s*(?:-\s+)?([A-Za-z_-]+):\s+(\S.*)$/);
        if (!match) return;
        const value = match[2].trim();
        if (/^["'|>\[{&*!]/.test(value)) return;
        if (/: |:$| #/.test(value.replace(/\s+#.*$/, ''))) bad.push(`ligne ${index + 1} : ${line.trim()}`);
      });
      assertDeepEqual(bad, [], 'une valeur contient « : » sans guillemets (YAML invalide) : mets-la entre guillemets');
    });

    it('chaque « npm run X » du workflow existe dans package.json', async function () {
      const lines = await loadWorkflow();
      const scripts = JSON.parse(await (await fetch('../package.json', { cache: 'no-store' })).text()).scripts || {};
      const used = lines.map(line => line.match(/\bnpm run ([\w:-]+)/)).filter(Boolean).map(match => match[1]);
      assertTrue(used.length >= 2, 'le workflow lance au moins deux scripts npm');
      used.forEach(name => assertTrue(Object.prototype.hasOwnProperty.call(scripts, name), `« npm run ${name} » n'existe pas dans package.json`));
      assertTrue(used.includes('parcours:portable'), 'le parcours à 1000 px tourne en CI');
    });
  });
})();
