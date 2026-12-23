/**
 * Non-regression suite : le code couleur unique (orange = souci, bleu = sélection / modification, gris = le reste, vert = validé) vaut AUSSI hors Finance — 17/12/2026.
 *
 * Audit approfondi, constat F4 : le Kanban, l'Administratif et l'Installation des fonds sortaient du code (rouge pour « À qualifier » et pour les dates de début, orange pour le lieu « AUTRE »,
 * violet pour la pastille « Convention »). Antoine a choisi de l'appliquer partout (carte du 17/12).
 *
 * Le test pose chaque pastille / puce / marqueur dans tous ses états, avec les VRAIES feuilles de style, et mesure la couleur CALCULÉE par le navigateur (texte, fond, trait) :
 *   - jamais de rouge ni de violet ;
 *   - une CATÉGORIE (le lieu DIESE / AUTRE, une convention) n'est jamais orange : l'orange dit un souci, une catégorie est bleue (choisie) ou grise (le reste) ;
 *   - un SOUCI (À qualifier, date urgente ou à surveiller, alerte d'installation, nombre d'alertes) est orange, jamais gris ni rouge.
 * Le parcours (`tests/run-parcours.js`, règle `couleur`) fait la même mesure sur les vraies pages avec des données réalistes.
 */
(function () {
  'use strict';

  const SHEETS = ['../style.css', '../css/theme.css', '../css/administratif.css', '../css/installation.css', '../css/dashboard.css', '../css/instances.css'];

  // Teinte (0-360), saturation et opacité d'une couleur `rgb()` / `rgba()` calculée ; null si transparente ou sans couleur (gris, blanc, noir).
  function hueOf(css) {
    const m = String(css).match(/rgba?\(([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:[ ,/]+([\d.]+))?\)/);
    if (!m) return null;
    const alpha = m[4] === undefined ? 1 : Number(m[4]);
    if (alpha < 0.2) return null;
    const r = Number(m[1]) / 255, g = Number(m[2]) / 255, b = Number(m[3]) / 255, max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    if (d < 0.12) return null;
    let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h = Math.round(h * 60); if (h < 0) h += 360;
    const l = (max + min) / 2, s = d / (1 - Math.abs(2 * l - 1));
    return { h, s };
  }
  const isRed = c => !!c && c.s >= 0.25 && (c.h >= 345 || c.h < 12);
  const isViolet = c => !!c && c.s >= 0.25 && c.h >= 250 && c.h < 335;
  const isOrange = c => !!c && c.s >= 0.25 && c.h >= 12 && c.h < 50;
  const paint = el => { const cs = getComputedStyle(el); return { texte: hueOf(cs.color), fond: hueOf(cs.backgroundColor), trait: parseFloat(cs.borderTopWidth) > 0 ? hueOf(cs.borderTopColor) : null, barre: hueOf((cs.boxShadow.match(/rgba?\([^)]+\)/) || [''])[0]) }; };
  const describe_ = p => Object.keys(p).filter(k => p[k]).map(k => `${k} ${p[k].h}°/${p[k].s.toFixed(2)}`).join(', ') || 'gris';

  describe('Code couleur unique hors Finance : rien de rouge ni de violet, une catégorie n\'est jamais orange (audit F4, 17/12/2026)', function () {
    let links = [], box = null;
    async function withSheets(fn) {
      try {
        for (const href of SHEETS) await new Promise(resolve => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href + '?col=' + Date.now(); l.onload = l.onerror = resolve; document.head.appendChild(l); links.push(l); });
        box = document.createElement('div'); box.id = 'couleur-hors-finance'; box.style.cssText = 'position:absolute;left:0;top:0;width:900px;background:#fff;z-index:9999'; document.body.appendChild(box);
        await fn(box);
      } finally { if (box) box.remove(); links.forEach(l => l.remove()); links = []; box = null; }
    }
    const probe = (root, html) => { const holder = document.createElement('div'); holder.innerHTML = html; root.appendChild(holder); return holder; };

    // Les soucis (orange) et les catégories (bleu, gris) : chaque exemple dit ce qu'il est.
    const CASES = () => [
      { what: '« À qualifier » (étiquette de type)', html: '<small class="type-tag is-check">À qualifier</small>', kind: 'souci' },
      { what: '« À qualifier » (étiquette de la page Instances)', html: '<small class="in-type-tag in-is-check">À qualifier</small>', kind: 'souci' },
      { what: 'date de début urgente (Administratif)', html: '<span class="admin-start is-red"><time>01/01/2024</time></span>', kind: 'souci' },
      { what: 'date de début à surveiller (Administratif)', html: '<span class="admin-start is-orange"><time>01/03/2027</time></span>', kind: 'souci' },
      { what: 'puce OPE en alerte (Installation)', html: '<div class="install-zones"><div class="install-card is-diese"><span class="install-chip install-chip-ope is-alert">OPE en alerte</span></div></div>', kind: 'souci', pick: root => root.querySelector('.install-chip-ope') },
      { what: 'étape en alerte (Installation)', html: '<div class="install-zones"><div class="install-ms has-alert"><span class="install-ms-dot">1</span><span class="install-ms-count">2</span></div></div>', kind: 'souci', all: root => Array.from(root.querySelectorAll('.install-ms-dot, .install-ms-count')) },
      { what: 'nombre d\'alertes du Dashboard', html: '<span class="db-alerts-n">50</span>', kind: 'souci' },
      { what: 'pastille « Convention » (Installation)', html: '<button type="button" class="install-chip install-chip-convention">Convention</button>', kind: 'categorie' },
      { what: 'lieu DIESE choisi', html: '<div class="install-zones"><button type="button" class="install-lieu-btn is-diese is-on">DIESE</button></div>', kind: 'categorie', pick: root => root.querySelector('.install-lieu-btn') },
      { what: 'lieu AUTRE choisi', html: '<div class="install-zones"><button type="button" class="install-lieu-btn is-autre is-on">AUTRE</button></div>', kind: 'categorie', pick: root => root.querySelector('.install-lieu-btn') },
      { what: 'carte AUTRE (barre de gauche)', html: '<div class="install-zones"><div class="install-card is-autre">carte</div></div>', kind: 'categorie', pick: root => root.querySelector('.install-card') },
      { what: 'puce OPE d\'une carte AUTRE', html: '<div class="install-zones"><div class="install-card is-autre"><span class="install-chip install-chip-ope">OPE n°OPE-2024-0001</span></div></div>', kind: 'categorie', pick: root => root.querySelector('.install-chip-ope') }
    ];

    it('chaque pastille, puce et marqueur : ni rouge ni violet ; un souci est orange, une catégorie jamais orange', async function () {
      await withSheets(async root => {
        const offenders = [];
        CASES().forEach(item => {
          const holder = probe(root, item.html), targets = item.all ? item.all(holder) : [item.pick ? item.pick(holder) : holder.firstElementChild];
          targets.forEach(target => {
            const p = paint(target), tones = Object.keys(p).filter(k => p[k]).map(k => p[k]);
            if (tones.some(isRed)) offenders.push(`${item.what} : rouge (${describe_(p)})`);
            if (tones.some(isViolet)) offenders.push(`${item.what} : violet (${describe_(p)})`);
            if (item.kind === 'categorie' && tones.some(isOrange)) offenders.push(`${item.what} : orange alors que ce n'est pas un souci (${describe_(p)})`);
            if (item.kind === 'souci' && !tones.some(isOrange)) offenders.push(`${item.what} : un souci doit être orange (${describe_(p)})`);
          });
        });
        assertDeepEqual(offenders, [], 'couleurs hors du code orange / bleu / gris / vert');
      });
    });

    it('le lieu DIESE est bleu et le lieu AUTRE est gris : deux catégories qu\'on distingue sans orange', async function () {
      await withSheets(async root => {
        const diese = probe(root, '<div class="install-zones"><button type="button" class="install-lieu-btn is-diese is-on">DIESE</button></div>').querySelector('button');
        const autre = probe(root, '<div class="install-zones"><button type="button" class="install-lieu-btn is-autre is-on">AUTRE</button></div>').querySelector('button');
        const d = hueOf(getComputedStyle(diese).borderTopColor), a = hueOf(getComputedStyle(autre).borderTopColor);
        assertTrue(getComputedStyle(diese).backgroundColor !== getComputedStyle(autre).backgroundColor, 'deux fonds différents');
        assertTrue(!!d && d.h >= 200 && d.h < 250, 'DIESE : bleu (teinte ' + (d && d.h) + ')');
        assertTrue(!a || a.s < 0.25, 'AUTRE : gris, sans couleur propre (teinte ' + (a && a.h) + ', saturation ' + (a && a.s.toFixed(2)) + ')');
      });
    });

    it('garde-fou du test : une pastille rouge, violette ou une catégorie orange sont bien repérées', async function () {
      await withSheets(async root => {
        const red = probe(root, '<span style="color:rgb(216,67,67)">x</span>').firstElementChild, violet = probe(root, '<span style="background:rgb(109,79,194)">x</span>').firstElementChild, orange = probe(root, '<span style="color:rgb(194,87,12)">x</span>').firstElementChild;
        assertTrue(isRed(paint(red).texte), 'rouge repéré');
        assertTrue(isViolet(paint(violet).fond), 'violet repéré');
        assertTrue(isOrange(paint(orange).texte), 'orange repéré');
      });
    });
  });
  // Le Dashboard (Finance) suit le même code : la recette du fil expert (23/12/2026) a vu une pastille « Différente » rouge dans l'onglet Écarts.
  describe('Code couleur unique, Dashboard : rien de rouge ni de violet, un souci est orange', function () {
    const CASES = [
      '<span class="db-rk is-high">Différente</span>', '<span class="db-rk is-mid">Absente</span>', '<span class="db-rk is-ope">Sans suivi</span>',
      '<button type="button" class="db-chip is-high">Dépassé</button>', '<button type="button" class="db-chip is-mid">À voir</button>', '<button type="button" class="db-chip is-ope">OPE</button>',
      '<div class="db-asum is-ope">Attribué sans suivi</div>', '<div class="db-cons is-over">Consommé</div>',
      '<div class="db-ab"><i class="is-late" style="width:50%"></i></div>', '<div class="db-ab"><i class="is-high" style="width:50%"></i></div>'
    ];

    it('chaque pastille, puce, encadré et barre de souci du Dashboard est orange (ni rouge ni violet)', async function () {
      const links = [];
      const box = document.createElement('div');
      try {
        for (const href of ['../style.css', '../css/theme.css', '../css/dashboard.css']) await new Promise(resolve => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href + '?db=' + Date.now(); l.onload = l.onerror = resolve; document.head.appendChild(l); links.push(l); });
        box.style.cssText = 'position:absolute;left:0;top:0;width:900px;background:#fff;z-index:9999'; document.body.appendChild(box);
        const offenders = [];
        CASES.forEach(html => {
          box.innerHTML = html;
          const el = box.querySelector('i') || box.firstElementChild, tones = Object.values(paint(el)).filter(Boolean);
          if (tones.some(isRed) || tones.some(isViolet)) offenders.push(`${html} : rouge ou violet (${describe_(paint(el))})`);
          if (!tones.some(isOrange)) offenders.push(`${html} : pas orange (${describe_(paint(el))})`);
        });
        assertDeepEqual(offenders, []);
      } finally { box.remove(); links.forEach(l => l.remove()); }
    });

    it('général : aucune couleur rouge ou violette écrite dans la feuille du Dashboard, y compris pour une classe ajoutée demain', async function () {
      const css = (await (await fetch('../css/dashboard.css?scan=' + Date.now())).text()).replace(/\/\*[\s\S]*?\*\//g, '');
      const hexHue = hex => {
        const h = hex.length === 4 ? hex.slice(1).split('').map(c => c + c).join('') : hex.slice(1, 7);
        return hueOf(`rgb(${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)})`);
      };
      const found = (css.match(/#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?\b/g) || []);
      assertTrue(found.length > 20, 'la feuille est bien lue');
      assertDeepEqual(found.filter(hex => isRed(hexHue(hex)) || isViolet(hexHue(hex))), []);
      assertFalse(/var\(--danger/.test(css), 'ni le jeton « danger » (rouge)');
    });
  });
})();
