/**
 * Non-regression suite : le nom d'un projet à l'écran (CoreUtils.projectName) — 07/12/2026.
 *
 * Règle d'Antoine (07/12) : « le nom d'un projet affiché = l'ACRONYME partout ; le titre complet s'ouvre dans la modale ». Le « parcours » du vrai index.html a trouvé un bouton
 * de carte sans aucun nom (Installation des fonds) pour un projet dont l'acronyme n'était que des espaces : chaque page avait sa propre façon de calculer le nom
 * (`Acronyme || Projet || 'Sans acronyme'` ici, `Acronyme` seul là), et aucune ne retirait les blancs. Une seule fonction, testée sur tous les cas, utilisée par toutes les pages.
 */
(function () {
  'use strict';

  const N = (project, fallback) => window.CoreUtils.projectName(project, fallback);

  async function loadFixtureState() {
    const tables = await window.CoreGrist.loadAllTables();
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
  }
  const projects = () => window.CoreState.getTable('Projets');

  describe('Nom d\'un projet — CoreUtils.projectName et CoreUtils.trimmed', function () {
    it('l\'acronyme d\'abord, puis le titre complet, puis le repli demandé (rien par défaut)', function () {
      assertEqual(N({ Acronyme: 'DIESE', Projet: 'Un titre' }), 'DIESE');
      assertEqual(N({ Acronyme: '', Projet: 'Un titre' }), 'Un titre');
      assertEqual(N({ Projet: 'Un titre' }), 'Un titre', 'sans colonne Acronyme du tout');
      assertEqual(N({ Acronyme: '', Projet: '' }), '');
      assertEqual(N({ Acronyme: '', Projet: '' }, 'Sans acronyme'), 'Sans acronyme');
      assertEqual(N({}, '#7'), '#7');
    });

    it('les blancs de bord sont retirés : des espaces (ou une tabulation, un retour) ne sont pas un acronyme', function () {
      assertEqual(N({ Acronyme: '   ', Projet: 'Titre' }), 'Titre');
      assertEqual(N({ Acronyme: '\t\n', Projet: ' Titre ' }), 'Titre');
      assertEqual(N({ Acronyme: '  DIESE  ' }), 'DIESE');
      assertEqual(N({ Acronyme: '   ', Projet: '  ' }, 'Sans acronyme'), 'Sans acronyme');
      assertEqual(window.CoreUtils.trimmed('  a b  '), 'a b');
      assertEqual(window.CoreUtils.trimmed(null), '');
      assertEqual(window.CoreUtils.trimmed(undefined), '');
      assertEqual(window.CoreUtils.trimmed(0), '0', 'un nombre reste un nombre');
    });

    it('toute valeur que Grist peut renvoyer dans une cellule de texte donne du texte, jamais « undefined » ni « [object Object] »', function () {
      [null, undefined, '', 0, false, ['E', 'NameError'], ['C'], ['L'], 12, NaN].forEach(value => {
        const name = N({ Acronyme: value, Projet: value }, 'repli');
        assertEqual(typeof name, 'string');
        assertFalse(/undefined|null/.test(name), `${JSON.stringify(value)} → « ${name} »`);
      });
      assertEqual(N(null, 'repli'), 'repli', 'projet absent');
      assertEqual(N(undefined), '');
    });

    it('un nom de 150 caractères, accentué, avec du HTML, reste tel quel (l\'échappement est l\'affaire de l\'écran, pas du nom)', function () {
      const nasty = 'Projet <b>gras</b> & "guillemets" d\'Éloïse — ' + 'x'.repeat(110);
      assertEqual(N({ Acronyme: nasty }), nasty);
    });
  });

  describe('Nom d\'un projet — jamais de carte sans nom, sur toutes les pages qui montrent des cartes', function () {
    async function withBlankAcronym(fn) {
      await loadFixtureState();
      const row = projects()[0], before = { Acronyme: row.Acronyme, Projet: row.Projet };
      try { await fn(row); } finally { Object.assign(row, before); }
    }

    it('Installation des fonds : un acronyme d\'espaces montre le titre complet ; sans acronyme ni titre, « Sans acronyme » (le bouton a toujours un nom)', async function () {
      await withBlankAcronym(async row => {
        row.Acronyme = '   '; row.Projet = 'Titre repli installation';
        window.renderInstallation();
        const names = Array.from(document.querySelectorAll('.install-card-identity')).map(el => el.textContent.trim());
        assertTrue(names.length > 0, 'des cartes sont affichées');
        assertTrue(names.some(name => name.startsWith('Titre repli installation')), 'le titre complet remplace l\'acronyme vide : ' + names.join(' | '));
        assertTrue(names.every(name => name.length > 0), 'aucun bouton de carte sans nom');
        row.Acronyme = ''; row.Projet = '   ';
        window.renderInstallation();
        const blank = Array.from(document.querySelectorAll('.install-card-identity')).map(el => el.textContent.trim());
        assertTrue(blank.every(name => name.length > 0), 'même sans titre : jamais vide');
        assertTrue(blank.some(name => name.startsWith('Sans acronyme')), 'repli « Sans acronyme »');
      });
    });

    it('Kanban et Administratif : un acronyme d\'espaces s\'affiche « Sans acronyme » (jamais une carte vide), un vrai acronyme est affiché sans ses blancs', async function () {
      await withBlankAcronym(async row => {
        row.Acronyme = '   ';
        window.renderProjectsKanban(projects());
        const cards = Array.from(document.querySelectorAll('#projects-kanban .project-card .project-acronym')).map(el => el.textContent.trim());
        assertTrue(cards.length > 0 && cards.every(name => name.length > 0), 'Kanban : aucune carte sans nom');
        assertTrue(cards.some(name => name.startsWith('Sans acronyme')), 'Kanban : repli lisible');
        window.renderAdministratif();
        const admin = Array.from(document.querySelectorAll('#view-administratif .project-acronym')).map(el => el.textContent.trim());
        assertTrue(admin.length > 0 && admin.every(name => name.length > 0), 'Administratif : aucune carte sans nom');
        row.Acronyme = '  PADDED  ';
        window.renderProjectsKanban(projects());
        const padded = Array.from(document.querySelectorAll('#projects-kanban .project-card .project-acronym')).map(el => el.textContent);
        assertTrue(padded.some(name => name.startsWith('PADDED')), 'les blancs de bord ne sont pas affichés');
      });
    });

    it('To Do : le nom du projet suit la même règle (titre complet si l\'acronyme est vide)', async function () {
      await withBlankAcronym(async row => {
        row.Acronyme = '  '; row.Projet = 'Titre repli todo';
        window.renderTodo();
        const names = Array.from(document.querySelectorAll('#view-todo .project-acronym')).map(el => el.textContent.trim());
        assertTrue(names.every(name => name.length > 0), 'To Do : aucun nom vide');
      });
    });
  });
})();
