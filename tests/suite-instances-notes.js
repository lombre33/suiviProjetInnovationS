/**
 * Non-regression suite : notes à la main sur les points de l'ordre du jour (page Instances, Antoine, 01/12/2026).
 * « Dans la partie ODJ des instances, ça serait bien que sur les points je puisse mettre des notes à la main sur chaque ODJ
 * (pas forcément par défaut, mais possible via un clic sur une icône). »
 *
 * Modèle : une colonne texte `Instance_Points.Notes`, créée par le widget (pas de table en plus). Une icône « note » en bout de la cellule du
 * titre ouvre / ferme une zone de texte pleine largeur sous la ligne ; fermée, elle ne prend aucune hauteur. L'état ouvert/fermé n'est pas
 * enregistré (il revient fermé à l'ouverture de la page) ; le texte, lui, est écrit à la sortie du champ. Un point (ou sous-point) qui porte une note
 * a son icône pleine, texte en infobulle : on voit qu'il y a une note sans l'ouvrir.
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
  function change(chg, a, value) {
    const el = q(`[data-chg="${chg}"]` + attrs(a));
    if (!el) throw new Error(`Champ introuvable : ${chg}`);
    setValue(el, value);
    fire(el, 'change');
  }
  const calls = (type, table) => window.__TEST_CALLS__.filter(c => c.type === type && c.table === table);
  const noteWrites = () => calls('UpdateRecord', 'Instance_Points').filter(c => 'Notes' in c.fields);
  const point = id => q(`.in-pt[data-pt="${id}"]`);
  const tog = id => q(`.in-pt[data-pt="${id}"] .in-notetog`);
  const bar = id => { const t = q(`.in-notebar textarea[data-id="${id}"]`); return t ? t.parentNode : null; };
  const keyEnter = (el, mods) => { const ev = new KeyboardEvent('keydown', Object.assign({ key: 'Enter', bubbles: true, cancelable: true }, mods || {})); el.dispatchEvent(ev); return ev; };
  const ptRow = (id, seance, ordre, titre, extra) => Object.assign({ id, Seance: seance, Ordre: ordre, Titre: titre, Nature: 'Discussion', Duree_min: 20, Projets: ['L'], Invites: ['L'], Lien_type: '', Lien: '' }, extra || {});
  // Dans le jeu de suite-instances.js : CTO n°14 (séance 2, affichée) avec les points 1, 2 et 3. On y ajoute un sous-point (23) du point 2.
  const withSub = d => d.Instance_Points.push(ptRow(23, 2, 4, 'Sous-point', { Parent: 2 }));
  const withNotes = d => {
    d.Instance_Points.find(p => p.id === 1).Notes = 'Revoir le calendrier avec la DRFIP';
    d.Instance_Points.find(p => p.id === 3).Notes = '';
  };

  async function withLayout(fn) {
    const css = await (await fetch('../css/instances.css', { cache: 'no-store' })).text();
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    const host = document.getElementById('app-dom'), before = host.getAttribute('style');
    host.style.cssText = 'display:block;position:absolute;left:0;top:0;width:1600px';
    const view = document.getElementById('view-instances'), wasHidden = view.classList.contains('hidden');
    view.classList.remove('hidden');
    try { await fn(); } finally {
      view.classList.toggle('hidden', wasHidden);
      if (before == null) host.removeAttribute('style'); else host.setAttribute('style', before);
      style.remove();
    }
  }

  describe('Notes à la main sur un point — dans la page Instances', function () {
    it('une icône « note » sur chaque point et sous-point, repliée par défaut : aucune ligne de plus tant qu\'on ne l\'ouvre pas', async function () {
      await setup({ rows: d => { withSub(d); withNotes(d); } });
      click('step', { v: 'odj' });
      click('sub-toggle', { id: 2 });
      [1, 2, 3, 23].forEach(id => {
        const b = tog(id);
        assertTrue(!!b, 'icône sur le point ' + id);
        assertTrue(b.parentNode.classList.contains('in-ttl'), 'dans la cellule du titre : pas de colonne ni de ligne de plus');
        assertEqual(b.getAttribute('aria-expanded'), 'false');
        assertFalse(b.classList.contains('in-on'));
      });
      assertEqual(qa('.in-notebar').length, 0, 'aucune zone de texte tant que l\'icône n\'est pas cliquée');
      assertEqual(tog(2).getAttribute('aria-label'), 'Notes du point'); assertEqual(tog(23).getAttribute('aria-label'), 'Notes du sous-point');
      assertEqual(tog(2).title, 'Ajouter une note à ce point', 'sans note : l\'invite');
    });

    it('un point qui a déjà une note : icône pleine et texte de la note en infobulle ; une note vide ne compte pas', async function () {
      await setup({ rows: d => { withSub(d); withNotes(d); d.Instance_Points.find(p => p.id === 23).Notes = '   \n  '; } });
      click('step', { v: 'odj' });
      click('sub-toggle', { id: 2 });
      assertTrue(tog(1).classList.contains('in-has'), 'icône pleine : il y a une note');
      assertEqual(tog(1).title, 'Notes du point : Revoir le calendrier avec la DRFIP');
      assertFalse(tog(2).classList.contains('in-has'), 'sans note');
      assertFalse(tog(3).classList.contains('in-has'), 'note vide : pas d\'icône pleine');
      assertFalse(tog(23).classList.contains('in-has'), 'que des espaces : pas de note');
      assertEqual(qa('.in-notebar').length, 0, 'même avec une note, repliée tant qu\'on ne l\'ouvre pas');
    });

    it('un clic ouvre la zone de texte JUSTE sous la ligne, avec le texte déjà saisi, le curseur dedans ; un second clic la referme sans rien écrire', async function () {
      await setup({ rows: d => { withSub(d); withNotes(d); } });
      click('step', { v: 'odj' });
      click('pt-note', { id: 1 });
      const b = bar(1);
      assertTrue(!!b, 'zone ouverte');
      assertTrue(b.previousElementSibling === point(1), 'juste sous la ligne du point');
      const ta = b.querySelector('textarea');
      assertEqual(ta.value, 'Revoir le calendrier avec la DRFIP');
      assertEqual(ta.getAttribute('aria-label'), 'Notes du point');
      assertTrue(ta.hasAttribute('data-autofocus'), 'le curseur arrive dans la zone');
      assertEqual(tog(1).getAttribute('aria-expanded'), 'true'); assertTrue(tog(1).classList.contains('in-on'));
      assertEqual(qa('.in-notebar').length, 1, 'un seul point ouvert, les autres restent repliés');
      click('pt-note', { id: 1 });
      assertEqual(qa('.in-notebar').length, 0, 'refermée');
      assertEqual(noteWrites().length, 0, 'ouvrir ou fermer n\'écrit rien dans Grist');
      click('pt-note', { id: 1 });
      assertEqual(q('.in-notebar textarea').value, 'Revoir le calendrier avec la DRFIP', 'le texte est toujours là');
    });

    it('la saisie s\'écrit dans Instance_Points.Notes à la sortie du champ, le texte reste affiché et l\'icône devient pleine', async function () {
      await setup({ rows: d => { withSub(d); withNotes(d); } });
      click('step', { v: 'odj' });
      click('pt-note', { id: 2 });
      assertFalse(tog(2).classList.contains('in-has'));
      change('pt-notes', { id: 2 }, 'À confirmer avec Karine\nPrévoir 10 min');
      await waitFor(() => noteWrites().length === 1, 'note écrite');
      assertEqual(noteWrites()[0].id, 2);
      assertEqual(noteWrites()[0].fields.Notes, 'À confirmer avec Karine\nPrévoir 10 min', 'retour à la ligne conservé');
      assertEqual(Object.keys(noteWrites()[0].fields).length, 1, 'rien d\'autre n\'est écrit');
      await waitFor(() => tog(2).classList.contains('in-has'), 'icône pleine');
      assertTrue(!!bar(2), 'la zone reste ouverte après l\'enregistrement');
      assertEqual(bar(2).querySelector('textarea').value, 'À confirmer avec Karine\nPrévoir 10 min');
      assertEqual(tog(2).title, 'Notes du point : À confirmer avec Karine Prévoir 10 min', 'infobulle sur une ligne');
      change('pt-notes', { id: 2 }, '');
      await waitFor(() => noteWrites().length === 2, 'note effacée');
      assertEqual(noteWrites()[1].fields.Notes, '', 'vider la zone efface la note');
      await waitFor(() => !tog(2).classList.contains('in-has'), 'icône vide de nouveau');
      assertTrue(!!bar(2), 'toujours ouverte');
    });

    it('un sous-point a ses propres notes, sous sa ligne ; chaque point garde les siennes', async function () {
      await setup({ rows: d => { withSub(d); withNotes(d); } });
      click('step', { v: 'odj' });
      click('sub-toggle', { id: 2 });
      click('pt-note', { id: 23 });
      const b = bar(23);
      assertTrue(!!b, 'zone du sous-point');
      assertTrue(b.classList.contains('in-subnote'), 'décalée comme le sous-point');
      assertTrue(b.previousElementSibling === point(23), 'sous la ligne du sous-point');
      assertEqual(b.querySelector('textarea').getAttribute('aria-label'), 'Notes du sous-point');
      click('pt-note', { id: 1 });
      assertEqual(qa('.in-notebar').length, 2, 'deux zones ouvertes en même temps');
      change('pt-notes', { id: 23 }, 'Détail du lot B');
      await waitFor(() => noteWrites().length === 1, 'note du sous-point écrite');
      assertEqual(noteWrites()[0].id, 23);
      assertEqual(q('.in-notebar textarea[data-id="1"]').value, 'Revoir le calendrier avec la DRFIP', 'les notes du point 1 ne bougent pas');
    });

    it('Entrée dans une note = retour à la ligne : elle ne valide pas le champ et n\'ajoute aucun point', async function () {
      await setup({ rows: d => { withSub(d); withNotes(d); } });
      click('step', { v: 'odj' });
      click('pt-note', { id: 2 });
      const ta = q('.in-notebar textarea');
      ta.focus();
      const before = calls('AddRecord', 'Instance_Points').length;
      const ev = keyEnter(ta);
      assertFalse(ev.defaultPrevented, 'le navigateur insère le retour à la ligne');
      const ev2 = keyEnter(ta, { shiftKey: true });
      assertFalse(ev2.defaultPrevented, 'Maj+Entrée aussi');
      await new Promise(r => setTimeout(r, 120));
      assertEqual(calls('AddRecord', 'Instance_Points').length, before, 'aucun point ajouté');
      assertEqual(noteWrites().length, 0, 'rien n\'est écrit tant qu\'on ne sort pas du champ');
      assertTrue(ta.isConnected, 'la zone n\'est pas recréée');
      // et dans le titre, rien ne change : Entrée ajoute toujours un point juste après
      const title = q('.in-pt[data-pt="2"] textarea.in-ptitle');
      title.focus();
      keyEnter(title);
      await waitFor(() => calls('AddRecord', 'Instance_Points').length === before + 1, 'Entrée dans le titre : nouveau point');
    });

    it('les notes ne partent jamais aux invités : ni dans l\'invitation, ni dans la liste des invités, ni dans le suivi du compte rendu', async function () {
      await setup({ rows: d => { withNotes(d); d.Instance_Points.find(p => p.id === 2).Notes = 'MOT-SECRET-INTERNE'; } });
      click('step', { v: 'odj' });
      assertEqual(root().textContent.indexOf('MOT-SECRET-INTERNE'), -1, 'jamais affichée tant qu\'on n\'ouvre pas la note');
      ['invites', 'invitation', 'cr', 'notifs'].forEach(k => {
        if (!q(`[data-act="step"][data-v="${k}"]`)) return;
        click('step', { v: k });
        assertEqual(root().textContent.indexOf('MOT-SECRET-INTERNE'), -1, 'étape ' + k);
      });
    });
  });

  describe('Notes à la main sur un point — mise en page réelle', function () {
    it('fermée, l\'icône ne change ni la hauteur des lignes ni le nombre de lignes de la grille ; ouverte, la zone prend toute la largeur et rien d\'autre ne bouge', async function () {
      await withLayout(async () => {
        await setup({ rows: d => { withSub(d); withNotes(d); } });
        click('step', { v: 'odj' });
        const hClosed = [1, 2, 3].map(id => Math.round(point(id).getBoundingClientRect().height));
        const nClosed = q('.in-pts').children.length;
        click('pt-note', { id: 2 });
        const b = bar(2), list = q('.in-pts'); // (la page est redessinée à chaque clic : on relit les éléments)
        assertTrue(!!b);
        assertEqual(list.children.length, nClosed + 1, 'une seule ligne de plus : la zone ouverte');
        assertDeepEqual([1, 2, 3].map(id => Math.round(point(id).getBoundingClientRect().height)), hClosed, 'les lignes des points ne changent pas de hauteur');
        const lr = list.getBoundingClientRect(), br = b.getBoundingClientRect(), pr = point(2).getBoundingClientRect();
        assertTrue(br.width > lr.width * 0.9, 'pleine largeur : ' + br.width + ' / ' + lr.width);
        assertTrue(br.top >= pr.bottom - 1 && br.top <= pr.bottom + 12, 'collée sous la ligne du point');
        const ta = b.querySelector('textarea');
        assertTrue(ta.getBoundingClientRect().height >= 44, 'au moins deux lignes de saisie');
        assertTrue(ta.getBoundingClientRect().width > br.width * 0.9, 'la zone de texte remplit la ligne');
        assertEqual(getComputedStyle(ta).borderTopLeftRadius === '999px', false, 'un champ de texte, pas une pastille');
        assertTrue(point(3).getBoundingClientRect().top >= br.bottom, 'les points suivants descendent d\'autant');
      });
    });

    it('l\'icône est compacte et le titre reste lisible ; la zone de texte grandit avec ce qu\'on écrit, jusqu\'à une limite', async function () {
      await withLayout(async () => {
        await setup({ rows: d => { withSub(d); withNotes(d); } });
        click('step', { v: 'odj' });
        const t = q('.in-pt[data-pt="2"] textarea.in-ptitle');
        const b = q('.in-pt[data-pt="2"] .in-notetog').getBoundingClientRect();
        assertTrue(b.width <= 24 && b.height <= 24, 'icône compacte : ' + b.width + '×' + b.height);
        assertTrue(t.getBoundingClientRect().width >= 140, 'titre lisible : ' + t.getBoundingClientRect().width);
        click('pt-note', { id: 2 });
        const ta = q('.in-notebar textarea');
        const h0 = ta.getBoundingClientRect().height;
        setValue(ta, Array.from({ length: 8 }, (x, i) => 'ligne ' + (i + 1)).join('\n'));
        fire(ta, 'input');
        assertTrue(ta.getBoundingClientRect().height > h0 + 40, 'la zone grandit : ' + h0 + ' → ' + ta.getBoundingClientRect().height);
        assertTrue(ta.getBoundingClientRect().height <= 284, 'et reste bornée');
      });
    });

    it('glisser un point sous un point dont la note est ouverte : le trait de dépôt se place sous la note, pas entre le point et sa note', async function () {
      await withLayout(async () => {
        await setup({ rows: d => { withSub(d); withNotes(d); } });
        click('step', { v: 'odj' });
        click('pt-note', { id: 2 });
        const dt = new DataTransfer();
        point(1).querySelector('[data-drag]').dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
        const r = point(2).getBoundingClientRect();
        point(2).dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientY: r.top + r.height * 0.8 }));
        assertTrue(bar(2).classList.contains('in-drop-after'), 'trait sous la zone de notes du point visé (elle fait partie de son bloc)');
        assertFalse(point(2).classList.contains('in-drop-after'));
      });
    });
  });
})();
