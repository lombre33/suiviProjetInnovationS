/**
 * Le mesureur du parcours « nouvel-onglet » (tests/parcours/audit-dom.js + newTabSweep de tests/run-parcours.js).
 *
 * POURQUOI (08/12/2026) : le contrôle « Ctrl+clic a changé la page ou l'onglet de CET onglet » échouait par intermittence (3 parcours sur 5 chez le fil Import), un bouton du
 * sous-header différent à chaque fois (RH, Import UB Invest, OPE, Plan d'engagement). Le Ctrl+clic était bien intercepté (un seul onglet demandé, aucune page ni onglet changé) :
 * c'est le MESUREUR qui était en cause. Il comparait TOUS les marquages aria-… du document avant et après le clic ; or js/app.js pré-rend les pages « à refaire » CACHÉES pendant les
 * temps morts (scheduleIdleRenders, requestIdleCallback) : le Dashboard caché se redessinait (#db-years, puces, SubNav.sync) 24 à 93 ms après le clic, au moment où la page s'apaise.
 * Reproduit en parcours complet (2 sur 5), jamais sur une page seule : c'est le travail de fond laissé par les clics des pages précédentes. Un contrôle qui échoue « parfois » bloque la
 * règle « parcours vert avant de pousser » pour tous les fils : il doit
 *   1. ne regarder que ce qui prouve une navigation : la page affichée, l'onglet de la barre allumé, l'état « en cours » de CHAQUE entrée de navigation AFFICHÉE, une entrée se
 *      reconnaissant à ses attributs data-… et jamais à son texte (« OPE (3) » devient « OPE (4) » sans que personne ait navigué), une page cachée n'y entrant pas ;
 *   2. attendre que le travail de fond soit fini AVANT de photographier l'écran (__waitSettled : pages à refaire pré-rendues, puis écran calme), plutôt qu'une pause fixe ;
 *   3. dire, quand il échoue, ce qui a changé et à quelle heure (__mutSince).
 * Ces tests vérifient la règle générale (n'importe quelle page qui se redessine, affichée ou cachée), pas seulement le cas relevé.
 */
(function () {
  'use strict';

  const byId = id => document.getElementById(id);
  let loading = null;
  // audit-dom.js se charge comme dans le parcours (script simple, aucun eval) ; le journal des changements est arrêté à la fin de la suite.
  function ensureLoaded() {
    if (typeof window.__navState === 'function') return Promise.resolve();
    if (!loading) loading = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.async = false; script.onload = resolve; script.onerror = () => reject(new Error('parcours/audit-dom.js introuvable'));
      script.src = 'parcours/audit-dom.js?run=' + Date.now();
      document.head.appendChild(script);
    });
    return loading;
  }

  // Une page fictive + une barre d'entrées de navigation, les autres pages et onglets du squelette étant mis de côté le temps du test.
  function stage() {
    const host = byId('app-dom'), savedDisplay = host.style.display;
    host.style.display = 'block';                               // le squelette de test est caché : le mesureur ne regarde que ce qui est affiché
    const savedViews = Array.from(document.querySelectorAll('.view')).map(el => [el, el.classList.contains('hidden')]);
    const savedActive = Array.from(document.querySelectorAll('.nav-btn.active'));
    savedViews.forEach(([el]) => el.classList.add('hidden'));
    savedActive.forEach(el => el.classList.remove('active'));
    const bar = document.createElement('div');
    bar.innerHTML = '<button class="nav-btn active" data-view="view-mesure-a" id="btn-mesure-a">Page A</button><button class="nav-btn" data-view="view-mesure-b" id="btn-mesure-b">Page B</button>';
    const pageA = document.createElement('main'); pageA.id = 'view-mesure-a'; pageA.className = 'view';
    const pageB = document.createElement('main'); pageB.id = 'view-mesure-b'; pageB.className = 'view hidden';
    pageA.innerHTML = '<div id="mesure-barre"></div><div id="mesure-contenu"></div>';
    host.append(bar, pageA, pageB);
    const draw = (current, counter) => {                         // la barre du sous-header telle que la page la redessine : mêmes entrées, un compteur dans le texte
      byId('mesure-barre').innerHTML = ['dashboard', 'import', 'ope'].map(key =>
        `<button data-subnav="${key}" aria-current="${key === current ? 'page' : 'false'}">${key === 'ope' ? 'OPE (' + counter + ')' : key}</button>`).join('')
        + `<button class="chip" id="mesure-filtre" aria-pressed="false">Filtre</button>`;
    };
    draw('dashboard', 3);
    return {
      draw, pageA, pageB,
      restore() {
        bar.remove(); pageA.remove(); pageB.remove(); host.style.display = savedDisplay;
        savedViews.forEach(([el, hidden]) => el.classList.toggle('hidden', hidden));
        savedActive.forEach(el => el.classList.add('active'));
      }
    };
  }

  describe('Parcours nouvel-onglet : le mesureur ne prend jamais un redessin pour une navigation (tests/parcours/audit-dom.js)', function () {
    it('une page qui se redessine d\'elle-même (compteur d\'onglet, filtre, contenu, barre refaite) ne change pas l\'état mesuré', async function () {
      await ensureLoaded();
      const s = stage();
      try {
        const before = window.__navState();
        byId('mesure-contenu').innerHTML = '<table><tr><td>lignes lues après coup</td></tr></table>';        // le contenu arrive
        s.draw('dashboard', 4);                                                                              // la barre est refaite : « OPE (3) » devient « OPE (4) »
        byId('mesure-filtre').setAttribute('aria-pressed', 'true');                                          // un filtre qui n'est pas une navigation
        assertEqual(window.__navState(), before, 'redessin, compteur et filtre : aucune navigation');
        s.draw('dashboard', 12);
        byId('mesure-filtre').setAttribute('aria-pressed', 'true');
        assertEqual(window.__navState(), before, 'redessinée une seconde fois : toujours aucune navigation');
      } finally { s.restore(); }
    });

    it('une vraie navigation change l\'état : entrée « en cours » qui bouge, page affichée, onglet de la barre allumé', async function () {
      await ensureLoaded();
      const s = stage();
      try {
        const before = window.__navState();
        s.draw('import', 3);
        assertTrue(window.__navState() !== before, 'l\'entrée « en cours » du sous-header a changé');
        s.draw('dashboard', 3);
        assertEqual(window.__navState(), before, 'revenue à l\'entrée de départ : état identique');
        s.pageA.classList.add('hidden'); s.pageB.classList.remove('hidden');
        assertTrue(window.__navState() !== before, 'une autre page est affichée');
        s.pageB.classList.add('hidden'); s.pageA.classList.remove('hidden');
        assertEqual(window.__navState(), before, 'page de départ rétablie : état identique');
        byId('btn-mesure-a').classList.remove('active'); byId('btn-mesure-b').classList.add('active');
        assertTrue(window.__navState() !== before, 'l\'onglet allumé de la barre a changé');
      } finally { s.restore(); }
    });

    it('__waitQuiet attend que l\'écran se calme : un redessin tardif est attendu, un écran qui ne cesse de bouger rend « faux » au lieu de mesurer', async function () {
      await ensureLoaded();
      const s = stage();
      try {
        s.draw('dashboard', 8);                                                                              // une mutation toute fraîche : le calme se compte depuis CET instant, jamais depuis le reste d'une attente (minuterie en retard sur une machine chargée : 30 ms au lieu de 140 sur la CI)
        const started = performance.now();
        setTimeout(() => s.draw('dashboard', 9), 50);                                                        // la page finit de lire ses données 50 ms plus tard, pendant l'attente
        const quiet = await window.__waitQuiet(100, 2000);
        const waited = performance.now() - started;
        assertTrue(quiet, 'l\'écran a fini par se calmer');
        assertTrue(waited >= 140, 'le redessin tardif (à 50 ms) puis 100 ms de calme ont été attendus : ' + Math.round(waited) + ' ms');
        assertTrue(byId('mesure-barre').textContent.includes('OPE (9)'), 'la mesure vient APRÈS le redessin');
        let tick = 0;
        const timer = setInterval(() => byId('mesure-filtre').setAttribute('aria-pressed', String(tick++ % 2 === 0)), 15);
        try { await wait(40); assertFalse(await window.__waitQuiet(100, 400), 'un écran qui bouge sans cesse n\'est jamais dit calme : la mesure n\'est pas prise pour acquise'); }
        finally { clearInterval(timer); }
        assertTrue(await window.__waitQuiet(60, 1000), 'et une fois les changements arrêtés, il se calme');
      } finally { s.restore(); }
    });

    it('le journal dit quoi a changé et à quelle heure : seulement ce qui suit l\'instant demandé', async function () {
      await ensureLoaded();
      const s = stage();
      try {
        s.draw('dashboard', 3);
        await window.__waitQuiet(60, 1000);
        const t0 = performance.now();
        await wait(20);
        s.draw('ope', 3);
        await window.__waitQuiet(60, 1000);
        const log = window.__mutSince(t0);
        assertTrue(log.length > 0, 'le redessin figure au journal');
        assertTrue(log.every(entry => entry.t >= t0), 'rien d\'avant l\'instant demandé');
        assertTrue(log.some(entry => entry.kind === 'nœuds' && /mesure-barre/.test(entry.where)), 'le journal nomme l\'élément redessiné : ' + JSON.stringify(log.slice(0, 2)));
        s.draw('dashboard', 3);
        await window.__waitQuiet(60, 1000);
        assertTrue(window.__mutSince(performance.now() + 1).length === 0, 'rien après maintenant');
      } finally { s.restore(); }
    });

    it('une page CACHÉE qui se redessine (entrées refaites, marquages posés) ne change pas l\'état mesuré : seul ce qui est affiché compte', async function () {
      await ensureLoaded();
      const s = stage();
      try {
        const before = window.__navState();
        s.pageB.innerHTML = '<div><button data-subnav="rh" aria-pressed="true">RH</button><button data-subnav="plan" aria-current="page">Plan</button><button class="chip" aria-pressed="true">Années</button></div>';
        assertEqual(window.__navState(), before, 'une page cachée qui apparaît dans le DOM avec ses entrées : aucune navigation');
        s.pageB.querySelector('[data-subnav="rh"]').setAttribute('aria-pressed', 'false');
        s.pageB.innerHTML = '';
        assertEqual(window.__navState(), before, 'puis vidée : aucune navigation');
        s.pageB.classList.remove('hidden'); s.pageA.classList.add('hidden');
        assertTrue(window.__navState() !== before, 'affichée, elle devient la page courante : navigation');
      } finally { s.restore(); }
    });

    it('le pré-rendu RÉEL des pages cachées de l\'application (js/app.js, temps morts) ne change pas l\'état mesuré', async function () {
      await ensureLoaded();
      const app = window.SuiviApp;
      assertTrue(app && app.VIEW_RENDERERS && typeof app.renderView === 'function', 'js/app.js expose le rendu des pages');
      const s = stage();
      try {
        byId('mesure-barre').innerHTML = '';                                                                 // pas de faux sous-header : le vrai rendu du Dashboard (SubNav.sync) y poserait ses marquages
        const before = window.__navState();
        Object.keys(app.VIEW_RENDERERS).forEach(viewId => { try { app.renderView(viewId); } catch (err) { /* page sans données dans le squelette de test */ } });
        const after = window.__navState();
        const a = JSON.parse(before), b = JSON.parse(after);
        const diff = b.marks.filter(m => !a.marks.includes(m)).concat(a.marks.filter(m => !b.marks.includes(m)).map(m => 'avant : ' + m));
        assertEqual(diff.join(' ; ') + '|' + a.view + '|' + a.nav, '|' + b.view + '|' + b.nav, 'toutes les pages cachées rendues à la suite : aucune navigation');
      } finally { s.restore(); }
    });

    it('__waitSettled attend la fin du travail de fond de l\'application (pages « à refaire ») avant de rendre la main', async function () {
      await ensureLoaded();
      const app = window.SuiviApp, stale = app.staleViews, tag = 'view-mesure-fantome';
      const s = stage();
      try {
        stale.add(tag);                                                                                      // une page « à refaire » que l'application n'a pas encore pré-rendue
        const started = performance.now();
        setTimeout(() => stale.delete(tag), 150);                                                            // pré-rendue 150 ms plus tard
        const settled = await window.__waitSettled(60, 3000);
        assertTrue(settled, 'le travail de fond a fini : prêt');
        assertTrue(performance.now() - started >= 150, 'la page à refaire a été attendue : ' + Math.round(performance.now() - started) + ' ms');
        assertFalse(stale.has(tag), 'plus rien à refaire');
        stale.add(tag);
        assertFalse(await window.__waitSettled(60, 250), 'une page qui reste « à refaire » rend « faux » au bout du délai : la mesure n\'est pas prise pour acquise');
      } finally { stale.delete(tag); s.restore(); }
    });

    it('le balayage de tests/run-parcours.js attend la fin du travail de fond AVANT de repérer les entrées et AVANT chaque photographie, et dit ce qui a changé', async function () {
      const source = await (await fetch('run-parcours.js', { cache: 'no-store' })).text();
      const sweep = source.slice(source.indexOf('const newTabSweep'), source.indexOf('Aller-retour complet'));
      assertTrue(sweep.length > 500, 'le balayage est lisible dans run-parcours.js');
      assertTrue(sweep.indexOf('__waitSettled') !== -1 && sweep.indexOf('__waitSettled') < sweep.indexOf('__navControls()'), 'la fin du travail de fond est attendue avant de repérer les entrées');
      const photo = sweep.indexOf('const before = await page.evaluate(() => window.__navState())');
      assertTrue(photo !== -1, 'la première photographie est dans le balayage');
      assertTrue(sweep.lastIndexOf('__waitSettled', photo) > sweep.indexOf('for (const control of controls)'), 'la fin du travail de fond est attendue avant la photographie, entrée par entrée');
      assertTrue(sweep.includes('__mutSince') && sweep.includes('journal'), 'un échec nomme ce qui a changé et à quelle heure');
    });
  });

  // Le journal des changements n'a plus lieu d'être une fois la suite finie : il ne ralentit pas les suites suivantes.
  describe('Parcours nouvel-onglet : fin du journal', function () {
    it('le journal des changements est arrêté', async function () {
      if (typeof window.__navState === 'function' && window.__mutObserver) window.__mutObserver.disconnect();
      assertTrue(true, 'arrêté');
    });
  });
})();
