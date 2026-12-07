/**
 * Non-regression suite : rien ne sort de la fenêtre à 1100 px (largeur d'un widget encastré) — 07/12/2026.
 *
 * Le « parcours » du vrai index.html (tests/run-parcours.js) a mesuré, à 1100 px : le menu « Colonnes » de l'import sortait de 90 px à GAUCHE (ancré à droite de son bouton, qui est à
 * gauche de la barre), le menu « Outils » aussi, et le message d'un geste citant un titre de 150 caractères (« « Plateforme mutualisée… » est mis de côté ») s'étalait sur 1 600 px,
 * poussant « Écrire » à la ligne. Ces tests mesurent les VRAIES feuilles de style (comme tests/suite-subnav.js) avec des données longues ; le parcours rejoue le même contrôle sur
 * tout l'écran, page par page.
 */
(function () {
  'use strict';

  const SHEETS = ['../style.css', '../css/fonts.css', '../css/import-historique.css'];
  const W = 1100;

  // Affiche un morceau de page dans un cadre de 1100 px, avec les vraies feuilles de style et la vraie police du widget (Manrope).
  async function inFrame(html, fn, sheets) {
    const style = document.createElement('style');
    style.textContent = (await Promise.all((sheets || SHEETS).map(async url => (await fetch(url, { cache: 'no-store' })).text()))).join('\n');
    document.head.appendChild(style);
    await Promise.all([500, 600, 700, 800].map(weight => document.fonts.load(`${weight} 13px Manrope`)));
    await document.fonts.ready;
    const host = document.createElement('div');
    host.style.cssText = `position:absolute;left:0;top:0;width:${W}px;overflow:visible`;
    host.innerHTML = html;
    document.body.appendChild(host);
    try { await fn(host); } finally { host.remove(); style.remove(); }
  }
  const rect = el => el.getBoundingClientRect();
  const LONG = 'Plateforme mutualisée d\'ingénierie biomédicale et de valorisation des données de santé issues des cohortes régionales du Sud-Ouest, volet transfert vers les entreprises innovantes';

  describe('Import UB Invest à 1100 px — les menus et le message du pied de page restent dans la fenêtre', function () {
    it('« Colonnes » et « Outils » (boutons à gauche de la barre) ouvrent leur menu vers la droite : il ne sort pas à gauche de la fenêtre', async function () {
      const bar = `<div class="project-filters ih-bar" style="padding-left:130px">
        <span class="ih-tools" id="t1"><button type="button" class="btn btn-secondary">Colonnes</button><div class="ih-menu ih-menu-cols" id="m1" role="menu"><button class="ih-item" type="button">Description UB Invest</button><button class="ih-item" type="button">Commentaire ligne OPE</button></div></span>
        <span class="ih-tools" id="t2"><button type="button" class="btn btn-secondary">Outils</button><div class="ih-menu" id="m2" role="menu"><button class="ih-item" type="button">Charger un autre fichier</button></div></span></div>`;
      await inFrame(bar, host => {
        ['m1', 'm2'].forEach(id => {
          const menu = host.querySelector('#' + id), r = rect(menu), button = rect(menu.parentElement.querySelector('button'));
          assertTrue(r.left >= 0, `${id} : bord gauche à ${Math.round(r.left)} px (hors de la fenêtre)`);
          assertTrue(r.right <= W, `${id} : bord droit à ${Math.round(r.right)} px pour ${W}`);
          assertTrue(Math.abs(r.left - button.left) <= 1, `${id} : aligné sur le bord gauche de son bouton (${Math.round(r.left)} / ${Math.round(button.left)})`);
        });
      });
    });

    it('le message d\'un geste qui cite un titre de 150 caractères se tronque (ellipse, texte entier au survol) : « Écrire » reste sur la même ligne, dans la fenêtre', async function () {
      const text = `« ${LONG} » est mis de côté : catégorie « Plus tard », pas écrit (Ctrl+Z pour annuler).`;
      const bar = `<div class="ih-actions-bar" style="display:flex;gap:12px;padding:12px;align-items:center"><div class="ih-left"><b>30 projets</b><button class="btn btn-secondary" type="button">Prochaine ↓</button></div>
        <div class="ih-right"><span class="ih-note is-flash" title="${text.replace(/"/g, '&quot;')}">${text}</span><button type="button" class="btn btn-primary" id="w">Écrire 17 projets…</button></div></div>`;
      await inFrame(bar, host => {
        const note = host.querySelector('.ih-note'), button = host.querySelector('#w');
        assertTrue(rect(note).right <= W, `le message finit à ${Math.round(rect(note).right)} px pour ${W}`);
        assertTrue(rect(button).right <= W, 'le bouton « Écrire » est dans la fenêtre');
        const right = host.querySelector('.ih-right');
        assertTrue(rect(right).right <= W + 1, `le bloc du message et de « Écrire » finit à ${Math.round(rect(right).right)} px pour ${W} (il ne prend pas la largeur du texte entier)`);
        assertTrue(rect(right).width < 800, `le bloc ne mesure que ${Math.round(rect(right).width)} px`);
        assertTrue(Math.abs(rect(button).top - rect(note).top) < 40, 'le bouton reste sur la ligne du message (pas renvoyé en dessous)');
        assertEqual(getComputedStyle(note).textOverflow, 'ellipsis', 'tronqué par une ellipse');
        assertTrue(note.scrollWidth > note.clientWidth, 'le texte est bien plus long que la place : il est tronqué, pas raccourci');
        assertTrue(!!note.title && note.title.includes('Plateforme mutualisée'), 'le texte entier se lit au survol');
        assertTrue(rect(note).width <= 520.5, 'largeur bornée');
      });
    });

    it('un message court n\'est pas tronqué ni élargi pour rien', async function () {
      const bar = `<div class="ih-actions-bar"><div class="ih-right"><span class="ih-note is-flash">↶ Annulé : choix de tri.</span><button type="button" class="btn btn-primary" id="w">Écrire</button></div></div>`;
      await inFrame(bar, host => {
        const note = host.querySelector('.ih-note');
        assertTrue(note.scrollWidth <= note.clientWidth + 1, 'rien de coupé');
        assertTrue(rect(note).width < 300, 'prend la place de son texte seulement');
      });
    });

    it('la pastille « Dossier » du contrôle de gestion : un titre de 150 caractères se tronque, le lien « Tout afficher » reste entier et cliquable', async function () {
      const bar = `<div class="project-filters ih-bar"><span class="ih-dossier"><span class="ih-dossier-name" title="Dossier « ${LONG} »">Dossier « ${LONG} »</span><button type="button" class="ih-link" data-ih-clear-filters>Tout afficher</button></span></div>`;
      await inFrame(bar, host => {
        const pill = host.querySelector('.ih-dossier'), link = host.querySelector('.ih-link'), name = host.querySelector('.ih-dossier-name');
        assertTrue(rect(link).right <= rect(pill).right + 1 && rect(link).left >= rect(pill).left, 'le lien est dans la pastille');
        assertTrue(link.scrollWidth <= link.clientWidth + 1, '« Tout afficher » n\'est pas rogné');
        assertTrue(name.scrollWidth > name.clientWidth, 'c\'est le nom qui est tronqué');
        assertEqual(getComputedStyle(name).textOverflow, 'ellipsis');
        const hit = document.elementFromPoint(rect(link).left + rect(link).width / 2, rect(link).top + rect(link).height / 2);
        assertTrue(hit === link || link.contains(hit), 'un clic atteint bien le lien');
      });
    });
  });

  describe('Finance : un seul vocabulaire de couleur — « À qualifier » est orange, jamais rouge', function () {
    it('l\'étiquette « À qualifier » prend l\'orange des soucis sur le Dashboard, le contrôle de gestion, la page OPE et l\'import ; elle garde son style ailleurs (Kanban)', async function () {
      const html = `<span id="view-dashboard"><small class="type-tag is-check">À qualifier</small></span><span id="view-controle-gestion"><small class="type-tag is-check">À qualifier</small></span>
        <span id="view-ope"><small class="type-tag is-check">À qualifier</small></span><span id="view-import-historique"><small class="type-tag is-check">À qualifier</small></span>
        <span id="view-projects"><small class="type-tag is-check">À qualifier</small></span>`;
      await inFrame(html, host => {
        const color = id => getComputedStyle(host.querySelector(`#${id} .type-tag`)).color;
        const orange = (() => { const probe = document.createElement('i'); probe.style.color = 'var(--warning)'; host.appendChild(probe); const c = getComputedStyle(probe).color; probe.remove(); return c; })();
        ['view-dashboard', 'view-controle-gestion', 'view-ope', 'view-import-historique'].forEach(id => assertEqual(color(id), orange, `${id} : orange`));
        assertTrue(color('view-projects') !== orange, 'Kanban : style inchangé');
        const [r, g, b] = color('view-dashboard').match(/\d+/g).map(Number);
        assertTrue(r > g && g > b && g > 60, 'c\'est bien un orange (pas un rouge) : ' + color('view-dashboard'));
      });
    });
  });
})();
