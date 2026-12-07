/**
 * Non-regression suite : glisser-déposer des points de l'ordre du jour — balayage de TOUTES les positions de dépôt (page Instances, Antoine, 07/12/2026).
 * « Le glisser-déposer pour placer les projets de l'ODJ marche hyper mal : une fois sur deux, rien ne bouge. »
 *
 * Cause trouvée en rejouant des glissements à la vraie souris (Chromium, Playwright) sur tout le volet : les 7 px entre deux cartes (l'endroit que vise justement celui qui veut
 * insérer un point « entre deux »), l'air autour de l'intitulé « En option » et la marge de la liste refusaient le dépôt (le navigateur n'envoie « drop » que si le dernier « dragover » a été annulé),
 * et le repère bleu de la ligne survolée juste avant restait affiché alors que rien ne se passerait. Corrigé : tout point de la liste (à 12 px près) désigne l'élément le plus proche ;
 * ce qui est surligné est exactement ce qui arrive ; le rendu demandé en plein glissement est repoussé au lâcher.
 *
 * Ces tests balaient les positions (une ligne de pixels après l'autre, à plusieurs abscisses) et ciblent, comme le navigateur, `document.elementFromPoint(x, y)` : un nouvel élément de la ligne
 * (bouton, étiquette, espace…) qui refuserait le dépôt serait trouvé ici sans qu'on l'ait prévu.
 */
(function () {
  'use strict';

  const setup = opts => window.__instancesTestSetup(opts);
  const root = () => document.getElementById('instances-root');
  const q = sel => root().querySelector(sel);
  const qa = sel => Array.from(root().querySelectorAll(sel));
  const attrs = a => Object.keys(a || {}).map(k => `[data-${k}="${a[k]}"]`).join('');
  function click(act, a) {
    const el = q(`[data-act="${act}"]` + attrs(a));
    if (!el) throw new Error(`Bouton introuvable : ${act} ${JSON.stringify(a || {})}`);
    fireMouse(el, 'click');
  }
  const step = key => click('step', { v: key });
  const calls = (type, table) => window.__TEST_CALLS__.filter(c => c.type === type && c.table === table);
  const sortKeys = o => Object.keys(o).sort().reduce((r, k) => { r[k] = o[k]; return r; }, {});
  const writes = () => calls('UpdateRecord', 'Instance_Points').map(c => [c.id, sortKeys(c.fields)]).sort((a, b) => a[0] - b[0]);
  const point = id => q(`.in-pt[data-pt="${id}"]`);
  const titles = () => qa('.in-pt .in-ptitle').map(e => e.value);
  const ptRow = (id, seance, ordre, titre, extra) => Object.assign({ id, Seance: seance, Ordre: ordre, Titre: titre, Nature: 'Discussion', Duree_min: 20, Projets: ['L'], Invites: ['L'], Lien_type: '', Lien: '' }, extra || {});

  // Séance n°14 du jeu de suite-instances.js : points 1, 2, 3 ; on ajoute deux sous-points au point 2, un point en option (24) et un point de plus (25). `opts.options: false` : sans point en option
  // (la zone « tout en bas » n'est alors pas la même).
  const SCENE = opts => d => {
    d.Instance_Points.push(ptRow(23, 2, 4, 'Sous-point un', { Parent: 2 }), ptRow(26, 2, 5, 'Sous-point deux', { Parent: 2 }), ptRow(25, 2, 7, 'Un autre point'));
    if (!opts || opts.options !== false) d.Instance_Points.push(ptRow(24, 2, 6, 'Point en option', { En_option: true }));
  };

  async function withLayout(fn, width) {
    const css = await (await fetch('../css/instances.css', { cache: 'no-store' })).text();
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    const host = document.getElementById('app-dom'), before = host.getAttribute('style');
    host.style.cssText = 'display:block;position:absolute;left:0;top:0;width:' + (width || 1100) + 'px';
    const view = document.getElementById('view-instances'), wasHidden = view.classList.contains('hidden');
    view.classList.remove('hidden');
    try { await fn(); } finally {
      window.scrollTo(0, 0);
      view.classList.toggle('hidden', wasHidden);
      if (before == null) host.removeAttribute('style'); else host.setAttribute('style', before);
      style.remove();
    }
  }
  // La liste à l'écran, hors des bandes de 70 px du haut et du bas de la fenêtre où la page défile d'elle-même pendant un glissement : `elementFromPoint` ne voit que ce qui est à l'écran,
  // et un défilement en plein balayage déplacerait les positions visées.
  const showList = () => { const r = q('.in-pts').getBoundingClientRect(); window.scrollTo(0, Math.max(0, window.scrollY + r.top - 100)); };

  const fireDrag = (type, target, x, y, dt) => target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
  const marked = () => qa('.in-drop,.in-drop-after,.in-drop-in').length;
  const refused = () => qa('.in-drop-no').length;
  const SLOT = '.in-pt[data-pt], [data-dropopt], .in-dropend';
  const slotRects = () => qa('.in-pts > *').filter(e => e.matches(SLOT)).map(e => e.getBoundingClientRect()).filter(r => r.height > 0);
  // Les ordonnées à essayer : le haut, le milieu et le bas de chaque élément, les deux bords et le milieu de chaque interstice, et juste en dehors de la liste.
  function interestingYs() {
    const rs = slotRects(), list = q('.in-pts').getBoundingClientRect(), ys = [list.top - 8, list.bottom + 8];
    rs.forEach((r, i) => {
      ys.push(r.top + 2, r.top + r.height / 2, r.bottom - 2);
      const next = rs[i + 1];
      if (next && next.top - r.bottom > 2) ys.push(r.bottom + 1, (r.bottom + next.top) / 2, next.top - 1);
    });
    return ys.map(Math.round);
  }
  const xsOf = () => { const l = q('.in-pts').getBoundingClientRect(); return [l.left + 8, l.left + 70, l.left + l.width * 0.45, l.left + l.width * 0.8, l.right - 30].map(Math.round); };

  describe('Glisser-déposer de l\'ordre du jour — aucune zone morte (balayage des positions)', function () {
    it('à toute hauteur de la liste (à 12 px près) et à toute abscisse, le dépôt reste possible : « dragover » annulé, un seul repère au plus ; hors de la liste : refusé et aucun repère', async function () {
      for (const options of [true, false]) {
        await withLayout(async () => {
          await setup({ rows: SCENE({ options }) });
          step('odj');
          showList();
          const dt = new DataTransfer();
          point(25).querySelector('[data-drag]').dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
          const list = q('.in-pts').getBoundingClientRect(), dead = [], multi = [], kept = [];
          let tried = 0;
          for (let y = Math.ceil(list.top - 12); y <= Math.floor(list.bottom + 12); y += 2) {
            for (const x of xsOf()) {
              const el = document.elementFromPoint(x, y); if (!el || !root().contains(el)) continue;
              tried++;
              const ev = new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y });
              el.dispatchEvent(ev);
              if (!ev.defaultPrevented) dead.push(x + ',' + y + ' ' + el.tagName + '.' + String(el.className).slice(0, 30));
              if (marked() + refused() > 1) multi.push(x + ',' + y);
              if (!ev.defaultPrevented && marked() + refused() > 0) kept.push(x + ',' + y);
            }
          }
          assertTrue(tried > 200, 'le balayage a bien visé la liste (' + tried + ' positions, options : ' + options + ')');
          assertDeepEqual(dead.slice(0, 6), [], 'zones qui refusent le dépôt (options : ' + options + ', ' + dead.length + ' sur ' + tried + ')');
          assertDeepEqual(multi.slice(0, 6), [], 'plus d\'un repère allumé à la fois');
          assertDeepEqual(kept.slice(0, 6), [], 'repère affiché alors que le dépôt est refusé');
          // Bien au-dessus et bien au-dessous de la liste : pas de dépôt, et plus aucun repère
          fireDrag('dragover', point(1), list.left + 70, list.top + 30, dt);
          for (const y of [list.top - 40, list.bottom + 40]) {
            const el = document.elementFromPoint(list.left + 70, y); if (!el) continue;
            const ev = new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: list.left + 70, clientY: y });
            el.dispatchEvent(ev);
            assertFalse(ev.defaultPrevented, 'hors de la liste : pas de dépôt (y = ' + Math.round(y - list.top) + ')');
            assertEqual(marked() + refused(), 0, 'et aucun repère resté de la ligne d\'avant');
          }
        });
      }
    });

    it('ce qui est surligné est ce qui arrive : à chaque position (haut / milieu / bas de chaque élément, chaque interstice), repère allumé ⇔ le dépôt écrit ; refus rouge ⇒ rien d\'écrit', async function () {
      await withLayout(async () => {
        for (const source of [25, 2, 24]) { // un point simple, un point qui porte des sous-points (pas de « centre » : avant / après), un point en option
          let ys = null, cycles = 0;
          const wrong = [];
          for (let k = 0; ys === null || k < ys.length; k++) {
            await setup({ rows: SCENE() });
            step('odj');
            showList();
            const dt = new DataTransfer();
            point(source).querySelector('[data-drag]').dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
            if (ys === null) ys = interestingYs();
            if (k >= ys.length) break;
            const xs = xsOf(), x = xs[k % xs.length], y = ys[k], el = document.elementFromPoint(x, y);
            if (!el || !root().contains(el)) continue;
            window.__TEST_CALLS__.length = 0;
            const over = new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y });
            el.dispatchEvent(over);
            const on = marked(), no = refused();
            el.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
            const w = writes().length;
            cycles++;
            const where = 'source ' + source + ' (' + x + ',' + y + ') ' + el.tagName + '.' + String(el.className).slice(0, 24);
            if (!over.defaultPrevented) { if (on || no || w) wrong.push(where + ' refusé mais repère ' + on + '/' + no + ', écritures ' + w); }
            else if ((on > 0) !== (w > 0)) wrong.push(where + ' repère ' + on + ', écritures ' + w);
            else if (no) wrong.push(where + ' trait rouge de refus (il n\'y a plus de refus)');
            const grip = point(source) && point(source).querySelector('[data-drag]');
            if (grip) grip.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: dt }));
          }
          assertTrue(cycles >= 30, 'assez de positions essayées (source ' + source + ' : ' + cycles + ')');
          assertDeepEqual(wrong.slice(0, 6), [], 'repère et effet divergent (source ' + source + ', ' + wrong.length + ')');
        }
      });
    });
  });

  describe('Glisser-déposer de l\'ordre du jour — où tombe un point lâché hors d\'une carte', function () {
    const drag = (id, dt) => point(id).querySelector('[data-drag]').dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    const gapBetween = (a, b) => { const ra = point(a).getBoundingClientRect(), rb = point(b).getBoundingClientRect(); return { y: Math.round((ra.bottom + rb.top) / 2), x: Math.round(ra.left + 70), height: rb.top - ra.bottom }; };

    it('lâché dans l\'interstice entre deux cartes : le point s\'insère exactement entre elles (trait de dépôt, une écriture groupée)', async function () {
      await withLayout(async () => {
        await setup({ rows: SCENE({ options: false }) });
        step('odj');
        showList();
        const dt = new DataTransfer();
        drag(25, dt);
        const g = gapBetween(1, 2);
        assertTrue(g.height >= 4, 'il y a bien un interstice entre les cartes (' + g.height + ' px)');
        const el = document.elementFromPoint(g.x, g.y);
        assertTrue(!!el && !el.closest('.in-pt'), 'le pointeur n\'est sur aucune carte : ' + (el && el.className));
        const over = new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: g.x, clientY: g.y });
        el.dispatchEvent(over);
        assertTrue(over.defaultPrevented, 'l\'interstice accepte le dépôt');
        assertEqual(marked(), 1, 'un trait');
        fireDrag('drop', el, g.x, g.y, dt);
        assertDeepEqual(writes().map(w => w[0]).sort((a, b) => a - b), [2, 3, 25], 'le point 25 passe entre 1 et 2 ; les suivants se décalent');
        await waitFor(() => titles()[1] === 'Un autre point', 'point 25 en deuxième position');
        assertDeepEqual(titles().slice(0, 4), ['Approbation du compte rendu', 'Un autre point', 'INNOVX — jalon', 'Notifications prêtes']);
      });
    });

    it('entre le dernier point chronométré et « En option » : moitié haute = reste chronométré (dernier), moitié basse = passe en option (premier des options)', async function () {
      for (const lower of [false, true]) {
        await withLayout(async () => {
          await setup({ rows: SCENE() });
          step('odj');
          showList();
          const dt = new DataTransfer();
          drag(1, dt);
          const above = point(25).getBoundingClientRect(), head = q('.in-optgh').getBoundingClientRect();
          assertTrue(head.top - above.bottom >= 12, 'un grand vide entre le dernier point et l\'intitulé (' + (head.top - above.bottom) + ' px)');
          const y = Math.round(lower ? head.top - 3 : above.bottom + 3), x = Math.round(above.left + 70), el = document.elementFromPoint(x, y);
          assertTrue(!!el && !el.closest('.in-pt') && !el.closest('.in-optgh'), 'ni sur une carte ni sur l\'intitulé : ' + (el && el.className));
          const over = new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y });
          el.dispatchEvent(over);
          assertTrue(over.defaultPrevented, 'le vide accepte le dépôt');
          fireDrag('drop', el, x, y, dt);
          if (lower) assertTrue(writes().some(w => w[0] === 1 && w[1].En_option === true), 'moitié basse : en option : ' + JSON.stringify(writes()));
          else assertFalse(writes().some(w => w[1].En_option === true), 'moitié haute : toujours chronométré : ' + JSON.stringify(writes()));
          assertTrue(writes().length > 0, 'il se passe quelque chose');
        });
      }
    });

    it('un trait ne reste jamais sur la ligne d\'avant : du centre d\'une ligne (entourée) à l\'interstice, puis hors de la liste, le repère suit le pointeur', async function () {
      await withLayout(async () => {
        await setup({ rows: SCENE({ options: false }) });
        step('odj');
        showList();
        const dt = new DataTransfer();
        drag(25, dt);
        const r = point(1).getBoundingClientRect(), x = Math.round(r.left + 70);
        fireDrag('dragover', point(1), x, Math.round(r.top + r.height / 2), dt);
        assertTrue(point(1).classList.contains('in-drop-in'), 'centre : ligne entourée');
        const g = gapBetween(1, 2), el = document.elementFromPoint(x, g.y);
        fireDrag('dragover', el, x, g.y, dt);
        assertFalse(point(1).classList.contains('in-drop-in'), 'plus entourée une fois dans l\'interstice');
        assertEqual(marked(), 1, 'un seul repère : le trait du nouvel emplacement');
        const out = document.elementFromPoint(x, q('.in-pts').getBoundingClientRect().bottom + 60);
        if (out) { fireDrag('dragover', out, x, q('.in-pts').getBoundingClientRect().bottom + 60, dt); assertEqual(marked() + refused(), 0, 'hors de la liste : aucun repère'); }
      });
    });
  });

  describe('Glisser-déposer de l\'ordre du jour — longue liste', function () {
    it('près du bord haut ou bas de la fenêtre, la page défile d\'elle-même pendant le glissement (une longue liste dépasse l\'écran)', async function () {
      await withLayout(async () => {
        await setup({ rows: SCENE() });
        step('odj');
        window.scrollTo(0, 0);
        const dt = new DataTransfer();
        point(25).querySelector('[data-drag]').dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
        const x = Math.round(q('.in-pts').getBoundingClientRect().left + 70), h = window.innerHeight;
        assertTrue(document.documentElement.scrollHeight > h + 60, 'la page déborde de la fenêtre (' + document.documentElement.scrollHeight + ' px)');
        fireDrag('dragover', document.elementFromPoint(x, h - 15) || root(), x, h - 15, dt);
        assertTrue(window.scrollY > 0, 'près du bas : la page descend (' + window.scrollY + ')');
        const y1 = window.scrollY;
        fireDrag('dragover', document.elementFromPoint(x, 20) || root(), x, 20, dt);
        assertTrue(window.scrollY < y1, 'près du haut : la page remonte (' + y1 + ' → ' + window.scrollY + ')');
      });
    });
  });

  describe('Glisser-déposer de l\'ordre du jour — pas de rendu en plein glissement', function () {
    it('un champ texte modifié juste avant de saisir la poignée (rendu repoussé de 150 ms) ne casse plus le glissement : les zones du bas restent ouvertes, la poignée tenue reste la même, le dépôt marche', async function () {
      await withLayout(async () => {
        await setup({ rows: SCENE() });
        step('odj');
        showList();
        const title = q('.in-pt[data-pt="1"] textarea.in-ptitle');
        title.value = 'Approbation modifiée'; fire(title, 'change'); // écrit avec un rendu repoussé de 150 ms
        const dt = new DataTransfer(), grip = point(25).querySelector('[data-drag]');
        grip.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
        assertTrue(q('.in-pts').classList.contains('in-dragon'));
        await wait(260); // le rendu repoussé « tombe » en plein glissement
        assertTrue(q('.in-pts').classList.contains('in-dragon'), 'les zones « tout en bas » et « en option » sont toujours ouvertes');
        assertTrue(point(25).querySelector('[data-drag]') === grip, 'la poignée tenue n\'a pas été remplacée (le navigateur ne perd pas le glisser)');
        assertTrue(point(25).classList.contains('in-dragging'), 'la carte glissée reste estompée');
        const zone = q('.in-dropopt'), r = zone.getBoundingClientRect(), x = Math.round(r.left + 70), y = Math.round(r.top + r.height / 2);
        fireDrag('dragover', zone, x, y, dt);
        assertTrue(zone.classList.contains('in-drop-after'), 'la zone du bas se surligne');
        fireDrag('drop', zone, x, y, dt);
        await waitFor(() => writes().some(w => w[0] === 25 && w[1].En_option === true), 'point 25 en option');
        await waitFor(() => titles().indexOf('Approbation modifiée') === 0, 'le rendu repoussé a fini par se faire, avec le nouveau titre');
        assertEqual(qa('.in-dragon,.in-dragging,.in-drop,.in-drop-after,.in-drop-in').length, 0, 'plus de marque de glissement');
      });
    });

    it('un glissement abandonné (dragend sans dépôt) fait le rendu qui attendait ; une page restée « en glissement » sans nouvelle de la souris pendant 4 s se redessine quand même', async function () {
      await withLayout(async () => {
        await setup({ rows: SCENE() });
        step('odj');
        const dt = new DataTransfer(), grip = point(25).querySelector('[data-drag]');
        grip.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
        const title = q('.in-pt[data-pt="1"] textarea.in-ptitle');
        title.value = 'Titre pendant le glissement'; fire(title, 'change');
        await wait(260);
        assertTrue(point(1).querySelector('textarea.in-ptitle') === title, 'pas de rendu pendant le glissement');
        grip.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: dt }));
        assertTrue(point(1).querySelector('textarea.in-ptitle') !== title, 'au lâcher, le rendu repoussé est fait');
        assertEqual(point(1).querySelector('textarea.in-ptitle').value, 'Titre pendant le glissement');
        // glissement « fantôme » (dragend jamais reçu) : après 4 s sans dragover, le rendu n'est plus retenu
        const g2 = point(25).querySelector('[data-drag]');
        g2.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
        window.InstancesPage.state.dragAt = Date.now() - 5000;
        const t2 = q('.in-pt[data-pt="2"] textarea.in-ptitle');
        t2.value = 'Plus de glissement'; fire(t2, 'change');
        await waitFor(() => point(2).querySelector('textarea.in-ptitle') !== t2, 'le rendu n\'est plus retenu par un glissement fantôme');
        window.InstancesPage.state.drag = null;
      });
    });
  });
})();
