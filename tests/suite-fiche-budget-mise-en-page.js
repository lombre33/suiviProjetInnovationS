/**
 * Non-regression suite : mise en page de la fiche projet, onglet « Budget et OPE » — audit approfondi F6, 17/12/2026.
 *
 * Constat de l'audit (capture à 1100 px) : le « ? » d'aide du Bailleur tombait sur une ligne à part sous son libellé, et la colonne « Total » du tableau du budget (6 années + total)
 * était coupée à droite : le tableau dépassait de 40 px et défilait de côté, l'en-tête « TOTAL » n'était lisible qu'à moitié.
 *
 * Règle générale, mesurée avec le CSS réel (le reste de la page de test n'en charge aucun) :
 *  - tout « ? » d'aide est sur la ligne de son libellé, dans chaque onglet de la fiche ;
 *  - aucun tableau du budget (une carte par OPE, et le total croisé) ne défile de côté : toutes ses colonnes, « Total » compris, tiennent dans la fenêtre,
 *    à 1280, 1100 et 1000 px d'écran, y compris avec des montants à sept chiffres dans chaque case.
 */
(function () {
  'use strict';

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
  async function loadState() {
    const tables = await window.CoreGrist.loadAllTables();
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
    return tables;
  }
  function installDescriptions(entries) {
    const tableNames = [...new Set(entries.map(e => e.table))];
    window.__mockSetTable('_grist_Tables', { id: tableNames.map((_, i) => i + 1), tableId: tableNames });
    const cols = { id: [], parentId: [], colId: [], description: [] };
    entries.forEach((entry, i) => { cols.id.push(i + 1); cols.parentId.push(tableNames.indexOf(entry.table) + 1); cols.colId.push(entry.col); cols.description.push(entry.description); });
    window.__mockSetTable('_grist_Tables_column', cols);
    return window.CoreGrist.loadColumnDescriptions();
  }
  const closeAll = () => document.querySelectorAll('.cp-modal').forEach(m => { if (m.id === 'cp-project-modal') m.classList.add('cp-hidden'); else if (!/convention/.test(m.id)) m.remove(); });
  const visible = el => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  // Écran de `width` px : la fenêtre (`position: fixed; inset: 0`) est resserrée du côté droit.
  const screen = (modal, width) => { modal.style.right = Math.max(0, document.documentElement.clientWidth - width) + 'px'; };

  describe('Fiche projet, Budget et OPE — rien n\'est coupé, chaque « ? » reste sur la ligne de son libellé', function () {
    it('à 1280, 1100 et 1000 px d\'écran, aucun tableau du budget ne défile de côté : « Total » est entièrement visible, même avec des montants à sept chiffres', async function () {
      const tables = await loadState();
      await withCss(async () => {
        const modal = window.ProjectModal.open(tables.Projets.find(p => p.Acronyme === 'INNOVX'));
        await wait(30);
        modal._setActiveTab('budget');
        // Le cas de l'audit : un projet qui s'étend de 2024 à 2029 (six années + total, la grille de base n'en montre que quatre).
        modal._refs._opes.forEach(card => card.setShape({ years: [2024, 2025, 2026, 2027, 2028, 2029], noMass: true }));
        const cards = Array.from(modal.querySelectorAll('.cp-ope .cp-fin'));
        assertTrue(cards.length >= 1, 'la fiche a au moins un tableau de budget');
        assertTrue(cards[0].querySelectorAll('thead th').length >= 8, 'six années, « Répartition » et « Total »');
        modal.querySelectorAll('.cp-ope .cp-fin tbody td input').forEach(input => { input.value = '1234567'; input.dispatchEvent(new Event('input', { bubbles: true })); });
        let measured = 0;
        for (const width of [1280, 1100, 1000]) {
          screen(modal, width);
          await wait(20);
          modal.querySelectorAll('.cp-fin-wrap').forEach(wrap => {
            if (!visible(wrap)) return;
            measured++;
            const table = wrap.querySelector('table');
            assertTrue(wrap.scrollWidth <= wrap.clientWidth + 0.5, `${width} px : le tableau du budget tient dans la fenêtre sans défiler de côté (${wrap.scrollWidth} px pour ${wrap.clientWidth} px)`);
            const last = table.querySelector('thead th:last-child');
            assertTrue(last.getBoundingClientRect().right <= wrap.getBoundingClientRect().right + 0.5, `${width} px : la dernière colonne (« ${last.textContent.trim()} ») est entièrement visible`);
          });
        }
        assertTrue(measured >= 3, `au moins un tableau mesuré à chaque largeur (${measured} mesures)`);
        closeAll();
      });
    });

    it('le « ? » du Bailleur (description de secours) est sur la ligne de son libellé, dans chaque carte OPE', async function () {
      const tables = await loadState();
      await installDescriptions([]);
      await withCss(async () => {
        const modal = window.ProjectModal.open(tables.Projets.find(p => p.Acronyme === 'INNOVX'));
        await wait(30);
        modal._setActiveTab('budget');
        const icons = Array.from(modal.querySelectorAll('.cp-field')).filter(f => f.querySelector('label[for^="cp-Bailleur"]')).map(f => f.querySelector('.help-icon')).filter(Boolean);
        assertTrue(icons.length >= 1, 'le Bailleur a son « ? »');
        icons.forEach(icon => {
          const label = icon.previousElementSibling;
          assertEqual(label.tagName, 'LABEL');
          const a = label.getBoundingClientRect(), b = icon.getBoundingClientRect();
          assertTrue(Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) < 12, `le « ? » (${Math.round(b.top)}) est sur la ligne du libellé (${Math.round(a.top)} à ${Math.round(a.bottom)}), pas dessous`);
        });
        closeAll();
      });
    });

    it('général : avec une description sur CHAQUE colonne, tous les « ? » des cinq onglets sont sur la ligne de leur libellé', async function () {
      const tables = await loadState();
      const cols = Object.keys(tables.Projets[0]).filter(c => c !== 'id');
      await installDescriptions(cols.map(col => ({ table: 'Projets', col, description: `Aide sur ${col}.` })));
      try {
        await withCss(async () => {
          const modal = window.ProjectModal.open(tables.Projets.find(p => p.Acronyme === 'INNOVX'));
          await wait(30);
          let checked = 0;
          const tabs = Array.from(modal.querySelectorAll('[data-cp-tab]')).map(b => b.dataset.cpTab);
          assertTrue(tabs.length >= 4, 'la fiche a plusieurs onglets');
          tabs.forEach(tab => {
            modal._setActiveTab(tab);
            modal.querySelectorAll('.help-icon').forEach(icon => {
              if (!visible(icon)) return;
              const label = icon.previousElementSibling;
              if (!label || label.tagName !== 'LABEL') return;
              checked++;
              const a = label.getBoundingClientRect(), b = icon.getBoundingClientRect();
              assertTrue(Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) < 12, `onglet ${tab} : le « ? » de « ${label.textContent.trim()} » est sur la ligne de son libellé`);
            });
          });
          assertTrue(checked >= 8, `les « ? » sont bien mesurés (${checked})`);
          closeAll();
        });
      } finally { await installDescriptions([]); }
    });

    it('général : dans la ligne OPE, la personne, le poste et la structure, chaque « ? » est aussi sur la ligne de son libellé', async function () {
      await loadState();
      // Une description sur toutes les colonnes que ces fenêtres savent nommer (les tables du widget, leurs noms de colonnes courants).
      const entries = [];
      const add = (table, names) => names.forEach(col => entries.push({ table, col, description: `Aide sur ${col}.` }));
      Object.keys(window.CoreState.getTable('Annuaire')[0] || {}).forEach(col => add('Annuaire', [col]));
      Object.keys(window.CoreState.getTable('Postes2')[0] || {}).forEach(col => add('Postes2', [col]));
      Object.keys(window.CoreState.getTable('Lignes_OPE')[0] || {}).forEach(col => add('Lignes_OPE', [col]));
      Object.keys(window.CoreState.getTable('Structures')[0] || {}).forEach(col => add('Structures', [col]));
      await installDescriptions(entries);
      try {
        await withCss(async () => {
          let checked = 0;
          const opens = [['ligne OPE', () => window.openCreateOpeModal('OPE-AIDE')], ['personne', () => window.openCreatePersonModal()], ['poste', () => window.openCreatePosteModal('')], ['structure', () => window.openCreateStructureModal('')]];
          for (const [name, open] of opens) {
            closeAll();
            open();
            await wait(30);
            const modal = window.EscapeClose.topModal();
            let here = 0;
            modal.querySelectorAll('.help-icon').forEach(icon => {
              if (!visible(icon)) return;
              const label = icon.previousElementSibling;
              if (!label || label.tagName !== 'LABEL') return;
              here++;
              const a = label.getBoundingClientRect(), b = icon.getBoundingClientRect();
              assertTrue(Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) < 12, `${name} : le « ? » de « ${label.textContent.trim()} » est sur la ligne de son libellé`);
            });
            checked += here;
            closeAll();
          }
          assertTrue(checked >= 4, `des « ? » sont mesurés dans ces fenêtres (${checked})`);
        });
      } finally { await installDescriptions([]); }
    });

    it('un libellé qui porte une bulle d\'aide est repéré (classe has-help), qu\'il soit dans la fiche projet ou dans une autre fenêtre', async function () {
      const field = document.createElement('div');
      field.className = 'cp-field';
      field.innerHTML = '<label for="x">Champ</label><input id="x">';
      document.body.appendChild(field);
      try {
        window.HelpTooltip.attach(field.querySelector('label'), 'Projets', 'ColonneSansDescription', 'Aide de secours.');
        assertTrue(field.querySelector('label').classList.contains('has-help'), 'le libellé est marqué');
        assertTrue(field.querySelector('label + .help-icon') !== null, 'et le « ? » le suit');
      } finally { field.remove(); }
    });
  });
})();
