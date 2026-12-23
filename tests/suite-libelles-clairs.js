/**
 * Non-regression suite : libellés clairs du Contrôle de gestion et de l'Import — 08/12/2026.
 *
 * Antoine : « dire « garder grist : [acronyme] » ou « prendre l'import [acronyme] », c'est encore et encore et encore le même retour, ce n'est pas clair pour l'utilisateur ;
 * le contrôle de gestion c'est long et chiant, l'idée c'est que tout soit clair, et franchement c'est toujours pas le cas partout. »
 *
 * Règles générales (dictionnaire js/core/labels.js, docs/ui-guidelines.md §12), vérifiées sur le widget réel (jeu commun, tous les projets dépliés), pas sur un seul cas :
 *   1. un bouton qui choisit un côté dit d'où vient la valeur : « Garder Grist : X » ou « Prendre UB Invest : Y » (jamais « Garder « X » », « l'export », « l'import ») ;
 *   2. aucune pastille ambiguë : ni « Choix à faire » seul, ni « À la main », ni « Automatique », ni « Posé au brouillon » ;
 *   3. chaque écart dit ce qui diffère ET de quel côté (« … dans Grist, … dans UB Invest ») ;
 *   4. un correctif a toujours un bouton qui agit (les seuls écarts sans bouton sont listés ici, avec leur propriétaire) ;
 *   5. « l'export » n'est jamais le nom d'un côté dans les écrans de contrôle et d'import (balayage du code).
 */
(function () {
  'use strict';

  const K = () => window.__cgKit;
  const LB = () => window.CoreLabels;
  const norm = text => String(text == null ? '' : text).replace(/\s+/g, ' ').trim();

  describe('Libellés clairs — le dictionnaire (CoreLabels)', function () {
    it('les deux gestes disent leur côté et la valeur : « Garder Grist : X », « Prendre UB Invest : Y »', function () {
      assertEqual(LB().keepGrist('Farm Labs'), 'Garder Grist : Farm Labs');
      assertEqual(LB().takeUb('Farm Lab'), 'Prendre UB Invest : Farm Lab');
      assertEqual(LB().keepGristFor(3), 'Garder Grist pour 3 projets');
      assertEqual(LB().takeUbFor(1), 'Prendre UB Invest pour 1 projet');
      assertEqual(LB().sideOf('Garder Grist : A'), 'grist');
      assertEqual(LB().sideOf('Prendre UB Invest : B'), 'ub');
      assertEqual(LB().sideOf('Garder « A »'), '', 'l\'ancien libellé ne dit pas son côté');
    });

    it('une valeur longue est coupée avec « … » et la valeur entière reste dite ailleurs (infobulle)', function () {
      const long = 'A'.repeat(80);
      const label = LB().keepGrist(long);
      assertTrue(label.length < 'Garder Grist : '.length + 46, label.length + ' signes : ' + label);
      assertTrue(label.endsWith('…'), 'coupé avec « … »');
      assertEqual(LB().keepGrist(long, 10), 'Garder Grist : AAAAAAAAA…', 'la limite se règle');
    });

    it('la phrase d\'écart dit ce qui diffère et de quel côté', function () {
      assertEqual(LB().differs('Acronyme', 'Farm Labs', 'Farm Lab'), 'Acronyme différent : « Farm Labs » dans Grist, « Farm Lab » dans UB Invest.');
    });

    it('un écart de montant se dit en mots, de quel côté, jamais par un signe seul (E5, Antoine 23/12/2026)', function () {
      assertEqual(LB().ubGap(5000, '5 000 €', 'les projets'), 'UB Invest : 5 000 € de plus que les projets.');
      assertEqual(LB().ubGap(-5000, '5 000 €', 'les projets'), 'UB Invest : 5 000 € de moins que les projets.');
      [1, -1, 1234.5].forEach(diff => { const text = LB().ubGap(diff, '10 €', 'Grist'); assertFalse(/[+−]/.test(text), text); assertDeepEqual(LB().lint(text, 'any'), [], text); });
    });

    it('chaque formule ambiguë est repérée, et les libellés du dictionnaire passent', function () {
      const bad = [
        ['Choix à faire', 'button'], ['À la main', 'button'], ['à la main', 'any'], ['Automatique', 'button'], ['Garder « Farm Labs »', 'button'],
        ['Prendre l\'import : Farm Lab', 'button'], ['Prendre l\'export : Farm Lab', 'button'], ['Dans l\'export UB Invest : Farm Lab', 'any']
      ];
      bad.forEach(([text, kind]) => assertTrue(LB().lint(text, kind).length > 0, `« ${text} » doit être repéré`));
      const good = [LB().keepGrist('A'), LB().takeUb('B'), LB().verbs.create('C'), LB().verbs.confirm('D'), LB().verbs.same('D'), LB().verbs.pick('E'), LB().verbs.apply('F'), LB().differs('Titre complet', 'a', 'b'), 'Relier OPE-X à ce projet'];
      good.forEach(text => assertDeepEqual(LB().lint(text, 'button'), [], `« ${text} » est un libellé clair`));
    });
  });

  describe('Libellés clairs — le Contrôle de gestion (vue Structure, jeu commun, tout déplié)', function () {
    // Les seuls écarts qui n'ont pas encore de bouton : le fil « Alertes et dashboard financiers » les pose (projet sans N° OPE, programme dans une formule, montant) ; chacun est dit ici.
    const WITHOUT_BUTTON = []; // plus aucune exception : « manual » et « montant » ont leurs boutons depuis le 08/12 (chaque correctif agit)
    const nodesOf = model => model.programmes.flatMap(group => group.projects);

    const openAll = async name => {
      await K().loadPage(name === 'stress' ? K().stressTables() : undefined);
      K().toStructureOpen();
      K().srows().forEach(key => { const row = K().byId('cg-stbl').querySelector(`[data-cg-srow="${key}"]`); if (row && row.getAttribute('aria-expanded') !== 'true') K().click(row); });
    };

    ['stress', 'defaut'].forEach(name => it(`jeu « ${name} » : chaque bouton qui choisit un côté commence par « Garder Grist » ou « Prendre UB Invest »`, async function () {
      await openAll(name);
      const buttons = Array.from(K().byId('cg-stbl').querySelectorAll('[data-cg-fix]'));
      assertTrue(buttons.length >= 5, 'garde-fou : la page montre des correctifs (' + buttons.length + ')');
      const offenders = [];
      let sides = 0;
      buttons.forEach(button => {
        const text = norm(button.textContent), side = button.getAttribute('data-cg-side') || '';
        if (side === 'grist') { sides += 1; if (!/^Garder Grist\b/.test(text)) offenders.push(`côté Grist : « ${text} »`); }
        else if (side === 'ub') { sides += 1; if (!/^Prendre UB Invest\b/.test(text)) offenders.push(`côté UB Invest : « ${text} »`); }
        else if (/^(Garder|Prendre)\b/.test(text)) offenders.push(`dit Garder / Prendre sans côté : « ${text} »`);
        LB().lint(text, 'button').forEach(why => offenders.push(`« ${text} » : ${why}`));
      });
      assertTrue(sides >= 2, 'garde-fou : des boutons qui choisissent un côté sont à l\'écran (' + sides + ')');
      assertDeepEqual(offenders, [], 'boutons ambigus');
      K().unloadPage();
    }));

    ['stress', 'defaut'].forEach(name => it(`jeu « ${name} » : aucune pastille ni phrase ambiguë à l'écran (« Choix à faire », « À la main », « Automatique », « Posé au brouillon », « l'export »)`, async function () {
      await openAll(name);
      const text = norm(K().byId('cg-root').textContent);
      const found = [/Choix à faire/, /À la main/, /(^|[^\p{L}])Automatique([^\p{L}]|$)/u, /Posé au brouillon/, /\b[ld]['’]export\b/i, /Prendre l['’]import/i].filter(re => re.test(text)).map(String);
      assertDeepEqual(found, [], 'formules ambiguës à l\'écran');
      const pills = Array.from(K().byId('cg-root').querySelectorAll('.cg-pill, .cg-fdone, .cg-flabel')).map(el => norm(el.textContent)).filter(Boolean);
      pills.forEach(pill => assertDeepEqual(LB().lint(pill, 'button'), [], `pastille « ${pill} »`));
      K().unloadPage();
    }));

    ['stress', 'defaut'].forEach(name => it(`jeu « ${name} » : chaque écart de côté dit les deux valeurs et leur côté (« dans Grist » / « dans UB Invest »), chaque correctif a son bouton`, async function () {
      await openAll(name);
      const rows = Array.from(K().byId('cg-stbl').querySelectorAll('.cg-gap'));
      assertTrue(rows.length >= 5, 'garde-fou : des écarts sont affichés (' + rows.length + ')');
      const noSide = [], noButton = [];
      rows.forEach(row => {
        const sentence = norm(row.querySelector('.cg-gt').textContent), cell = row.querySelector('.cg-gf');
        if (/(Acronyme|Titre complet|Programme) différent/.test(sentence) && !(/dans Grist/.test(sentence) && /dans UB Invest/.test(sentence))) noSide.push(sentence);
        if (!cell || !cell.querySelector('button, .cg-fdone')) noButton.push(sentence);
      });
      assertDeepEqual(noSide, [], 'écart sans côté');
      // Les écarts sans bouton sont ceux que l'autre fil pose ; la liste ne grandit pas en silence.
      const expected = rows.filter(row => !row.querySelector('.cg-gf button, .cg-gf .cg-fdone')).length;
      assertEqual(noButton.length, expected);
      K().unloadPage();
    }));

    ['stress', 'defaut'].forEach(name => it(`jeu « ${name} » (modèle) : tout correctif a un bouton qui agit, un bouton qui écrit la valeur d'UB Invest le dit `, async function () {
      await K().loadPage(name === 'stress' ? K().stressTables() : undefined);
      K().toStructure();
      const model = window.ControlGestionPage.state.structure && window.ControlGestionPage.state.structure.model;
      assertTrue(!!model && nodesOf(model).length >= 4, 'garde-fou : le modèle de la vue Structure est calculé (' + (model && nodesOf(model).length) + ' dossiers)');
      const lacking = [];
      nodesOf(model).forEach(node => node.fixes.forEach(fix => {
        const hasButton = fix.acts.length > 0 || !!fix.done || !!fix.btn;
        if (!hasButton && !WITHOUT_BUTTON.includes(fix.tone)) lacking.push(`${node.name} · ${fix.gap} : ${fix.label}`);
        fix.acts.forEach(act => { if (/UB Invest/.test(act.label) && !act.side && !/^Ouvrir\b/.test(act.label)) lacking.push(`${node.name} : « ${act.label} » parle d'UB Invest sans dire s'il prend ou garde une valeur (side manquant)`); if (act.act === 'write' && (act.side !== 'ub' || !/^Prendre UB Invest : /.test(act.label))) lacking.push(`${node.name} : le bouton qui écrit à « Écrire » dit « Prendre UB Invest : valeur » (« ${act.label} »)`); if (act.side === 'grist' && !/^Garder Grist\b/.test(act.label)) lacking.push(`${node.name} : « ${act.label} » devrait commencer par « Garder Grist »`); if (act.side === 'ub' && !/^Prendre UB Invest\b/.test(act.label)) lacking.push(`${node.name} : « ${act.label} » devrait commencer par « Prendre UB Invest »`); });
      }));
      assertDeepEqual(lacking, [], 'correctifs sans bouton ou mal libellés');
      K().unloadPage();
    }));

    it('un correctif posé au brouillon se dit « ✓ … » avec « Écrire maintenant » ou « À régler d\'abord » : jamais « Posé au brouillon » (le geste choisi reste lisible)', async function () {
      await openAll('defaut');
      const choice = Array.from(K().byId('cg-stbl').querySelectorAll('[data-cg-fix]')).find(item => /Retient ce choix/.test(item.getAttribute('title') || ''));
      assertTrue(!!choice, 'garde-fou : un correctif qui se pose au brouillon est à l\'écran');
      const row = choice.closest('.cg-gap'), sentence = norm(row.querySelector('.cg-gt').textContent);
      K().click(choice);
      await waitFor(() => !!K().byId('cg-stbl').querySelector('.cg-fdone'), 'le correctif posé dit ce qui sera fait');
      const done = norm(K().byId('cg-stbl').querySelector('.cg-fdone').textContent);
      assertTrue(/^✓ /.test(done), 'un ✓ suivi de ce qui sera fait : « ' + done + ' » (écart : ' + sentence + ')');
      assertFalse(/Posé au brouillon|Choix à faire/.test(norm(K().byId('cg-stbl').textContent)), 'aucune pastille ambiguë');
      K().unloadPage();
    });
  });

  describe('Libellés clairs — balayage du code de TOUS les écrans', function () {
    // 17/12/2026 (audit M/F3 : « l'export » restait dans 11 textes du Dashboard, hors de la liste de fichiers d'avant) : la liste n'est plus tenue à la main, ce sont TOUS les scripts de index.html.
    // `labels.js` dit les formules interdites (c'est lui qui les écrit) : seul fichier écarté.
    const SKIPPED = ['js/core/labels.js'];
    async function sourceFiles() {
      const html = await (await fetch('../index.html', { cache: 'no-store' })).text();
      return (html.match(/src="js\/[^"]+"/g) || []).map(src => src.slice(5, -1)).filter(name => !SKIPPED.includes(name));
    }
    // Hors commentaires : une ligne qui commence par // ou *, et la fin de ligne après « // » précédé d'un blanc.
    const codeLines = source => source.split('\n').map((line, i) => ({ n: i + 1, text: line })).filter(item => { const t = item.text.trim(); return t && !t.startsWith('//') && !t.startsWith('*') && !t.startsWith('/*'); })
      .map(item => ({ n: item.n, text: item.text.replace(/\s\/\/\s.*$/, '') }));
    const RULES = [
      [/\b[ld]\\?['’]export\b/i, '« l\'export » n\'est pas un côté : « UB Invest »'],
      [/Prendre l\\?['’]import\b/i, '« Prendre l\'import » : « Prendre UB Invest »'],
      [/['"`]Garder « /, 'un bouton « Garder « X » » ne dit pas son côté : « Garder Grist : X »'],
      [/['"`>]Choix à faire['"`<]/, '« Choix à faire » n\'est pas une pastille : un bouton par choix'],
      [/['"`>]À la main['"`<]/, '« À la main » est une impasse : un bouton qui agit'],
      [/>export : |\(export \/ /, '« export » seul n\'est pas un côté : « UB Invest : valeur »'],
      [/act: 'write'(?!.*side: 'ub')/, 'un bouton qui écrit la valeur d\'UB Invest à « Écrire » dit son côté : side \'ub\' et « Prendre UB Invest : valeur »']
    ];
    it('aucune chaîne affichée ne dit « l\'export » comme un côté, « Prendre l\'import », « Garder « X » », « Choix à faire » ni « À la main »', async function () {
      const offenders = [], names = await sourceFiles();
      assertTrue(names.length > 40, 'les scripts de index.html sont tous balayés (pas seulement les écrans de contrôle) : ' + names.length);
      for (const file of names) {
        let source = '';
        try { const response = await fetch(`../${file}`, { cache: 'no-store' }); if (!response.ok) continue; source = await response.text(); } catch (err) { continue; }
        codeLines(source).forEach(({ n, text }) => RULES.forEach(([re, why]) => { if (re.test(text)) offenders.push(`${file}:${n} ${why} — ${text.trim().slice(0, 110)}`); }));
      }
      assertDeepEqual(offenders, [], 'chaînes ambiguës dans le code');
    });

    // E5 (Antoine, 23/12/2026 : « « Attribué » partout ») : le montant donné par UB Invest ne se dit plus « déclaré », sur aucun écran.
    it('aucune chaîne affichée ne dit « Déclaré » pour le montant d\'UB Invest : le mot est « Attribué », sur tous les écrans', async function () {
      const word = /[Dd]éclarée?s?(?![a-zà-ÿ])/, offenders = [];
      for (const file of await sourceFiles()) {
        let source = '';
        try { const response = await fetch(`../${file}`, { cache: 'no-store' }); if (!response.ok) continue; source = await response.text(); } catch (err) { continue; }
        codeLines(source).forEach(({ n, text }) => { if (word.test(text)) offenders.push(`${file}:${n} ${text.trim().slice(0, 120)}`); });
      }
      assertDeepEqual(offenders, [], '« déclaré » encore affiché (écrire « attribué »)');
      assertTrue(['Déclaré UB Invest', 'le montant déclaré', 'OPE déclarées'].every(text => word.test(text)) && !word.test('index.html déclare une politique') && !word.test('Attribué UB Invest'), 'la règle repère le mot et lui seul');
    });

    // 17/12/2026 (audit F7 : 18 lectures « acronyme sinon titre » écrites à la main, hors de `CoreUtils.projectName`) : le nom d'un projet affiché se lit à UN seul endroit (acronyme, sinon titre,
    // sinon le repli donné). Une lecture à la main change de règle sans qu'on le voie (espaces, valeur vide). Une lecture « titre d'abord » (le titre complet) n'est pas un nom : elle reste libre.
    const HAND_NAME = /\bAcronyme\b[)\s]*\|\|[^;{}|,]{0,30}?\bProjet\b/;
    it('le nom d\'un projet affiché passe par CoreUtils.projectName : aucune lecture « Acronyme sinon Projet » écrite à la main', async function () {
      const offenders = [];
      for (const file of (await sourceFiles()).filter(name => name !== 'js/core/utils.js')) {
        let source = '';
        try { const response = await fetch(`../${file}`, { cache: 'no-store' }); if (!response.ok) continue; source = await response.text(); } catch (err) { continue; }
        codeLines(source).forEach(({ n, text }) => { if (HAND_NAME.test(text)) offenders.push(`${file}:${n} ${text.trim().slice(0, 120)}`); });
      }
      assertDeepEqual(offenders, [], 'lectures du nom de projet écrites à la main (utiliser CoreUtils.projectName(projet, repli))');
    });

    it('garde-fou de la règle du nom de projet : une lecture à la main est repérée, CoreUtils.projectName et un titre complet ne le sont pas', function () {
      const probe = ['const a = row.Acronyme || row.Projet;', 'const b = text(row.Acronyme) || text(row.Projet) || `#${row.id}`;', 'const c = CoreUtils.projectName(row, `#${row.id}`);', 'const d = model.Projet || model.Acronyme;', 'const e = structure.Acronyme || structure.Nom_Complet;', 'const f = text(row && row.Acronyme) || text(row && row.Projet);', 'return !q || n(text(p.Acronyme)).includes(q) || n(text(p.Projet)).includes(q);', 'setCrumb({ Acronyme: (data.Acronyme || [])[at], Projet: (data.Projet || [])[at] });'];
      const hits = probe.filter(line => HAND_NAME.test(line));
      assertDeepEqual(hits, [probe[0], probe[1], probe[5]], 'seules les trois lectures à la main sont repérées (pas une recherche sur les deux colonnes, pas un objet reconstruit)');
    });

    it('garde-fou du balayage : une ligne fautive est bien repérée, un commentaire ne l\'est pas', function () {
      const probe = ['  const a = \'Prendre l\\\'export : X\';', '  // Prendre l\'export : dans un commentaire', '  const b = label + " // l\'export dans un commentaire de fin"; // fin'];
      const hits = codeLines(probe.join('\n')).filter(({ text }) => RULES.some(([re]) => re.test(text)));
      assertEqual(hits.length, 1, 'une seule ligne de code est fautive : ' + hits.map(item => item.text).join(' | '));
    });
  });
})();
