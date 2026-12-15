/**
 * Non-regression suite : menu « Colonnes » du tableau d'import (colonnes facultatives pour chaque élément importé) — 01/12/2026.
 *
 * Antoine : « le tableau d'import doit proposer une colonne pour chaque élément importé, pour la transparence et la clarté » ; choix : « Colonnes au choix (menu « Colonnes »)».
 *
 *  - rien n'est ajouté d'office : le tableau est celui d'avant, un bouton « Colonnes » dans la barre (pas de nouvelle ligne) ;
 *  - cinq colonnes au choix, posées à droite de « Lignes OPE · structure » : description UB Invest, commentaire UB Invest, commentaire ligne OPE (ce qui sera écrit),
 *    bailleur, montants ; le nombre de projets qui ont une valeur est dans le menu ;
 *  - le choix est retenu dans le navigateur ; deux lignes au plus par case, un clic la déplie en entier (et un second la replie) ;
 *  - une barre bleue à gauche dit que la valeur sera écrite dans Grist ; l'infobulle dit où en est la valeur.
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const P = () => window.ImportHistoriquePage;
  const byId = id => document.getElementById(id);
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  const KEY = 'suiviProjetInnovationS:importColonnes';

  const columnar = (rows, columns) => {
    const out = { id: rows.map(row => row.id) };
    columns.forEach(col => { out[col] = rows.map(row => (row[col] === undefined ? null : row[col])); });
    return out;
  };
  const toTable = rows => columnar(rows, Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(key => key !== 'id'))));
  const line = (ope, financeur, extra = {}, project = 'Projet Alpha') => Object.assign({
    Programme: 'FARE', Projet: project, Financeur: financeur, Financeurs_du_projet: 'InnovationS', N_OPE: ope, Ligne_budgetaire: 'CRB / SO', Date_debut: UTC(2024, 1, 1),
    Date_fin: UTC(2027, 12, 31), Structure: 'LAB1', Montant_attribue: 1000, Consomme_AE: 400, Disponible_AE: 600
  }, extra);
  const JOURNAL = () => [
    line('OPE-1', 'InnovationS', { Description_du_projet: 'Décrit le projet Alpha.', Commentaire_financement: 'Solde à verser.' }),
    line('OPE-2', 'IDEX', { Commentaire_financement: 'Second texte.', Montant_attribue: 2500 }),
    line('OPE-9', 'InnovationS', {}, 'Observatoire marin')
  ].map((row, i) => Object.assign({ id: i + 1 }, row));
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }];
  const STRUCTURES = [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire fictif' }];
  const PROJETS = [{ id: 10, Acronyme: 'ALPHA', Projet: 'Projet Alpha', Programme: 1, Ligne_OPE: ['L', 1, 2], Date_debut_Projet: UTC(2023, 6, 1), Date_de_fin_Projet: UTC(2027, 12, 31), Commentaire_ligne_OPE: 'Vu avec la DR.' }];
  // OPE-1 porte une fin d'OPE (30/06/2027) qui diffère de celle d'UB Invest (31/12/2027) : elle donne la note des dates ; le début (instance) n'est plus un écart (07/12/2026).
  const LIGNES = [{ id: 1, N_OPE: 'OPE-1', installe_chez: 1, Date_fin_OPE: UTC(2027, 6, 30) }, { id: 2, N_OPE: 'OPE-2', installe_chez: 1 }];

  async function setup(options = {}) {
    window.__mockSetTable('Import_Financements', toTable(options.journal || JOURNAL()));
    window.__mockSetTable('Projets', toTable(PROJETS));
    window.__mockSetTable('Lignes_OPE', toTable(LIGNES));
    window.__mockSetTable('Programmes', toTable(PROGRAMMES));
    window.__mockSetTable('Structures', toTable(STRUCTURES));
    try { localStorage.removeItem(KEY); } catch (err) { /* sans copie locale */ }
    if (options.stored) { try { localStorage.setItem(KEY, options.stored); } catch (err) { /* sans copie locale */ } }
    P().resetState({ keepColumns: !!options.stored });
    await P().open();
    const all = document.querySelector('[data-ih-filter="all"]'); if (all) all.click(); // aucun écart à régler : les projets sont dans « Tous »
  }
  const heads = () => Array.from(document.querySelectorAll('.ih-t th')).map(th => th.textContent.trim());
  const menuBtn = () => byId('ih-cols-btn');
  const pick = id => click(document.querySelector(`[data-ih-col="${id}"]`));
  const rowOf = name => Array.from(document.querySelectorAll('.ih-tr')).find(tr => tr.textContent.includes(name));
  const xc = (name, col) => { const tr = rowOf(name); return tr ? tr.querySelector(`td.ih-xc-${col}`) : null; };
  const BASE = ['Statut', 'Titre complet', 'Acronyme', 'Programme', 'Début (instance)', 'Fin OPE', 'Statut du projet', 'Attribué', 'Lignes OPE · structure'];

  describe('Import — menu « Colonnes » : colonnes facultatives pour chaque élément importé', function () {
    it('rien n\'est ajouté d\'office : le tableau est celui d\'avant, avec un bouton « Colonnes » dans la barre (pas de nouvelle ligne) et un menu fermé', async function () {
      await setup();
      assertDeepEqual(heads(), BASE);
      assertTrue(!!menuBtn() && !!menuBtn().closest('.ih-bar'), 'le bouton est dans la barre de filtres');
      assertEqual(menuBtn().textContent.trim(), 'Colonnes');
      assertTrue(byId('ih-cols-menu').hidden, 'menu fermé au départ');
      assertFalse(document.querySelector('table.ih-t').classList.contains('has-extra'));
      assertEqual(document.querySelectorAll('td.ih-xc').length, 0);
    });

    it('le menu liste les neuf colonnes avec le nombre de projets qui ont une valeur ; il s\'ouvre au clic, Échap ou un clic ailleurs le ferme', async function () {
      await setup();
      click(menuBtn());
      assertFalse(byId('ih-cols-menu').hidden); assertEqual(menuBtn().getAttribute('aria-expanded'), 'true');
      const items = Array.from(document.querySelectorAll('#ih-cols-menu [data-ih-col]')).map(el => [el.getAttribute('data-ih-col'), el.children[0].textContent.replace(/✓/g, '').trim(), el.children[1].textContent.trim()]);
      assertDeepEqual(items, [['desc', 'Description UB Invest', '1'], ['cmt', 'Commentaire UB Invest', '1'], ['note', 'Commentaire ligne OPE', '1'], ['bail', 'Bailleur', '2'], ['amt', 'Montants', '2'], ['lib', 'Libellé OPE', '2'], ['part', 'Budget du projet', '0'], ['open', 'Ouverture OPE', '2'], ['limit', 'Date limite de financement', '0']], 'projets qui ont une valeur : Alpha pour les textes, Alpha et l\'Observatoire pour bailleur, montants, tous deux pour le libellé OPE (leur ligne budgétaire), aucun pour la date limite (fiche projet vide) ni pour le budget du projet (la part « sans masse » est éteinte dans ces tests : voir tests/loader.js)');
      byId('ih-root').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      assertTrue(byId('ih-cols-menu').hidden, 'Échap ferme');
      click(menuBtn()); assertFalse(byId('ih-cols-menu').hidden);
      click(byId('ih-root').querySelector('.ih-actions-bar'));
      assertTrue(byId('ih-cols-menu').hidden, 'un clic ailleurs ferme');
      click(menuBtn()); click(byId('ih-tools-btn'));
      assertTrue(byId('ih-cols-menu').hidden, 'ouvrir Outils ferme le menu des colonnes');
    });

    it('cocher une colonne l\'ajoute à droite de « Lignes OPE · structure », le menu reste ouvert, le bouton compte les colonnes, le choix est retenu', async function () {
      await setup();
      click(menuBtn()); pick('desc');
      assertDeepEqual(heads(), BASE.concat(['Description UB Invest']));
      assertFalse(byId('ih-cols-menu').hidden, 'le menu reste ouvert pendant qu\'on coche');
      assertEqual(document.querySelector('[data-ih-col="desc"]').getAttribute('aria-checked'), 'true');
      pick('bail');
      assertDeepEqual(heads().slice(9), ['Description UB Invest', 'Bailleur'], 'ordre du menu');
      assertIncludes(menuBtn().textContent, '2');
      assertEqual(localStorage.getItem(KEY), JSON.stringify(['desc', 'bail']));
      assertTrue(document.querySelector('table.ih-t').classList.contains('has-extra'));
      assertEqual(document.querySelector('table.ih-t').style.minWidth, (996 + 340 + 230 + 150) + 'px', 'la table s\'élargit de la place des colonnes (défilement horizontal), « Lignes OPE · structure » garde 340 px');
      pick('desc');
      assertDeepEqual(heads().slice(9), ['Bailleur']); assertEqual(localStorage.getItem(KEY), JSON.stringify(['bail']));
    });

    // 07/12/2026 (Antoine : « un peu plus de rigueur ») : la capture à 1100 px a montré l'en-tête « DÉBUT (INSTA… » coupé. Test GÉNÉRAL, pas celui d'une seule colonne : chaque en-tête du tableau,
    // colonnes facultatives comprises, montre son libellé en entier (il passe à la ligne plutôt que d'être tronqué par « … »), à 1100 px, avec les feuilles de style de la page.
    it('à 1100 px, aucun en-tête du tableau n\'est coupé : défaut, toutes les colonnes facultatives, et une police plus large (repli de la CI)', async function () {
      const sheets = ['../style.css', '../css/import-historique.css', '../css/import-rattachements.css', '../css/import-sens-inverse.css', '../css/import-correspondances.css', '../css/import-recap.css'];
      const links = [];
      const app = document.getElementById('app-dom'), saved = app.style.cssText, hidden = [];
      try {
        for (const href of sheets) await new Promise(resolve => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href + '?cols=' + Date.now(); l.onload = l.onerror = resolve; document.head.appendChild(l); links.push(l); });
        app.style.cssText = 'display:block;position:absolute;left:0;top:0;width:1100px;background:#fff;z-index:9999';
        Array.from(document.querySelectorAll('#app-dom > *')).forEach(el => { hidden.push([el, el.style.display]); el.style.display = el.id === 'view-import-historique' ? 'block' : 'none'; });
        const clipped = () => Array.from(document.querySelectorAll('.ih-t th')).filter(th => {
          const label = th.querySelector('.ih-th-t') || th;
          return label.scrollWidth > label.clientWidth + 1 || th.scrollHeight > th.clientHeight + 1;
        }).map(th => { const label = th.querySelector('.ih-th-t') || th; return `${th.textContent.trim()} (${label.scrollWidth}/${label.clientWidth} px, en-tête ${th.clientWidth}/${th.scrollHeight}x${th.clientHeight})`; });
        await setup();
        assertDeepEqual(clipped(), [], 'colonnes par défaut');
        await setup({ stored: JSON.stringify(['desc', 'cmt', 'note', 'bail', 'amt', 'open', 'limit']) });
        assertDeepEqual(clipped(), [], 'toutes les colonnes facultatives');
        document.getElementById('view-import-historique').style.fontFamily = 'Georgia, "Times New Roman", serif'; // plus large que la police du widget : le libellé doit passer à la ligne
        assertDeepEqual(clipped(), [], 'police plus large');
      } finally {
        hidden.forEach(([el, display]) => { el.style.display = display; });
        app.style.cssText = saved;
        links.forEach(l => l.remove());
        const v = document.getElementById('view-import-historique'); if (v) v.style.fontFamily = '';
      }
    });

    it('rechargée, la page retrouve les colonnes choisies ; une valeur illisible ou inconnue du navigateur est ignorée', async function () {
      await setup({ stored: JSON.stringify(['amt', 'zzz', 'cmt']) });
      assertDeepEqual(heads().slice(9), ['Commentaire UB Invest', 'Montants'], 'les colonnes connues, dans l\'ordre du menu');
      await setup({ stored: 'n\'importe quoi' });
      assertDeepEqual(heads(), BASE);
    });

    it('« Tout masquer » retire toutes les colonnes et oublie le choix', async function () {
      await setup({ stored: JSON.stringify(['desc', 'amt']) });
      click(menuBtn());
      click(document.querySelector('[data-ih-cols-none]'));
      assertDeepEqual(heads(), BASE); assertEqual(localStorage.getItem(KEY), null);
      assertEqual(document.querySelector('[data-ih-cols-none]'), null, 'plus rien à masquer : le lien disparaît');
    });

    it('description et commentaire d\'UB Invest : le texte de l\'export, l\'OPE en préfixe quand le projet en a plusieurs, « — » quand il n\'y a rien', async function () {
      await setup({ stored: JSON.stringify(['desc', 'cmt']) });
      assertEqual(xc('Projet Alpha', 'desc').textContent.trim(), 'Décrit le projet Alpha.');
      const cmt = xc('Projet Alpha', 'cmt').textContent;
      assertIncludes(cmt, 'OPE-1'); assertIncludes(cmt, 'Solde à verser.'); assertIncludes(cmt, 'OPE-2'); assertIncludes(cmt, 'Second texte.');
      assertEqual(xc('Observatoire marin', 'desc').textContent.trim(), '—'); assertTrue(xc('Observatoire marin', 'desc').classList.contains('is-empty'));
      assertIncludes(xc('Projet Alpha', 'desc').title, 'Sera écrit dans Projets');
      assertTrue(xc('Projet Alpha', 'desc').classList.contains('is-write'), 'barre bleue : ce texte sera écrit dans Projets');
      assertFalse(xc('Observatoire marin', 'desc').classList.contains('is-write'));
    });

    it('commentaire ligne OPE : ce qui sera écrit (l\'ancien texte puis la note des dates), avec la colonne dans l\'infobulle', async function () {
      await setup({ stored: JSON.stringify(['note']) });
      const cell = xc('Projet Alpha', 'note');
      assertIncludes(cell.textContent, 'Vu avec la DR.'); assertIncludes(cell.textContent, 'Import UB Invest, dates différentes de Grist'); assertIncludes(cell.textContent, 'Fin de l\'OPE : Grist 30/06/2027, import 31/12/2027 → import repris.');
      assertTrue(cell.classList.contains('is-write'));
      assertIncludes(cell.title, '« Commentaire ligne OPE » de Projets'); assertIncludes(cell.title, 'rien n\'est effacé');
      assertFalse(cell.title.includes('À régler'), '07/12/2026 : plus d\'écart de date orange : le projet n\'attend rien');
    });

    it('bailleur : le financeur de chaque OPE, l\'OPE en préfixe, la barre bleue quand il sera noté sur la ligne OPE', async function () {
      await setup({ stored: JSON.stringify(['bail']) });
      const cell = xc('Projet Alpha', 'bail');
      assertIncludes(cell.textContent, 'OPE-1'); assertIncludes(cell.textContent, 'InnovationS'); assertIncludes(cell.textContent, 'OPE-2'); assertIncludes(cell.textContent, 'IDEX');
      assertEqual(xc('Observatoire marin', 'bail').textContent.trim(), 'InnovationS', 'une seule OPE : pas de préfixe');
    });

    it('montants : attribué, consommé et disponible de chaque OPE ; la barre bleue et l\'infobulle disent ce qui change dans Lignes_OPE une fois le projet réglé', async function () {
      await setup({ stored: JSON.stringify(['amt']) });
      const norm = el => el.textContent.replace(/\s+/g, ' '); // les milliers sont séparés par une espace insécable
      const cell = xc('Projet Alpha', 'amt');
      assertIncludes(norm(cell), 'OPE-1'); assertIncludes(norm(cell), 'attribué 1 000 €'); assertIncludes(norm(cell), 'consommé AE 400 €'); assertIncludes(norm(cell), 'disponible AE 600 €');
      assertIncludes(norm(cell), 'attribué 2 500 €'); assertIncludes(norm(cell), 'Fin OPE 31/12/2027');
      assertIncludes(norm(xc('Observatoire marin', 'amt')), 'attribué 1 000 €');
      assertTrue(xc('Observatoire marin', 'amt').classList.contains('is-write'), 'projet à créer : ses montants seront écrits');
      assertIncludes(xc('Observatoire marin', 'amt').title, 'Change dans Lignes_OPE');
    });

    it('un clic déplie la case (tout le texte), un second la replie ; une case vide ne se plie pas pour rien', async function () {
      await setup({ stored: JSON.stringify(['desc']) });
      const cell = () => xc('Projet Alpha', 'desc');
      assertEqual(cell().getAttribute('aria-expanded'), 'false');
      click(cell());
      assertTrue(cell().classList.contains('is-open')); assertEqual(cell().getAttribute('aria-expanded'), 'true');
      assertEqual(P().state.editing, null, 'déplier ne rouvre pas le panneau d\'édition');
      click(cell());
      assertFalse(cell().classList.contains('is-open'));
    });

    it('les réattributions regroupées et la ligne « Aucun projet » gardent un tableau cohérent : autant de cellules que de colonnes', async function () {
      await setup({ stored: JSON.stringify(['desc', 'amt', 'bail']) });
      const heads3 = document.querySelectorAll('.ih-t th').length;
      document.querySelectorAll('.ih-tr').forEach(tr => {
        const cells = Array.from(tr.children).reduce((sum, td) => sum + (Number(td.getAttribute('colspan')) || 1), 0);
        assertEqual(cells, heads3, 'la ligne a la même largeur que l\'en-tête');
      });
    });
  });
}());
