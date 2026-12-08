/**
 * Non-regression suite : aucun nom n'est tronqué à l'écriture — 08/12/2026.
 *
 * Antoine : « le nom Grist « 2025_INSTITUT EVERING_Création de portra » a été tronqué par le widget lui-même : « Acronyme différent » s'affiche à tort. »
 * Cause : l'import écrivait, pour un projet qu'il crée, un acronyme coupé à 40 caractères (`defaultAcronyme`). Règle générale : une valeur écrite dans Grist n'est jamais plus courte que
 * sa source (titre complet, acronyme, N° OPE, programme…) ; seule la partie « avant - » de l'acronyme est une règle voulue, et elle n'est jamais raccourcie ensuite.
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const exportLine = (id, name, ope) => ({
    id, Lot: '2026-12-08T09:00:00Z', Programme: 'FARE', Projet: name, Financeur: 'InnovationS', Financeurs_du_projet: 'InnovationS', N_OPE: ope, Ligne_budgetaire: 'CRB / SO',
    Date_debut: UTC(2024, 1, 1), Date_fin: UTC(2027, 12, 31), Montant_attribue: 1000, Part_du_projet: 1, Attribue_2025: 1000, Statuts: 'Accepté', Structure: 'LAB1'
  });
  const REAL = '2025_INSTITUT EVERING_Création de portraits de la recherche et de la formation sur le site';
  // Des noms de toutes les formes : court, pile 40, 41, très long (150), accents, & @ < >, « - » avant et après le 40e caractère.
  const NAMES = [
    'Court',
    'A'.repeat(40), 'B'.repeat(41), 'C'.repeat(150),
    REAL,
    '2025_INSTITUT EVERING_Création de portra',
    'Fab Lab Coh@bit Emploi Etudiant',
    'Café & Été <spécial> « guillemets » d\'Éloïse',
    'SIGLE - Un titre long qui dépasse largement les quarante caractères du début de la ligne',
    'UN SIGLE QUI FAIT PLUS DE QUARANTE CARACTÈRES AU TOTAL - titre'
  ];

  // Le plan que « Écrire » exécuterait pour des projets NOUVEAUX (rien dans Grist) : une ligne d'export par nom.
  function planOf(names) {
    const lines = names.map((name, i) => exportLine(i + 1, name, 'OPE-LONG-' + (i + 1)));
    const grouped = L().groupProjects(lines, L().checkLines(lines));
    const ctx = L().buildContext({ projets: [], lignes: [], programmes: [{ id: 1, Programme: 'FARE' }], structures: [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire un' }] });
    const matches = new Map(grouped.entries.map(entry => [entry.key, L().matchEntry(entry, ctx)]));
    const table = L().buildTable({ entries: grouped.entries, matches, decisions: new Map(), edits: new Map(), ctx, now: Date.UTC(2026, 11, 8) });
    return { table, entries: grouped.entries };
  }

  describe('Import — aucun nom n\'est tronqué à l\'écriture (acronyme, titre complet…)', function () {
    it('l\'acronyme par défaut est la partie avant « - » du nom de l\'export, jamais coupée : même 150 caractères', function () {
      NAMES.forEach(name => {
        const head = name.split(/\s+-\s+/)[0].trim() || name;
        assertEqual(L().defaultAcronyme(name), head, `« ${name.slice(0, 30)}… » : la partie avant « - », entière (${head.length} caractères)`);
      });
      assertEqual(L().defaultAcronyme('C'.repeat(150)).length, 150);
      assertEqual(L().defaultAcronyme(REAL), REAL, 'le cas d\'Antoine : le nom d\'export entier');
    });

    it('général : un projet créé par l\'import reçoit Projet ET Acronyme au moins aussi longs que leur source (le titre en entier, l\'acronyme en entier avant « - »)', function () {
      const { table, entries } = planOf(NAMES);
      const adds = table.plan.phase2.filter(op => op.table === 'Projets' && op.kind === 'add');
      assertEqual(adds.length, NAMES.length, 'un projet créé par nom : ' + JSON.stringify(table.plan.phase2.map(op => op.kind)).slice(0, 200));
      adds.forEach(op => {
        const entry = entries.find(item => item.key === op.entry), name = entry.name;
        assertEqual(op.fields.Projet, name, `titre complet entier : « ${name.slice(0, 30)}… »`);
        const wanted = name.split(/\s+-\s+/)[0].trim() || name;
        assertEqual(op.fields.Acronyme, wanted, `acronyme entier (${wanted.length} caractères) : « ${name.slice(0, 30)}… »`);
        assertTrue(op.fields.Acronyme.length >= Math.min(wanted.length, name.length), 'jamais plus court que sa source');
      });
    });

    // 08/12/2026 14:33 (Antoine : « tu es sûr qu'aucune autre écriture ne tronque un texte, quelle que soit la colonne ? ») : règle générale, vérifiée sur TOUT ce que le plan écrit et sur tout le code.
    function writtenStrings(value, out) {
      if (typeof value === 'string') out.push(value);
      else if (Array.isArray(value)) value.forEach(item => writtenStrings(item, out));
      else if (value && typeof value === 'object') Object.keys(value).forEach(key => writtenStrings(value[key], out));
      return out;
    }
    it('général : aucune valeur écrite par le plan n\'est le début coupé d\'un texte de l\'export (seule la tête avant « - » de l\'acronyme est une règle voulue), quelle que soit la colonne', function () {
      const { table, entries } = planOf(NAMES);
      const ops = [].concat(table.plan.phase0, table.plan.phase1, table.plan.phase2);
      const written = writtenStrings(ops.map(op => op.fields), []).filter(value => value.length >= 3);
      assertTrue(written.length > 20, `${written.length} valeurs écrites lues : le détecteur ne lit plus rien ?`);
      const sources = new Set(entries.map(entry => entry.name).concat(NAMES));
      const cuts = [];
      sources.forEach(source => {
        const head = source.split(/\s+-\s+/)[0].trim() || source;
        written.forEach(value => { if (!sources.has(value) && value !== head && source.length > value.length && source.startsWith(value) && value.length >= 20) cuts.push(`« ${value.slice(0, 30)}… » (${value.length}) est le début de « ${source.slice(0, 30)}… » (${source.length})`); });
      });
      assertDeepEqual(cuts.slice(0, 3), [], 'une valeur écrite plus courte que sa source : aucune coupe sans règle explicite');
    });

    it('le détecteur de coupe : une valeur de 40 caractères écrite à la place d\'un nom de 90 est signalée, la tête avant « - » ne l\'est pas', function () {
      const source = 'D'.repeat(90), head = 'SIGLE LONG '.repeat(4).trim(), withHead = `${head} - un titre complet très long pour la suite`;
      const flagged = (value, name) => name.startsWith(value) && value !== name && value !== (name.split(/\s+-\s+/)[0].trim() || name) && value.length >= 20;
      assertTrue(flagged(source.slice(0, 40), source), 'coupe signalée');
      assertFalse(flagged(head, withHead), 'la tête avant « - » est la règle voulue');
      assertTrue(flagged(withHead.slice(0, 45), withHead), 'une coupe au milieu du titre est signalée');
    });

    // Un champ de saisie qui coupe en silence (maxlength, `.value….slice(0, N)`) est une troncature d'écriture : il n'y en a aucune, sauf les champs listés ici (une date jj/mm/aaaa, une heure, une recherche : jamais écrits comme texte libre).
    const CHAMPS_BORNES = [/data-dp\b/, /inputmode="numeric"/, /rcqin/, /recap\.q\b/, /suiteQ/]; // dates, heures, et les deux recherches des Instances (une préférence de recherche, jamais une donnée du document)
    it('général : aucun champ de saisie de texte du widget ne coupe en silence (pas de maxlength ni de .value….slice(0, N)), hors dates, heures et recherche', async function () {
      const html = await (await fetch('../index.html', { cache: 'no-store' })).text();
      const files = Array.from(new Set((html.match(/src="js\/[^"?]+\.js/g) || []).map(src => src.slice(5))));
      const found = [];
      for (const file of files) {
        const text = await (await fetch('../' + file, { cache: 'no-store' })).text();
        text.split('\n').forEach((line, index) => {
          if (/maxlength=/.test(line) && !CHAMPS_BORNES.some(rule => rule.test(line))) found.push(`${file}:${index + 1} maxlength`);
          if (/\.value\b[^;\n=]{0,25}\.(slice|substring|substr)\(\s*0\s*,/.test(line) && !CHAMPS_BORNES.some(rule => rule.test(line))) found.push(`${file}:${index + 1} .value….slice(0, N)`);
        });
      }
      assertDeepEqual(found, [], 'une saisie coupée en silence : écrire la valeur entière ou, si la limite est voulue, l\'ajouter à CHAMPS_BORNES avec sa raison');
    });

    it('un ancien acronyme coupé par l\'import est reconnu (et lui seul) : le début, de 40 caractères, d\'une tête plus longue', function () {
      const cut = L().legacyAcronyme(REAL);
      assertEqual(cut.length <= 40, true, 'l\'ancienne règle coupait à 40');
      assertTrue(L().isCutAcronyme(REAL, cut), 'coupé : reconnu');
      assertTrue(L().isCutAcronyme(REAL, cut.toUpperCase()), 'à la casse près');
      assertFalse(L().isCutAcronyme(REAL, REAL), 'le nom entier n\'est pas un nom coupé');
      assertFalse(L().isCutAcronyme(REAL, 'Autre chose'), 'un autre acronyme n\'est pas un nom coupé');
      assertFalse(L().isCutAcronyme('Court', 'Cou'), 'une tête de moins de 40 caractères n\'a jamais été coupée');
      assertFalse(L().isCutAcronyme('GAMMA - Projet Gamma financé', 'GAMMA'), 'la partie avant « - » voulue n\'est pas un nom coupé');
    });
  });
})();
