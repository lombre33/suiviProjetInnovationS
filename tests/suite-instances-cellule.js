/**
 * Non-regression suite : étape « Cellule op » de la page Instances (Antoine, 01/12/2026).
 * « Prévoir dans le process d'une instance, juste après l'ODJ, une étape "Cellule op" qui reprend les sujets de l'ODJ et les commentaires déjà inscrits, avec une colonne
 * pour les commentaires de la cellule OPE ; plus tard, pouvoir poser des To Do. » Maquette, option A « trois colonnes », validée le jour même.
 *
 * Modèle : une étape de plus (`L.STEPS`, libellé « Cellule op » dans Etapes_actives et Instance_Validations), n°2 après l'ordre du jour ; proposée d'office au CTO, pas au Comité
 * (activable dans le paramétrage de l'instance). Les notes de l'ODJ (`Instance_Points.Notes`) y sont en LECTURE SEULE ; les commentaires de la cellule op sont une seconde zone de
 * texte par point, `Instance_Points.Notes_cellule_op`, créée par le widget. Les To Do ne sont pas codés.
 */
(function () {
  'use strict';

  const L = window.InstancesLogic;
  const D = window.InstancesData;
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
  const text = sel => (q(sel) ? q(sel).textContent.replace(/\s+/g, ' ').trim() : '');
  const calls = (type, table) => window.__TEST_CALLS__.filter(c => c.type === type && c.table === table);
  const cmtWrites = () => calls('UpdateRecord', 'Instance_Points').filter(c => 'Notes_cellule_op' in c.fields);
  const cmt = id => q(`textarea[data-chg="co-cmt"][data-id="${id}"]`);
  const lastPrefs = () => { const list = calls('UpdateRecord', 'Preferences_Widget'); return list.length ? list[list.length - 1].fields : {}; };
  const rowOf = id => q(`.in-coc[data-copt="${id}"]`);
  const ptRow = (id, seance, ordre, titre, extra) => Object.assign({ id, Seance: seance, Ordre: ordre, Titre: titre, Nature: 'Discussion', Duree_min: 20, Projets: ['L'], Invites: ['L'], Lien_type: '', Lien: '' }, extra || {});
  // Dans le jeu de suite-instances.js : CTO n°14 (séance 2, affichée) avec les points 1 (validation), 2 (discussion), 3 (validation). On y ajoute un sous-point (23) du point 2.
  const withSub = d => d.Instance_Points.push(ptRow(23, 2, 4, 'Annexe des dépenses', { Parent: 2, Nature: 'Information', Duree_min: 5, Notes: 'Karine confirme.' }));
  const withData = d => {
    withSub(d);
    d.Instance_Points.find(p => p.id === 2).Notes = 'Version V3 à partager avant le 10/12.';
    d.Instance_Points.find(p => p.id === 2).Notes_cellule_op = 'À relancer : pièces aux porteurs avant le 8/12.';
    d.Instance_Points.find(p => p.id === 1).Notes_cellule_op = '   ';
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

  // ---------------------------------------------------------------------------------------------
  // Partie 1 — règles pures et colonne
  // ---------------------------------------------------------------------------------------------
  describe('Étape « Cellule op » — règles', function () {
    it('l\'étape vient après les invités (eux-mêmes juste après l\'ordre du jour) ; proposée d\'office au CTO, pas au Comité ; libellé gardé dans Grist', function () {
      assertDeepEqual(L.STEPS.map(s => s.key), ['odj', 'invites', 'cellule', 'invitation', 'cr', 'crmail', 'notifs']);
      const step = L.STEPS[2];
      assertEqual(step.label, 'Cellule op'); assertEqual(step.chip, 'Cellule op'); assertEqual(step.stored, 'Cellule op');
      assertTrue(L.instanceRule('CTO Innovation').steps.indexOf('cellule') >= 0, 'le CTO la suit d\'office');
      assertEqual(L.instanceRule('Comité innovation').steps.indexOf('cellule'), -1, 'pas le Comité (activable dans le paramétrage)');
      assertTrue(L.DATE_STEPS.indexOf('cellule') < 0, 'elle se valide comme l\'ordre du jour (une ligne Instance_Validations), pas par une date');
    });

    it('condition de validation : au moins un point à l\'ordre du jour ; rien d\'autre ne bloque (une cellule op sans commentaire est valable)', function () {
      const ctx = pts => ({ seance: { points: pts }, cfg: {}, sched: [], conflicts: {}, guests: [], relectures: {}, projectIds: [], projectVp: {} });
      const none = L.stepConditions('cellule', ctx([])), some = L.stepConditions('cellule', ctx([{ id: 1, titre: 'A' }]));
      assertEqual(none.length, 1); assertFalse(none[0].ok, 'aucun point : rien à examiner'); assertTrue(!none[0].warn, 'et la condition bloque');
      assertTrue(some.every(c => c.ok), 'un point suffit, commentaires ou non');
    });

    it('résumé : lignes, lignes avec notes de l\'ODJ, lignes avec commentaire de la cellule op (un texte vide ou d\'espaces ne compte pas)', function () {
      const rows = [{ p: { notes: 'a', celluleOp: '' } }, { p: { notes: '  ', celluleOp: ' x ' } }, { p: { notes: '', celluleOp: '   ' } }, { p: { notes: 'b', celluleOp: 'c' } }];
      assertDeepEqual(L.celluleStats(rows), { lines: 4, withNotes: 2, withComment: 2 });
      assertDeepEqual(L.celluleStats([]), { lines: 0, withNotes: 0, withComment: 0 });
    });
  });

  describe('Étape « Cellule op » — colonne Grist', function () {
    it('Instance_Points.Notes_cellule_op : colonne texte créée par le widget (bulle d\'aide), lue dans le modèle de chaque point et sous-point', async function () {
      const col = D.NEW_TABLES.find(t => t.id === 'Instance_Points').cols.find(c => c.id === 'Notes_cellule_op');
      assertTrue(!!col, 'colonne déclarée'); assertEqual(col.type, 'Text'); assertTrue(!!col.description, 'bulle d\'aide');
      await setup({ rows: withData });
      const pts = window.InstancesPage.state.model.seanceById[2].points;
      assertEqual(pts.find(p => p.id === 2).celluleOp, 'À relancer : pièces aux porteurs avant le 8/12.');
      assertEqual(pts.find(p => p.id === 3).celluleOp, '', 'vide par défaut');
      assertEqual(pts.find(p => p.id === 2).subs[0].celluleOp, '');
    });

    it('la liste de choix de Instances.Etapes_actives (créée avant la Cellule op) reçoit le nouveau libellé, les autres choix restent ; rien à faire quand elle l\'a déjà', async function () {
      const api = window.CoreGrist, saved = { c: api.columnChoices, e: api.ensureChoices }, log = [];
      try {
        api.columnChoices = (t, c) => (t === 'Instances' && c === 'Etapes_actives' ? ['Ordre du jour', 'Invités', "Mail d'invitation", 'Compte rendu', 'Envoi du compte rendu', 'Notifications liées', 'Autre'] : []);
        api.ensureChoices = async (t, c, list) => { log.push([t, c, list]); return true; };
        await setup({});
        const call = log.find(x => x[0] === 'Instances' && x[1] === 'Etapes_actives');
        assertTrue(!!call, 'liste mise à jour');
        assertDeepEqual(call[2], ['Ordre du jour', 'Invités', 'Cellule op', "Mail d'invitation", 'Compte rendu', 'Envoi du compte rendu', 'Notifications liées', 'Autre'], 'les libellés des étapes dans l\'ordre, puis les autres choix déjà là');
        log.length = 0;
        api.columnChoices = (t, c) => (t === 'Instances' && c === 'Etapes_actives' ? L.STEPS.map(s => s.stored) : []);
        await setup({});
        assertEqual(log.filter(x => x[1] === 'Etapes_actives').length, 0, 'liste déjà à jour : aucun appel');
        api.ensureChoices = async () => { throw new Error('droits insuffisants'); };
        api.columnChoices = () => ['Ordre du jour'];
        await setup({});
        assertTrue(!!q('.in-band'), 'un refus de Grist ne bloque pas la page');
      } finally { api.columnChoices = saved.c; api.ensureChoices = saved.e; }
    });
  });

  // ---------------------------------------------------------------------------------------------
  // Partie 2 — la page
  // ---------------------------------------------------------------------------------------------
  describe('Étape « Cellule op » — page Instances', function () {
    it('la frise a une puce « Invités » n°2 juste après l\'ODJ, puis « Cellule op » n°3 ; l\'étape s\'ouvre sur « 3 · Cellule op »', async function () {
      await setup({ rows: withData });
      assertDeepEqual(qa('.in-chip:not(.in-macro)').map(c => c.textContent.replace(/\s+/g, ' ').trim()), ['1ODJ', '2Invités', '3Cellule op', '4Invitation', '5CR', '6Envoi CR', '7Notifs']);
      assertEqual(text('.in-chip.in-macro'), '0/7');
      click('step', { v: 'cellule' });
      assertEqual(text('.in-panel h2'), '3 · Cellule op');
      assertTrue(q('.in-chip.in-sel-on').textContent.indexOf('Cellule op') >= 0, 'puce sélectionnée');
    });

    it('un tableau à trois colonnes : une ligne par point ET sous-point dans l\'ordre de passage, notes de l\'ODJ en lecture seule, commentaire de la cellule op éditable', async function () {
      await setup({ rows: withData });
      click('step', { v: 'cellule' });
      assertDeepEqual(qa('.in-coth').map(e => e.textContent), ['Sujet de l\'ODJ', 'Notes de l\'ODJ', 'Commentaires de la cellule op']);
      assertDeepEqual(qa('.in-coc[data-copt]').map(e => e.dataset.copt), ['1', '2', '23', '3'], 'points 1, 2, son sous-point 23, puis 3 (sous-points toujours listés, sans plier)');
      assertEqual(qa('.in-coc').length, 12, 'trois cellules par ligne');
      assertTrue(rowOf(23).classList.contains('in-sub') && !rowOf(2).classList.contains('in-sub'), 'le sous-point est en retrait');
      assertTrue(!!rowOf(23).querySelector('.in-cosubln'), 'et relié à son point');
      assertEqual(text('.in-coc[data-copt="1"] .in-cottl'), 'Approbation du compte rendu');
      assertEqual(text('.in-coc[data-copt="2"] .in-cotime'), '09:4009:45', 'heure de début et de fin, comme dans l\'ODJ (le point prend le total de son sous-point : 5 min)');
      // notes de l'ODJ : texte lu, aucune zone de saisie ; sans note, un tiret
      const notesCell = id => rowOf(id).nextElementSibling;
      assertIncludes(notesCell(2).textContent, 'Version V3 à partager avant le 10/12.');
      assertEqual(notesCell(2).querySelectorAll('textarea, input').length, 0, 'lecture seule');
      assertIncludes(notesCell(23).textContent, 'Karine confirme.');
      assertEqual(notesCell(1).textContent.replace(/\s+/g, ' ').trim().replace('Notes de l\'ODJ', '').trim(), '—', 'pas de note : un tiret');
      assertEqual(notesCell(1).querySelectorAll('.in-conote').length, 0);
      // commentaires : une zone de texte par ligne, valeur reprise de la colonne
      assertEqual(qa('textarea[data-chg="co-cmt"]').length, 4);
      assertEqual(cmt(2).value, 'À relancer : pièces aux porteurs avant le 8/12.'); assertEqual(cmt(3).value, '');
      assertTrue(cmt(2).classList.contains('in-has') && !cmt(1).classList.contains('in-has'), 'zone teintée quand elle a un commentaire (pas pour des espaces seuls)');
      assertIncludes(cmt(2).getAttribute('aria-label'), 'INNOVX — jalon');
      assertEqual(cmt(3).placeholder, 'Commentaire de la cellule op…');
      assertEqual(text('.in-toolbar .in-total'), '4 lignes · 2 avec notes de l\'ODJ · 1 commentaire de la cellule op');
    });

    it('chaque ligne rappelle la nature, le grand programme, les projets et les présentateurs (lecture seule)', async function () {
      await setup({ rows: d => { withData(d); d.Grands_Programmes = [{ id: 1, Nom: 'InnovationS' }, { id: 2, Nom: 'PUI' }]; d.Instance_Points.find(p => p.id === 2).Grands_programmes = ['L', 2]; } });
      click('step', { v: 'cellule' });
      const meta = rowOf(2).querySelector('.in-cometa');
      assertEqual(meta.querySelector('.in-conat').textContent.trim(), 'Discussion');
      assertEqual(meta.querySelector('.in-pgm').textContent, 'PUI'); assertEqual(meta.querySelector('.in-pgm').title, 'Grand programme : PUI');
      assertEqual(meta.querySelectorAll('.in-tag.in-proj').length, 1, 'le projet relié au point');
      assertTrue(!!rowOf(3).querySelector('.in-tag.in-pres'), 'les présentateurs du point 3');
      assertEqual(rowOf(2).querySelectorAll('button').length, 0, 'rien à cliquer dans la colonne des sujets');
    });

    it('écrire un commentaire : écrit à la sortie du champ dans Notes_cellule_op, « Enregistré à HH:MM » reste affiché, Entrée = retour à la ligne (aucun point ajouté)', async function () {
      await setup({ rows: withData });
      click('step', { v: 'cellule' });
      const before = calls('AddRecord', 'Instance_Points').length;
      const ta = cmt(3);
      setValue(ta, 'Voir avec la DRFIP\nsur le calendrier'); fire(ta, 'input');
      assertTrue(cmt(3).classList.contains('in-has'), 'teintée dès la frappe');
      assertEqual(qa('.in-cosaved')[3].textContent, '', 'rien d\'enregistré avant la sortie du champ');
      const ev = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }); ta.dispatchEvent(ev);
      assertFalse(ev.defaultPrevented, 'Entrée : retour à la ligne natif');
      fire(ta, 'change');
      await waitFor(() => cmtWrites().length === 1, 'commentaire écrit');
      assertEqual(cmtWrites()[0].id, 3); assertEqual(cmtWrites()[0].fields.Notes_cellule_op, 'Voir avec la DRFIP\nsur le calendrier');
      assertEqual(calls('AddRecord', 'Instance_Points').length, before, 'aucun point ajouté');
      assertTrue(/^Enregistré à \d\d:\d\d$/.test(qa('.in-cosaved')[3].textContent), 'horodatage : ' + qa('.in-cosaved')[3].textContent);
      await new Promise(r => setTimeout(r, 300)); // le modèle se relit, la page se redessine
      assertTrue(/^Enregistré à \d\d:\d\d$/.test(q('.in-coc[data-copt="3"]').nextElementSibling.nextElementSibling.querySelector('.in-cosaved').textContent), '« Enregistré » survit au rendu');
      assertEqual(cmt(3).value, 'Voir avec la DRFIP\nsur le calendrier');
      assertEqual(text('.in-toolbar .in-total'), '4 lignes · 2 avec notes de l\'ODJ · 2 commentaires de la cellule op', 'le résumé suit');
      change('co-cmt', { id: 3 }, '');
      await waitFor(() => cmtWrites().length === 2 && cmtWrites()[1].fields.Notes_cellule_op === '', 'commentaire effacé');
    });

    it('classement des points (même choix que l\'ordre du jour) : Par type et Par programme groupent les lignes sous un intitulé, chaque point suivi de ses sous-points ; le choix est retenu et partagé avec l\'ordre du jour', async function () {
      await setup({ rows: d => { withData(d); d.Grands_Programmes = [{ id: 1, Nom: 'InnovationS' }, { id: 2, Nom: 'PUI' }]; d.Instance_Points.find(p => p.id === 1).Grands_programmes = ['L', 2]; d.Instance_Points.find(p => p.id === 2).Grands_programmes = ['L', 1]; } });
      click('step', { v: 'cellule' });
      assertEqual(qa('.in-toolbar .in-seg [data-act="odj-vue"]').length, 3, 'Timing, Par type, Par programme dans la barre de l\'étape (aucune ligne de plus)');
      assertEqual(qa('.in-cogh, .in-cotbl > .in-grph').length, 0, 'Timing : aucun intitulé');
      click('odj-vue', { v: 'programme' });
      assertDeepEqual(qa('.in-cotbl > .in-grph').map(e => e.textContent.replace(/\s+/g, ' ').trim()), ['ISInnovationS1', 'PUI1', '—Sans programme1'], 'groupes dans l\'ordre de la table, sans programme en dernier (nombre de points, sous-points non comptés)');
      assertDeepEqual(qa('.in-coc[data-copt]').map(e => e.dataset.copt), ['2', '23', '1', '3'], 'InnovationS : point 2 et son sous-point 23 ; PUI : point 1 ; sans programme : point 3');
      assertEqual(lastPrefs().Inst_odj_vue, 'programme', 'retenu par utilisateur');
      click('odj-vue', { v: 'type' });
      assertDeepEqual(qa('.in-coc[data-copt]').map(e => e.dataset.copt), ['1', '3', '2', '23'], 'pour validation (1, 3), puis pour discussion (2 et son sous-point)');
      assertEqual(qa('.in-cotbl > .in-grph').length, 2);
      click('step', { v: 'odj' });
      assertTrue(q('[data-act="odj-vue"][data-v="type"]').classList.contains('in-on'), 'même choix dans l\'ordre du jour');
      click('step', { v: 'cellule' });
      click('odj-vue', { v: 'timing' });
      assertDeepEqual(qa('.in-coc[data-copt]').map(e => e.dataset.copt), ['1', '2', '23', '3'], 'Timing : l\'ordre de passage');
      assertEqual(text('.in-coc[data-copt="2"] .in-cotime'), '09:4009:45', 'l\'heure d\'un point ne change pas avec le classement');
    });

    it('classement : sans table des grands programmes, pas de bouton « Par programme » ; sans point, pas de classement', async function () {
      await setup({ rows: withData });
      click('step', { v: 'cellule' });
      assertEqual(qa('.in-toolbar .in-seg [data-act="odj-vue"]').length, 2);
      await setup({ rows: d => { d.Instance_Points.length = 0; } });
      click('step', { v: 'cellule' });
      assertEqual(qa('.in-toolbar .in-seg').length, 0, 'aucun point : rien à classer');
    });

    it('« Modifier dans l\'ODJ » : ouvre l\'ordre du jour, la zone de notes du point ouverte, le curseur dedans (sous-points dépliés pour un sous-point)', async function () {
      await withLayout(async () => { // page affichée : un champ d'une page masquée ne prend pas le focus
        await setup({ rows: withData });
        click('step', { v: 'cellule' });
        click('co-edit', { id: 23 });
        assertEqual(text('.in-panel h2').split(' · ')[1], 'Ordre du jour', 'retour dans l\'ODJ');
        assertTrue(!!q('.in-pt[data-pt="23"]'), 'le sous-point est déplié');
        const bar = q('.in-notebar textarea[data-id="23"]');
        assertTrue(!!bar, 'zone de notes ouverte'); assertEqual(bar.value, 'Karine confirme.');
        assertTrue(document.activeElement === bar, 'curseur dans la zone de notes');
        assertEqual(calls('UpdateRecord', 'Instance_Points').length, 0, 'rien n\'est écrit');
      });
    });

    it('valider l\'étape écrit Instance_Validations (étape « Cellule op », date du jour) ; sans point à l\'ordre du jour, le bouton est grisé et dit pourquoi', async function () {
      await setup({ rows: withData });
      click('step', { v: 'cellule' });
      assertFalse(q('[data-act="validate"]').disabled, 'des points : on peut valider (même sans commentaire)');
      click('validate');
      await waitFor(() => calls('AddRecord', 'Instance_Validations').length === 1, 'étape validée');
      const added = calls('AddRecord', 'Instance_Validations')[0].fields;
      assertEqual(added.Etape, 'Cellule op'); assertEqual(added.Seance, 2);
      await waitFor(() => q('.in-chip.in-done'), 'puce validée');
      assertEqual(text('.in-chip.in-macro'), '1/7');
      assertIncludes(text('.in-panel .in-stt'), 'Validé le');
      click('reopen');
      assertEqual(calls('RemoveRecord', 'Instance_Validations').length, 1, 'rouvrir supprime la ligne');
      await setup({ rows: d => { d.Instance_Points.length = 0; } });
      click('step', { v: 'cellule' });
      assertTrue(q('[data-act="validate"]').disabled, 'aucun point : rien à valider');
      assertIncludes(q('[data-act="validate"]').title, 'Au moins un point');
      assertIncludes(text('.in-panel'), 'Aucun point à l\'ordre du jour');
    });

    it('vue d\'ensemble : un jalon « Cellule op » (n°3, après celui des invités) avec le nombre de commentaires et de lignes avec notes ; il ouvre l\'étape', async function () {
      await setup({ rows: withData });
      const ms = qa('.in-thread .in-ms');
      assertEqual(ms[2].querySelector('.in-msl').textContent.trim(), 'Cellule op');
      assertEqual(ms[2].querySelector('.in-msn').textContent.trim(), '3');
      assertEqual(ms[2].querySelector('.in-msv').textContent.trim(), '1 commentaire');
      assertEqual(ms[2].querySelector('.in-mss').textContent.trim(), '2 lignes avec notes de l\'ODJ');
      assertEqual(ms[2].dataset.v, 'cellule');
    });

    it('Comité innovation : l\'étape est grisée (non suivie) ; l\'activer dans le paramétrage écrit Etapes_actives avec « Cellule op » et la puce apparaît', async function () {
      await setup({ noPrefs: true });
      await window.loadInstancesUserPreferences();
      await window.grist.docApi.applyUserActions([['UpdateRecord', 'Preferences_Widget', 1, { Inst_instance: '2', Inst_etape: 'macro', Inst_seances: '{}' }]]);
      window.InstancesPage._reset();
      await window.loadInstancesUserPreferences();
      await window.InstancesPage.open();
      const off = () => qa('.in-chip.in-off').map(c => c.textContent.replace(/[–\s]+/g, ' ').trim());
      assertIncludes(off().join('|'), 'Cellule op');
      click('settings-open');
      click('cfg-step', { v: 'cellule' });
      const w = calls('UpdateRecord', 'Instances').pop();
      assertDeepEqual(w.fields.Etapes_actives, ['L', 'Ordre du jour', 'Invités', 'Cellule op', "Mail d'invitation", 'Compte rendu'], 'les étapes du Comité plus la Cellule op, dans l\'ordre des étapes');
      click('settings-close');
      assertEqual(off().indexOf('Cellule op'), -1, 'plus grisée');
      assertTrue(qa('.in-chip:not(.in-off):not(.in-macro)').some(c => /Cellule op/.test(c.textContent)));
    });
  });

  describe('Étape « Cellule op » — mise en page réelle', function () {
    it('la frise garde sa hauteur avec la septième puce : le bandeau reste sur ses deux lignes, de 1154 à 1600 px', async function () {
      await withLayout(async () => {
        await setup({ rows: withData });
        const band = q('.in-band'), stepper = q('.in-stepper');
        assertEqual(qa('.in-chip').length, 8);
        [1154, 1300, 1600].forEach(w => {
          root().style.width = w + 'px';
          assertTrue(stepper.getBoundingClientRect().height <= 32, 'frise sur une seule ligne à ' + w + ' px : ' + stepper.getBoundingClientRect().height);
          assertTrue(band.getBoundingClientRect().height <= 90, 'bandeau de deux lignes à ' + w + ' px : ' + band.getBoundingClientRect().height);
        });
        root().style.width = '';
      });
    });

    it('trois colonnes côte à côte quand il y a de la place, empilées avec leur libellé quand la page est étroite ; la zone de commentaire grandit avec le texte', async function () {
      await withLayout(async () => {
        await setup({ rows: withData });
        click('step', { v: 'cellule' });
        const cells = id => [rowOf(id), rowOf(id).nextElementSibling, rowOf(id).nextElementSibling.nextElementSibling].map(e => e.getBoundingClientRect());
        let c = cells(2);
        assertTrue(c[0].right <= c[1].left + 1 && c[1].right <= c[2].left + 1, 'colonnes l\'une à côté de l\'autre');
        assertTrue(Math.abs(c[0].top - c[1].top) < 2 && Math.abs(c[1].top - c[2].top) < 2, 'sur la même ligne');
        assertEqual(getComputedStyle(q('.in-colbl')).display, 'none', 'libellés de zone cachés (les en-têtes suffisent)');
        const wrap = q('.in-cowrap'); wrap.style.width = '600px';
        c = cells(2);
        assertTrue(c[1].top >= c[0].bottom - 1 && c[2].top >= c[1].bottom - 1, 'empilées');
        assertEqual(getComputedStyle(q('.in-colbl')).display, 'block', 'chaque zone porte son libellé');
        assertEqual(getComputedStyle(q('.in-coth')).display, 'none');
        wrap.style.width = '';
        const ta = cmt(3), h0 = ta.getBoundingClientRect().height;
        setValue(ta, Array.from({ length: 6 }, (x, i) => 'ligne ' + (i + 1)).join('\n')); fire(ta, 'input');
        assertTrue(cmt(3).getBoundingClientRect().height > h0 + 40, 'la zone grandit : ' + h0 + ' → ' + cmt(3).getBoundingClientRect().height);
        assertTrue(ta.getBoundingClientRect().height < 200, 'sans déborder');
        assertEqual(getComputedStyle(ta).borderTopLeftRadius === '999px', false, 'une zone de texte, pas une pastille');
      });
    });
  });
})();
