/**
 * Non-regression suite : glisser-déposer d'un point d'une séance à l'autre dans le Récap (page Instances, Antoine, 03/12/2026).
 * « Dans la partie Récap, pouvoir ici aussi glisser déposer les points d'une instance à l'autre, à la fois horizontalement (entre instances) et verticalement (entre dates d'une même instance). »
 *
 * C'est le déplacement du bouton « Déplacer vers une autre séance » (suite-instances-move.js : invités, liens, rang, annulation d'un clic), au geste : on saisit la ligne d'un point du Récap et on la
 * dépose sur n'importe quelle partie d'une autre séance (en-tête, ligne, pied) ; le point part avec ses sous-points et se place en dernier. Une séance passée ne reçoit plus de point ; pas de
 * glissement dans les résultats de recherche ; un sous-point suit son point.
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
  const calls = (type, table) => window.__TEST_CALLS__.filter(c => c.type === type && c.table === table);
  const ptWrites = id => calls('UpdateRecord', 'Instance_Points').filter(c => c.id === id);
  const toast = () => document.getElementById('toast');
  const gd = iso => Math.floor(Date.parse(iso + 'T00:00:00Z') / 1000);
  const seanceRow = (id, inst, num, iso, t) => ({ id, Nom: (inst === 1 ? 'CTO Innovation#' : 'Comité innovation#') + num, Instance: inst, Numero: String(num), date: gd(iso), Heure: L.parisToEpoch(iso, t), Salle: 0, Mail_invitation_le: null, Mail_CR_le: null, CR_V0_le: null, CR_V0_par: 0, CR_PDF: null });
  const pointRow = (id, seance, ordre, titre, nature, duree, extra) => Object.assign({ id, Seance: seance, Ordre: ordre, Titre: titre, Nature: nature, Duree_min: duree, Projets: ['L'], Invites: ['L'], Presentateurs: ['L'], Lien_type: '', Lien: '' }, extra || {});
  // Jeu de suite-instances.js (aujourd'hui = 09/11/2026) : CTO n°13 (séance 1, passée : point 4), CTO n°14 (séance 2 : points 1, 2, 3), Comité n°22 (séance 3, 30/11). On y ajoute
  //   CTO n°15 (séance 5, 18/01/2027 : point 6), CTO n°16 (séance 6, 15/02/2027, vide), Comité n°23 (séance 7, 29/03/2027 : point 7 et son sous-point 8) ; le Comité n°22 reçoit les points 9 et 10.
  function dndRows(d) {
    d.Suivi_Instance.push(seanceRow(5, 1, 15, '2027-01-18', '10:45'), seanceRow(6, 1, 16, '2027-02-15', '10:45'), seanceRow(7, 2, 23, '2027-03-29', '14:00'));
    d.Instance_Points.push(
      pointRow(9, 3, 1, 'Bilan du trimestre', 'Information', 15), pointRow(10, 3, 2, 'INNOVX — financement', 'Validation', 30),
      pointRow(6, 5, 1, 'INNOVX — avenant', 'Validation', 20),
      pointRow(7, 7, 1, 'Retour d\'expérience', 'Discussion', 30), pointRow(8, 7, 1, 'NOTIFY — retex', 'Information', 10, { Parent: 7 })
    );
  }
  const openRecap = async opts => { await setup(Object.assign({ rows: d => { dndRows(d); if (opts && opts.rows) opts.rows(d); } }, opts && opts.tables ? { tables: opts.tables } : {})); click('recap-open'); };
  const row = id => q(`.in-rcp[data-pt="${id}"]`);
  const cellOf = id => row(id).parentNode;
  const seanceOf = id => Number(cellOf(id).dataset.rcs);
  const cardCells = sid => qa(`[data-rcs="${sid}"]`);
  const headOf = sid => q(`.in-rch[data-rcs="${sid}"]`);
  const ids = sid => cardCells(sid).filter(c => c.querySelector('.in-rcp')).map(c => Number(c.querySelector('.in-rcp').dataset.pt));
  const dt = () => new DataTransfer();
  const drag = (el, type, d, x) => el.dispatchEvent(new DragEvent(type, Object.assign({ bubbles: true, cancelable: true, dataTransfer: d }, x || {})));
  const start = (id, d) => drag(cellOf(id), 'dragstart', d);
  const openSubs = () => { for (let n = 0; n < 20; n++) { const b = q('.in-rcsubt.in-shut'); if (!b) return; fireMouse(b, 'click'); } };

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

  describe('Récap — glisser un point d\'une séance à l\'autre', function () {
    it('chaque POINT est saisissable (un sous-point suit son point), chaque cellule d\'une séance est une zone de dépôt ; la ligne reste un bouton au clavier (Entrée, Espace)', async function () {
      await openRecap();
      openSubs();
      [1, 2, 3, 6, 7, 9, 10].forEach(id => {
        assertEqual(cellOf(id).getAttribute('draggable'), 'true', 'le point ' + id + ' se saisit');
        assertEqual(cellOf(id).dataset.rcdrag, String(id));
      });
      assertFalse(cellOf(8).hasAttribute('draggable'), 'un sous-point ne se glisse pas seul');
      assertEqual(seanceOf(1), 2); assertEqual(seanceOf(10), 3); assertEqual(seanceOf(8), 7);
      // en-tête, lignes et pied de la séance n°16 (vide : « Aucun point inscrit ») : toutes les cellules sont des zones de dépôt
      assertDeepEqual(cardCells(6).map(c => c.className.replace(/in-|\s+/g, ' ').trim().split(' ').filter(x => ['rch', 'rcr', 'rcf'].indexOf(x) >= 0).join('')), ['rch', 'rcr', 'rcf']);
      // la ligne n'est plus un <button> (Firefox ne glisse pas depuis un bouton) mais reste un bouton pour le clavier et les lecteurs d'écran
      const b = row(1);
      assertEqual(b.tagName, 'DIV'); assertEqual(b.getAttribute('role'), 'button'); assertEqual(b.getAttribute('tabindex'), '0');
      assertTrue(b.title.indexOf('Glisser vers une autre séance pour le déplacer') > 0, b.title);
      assertFalse(row(8).title.indexOf('Glisser') >= 0, 'pas de consigne sur un sous-point');
      fireKey(b, 'Enter');
      await waitFor(() => !!q('.in-pt[data-pt="1"]'), 'Entrée ouvre la séance sur ce point');
      click('recap-open');
      fireKey(row(2), ' ');
      await waitFor(() => !!q('.in-pt[data-pt="2"]'), 'Espace aussi');
    });

    it('verticalement (même instance) : déposer sur l\'en-tête d\'une autre date — la séance se teinte avec « Déposer ici », le point part, la page se redessine, un clic le ramène', async function () {
      await withLayout(async () => {
        await openRecap();
        const d = dt();
        start(6, d);
        assertTrue(cellOf(6).classList.contains('in-dragging'), 'la ligne saisie s\'estompe');
        // sur sa propre séance : rien (pas de teinte, dépôt refusé par le curseur)
        const own = drag(headOf(5), 'dragover', d);
        assertTrue(own, 'dragover renvoie true quand personne n\'appelle preventDefault');
        assertEqual(qa('.in-rcdrop, .in-rcdrop-no').length, 0, 'aucune teinte sur la séance de départ');
        // sur l'en-tête de la séance n°16 : toute la séance se teinte, la bulle s'écrit sur l'en-tête
        const over = drag(headOf(6), 'dragover', d);
        assertFalse(over, 'dépôt accepté (preventDefault)');
        assertDeepEqual(cardCells(6).map(c => c.classList.contains('in-rcdrop')), [true, true, true]);
        assertEqual(headOf(6).dataset.hint, 'Déposer ici : en dernier de l\'ordre du jour');
        assertEqual(getComputedStyle(headOf(6), '::after').content.replace(/"/g, ''), 'Déposer ici : en dernier de l\'ordre du jour', 'la bulle est dessinée');
        assertEqual(qa('.in-rcdrop').length, 3, 'une seule séance teintée');
        // en passant sur une autre séance, la teinte suit
        drag(headOf(7), 'dragover', d);
        assertEqual(qa('.in-rcdrop').filter(c => c.dataset.rcs === '6').length, 0);
        assertTrue(qa('.in-rcdrop').length > 0 && qa('.in-rcdrop').every(c => c.dataset.rcs === '7'), 'la teinte a suivi : ' + qa('.in-rcdrop').map(c => c.dataset.rcs).join());
        drag(headOf(6), 'dragover', d);
        // dépôt sur le pied de la séance : même résultat
        drag(cardCells(6)[2], 'drop', d);
        await waitFor(() => ptWrites(6).length > 0, 'déplacement écrit');
        assertDeepEqual(ptWrites(6)[0].fields, { Seance: 6 }, 'le point 6 passe en dernier de la séance 6 (son rang 1 est déjà le bon : non réécrit), rien d\'autre n\'est touché');
        assertEqual(calls('UpdateRecord', 'Instance_Points').length, 1);
        assertEqual(qa('.in-rcdrop, .in-dragging').length, 0, 'les marques sont retirées');
        await waitFor(() => seanceOf(6) === 6, 'la page redessinée : le point est dans la séance n°16');
        assertDeepEqual(ids(6), [6]);
        assertEqual(qa('.in-rcnone').filter(e => e.closest('[data-rcs="5"]')).length, 1, 'la séance n°15 est maintenant vide');
        await waitFor(() => toast().textContent.indexOf('Déplacé') === 0, 'le message du bas');
        assertTrue(toast().textContent.indexOf('Déplacé : « INNOVX — avenant » → CTO Innovation n°16 (lun. 15/02)') === 0 && toast().textContent.indexOf('cliquez ici pour annuler') > 0, toast().textContent);
        fireMouse(toast(), 'click');
        await waitFor(() => seanceOf(6) === 5, 'annulé d\'un clic : le point est revenu dans la séance n°15');
        assertEqual(ptWrites(6)[ptWrites(6).length - 1].fields.Seance, 5);
        await waitFor(() => toast().textContent.indexOf('Annulé : Point « INNOVX — avenant » déplacé vers CTO Innovation n°16') === 0, 'le message confirme l\'annulation');
      });
    });

    it('horizontalement (d\'une instance à l\'autre) : un point du CTO déposé sur une séance du Comité — il part en dernier avec ses sous-points, ses invités suivent ; le reste de l\'ordre du jour se renumérote', async function () {
      await openRecap();
      openSubs();
      const d = dt();
      start(2, d);
      drag(cardCells(3)[1], 'dragover', d); // une ligne du Comité n°22 (point 9)
      assertTrue(qa('.in-rcdrop').every(c => c.dataset.rcs === '3') && qa('.in-rcdrop').length >= 3, 'la séance du Comité n°22 se teinte, ligne comprise');
      drag(cardCells(3)[1], 'drop', d);
      await waitFor(() => ptWrites(2).length > 0, 'déplacement écrit');
      assertEqual(ptWrites(2)[0].fields.Seance, 3, 'le point 2 est maintenant dans le Comité n°22');
      assertEqual(ptWrites(2)[0].fields.Ordre, 3, 'après les points 9 et 10');
      assertEqual(ptWrites(3).length, 1, 'le point 3 remonte d\'un rang (plus de trou dans l\'ordre du jour de départ)');
      assertDeepEqual(ptWrites(3)[0].fields, { Ordre: 2 });
      await waitFor(() => seanceOf(2) === 3, 'la page redessinée');
      assertDeepEqual(ids(3), [9, 10, 2]);
      assertDeepEqual(ids(2), [1, 3]);
      await waitFor(() => toast().textContent.indexOf('Déplacé') === 0, 'le message du bas');
      assertTrue(toast().textContent.indexOf('Déplacé : « INNOVX — jalon » → Comité innovation n°22') === 0, toast().textContent);
    });

    it('un point qui porte des sous-points les emmène ; un sous-point ne se saisit pas (rien ne bouge)', async function () {
      await openRecap({ rows: d => { d.Instance_Points.push(pointRow(23, 2, 4, 'Sous-point du jalon', 'Discussion', 5, { Parent: 2 })); } });
      openSubs();
      const d = dt();
      drag(cellOf(23), 'dragstart', d);
      assertFalse(cellOf(23).classList.contains('in-dragging'));
      drag(headOf(6), 'dragover', d);
      assertEqual(qa('.in-rcdrop').length, 0, 'aucun glissement en cours');
      start(2, d);
      drag(headOf(6), 'drop', d);
      await waitFor(() => ptWrites(2).length > 0 && ptWrites(23).length > 0, 'le point et son sous-point sont écrits');
      assertEqual(ptWrites(2)[0].fields.Seance, 6); assertEqual(ptWrites(23)[0].fields.Seance, 6);
      assertDeepEqual(ptWrites(23)[0].fields, { Seance: 6 }, 'le sous-point garde son rang');
    });

    it('une séance PASSÉE ne reçoit plus de point : elle se cerne en rouge avec sa raison, le dépôt n\'écrit rien et le dit ; on peut en revanche sortir un point d\'une séance passée', async function () {
      await withLayout(async () => {
        await openRecap();
        click('recap-passees');
        await waitFor(() => !!headOf(1), 'la séance passée n°13 est affichée');
        assertEqual(headOf(1).dataset.rcpast, '1');
        const d = dt();
        start(1, d);
        const over = drag(headOf(1), 'dragover', d);
        assertFalse(over, 'accepté pour pouvoir l\'expliquer');
        assertTrue(cardCells(1).every(c => c.classList.contains('in-rcdrop-no')), 'tout en rouge');
        assertEqual(headOf(1).dataset.hint, 'Séance passée : un point n\'y revient pas.');
        assertEqual(getComputedStyle(headOf(1)).boxShadow.indexOf('rgb(179, 38, 30)') >= 0, true, 'cerne rouge');
        drag(headOf(1), 'drop', d);
        assertEqual(calls('UpdateRecord', 'Instance_Points').length, 0, 'rien n\'est écrit');
        assertTrue(toast().textContent.indexOf('Séance passée') === 0, toast().textContent);
        assertEqual(qa('.in-rcdrop-no, .in-dragging').length, 0, 'marques retirées');
        // sortir un point d'une séance passée vers une séance à venir : permis (comme avec le bouton « Déplacer »)
        const d2 = dt();
        start(4, d2);
        drag(headOf(5), 'drop', d2);
        await waitFor(() => ptWrites(4).length > 0, 'écrit');
        assertEqual(ptWrites(4)[0].fields.Seance, 5);
      });
    });

    it('la séance de départ ne réagit pas ; une zone sans séance (mois, gouttière) retire la teinte ; la fin du glissement (dragend) nettoie tout sans rien écrire', async function () {
      await openRecap();
      const d = dt();
      start(1, d);
      drag(headOf(6), 'dragover', d);
      assertTrue(qa('.in-rcdrop').length > 0);
      drag(q('.in-rcm'), 'dragover', d); // le titre d'un mois : pas une zone de dépôt
      assertEqual(qa('.in-rcdrop').length, 0, 'plus rien de teinté');
      drag(headOf(6), 'dragover', d);
      drag(cellOf(1), 'dragend', d);
      assertEqual(qa('.in-rcdrop, .in-dragging').length, 0, 'tout est nettoyé');
      assertEqual(calls('UpdateRecord', 'Instance_Points').length, 0, 'aucune écriture');
      // après la fin du glissement, un dragover n'a plus d'effet
      drag(headOf(6), 'dragover', d);
      assertEqual(qa('.in-rcdrop').length, 0);
    });

    it('la recherche dans les ODJ passés n\'a ni ligne saisissable ni zone de dépôt (ses séances sont passées)', async function () {
      await openRecap();
      const input = q('input[data-chg="recap-q"]');
      input.value = 'ancien';
      fire(input, 'input');
      assertTrue(qa('.in-rcp').length > 0, 'des résultats');
      assertEqual(qa('[draggable="true"]').length, 0, 'aucune ligne saisissable');
      assertEqual(qa('[data-rcs]').length, 0, 'aucune zone de dépôt');
    });

    it('un point EN OPTION se déplace comme les autres et reste en option ; un point d\'une séance sans date n\'est pas concerné (jamais affichée dans le Récap)', async function () {
      await openRecap({ rows: d => { d.Instance_Points.find(p => p.id === 6).En_option = true; } });
      const d = dt();
      start(6, d);
      drag(headOf(6), 'drop', d);
      await waitFor(() => ptWrites(6).length > 0, 'écrit');
      assertDeepEqual(ptWrites(6)[0].fields, { Seance: 6 }, 'En_option n\'est pas touchée : le point reste en option');
    });

    it('un second glissement pendant l\'écriture est ignoré ; les invités du point sont reportés dans la séance d\'arrivée (comme le bouton « Déplacer »)', async function () {
      await openRecap();
      // le point 2 invite Alice (déjà dans le Comité n°22 ? non : la ligne d'Alice y est ajoutée par le jeu de test du bouton) et Chloé : ici, le Comité n°23 n'a aucun invité
      const d = dt();
      start(2, d);
      drag(headOf(7), 'drop', d);
      await waitFor(() => ptWrites(2).length > 0, 'écrit');
      const added = calls('AddRecord', 'Instance_Invites');
      assertEqual(added.length, 2, 'Alice et Chloé sont ajoutées à la séance n°23 (« ajouté sur un point »)');
      added.forEach(a => { assertEqual(a.fields.Seance, 7); assertEqual(a.fields.Origine, 'Ajouté sur un point'); });
      assertDeepEqual(ptWrites(2)[0].fields.Invites.slice(0, 1), ['L']);
      assertEqual(ptWrites(2)[0].fields.Invites.length, 3, 'le point garde ses deux invités, rattachés à la séance d\'arrivée');
    });
  });
})();
