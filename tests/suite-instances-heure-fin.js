/**
 * Non-regression suite : heure de FIN d'une séance (page Instances, Antoine, 07/12/2026).
 * « Dans instance, j'ai pu changer l'heure de début, par contre impossible de changer l'heure de fin… »
 *
 * Cause : la fin n'était que « début + durée habituelle de l'instance » (Instances.Duree_min), affichée après une flèche dans le bouton de l'heure de début, sans aucune écriture possible
 * (seul le paramétrage de l'instance, qui change TOUTES les séances, y touchait).
 * Modèle : une colonne `Suivi_Instance.Duree_min` (Int, créée par le widget) = durée propre à la séance ; vide (0) = durée habituelle de l'instance. L'heure de fin se lit et se tape comme
 * l'heure de début (bouton « fin » du bandeau : heure exacte, quarts d'heure, « Habituelle »), et elle suit la séance quand on déplace son début (la durée est conservée).
 */
(function () {
  'use strict';

  const L = window.InstancesLogic;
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
  function change(chg, value) {
    const el = q(`[data-chg="${chg}"]`);
    if (!el) throw new Error(`Champ introuvable : ${chg}`);
    setValue(el, value);
    fire(el, 'change');
  }
  const text = sel => (q(sel) ? q(sel).textContent.replace(/\s+/g, ' ').trim() : '');
  const calls = (type, table) => window.__TEST_CALLS__.filter(c => c.type === type && c.table === table);
  const lastFields = (type, table, id) => { const list = calls(type, table).filter(c => id == null || c.id === id); return list.length ? list[list.length - 1].fields : null; };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const endBtn = () => q('.in-band [data-act="menu"][data-v="fin"]');
  const startBtn = () => q('.in-band [data-act="menu"][data-v="heure"]');
  const endMenu = () => q('.in-menu.in-tgrid:has([data-chg="seance-fin"])');
  const endField = () => q('[data-chg="seance-fin"]');
  const toastText = () => document.getElementById('toast').textContent;
  // Séance n°14 du CTO (id 2, 23/11/2026 09:30) : l'instance dure 3 h (fin 12:30) ; ses 3 points durent 65 min (jusqu'à 10:35).
  const withDuree = min => d => { d.Suivi_Instance.find(r => r.id === 2).Duree_min = min; };

  async function withLayout(width, fn) {
    const css = await (await fetch('../css/instances.css', { cache: 'no-store' })).text();
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    const host = document.getElementById('app-dom'), before = host.getAttribute('style');
    host.style.cssText = 'display:block;position:absolute;left:0;top:0;width:' + width + 'px';
    const view = document.getElementById('view-instances'), wasHidden = view.classList.contains('hidden');
    view.classList.remove('hidden');
    try { await fn(); } finally {
      view.classList.toggle('hidden', wasHidden);
      if (before == null) host.removeAttribute('style'); else host.setAttribute('style', before);
      style.remove();
    }
  }

  describe('Heure de fin d\'une séance — règles pures', function () {
    it('durée d\'une séance : la sienne quand elle en a une, sinon la durée habituelle de l\'instance', function () {
      const cfg = { duree: 180 };
      assertEqual(L.seanceDuree({ dureeSeance: 225 }, cfg), 225);
      assertEqual(L.seanceDuree({ dureeSeance: 0 }, cfg), 180, 'sans durée propre : celle de l\'instance');
      assertEqual(L.seanceDuree({}, cfg), 180, 'document sans la colonne : celle de l\'instance');
      [null, undefined, -30, NaN, 'abc'].forEach(v => assertEqual(L.seanceDuree({ dureeSeance: v }, cfg), 180, 'durée illisible ou négative : ' + String(v)));
      assertEqual(L.seanceDuree(null, cfg), 180);
    });

    it('heure de fin → durée : seulement une fin APRÈS le début ; minutes comprises', function () {
      const start = L.toMin('09:30');
      assertEqual(L.durationUntil(start, '12:15'), 165);
      assertEqual(L.durationUntil(start, '09:31'), 1);
      assertEqual(L.durationUntil(start, '23:59'), 14 * 60 + 29);
      ['09:30', '09:00', '00:00', '', null, undefined, 'abc'].forEach(t => assertEqual(L.durationUntil(start, t), null, 'refusée : ' + String(t)));
      assertEqual(L.durationUntil(null, '10:00'), null);
    });

    it('la colonne Suivi_Instance.Duree_min est créée par le widget : entière, avec sa bulle d\'aide', function () {
      const c = window.InstancesData.SEANCE_COLUMNS.find(x => x.id === 'Duree_min');
      assertTrue(!!c, 'colonne déclarée');
      assertEqual(c.type, 'Int');
      assertIncludes(c.description, 'durée habituelle', 'la bulle d\'aide dit ce que vide veut dire');
      assertFalse(!!c.isFormula, 'jamais une formule : le widget l\'écrit');
    });
  });

  describe('Heure de fin d\'une séance — page Instances', function () {
    it('la fin est un bouton à elle, distinct de celui du début : durée habituelle de l\'instance tant que la séance n\'a pas la sienne', async function () {
      await setup();
      assertEqual(text('.in-band [data-v="heure"]'), '09:30');
      assertEqual(endBtn().textContent.trim(), '12:30', '09:30 + 3 h');
      assertFalse(endBtn().classList.contains('in-on'), 'fin habituelle : pas de mise en valeur');
      assertIncludes(endBtn().title, 'habituelle');
      assertEqual(endBtn().getAttribute('aria-label'), 'Heure de fin');
      assertFalse(!!endMenu(), 'menu fermé');
    });

    it('une durée propre à la séance se lit : fin décalée, bouton en bleu (modifiée), les autres séances gardent la durée de l\'instance', async function () {
      await setup({ rows: withDuree(225) });
      assertEqual(endBtn().textContent.trim(), '13:15', '09:30 + 3 h 45');
      assertTrue(endBtn().classList.contains('in-on'), 'bleu = modifiée');
      assertIncludes(endBtn().title, 'propre à cette séance');
      click('menu', { v: 'seance' });
      click('seance-pick', { id: 1 });
      assertEqual(endBtn().textContent.trim(), '12:30', 'la séance n°13 garde la durée de l\'instance');
      assertFalse(endBtn().classList.contains('in-on'));
    });

    it('document sans la colonne Duree_min (ou colonne vide) : rien ne change, pas d\'erreur', async function () {
      await setup({ rows: d => { d.Suivi_Instance.forEach(r => { delete r.Duree_min; }); } });
      assertEqual(endBtn().textContent.trim(), '12:30');
      await setup({ rows: withDuree(null) });
      assertEqual(endBtn().textContent.trim(), '12:30');
    });

    it('cliquer la fin ouvre SON menu (heure exacte pré-remplie, quarts d\'heure après le début), pas celui du début', async function () {
      await setup();
      click('menu', { v: 'fin' });
      assertTrue(!!endMenu(), 'menu de la fin ouvert');
      assertEqual(endField().value, '12:30', 'heure exacte pré-remplie avec la fin affichée');
      assertEqual(endField().getAttribute('aria-label'), 'Heure de fin exacte, par exemple 12:15');
      assertFalse(!!q('[data-chg="seance-heure"]'), 'le menu du début n\'est pas ouvert en même temps');
      assertFalse(!!q('[data-chg="seance-date"]'), 'la date de la séance reste dans le menu du début');
      const grid = qa('.in-menu.in-tgrid [data-act="time-pick"][data-s="fin"]').map(b => b.textContent.trim());
      assertEqual(grid[0], '09:45', 'premier quart d\'heure strictement après le début 09:30');
      assertEqual(grid[grid.length - 1], '17:30', 'jusqu\'à 8 h après le début');
      assertEqual(q('.in-menu.in-tgrid .in-mi.in-on').textContent.trim(), '12:30', 'la fin actuelle est cochée dans la grille');
      assertFalse(qa('.in-menu.in-tgrid .in-mi').some(b => /Habituelle/.test(b.textContent)), 'pas de « Habituelle » quand la fin est déjà l\'habituelle');
      // le menu du début, lui, reste comme avant (grille de départ, date, heure exacte)
      click('menu', { v: 'heure' });
      assertFalse(!!endMenu(), 'ouvrir le début ferme la fin');
      assertTrue(!!q('[data-chg="seance-heure"]') && !!q('[data-chg="seance-date"]'));
    });

    it('heure de fin tapée à la main : 13h15, 13:15 ou 1315 s\'écrivent en durée dans Suivi_Instance.Duree_min ; ni l\'heure de début ni l\'instance ne bougent', async function () {
      await setup();
      window.__TEST_CALLS__.length = 0;
      click('menu', { v: 'fin' });
      change('seance-fin', '13h15');
      const w = await waitFor(() => lastFields('UpdateRecord', 'Suivi_Instance', 2), 'fin écrite');
      assertDeepEqual(w, { Duree_min: 225 }, '09:30 → 13:15 = 3 h 45, rien d\'autre n\'est écrit');
      assertEqual(calls('UpdateRecord', 'Instances').length, 0, 'la durée habituelle de l\'instance n\'est pas touchée');
      assertEqual(calls('UpdateRecord', 'Suivi_Instance').filter(c => c.id !== 2).length, 0, 'les autres séances non plus');
      assertFalse(!!endMenu(), 'le menu se ferme');
      await waitFor(() => endBtn().textContent.trim() === '13:15', 'la fin suit à l\'écran');
      assertTrue(endBtn().classList.contains('in-on'), 'fin propre à la séance : bleu');
      assertEqual(text('.in-band [data-v="heure"]'), '09:30', 'le début n\'a pas bougé');
      // 13:15 relu : le champ reprend la fin enregistrée
      click('menu', { v: 'fin' });
      assertEqual(endField().value, '13:15');
      assertTrue(qa('.in-menu.in-tgrid .in-mi').some(b => /Habituelle · 12:30/.test(b.textContent)), '« Habituelle · 12:30 » proposé maintenant que la séance a sa propre fin');
      ['10h50', '1050', '10:50'].forEach(async () => {}); // (les formes de saisie sont couvertes par L.parseClock, voir suite-instances.js)
    });

    it('quart d\'heure choisi dans la grille : écrit comme la fin tapée ; choisir la fin déjà affichée n\'écrit rien', async function () {
      await setup();
      window.__TEST_CALLS__.length = 0;
      click('menu', { v: 'fin' });
      click('time-pick', { s: 'fin', v: '12:00' });
      await waitFor(() => lastFields('UpdateRecord', 'Suivi_Instance', 2), 'fin choisie');
      assertEqual(lastFields('UpdateRecord', 'Suivi_Instance', 2).Duree_min, 150, '09:30 → 12:00');
      await waitFor(() => endBtn().textContent.trim() === '12:00', 'la fin suit');
      const n = calls('UpdateRecord', 'Suivi_Instance').length;
      click('menu', { v: 'fin' });
      click('time-pick', { s: 'fin', v: '12:00' });
      await wait(60);
      assertEqual(calls('UpdateRecord', 'Suivi_Instance').length, n, 'même fin : aucune écriture');
      assertFalse(!!endMenu(), 'le menu se ferme quand même');
    });

    it('retomber sur l\'heure habituelle (en la tapant, en la choisissant ou avec « Habituelle ») efface la durée propre : la séance suit de nouveau l\'instance', async function () {
      await setup({ rows: withDuree(225) });
      window.__TEST_CALLS__.length = 0;
      click('menu', { v: 'fin' });
      click('seance-fin-reset');
      await waitFor(() => lastFields('UpdateRecord', 'Suivi_Instance', 2), 'retour à l\'habituelle');
      assertEqual(lastFields('UpdateRecord', 'Suivi_Instance', 2).Duree_min, 0, '« Habituelle » : durée propre effacée');
      await waitFor(() => endBtn().textContent.trim() === '12:30' && !endBtn().classList.contains('in-on'), 'fin habituelle, plus bleue');
      // taper la fin habituelle alors que la séance a la sienne : même effet (jamais une durée propre égale à l'habituelle)
      await setup({ rows: withDuree(225) });
      window.__TEST_CALLS__.length = 0;
      click('menu', { v: 'fin' });
      change('seance-fin', '12:30');
      await waitFor(() => lastFields('UpdateRecord', 'Suivi_Instance', 2), 'fin habituelle tapée');
      assertEqual(lastFields('UpdateRecord', 'Suivi_Instance', 2).Duree_min, 0);
      // et choisir la fin habituelle dans la grille, pareil
      await setup({ rows: withDuree(150) });
      window.__TEST_CALLS__.length = 0;
      click('menu', { v: 'fin' });
      click('time-pick', { s: 'fin', v: '12:30' });
      await waitFor(() => lastFields('UpdateRecord', 'Suivi_Instance', 2), 'fin habituelle choisie');
      assertEqual(lastFields('UpdateRecord', 'Suivi_Instance', 2).Duree_min, 0);
    });

    it('une fin illisible, égale au début ou avant lui n\'est pas écrite : un message, le menu reste ouvert avec la fin d\'avant', async function () {
      await setup();
      window.__TEST_CALLS__.length = 0;
      click('menu', { v: 'fin' });
      change('seance-fin', '25h99');
      await wait(60);
      assertIncludes(toastText(), 'Heure non reconnue');
      assertTrue(!!endMenu() && endField().value === '12:30', 'menu ouvert, fin d\'avant');
      change('seance-fin', '09:30');
      await wait(60);
      assertIncludes(toastText(), 'La fin doit être après le début (09:30)', 'fin = début');
      change('seance-fin', '08h15');
      await wait(60);
      assertIncludes(toastText(), 'La fin doit être après le début (09:30)', 'fin avant le début');
      assertTrue(document.getElementById('toast').classList.contains('error'), 'message d\'erreur');
      assertEqual(calls('UpdateRecord', 'Suivi_Instance').length, 0, 'aucune écriture');
      assertEqual(calls('UpdateRecord', 'Instances').length, 0);
      assertTrue(!!endMenu() && endField().value === '12:30', 'la fin d\'avant est toujours celle du champ');
    });

    it('la fin suit le début : déplacer la séance (grille, heure exacte, date) conserve sa durée, propre ou habituelle', async function () {
      await setup({ rows: withDuree(225) });
      click('menu', { v: 'heure' });
      click('time-pick', { s: 'heure', v: '10:15' });
      await waitFor(() => text('.in-band [data-v="heure"]') === '10:15', 'début déplacé');
      assertEqual(endBtn().textContent.trim(), '14:00', 'durée propre 3 h 45 conservée : 10:15 + 3 h 45');
      assertEqual(lastFields('UpdateRecord', 'Suivi_Instance', 2).Duree_min, undefined, 'déplacer le début n\'écrit pas la durée');
      click('menu', { v: 'heure' });
      change('seance-heure', '8h00');
      await waitFor(() => text('.in-band [data-v="heure"]') === '08:00', 'début tapé');
      assertEqual(endBtn().textContent.trim(), '11:45');
      // durée habituelle : la fin suit aussi (comportement d'origine)
      await setup();
      click('menu', { v: 'heure' });
      click('time-pick', { s: 'heure', v: '10:00' });
      await waitFor(() => text('.in-band [data-v="heure"]') === '10:00', 'début déplacé');
      assertEqual(endBtn().textContent.trim(), '13:00', '10:00 + 3 h habituelles');
    });

    it('la fin choisie sert partout : « dépasse » de l\'ordre du jour, plage de présence des invités, bouton « jusqu\'à la fin », grille des dispos', async function () {
      // fin 10:30 : l'ordre du jour (3 points, 65 min) finit à 10:35, donc dépasse
      await setup({ rows: withDuree(60) });
      assertEqual(endBtn().textContent.trim(), '10:30');
      assertIncludes(root().textContent, 'dépasse 10:30', 'l\'ordre du jour compare sa fin à celle de la séance');
      click('step', { v: 'invites' });
      click('g-end', { id: 2 });
      assertEqual(lastFields('UpdateRecord', 'Instance_Invites', 2).Dispo_a, '10:30', '« jusqu\'à la fin » = la fin de la séance, pas de l\'instance');
      click('menu', { v: 't:2:a' });
      const slots = qa('.in-menu.in-tgrid [data-act="time-pick"]').map(b => b.textContent.trim());
      assertEqual(slots[slots.length - 1], '10:30', 'la grille des dispos s\'arrête à la fin de la séance');
      // fin tardive : plus de dépassement
      await setup({ rows: withDuree(240) });
      assertFalse(/dépasse/.test(root().textContent), '09:30 + 4 h : l\'ordre du jour tient');
    });

    it('le récap des instances à venir donne la plage de la séance (début → fin propre) et la jauge sur sa durée', function () {
      const R = window.InstancesRecap;
      const inst = { id: 1, nom: 'CTO Innovation', cfg: { duree: 105, steps: ['odj'] }, seances: [] };
      const mk = extra => Object.assign({ id: 1, instId: 1, num: '30', date: '2026-12-14', heure: '09:00', points: [{ id: 1, titre: 'Un', nature: 'discussion', duree: 60, projets: [], presentateurs: [], subs: [] }], validations: {} }, extra || {});
      const card = se => { inst.seances = [se]; return R.buildCards({ instancesMain: [inst], projectsById: {}, peopleById: {} }, { today: '2026-11-30', horizon: 6, vides: true, folded: {}, progress: () => ({ done: 0, total: 1 }) })[0]; };
      let c = card(mk());
      assertEqual(c.hours, '09:00 → 10:45', 'durée de l\'instance');
      assertEqual(c.load.txt, '1 h / 1 h 45');
      c = card(mk({ dureeSeance: 240 }));
      assertEqual(c.hours, '09:00 → 13:00', 'durée propre à la séance');
      assertEqual(c.load.total, 240);
      assertEqual(c.load.pct, 25);
      c = card(mk({ dureeSeance: 45 }));
      assertTrue(c.load.over, '60 min de points dans une séance de 45 min : la jauge le dit');
    });

    it('à 1100 px, le bandeau garde sa place : début, flèche et fin tiennent, rien ne déborde, le menu de la fin est entièrement visible', async function () {
      await withLayout(1100, async () => {
        await setup({ rows: withDuree(225) });
        const band = q('.in-band'), br = band.getBoundingClientRect();
        assertTrue(band.scrollWidth <= band.clientWidth + 1, 'le bandeau ne déborde pas à droite');
        const s = startBtn().getBoundingClientRect(), e = endBtn().getBoundingClientRect();
        assertTrue(e.left >= s.right && e.right <= br.right + 1, 'la fin est après le début et dans le bandeau');
        assertTrue(Math.abs(e.top - s.top) < 4, 'début et fin sur la même ligne');
        assertTrue(e.height >= 24 && e.height <= 30, 'cible de clic de la hauteur des autres boutons (' + e.height + ' px)');
        click('menu', { v: 'fin' });
        const m = endMenu().getBoundingClientRect();
        assertTrue(m.left >= 0 && m.right <= 1100, 'menu de la fin dans la page (' + Math.round(m.left) + '–' + Math.round(m.right) + ')');
        assertTrue(m.width >= 200, 'menu assez large pour la grille de 4 colonnes');
      });
    });
  });
}());
