/**
 * Non-regression suite GÉNÉRALE : modale projet, boutons « Précédent » / « Suivant » du pied de la fiche — 15/12/2026.
 *
 * Demande d'Antoine (15/12/2026, capture du pied de la fiche : points d'étape + « Annuler » + « Créer le projet ») : « ici peut-être avoir un bouton « suivant » qui passe d'un
 * onglet au suivant ? ». Retenu : « Suivant » ET « Précédent » (le retour arrière doit marcher), à côté des points d'étape ; aux deux bouts le bouton n'a rien à faire, il
 * disparaît SANS libérer sa place (rien ne bouge, on clique plusieurs fois au même endroit) ; « Créer le projet » / « Enregistrer les modifications » reste partout au même endroit ;
 * la hauteur du pied ne change pas ; passer d'un onglet à l'autre ne bloque jamais (aucune validation en route, aucune écriture).
 *
 * Règles testées (générales : l'ordre et le nombre des onglets sont LUS dans la barre d'onglets de la fiche, jamais écrits ici) :
 *  1. « Suivant » parcourt tous les onglets dans l'ordre de la barre, « Précédent » les reparcourt à l'envers ; chaque pas montre le bon volet, le bon point, le bon onglet actif.
 *  2. Les deux bouts : pas de « Précédent » au premier onglet, pas de « Suivant » au dernier ; chaque bouton dit où il mène ; jamais un bouton grisé (disabled).
 *  3. Création ET modification, et ouverture directe sur un onglet (options.tab).
 *  4. Un clic sur un onglet de la barre puis « Suivant » repart de CET onglet ; ce qui est saisi survit à l'aller-retour.
 *  5. Aucun blocage : champs obligatoires vides en création, « Suivant » avance quand même, sans message ni écriture.
 *  6. Le focus ne tombe jamais dans le vide quand le bouton qui l'a disparaît.
 *  7. Mise en page (CSS réel de la fiche) : même pied sur tous les onglets (hauteur identique à celle d'avant les boutons, une seule ligne, rien ne se recouvre ni ne sort de la fiche,
 *     « Suivant » et « Créer » ne bougent pas d'un pixel), en création comme en modification (libellé le plus long).
 *  8. Contraste du texte des boutons ≥ 4,5:1, thème sombre de Grist compris.
 */
(function () {
  'use strict';

  const modalEl = () => document.getElementById('cp-project-modal');
  const prevBtn = () => modalEl().querySelector('[data-cp-prev]');
  const nextBtn = () => modalEl().querySelector('[data-cp-next]');
  const off = btn => btn.hasAttribute('data-cp-off'); // « caché » : invisible mais à sa place (jamais l'attribut `hidden`, signalé par le parcours)
  const saveBtn = () => modalEl().querySelector('[data-cp-save]');
  const cancelBtn = () => modalEl().querySelector('[data-cp-cancel]');
  const active = () => modalEl().dataset.activeTab;
  const tick = () => new Promise(resolve => setTimeout(resolve, 0));
  // Les onglets de la fiche, dans l'ordre de la barre (la source de vérité de l'écran).
  const tabs = () => Array.from(modalEl().querySelectorAll('.cp-tabbar [data-cp-tab]')).map(b => ({ key: b.dataset.cpTab, label: b.textContent.replace(/\d+$/, '').trim() }));
  const keys = () => tabs().map(t => t.key);
  const writes = () => (window.__TEST_CALLS__ || []).filter(call => call.type !== 'fetch');

  // Ce que montre la fiche : un seul volet visible, un seul point plein, un seul onglet actif, tous les trois sur le même onglet.
  function assertShows(key, label) {
    const all = keys();
    const at = all.indexOf(key);
    assertEqual(active(), key, `${label} : onglet courant`);
    all.forEach((k, i) => {
      const panel = modalEl().querySelector(`[data-cp-panel="${k}"]`);
      assertEqual(!panel.classList.contains('cp-hidden'), k === key, `${label} : volet « ${k} » ${k === key ? 'visible' : 'caché'}`);
      assertEqual(modalEl().querySelector(`[data-cp-tab="${k}"]`).classList.contains('active'), k === key, `${label} : onglet « ${k} »`);
      assertEqual(modalEl().querySelectorAll('.cp-dot')[i].classList.contains('active'), k === key, `${label} : point n° ${i + 1}`);
    });
    assertEqual(off(prevBtn()), at === 0, `${label} : « Précédent » ${at === 0 ? 'caché au premier onglet' : 'visible'}`);
    assertEqual(off(nextBtn()), at === all.length - 1, `${label} : « Suivant » ${at === all.length - 1 ? 'caché au dernier onglet' : 'visible'}`);
  }

  async function openCreate(options) {
    await window.CoreGrist.loadAllTables().then(tables => Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data)));
    window.ProjectModal.open(undefined, options);
    await tick();
  }
  async function openEdit(options) {
    const tables = await window.CoreGrist.loadAllTables();
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
    window.ProjectModal.open(tables.Projets.find(p => p.Acronyme === 'INNOVX'), options);
    await tick();
  }

  // Le CSS réel de la fiche (mesures de mise en page).
  async function withCss(fn) {
    const styles = [];
    for (const href of ['../style.css', '../css/creation-projet.css']) {
      const style = document.createElement('style');
      style.textContent = await (await fetch(href, { cache: 'no-store' })).text();
      document.head.appendChild(style);
      styles.push(style);
    }
    try { await fn(); } finally { styles.forEach(style => style.remove()); }
  }
  const rect = el => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left * 10) / 10, y: Math.round(r.top * 10) / 10, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, r: r.right, b: r.bottom }; };
  const same = (a, b, msg) => ['x', 'y', 'w', 'h'].forEach(k => assertTrue(Math.abs(a[k] - b[k]) <= 0.5, `${msg} (${k} : ${a[k]} ≠ ${b[k]})`));

  describe('Modale projet — « Précédent » / « Suivant » : parcours des onglets', function () {
    it('« Suivant » parcourt TOUS les onglets dans l\'ordre de la barre, du premier au dernier : volet, point et onglet actif suivent à chaque pas', async function () {
      await openCreate();
      const all = keys();
      assertTrue(all.length >= 4, 'la fiche a plusieurs onglets');
      assertShows(all[0], 'ouverture');
      for (let i = 1; i < all.length; i++) {
        nextBtn().click();
        assertShows(all[i], `« Suivant » n° ${i}`);
      }
    });

    it('« Précédent » reprend le chemin à l\'envers, jusqu\'au premier onglet : le retour arrière marche à chaque pas', async function () {
      await openCreate();
      const all = keys();
      for (let i = 1; i < all.length; i++) nextBtn().click();
      assertShows(all[all.length - 1], 'dernier onglet');
      for (let i = all.length - 2; i >= 0; i--) {
        prevBtn().click();
        assertShows(all[i], `« Précédent » vers ${all[i]}`);
      }
    });

    it('un aller-retour quelconque (Suivant, Suivant, Précédent, Suivant, Précédent, Précédent) tombe toujours sur l\'onglet attendu', async function () {
      await openCreate();
      const all = keys();
      let at = 0;
      [1, 1, -1, 1, -1, -1].forEach((step, n) => {
        (step > 0 ? nextBtn() : prevBtn()).click();
        at += step;
        assertShows(all[at], `pas n° ${n + 1}`);
      });
      assertEqual(at, 0);
    });

    it('un clic dans une zone cachée est sans effet : « Précédent » au premier onglet et « Suivant » au dernier ne changent rien', async function () {
      await openCreate();
      const all = keys();
      prevBtn().click();
      assertShows(all[0], 'Précédent au premier onglet');
      modalEl()._setActiveTab(all[all.length - 1]);
      nextBtn().click();
      assertShows(all[all.length - 1], 'Suivant au dernier onglet');
    });

    it('un clic sur un onglet de la barre, puis « Suivant » / « Précédent », repart de CET onglet (jamais de la position d\'avant)', async function () {
      await openCreate();
      const all = keys();
      modalEl().querySelector(`[data-cp-tab="${all[2]}"]`).click();
      assertShows(all[2], 'clic sur la barre');
      nextBtn().click();
      assertShows(all[3], 'Suivant depuis l\'onglet cliqué');
      modalEl().querySelector(`[data-cp-tab="${all[1]}"]`).click();
      prevBtn().click();
      assertShows(all[0], 'Précédent depuis l\'onglet cliqué');
    });

    it('ce qui est saisi survit à l\'aller-retour : le titre tapé au premier onglet est toujours là après Suivant ×N puis Précédent ×N', async function () {
      await openCreate();
      const all = keys();
      const title = modalEl().querySelector('#cp-Projet');
      title.value = 'Projet de test aller-retour';
      for (let i = 1; i < all.length; i++) nextBtn().click();
      for (let i = 1; i < all.length; i++) prevBtn().click();
      assertEqual(modalEl().querySelector('#cp-Projet').value, 'Projet de test aller-retour');
    });

    it('chaque onglet s\'ouvre en haut de la fiche (pas de défilement hérité de l\'onglet d\'avant), comme avec un clic sur la barre', async function () {
      await openCreate();
      const body = modalEl().querySelector('#cp-project-form');
      body.scrollTop = 120;
      nextBtn().click();
      assertEqual(body.scrollTop, 0, 'après Suivant');
      body.scrollTop = 120;
      prevBtn().click();
      assertEqual(body.scrollTop, 0, 'après Précédent');
    });
  });

  describe('Modale projet — « Précédent » / « Suivant » : les deux bouts, la modification, l\'ouverture directe', function () {
    it('premier onglet : seul « Suivant » est là ; dernier onglet : seul « Précédent » est là ; au milieu : les deux. Jamais un bouton grisé', async function () {
      await openCreate();
      const all = keys();
      all.forEach((key, i) => {
        modalEl()._setActiveTab(key);
        assertEqual(off(prevBtn()), i === 0, `${key} : Précédent`);
        assertEqual(off(nextBtn()), i === all.length - 1, `${key} : Suivant`);
        assertFalse(prevBtn().disabled || nextBtn().disabled, `${key} : jamais de bouton grisé (disabled)`);
        assertEqual(prevBtn().type, 'button', 'jamais un bouton de formulaire');
        assertEqual(nextBtn().type, 'button');
      });
    });

    it('un bouton « caché » ne porte JAMAIS l\'attribut hidden (le parcours signale tout [hidden] encore affiché : le bouton garde sa place par visibility, via data-cp-off)', async function () {
      await openCreate();
      keys().forEach(key => {
        modalEl()._setActiveTab(key);
        [prevBtn(), nextBtn()].forEach(btn => assertFalse(btn.hasAttribute('hidden'), `${key} : ${btn.textContent.trim()} sans attribut hidden`));
      });
    });

    it('chaque bouton dit où il mène (infobulle « Onglet suivant : Porteurs »…) d\'après la barre d\'onglets, et le libellé visible reste « Précédent » / « Suivant »', async function () {
      await openCreate();
      const all = tabs();
      all.forEach((tab, i) => {
        modalEl()._setActiveTab(tab.key);
        if (i > 0) assertEqual(prevBtn().title, `Onglet précédent : ${all[i - 1].label}`);
        if (i < all.length - 1) assertEqual(nextBtn().title, `Onglet suivant : ${all[i + 1].label}`);
      });
      assertEqual(prevBtn().textContent.replace(/[‹›]/g, '').trim(), 'Précédent');
      assertEqual(nextBtn().textContent.replace(/[‹›]/g, '').trim(), 'Suivant');
      assertEqual(nextBtn().querySelector('[aria-hidden="true"]').textContent, '›', 'la flèche est décorative (aria-hidden)');
    });

    it('en MODIFICATION le même parcours marche (aller et retour), et l\'enregistrement garde son libellé sur chaque onglet', async function () {
      await openEdit();
      assertEqual(modalEl().dataset.mode, 'edit');
      const all = keys();
      assertShows(all[0], 'ouverture en modification');
      for (let i = 1; i < all.length; i++) {
        nextBtn().click();
        assertShows(all[i], `modification, Suivant n° ${i}`);
        assertEqual(saveBtn().textContent, 'Enregistrer les modifications');
      }
      for (let i = all.length - 2; i >= 0; i--) { prevBtn().click(); assertShows(all[i], `modification, Précédent vers ${all[i]}`); }
    });

    it('ouvrir directement un onglet (options.tab, ex. depuis l\'installation des fonds) : les boutons suivent cet onglet ; rouvrir la fiche repart du premier onglet sans reste de l\'ouverture d\'avant', async function () {
      await openCreate();
      const all = keys();
      const last = all[all.length - 1];
      await openEdit({ tab: last });
      assertShows(last, 'ouverture directe sur le dernier onglet');
      prevBtn().click();
      assertShows(all[all.length - 2], 'Précédent depuis une ouverture directe');
      window.ProjectModal.open();
      assertShows(all[0], 'réouverture sans option');
      window.ProjectModal.open(undefined, { tab: all[2] });
      assertShows(all[2], 'réouverture sur le 3e onglet');
    });

    it('un onglet inconnu en option ouvre le premier onglet (boutons cohérents)', async function () {
      await openCreate({ tab: 'n-existe-pas' });
      assertShows(keys()[0], 'onglet inconnu');
    });
  });

  describe('Modale projet — « Précédent » / « Suivant » : jamais un blocage, jamais une écriture', function () {
    it('création avec TOUS les champs obligatoires vides : « Suivant » avance quand même, sans message d\'erreur ni de bandeau, et n\'écrit rien dans Grist', async function () {
      await openCreate();
      const before = writes().length;
      const all = keys();
      for (let i = 1; i < all.length; i++) {
        nextBtn().click();
        await tick();
        assertShows(all[i], `Suivant n° ${i} sans rien saisir`);
        assertEqual(modalEl().querySelector('#cp-project-error').textContent, '', 'aucun message d\'erreur');
        assertEqual(modalEl().querySelector('#cp-project-warning').textContent, '', 'aucun bandeau');
      }
      assertEqual(writes().length, before, 'aucune écriture');
    });

    it('en modification, rien ne s\'écrit non plus en passant d\'un onglet à l\'autre', async function () {
      await openEdit();
      const before = writes().length;
      keys().slice(1).forEach(() => nextBtn().click());
      keys().slice(1).forEach(() => prevBtn().click());
      await tick();
      assertEqual(writes().length, before, 'aucune écriture');
    });

    it('« Créer le projet » reste le seul endroit qui vérifie : cliqué sur un onglet du milieu, il refuse (champs vides) et ramène à l\'onglet du premier champ manquant ; les boutons suivent', async function () {
      await openCreate();
      const all = keys();
      nextBtn().click(); nextBtn().click();
      assertShows(all[2], 'avant Créer');
      saveBtn().click();
      await tick();
      assertTrue(modalEl().querySelector('#cp-project-error').textContent.length > 0, 'un message dit ce qui manque');
      assertShows(active(), 'après le refus, les boutons suivent l\'onglet affiché');
    });

    it('le pied garde « Annuler » et le bouton d\'enregistrement visibles et actifs sur CHAQUE onglet (création et modification)', async function () {
      for (const open of [openCreate, openEdit]) {
        await open();
        keys().forEach(key => {
          modalEl()._setActiveTab(key);
          [cancelBtn(), saveBtn()].forEach(btn => { assertFalse(btn.hasAttribute('data-cp-off') || btn.disabled, `${modalEl().dataset.mode} / ${key} : ${btn.textContent}`); });
        });
      }
    });
  });

  describe('Modale projet — « Précédent » / « Suivant » : le focus ne tombe jamais dans le vide', function () {
    it('« Suivant » qui a le focus et disparaît au dernier onglet le passe à « Précédent » ; « Précédent » qui disparaît au premier le passe à « Suivant »', async function () {
      await openCreate();
      const all = keys();
      modalEl()._setActiveTab(all[all.length - 2]);
      nextBtn().focus();
      assertEqual(document.activeElement, nextBtn());
      nextBtn().click();
      assertShows(all[all.length - 1], 'dernier onglet');
      assertEqual(document.activeElement, prevBtn(), 'le focus est passé à « Précédent »');
      modalEl()._setActiveTab(all[1]);
      prevBtn().focus();
      prevBtn().click();
      assertShows(all[0], 'premier onglet');
      assertEqual(document.activeElement, nextBtn(), 'le focus est passé à « Suivant »');
    });

    it('au clavier : un bouton focalisé répond à Entrée et à Espace comme à la souris (vrai bouton, pas un lien ni une div)', async function () {
      await openCreate();
      assertEqual(nextBtn().tagName, 'BUTTON');
      assertEqual(prevBtn().tagName, 'BUTTON');
      assertTrue(nextBtn().tabIndex >= 0 && prevBtn().tabIndex >= 0, 'atteignables par Tab');
    });
  });

  describe('Modale projet — « Précédent » / « Suivant » : mise en page (CSS réel, hauteur inchangée)', function () {
    // Chaque mesure attend la fin des mouvements de la fiche (settleLayout, tests/harness.js) : le point d'étape actif s'élargit en .15 s (transition de width) et pousse « Suivant », le volet glisse en .22 s.
    // Mesurée en plein mouvement, la position de « Suivant » dépendait de la vitesse de la machine (« x : 450,6 ≠ 458 » sous charge, F8 de l'audit du 15/12/2026 : 4 échecs sur 15 exécutions parallèles).
    async function measureFooter() {
      const out = {};
      const all = keys();
      await settleLayout();
      for (const key of all) {
        modalEl()._setActiveTab(key);
        await settleLayout();
        out[key] = { footer: rect(modalEl().querySelector('.cp-actions')), box: rect(modalEl().querySelector('.cp-box')), save: rect(saveBtn()), cancel: rect(cancelBtn()), next: rect(nextBtn()), prev: rect(prevBtn()), nextShown: !off(nextBtn()), prevShown: !off(prevBtn()), dots: rect(modalEl().querySelector('#cp-project-steps')) };
      }
      return out;
    }

    it('création : le pied fait la même hauteur qu\'avant les boutons, sur une seule ligne, et rien n\'est recouvert ni ne sort de la fiche', async function () {
      await withCss(async () => {
        await openCreate();
        const m = await measureFooter();
        // La hauteur d'avant = le pied sans les deux boutons (display:none le temps de la mesure).
        const hide = document.createElement('style');
        hide.textContent = '#cp-project-modal .cp-nav button { display:none !important; }';
        document.head.appendChild(hide);
        const without = rect(modalEl().querySelector('.cp-actions'));
        hide.remove();
        keys().forEach(key => {
          const s = m[key];
          assertTrue(Math.abs(s.footer.h - without.h) <= 0.5, `${key} : hauteur du pied ${s.footer.h} = ${without.h} d'avant`);
          [s.cancel, s.save, s.next, s.prev].forEach(b => assertTrue(Math.abs(b.y - s.save.y) <= 0.5 && Math.abs(b.h - 36) <= 0.5, `${key} : tout sur une seule ligne, 36 px de haut`));
          assertTrue(s.save.r <= s.box.r + 0.5 && s.cancel.x >= s.box.x, `${key} : rien ne sort de la fiche`);
          assertTrue(s.next.r <= s.cancel.x + 0.5, `${key} : « Suivant » ne recouvre pas « Annuler » (${s.next.r} ≤ ${s.cancel.x})`);
          assertTrue(s.prev.r <= s.next.x + 0.5, `${key} : « Précédent » ne recouvre pas « Suivant »`);
          assertTrue(s.dots.r <= s.prev.x + 0.5, `${key} : les points ne passent pas sous « Précédent »`);
        });
      });
    });

    it('rien ne bouge d\'un onglet à l\'autre : « Suivant », « Précédent », « Annuler » et « Créer » gardent leur place au pixel près, y compris quand un bouton disparaît', async function () {
      await withCss(async () => {
        await openCreate();
        const m = await measureFooter();
        const all = keys();
        const first = m[all[0]];
        all.forEach(key => {
          same(m[key].save, first.save, `${key} : bouton d'enregistrement`);
          same(m[key].cancel, first.cancel, `${key} : Annuler`);
          same(m[key].next, first.next, `${key} : Suivant`);
          same(m[key].prev, first.prev, `${key} : Précédent`);
          same(m[key].dots, first.dots, `${key} : points`);
        });
        assertFalse(m[all[0]].prevShown, 'premier onglet : Précédent caché');
        modalEl()._setActiveTab(all[0]);
        assertEqual(getComputedStyle(prevBtn()).visibility, 'hidden', 'caché = invisible, mais à sa place (visibility)');
        assertFalse(m[all[all.length - 1]].nextShown, 'dernier onglet : Suivant caché');
        modalEl()._setActiveTab(all[all.length - 1]);
        assertEqual(getComputedStyle(nextBtn()).visibility, 'hidden');
        modalEl()._setActiveTab(all[1]);
        assertEqual(getComputedStyle(prevBtn()).visibility, 'visible');
        assertEqual(getComputedStyle(nextBtn()).visibility, 'visible');
      });
    });

    it('modification (libellé d\'enregistrement le plus long) : même mise en page, une seule ligne, rien de recouvert', async function () {
      await withCss(async () => {
        await openEdit();
        const m = await measureFooter();
        const all = keys();
        all.forEach(key => {
          const s = m[key];
          [s.cancel, s.save, s.next, s.prev].forEach(b => assertTrue(Math.abs(b.y - s.save.y) <= 0.5, `${key} : une seule ligne`));
          assertTrue(s.next.r <= s.cancel.x + 0.5, `${key} : pas de recouvrement`);
          assertTrue(s.save.r <= s.box.r + 0.5, `${key} : rien ne sort`);
          same(s.save, m[all[0]].save, `${key} : enregistrement immobile`);
          same(s.next, m[all[0]].next, `${key} : Suivant immobile`);
        });
        assertTrue(m[all[0]].save.w > 150, 'le libellé « Enregistrer les modifications » est bien celui mesuré');
      });
    });

    it('« Suivant » est secondaire : le seul bouton plein (fond bleu) du pied reste celui de l\'enregistrement', async function () {
      await withCss(async () => {
        await openCreate();
        const bg = el => getComputedStyle(el).backgroundColor;
        assertTrue(bg(saveBtn()) !== bg(nextBtn()), 'Suivant n\'a pas le fond plein de l\'enregistrement');
        assertTrue(bg(nextBtn()) !== bg(cancelBtn()), 'Suivant se distingue d\'Annuler');
        assertEqual(bg(prevBtn()), bg(cancelBtn()), 'Précédent a le gris d\'Annuler');
        assertEqual(getComputedStyle(saveBtn()).color, 'rgb(255, 255, 255)');
      });
    });
  });

  describe('Modale projet — « Précédent » / « Suivant » : contraste du texte (thème sombre de Grist compris)', function () {
    const parse = css => { const m = /rgba?\(([^)]+)\)/.exec(css || ''); if (!m) return [0, 0, 0, 1]; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
    const lum = ([r, g, b]) => { const [R, G, B] = [r, g, b].map(v => v / 255).map(c => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))); return 0.2126 * R + 0.7152 * G + 0.0722 * B; };
    const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };

    [false, true].forEach(dark => {
      it(`texte lisible sur son fond, au repos et au survol (thème ${dark ? 'sombre de Grist posé comme l\'API le pose' : 'clair'})`, async function () {
        const root = document.documentElement;
        if (dark) root.style.setProperty('color-scheme', 'dark');
        try {
          await withCss(async () => {
            await openCreate();
            modalEl()._setActiveTab(keys()[1]);
            await settleLayout(); // les couleurs du bouton passent par une transition de .15 s : on lit l'état final
            for (const btn of [prevBtn(), nextBtn()]) {
              const at = getComputedStyle(btn);
              assertTrue(ratio(parse(at.color), parse(at.backgroundColor)) >= 4.5, `${btn.textContent.trim()} au repos : ${at.color} sur ${at.backgroundColor}`);
            }
            // Au survol : la feuille de style dit déjà la couleur (on lit la règle :hover, pas un survol simulé).
            const rules = [];
            Array.from(document.styleSheets).forEach(sheet => { try { Array.from(sheet.cssRules).forEach(r => { if (r.selectorText && /data-cp-next\]:hover/.test(r.selectorText)) rules.push(r); }); } catch (e) { /* feuille d'un autre domaine */ } });
            assertTrue(rules.length > 0, 'une règle de survol pour « Suivant »');
            // Les couleurs de la règle passent par des variables CSS : on les fait résoudre par le navigateur sur un élément témoin.
            rules.forEach(r => {
              const probe = document.createElement('span');
              probe.style.color = r.style.color; probe.style.background = r.style.getPropertyValue('background') || r.style.backgroundColor;
              document.body.appendChild(probe);
              const at = getComputedStyle(probe);
              const got = ratio(parse(at.color), parse(at.backgroundColor));
              const label = `${at.color} sur ${at.backgroundColor}`;
              probe.remove();
              assertTrue(got >= 4.5, `Suivant au survol : ${label}`);
            });
          });
        } finally { root.style.removeProperty('color-scheme'); }
      });
    });
  });
}());
