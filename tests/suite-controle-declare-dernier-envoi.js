/**
 * Non-regression suite : le « Déclaré UB Invest » du Contrôle de gestion (vue Montants) est ce que le DERNIER ENVOI d'UB Invest dit — audit C1 du 15/12/2026, avis du fil expert le 17/12 (« c'est R1 et R2
 * appliquées »).
 *
 * Avant : la colonne lisait `Lignes_OPE.Montant_attribue`, la copie que Grist garde depuis le dernier « Écrire » de l'import. Preuve de l'audit : OPE-2024-0001 passe de 60 000 à 99 999 € dans l'envoi sans que
 * personne ait cliqué « Écrire » ; le Contrôle gardait « 60 000 ✓ 60 000 » (coche verte) et son total, alors que la pastille du Dashboard bougeait.
 *
 * Règles (valables pour toute OPE, pas seulement le cas de l'audit) :
 *   1. le déclaré UB Invest d'une OPE = la somme de ses lignes dans le dernier envoi valide (négatifs lus selon le réglage) ; la ligne OPE de Grist n'est que le côté « Grist » (`attG`) ;
 *   2. quand les deux diffèrent, l'anomalie « Ligne OPE pas à jour » (`stale`) porte UN bouton qui écrit : « Prendre UB Invest : X € » (un clic, un message, annulable), jamais « Ouvrir » ;
 *   3. une OPE absente du dernier envoi n'a plus de montant chez UB Invest (R2) : déclaré 0, jamais « à mettre à jour » ni « Prendre UB Invest : 0 € » ;
 *   4. sans AUCUN envoi lu, la ligne OPE reste la seule source (rien à comparer) ;
 *   5. le montant par année vient du même endroit (le déclaré et ses années ne se mélangent jamais) ;
 *   6. si Grist refuse l'écriture, l'erreur exacte est dite à côté du bouton, qui devient « Réessayer ».
 */
(function () {
  'use strict';

  const L = () => window.DashboardLogic;
  const G = () => window.ControlGestionLogic;
  const K = () => window.__cgKit;
  const GRANDS = [{ id: 1, Nom: 'InnovationS' }, { id: 2, Nom: 'IdEx' }];
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }];

  // ---- Le calcul (pur) ----------------------------------------------------------------------------------------------------
  const projet = (id, name, budget) => ({ id, Acronyme: name, Projet: name, Programme: 1, Ligne_OPE: ['L', id], c2026_M10_Fonctionnement: budget });
  const ligne = (id, code, amount, extra) => Object.assign({ id, N_OPE: code, Bailleur: ['L', 1], Montant_attribue: amount }, extra);
  const sent = (code, amount, extra) => Object.assign({ N_OPE: code, Financeur: 'InnovationS', Montant_attribue: amount }, extra);
  // `rows` : les lignes du dernier envoi ; `null` = aucun envoi lu (financeurs absent).
  const compute = (projets, lignes, rows, extra) => {
    const financeurs = rows === null ? null : L().financeurSplit(rows);
    const dataset = L().buildDataset({ projets, programmes: PROGRAMMES, lignes, depenses: [], grandsProgrammes: GRANDS, financeurs });
    return G().compute(Object.assign({ dataset, lignes, grands: GRANDS, depenses: [], financeurs, bailleur: {} }, extra || {}));
  };
  const unitOf = (result, code) => result.units.find(unit => unit.codes.includes(code));

  describe('Contrôle de gestion — le déclaré UB Invest est celui du dernier envoi (audit C1)', function () {
    it('le cas de l\'audit : 60 000 sur la ligne OPE, 99 999 dans l\'envoi → le déclaré est 99 999, la ligne de Grist 60 000, « Ligne OPE pas à jour » ; le total suit l\'envoi', function () {
      const projets = [projet(1, 'ALPHA', 60000)], lignes = [ligne(1, 'OPE-2024-0001', 60000)];
      const before = compute(projets, lignes, [sent('OPE-2024-0001', 60000)]);
      assertEqual(unitOf(before, 'OPE-2024-0001').attO, 60000);
      assertFalse(unitOf(before, 'OPE-2024-0001').cases.includes('ligne'), 'envoi et ligne OPE identiques : rien à mettre à jour');
      const after = compute(projets, lignes, [sent('OPE-2024-0001', 99999)]);
      const unit = unitOf(after, 'OPE-2024-0001');
      assertEqual(unit.attO, 99999, 'le déclaré UB Invest lit le dernier envoi');
      assertEqual(unit.attG, 60000, 'la ligne OPE de Grist reste le côté Grist');
      assertTrue(unit.stale && unit.cases.includes('ligne'), 'l\'écart est dit : ' + unit.cases.join(','));
      assertEqual(after.counts.ligne, 1);
      assertEqual(after.totals.attO, 99999, 'le total du Contrôle suit l\'envoi, comme le Dashboard');
      assertEqual(unit.ecart, 99999 - 60000, 'l\'écart au budget de la fiche est celui d\'UB Invest');
      assertTrue(unit.cases.includes('budget'), 'le budget de la fiche (60 000) n\'est plus celui d\'UB Invest (99 999)');
    });

    it('général : pour toute ligne OPE × tout envoi, le déclaré est celui de l\'envoi (la ligne OPE à défaut d\'envoi), « pas à jour » seulement quand l\'OPE est dans l\'envoi ET que les montants diffèrent', function () {
      const amounts = [0, 60000, 99999, 1234.5];
      let checked = 0;
      amounts.forEach(grist => amounts.forEach(ub => {
        const projets = [projet(1, 'ALPHA', 60000), projet(2, 'AUTRE', 1000)], lignes = [ligne(1, 'OPE-X', grist), ligne(2, 'OPE-Y', 1000)];
        const variants = {
          'dans l\'envoi': { rows: [sent('OPE-X', ub), sent('OPE-Y', 1000)], attO: ub, inEnvoi: true },
          'absente d\'un envoi qui existe': { rows: [sent('OPE-Y', 1000)], attO: 0, inEnvoi: false },
          'aucun envoi lu': { rows: null, attO: grist, inEnvoi: false },
          'envoi vide': { rows: [], attO: grist, inEnvoi: false }
        };
        Object.keys(variants).forEach(name => {
          const variant = variants[name], unit = unitOf(compute(projets, lignes, variant.rows), 'OPE-X'), label = `ligne ${grist} × envoi ${ub} (${name})`;
          assertEqual(unit.attO, variant.attO, `${label} : le déclaré`);
          assertEqual(unit.attG, grist, `${label} : la ligne OPE de Grist reste visible`);
          assertEqual(unit.stale, variant.inEnvoi && Math.abs(grist - ub) > 0.5, `${label} : pas à jour`);
          assertEqual(unit.cases.includes('ligne'), unit.stale, `${label} : l'anomalie suit`);
          checked += 1;
        });
      }));
      assertEqual(checked, 64, 'les 4 × 4 montants × 4 situations d\'envoi ont été vérifiés');
    });

    it('OPE PARTAGÉE par deux projets (recette du fil expert, 17/12) : UNE seule ligne pour l\'OPE, son déclaré est le total de ses lignes d\'envoi, comparé à la SOMME des budgets des deux fiches ; aucun projet ne se voit attribuer le total de l\'autre', function () {
      const projets = [projet(1, 'ALPHA', 30000), Object.assign(projet(2, 'BETA', 10000), { Ligne_OPE: ['L', 1] })];
      const lignes = [ligne(1, 'OPE-PARTAGEE', 30000)];
      const rows = [sent('OPE-PARTAGEE', 30000, { Projet: 'ALPHA' }), sent('OPE-PARTAGEE', 10000, { Projet: 'BETA' })];
      const result = compute(projets, lignes, rows);
      assertEqual(result.units.filter(unit => unit.codes.includes('OPE-PARTAGEE')).length, 1, 'une OPE = une ligne du Contrôle, même portée par deux projets');
      const unit = unitOf(result, 'OPE-PARTAGEE');
      assertDeepEqual(unit.projects.map(project => [project.label, project.amount]), [['ALPHA', 30000], ['BETA', 10000]], 'chaque projet garde SA part de la fiche');
      assertEqual(unit.attP, 40000, 'les fiches des deux projets, additionnées');
      assertEqual(unit.attO, 40000, 'UB Invest : le total de l\'OPE (ses deux lignes d\'envoi), comparé au total des fiches : comparer comme pour comme');
      assertEqual(unit.attG, 30000, 'la ligne OPE de Grist (la seule) ne porte encore que 30 000');
      assertTrue(unit.stale, 'la ligne OPE est à mettre à jour : le total de l\'OPE a changé dans l\'envoi');
      assertFalse(unit.cases.includes('budget'), 'les fiches (30 000 + 10 000) égalent UB Invest (40 000) : pas d\'écart de budget');
    });

    it('une OPE absente du dernier envoi n\'a plus de montant chez UB Invest (R2) : déclaré 0, jamais « à mettre à jour », jamais un bouton « Prendre UB Invest : 0 € » ; son installé dit « pas dans le dernier envoi »', function () {
      const projets = [projet(1, 'GONE', 80000), projet(2, 'HERE', 1000)];
      const lignes = [ligne(1, 'OPE-GONE', 80000, { Consomme_AE: 5000 }), ligne(2, 'OPE-HERE', 1000)];
      const result = compute(projets, lignes, [sent('OPE-HERE', 1000)], { installes: L().installeSplit([{ N_OPE: 'OPE-HERE', Installe: 1000 }]) });
      const gone = unitOf(result, 'OPE-GONE');
      assertEqual(gone.attO, 0, 'plus comptée côté UB Invest');
      assertTrue(gone.absent && !gone.inEnvoi && !gone.stale, 'absente, pas « à mettre à jour »');
      assertFalse(gone.cases.includes('ligne'), 'aucune alerte « Ligne OPE pas à jour » : ' + gone.cases.join(','));
      assertEqual(gone.instWhy, 'absent', 'la cause est dite');
      assertEqual(result.totals.instUnread, 1, 'comptée parmi les « pas reçu » du total, avec sa cause');
      assertEqual(result.totals.instUnreadWhy.absent, 1);
      assertEqual(result.totals.attO, 1000, 'le total d\'UB Invest ne compte que ce que le dernier envoi dit');
    });

    it('le montant par année vient du même endroit que le déclaré : l\'envoi (2027 y compris), jamais un mélange ligne OPE + envoi', function () {
      const projets = [projet(1, 'ALPHA', 60000)];
      const lignes = [ligne(1, 'OPE-A', 60000, { Attribue_2026: 60000, Attribue_2027: 0 })];
      const result = compute(projets, lignes, [sent('OPE-A', 85111, { Attribue_2026: 60000, Attribue_2027: 25111 })]);
      const unit = unitOf(result, 'OPE-A');
      assertEqual(unit.yearsO[2026], 60000); assertEqual(unit.yearsO[2027], 25111, 'l\'année 2027 de l\'envoi');
      assertTrue(unit.hasYears, 'des années à lire');
      assertFalse(unit.aside.includes('annees'), 'les années de l\'envoi font le total de l\'envoi : aucun écart « années ≠ total » inventé');
      assertEqual(result.totals.years[2027].o, 25111, 'le total de l\'année suit');
    });

    it('plusieurs lignes d\'une même OPE dans l\'envoi (deux financeurs, deux lignes budgétaires) : leur somme, comme l\'import l\'écrit sur la ligne OPE ; le filtre Financeur ne change jamais le déclaré', function () {
      const projets = [projet(1, 'ALPHA', 120000)], lignes = [ligne(1, 'OPE-C', 120000)];
      const rows = [sent('OPE-C', 20000), sent('OPE-C', 100000, { Financeur: 'MESRI' })];
      const inn = unitOf(compute(projets, lignes, rows), 'OPE-C'), both = unitOf(compute(projets, lignes, rows, { bailleur: { innovations: true, idex: true } }), 'OPE-C');
      assertEqual(inn.attO, 120000, 'sous InnovationS : toute l\'OPE');
      assertEqual(both.attO, 120000);
      assertFalse(inn.stale, 'la ligne OPE a bien la somme');
    });

    it('les financements sans N° OPE gardent leur place : le total d\'UB Invest est la somme des OPE de l\'envoi + celles-ci (R3), la ligne OPE de Grist n\'y entre jamais', function () {
      const projets = [projet(1, 'ALPHA', 60000)], lignes = [ligne(1, 'OPE-A', 60000)];
      const noOpe = [{ id: 9, Projet: 'SANSOPE', Financeur: 'InnovationS', Montant_attribue: 7000 }];
      const result = compute(projets, lignes, [sent('OPE-A', 99999)], { noOpe });
      assertEqual(result.totals.attLines, 99999); assertEqual(result.totals.attBare, 7000); assertEqual(result.totals.attO, 106999);
    });

    // ---- Engagé, payé, disponible : lus aussi dans le dernier envoi (recette du fil expert, 17/12 : « le même défaut ») ------------------------
    const conso = (ae, cp, dispoAE, dispoCP) => ({ Consomme_AE: ae, Consomme_CP: cp, Disponible_AE: dispoAE, Disponible_CP: dispoCP });
    const withConso = (projets, lignes, rows, extra) => compute(projets, lignes, rows, Object.assign({ consommes: rows ? L().consommeSplit(rows) : null }, extra || {}));

    it('engagé, payé et disponible sont ceux du dernier envoi (la lecture de l\'import) ; la copie de Grist reste le côté Grist ; « Ligne OPE pas à jour » dit lesquels diffèrent, dans l\'ordre de la chaîne', function () {
      const projets = [projet(1, 'ALPHA', 60000)];
      const lignes = [ligne(1, 'OPE-X', 60000, { Consomme_AE: 18000, totalCPConsomme: 12000, Disponible_AE: 42000, Disponible_CP: 48000 })];
      const rows = [sent('OPE-X', 60000, conso(40000, 20000, 20000, 40000))];
      const unit = unitOf(withConso(projets, lignes, rows), 'OPE-X');
      assertDeepEqual([unit.ae, unit.cp, unit.dispoAE, unit.dispoCP], [40000, 20000, 20000, 40000], 'le Contrôle affiche ce que l\'envoi dit');
      assertDeepEqual([unit.aeG, unit.cpG, unit.dispoAEG, unit.dispoCPG], [18000, 12000, 42000, 48000], 'la copie de Grist reste visible comme côté Grist');
      assertDeepEqual(unit.staleFields, ['ae', 'cp', 'dispoAE', 'dispoCP'], 'l\'attribué est le même : seuls les maillons qui diffèrent sont dits');
      assertTrue(unit.stale && unit.cases.includes('ligne'));
      assertTrue(unit.hasConso && unit.hasDispo);
      const same = unitOf(withConso(projets, [ligne(1, 'OPE-X', 60000, { Consomme_AE: 40000, totalCPConsomme: 20000, Disponible_AE: 20000, Disponible_CP: 40000 })], rows), 'OPE-X');
      assertFalse(same.stale, 'la ligne OPE dit déjà la même chose : rien à mettre à jour');
    });

    it('la chaîne ne mélange plus deux sources : un engagé d\'UB Invest qui dépasse le déclaré d\'UB Invest est signalé même si la copie de Grist disait moins', function () {
      const projets = [projet(1, 'ALPHA', 60000)];
      const lignes = [ligne(1, 'OPE-X', 60000, { Consomme_AE: 18000, totalCPConsomme: 12000 })];
      const unit = unitOf(withConso(projets, lignes, [sent('OPE-X', 60000, conso(70000, 20000, 0, 0))], { }), 'OPE-X');
      assertEqual(unit.ae, 70000);
      assertTrue(unit.cases.includes('ae'), 'engagé 70 000 > déclaré 60 000 : ' + unit.cases.join(','));
    });

    it('général : pour tout engagé de Grist × tout engagé de l\'envoi × toute situation, l\'engagé affiché est celui de l\'envoi (Grist à défaut de donnée d\'envoi ou d\'envoi), 0 pour une OPE disparue (R2), « pas à jour » seulement si les deux diffèrent', function () {
      const grists = [0, 18000, 40000], sents = [null, 0, 18000, 40000];
      let checked = 0;
      grists.forEach(grist => sents.forEach(ub => {
        const projets = [projet(1, 'ALPHA', 60000), projet(2, 'AUTRE', 1000)];
        const lignes = [ligne(1, 'OPE-X', 60000, { Consomme_AE: grist, totalCPConsomme: 0 }), ligne(2, 'OPE-Y', 1000)];
        const ubRow = sent('OPE-X', 60000, ub === null ? {} : { Consomme_AE: ub });
        const variants = {
          'dans l\'envoi': { rows: [ubRow, sent('OPE-Y', 1000)], ae: ub === null ? grist : ub, stale: ub !== null && Math.abs(ub - grist) > 0.5 },
          'absente d\'un envoi qui existe': { rows: [sent('OPE-Y', 1000)], ae: 0, stale: false },
          'aucun envoi lu': { rows: null, ae: grist, stale: false }
        };
        Object.keys(variants).forEach(name => {
          const variant = variants[name], unit = unitOf(withConso(projets, lignes, variant.rows), 'OPE-X'), label = `Grist ${grist} × envoi ${ub} (${name})`;
          assertEqual(unit.ae, variant.ae, `${label} : l'engagé affiché`);
          assertEqual(unit.aeG, grist, `${label} : l'engagé de Grist reste visible`);
          assertEqual(unit.staleFields.includes('ae'), variant.stale, `${label} : l'engagé fait « pas à jour »`);
          checked += 1;
        });
      }));
      assertEqual(checked, 36, 'les 3 × 4 × 3 situations ont été vérifiées');
    });

    it('une OPE disparue du dernier envoi n\'a plus d\'engagé ni de payé chez UB Invest (R2) : « pas reçu », jamais les chiffres de la copie de Grist ; sans envoi lu, la ligne OPE reste la source', function () {
      const projets = [projet(1, 'GONE', 80000), projet(2, 'HERE', 1000)];
      const lignes = [ligne(1, 'OPE-GONE', 80000, { Consomme_AE: 5000, totalCPConsomme: 3000 }), ligne(2, 'OPE-HERE', 1000)];
      const gone = unitOf(withConso(projets, lignes, [sent('OPE-HERE', 1000)]), 'OPE-GONE');
      assertDeepEqual([gone.ae, gone.cp, gone.hasConso, gone.consoUnread], [0, 0, false, true]);
      assertFalse(gone.stale);
      const noEnvoi = unitOf(withConso(projets, lignes, null), 'OPE-GONE');
      assertDeepEqual([noEnvoi.ae, noEnvoi.cp, noEnvoi.hasConso], [5000, 3000, true]);
    });

    it('la lecture du consommé est celle de l\'import (ImportHistoriqueLogic.aggregateOpe) : la valeur de la ligne la plus récente qui en donne une, jamais une somme ; le conflit est signalé ; une valeur absente reste « null »', function () {
      const rows = [
        { id: 1, N_OPE: 'OPE-M', Consomme_AE: 100, Consomme_CP: 10 },
        { id: 2, N_OPE: 'OPE-M', Consomme_AE: 300, Consomme_CP: 10 },
        { id: 3, N_OPE: 'OPE-N', Montant_attribue: 5 }
      ];
      const split = L().consommeSplit(rows), IH = window.ImportHistoriqueLogic;
      assertDeepEqual(split.get('OPE-M'), { att: null, AE: 300, CP: 10, dispoAE: null, dispoCP: null, conflict: true });
      assertDeepEqual(split.get('OPE-N'), { att: 5, AE: null, CP: null, dispoAE: null, dispoCP: null, conflict: false }, 'rien donné : null, pas 0');
      const agg = IH.aggregateOpe(rows.filter(row => row.N_OPE === 'OPE-M'));
      assertEqual(split.get('OPE-M').AE, agg.Consomme_AE, 'la même valeur que celle que l\'import écrit sur la ligne OPE');
      assertEqual(split.get('OPE-M').CP, agg[IH.CP_COLUMN]);
      assertEqual(L().consommeSplit([]).size, 0);
    });

    // ---- Négatifs masqués, deux lignes OPE d'un même rang (contre-essai du fil d'audit, 17/12) ---------------------------------------------------
    it('négatifs MASQUÉS (réglage par défaut) : une ligne OPE à 50 050 (57 750 − 7 700, ce que « Écrire » écrit) n\'est PAS « pas à jour » ; l\'écart se juge sur ce que le bouton écrit, la somme de toutes les lignes ; négatifs affichés : même verdict', function () {
      const projets = [projet(1, 'ALPHA', 75000)];
      const rows = [sent('OPE-N', 75000, { id: 1, Projet: 'ALPHA' }), sent('OPE-N', -10000, { id: 2, Projet: 'ALPHA', Ligne_budgetaire: 'AUTRE' })];
      // Comme la page : le split du Contrôle lit les lignes SELON LE RÉGLAGE des négatifs, le consommé et le montant « à écrire » lisent l'envoi tel qu'il est.
      const read = lignes => {
        const financeurs = L().financeurSplit(L().exportLines(rows, []));
        const dataset = L().buildDataset({ projets, programmes: PROGRAMMES, lignes, depenses: [], grandsProgrammes: GRANDS, financeurs });
        return unitOf(G().compute({ dataset, lignes, grands: GRANDS, depenses: [], financeurs, consommes: L().consommeSplit(L().exportLinesRaw(rows, [])), bailleur: {} }), 'OPE-N');
      };
      const NA = window.NegativeAmounts, before = NA.mode();
      try {
        ['ecartes', 'inclus'].forEach(mode => {
          NA.setMode(mode);
          const ok = read([ligne(1, 'OPE-N', 65000)]);
          assertEqual(ok.attO, mode === 'ecartes' ? 75000 : 65000, `${mode} : le déclaré affiché suit le réglage`);
          assertEqual(ok.attW, 65000, `${mode} : ce que le bouton écrit ne dépend pas du réglage`);
          assertFalse(ok.stale, `${mode} : la ligne OPE a déjà la somme de toutes les lignes : rien à mettre à jour, pour toujours`);
          assertFalse(ok.cases.includes('ligne'));
          const old = read([ligne(1, 'OPE-N', 60000)]);
          assertTrue(old.stale && old.staleFields.join() === 'att', `${mode} : une vraie différence reste signalée`);
          assertEqual(old.attW, 65000, `${mode} : et le bouton dira ce qu'il écrit`);
        });
      } finally { NA.setMode(before); }
    });

    // ---- R4 : un négatif n'est ni compté ni affiché d'AUCUN côté tant que le bouton est éteint (fil expert, 23/12 : « une OPE toute négative sortait « Ligne OPE pas à jour » ») ------------------------------
    it('R4 général : négatifs MASQUÉS, une OPE dont l\'attribué, l\'engagé ou le payé est négatif n\'a ni « Ligne OPE pas à jour », ni compteur, ni bouton « Prendre UB Invest » qui écrit : les deux côtés se lisent pareil ; négatifs AFFICHÉS : elle se compare comme toute autre', function () {
      const NA = window.NegativeAmounts, before = NA.mode();
      // Les trois familles qu'un négatif masqué concerne ; `grist` = la copie de la ligne OPE, `env` = ce que le dernier envoi dit (somme de toutes ses lignes pour cette OPE).
      const families = [
        { id: 'att', build: (env, grist) => ({ rows: [sent('OPE-N', env, { id: 1, Projet: 'ALPHA' })], ligne: ligne(1, 'OPE-N', grist) }) },
        { id: 'ae', build: (env, grist) => ({ rows: [sent('OPE-N', 10000, { id: 1, Projet: 'ALPHA', Consomme_AE: env })], ligne: ligne(1, 'OPE-N', 10000, { Consomme_AE: grist }) }) },
        { id: 'cp', build: (env, grist) => ({ rows: [sent('OPE-N', 10000, { id: 1, Projet: 'ALPHA', Consomme_CP: env })], ligne: ligne(1, 'OPE-N', 10000, { totalCPConsomme: grist }) }) }
      ];
      // [envoi, copie de Grist, « pas à jour » négatifs masqués, « pas à jour » négatifs affichés]
      const situations = [
        ['tout négatif, copie de Grist négative aussi (le cas signalé)', -10000, -10000, false, false],
        ['tout négatif, copie de Grist à 0', -10000, 0, false, true],
        ['tout négatif, copie de Grist d\'un autre négatif', -10000, -8000, false, true],
        ['positif, même copie', 6000, 6000, false, false],
        ['positif, copie différente (une vraie différence reste dite)', 6000, 5000, true, true]
      ];
      let checked = 0;
      try {
        ['ecartes', 'inclus'].forEach(mode => {
          NA.setMode(mode);
          families.forEach(family => situations.forEach(([name, env, grist, whenMasked, whenShown]) => {
            const built = family.build(env, grist);
            // Comme la page : le split du Contrôle et la copie de Grist se lisent SELON LE RÉGLAGE ; le consommé et le montant « à écrire » lisent l'envoi tel qu'il est.
            const lignes = NA.apply('lignes', [built.ligne]), projets = [projet(1, 'ALPHA', 75000)];
            const financeurs = L().financeurSplit(L().exportLines(built.rows, []));
            const dataset = L().buildDataset({ projets, programmes: PROGRAMMES, lignes, depenses: [], grandsProgrammes: GRANDS, financeurs });
            const result = G().compute({ dataset, lignes, grands: GRANDS, depenses: [], financeurs, consommes: L().consommeSplit(L().exportLinesRaw(built.rows, [])), bailleur: {} });
            const unit = unitOf(result, 'OPE-N'), label = `${mode} · ${family.id} · ${name}`, want = mode === 'ecartes' ? whenMasked : whenShown;
            assertEqual(unit.staleFields.includes(family.id), want, `${label} : « pas à jour » sur ${family.id}`);
            assertEqual(unit.cases.includes('ligne'), want, `${label} : l'anomalie « Ligne OPE pas à jour »`);
            assertEqual(result.counts.ligne, want ? 1 : 0, `${label} : le compteur de l'anomalie`);
            assertEqual(result.units.filter(item => item.cases.includes('ligne')).length, want ? 1 : 0, `${label} : aucune ligne signalée de plus`);
            if (family.id === 'att') assertEqual(unit.attW, env, `${label} : ce que le bouton écrit ne dépend pas du réglage`);
            checked += 1;
          }));
        });
      } finally { NA.setMode(before); }
      assertEqual(checked, 30, 'les 2 réglages × 3 familles × 5 situations ont été vérifiés');
    });

    it('R4 : le disponible négatif n\'est PAS un montant négatif (un dépassement, il se lit tel quel) : masqué comme affiché, un disponible qui diffère de la copie de Grist reste « pas à jour »', function () {
      const NA = window.NegativeAmounts, before = NA.mode();
      try {
        ['ecartes', 'inclus'].forEach(mode => {
          NA.setMode(mode);
          const projets = [projet(1, 'ALPHA', 10000)], lignes = [ligne(1, 'OPE-N', 10000, { Disponible_AE: 0 })];
          const rows = [sent('OPE-N', 10000, { Disponible_AE: -300 })];
          const unit = unitOf(compute(projets, lignes, rows, { consommes: L().consommeSplit(rows) }), 'OPE-N');
          assertTrue(unit.staleFields.includes('dispoAE'), `${mode} : −300 d'un côté, 0 de l'autre : une vraie différence`);
        });
      } finally { NA.setMode(before); }
    });

    it('R4 balayage : tout écran qui appelle ControlGestionLogic.compute dit le réglage des négatifs qu\'il a lu (`negatives:`) : sans lui, `compute` lirait le réglage global et deux écrans qui lisent les négatifs différemment ne diraient plus la même chose (Contrôle, Finance V2)', async function () {
      const html = await (await fetch('../index.html', { cache: 'no-store' })).text();
      const names = (html.match(/src="js\/[^"]+"/g) || []).map(src => src.slice(5, -1));
      assertTrue(names.length > 40, 'les scripts de index.html sont trouvés : ' + names.length);
      const callers = [];
      await Promise.all(names.map(async name => {
        const code = await (await fetch('../' + name, { cache: 'no-store' })).text();
        const re = /\b(?:C|ControlGestionLogic|G)\.compute\(\{([^\n]*)/g;
        let match;
        while ((match = re.exec(code))) { if (/dataset/.test(match[1])) callers.push({ name, explicit: /negatives\s*:/.test(match[1]) }); }
      }));
      assertTrue(callers.length >= 2, 'le Contrôle et Finance V2 sont trouvés : ' + JSON.stringify(callers));
      callers.forEach(item => assertTrue(item.explicit, item.name + ' appelle compute sans `negatives:` : ' + JSON.stringify(callers)));
    });

    it('deux lignes OPE sur le même rang de la fiche : « pas à jour » se juge ligne par ligne (deux écarts opposés ne se compensent pas)', function () {
      const projets = [Object.assign(projet(1, 'ALPHA', 3000), { Ligne_OPE: ['L', 1, 2] })];
      const lignes = [ligne(1, 'OPE-L1', 1000), ligne(2, 'OPE-L2', 2000)];
      const compensated = unitOf(withConso(projets, lignes, [sent('OPE-L1', 1500), sent('OPE-L2', 1500)]), 'OPE-L1');
      assertEqual(compensated.lineIds.length, 2, 'une unité, deux lignes OPE');
      assertEqual(compensated.attO, 3000); assertEqual(compensated.attG, 3000, 'les sommes sont égales…');
      assertTrue(compensated.stale && compensated.staleFields.includes('att'), '… mais chaque ligne diffère : « pas à jour »');
      const onlySecond = unitOf(withConso(projets, lignes, [sent('OPE-L1', 1000), sent('OPE-L2', 2500)]), 'OPE-L1');
      assertTrue(onlySecond.stale, 'la seconde ligne seule diffère');
      const same = unitOf(withConso(projets, lignes, [sent('OPE-L1', 1000), sent('OPE-L2', 2000)]), 'OPE-L1');
      assertFalse(same.stale);
    });
  });

  // ---- La page : le bouton qui écrit, de bout en bout -----------------------------------------------------------------------
  describe('Contrôle de gestion — « Ligne OPE pas à jour » : un clic écrit le montant d\'UB Invest (audit C1)', function () {
    const root = () => K().byId('cg-root');
    const noticeText = () => { const notice = root().querySelector('#cg-notice:not([hidden])'); return notice ? K().norm(notice.textContent) : ''; };
    const dataWrites = from => window.__TEST_CALLS__.slice(from).filter(call => /"(UpdateRecord|AddRecord|BulkUpdateRecord|RemoveRecord)"/.test(JSON.stringify(call)) && !/Brouillon|Import_Journal|Preferences_Widget/.test(JSON.stringify(call)));
    const refreshOn = () => window.addEventListener('project-created', window.SuiviApp.refreshAfterProjectSaved);
    const refreshOff = () => window.removeEventListener('project-created', window.SuiviApp.refreshAfterProjectSaved);
    const row = async (table, id) => { const data = await window.grist.docApi.fetchTable(table), at = data.id.indexOf(id); return Object.keys(data).reduce((acc, col) => Object.assign(acc, { [col]: data[col][at] }), {}); };
    const tables = options => {
      const k = K(), o = Object.assign({ sent: 99999, ligne: 60000 }, options || {});
      const projets = [k.proj(1, 'ALPHA', { Ligne_OPE: ['L', 1], c2026_M10_Fonctionnement: 60000 }), k.proj(2, 'BETA', { Ligne_OPE: ['L', 2], c2026_M10_Fonctionnement: 1000 })];
      const lignes = [k.lg(1, 'OPE-2024-0001', Object.assign({ Montant_attribue: o.ligne }, o.aeG === undefined ? {} : { Consomme_AE: o.aeG, totalCPConsomme: o.cpG })), k.lg(2, 'OPE-2024-0002', Object.assign({ Montant_attribue: 1000 }, o.aeG === undefined ? {} : { Consomme_AE: 0, totalCPConsomme: 0 }))];
      const rows = [k.exp(2, 'BETA', 'OPE-2024-0002', 'InnovationS', { Montant_attribue: 1000 })];
      if (!o.gone) rows.unshift(k.exp(1, 'ALPHA', 'OPE-2024-0001', 'InnovationS', Object.assign({ Montant_attribue: o.sent }, o.aeS === undefined ? {} : { Consomme_AE: o.aeS, Consomme_CP: o.cpS })));
      return { Projets: projets, Programmes: PROGRAMMES, Lignes_OPE: lignes, Import_Financements: rows, Import_Journal: [] };
    };
    const open = async options => { const k = K(); k.unloadPage(); await k.loadPage(tables(options), { schema: true }); await waitFor(() => !!window.ControlGestionPage.state.model && !!k.byId('cg-tbl') && !!k.byId('cg-tbl').querySelector('tr.cg-prog'), 'la page Contrôle est affichée', 6000); const all = root().querySelector('[data-cg-pgall]'); if (all && /déplier/.test(all.textContent)) k.click(all); }; // les programmes sont repliés à l'ouverture
    const unit = () => window.ControlGestionPage.state.model.units.find(item => item.codes.includes('OPE-2024-0001'));
    const detailOf = item => {
      const main = Array.from(K().byId('cg-tbl').querySelectorAll('tr.cg-main')).find(tr => tr.getAttribute('data-cg-row') === item.id);
      if (main && main.getAttribute('aria-expanded') !== 'true') K().click(main);
      return K().byId('cg-tbl').querySelector(`tr.cg-det[data-cg-detail="${item.id}"]`);
    };
    const takeButton = () => detailOf(unit()).querySelector('button[data-cg-take-ligne]');

    it('la page lit le dernier envoi (99 999), pas la ligne OPE (60 000) : la cellule « Déclaré », le panneau « Anomalies » et le détail disent l\'écart avec les deux côtés nommés', async function () {
      await open();
      const item = unit();
      assertEqual(item.attO, 99999); assertEqual(item.attG, 60000);
      const main = Array.from(K().byId('cg-tbl').querySelectorAll('tr.cg-main')).find(tr => tr.getAttribute('data-cg-row') === item.id);
      assertIncludes(K().norm(main.textContent), '99 999', 'le déclaré affiché est celui de l\'envoi');
      assertFalse(/60 000 ✓/.test(K().norm(main.textContent)), 'plus de coche verte sur un montant d\'UB Invest qui a bougé');
      const detail = K().norm(detailOf(item).textContent);
      assertIncludes(detail, 'Ligne OPE pas à jour');
      assertIncludes(detail, 'Ligne OPE de Grist 60 000'); assertIncludes(detail, 'UB Invest 99 999');
      assertIncludes(detail, 'soit 39 999 € de plus dans UB Invest', 'l\'écart se dit en mots, de quel côté');
      const button = takeButton();
      assertTrue(!!button, 'un bouton qui agit');
      assertEqual(K().norm(button.textContent), 'Prendre UB Invest : 99 999 €');
      assertDeepEqual(window.CoreLabels.lint(button.textContent, 'button'), [], 'le libellé respecte le dictionnaire (deux côtés, d\'où vient la valeur)');
      assertFalse(/Ouvrir/.test(K().norm(detailOf(item).querySelector('.cg-gap:nth-of-type(2), .cg-gap') ? Array.from(detailOf(item).querySelectorAll('.cg-gap')).filter(gap => /Ligne OPE pas à jour/.test(gap.textContent)).map(gap => gap.textContent).join(' ') : '')), 'ce correctif écrit : aucun « Ouvrir »');
      K().unloadPage();
    });

    it('R4 : négatifs MASQUÉS, une OPE toute négative n\'a ni « Ligne OPE pas à jour », ni compteur, ni bouton « Prendre UB Invest » (même quand la copie de Grist est à 0) ; négatifs AFFICHÉS, elle se compare comme toute autre et le bouton revient ; masqués de nouveau, il repart', async function () {
      const NA = window.NegativeAmounts, mode = NA.mode(), P = window.DashboardPage, CG = window.ControlGestionPage;
      try {
        await open({ sent: -10000, ligne: 0 });
        NA.setMode('ecartes'); P.setNegatifs('ecartes'); CG.onNegativesChanged();
        const hidden = unit();
        assertFalse(hidden.stale, 'masqué : −10 000 chez UB Invest et 0 sur la ligne OPE se lisent tous deux 0 : aucun écart');
        assertFalse(hidden.cases.includes('ligne'));
        assertEqual(CG.state.model.counts.ligne, 0, 'aucun compteur');
        assertFalse(!!takeButton(), 'aucun bouton qui écrit');
        assertFalse(/Prendre UB Invest/.test(K().norm(detailOf(hidden).textContent)), 'aucune ligne « Prendre UB Invest » dans le détail');
        P.setNegatifs('inclus'); CG.onNegativesChanged();
        await waitFor(() => unit() && unit().stale, 'affichés : la ligne se compare comme toute autre', 6000);
        assertTrue(unit().cases.includes('ligne')); assertEqual(CG.state.model.counts.ligne, 1);
        const button = takeButton();
        assertTrue(!!button && /^Prendre UB Invest : /.test(K().norm(button.textContent)), 'le bouton revient : ' + (button ? button.textContent : 'absent'));
        P.setNegatifs('ecartes'); CG.onNegativesChanged();
        await waitFor(() => unit() && !unit().stale, 'masqués de nouveau : plus d\'écart', 6000);
        assertFalse(!!takeButton(), 'et plus de bouton');
      } finally { NA.setMode(mode); K().unloadPage(); }
    });

    it('UN clic écrit la ligne OPE (par son id), un message ✓ le dit, la ligne n\'est plus « pas à jour », le lot est au journal et son annulation remet 60 000', async function () {
      await open();
      const from = window.__TEST_CALLS__.length;
      refreshOn();
      K().click(takeButton());
      await waitFor(() => dataWrites(from).some(call => call.table === 'Lignes_OPE'), 'la ligne OPE s\'écrit', 8000);
      await waitFor(() => /✓/.test(noticeText()), 'un message visible dit ce qui est écrit', 6000);
      refreshOff();
      const writes = dataWrites(from).filter(call => call.table === 'Lignes_OPE');
      assertEqual(writes.length, 1, 'une seule ligne écrite (OPE-2024-0002 est à jour) : ' + JSON.stringify(writes).slice(0, 300));
      assertEqual(Number(writes[0].id), 1, 'par l\'id de la ligne Grist');
      const after = await row('Lignes_OPE', 1);
      assertEqual(after.Montant_attribue, 99999, 'la ligne OPE a le montant d\'UB Invest');
      assertEqual((await row('Lignes_OPE', 2)).Montant_attribue, 1000, 'l\'autre OPE n\'est pas touchée');
      assertIncludes(noticeText(), 'OPE-2024-0001', noticeText()); assertIncludes(noticeText(), '99 999', noticeText()); assertIncludes(noticeText(), 'annulable', noticeText());
      await waitFor(() => unit() && !unit().cases.includes('ligne'), 'Montants relit la ligne : plus « pas à jour »', 6000);
      assertEqual(unit().attG, 99999);
      // Annulable : le lot est au journal et le plan d'annulation remet la valeur d'avant.
      const LH = window.ImportHistoriqueLogic, journal = await window.grist.docApi.fetchTable('Import_Journal');
      const rows = journal.id.map((id, index) => Object.keys(journal).reduce((acc, col) => Object.assign(acc, { [col]: journal[col][index] }), {}));
      const lot = rows.map(item => item.Lot).filter(name => /^LOT-/.test(name)).pop();
      assertTrue(!!lot, 'un lot est au journal : ' + rows.map(item => item.Lot).join(','));
      const lignesNow = await window.grist.docApi.fetchTable('Lignes_OPE'), asRows = lignesNow.id.map((id, index) => Object.keys(lignesNow).reduce((acc, col) => Object.assign(acc, { [col]: lignesNow[col][index] }), {}));
      const restore = LH.planUndo(rows, lot, { Lignes_OPE: asRows }).actions.find(action => action[1] === 'Lignes_OPE' && action[2] === 1);
      assertTrue(!!restore, 'annuler le lot remet la ligne OPE');
      assertEqual(restore[3].Montant_attribue, 60000, 'la valeur d\'avant');
      K().unloadPage();
    });

    it('engagé et payé : quand SEULS eux diffèrent, le détail dit les deux côtés, le bouton écrit la ligne OPE (engagé, payé), la page affiche alors l\'engagé d\'UB Invest et la ligne n\'est plus « pas à jour »', async function () {
      await open({ sent: 60000, ligne: 60000, aeG: 18000, cpG: 12000, aeS: 40000, cpS: 20000 });
      const item = unit();
      assertEqual(item.attO, 60000); assertEqual(item.attG, 60000);
      assertDeepEqual(item.staleFields, ['ae', 'cp'], 'seuls l\'engagé et le payé diffèrent');
      const detail = K().norm(detailOf(item).textContent);
      assertIncludes(detail, 'Ligne OPE de Grist : engagé 18 000 € · payé 12 000 €', 'ce que Grist garde, maillon par maillon ; les valeurs d\'UB Invest sont celles de la ligne du tableau');
      assertFalse(/attribué/.test(detail.slice(detail.indexOf('Ligne OPE de Grist :'), detail.indexOf('Ligne OPE de Grist :') + 90)), 'l\'attribué est le même : il n\'est pas redit');
      const main = Array.from(K().byId('cg-tbl').querySelectorAll('tr.cg-main')).find(tr => tr.getAttribute('data-cg-row') === item.id);
      assertIncludes(K().norm(main.textContent), '40 000', 'la ligne du tableau montre l\'engagé d\'UB Invest');
      assertEqual(K().norm(takeButton().textContent), 'Prendre UB Invest : 40 000 €', 'le bouton dit la valeur d\'UB Invest du premier maillon qui diffère');
      assertDeepEqual(window.CoreLabels.lint(takeButton().textContent, 'button'), []);
      const from = window.__TEST_CALLS__.length;
      refreshOn();
      K().click(takeButton());
      await waitFor(() => dataWrites(from).some(call => call.table === 'Lignes_OPE'), 'la ligne OPE s\'écrit', 8000);
      await waitFor(() => /✓/.test(noticeText()), 'un message visible dit ce qui est écrit', 6000);
      refreshOff();
      const after = await row('Lignes_OPE', 1);
      assertEqual(after.Consomme_AE, 40000, 'l\'engagé d\'UB Invest est écrit sur la ligne OPE');
      assertEqual(after.totalCPConsomme, 20000, 'le payé aussi');
      assertEqual(after.Montant_attribue, 60000, 'l\'attribué n\'a pas bougé');
      await waitFor(() => unit() && !unit().stale, 'Montants relit la ligne : plus « pas à jour »', 6000);
      assertEqual(unit().ae, 40000); assertEqual(unit().aeG, 40000);
      K().unloadPage();
    });

    it('deux lignes OPE sur le même rang : UN clic écrit CHAQUE ligne qui diffère (par son id) et laisse celle qui est à jour ; négatifs masqués, une ligne à 50 050 = 57 750 − 7 700 n\'a ni anomalie ni bouton', async function () {
      const k = K();
      const projets = [k.proj(1, 'ALPHA', { Ligne_OPE: ['L', 1, 2], c2026_M10_Fonctionnement: 3000 }), k.proj(2, 'BETA', { Ligne_OPE: ['L', 3], c2026_M10_Fonctionnement: 65000 })];
      const lignes = [k.lg(1, 'OPE-2024-0101', { Montant_attribue: 1000 }), k.lg(2, 'OPE-2024-0102', { Montant_attribue: 2000 }), k.lg(3, 'OPE-2024-0103', { Montant_attribue: 65000 })];
      const rows = [k.exp(1, 'ALPHA', 'OPE-2024-0101', 'InnovationS', { Montant_attribue: 1500 }), k.exp(2, 'ALPHA', 'OPE-2024-0102', 'InnovationS', { Montant_attribue: 2500 }),
        k.exp(3, 'BETA', 'OPE-2024-0103', 'InnovationS', { Montant_attribue: 75000 }), k.exp(4, 'BETA', 'OPE-2024-0103', 'InnovationS', { Montant_attribue: -10000, Ligne_budgetaire: 'AUTRE' })];
      k.unloadPage(); await k.loadPage({ Projets: projets, Programmes: PROGRAMMES, Lignes_OPE: lignes, Import_Financements: rows, Import_Journal: [] }, { schema: true });
      await waitFor(() => !!window.ControlGestionPage.state.model && !!k.byId('cg-tbl') && !!k.byId('cg-tbl').querySelector('tr.cg-prog'), 'la page Contrôle est affichée', 6000);
      const all = root().querySelector('[data-cg-pgall]'); if (all && /déplier/.test(all.textContent)) k.click(all);
      const unitOfCode = code => window.ControlGestionPage.state.model.units.find(item => item.codes.includes(code));
      const pair = () => unitOfCode('OPE-2024-0101'), third = () => unitOfCode('OPE-2024-0103');
      assertTrue(!!pair() && !!third());
      assertEqual(pair().lineIds.length, 2, 'les deux premières lignes forment une unité');
      assertFalse(third().stale, 'négatifs masqués : 75 000 − 10 000 = 65 000 est déjà sur la ligne OPE');
      assertFalse(third().cases.includes('ligne'));
      const main = Array.from(k.byId('cg-tbl').querySelectorAll('tr.cg-main')).find(tr => tr.getAttribute('data-cg-row') === pair().id);
      if (main.getAttribute('aria-expanded') !== 'true') k.click(main);
      const button = k.byId('cg-tbl').querySelector(`tr.cg-det[data-cg-detail="${pair().id}"] button[data-cg-take-ligne]`);
      assertTrue(!!button, 'un bouton pour la paire');
      const from = window.__TEST_CALLS__.length;
      refreshOn();
      k.click(button);
      await waitFor(() => dataWrites(from).filter(call => call.table === 'Lignes_OPE').length >= 2, 'les deux lignes s\'écrivent', 8000);
      await waitFor(() => /✓/.test(noticeText()), 'un message visible dit ce qui est écrit', 6000);
      refreshOff();
      assertEqual((await row('Lignes_OPE', 1)).Montant_attribue, 1500, 'la première ligne');
      assertEqual((await row('Lignes_OPE', 2)).Montant_attribue, 2500, 'la seconde ligne : un bouton qui n\'écrirait que la première laisserait « pas à jour » pour toujours');
      assertEqual((await row('Lignes_OPE', 3)).Montant_attribue, 65000, 'la ligne déjà à jour n\'est pas touchée');
      await waitFor(() => pair() && !pair().stale, 'Montants relit les lignes : plus « pas à jour »', 6000);
      k.unloadPage();
    });

    it('Grist refuse l\'écriture : « ✕ Non écrit » avec la raison exacte à côté du bouton et dans la page, rien n\'est écrit, le bouton devient « Réessayer » (puis un nouvel essai écrit)', async function () {
      await open();
      const api = window.CoreGrist.gristInstance.docApi, original = api.applyUserActions, reason = 'colonne Montant_attribue en lecture seule';
      api.applyUserActions = function (actions, ...rest) {
        if ((actions || []).some(action => /UpdateRecord/.test(action[0]) && action[1] === 'Lignes_OPE')) return Promise.reject(new Error(reason));
        return original.call(api, actions, ...rest);
      };
      const from = window.__TEST_CALLS__.length, button = takeButton();
      try {
        K().click(button);
        await waitFor(() => /✕/.test(noticeText()), 'l\'échec est écrit dans la page', 8000);
      } finally { api.applyUserActions = original; }
      assertEqual(dataWrites(from).filter(call => call.table === 'Lignes_OPE').length, 0, 'rien n\'est écrit');
      assertIncludes(noticeText(), reason, 'la raison exacte : ' + noticeText());
      const again = takeButton();
      assertIncludes(K().norm(again.textContent), 'Réessayer');
      assertFalse(again.disabled, 'le bouton est de nouveau actif');
      assertIncludes(K().norm(again.parentNode.textContent), reason, 'la raison est dite à côté du bouton');
      assertEqual((await row('Lignes_OPE', 1)).Montant_attribue, 60000, 'la ligne est intacte');
      refreshOn();
      K().click(again);
      await waitFor(() => /✓/.test(noticeText()), 'le nouvel essai écrit', 8000);
      refreshOff();
      assertEqual((await row('Lignes_OPE', 1)).Montant_attribue, 99999);
      K().unloadPage();
    });

    it('une OPE absente du dernier envoi : déclaré 0, aucune anomalie « Ligne OPE pas à jour », donc aucun bouton « Prendre UB Invest : 0 € » (R2 : rien à prendre)', async function () {
      await open({ gone: true });
      const item = unit();
      assertEqual(item.attO, 0); assertEqual(item.attG, 60000);
      assertFalse(item.cases.includes('ligne'));
      assertEqual(detailOf(item).querySelectorAll('button[data-cg-take-ligne]').length, 0, 'aucun bouton qui écrirait 0 €');
      K().unloadPage();
    });

    it('sans écart : aucune anomalie, aucun bouton (un envoi identique à la ligne OPE n\'écrit rien)', async function () {
      await open({ sent: 60000 });
      const item = unit();
      assertFalse(item.cases.includes('ligne')); assertEqual(item.attO, 60000);
      assertEqual(K().byId('cg-tbl').querySelectorAll('button[data-cg-take-ligne]').length, 0);
      K().unloadPage();
    });
  });

  // ---- Recette du fil expert (17/12) : OPE partagée sans ✓, OPE absente en gris, années sans colonne -----------------------------------------
  describe('Contrôle de gestion — recette du fil expert : OPE partagée sans ✓, OPE absente du dernier envoi en orange, année sans colonne de fiche', function () {
    const root = () => K().byId('cg-root');
    const cellsOf = tr => Array.from(tr.children);
    const rowOf = id => Array.from(K().byId('cg-tbl').querySelectorAll('tr.cg-main')).find(tr => tr.getAttribute('data-cg-row') === id);
    const detailOf = id => { const main = rowOf(id); if (main.getAttribute('aria-expanded') !== 'true') K().click(main); return K().byId('cg-tbl').querySelector(`tr.cg-det[data-cg-detail="${id}"]`); };
    const unitOf2 = code => window.ControlGestionPage.state.model.units.find(item => item.codes.includes(code));
    const open = async tables => {
      const k = K(); k.unloadPage(); await k.loadPage(tables, { schema: true });
      await waitFor(() => !!window.ControlGestionPage.state.model && !!k.byId('cg-tbl') && !!k.byId('cg-tbl').querySelector('tr.cg-prog'), 'la page Contrôle est affichée', 6000);
      const all = root().querySelector('[data-cg-pgall]'); if (all && /déplier/.test(all.textContent)) k.click(all);
    };
    const tables = () => {
      const k = K();
      const projets = [k.proj(1, 'ALPHA', { Ligne_OPE: ['L', 1], c2026_M10_Fonctionnement: 30000 }), k.proj(2, 'BETA', { Ligne_OPE: ['L', 1], c2026_M10_Fonctionnement: 10000 }),
        k.proj(3, 'GAMMA', { Ligne_OPE: ['L', 2], c2026_M10_Fonctionnement: 5000 }), k.proj(4, 'GONE', { Ligne_OPE: ['L', 3], c2026_M10_Fonctionnement: 80000 })];
      const lignes = [k.lg(1, 'OPE-2024-0201', { Montant_attribue: 40000 }), k.lg(2, 'OPE-2024-0202', { Montant_attribue: 5000, Attribue_2022: 5000 }), k.lg(3, 'OPE-2024-0203', { Montant_attribue: 80000 })];
      const rows = [k.exp(1, 'ALPHA', 'OPE-2024-0201', 'InnovationS', { Montant_attribue: 30000 }), k.exp(2, 'BETA', 'OPE-2024-0201', 'InnovationS', { Montant_attribue: 10000 }),
        k.exp(3, 'GAMMA', 'OPE-2024-0202', 'InnovationS', { Montant_attribue: 5000, Attribue_2022: 5000 })];
      return { Projets: projets, Programmes: PROGRAMMES, Lignes_OPE: lignes, Import_Financements: rows, Import_Journal: [] };
    };

    // Ajoute un second programme (EPIQ) avec une OPE sans le moindre écart : le programme qui n'a « rien à vérifier ».
    const PROGRAMMES_2 = t => {
      const k = K();
      t.Programmes = PROGRAMMES.concat([{ id: 2, Programme: 'EPIQ' }]);
      t.Projets.push(k.proj(20, 'CLEAN', { Programme: 2, Ligne_OPE: ['L', 20], c2026_M10_Fonctionnement: 9000 }));
      t.Lignes_OPE.push(k.lg(20, 'OPE-2024-0220', { Montant_attribue: 9000 }));
      t.Import_Financements.push(k.exp(20, 'CLEAN', 'OPE-2024-0220', 'InnovationS', { Montant_attribue: 9000 }));
      return t;
    };

    it('une OPE PARTAGÉE n\'a jamais de ✓ (deux projets qui se compensent font le même total) : une pastille grise « par projet » et une ligne grise renvoient à la vue Structure ; une OPE d\'un seul projet garde son ✓', async function () {
      await open(tables());
      const shared = unitOf2('OPE-2024-0201'), single = unitOf2('OPE-2024-0202');
      assertEqual(shared.projects.length, 2); assertEqual(shared.attP, shared.attO, 'même total des deux côtés');
      const sharedLink = cellsOf(rowOf(shared.id))[2], singleLink = cellsOf(rowOf(single.id))[2];
      assertFalse(!!sharedLink.querySelector('.is-ok'), 'aucun ✓ entre fiche et UB Invest sur une OPE partagée : ' + sharedLink.innerHTML);
      assertEqual(K().norm(sharedLink.textContent), 'par projet');
      assertTrue(/Structure/.test(sharedLink.querySelector('[title]').title), 'la bulle renvoie à la vue Structure');
      assertTrue(!!singleLink.querySelector('.is-ok'), 'une OPE d\'un seul projet garde son ✓ : un total identique est complet');
      const detail = K().norm(detailOf(shared.id).textContent);
      assertIncludes(detail, 'OPE partagée'); assertIncludes(detail, 'vue Structure');
      assertFalse(/Aucun écart sur cette OPE/.test(detail), 'pas de coche verte « Aucun écart » dans le détail non plus');
      assertEqual(shared.cases.length, 0, 'ce n\'est pas une anomalie de plus : une information grise');
      K().unloadPage();
    });

    it('une OPE de Grist ABSENTE du dernier envoi : ORANGE « à vérifier » (23/12, Antoine : « ça ne devrait jamais arriver, sauf erreur de saisie ») ; le côté UB Invest reste « pas dans l\'envoi » (R1/R2 : jamais un 0, ni un écart chiffré, ni « Prendre UB Invest ») ; UNE ligne dit de quel côté, avec « Signaler » ; le total dit combien d\'OPE et combien de fiches', async function () {
      await open(tables());
      const gone = unitOf2('OPE-2024-0203');
      assertTrue(gone.absent); assertEqual(gone.attO, 0); assertFalse(gone.cases.includes('budget'), 'plus de « Budget ≠ UB Invest » : la ligne dit la cause');
      assertDeepEqual(gone.cases, ['absente'], 'une anomalie à vérifier, plus une disparition silencieuse');
      assertEqual(window.ControlGestionPage.state.model.counts.absente, 1, 'comptée dans « Anomalies »');
      const cells = cellsOf(rowOf(gone.id));
      assertEqual(K().norm(cells[3].textContent), 'pas dans l\'envoi', 'le déclaré : pas de 0 € qu\'UB Invest n\'a pas envoyé, aucun montant');
      assertEqual(K().norm(cells[2].textContent), 'absente', 'la pastille : un mot, aucun écart chiffré');
      assertTrue(!!cells[2].querySelector('.cg-df.is-bad'), 'orange');
      assertFalse(!!cells[2].querySelector('.is-mute'), 'plus grise');
      const detailRow = detailOf(gone.id), detail = K().norm(detailRow.textContent);
      assertEqual(detailRow.querySelectorAll('.cg-gap').length, 1, 'UNE seule ligne');
      assertTrue(!!detailRow.querySelector('.cg-gap .cg-cb.is-bad'), 'le signe de la ligne est orange');
      assertFalse(!!detailRow.querySelector('.cg-cb.is-info'), 'plus de « i » gris');
      assertIncludes(detail, 'OPE absente du dernier envoi · Grist : OPE-2024-0203', 'le constat dit ce qui manque et de quel côté est l\'OPE : « Grist : OPE-xxxx, absente du dernier envoi »');
      assertEqual((detail.match(/absente/g) || []).length, 1, 'chaque information n\'est dite qu\'une fois dans la ligne');
      assertIncludes(detail, 'numéro mal saisi, ou OPE pas encore rattachée', 'les deux causes possibles');
      assertFalse(/Prendre UB Invest/.test(detail), 'rien à prendre côté UB Invest');
      const buttons = Array.from(detailRow.querySelectorAll('.cg-gf button')).map(button => K().norm(button.textContent));
      assertDeepEqual(buttons, ['Signaler', 'Ligne OPE'], 'zéro impasse : « Signaler » (message à envoyer) et la ligne OPE (si le numéro est faux côté Grist)');
      assertFalse(buttons.some(label => /Ouvrir/.test(label)), 'aucun « Ouvrir… »');
      assertTrue(!!detailRow.querySelector('.cg-gf button[data-cg-ope-open]'), 'un bouton qui mène à la ligne OPE à vérifier');
      assertTrue(!!detailRow.querySelector('.cg-gt a, .cg-gt button, .cg-gt [data-cg-ope-open]'), 'le N° OPE du constat est cliquable');
      const totalRow = K().byId('cg-tbl').querySelector('tr.cg-tot');
      const total = cellsOf(totalRow)[3].querySelector('.cg-unr');
      assertTrue(!!total && /^1 pas dans l'envoi$/.test(K().norm(total.textContent)), 'le total le dit : ' + (total ? total.textContent : 'rien'));
      assertTrue(total.classList.contains('is-warn'), 'orange : à vérifier, plus une note grise');
      assertIncludes(total.title, '1 OPE de Grist absente du dernier envoi'); assertIncludes(total.title, '80 000 € de fiches projet');
      assertEqual(window.ControlGestionPage.state.model.totals.absentN, 1);
      assertEqual(window.ControlGestionLogic.groupByProgramme(window.ControlGestionPage.state.model.units).every(group => group.flagged >= group.totals.absentN), true, 'un programme qui porte une OPE absente a quelque chose à vérifier');
      const absentP = cellsOf(totalRow)[1].querySelector('.cg-unr');
      assertTrue(!!absentP && absentP.classList.contains('is-warn') && /^dont 80 000 pas dans l'envoi$/.test(K().norm(absentP.textContent)), 'sous les fiches : dont X pas dans l\'envoi, orange : ' + (absentP ? absentP.textContent : 'rien'));
      const totalBudget = cellsOf(totalRow)[2];
      assertFalse(!!totalBudget.querySelector('.cg-df'), 'le total ne fait pas un écart orange des 80 000 € de fiche d\'une OPE absente : comme pour comme, sans elle : ' + totalBudget.innerHTML);
      assertFalse(!!totalBudget.querySelector('.is-ok'), 'et pas de ✓ tant qu\'une OPE est absente : ' + totalBudget.innerHTML);
      assertIncludes(total.title, '80 000'); // le passage d'un total à l'autre se comprend au survol
      const abtn = root().querySelector('[data-cg-abtn]');
      assertEqual(K().norm(abtn.textContent), 'Anomalies 1', 'le bouton « Anomalies » la compte');
      K().unloadPage();
    });

    it('général : NEUF OPE de Grist absentes du dernier envoi (le cas du document réel) : chacune est orange et comptée une fois, aucune n\'a de montant ni d\'écart côté UB Invest, aucune n\'a « Prendre UB Invest », le programme et le bouton « Anomalies » disent 9, le total UB Invest ne bouge pas', async function () {
      const k = K(), t = tables(), N = 9;
      const before = (() => { const rows = t.Import_Financements.slice(); return rows.reduce((sum, row) => sum + (row.Montant_attribue || 0), 0); })();
      for (let index = 0; index < N; index++) {
        const id = 10 + index, code = `OPE-2024-09${String(index).padStart(2, '0')}`;
        t.Projets.push(k.proj(id, `ABS${index}`, { Ligne_OPE: ['L', id], c2026_M10_Fonctionnement: 1000 * (index + 1) }));
        t.Lignes_OPE.push(k.lg(id, code, { Montant_attribue: 1000 * (index + 1) }));
      }
      await open(t);
      const model = window.ControlGestionPage.state.model, absent = model.units.filter(unit => unit.absent);
      assertEqual(absent.length, N + 1, 'les neuf OPE + celle du jeu de base');
      assertEqual(model.counts.absente, N + 1);
      assertEqual(model.totals.attO, before, 'le total UB Invest = la somme des lignes de l\'envoi, aucune OPE absente n\'y entre (aucun nouveau calcul)');
      absent.forEach(unit => {
        const cells = cellsOf(rowOf(unit.id));
        assertEqual(K().norm(cells[3].textContent), 'pas dans l\'envoi', unit.codes[0] + ' : aucun montant côté UB Invest');
        assertTrue(!!cells[2].querySelector('.cg-df.is-bad') && K().norm(cells[2].textContent) === 'absente', unit.codes[0] + ' : pastille orange « absente », aucun écart chiffré');
        assertDeepEqual(unit.cases, ['absente'], unit.codes[0] + ' : une anomalie, pas de budget ≠ UB Invest');
        const detailRow = detailOf(unit.id);
        assertEqual(detailRow.querySelectorAll('.cg-gap').length, 1);
        assertFalse(/Prendre UB Invest/.test(K().norm(detailRow.textContent)), unit.codes[0] + ' : rien à prendre');
        assertTrue(!!detailRow.querySelector('button[data-cg-signal="absente"]'), unit.codes[0] + ' : un bouton « Signaler »');
      });
      assertEqual(K().norm(root().querySelector('[data-cg-abtn]').textContent), `Anomalies ${N + 1}`);
      const head = K().byId('cg-tbl').querySelector('tr.cg-prog');
      assertIncludes(K().norm(head.querySelector('.cg-wm small').textContent), `${N + 1} à vérifier`);
      assertFalse(/rien à vérifier/.test(K().norm(head.textContent)), 'jamais « rien à vérifier » avec des OPE absentes');
      assertTrue(new RegExp(`^${N + 1} pas dans l'envoi$`).test(K().norm(cellsOf(head)[3].querySelector('.cg-unr').textContent)));
      k.unloadPage();
    });

    it('« Signaler » ouvre la fenêtre de Finance V2 (à la DR, à la gestion, à la personne qui suit le projet) ; « Copier le message » copie le message de la puce choisie et dit « copié » ; il n\'écrit RIEN dans Grist ; si la copie échoue, la raison est dite dans la fenêtre ET à côté du bouton, qui devient « Réessayer » et réussit au clic suivant', async function () {
      await open(tables());
      const gone = unitOf2('OPE-2024-0203'), from = window.__TEST_CALLS__.length, copied = [], real = window.CoreCopy.copyText;
      let allow = false;
      window.CoreCopy.copyText = value => { copied.push(value); return Promise.resolve(allow); };
      const box = () => document.getElementById('sg-mail');
      try {
        const button = () => detailOf(gone.id).querySelector('button[data-cg-signal="absente"]');
        K().click(button());
        await waitFor(() => !!box(), 'la fenêtre « Signaler à … » s\'ouvre', 4000);
        assertEqual(box().querySelector('h2').textContent, 'Signaler à la DR');
        assertDeepEqual(Array.from(box().querySelectorAll('[data-sg-ask]')).map(el => el.textContent), ['OPE à rattacher', 'Numéro à vérifier', 'Fiche à relire']);
        assertEqual(copied.length, 0, 'rien n\'est copié tant qu\'on ne le demande pas');
        K().click(box().querySelector('[data-sg-ask="1"]'));
        assertEqual(box().querySelector('h2').textContent, 'Signaler à la gestion');
        K().click(box().querySelector('[data-sg-copy]'));
        await waitFor(() => !!detailOf(gone.id).querySelector('.cg-res.cg-bwhy'), 'la raison de l\'échec est dite à côté du bouton', 4000);
        const failed = K().norm(detailOf(gone.id).querySelector('.cg-res.cg-bwhy').textContent);
        assertIncludes(failed, '✕ Non copié'); assertIncludes(failed, 'presse-papiers');
        assertTrue(!!box(), 'la fenêtre reste ouverte : le message est sélectionné, rien n\'est perdu'); assertIncludes(K().norm(box().querySelector('#sg-mail-r').textContent), '✕ Non copié');
        assertEqual(K().norm(button().textContent), 'Réessayer', 'zéro impasse : le bouton propose de réessayer');
        assertEqual(K().norm(box().querySelector('[data-sg-copy]').textContent), 'Réessayer');
        assertIncludes(K().norm(root().querySelector('#cg-notice').textContent), '✕ Message non copié');
        allow = true;
        K().click(box().querySelector('[data-sg-copy]'));
        await waitFor(() => !box() && !!detailOf(gone.id).querySelector('.cg-res.cg-fdone'), 'le retour « copié » est dit à côté du bouton et la fenêtre se ferme', 4000);
        assertIncludes(K().norm(detailOf(gone.id).querySelector('.cg-res.cg-fdone').textContent), '✓ Message copié');
        assertEqual(K().norm(button().textContent), 'Signaler');
        assertIncludes(K().norm(root().querySelector('#cg-notice').textContent), '✓ Message copié pour OPE-2024-0203 (à la gestion)');
        const text = copied[copied.length - 1];
        assertIncludes(text, 'OPE-2024-0203'); assertIncludes(text, 'GONE'); assertIncludes(text, 'n\'existe pas dans le dernier envoi d\'UB Invest'); assertIncludes(text, 'Peux-tu vérifier le numéro de cette OPE ?');
        const writes = window.__TEST_CALLS__.slice(from).filter(call => /"(UpdateRecord|AddRecord|BulkUpdateRecord|RemoveRecord|AddTable|AddColumn)"/.test(JSON.stringify(call)));
        assertEqual(writes.length, 0, 'aucune écriture dans Grist : ' + JSON.stringify(writes).slice(0, 200));
      } finally { window.CoreCopy.copyText = real; const left = box(); if (left) left.remove(); K().unloadPage(); }
    });

    it('l\'en-tête d\'un programme qui porte une OPE absente du dernier envoi dit « N à vérifier » (jamais « rien à vérifier » : 23/12), un programme sans anomalie dit « rien à vérifier » ; le nombre d\'OPE absentes reste dit sous « Déclaré UB Invest », en orange ; le survol du budget d\'un total donne l\'arithmétique (fiches = comparées + absentes)', async function () {
      const k0 = K(), base = tables();
      PROGRAMMES_2(base); // un second programme, sans aucune anomalie
      await open(base);
      const heads = Array.from(K().byId('cg-tbl').querySelectorAll('tr.cg-prog'));
      assertEqual(heads.length, 2, 'deux programmes');
      const model = window.ControlGestionPage.state.model, groups = window.ControlGestionLogic.groupByProgramme(model.units);
      let withAbsent = 0, clean = 0;
      heads.forEach(tr => {
        const name = tr.getAttribute('data-cg-pg'), group = groups.find(item => item.name === name), text = K().norm(tr.querySelector('.cg-wm small').textContent);
        if (group.totals.absentN > 0) {
          withAbsent++;
          assertTrue(group.flagged >= group.totals.absentN, 'une OPE absente est « à vérifier »');
          assertIncludes(text, group.flagged + ' à vérifier');
          assertFalse(/rien à vérifier/.test(text), 'pas « rien à vérifier » quand une OPE est absente : ' + text);
          assertFalse(/pas dans l'envoi/.test(text), 'le nombre n\'est dit qu\'une fois (sous « Attribué UB Invest »), pas aussi dans l\'en-tête : ' + text);
          const note = cellsOf(tr)[3].querySelector('.cg-unr');
          assertTrue(!!note && note.classList.contains('is-warn') && K().norm(note.textContent) === group.totals.absentN + ' pas dans l\'envoi', 'la note est orange : ' + (note ? note.outerHTML : 'rien'));
        } else {
          clean++;
          assertEqual(group.flagged, 0);
          assertIncludes(text, 'rien à vérifier');
          assertFalse(!!cellsOf(tr)[3].querySelector('.cg-unr.is-warn'), 'aucune note orange sans OPE absente');
        }
      });
      assertEqual(withAbsent, 1); assertEqual(clean, 1);
      k0.unloadPage();
      // Un vrai écart sur une OPE comparée + l\'OPE absente : le survol de la pastille du total donne de quoi soustraire à la main.
      const t = tables(), k = K();
      t.Projets.push(k.proj(5, 'DELTA', { Ligne_OPE: ['L', 4], c2026_M10_Fonctionnement: 20000 }));
      t.Lignes_OPE.push(k.lg(4, 'OPE-2024-0204', { Montant_attribue: 15000 }));
      t.Import_Financements.push(k.exp(4, 'DELTA', 'OPE-2024-0204', 'InnovationS', { Montant_attribue: 15000 }));
      await open(t);
      const totals = window.ControlGestionPage.state.model.totals;
      assertEqual(totals.absentN, 1);
      const pill = K().byId('cg-tbl').querySelector('tr.cg-tot').querySelectorAll('td')[2].querySelector('.cg-df, [title]');
      assertTrue(!!pill && /5\s?000/.test(K().norm(pill.textContent)), 'la pastille orange du total : ' + (pill ? pill.textContent : 'rien'));
      const title = K().norm(pill.getAttribute('title') || '');
      const n = value => String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, '[\\s\\u202f\\u00a0]?');
      assertTrue(new RegExp('Fiches projets ' + n(totals.attP) + '[^=]*= ' + n(totals.attPBase) + '[^+]*\\+ ' + n(totals.absentP) + '[^0-9]*1 pas dans l\'envoi').test(title), 'fiches = comparées + absentes : ' + title);
      assertIncludes(title, 'OPE comparée');
      assertEqual(Math.round(totals.attP), Math.round(totals.attPBase + totals.absentP), 'l\'arithmétique du survol tombe juste');
      K().unloadPage();
    });

    it('chaque ligne de total (programmes et Total) se soustrait à l\'euro près SANS survol : fiches − « dont X pas dans l\'envoi » + écart = déclaré UB Invest − « dont Y sans N° OPE » ; la note grise porte les mêmes mots que le nombre côté UB Invest', async function () {
      const k = K();
      const num = text => { const m = String(text || '').replace(/[\s\u202f\u00a0]/g, '').replace(/\u2212/g, '-').match(/[+-]?\d+(?:[.,]\d+)?/); return m ? Number(m[0].replace(',', '.')) : 0; };
      const mainOf = td => { const clone = td.cloneNode(true); clone.querySelectorAll('.cg-unr').forEach(node => node.remove()); return num(k.norm(clone.textContent)); };
      const noteOf = (td, word) => { const node = Array.from(td.querySelectorAll('.cg-unr')).find(item => word.test(k.norm(item.textContent))); return node ? num(node.querySelector('.cg-amt').textContent) : 0; };
      const sample = (label, t) => async () => {
        await open(t);
        const rows = [k.byId('cg-tbl').querySelector('tr.cg-tot')].concat(Array.from(k.byId('cg-tbl').querySelectorAll('tr.cg-prog')));
        let judged = 0, withAbsent = 0;
        rows.forEach(tr => {
          const cells = cellsOf(tr);
          if (!/\d/.test(k.norm(cells[0].textContent)) || !/\d/.test(k.norm(cells[1].textContent)) || /^—$/.test(k.norm(cells[1].textContent))) return;
          const pill = cells[2].querySelector('.cg-df');
          const gap = pill ? num(pill.textContent) : 0, absent = noteOf(cells[1], /pas dans l'envoi/), bare = noteOf(cells[3], /sans N° OPE/);
          const nombre = (k.norm(cells[3].textContent).match(/(\d+) pas dans l'envoi/) || [])[1];
          if (absent) {
            withAbsent++; assertTrue(!!nombre, label + ' : « pas dans l\'envoi » dit des deux côtés (nombre côté UB Invest, montant côté Grist) : ' + k.norm(tr.textContent));
            // 23/12 : une OPE absente est « à vérifier » (orange), plus une note grise : les deux notes sont orange et le nombre est celui des anomalies (le Total : « Anomalies » ; un programme : « N à vérifier »).
            assertTrue(!!cells[1].querySelector('.cg-unr.is-warn') && !!cells[3].querySelector('.cg-unr.is-warn'), label + ' : les deux notes sont orange : ' + k.norm(tr.textContent));
            const model = window.ControlGestionPage.state.model;
            if (tr.classList.contains('cg-tot')) assertEqual(Number(nombre), model.counts.absente, label + ' : le nombre du Total est le compteur de l\'anomalie « OPE absente de l\'envoi »');
            else {
              const flagged = Number((k.norm(tr.querySelector('.cg-wm small').textContent).match(/(\d+) à vérifier/) || [])[1] || 0);
              assertTrue(flagged >= Number(nombre), label + ' : l\'en-tête du programme compte au moins ces OPE à vérifier : ' + k.norm(tr.querySelector('.cg-wm small').textContent) + ' / ' + nombre);
            }
          }
          else assertFalse(!!nombre, label + ' : pas de nombre sans montant : ' + k.norm(tr.textContent));
          judged++;
          assertEqual(mainOf(cells[1]) - absent + gap, mainOf(cells[3]) - bare, label + ' : la ligne se soustrait à l\'euro près : ' + k.norm(tr.textContent));
        });
        assertTrue(judged >= 2, label + ' : au moins un programme et le Total jugés');
        assertTrue(withAbsent >= 1, label + ' : une ligne avec une OPE absente jugée');
        k.unloadPage();
      };
      await sample('sans écart ni N° OPE manquant', tables())();
      const t = tables();
      t.Projets.push(k.proj(5, 'DELTA', { Ligne_OPE: ['L', 4], c2026_M10_Fonctionnement: 20000 }));
      t.Lignes_OPE.push(k.lg(4, 'OPE-2024-0204', { Montant_attribue: 15000 }));
      t.Import_Financements.push(k.exp(4, 'DELTA', 'OPE-2024-0204', 'InnovationS', { Montant_attribue: 15000 }));
      t.Import_Financements.push(k.exp(5, 'ZETA', '', 'InnovationS', { Montant_attribue: 7000 }));
      await sample('avec un écart et un financement sans N° OPE', t)();
    });

    // Défaut relayé le 23/12/2026 (audit UX) : quand TOUTES les OPE d'un regroupement sont « pas reçu », le Total et le programme affichaient Engagé 0 et Payé 0 : un 0 qui se lit comme une valeur.
    it('un regroupement dont TOUTES les OPE sont « pas reçu » (ni engagé, ni payé, ni installé dans le dernier envoi, ou OPE absente) dit « — » pour l\'engagé et le payé, jamais 0 ; une seule OPE reçue suffit pour que la somme soit un chiffre (programmes et Total)', async function () {
      const k = K(), P = { Programmes: [{ id: 1, Programme: 'FARE' }, { id: 2, Programme: 'ORPH' }, { id: 3, Programme: 'SAT' }, { id: 4, Programme: 'REV' }] };
      const projets = [k.proj(1, 'ALPHA', { Ligne_OPE: ['L', 1], c2026_M10_Fonctionnement: 10000 }), k.proj(2, 'BETA', { Programme: 2, Ligne_OPE: ['L', 2], c2026_M10_Fonctionnement: 8000 }),
        k.proj(3, 'GAMMA', { Programme: 2, Ligne_OPE: ['L', 3], c2026_M10_Fonctionnement: 6000 }), k.proj(4, 'DELTA', { Programme: 3, Ligne_OPE: ['L', 4], c2026_M10_Fonctionnement: 4000 }),
        k.proj(5, 'EPSILON', { Programme: 3, Ligne_OPE: ['L', 5], c2026_M10_Fonctionnement: 3000 }), k.proj(6, 'ZETA', { Programme: 4, Ligne_OPE: ['L', 6], c2026_M10_Fonctionnement: 5000 })];
      const lignes = [k.lg(1, 'OPE-2024-0301', { Montant_attribue: 10000 }), k.lg(2, 'OPE-2024-0302', { Montant_attribue: 8000 }), k.lg(3, 'OPE-2024-0303', { Montant_attribue: 6000 }),
        k.lg(4, 'OPE-2024-0304', { Montant_attribue: 4000 }), k.lg(5, 'OPE-2024-0305', { Montant_attribue: 3000 }), k.lg(6, 'OPE-2024-0306', { Montant_attribue: 5000 })];
      const rows = [k.exp(1, 'ALPHA', 'OPE-2024-0301', 'InnovationS', { Montant_attribue: 10000, Consomme_AE: 5000, Consomme_CP: 2000 }), k.exp(2, 'BETA', 'OPE-2024-0302', 'InnovationS', { Montant_attribue: 8000 }),
        k.exp(4, 'DELTA', 'OPE-2024-0304', 'InnovationS', { Montant_attribue: 4000, Consomme_AE: 1000, Consomme_CP: 500 }), k.exp(5, 'EPSILON', 'OPE-2024-0305', 'InnovationS', { Montant_attribue: 3000 }),
        k.exp(6, 'ZETA', 'OPE-2024-0306', 'InnovationS', { Montant_attribue: 5000, Installe: 5000 })];
      await open(Object.assign({ Projets: projets, Lignes_OPE: lignes, Import_Financements: rows, Import_Journal: [] }, P));
      const model = window.ControlGestionPage.state.model, groups = window.ControlGestionLogic.groupByProgramme(model.units);
      const tbl = k.byId('cg-tbl'), progRow = name => Array.from(tbl.querySelectorAll('tr.cg-prog')).find(tr => tr.getAttribute('data-cg-pg') === name);
      const main = td => { const clone = td.cloneNode(true); clone.querySelectorAll('.cg-unr').forEach(node => node.remove()); return k.norm(clone.textContent); }; // le montant, sans ses notes grises (« dont X sans installé »)
      const dash = td => main(td) === '—';
      const orph = cellsOf(progRow('ORPH'));
      assertTrue(dash(orph[6]) && dash(orph[8]), 'ORPH : une OPE reçue sans rien et une OPE absente : engagé et payé « — » : ' + main(orph[6]) + ' / ' + main(orph[8]));
      assertIncludes(orph[6].querySelector('.cg-none').title, 'Pas reçu'); assertIncludes(orph[6].querySelector('.cg-none').title, 'ces 2 OPE');
      const fare = cellsOf(progRow('FARE'));
      assertEqual(main(fare[6]), '5 000'); assertEqual(main(fare[8]), '2 000');
      const sat = cellsOf(progRow('SAT'));
      assertEqual(main(sat[6]), '1 000', 'SAT : une OPE reçue, une qui ne l\'est pas : la somme des reçues, jamais « — »'); assertEqual(main(sat[8]), '500');
      const rev = cellsOf(progRow('REV'));
      assertEqual(main(rev[6]), '0', 'REV : l\'installé est LU (5 000) : l\'OPE a reçu ses lignes, son 0 engagé est une valeur, pas un « pas reçu »'); assertEqual(main(rev[8]), '0');
      const total = cellsOf(tbl.querySelector('tr.cg-tot'));
      assertEqual(main(total[6]), '6 000'); assertEqual(main(total[8]), '2 500');
      // Général : pour chaque regroupement affiché, « — » exactement quand toutes ses OPE avec ligne sont « pas reçu ».
      let judged = 0;
      Array.from(tbl.querySelectorAll('tr.cg-prog')).concat([tbl.querySelector('tr.cg-tot')]).forEach(tr => {
        const name = tr.getAttribute('data-cg-pg'), totals = name ? (groups.find(group => group.name === name) || {}).totals : model.totals;
        if (!totals || !totals.lineN) return;
        const cells = cellsOf(tr), expected = totals.consoUnreadN === totals.lineN;
        assertEqual(dash(cells[6]), expected, `${name || 'Total'} : engagé « — » seulement si toutes les OPE sont « pas reçu »`);
        assertEqual(dash(cells[8]), expected, `${name || 'Total'} : payé « — » seulement si toutes les OPE sont « pas reçu »`);
        judged += 1;
      });
      assertTrue(judged >= 5, 'les quatre programmes et le Total sont jugés : ' + judged);
      assertTrue(groups.some(group => group.totals.consoUnreadN === group.totals.lineN) && groups.some(group => group.totals.consoUnreadN < group.totals.lineN), 'le jeu couvre les deux cas');
      k.unloadPage();
    });

    it('une année sans colonne dans la fiche projet (2022, 2030) : la fiche dit « — » avec sa raison et le détail dit « la fiche projet n\'a pas de colonne 2022 », pas une erreur de saisie', async function () {
      await open(tables());
      const single = unitOf2('OPE-2024-0202');
      K().click(rowOf(single.id)); // déplie la ligne
      const detail = detailOf(single.id);
      K().click(detail.querySelector('[data-cg-years]'));
      await waitFor(() => !!K().byId('cg-tbl').querySelector(`tr.cg-det[data-cg-detail="${single.id}"] .cg-yr`), 'le détail par année s\'ouvre', 4000);
      const yr = K().byId('cg-tbl').querySelector(`tr.cg-det[data-cg-detail="${single.id}"] .cg-yr`);
      assertIncludes(K().norm(yr.textContent), 'La fiche projet n\'a pas de colonne 2022');
      assertIncludes(K().norm(yr.textContent), 'pas de pendant à comparer');
      const dash = Array.from(yr.querySelectorAll('td.cg-none[title]')).find(td => /colonne 2022/.test(td.title));
      assertTrue(!!dash, 'la cellule « — » de 2022 dit pourquoi au survol');
      K().unloadPage();
    });
  });

  // ---- Recette du fil expert, 2e tour (23/12/2026) : trois écarts + « Signaler » comme Finance V2 (données INVENTÉES, règle d'Antoine du 23/12) ----------------------------------
  describe('Contrôle de gestion — recette du fil expert, 2e tour : tout absent = « — », OPE toute négative masquée, attribué négatif sans contrôle ni taux', function () {
    const NA = () => window.NegativeAmounts;
    const root = () => K().byId('cg-root');
    const cellsOf = tr => Array.from(tr.children);
    const open = async data => {
      const k = K(); k.unloadPage(); await k.loadPage(data, { schema: true });
      await waitFor(() => !!window.ControlGestionPage.state.model && !!k.byId('cg-tbl') && !!k.byId('cg-tbl').querySelector('tr.cg-prog'), 'la page Contrôle est affichée', 6000);
    };
    // Comme la page : la copie de Grist et le split lisent le réglage ; le consommé et le « raw » lisent l'envoi tel qu'il est.
    const negCompute = (projets, lignes, rows, mode) => {
      NA().setMode(mode);
      const kept = NA().apply('lignes', lignes), financeurs = L().financeurSplit(L().exportLines(rows, []));
      const dataset = L().buildDataset({ projets, programmes: PROGRAMMES, lignes: kept, depenses: [], grandsProgrammes: GRANDS, financeurs });
      return G().compute({ dataset, lignes: kept, grands: GRANDS, depenses: [], financeurs, consommes: L().consommeSplit(L().exportLinesRaw(rows, [])), bailleur: {}, negatives: mode });
    };

    it('R4 général : négatifs MASQUÉS, une OPE dont TOUTES les lignes d\'envoi sont négatives et que rien ne tient (aucun budget de fiche) n\'est ni listée ni comptée, d\'aucun côté ; négatifs AFFICHÉS, elle est listée comme toute autre ; une OPE positive, mêlée ou tenue par un budget de fiche reste toujours', function () {
      const before = NA().mode();
      // [nom, lignes d'envoi de OPE-N, budget de fiche (ou null = aucun projet), listée masquée ?, déclaré affiché quand elle l'est (masqué, affiché)]
      const situations = [
        ['une ligne négative, aucun projet (le cas signalé)', [-45000], null, false, [0, -45000]],
        ['deux lignes négatives (deux financeurs)', [-10000, -5000], null, false, [0, -15000]],
        ['trois lignes négatives', [-1, -2, -3], null, false, [0, -6]],
        ['une ligne positive, une négative (mêlée)', [20000, -5000], null, true, [20000, 15000]],
        ['une ligne positive', [12000], null, true, [12000, 12000]],
        ['négative mais tenue par le budget d\'une fiche projet', [-45000], 30000, true, [0, -45000]],
        ['négative, fiche projet à 0', [-45000], 0, false, [0, -45000]]
      ];
      let checked = 0;
      try {
        situations.forEach(([name, amounts, budget, listedMasked, declared]) => {
          ['ecartes', 'inclus'].forEach(mode => {
            const projets = [projet(2, 'OTHER', 9000)].concat(budget === null ? [] : [projet(1, 'ALPHA', budget)]);
            const lignes = [ligne(2, 'OPE-P', 9000), ligne(1, 'OPE-N', amounts.reduce((a, b) => a + b, 0))];
            const rows = [sent('OPE-P', 9000, { id: 90, Projet: 'OTHER' })].concat(amounts.map((amount, i) => sent('OPE-N', amount, { id: 1 + i, Projet: 'ALPHA', Financeur: ['InnovationS', 'MESRI', 'ANR'][i] })));
            const result = negCompute(projets, lignes, rows, mode), unit = unitOf(result, 'OPE-N'), label = `${name} · ${mode}`;
            const shown = mode === 'inclus' || listedMasked;
            assertEqual(!!unit, shown, `${label} : listée ?`);
            // L'OPE positive de contrôle ne bouge jamais : listée, déclaré, un seul total.
            assertEqual(unitOf(result, 'OPE-P').attO, 9000, label);
            if (!shown) {
              assertEqual(result.totals.units, 1, `${label} : « N OPE » ne la compte pas`);
              assertEqual(result.totals.attO, 9000, `${label} : le total ne la compte pas`);
              assertTrue(result.units.every(item => !item.codes.includes('OPE-N')), label);
              assertEqual(Object.values(result.counts).reduce((a, b) => a + b, 0), result.units.reduce((n, item) => n + item.cases.length, 0), `${label} : aucun compteur ne la garde`);
              assertEqual(result.outOfScope.count, 0, `${label} : pas même « masquée par le filtre »`);
            } else {
              assertEqual(unit.attO, mode === 'inclus' ? declared[1] : declared[0], `${label} : déclaré lu selon le réglage`);
              assertEqual(result.totals.units, 2, label);
            }
            checked++;
          });
        });
      } finally { NA().setMode(before); }
      assertEqual(checked, situations.length * 2);
    });

    it('un attribué NÉGATIF (négatifs affichés) ne se compare pas à l\'engagé : jamais « Engagé > attribué » ; un attribué à 0 ou positif que l\'engagé dépasse reste signalé ; la fiche se compare toujours', function () {
      const before = NA().mode();
      // [attribué de l'envoi, engagé de l'envoi, « ae » attendu]
      const situations = [[-45000, 0, false], [-45000, 12000, false], [-1, 5, false], [0, 5000, true], [10000, 12000, true], [10000, 10000, false], [10000, 4000, false]];
      let checked = 0;
      try {
        situations.forEach(([att, ae, expected]) => {
          const rows = [sent('OPE-N', att, { id: 1, Projet: 'ALPHA', Consomme_AE: ae })];
          const result = negCompute([projet(1, 'ALPHA', 30000)], [ligne(1, 'OPE-N', att)], rows, 'inclus'), unit = unitOf(result, 'OPE-N');
          assertEqual(unit.attO, att); assertEqual(unit.ae, ae);
          assertEqual(unit.cases.includes('ae'), expected, `attribué ${att} / engagé ${ae}`);
          assertEqual(result.counts.ae, expected ? 1 : 0, `compteur ${att} / ${ae}`);
          assertTrue(unit.cases.includes('budget') === (att !== 30000), 'la comparaison fiche ↔ UB Invest reste : ' + att);
          checked++;
        });
      } finally { NA().setMode(before); }
      assertEqual(checked, situations.length);
    });

    it('le « Déclaré UB Invest » d\'un regroupement dont TOUTES les OPE sont absentes du dernier envoi dit « — » (jamais un 0 inventé) : programmes et Total ; une seule OPE présente, ou un financement sans N° OPE, suffit pour que ce soit un montant', async function () {
      const k = K();
      const main = td => { const clone = td.cloneNode(true); clone.querySelectorAll('.cg-unr').forEach(node => node.remove()); return k.norm(clone.textContent); };
      const dash = td => main(td) === '—';
      const base = () => ({
        Programmes: [{ id: 1, Programme: 'FARE' }, { id: 2, Programme: 'ORPH' }, { id: 3, Programme: 'SAT' }],
        Projets: [k.proj(1, 'ALPHA', { Ligne_OPE: ['L', 1], c2026_M10_Fonctionnement: 10000 }), k.proj(2, 'ALPHAB', { Ligne_OPE: ['L', 2], c2026_M10_Fonctionnement: 7000 }), k.proj(3, 'BETA', { Programme: 2, Ligne_OPE: ['L', 3], c2026_M10_Fonctionnement: 8000 }),
          k.proj(4, 'GAMMA', { Programme: 2, Ligne_OPE: ['L', 4], c2026_M10_Fonctionnement: 6000 }), k.proj(5, 'DELTA', { Programme: 3, Ligne_OPE: ['L', 5], c2026_M10_Fonctionnement: 4000 })],
        Lignes_OPE: [k.lg(1, 'OPE-2024-0301', { Montant_attribue: 10000 }), k.lg(2, 'OPE-2024-0307', { Montant_attribue: 7000 }), k.lg(3, 'OPE-2024-0302', { Montant_attribue: 8000 }), k.lg(4, 'OPE-2024-0303', { Montant_attribue: 6000 }), k.lg(5, 'OPE-2024-0304', { Montant_attribue: 4000 })],
        Import_Financements: [k.exp(1, 'ALPHA', 'OPE-2024-0301', 'InnovationS', { Montant_attribue: 10000 }), k.exp(5, 'DELTA', 'OPE-2024-0304', 'InnovationS', { Montant_attribue: 4000 })],
        Import_Journal: []
      });
      const judge = async (label, data, expectTotalDash, expectDash) => {
        await open(data);
        const model = window.ControlGestionPage.state.model, groups = G().groupByProgramme(model.units), tbl = k.byId('cg-tbl');
        const rows = Array.from(tbl.querySelectorAll('tr.cg-prog')).concat([tbl.querySelector('tr.cg-tot')]);
        let judged = 0;
        rows.forEach(tr => {
          const name = tr.getAttribute('data-cg-pg'), totals = name ? (groups.find(group => group.name === name) || {}).totals : model.totals;
          if (!totals) return;
          const cells = cellsOf(tr), want = totals.absentN > 0 && totals.declN === 0 && totals.bareN === 0;
          assertEqual(dash(cells[3]), want, `${label} · ${name || 'Total'} : « — » exactement quand rien n'est déclaré (${main(cells[3])})`);
          if (want) { assertIncludes(cells[3].querySelector('.cg-none').title, 'dernier envoi d\'UB Invest'); assertTrue(!!cells[3].querySelector('.cg-unr.is-warn'), label + ' : le nombre « pas dans l\'envoi » reste dit, en orange'); }
          judged++;
        });
        assertEqual(dash(cellsOf(tbl.querySelector('tr.cg-tot'))[3]), expectTotalDash, `${label} : le Total`);
        expectDash.forEach(name => assertTrue(dash(cellsOf(Array.from(tbl.querySelectorAll('tr.cg-prog')).find(tr => tr.getAttribute('data-cg-pg') === name))[3]), `${label} : ${name} dit « — »`));
        assertTrue(judged >= 3, label + ' : programmes et Total jugés : ' + judged);
        k.unloadPage();
      };
      // Une OPE présente par programme (FARE, SAT) ou absente (ORPH : ses deux OPE) : seul ORPH dit « — », le Total garde un montant.
      await judge('mêlé', base(), false, ['ORPH']);
      // Aucune OPE de Grist dans le dernier envoi (qui n'attribue rien à personne d'autre) : tout dit « — », Total compris.
      const none = base(); none.Import_Financements = [k.exp(9, 'ZETA', 'OPE-2024-0399', 'InnovationS', { Montant_attribue: 0 })];
      await judge('tout absent', none, true, ['FARE', 'ORPH', 'SAT']);
      // Une OPE du dernier envoi pas encore dans Grist est déclarée (23/12) : le Total est un montant, les programmes dont tout est absent disent toujours « — ».
      const off = base(); off.Import_Financements = [k.exp(9, 'ZETA', 'OPE-2024-0399', 'InnovationS', { Montant_attribue: 1000 })];
      await judge('une OPE pas encore dans Grist', off, false, ['FARE', 'ORPH', 'SAT']);
      // Un financement sans N° OPE : il est déclaré, donc le Total est un montant ; les programmes sans OPE présente disent toujours « — ».
      const bare = base(); bare.Import_Financements = [k.exp(9, 'ZETA', 'OPE-2024-0399', 'InnovationS', { Montant_attribue: 1000 }), k.exp(10, 'ETA', '', 'InnovationS', { Montant_attribue: 7000 })];
      await judge('un financement sans N° OPE', bare, false, ['FARE', 'ORPH', 'SAT']);
    });

    const negTables = () => {
      const k = K();
      return {
        Programmes: PROGRAMMES, Projets: [k.proj(1, 'ALPHA', { Ligne_OPE: ['L', 1], c2026_M10_Fonctionnement: 10000 })],
        Lignes_OPE: [k.lg(1, 'OPE-2024-0401', { Montant_attribue: 10000 }), k.lg(7, 'OPE-2024-0499', { Montant_attribue: -45000 })],
        Import_Financements: [k.exp(1, 'ALPHA', 'OPE-2024-0401', 'InnovationS', { Montant_attribue: 10000 }), k.exp(7, 'RECETTE', 'OPE-2024-0499', 'InnovationS', { Montant_attribue: -45000, Consomme_AE: 12000 })],
        Import_Journal: []
      };
    };
    it('la page : négatifs MASQUÉS, l\'OPE toute négative n\'a ni ligne, ni ✓, ni « N OPE », ni compteur ; AFFICHÉS, elle est listée, sans « Engagé > attribué » et avec un taux « — » qui dit « attribué négatif » ; masqués de nouveau, elle repart', async function () {
      const mode = NA().mode(), P = window.DashboardPage, CG = window.ControlGestionPage, k = K();
      const has = () => CG.state.model.units.some(unit => unit.codes.includes('OPE-2024-0499'));
      try {
        await open(negTables());
        NA().setMode('ecartes'); P.setNegatifs('ecartes'); CG.onNegativesChanged();
        await waitFor(() => !has(), 'masqués : l\'OPE toute négative n\'est pas dans le modèle', 6000);
        assertFalse(/OPE-2024-0499/.test(k.byId('cg-tbl').textContent), 'aucune ligne, aucune coche pour elle');
        assertEqual(CG.state.model.totals.units, 1, '« N OPE » ne la compte pas'); assertEqual(Object.values(CG.state.model.counts).reduce((a, b) => a + b, 0), 0, 'aucun compteur : elle ne fait aucune anomalie');
        P.setNegatifs('inclus'); CG.onNegativesChanged();
        await waitFor(() => has(), 'affichés : elle est listée comme toute autre', 6000);
        const unit = CG.state.model.units.find(item => item.codes.includes('OPE-2024-0499'));
        assertEqual(unit.attO, -45000); assertEqual(unit.ae, 12000);
        assertFalse(unit.cases.includes('ae'), 'jamais « Engagé > attribué » sur un attribué négatif'); assertEqual(CG.state.model.counts.ae, 0);
        const all = root().querySelector('[data-cg-pgall]'); if (all && /déplier/.test(all.textContent)) k.click(all);
        const rowOf = () => Array.from(k.byId('cg-tbl').querySelectorAll('tr.cg-main')).find(row => row.getAttribute('data-cg-row') === unit.id);
        await waitFor(() => !!rowOf(), 'la ligne de l\'OPE négative est dépliée', 4000);
        const rate = rowOf().querySelector('td.cg-rate');
        assertEqual(k.norm(rate.textContent).replace(/\s/g, ''), '—/—', 'pas de taux : ' + k.norm(rate.textContent));
        assertTrue(!rate.querySelector('.is-over'), 'jamais en dépassement');
        assertEqual(rowOf().querySelectorAll('.cg-over').length, 0, 'aucune cellule orange sans anomalie qui la dise (le payé à 0 n\'est pas « au-dessus » d\'un attribué négatif)');
        assertIncludes(rate.querySelector('.cg-rt').title, 'Attribué négatif');
        P.setNegatifs('ecartes'); CG.onNegativesChanged();
        await waitFor(() => !has(), 'masqués de nouveau : elle repart', 6000);
      } finally { NA().setMode(mode); k.unloadPage(); }
    });

    it('une OPE toute négative que tient un budget de fiche (> 0) : négatifs écartés, elle reste listée mais son côté UB Invest est vide et SILENCIEUX (aucun écart de budget, d\'engagé ni de payé, aucun compteur) ; affichés, elle se compare comme toute autre ; ses fiches se disent à part dans les totaux', function () {
      const before = NA().mode();
      // [attribué de l'envoi, engagé de l'envoi, budget de fiche]
      const situations = [[-45000, 0, 30000], [-45000, 12000, 30000], [-10, 5, 1], [-45000, 12000, 500000]];
      let checked = 0;
      try {
        situations.forEach(([att, ae, budget]) => {
          const projets = [projet(2, 'OTHER', 9000), projet(1, 'ALPHA', budget)], lignes = [ligne(2, 'OPE-P', 9000), ligne(1, 'OPE-N', att)];
          const rows = [sent('OPE-P', 9000, { id: 90, Projet: 'OTHER' }), sent('OPE-N', att, { id: 1, Projet: 'ALPHA', Consomme_AE: ae, Consomme_CP: 3 })];
          const masked = negCompute(projets, lignes, rows, 'ecartes'), unit = unitOf(masked, 'OPE-N'), label = `${att}/${ae}/${budget}`;
          assertTrue(!!unit && unit.negHeld && !unit.hiddenNeg, label + ' : listée, tenue par la fiche');
          assertDeepEqual(unit.cases, [], label + ' : aucune anomalie : ' + unit.cases.join(','));
          assertEqual(Object.values(masked.counts).reduce((a, b) => a + b, 0), 0, label + ' : aucun compteur');
          assertEqual(masked.totals.heldN, 1); assertEqual(masked.totals.heldP, budget, label + ' : ses fiches se disent à part');
          assertEqual(masked.totals.attPBase, 9000, label + ' : le budget comparé ne la compte pas'); assertEqual(masked.totals.attOBase, 9000);
          assertEqual(masked.totals.declN, 1, label + ' : rien de déclaré par elle');
          assertEqual(masked.totals.ae, ae, label + ' : son engagé reste dans le total'); assertEqual(masked.totals.aeRate, 0, label + ' : mais pas dans le taux (son déclaré n\'y est pas) : jamais un dépassement inventé');
          const shown = unitOf(negCompute(projets, lignes, rows, 'inclus'), 'OPE-N');
          assertFalse(shown.negHeld, label + ' : affichée, elle se compare'); assertTrue(shown.cases.includes('budget'), label + ' : la fiche se compare à ' + att);
          checked++;
        });
      } finally { NA().setMode(before); }
      assertEqual(checked, situations.length);
    });

    const heldTables = () => {
      const k = K();
      return {
        Programmes: PROGRAMMES,
        Projets: [k.proj(1, 'ALPHA', { Ligne_OPE: ['L', 1], c2026_M10_Fonctionnement: 10000 }), k.proj(3, 'RECETTE', { Ligne_OPE: ['L', 7], c2026_M10_Fonctionnement: 30000 })],
        Lignes_OPE: [k.lg(1, 'OPE-2024-0401', { Montant_attribue: 10000, Consomme_AE: 3000, totalCPConsomme: 1000 }), k.lg(7, 'OPE-2024-0499', { Montant_attribue: -45000 })],
        Import_Financements: [k.exp(1, 'ALPHA', 'OPE-2024-0401', 'InnovationS', { Montant_attribue: 10000, Consomme_AE: 3000, Consomme_CP: 1000 }), k.exp(7, 'RECETTE', 'OPE-2024-0499', 'InnovationS', { Montant_attribue: -45000, Consomme_AE: 12000, Consomme_CP: 2000 })],
        Import_Journal: []
      };
    };
    it('la page : l\'OPE toute négative tenue par une fiche montre le budget de la fiche et « — » côté UB Invest, sans écart, sans orange, sans ✓, sans bouton qui écrit ; le programme et le Total la disent à part ; affichés, l\'écart de budget revient', async function () {
      const mode = NA().mode(), P = window.DashboardPage, CG = window.ControlGestionPage, k = K();
      const rowOf = () => { const unit = CG.state.model.units.find(item => item.codes.includes('OPE-2024-0499')); return unit && Array.from(k.byId('cg-tbl').querySelectorAll('tr.cg-main')).find(tr => tr.getAttribute('data-cg-row') === unit.id); };
      try {
        await open(heldTables());
        NA().setMode('ecartes'); P.setNegatifs('ecartes'); CG.onNegativesChanged();
        const all = root().querySelector('[data-cg-pgall]'); if (all && /déplier/.test(all.textContent)) k.click(all);
        await waitFor(() => !!rowOf(), 'masqués : la ligne tenue par la fiche est listée', 6000);
        const cells = cellsOf(rowOf());
        assertEqual(k.norm(cells[1].textContent), '30 000', 'le budget de la fiche est dit');
        assertEqual(k.norm(cells[3].textContent), '—', 'côté UB Invest : « — »'); assertEqual(k.norm(cells[2].textContent), '', 'ni écart, ni ✓ dans la colonne du budget');
        assertFalse(!!cells[2].querySelector('.cg-df, .cg-ok, svg'), 'aucune pastille, aucune coche'); assertEqual(rowOf().querySelectorAll('.cg-over, .cg-df:not(.is-mute)').length, 0, 'aucune cellule orange sur la ligne : ' + Array.from(rowOf().querySelectorAll('.cg-over, .cg-df:not(.is-mute)')).map(el => el.outerHTML.slice(0, 160)).join(' | '));
        const unit = CG.state.model.units.find(item => item.codes.includes('OPE-2024-0499'));
        assertDeepEqual(unit.cases, []); assertEqual(CG.state.model.counts.budget + CG.state.model.counts.ae + CG.state.model.counts.ligne, 0);
        const detailNow = () => k.byId('cg-tbl').querySelector(`tr.cg-det[data-cg-detail="${unit.id}"]`);
        if (rowOf().getAttribute('aria-expanded') !== 'true') k.click(rowOf());
        assertEqual(k.byId('cg-tbl').querySelectorAll(`tr.cg-det[data-cg-detail="${unit.id}"] button[data-cg-take-ligne], tr.cg-det[data-cg-detail="${unit.id}"] .cg-act`).length, 0, 'aucun bouton, donc aucun bouton qui écrit');
        const detail = detailNow();
        assertFalse(/Aucun écart/.test(k.norm(detail.textContent)), 'jamais « Aucun écart » : rien n\'a été comparé'); assertIncludes(k.norm(detail.textContent), 'Rien à comparer dans cette vue'); assertFalse(/aucun montant déclaré/i.test(k.norm(detail.textContent) + rowOf().innerHTML), 'jamais « aucun montant déclaré » : UB Invest en déclare un, masqué'); assertIncludes(k.norm(detail.textContent), '30 000');
        assertFalse(!!detail.querySelector('.cg-okline'), 'ni coche verte dans le détail');
        // Le programme et le Total : leurs fiches comptent celle-ci, une note grise le dit, le budget comparé ne la compte pas.
        const head = k.byId('cg-tbl').querySelector('tr.cg-prog'), total = cellsOf(k.byId('cg-tbl').querySelector('tr.cg-tot'));
        assertIncludes(k.norm(cellsOf(head)[1].textContent), '40 000'); assertIncludes(k.norm(cellsOf(head)[1].querySelector('.cg-unr').textContent), 'dont 30 000 hors comparaison');
        assertIncludes(k.norm(total[1].querySelector('.cg-unr').textContent), 'hors comparaison');
        assertFalse(/négatif/i.test(k.norm(k.byId('cg-tbl').textContent)), 'un négatif masqué ne se mentionne jamais');
        // « hors taux » : l'engagé et le payé de l'OPE à ne pas comparer restent dits, mais n'entrent dans aucun taux ; la ligne, le programme et le Total le disent comme « dont X sans installé ».
        const note = td => k.norm((td.querySelector('.cg-unr:last-child') || { textContent: '' }).textContent), noteIn = (td, word) => Array.from(td.querySelectorAll('.cg-unr')).map(el => k.norm(el.textContent)).find(text => text.includes(word)) || '';
        const mine = cellsOf(rowOf());
        assertIncludes(noteIn(mine[6], 'hors taux'), 'hors taux'); assertIncludes(noteIn(mine[8], 'hors taux'), 'hors taux');
        assertEqual(noteIn(cellsOf(head)[6], 'hors taux'), 'dont 12 000 hors taux'); assertEqual(noteIn(cellsOf(head)[8], 'hors taux'), 'dont 2 000 hors taux');
        assertEqual(noteIn(total[6], 'hors taux'), 'dont 12 000 hors taux'); assertEqual(noteIn(total[8], 'hors taux'), 'dont 2 000 hors taux');
        const plain = cellsOf(k.byId('cg-tbl').querySelector('tr.cg-main:not([data-cg-row="' + CG.state.model.units.find(item => item.codes.includes('OPE-2024-0499')).id + '"])'));
        assertEqual(noteIn(plain[6], 'hors taux'), '', 'une OPE comparée n\'a pas de « hors taux »'); void note;
        assertEqual(cellsOf(head)[2].querySelectorAll('.cg-df').length, 0, 'aucun écart orange au programme : 10 000 comparés = 10 000');
        assertEqual(k.norm(cellsOf(head)[9].textContent).replace(/\s/g, ''), '30%/10%', 'le taux du programme ne compte pas l\'engagé d\'une OPE dont le déclaré n\'est pas affiché : 3 000 sur 10 000, jamais 150 %'); assertEqual(cellsOf(head)[9].querySelectorAll('.is-over').length, 0);
        assertIncludes(cellsOf(head)[9].querySelector('.cg-rt').title, 'sans les OPE à ne pas comparer dans cette vue');
        P.setNegatifs('inclus'); CG.onNegativesChanged();
        await waitFor(() => { const u = CG.state.model.units.find(item => item.codes.includes('OPE-2024-0499')); return u && !u.negHeld && u.cases.includes('budget'); }, 'affichés : l\'écart fiche ↔ UB Invest revient', 6000);
      } finally { NA().setMode(mode); k.unloadPage(); }
    });

    // Le détail « par année » d'une OPE dont UB Invest n'a rien à comparer (absente du dernier envoi, ou toute négative masquée et tenue par une fiche) : la ligne UB Invest dit « — » à chaque année et au total, jamais un 0
    // qu'UB Invest n'a pas envoyé (R1, R2), et les années de la fiche ne sont pas orange (recette du fil expert, 23/12/2026). Une OPE comparée garde son orange.
    it('le détail par année : une OPE absente du dernier envoi ou tenue par une fiche (négatif masqué) a « — » côté UB Invest à chaque année et au total, sans année orange ; une OPE comparée garde son écart', async function () {
      const k = K(), P = window.DashboardPage, CG = window.ControlGestionPage, mode = NA().mode();
      const tables = {
        Programmes: PROGRAMMES,
        Projets: [k.proj(1, 'ALPHA', { Ligne_OPE: ['L', 1], c2026_M10_Fonctionnement: 10000 }), k.proj(2, 'GONE', { Ligne_OPE: ['L', 2], c2026_M10_Fonctionnement: 80000 }), k.proj(3, 'RECETTE', { Ligne_OPE: ['L', 3], c2026_M10_Fonctionnement: 30000 })],
        Lignes_OPE: [k.lg(1, 'OPE-2024-0601', { Montant_attribue: 10000, Attribue_2026: 10000 }), k.lg(2, 'OPE-2024-0602', { Montant_attribue: 80000, Attribue_2026: 80000 }), k.lg(3, 'OPE-2024-0603', { Montant_attribue: 20000, Attribue_2026: 20000 })],
        Import_Financements: [k.exp(1, 'ALPHA', 'OPE-2024-0601', 'InnovationS', { Montant_attribue: 10000, Attribue_2026: 6000, Attribue_2027: 4000 }), k.exp(3, 'RECETTE', 'OPE-2024-0603', 'InnovationS', { Montant_attribue: -45000, Attribue_2026: -45000 })],
        Import_Journal: []
      };
      const unitOfCode = code => CG.state.model.units.find(item => item.codes.includes(code));
      const yearsOf = async code => {
        const unit = unitOfCode(code), main = Array.from(k.byId('cg-tbl').querySelectorAll('tr.cg-main')).find(tr => tr.getAttribute('data-cg-row') === unit.id);
        if (main.getAttribute('aria-expanded') !== 'true') k.click(main);
        const detail = () => k.byId('cg-tbl').querySelector(`tr.cg-det[data-cg-detail="${unit.id}"]`);
        if (!detail().querySelector('.cg-yr')) k.click(detail().querySelector('[data-cg-years]'));
        await waitFor(() => !!detail().querySelector('.cg-yr table'), 'le détail par année de ' + code + ' s\'ouvre', 4000);
        const rows = Array.from(detail().querySelectorAll('.cg-yr tbody tr'));
        return { fiche: rows.find(tr => /Fiche projet/.test(tr.textContent)), ub: rows.find(tr => /UB Invest/.test(tr.textContent)) };
      };
      try {
        await open(tables);
        NA().setMode('ecartes'); P.setNegatifs('ecartes'); CG.onNegativesChanged();
        const all = root().querySelector('[data-cg-pgall]'); if (all && /déplier/.test(all.textContent)) k.click(all);
        await waitFor(() => !!unitOfCode('OPE-2024-0602') && !!unitOfCode('OPE-2024-0603') && !!unitOfCode('OPE-2024-0601'), 'les trois OPE sont listées', 6000);
        assertTrue(unitOfCode('OPE-2024-0602').absent && unitOfCode('OPE-2024-0603').negHeld, 'le jeu couvre une OPE absente et une OPE tenue par une fiche');
        for (const [code, why] of [['OPE-2024-0602', 'Pas dans le dernier envoi'], ['OPE-2024-0603', 'Rien à comparer']]) {
          const { fiche, ub } = await yearsOf(code);
          const cells = Array.from(ub.children).slice(1);
          assertTrue(cells.length >= 3 && cells.every(td => k.norm(td.textContent) === '—'), code + ' : UB Invest dit « — » à chaque année, au « Reste » et au total : ' + k.norm(ub.textContent));
          assertIncludes(cells[0].title, why);
          assertEqual(fiche.querySelectorAll('.is-diff').length, 0, code + ' : aucune année de la fiche en orange');
          assertTrue(/80 000|30 000/.test(k.norm(fiche.textContent)), code + ' : la fiche garde ses montants');
        }
        // Une OPE comparée : le 0 de 2027 côté fiche contre 4 000 chez UB Invest reste orange, et UB Invest dit ses montants.
        const plain = await yearsOf('OPE-2024-0601');
        assertTrue(plain.fiche.querySelectorAll('.is-diff').length >= 1, 'une OPE comparée garde l\'orange de son écart par année');
        assertIncludes(k.norm(plain.ub.textContent), '6 000');
        // Négatifs affichés : l'OPE tenue se compare comme toute autre (UB Invest dit son montant).
        P.setNegatifs('inclus'); CG.onNegativesChanged();
        await waitFor(() => { const u = unitOfCode('OPE-2024-0603'); return u && !u.negHeld; }, 'affichés : plus de silence', 6000);
        const shown = await yearsOf('OPE-2024-0603');
        assertTrue(/45 000/.test(k.norm(shown.ub.textContent)), 'négatifs affichés : UB Invest dit son montant');
      } finally { NA().setMode(mode); k.unloadPage(); }
    });

    const instTables = (onlyAbsent) => {
      const k = K(), read = onlyAbsent ? { Installe: 40000 } : {}, read2 = onlyAbsent ? { Installe: 5000 } : {};
      return {
        Programmes: PROGRAMMES,
        Projets: [k.proj(1, 'ALPHA', { Ligne_OPE: ['L', 1], c2026_M10_Fonctionnement: 40000 }), k.proj(2, 'GAMMA', { Ligne_OPE: ['L', 2], c2026_M10_Fonctionnement: 5000 }), k.proj(3, 'GONE', { Ligne_OPE: ['L', 3], c2026_M10_Fonctionnement: 80000 }), k.proj(4, 'GONE2', { Ligne_OPE: ['L', 4], c2026_M10_Fonctionnement: 20000 })],
        Lignes_OPE: [k.lg(1, 'OPE-2024-0201', { Montant_attribue: 40000 }), k.lg(2, 'OPE-2024-0202', { Montant_attribue: 5000 }), k.lg(3, 'OPE-2024-0203', { Montant_attribue: 80000 }), k.lg(4, 'OPE-2024-0204', { Montant_attribue: 20000 })],
        Import_Financements: [k.exp(1, 'ALPHA', 'OPE-2024-0201', 'InnovationS', Object.assign({ Montant_attribue: 40000 }, read)), k.exp(3, 'GAMMA', 'OPE-2024-0202', 'InnovationS', Object.assign({ Montant_attribue: 5000 }, read2))],
        Import_Journal: []
      };
    };
    it('le bandeau « Installé pas reçu » : quand la SEULE cause est un numéro (OPE absentes du dernier envoi), il propose « Signaler » (jamais « Ouvrir l\'import ») et le message cite toutes les OPE absentes ; quand d\'autres causes s\'y mêlent, les deux boutons y sont', async function () {
      const k = K(), real = window.CoreCopy.copyText, copied = [], box = () => document.getElementById('sg-mail');
      window.CoreCopy.copyText = value => { copied.push(value); return Promise.resolve(true); };
      try {
        await open(instTables(true));
        const bar = () => k.byId('cg-instwhy');
        assertIncludes(k.norm(bar().textContent), 'pas dans le dernier envoi d\'UB Invest');
        assertFalse(!!bar().querySelector('[data-cg-hidimp]'), 'aucun « Ouvrir l\'import » : l\'import ne règle pas un numéro');
        const button = bar().querySelector('button[data-cg-signal="absente"]');
        assertTrue(!!button && k.norm(button.textContent) === 'Signaler', 'un bouton « Signaler »');
        assertTrue(k.norm(button.textContent).split(' ').length <= 3, 'bouton ≤ 3 mots');
        k.click(button);
        await waitFor(() => !!box(), 'la fenêtre s\'ouvre', 4000);
        assertIncludes(k.norm(box().querySelector('#sg-mail-m').textContent), 'OPE-2024-0203 et OPE-2024-0204'); assertIncludes(k.norm(box().querySelector('#sg-mail-m').textContent), 'ne sont pas dans le dernier envoi');
        k.click(box().querySelector('[data-sg-copy]'));
        await waitFor(() => !box() && /✓ Message copié pour OPE-2024-0203, OPE-2024-0204 \(à la DR\)/.test(k.norm(root().querySelector('#cg-notice').textContent)), 'copié, dit en une phrase', 4000);
        assertEqual(copied.length, 1); assertIncludes(copied[0], 'OPE-2024-0204');
        // Les causes se mêlent : l'envoi ne porte pas encore le « Montant total » pour l'autre OPE.
        await open(instTables(false));
        assertTrue(!!bar().querySelector('[data-cg-hidimp]') && !!bar().querySelector('button[data-cg-signal="absente"]'), 'deux causes, deux boutons');
        // Aucune OPE absente : seulement l'import.
        const noneAbsent = instTables(false); noneAbsent.Lignes_OPE = noneAbsent.Lignes_OPE.slice(0, 2); noneAbsent.Projets = noneAbsent.Projets.slice(0, 2);
        await open(noneAbsent);
        assertTrue(!!bar().querySelector('[data-cg-hidimp]') && !bar().querySelector('[data-cg-signal]'), 'rien à signaler : l\'import seul');
      } finally { window.CoreCopy.copyText = real; const left = box(); if (left) left.remove(); k.unloadPage(); }
    });
  });
})();
