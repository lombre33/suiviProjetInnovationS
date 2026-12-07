/**
 * Non-regression suite : règles de la fusion des doublons de Projets (js/pages/duplicates-logic.js) — point 14 (07/12/2026).
 *
 * Antoine : les lignes en trop sont supprimées de Projets tout de suite (la table reste propre), avec l'historique pour annuler ; une valeur que seule
 * une ligne porte est reprise sur la ligne gardée (bleu), deux valeurs qui diffèrent sont un choix à faire (orange), jamais devinées ; le reste ne
 * bouge pas (gris). Données fictives.
 */
(function () {
  'use strict';

  const DL = () => window.DuplicatesLogic;
  const COLUMNS = [
    ['Acronyme', 'Text'], ['Projet', 'Text'], ['Type_projet', 'Choice'], ['Programme', 'Ref:Programmes'], ['Instance_ratachee', 'Ref:Suivi_Instance'], ['Description', 'Text'],
    ['Projet_Parent_le_cas_echeant_', 'Ref:Projets'], ['Ligne_OPE', 'RefList:Lignes_OPE'], ['Action_Ligne_OPE_a_faire', 'Choice'], ['Bailleur', 'Choice'],
    ['c2026_M10_Fonctionnement', 'Numeric'], ['Ligne_OPE_2', 'RefList:Lignes_OPE'], ['Action_Ligne_OPE_a_faire_2', 'Choice'], ['c2026_M10_Fonctionnement_2', 'Numeric'],
    ['Ligne_OPE_3', 'RefList:Lignes_OPE'], ['c2026_M10_Fonctionnement_3', 'Numeric'], ['Ligne_OPE_4', 'RefList:Lignes_OPE'], ['c2026_M10_Fonctionnement_4', 'Numeric'],
    ['Duplica_dans_Projet', 'Bool', true], ['Partenaires', 'RefList:Annuaire']
  ].map(([id, type, isFormula]) => ({ id, type, isFormula: !!isFormula, label: id.replace(/_/g, ' ') }));
  const EMPTY = { Acronyme: '', Projet: '', Type_projet: 'Projet', Programme: 0, Instance_ratachee: 0, Description: '', Projet_Parent_le_cas_echeant_: 0, Ligne_OPE: ['L'], Action_Ligne_OPE_a_faire: 'à determiner', Bailleur: 'InnovationS', c2026_M10_Fonctionnement: 0,
    Ligne_OPE_2: ['L'], Action_Ligne_OPE_a_faire_2: 'à determiner', c2026_M10_Fonctionnement_2: 0, Ligne_OPE_3: ['L'], c2026_M10_Fonctionnement_3: 0, Ligne_OPE_4: ['L'], c2026_M10_Fonctionnement_4: 0, Duplica_dans_Projet: false, Partenaires: ['L'] };
  const table = rows => { const out = { id: rows.map(row => row.id) }; Object.keys(EMPTY).forEach(col => { out[col] = rows.map(row => (row[col] === undefined ? EMPTY[col] : row[col])); }); return out; };
  const LIGNES = { id: [10, 20, 30, 40, 50, 60, 70], N_OPE: ['OPE-A', 'OPE-B', 'OPE-C', 'OPE-D', 'OPE-E', 'OPE-F', 'OPE-G'], Type_ligne_OPE: ['', 'RH', '', '', '', '', ''] };
  const labels = { 'Programmes:1': 'Booster', 'Programmes:2': 'Ingénierie', 'Suivi_Instance:5': 'CTO Innovation #27', 'Suivi_Instance:6': 'CTO Innovation #29' };
  const labelOf = (name, id) => labels[`${name}:${id}`] || '';
  const input = (rows, refs) => ({ projets: table(rows), columns: COLUMNS, lignes: LIGNES, refs: refs || {}, labelOf });
  const field = (result, key) => result.fields.find(item => item.key === key);

  describe('Fusion des doublons — groupes (js/pages/duplicates-logic.js)', function () {
    const RESULT = { checks: [
      { key: 'dup-sure', clusters: [{ ids: [2, 1, 3], signals: ['même OPE'] }] }, { key: 'dup-shell', clusters: [{ ids: [4, 5], signals: ['lignes vides'] }] },
      { key: 'dup-same', clusters: [{ ids: [6, 7], signals: [] }] }, { key: 'dup-near', clusters: [{ ids: [8, 9], signals: ['même OPE'] }] }, { key: 'ope-shared', clusters: [{ ids: [1, 2] }] }
    ] };

    it('classe les groupes en quasi sûrs, lignes vides et à vérifier (« même nom, rien en commun » et « nom proche »), la ligne à garder d\'abord', function () {
      const out = DL().groupsOf(RESULT, []);
      assertEqual(out.open.map(group => `${group.kind}:${group.ids.join(',')}`).join(' | '), 'sure:2,1,3 | shell:4,5 | check:6,7 | check:8,9', 'les autres mesures (ope-shared) ne sont pas des doublons');
      assertEqual(out.open[0].key, 'sure:1-2-3', 'clé stable, indépendante de l\'ordre');
      assertEqual(out.dismissed.length, 0);
    });

    it('« Pas un doublon » écarte le groupe (même s\'il a grossi : toutes ses lignes sont dans le groupe écarté) ; un groupe plus grand revient', function () {
      const out = DL().groupsOf(RESULT, [[1, 2, 3], [6, 7, 99]]);
      assertEqual(out.open.map(group => group.key).join(' | '), 'shell:4-5 | check:8-9');
      assertEqual(out.dismissed.map(group => group.key).join(' | '), 'sure:1-2-3 | check:6-7');
      const grown = DL().groupsOf(RESULT, [[1, 2]]);
      assertEqual(grown.open.some(group => group.key === 'sure:1-2-3'), true, 'une 3e ligne apparue depuis : le groupe est de nouveau à regarder');
    });

    it('sans mesure, rien', function () {
      assertEqual(DL().groupsOf(null, []).open.length, 0);
    });
  });

  describe('Fusion des doublons — ce que la fusion ferait', function () {
    const ALPHA = [
      { id: 1, Acronyme: 'ALPHA', Projet: 'Alpha', Programme: 1, Instance_ratachee: 5, Ligne_OPE: ['L', 10], c2026_M10_Fonctionnement: 14000 },
      { id: 2, Acronyme: 'ALPHA', Projet: 'Alpha', Programme: 1, Ligne_OPE: ['L', 10], c2026_M10_Fonctionnement: 14000, Description: 'Note de la ligne 2' },
      { id: 3, Acronyme: 'ALPHA', Projet: 'Alpha', Programme: 1 }
    ];

    it('une valeur que seule l\'autre ligne porte est reprise (bleu) ; ce qui est identique ou déjà sur la ligne gardée ne bouge pas', function () {
      const out = DL().compare(input(ALPHA), [1, 2, 3], 1, {});
      assertEqual(out.fields.map(item => `${item.key}:${item.state}`).join(' | '), '__ope:same | Description:moved', 'seule la description change ; la même OPE (montrée, cliquable) et les mêmes montants ne sont pas des changements');
      assertEqual(field(out, 'Description').resultText, 'Note de la ligne 2');
      assertTrue(out.same.includes('Montants') && out.same.includes('Programme'), 'inchangés : ' + out.same.join(', '));
      assertEqual(JSON.stringify(Object.keys(out.changes)), JSON.stringify(['Description']), 'la fusion n\'écrit que ce qui change sur la ligne gardée');
      assertEqual(out.ready, true);
      assertEqual(out.conflicts, 0);
    });

    it('garder une autre ligne change ce qui est repris : la ligne qui porte l\'instance reprend la description', function () {
      const out = DL().compare(input(ALPHA), [1, 2, 3], 2, {});
      assertEqual(field(out, 'Instance_ratachee').state, 'moved');
      assertEqual(field(out, 'Instance_ratachee').resultText, 'CTO Innovation #27', 'une référence se lit par son libellé');
      assertEqual(out.header[0].id, 2);
      assertTrue(out.header[0].kept);
    });

    it('deux valeurs remplies qui diffèrent = un choix (orange) ; la fusion reste bloquée, avec la raison, tant qu\'il n\'est pas fait', function () {
      const rows = [
        { id: 4, Acronyme: 'BETA', Projet: 'Beta', Programme: 1, Instance_ratachee: 5, Ligne_OPE: ['L', 20], c2026_M10_Fonctionnement: 12000 },
        { id: 5, Acronyme: 'BETA', Projet: 'Beta', Programme: 1, Instance_ratachee: 6, Ligne_OPE: ['L', 20], c2026_M10_Fonctionnement: 12500 }
      ];
      const open = DL().compare(input(rows), [4, 5], 4, {});
      assertEqual(open.conflicts, 2, 'l\'instance et le montant');
      assertEqual(field(open, 'Instance_ratachee').state, 'conflict');
      assertEqual(field(open, 'Instance_ratachee').resultText, 'À choisir', 'jamais deviné');
      assertFalse(open.ready);
      assertEqual(open.reason, 'Choisis la valeur à garder pour 2 champs (cases orange)');
      assertTrue(!('Instance_ratachee' in open.changes), 'rien n\'est écrit pour un conflit non tranché');
      const done = DL().compare(input(rows), [4, 5], 4, { Instance_ratachee: 5, c2026_M10_Fonctionnement: 5 });
      assertEqual(done.conflicts, 0);
      assertTrue(done.ready, done.reason);
      assertEqual(field(done, 'Instance_ratachee').state, 'picked');
      assertEqual(done.changes.Instance_ratachee.apres, 6);
      assertEqual(done.changes.c2026_M10_Fonctionnement.apres, 12500, 'le montant de la ligne choisie');
    });

    it('un bloc OPE d\'une autre OPE prend le premier rang libre de la ligne gardée, avec ses montants', function () {
      const rows = [
        { id: 6, Acronyme: 'GAMMA', Programme: 1, Ligne_OPE: ['L', 30], c2026_M10_Fonctionnement: 5000 },
        { id: 7, Acronyme: 'GAMMA', Programme: 1, Ligne_OPE: ['L', 40], c2026_M10_Fonctionnement: 9000, Action_Ligne_OPE_a_faire: 'Creation de ligne' }
      ];
      const out = DL().compare(input(rows), [6, 7], 6, {});
      assertTrue(out.ready, out.reason);
      assertEqual(JSON.stringify(out.changes.Ligne_OPE_2.apres), JSON.stringify(['L', 40]), 'OPE-D au rang 2');
      assertEqual(out.changes.c2026_M10_Fonctionnement_2.apres, 9000);
      assertEqual(out.changes.Action_Ligne_OPE_a_faire_2.apres, 'Creation de ligne');
      assertFalse('Ligne_OPE' in out.changes, 'l\'OPE du rang 1 ne bouge pas');
      assertEqual(field(out, '__ope').state, 'moved');
      assertEqual(field(out, '__ope').resultText, 'OPE-C, OPE-D');
      assertEqual(field(out, '__total').resultText, '14 000 €', 'les montants s\'additionnent');
    });

    it('une copie sans OPE aux montants identiques se fond dans la ligne gardée (rien à reporter) ; des montants différents sont refusés avec la bonne raison', function () {
      const rows = [
        { id: 20, Acronyme: 'NANO', Programme: 1, Ligne_OPE: ['L', 10], c2026_M10_Fonctionnement: 14000 },
        { id: 21, Acronyme: 'NANO', Programme: 1, c2026_M10_Fonctionnement: 14000 },
        { id: 22, Acronyme: 'NANO', Programme: 1, Ligne_OPE: ['L', 10], Ligne_OPE_2: ['L', 20], Ligne_OPE_3: ['L', 30], Ligne_OPE_4: ['L', 40], c2026_M10_Fonctionnement: 14000 },
        { id: 23, Acronyme: 'NANO', Programme: 1, c2026_M10_Fonctionnement: 9000 }
      ];
      const same = DL().compare(input(rows), [20, 21], 20, {});
      assertTrue(same.ready, same.reason);
      assertEqual(same.opesAfter.length, 1, 'une seule OPE, celle de la ligne gardée');
      assertEqual(Object.keys(same.changes).join(','), '', 'rien n\'est écrit : le montant identique ne va pas au rang 2');
      const full = DL().compare(input(rows), [22, 21], 22, {});
      assertTrue(full.ready, 'quatre OPE déjà sur la ligne gardée, mais la copie sans OPE est identique : ' + full.reason);
      const other = DL().compare(input(rows), [22, 23], 22, {});
      assertFalse(other.ready);
      assertFalse(other.reason.includes('plus de'), 'aucune OPE en trop : ' + other.reason);
      assertTrue(other.reason.includes('#23') && other.reason.includes('sans OPE'), other.reason);
    });

    it('plus de rang libre (4 OPE déjà) : la fusion est refusée, avec la raison, plutôt que d\'en perdre une', function () {
      const full = { id: 8, Acronyme: 'DELTA', Programme: 1, Ligne_OPE: ['L', 10], Ligne_OPE_2: ['L', 20], Ligne_OPE_3: ['L', 30], Ligne_OPE_4: ['L', 40] };
      const extra = { id: 9, Acronyme: 'DELTA', Programme: 1, Ligne_OPE: ['L', 50] };
      const out = DL().compare(input([full, extra]), [8, 9], 8, {});
      assertFalse(out.ready);
      assertTrue(out.reason.includes('plus de 4 OPE'), out.reason);
      assertTrue(DL().compare(input([full, extra]), [8, 9], 9, {}).ready === false, 'garder la ligne à une OPE ne tient pas non plus : 5 OPE au total');
    });

    it('la même OPE sur des rangs différents se fond (pas de doublon d\'OPE) ; montants différents = choix, nommé par l\'OPE', function () {
      const rows = [
        { id: 10, Acronyme: 'EPS', Programme: 1, Ligne_OPE: ['L', 10], c2026_M10_Fonctionnement: 1000 },
        { id: 11, Acronyme: 'EPS', Programme: 1, Ligne_OPE_2: ['L', 10], c2026_M10_Fonctionnement_2: 1200 }
      ];
      const out = DL().compare(input(rows), [10, 11], 10, {});
      assertEqual(out.opesAfter.length, 1, 'OPE-A une seule fois');
      const conflict = out.fields.find(item => item.state === 'conflict');
      assertTrue(!!conflict, 'montant 1000 contre 1200 pour la même OPE');
      assertTrue(conflict.label.startsWith('OPE-A · '), conflict.label);
      assertFalse(out.ready);
      const done = DL().compare(input(rows), [10, 11], 10, { c2026_M10_Fonctionnement: 11 });
      assertTrue(done.ready, done.reason);
      assertEqual(done.changes.c2026_M10_Fonctionnement.apres, 1200);
    });

    it('les listes (partenaires…) s\'additionnent sans doublon, une colonne en formule n\'est jamais écrite', function () {
      const rows = [{ id: 12, Acronyme: 'ZETA', Programme: 1, Partenaires: ['L', 1, 2], Duplica_dans_Projet: true }, { id: 13, Acronyme: 'ZETA', Programme: 1, Partenaires: ['L', 2, 3], Duplica_dans_Projet: false }];
      const out = DL().compare(input(rows), [12, 13], 12, {});
      assertEqual(JSON.stringify(out.changes.Partenaires.apres), JSON.stringify(['L', 1, 2, 3]));
      assertFalse('Duplica_dans_Projet' in out.changes, 'colonne en formule');
    });

    it('les références des autres tables sont comptées par table, reportées seulement depuis les lignes supprimées', function () {
      const refs = DL().countRefs([{ table: 'Notifications', column: 'Projet', values: [2, 2, 1, 0] }, { table: 'Instance_Points', column: 'Projets', values: [['L', 2, 3]] }], { Projet_Parent_le_cas_echeant_: [0, 0, 2] }, 'Projet_Parent_le_cas_echeant_');
      assertEqual(refs[2].Notifications, 2);
      assertEqual(refs[2].Instance_Points, 1);
      assertEqual(refs[2].Projets, 1, 'le parent d\'une autre ligne');
      const out = DL().compare(input(ALPHA, refs), [1, 2, 3], 1, {});
      assertEqual(out.refs.map(item => `${item.label}:${item.moved}`).join(' | '), 'Points d\'ODJ:2 | Notifications:2 | Projets rattachés:1', 'Points d\'ODJ : lignes #2 et #3');
      assertEqual(out.refs[0].per[1], 0, 'rien à reporter depuis la ligne gardée elle-même');
    });

    it('la ligne d\'en-tête dit, pour chaque ligne, son nom, son programme, ses OPE (cliquables) et ses références', function () {
      const out = DL().compare(input(ALPHA, { 2: { Notifications: 3 } }), [1, 2, 3], 1, {});
      assertEqual(out.header[1].id, 2);
      assertEqual(out.header[1].refs, 3);
      assertEqual(out.header[1].programme, 'Booster');
      assertEqual(JSON.stringify(out.header[1].opes), JSON.stringify([{ id: 10, code: 'OPE-A' }]));
      const line = DL().describe(input(ALPHA, { 2: { Notifications: 3 } }), 2);
      assertEqual(line.opes[0].code, 'OPE-A');
      assertEqual(line.total, 14000);
      assertEqual(line.refCount, 3);
    });
  });
})();
