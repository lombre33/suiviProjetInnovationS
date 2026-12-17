/**
 * Non-regression suite : la touche Échap ferme la fenêtre ouverte (js/core/escape-close.js) — 07/12/2026.
 *
 * Le « parcours » du vrai index.html (tests/run-parcours.js) a constaté qu'AUCUNE fenêtre du widget (fiche projet, ligne OPE, personne, poste, structure) ne se fermait
 * à Échap, et que le menu des Instances restait ouvert quand le focus était retombé sur <body>. Règle générale, pas un cas : Échap fait ce que fait la croix de
 * la fenêtre, sauf si une liste ouverte doit se refermer d'abord ou pendant une composition ; si la personne a commencé à la modifier, la croix et Échap posent la question « Abandonner la saisie ? » (tests/suite-fenetre-base-commune.js).
 */
(function () {
  'use strict';

  const E = () => window.EscapeClose;
  const key = (el, init) => { const event = new KeyboardEvent('keydown', Object.assign({ key: 'Escape', bubbles: true, cancelable: true }, init || {})); (el || document.body).dispatchEvent(event); return event; };
  const shown = el => !!el && !el.classList.contains('cp-hidden') && document.body.contains(el);

  async function loadFixtureState() {
    const tables = await window.CoreGrist.loadAllTables();
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
  }
  // Ferme tout ce qui traînerait d'un test précédent (la fiche projet est une seule fenêtre réutilisée).
  function cleanup() {
    document.querySelectorAll('.cp-modal').forEach(m => { if (m.id === 'cp-project-modal') { m.classList.add('cp-hidden'); m.removeAttribute('data-cp-touched'); } else if (!/convention/.test(m.id)) m.remove(); });
  }

  describe('Échap ferme la fenêtre ouverte — toutes les fenêtres du widget', function () {
    it('la fiche projet (création ET modification) se ferme à Échap, et se rouvre ensuite comme neuve', async function () {
      await loadFixtureState(); cleanup();
      const modal = window.ProjectModal.open();
      assertTrue(shown(modal), 'ouverte');
      const event = key();
      assertFalse(shown(modal), 'fermée par Échap');
      assertTrue(event.defaultPrevented, 'la touche est traitée');
      const row = window.CoreState.getTable('Projets')[0];
      window.ProjectModal.open(row);
      assertTrue(shown(modal), 'rouverte en modification');
      key();
      assertFalse(shown(modal), 'modification : fermée par Échap');
    });

    it('la ligne OPE, la personne, le poste et la structure se ferment à Échap (fenêtres créées puis retirées de la page)', async function () {
      await loadFixtureState(); cleanup();
      const opens = [
        ['cp-ope-modal', () => window.openCreateOpeModal('OPE-ESC')],
        ['cp-person-modal', () => window.openCreatePersonModal()],
        ['cp-poste-modal', () => window.openCreatePosteModal('')],
        ['cp-structure-modal', () => window.openCreateStructureModal('')]
      ];
      for (const [name, open] of opens) {
        const modal = open();
        const el = modal && modal.nodeType === 1 ? modal : document.querySelector('.cp-modal:not(.cp-hidden):last-of-type') ;
        const top = E().topModal();
        assertTrue(!!top, `${name} : ouverte (une fenêtre est affichée)`);
        const before = document.querySelectorAll(E().MODAL).length;
        // Une liste de choix ouverte à l'ouverture (suggestions du champ Structure du poste) se referme d'abord : au plus deux Échap.
        key();
        if (document.querySelectorAll(E().MODAL).length >= before) key();
        assertTrue(document.querySelectorAll(E().MODAL).length < before, `${name} : fermée par Échap (au plus deux touches)`);
        cleanup();
        void el;
      }
    });

    it('avec deux fenêtres ouvertes, Échap ferme la plus récente puis l\'autre (une fiche ouverte depuis une autre)', async function () {
      await loadFixtureState(); cleanup();
      const project = window.ProjectModal.open();
      window.openCreatePersonModal();
      const person = document.getElementById('cp-person-modal');
      assertTrue(!!person && shown(person), 'la personne est ouverte au-dessus du projet');
      key();
      assertFalse(document.body.contains(person) && shown(person), 'la personne se ferme d\'abord');
      assertTrue(shown(project), 'la fiche projet reste ouverte');
      key();
      assertFalse(shown(project), 'puis la fiche projet');
    });
  });

  describe('Échap ne perd jamais une saisie ni ne casse ce qui traite déjà la touche', function () {
    it('une fiche modifiée par la personne ne se ferme pas d\'une touche : Échap pose la question « Abandonner la saisie ? » (17/12/2026, audit M4), la croix aussi', async function () {
      await loadFixtureState(); cleanup();
      const modal = window.ProjectModal.open(window.CoreState.getTable('Projets')[0]);
      E().markTouched(modal);
      assertTrue(E().isTouched(modal));
      const event = key();
      assertTrue(shown(modal), 'toujours ouverte : on ne perd pas une fiche à moitié remplie');
      assertTrue(event.defaultPrevented, 'la touche est traitée : Échap n\'est plus muet');
      assertTrue(!!modal.querySelector('.cp-abandon'), 'et dit pourquoi la fenêtre reste : la question est posée');
      key();
      assertFalse(!!modal.querySelector('.cp-abandon'), 'Échap pendant la question = « Continuer la saisie »');
      modal.querySelector('[data-cp-close]').click();
      assertTrue(shown(modal) && !!modal.querySelector('.cp-abandon'), 'la croix pose la même question');
      modal.querySelector('[data-cp-abandon-go]').click();
      assertFalse(shown(modal), '« Abandonner » ferme');
      await wait(20);
      assertFalse(E().isTouched(modal), 'et le repère « modifiée » tombe avec la fenêtre : la fiche, réutilisée, rouvre propre');
      window.ProjectModal.open();
      key();
      assertFalse(shown(modal), 'rouverte intacte : Échap la ferme à nouveau');
    });

    it('un geste PROGRAMMATIQUE (la fiche remplit ses champs à l\'ouverture) ne compte pas comme une modification ; un geste de la personne, si', async function () {
      await loadFixtureState(); cleanup();
      const modal = window.ProjectModal.open();
      const input = modal.querySelector('#cp-Projet');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      assertFalse(E().isTouched(modal), 'un événement fabriqué par le code (isTrusted faux) n\'est pas une saisie');
      key();
      assertFalse(shown(modal), 'fermée');
    });

    it('une liste de choix ouverte dans la fenêtre se referme d\'abord : Échap ne ferme pas la fenêtre', async function () {
      await loadFixtureState(); cleanup();
      const modal = window.ProjectModal.open();
      const list = modal.querySelector('.cp-ref-list');
      assertTrue(!!list, 'la fiche a des champs à liste');
      list.classList.remove('cp-hidden');
      key();
      assertTrue(shown(modal), 'liste ouverte : la fenêtre reste');
      assertTrue(list.classList.contains('cp-hidden'), 'et la liste est refermée par Échap, même sans focus dans son champ');
      key();
      assertFalse(shown(modal), 'liste refermée : Échap ferme la fenêtre');
      // Le champ qui traite lui-même Échap (sa liste se ferme sur la touche) ne referme pas la fenêtre en plus : une touche = un effet.
      window.ProjectModal.open();
      const input = modal.querySelector('[data-ref="Programme"], [data-ref]');
      const own = modal.querySelector('.cp-ref-list');
      own.classList.remove('cp-hidden'); input.focus();
      key(input);
      assertTrue(shown(modal), 'Échap dans le champ dont la liste est ouverte : la fenêtre reste');
      assertTrue(own.classList.contains('cp-hidden'), 'la liste du champ est refermée');
      key(input);
      assertFalse(shown(modal), 'deuxième Échap : la fenêtre se ferme');
    });

    it('une touche déjà traitée (preventDefault), une composition accentuée ou Ctrl/Alt/Cmd + Échap ne ferment rien', async function () {
      await loadFixtureState(); cleanup();
      const modal = window.ProjectModal.open();
      const handled = e => e.preventDefault();
      document.addEventListener('keydown', handled, true);
      try { key(); } finally { document.removeEventListener('keydown', handled, true); }
      assertTrue(shown(modal), 'traitée ailleurs : on ne la traite pas deux fois');
      key(document.body, { isComposing: true }); assertTrue(shown(modal), 'composition (IME)');
      key(document.body, { ctrlKey: true }); assertTrue(shown(modal), 'Ctrl+Échap');
      key(document.body, { altKey: true }); assertTrue(shown(modal), 'Alt+Échap');
      key(document.body, { metaKey: true }); assertTrue(shown(modal), 'Cmd+Échap');
      key(document.body, { key: 'Enter' }); assertTrue(shown(modal), 'une autre touche');
      const pop = document.createElement('div'); pop.className = 'dp-pop'; document.body.appendChild(pop);
      try { key(); assertTrue(shown(modal), 'un calendrier ouvert se ferme avec sa propre touche : la fenêtre reste'); } finally { pop.remove(); }
      key();
      assertFalse(shown(modal), 'Échap seul ferme');
    });

    it('sans fenêtre ouverte, Échap ne fait rien (et ne lève rien)', function () {
      cleanup();
      assertEqual(E().topModal(), null);
      assertEqual(E().closeTop(), false);
      const event = key();
      assertFalse(event.defaultPrevented, 'la touche reste à la page');
    });
  });
})();
