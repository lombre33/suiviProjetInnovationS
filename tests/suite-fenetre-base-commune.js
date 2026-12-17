/**
 * Non-regression suite : base commune des fenêtres (js/core/window-guard.js) — audit approfondi M4, 17/12/2026.
 *
 * Constat de l'audit : « aucune des sept fenêtres (projet créer/modifier, ligne OPE créer/modifier, personne, poste, structure) ne retient Tab (le focus part derrière), Échap ne fait rien
 * et ne dit rien après une saisie, la croix ferme et perd la saisie sans question, la fiche projet n'a pas de focus à l'ouverture ».
 *
 * Règle générale (toute fenêtre `.cp-modal`, présente ou future), éprouvée sur chaque sorte de fenêtre :
 *  - le focus entre dans la fenêtre à l'ouverture et retourne à ce qui l'a ouverte à la fermeture ;
 *  - Tab ne sort jamais de la fenêtre du dessus (dernier → premier, Maj+Tab premier → dernier, focus resté derrière → dedans) ;
 *  - la croix ET Échap posent la même question « Abandonner la saisie ? » (« Continuer la saisie » / « Abandonner ») dès qu'il y a une saisie ; sans saisie, ils ferment tout de suite ;
 *  - exceptions assumées : « Annuler » (geste explicite), la création de projet dont le brouillon est gardé, les fenêtres sans champ (avis, formule à copier).
 */
(function () {
  'use strict';

  const E = () => window.EscapeClose;
  const G = () => window.WindowGuard;
  const byId = id => document.getElementById(id);
  const press = (key, init, target) => {
    const event = new KeyboardEvent('keydown', Object.assign({ key, bubbles: true, cancelable: true }, init || {}));
    (target || document.activeElement || document.body).dispatchEvent(event);
    return event;
  };
  const escape = () => press('Escape', {}, document.body);
  const isShown = el => !!el && el.isConnected && !el.classList.contains('cp-hidden');

  async function loadFixtureState() {
    const tables = await window.CoreGrist.loadAllTables();
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
  }
  let draftStatus = null;
  function cleanup() {
    if (draftStatus) { window.CoreDrafts.status = draftStatus; draftStatus = null; }
    document.querySelectorAll('.cp-modal').forEach(m => {
      if (m.id === 'cp-project-modal') { m.classList.add('cp-hidden'); m.removeAttribute('data-cp-touched'); }
      else if (!/convention/.test(m.id)) m.remove();
    });
    document.querySelectorAll('#wg-outside, .wg-fake').forEach(el => el.remove());
  }

  // Les sept fenêtres de l'audit (projet et ligne OPE se créent comme se modifient).
  const KINDS = [
    // La création garde sa saisie en brouillon (aucune question tant que le brouillon tient) : ici le brouillon ne tient nulle part, pour éprouver la question elle-même.
    { name: 'projet (création)', open: () => window.ProjectModal.open(), find: () => byId('cp-project-modal'), noDraft: true },
    { name: 'projet (modification)', open: () => window.ProjectModal.open(window.CoreState.getTable('Projets')[0]), find: () => byId('cp-project-modal') },
    { name: 'ligne OPE (création)', open: () => window.openCreateOpeModal('OPE-GARDE-1'), find: () => E().topModal() },
    { name: 'personne', open: () => window.openCreatePersonModal(), find: () => E().topModal() },
    { name: 'poste', open: () => window.openCreatePosteModal(''), find: () => E().topModal() },
    { name: 'structure', open: () => window.openCreateStructureModal(''), find: () => E().topModal() }
  ];
  async function openKind(kind) {
    await loadFixtureState(); cleanup();
    const opener = document.createElement('button');
    opener.type = 'button'; opener.id = 'wg-outside'; opener.textContent = 'ouvre';
    document.body.appendChild(opener);
    opener.focus();
    if (kind.noDraft && !draftStatus) { draftStatus = window.CoreDrafts.status; window.CoreDrafts.status = () => ({ where: 'none', reason: 'essai' }); }
    kind.open();
    await wait(15);
    const modal = kind.find();
    assertTrue(isShown(modal), `${kind.name} : la fenêtre est ouverte`);
    return { modal, opener };
  }
  // Un vrai champ de saisie atteignable (pas une recherche de liste : elle ouvre sa liste au focus, qu'Échap referme d'abord).
  const editable = modal => G().tabbables(modal).find(el => el.matches('input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([data-ref]):not([placeholder="Rechercher…"])'));
  const typeIn = modal => {
    const field = editable(modal); field.value = 'saisie à garder'; field.focus(); E().markTouched(modal);
    modal.querySelectorAll('.cp-ref-list').forEach(list => list.classList.add('cp-hidden'));   // une liste de suggestions déjà ouverte (le poste) prendrait le premier Échap
    return field;
  };
  const closed = (kind, modal) => kind.name.startsWith('projet') ? !isShown(modal) : !modal.isConnected;

  describe('Base commune des fenêtres : le focus entre à l\'ouverture et revient à la fermeture', function () {
    KINDS.forEach(kind => {
      it(`${kind.name} : le focus est dans la fenêtre dès l'ouverture, puis retourne au bouton qui l'a ouverte`, async function () {
        const { modal, opener } = await openKind(kind);
        assertTrue(modal.contains(document.activeElement), `${kind.name} : le focus est entré dans la fenêtre (sinon Tab part derrière)`);
        const box = modal.querySelector('.cp-box');
        assertTrue(!!box.getAttribute('aria-label') || !!box.getAttribute('aria-labelledby'), `${kind.name} : la boîte porte le nom de la fenêtre (lecteur d'écran)`);
        modal.querySelector('[data-cp-cancel]').click();
        await wait(15);
        assertTrue(closed(kind, modal), `${kind.name} : fermée par « Annuler »`);
        assertTrue(document.activeElement === opener, `${kind.name} : le focus est retourné au bouton qui avait ouvert la fenêtre`);
        cleanup();
      });
    });

    it('une fenêtre ouverte depuis une autre rend le focus au champ de la première, pas à la page', async function () {
      const { modal } = await openKind(KINDS[0]);
      const field = editable(modal);
      field.focus();
      window.openCreatePersonModal();
      await wait(15);
      const person = byId('cp-person-modal');
      assertTrue(!!person && person.contains(document.activeElement), 'la personne a pris le focus');
      person.querySelector('[data-cp-cancel]').click();
      await wait(15);
      assertTrue(document.activeElement === field, 'le focus est revenu au champ de la fiche projet où l\'on écrivait');
      cleanup();
    });

    it('un ouvreur disparu de la page ne laisse pas le focus sur <body> : la fenêtre restante le reprend', async function () {
      const { modal, opener } = await openKind(KINDS[0]);
      window.openCreatePersonModal();
      await wait(15);
      const person = byId('cp-person-modal');
      person._guardOpener = null;
      opener.remove();
      person.remove();
      await wait(15);
      assertTrue(modal.contains(document.activeElement), 'la fiche projet, restée ouverte, reprend le focus');
      cleanup();
    });
  });

  describe('Base commune des fenêtres : Tab reste dans la fenêtre', function () {
    KINDS.forEach(kind => {
      it(`${kind.name} : Tab sur le dernier élément revient au premier, Maj+Tab sur le premier va au dernier`, async function () {
        const { modal } = await openKind(kind);
        const list = G().tabbables(modal);
        assertTrue(list.length >= 3, `${kind.name} : la fenêtre a au moins trois éléments atteignables (${list.length})`);
        list.forEach(el => assertTrue(modal.contains(el) && getComputedStyle(el).visibility !== 'hidden', `${kind.name} : seuls des éléments visibles de la fenêtre comptent`));
        const first = list[0], last = list[list.length - 1];
        last.focus();
        const forward = press('Tab');
        assertTrue(forward.defaultPrevented, `${kind.name} : Tab sur le dernier est repris par la fenêtre`);
        assertTrue(document.activeElement === first, `${kind.name} : et ramène au premier`);
        const backward = press('Tab', { shiftKey: true });
        assertTrue(backward.defaultPrevented, `${kind.name} : Maj+Tab sur le premier est repris`);
        assertTrue(document.activeElement === last, `${kind.name} : et va au dernier`);
        cleanup();
      });

      it(`${kind.name} : Tab au milieu de la fenêtre n'est pas détourné, et un focus resté derrière la fenêtre y rentre`, async function () {
        const { modal, opener } = await openKind(kind);
        const list = G().tabbables(modal);
        list[0].focus();
        assertFalse(press('Tab').defaultPrevented, `${kind.name} : sur le premier élément, Tab avance normalement`);
        const box = modal.querySelector('.cp-box');
        assertEqual(box.getAttribute('tabindex'), '-1', `${kind.name} : la boîte peut prendre le focus`);
        box.focus();
        const fromBox = press('Tab');
        assertTrue(fromBox.defaultPrevented && document.activeElement === list[0], `${kind.name} : de la boîte, Tab va au premier élément`);
        opener.focus();
        assertFalse(modal.contains(document.activeElement), 'le focus est derrière la fenêtre');
        const stray = press('Tab');
        assertTrue(stray.defaultPrevented && document.activeElement === list[0], `${kind.name} : Tab depuis la page derrière ramène dans la fenêtre`);
        opener.focus();
        const strayBack = press('Tab', { shiftKey: true });
        assertTrue(strayBack.defaultPrevented && document.activeElement === list[list.length - 1], `${kind.name} : Maj+Tab depuis la page derrière arrive au dernier élément`);
        cleanup();
      });
    });

    it('un calendrier ou une autre fenêtre qui a le focus garde sa propre touche Tab ; Ctrl/Alt+Tab ne sont jamais repris', async function () {
      const { modal } = await openKind(KINDS[0]);
      const pop = document.createElement('div'); pop.className = 'dp-pop wg-fake'; pop.setAttribute('role', 'dialog'); pop.innerHTML = '<button type="button">1</button>';
      document.body.appendChild(pop);
      pop.querySelector('button').focus();
      assertFalse(press('Tab').defaultPrevented, 'calendrier : Tab lui appartient');
      const viewer = document.createElement('div'); viewer.className = 'wg-fake'; viewer.setAttribute('role', 'dialog'); viewer.setAttribute('aria-modal', 'true'); viewer.innerHTML = '<button type="button">pièce</button>';
      document.body.appendChild(viewer);
      viewer.querySelector('button').focus();
      assertFalse(press('Tab').defaultPrevented, 'visionneuse ouverte par-dessus : Tab lui appartient');
      const list = G().tabbables(modal);
      list[list.length - 1].focus();
      assertFalse(press('Tab', { ctrlKey: true }).defaultPrevented, 'Ctrl+Tab (onglets du navigateur) n\'est pas pris');
      assertFalse(press('Tab', { altKey: true }).defaultPrevented, 'Alt+Tab non plus');
      cleanup();
    });

    it('un bouton invisible (« Précédent » au premier onglet) ou désactivé n\'est pas un arrêt de Tab', async function () {
      const { modal } = await openKind(KINDS[0]);
      const prev = modal.querySelector('[data-cp-prev]');
      assertTrue(!!prev, 'la fiche a un bouton Précédent');
      assertTrue(G().tabbables(modal).includes(prev), 'visible : atteignable');
      prev.style.visibility = 'hidden';   // le style du widget (`[data-cp-off]`) n'est pas chargé par la page de test : on pose son effet
      assertFalse(G().tabbables(modal).includes(prev), 'invisible : exclu');
      const save = modal.querySelector('[data-cp-save]');
      save.disabled = true;
      assertFalse(G().tabbables(modal).includes(save), 'désactivé : exclu');
      save.disabled = false; prev.style.visibility = '';
      cleanup();
    });
  });

  describe('Base commune des fenêtres : la croix et Échap posent la même question après une saisie', function () {
    KINDS.forEach(kind => {
      it(`${kind.name} : Échap après une saisie pose « Abandonner la saisie ? » ; rien n'est fermé ni perdu`, async function () {
        const { modal } = await openKind(kind);
        typeIn(modal);
        const event = escape();
        assertTrue(event.defaultPrevented, `${kind.name} : la touche est traitée`);
        const bar = modal.querySelector('.cp-abandon');
        assertTrue(!!bar, `${kind.name} : la question est posée`);
        assertTrue(isShown(modal) && modal.isConnected, `${kind.name} : la fenêtre reste ouverte`);
        assertEqual(bar.querySelector('strong').textContent, 'Abandonner la saisie ?', `${kind.name} : la question`);
        assertDeepEqual(Array.from(bar.querySelectorAll('button')).map(b => b.textContent), ['Continuer la saisie', 'Abandonner'], `${kind.name} : deux boutons, dans cet ordre`);
        assertEqual(bar.getAttribute('role'), 'alertdialog', 'annoncée au lecteur d\'écran');
        assertTrue(document.activeElement === bar.querySelector('[data-cp-abandon-keep]'), `${kind.name} : « Continuer la saisie » a le focus (la réponse sûre)`);
        assertTrue(Array.from(modal.querySelector('.cp-box').children).filter(c => c !== bar && !c.hidden).every(c => c.hasAttribute('inert')), `${kind.name} : le reste de la fenêtre ne répond plus`);
        assertEqual(modal.querySelectorAll('.cp-abandon').length, 1, 'une seule question');
        const footer = modal.querySelector('.cp-box > .cp-actions');
        assertTrue(footer.hidden, `${kind.name} : la question remplace le pied de la fenêtre (rien ne se recouvre)`);
        assertTrue(bar.getBoundingClientRect().height >= footer.getBoundingClientRect().height || footer.getBoundingClientRect().height === 0, `${kind.name} : la question a au moins la hauteur du pied (la fenêtre ne bouge pas)`);
        // Tab reste dans la question.
        const list = G().tabbables(modal);
        assertDeepEqual(list.map(el => el.textContent), ['Continuer la saisie', 'Abandonner'], `${kind.name} : seuls les deux boutons sont atteignables`);
        assertFalse(press('Tab').defaultPrevented, `${kind.name} : de « Continuer la saisie », Tab avance vers « Abandonner » normalement`);
        bar.querySelector('[data-cp-abandon-go]').focus();
        assertTrue(press('Tab').defaultPrevented && document.activeElement === bar.querySelector('[data-cp-abandon-keep]'), `${kind.name} : de « Abandonner », Tab revient à « Continuer la saisie » : la question retient Tab`);
        cleanup();
      });

      it(`${kind.name} : « Continuer la saisie » (ou un second Échap) rend la fenêtre telle qu'elle était, le focus dans le champ`, async function () {
        const { modal } = await openKind(kind);
        const field = typeIn(modal);
        escape();
        modal.querySelector('[data-cp-abandon-keep]').click();
        assertFalse(!!modal.querySelector('.cp-abandon'), `${kind.name} : la question disparaît`);
        assertEqual(modal.querySelectorAll('[inert]').length, 0, `${kind.name} : plus rien n'est inerte`);
        assertFalse(modal.querySelector('.cp-box > .cp-actions').hidden, `${kind.name} : le pied est rendu`);
        assertEqual(field.value, 'saisie à garder', `${kind.name} : la saisie est intacte`);
        assertTrue(document.activeElement === field, `${kind.name} : le focus retourne là où la personne écrivait`);
        // Échap pendant la question = « Continuer la saisie ».
        escape();
        assertTrue(!!modal.querySelector('.cp-abandon'), 'Échap repose la question');
        const second = escape();
        assertTrue(second.defaultPrevented, 'et Échap pendant la question est traité');
        assertFalse(!!modal.querySelector('.cp-abandon'), `${kind.name} : Échap pendant la question = « Continuer la saisie »`);
        assertTrue(isShown(modal) && modal.isConnected, `${kind.name} : toujours ouverte`);
        assertEqual(field.value, 'saisie à garder');
        cleanup();
      });

      it(`${kind.name} : la croix pose EXACTEMENT la même question qu'Échap ; « Abandonner » ferme comme la croix`, async function () {
        const { modal, opener } = await openKind(kind);
        typeIn(modal);
        escape();
        const viaEscape = modal.querySelector('.cp-abandon').innerHTML;
        modal.querySelector('[data-cp-abandon-keep]').click();
        let closes = 0;
        modal.querySelector('[data-cp-close]').addEventListener('click', () => closes++);
        modal.querySelector('[data-cp-close]').click();
        const bar = modal.querySelector('.cp-abandon');
        assertTrue(!!bar, `${kind.name} : la croix pose la question`);
        assertEqual(bar.innerHTML, viaEscape, `${kind.name} : la même, mot pour mot`);
        assertTrue(isShown(modal) && modal.isConnected, `${kind.name} : la croix n'a rien fermé`);
        assertEqual(closes, 0, `${kind.name} : le clic sur la croix n'a pas atteint la fenêtre`);
        // La croix pendant la question ne ferme rien non plus, et ne repose pas une deuxième question.
        modal.querySelector('[data-cp-close]').click();
        assertEqual(modal.querySelectorAll('.cp-abandon').length, 1, 'toujours une seule question');
        modal.querySelector('[data-cp-abandon-go]').click();
        await wait(15);
        assertTrue(closed(kind, modal), `${kind.name} : « Abandonner » ferme la fenêtre`);
        assertTrue(document.activeElement === opener, `${kind.name} : le focus retourne au bouton qui l'avait ouverte`);
        if (kind.name.startsWith('projet')) {
          assertFalse(modal.hasAttribute('data-cp-touched'), 'le repère « modifiée » est tombé');
          assertFalse(!!modal.querySelector('.cp-abandon'), 'la fiche réutilisée n\'a plus de question');
          assertEqual(modal.querySelectorAll('[inert]').length, 0, 'ni de zone inerte');
          assertFalse(modal.querySelector('.cp-box > .cp-actions').hidden, 'et son pied est là');
        }
        cleanup();
      });

      it(`${kind.name} : sans saisie, la croix et Échap ferment tout de suite ; « Annuler » ferme toujours sans question`, async function () {
        let r = await openKind(kind);
        escape();
        if (!closed(kind, r.modal)) escape();   // le poste ouvre une liste de suggestions : un premier Échap la referme
        await wait(15);
        assertTrue(closed(kind, r.modal), `${kind.name} : Échap sans saisie ferme`);
        r = await openKind(kind);
        r.modal.querySelector('[data-cp-close]').click();
        await wait(15);
        assertTrue(closed(kind, r.modal), `${kind.name} : la croix sans saisie ferme`);
        r = await openKind(kind);
        typeIn(r.modal);
        r.modal.querySelector('[data-cp-cancel]').click();
        await wait(15);
        assertTrue(closed(kind, r.modal), `${kind.name} : « Annuler » est un geste explicite, il ferme même après une saisie`);
        assertFalse(!!r.modal.querySelector('.cp-abandon'), 'sans poser de question');
        cleanup();
      });
    });

    it('la question est posée une seule fois par fenêtre, et seulement à la fenêtre du dessus', async function () {
      const { modal } = await openKind(KINDS[1]);
      window.openCreatePersonModal();
      await wait(15);
      const person = byId('cp-person-modal');
      E().markTouched(modal); E().markTouched(person);
      person.querySelector('input:not([type="hidden"]):not([placeholder="Rechercher…"])').value = 'saisie';
      escape();
      assertTrue(!!person.querySelector('.cp-abandon'), 'la question est posée à la personne (dessus)');
      assertFalse(!!modal.querySelector('.cp-abandon'), 'pas à la fiche projet dessous');
      person.querySelector('[data-cp-abandon-go]').click();
      await wait(15);
      assertFalse(person.isConnected, 'la personne est abandonnée');
      escape();
      assertTrue(!!modal.querySelector('.cp-abandon'), 'Échap suivant interroge la fiche projet');
      cleanup();
    });

    it('une saisie en cours dans une liste ouverte : Échap referme la liste d\'abord, la question vient au second Échap', async function () {
      const { modal } = await openKind(KINDS[1]);
      E().markTouched(modal);
      const list = modal.querySelector('.cp-ref-list');
      list.classList.remove('cp-hidden');
      escape();
      assertTrue(list.classList.contains('cp-hidden'), 'la liste se referme');
      assertFalse(!!modal.querySelector('.cp-abandon'), 'sans question');
      escape();
      assertTrue(!!modal.querySelector('.cp-abandon'), 'au second Échap la question est posée');
      cleanup();
    });
  });

  describe('Base commune des fenêtres : ce qui ne demande rien', function () {
    it('la création d\'un projet dont le brouillon est gardé se ferme sans question (la saisie est retrouvable dans « Brouillons »)', async function () {
      await loadFixtureState(); cleanup();
      const modal = window.ProjectModal.open();
      await wait(15);
      setValue(modal.querySelector('#cp-Projet'), 'Projet à garder');
      E().markTouched(modal);
      modal._draft.flushNow();
      assertTrue(modal._draft.safeToClose(), 'le brouillon est gardé quelque part');
      escape();
      assertFalse(!!modal.querySelector('.cp-abandon'), 'aucune question');
      assertFalse(isShown(modal), 'fermée : rien n\'est perdu');
      cleanup();
    });

    it('la création d\'un projet dont le brouillon n\'est gardé NULLE PART pose la question', async function () {
      await loadFixtureState(); cleanup();
      const modal = window.ProjectModal.open();
      await wait(15);
      const original = window.CoreDrafts.status;
      window.CoreDrafts.status = () => ({ where: 'none', reason: 'essai' });
      try {
        setValue(modal.querySelector('#cp-Projet'), 'Projet perdu');
        E().markTouched(modal);
        modal._draft.flushNow();
        escape();
        assertTrue(!!modal.querySelector('.cp-abandon'), 'le brouillon ne tient nulle part : la question est posée');
        assertTrue(isShown(modal), 'la fenêtre reste ouverte');
      } finally { window.CoreDrafts.status = original; }
      cleanup();
    });

    it('la création d\'un projet « touchée » sans rien saisir de plus que le départ se ferme sans question', async function () {
      await loadFixtureState(); cleanup();
      const modal = window.ProjectModal.open();
      await wait(15);
      E().markTouched(modal);
      escape();
      assertFalse(!!modal.querySelector('.cp-abandon'), 'rien à perdre : pas de question');
      assertFalse(isShown(modal), 'fermée');
      cleanup();
    });

    it('la MODIFICATION d\'un projet, elle, demande toujours (aucun brouillon ne la garde)', async function () {
      const { modal } = await openKind(KINDS[1]);
      E().markTouched(modal);
      escape();
      assertTrue(!!modal.querySelector('.cp-abandon'), 'la question est posée en modification');
      cleanup();
    });

    it('les avis de convention (sans champ ni croix de saisie) se ferment à Échap, même après un clic dedans', async function () {
      const { modal } = await openKind(KINDS[1]);
      const notice = byId('cp-convention-notice');
      notice.classList.remove('cp-hidden');
      await wait(15);
      E().markTouched(notice);
      escape();
      assertTrue(notice.classList.contains('cp-hidden'), 'l\'avis est fermé');
      assertFalse(!!notice.querySelector('.cp-abandon'), 'sans question');
      assertTrue(isShown(modal), 'la fiche reste');
      cleanup();
    });

    it('une fenêtre sans champ à remplir (formule à copier) ne pose jamais de question, même après un clic sur « Copier »', async function () {
      await loadFixtureState(); cleanup();
      const modal = document.createElement('div');
      modal.className = 'cp-modal cp-person-modal wg-fake';
      modal.innerHTML = '<div class="cp-box" role="dialog" aria-modal="true"><div class="cp-head"><h2>Formule</h2><button type="button" data-cp-close aria-label="Fermer">×</button></div>' +
        '<div class="cp-body"><textarea readonly>=1</textarea></div><div class="cp-actions"><button type="button" data-cp-save>Copier la formule</button></div></div>';
      document.body.appendChild(modal);
      modal.querySelector('[data-cp-close]').addEventListener('click', () => modal.remove());
      await wait(15);
      E().markTouched(modal);
      assertFalse(G().needsQuestion(modal), 'rien à perdre');
      escape();
      assertFalse(modal.isConnected, 'Échap ferme');
      cleanup();
    });
  });

  describe('Base commune des fenêtres : toute fenêtre du code est couverte', function () {
    it('chaque script qui crée une fenêtre « cp-modal » lui donne une croix `data-cp-close` (ou est listé ici avec sa raison)', async function () {
      const html = await (await fetch('../index.html', { cache: 'no-store' })).text();
      const names = Array.from(html.matchAll(/<script src="(js\/[^"]+)"/g)).map(m => m[1]);
      assertTrue(names.length > 40, 'la liste des scripts est lue');
      // Les fenêtres dont la croix a un autre nom, avec la raison : on les inscrit pour que personne n'en ajoute une sans y penser.
      const OTHER = {
        'js/core/new-tab.js': 'dialogue « Adresse de la page Grist » : ses propres Échap, Entrée et croix (`data-nt-close`), un seul champ d\'adresse',
        'js/components/project-modal.js': 'la fiche (croix) et ses deux avis (`data-cp-convention-close`, sans champ : rien à perdre)'
      };
      const makers = [];
      for (const name of names) {
        const text = await (await fetch('../' + name, { cache: 'no-store' })).text();
        if (/className\s*=\s*'cp-modal|class="cp-modal/.test(text)) makers.push({ name, text });
      }
      assertTrue(makers.length >= 7, `les fenêtres sont repérées (${makers.length} scripts)`);
      const bad = makers.filter(f => !/data-cp-close/.test(f.text) && !OTHER[f.name]).map(f => f.name);
      assertDeepEqual(bad, [], `une fenêtre sans croix « data-cp-close » échappe à la base commune (question, Tab, focus) : donnez-lui sa croix, ou inscrivez-la ici avec sa raison : ${bad.join(', ')}`);
      Object.keys(OTHER).forEach(name => assertTrue(makers.some(f => f.name === name), `${name} crée bien une fenêtre (la liste ci-dessus est à jour)`));
    });
  });
})();
