/**
 * Non-regression suite : le montant attribué des projets dans le tableau de review — 04/12/2026.
 *
 * Antoine : « est-ce que c'est possible d'avoir le montant attribué total des projets dans le tableau de review ? Que je puisse voir ce que représentent en montant les x projets à régler. »
 *
 *  - une colonne « Attribué » (étroite, alignée à droite, triable) : la somme des lignes d'UB Invest du projet ; « — » quand l'export n'en donne pas ;
 *  - les totaux : infobulle de chaque puce, pied de page (entre parenthèses pour À régler, Plus tard, À écrire), résumé « attribués affichés » (la puce choisie, avec les filtres) ;
 *  - c'est une lecture de l'export : rien de plus n'est écrit ; pas de ligne ajoutée à la page.
 */
(function () {
  'use strict';

  const P = () => window.ImportHistoriquePage;
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  const VIEW_KEY = 'suiviProjetInnovationS:importTri';
  const columnar = rows => {
    const keys = Array.from(new Set(rows.flatMap(r => Object.keys(r)).filter(k => k !== 'id')));
    const out = { id: rows.map(r => r.id) };
    keys.forEach(k => { out[k] = rows.map(r => (r[k] === undefined ? null : r[k])); });
    return out;
  };
  const eur = n => `${n.toLocaleString('fr-FR')} €`;
  const line = (extra = {}) => Object.assign({
    Lot: '2026-11-30T09:00:00Z', Programme: 'FARE', Financeur: 'InnovationS', Ligne_budgetaire: 'CRB / SO', Date_debut: UTC(2024, 1, 1), Date_fin: UTC(2027, 12, 31), Structure: 'LAB1'
  }, extra);
  // Projet A : deux OPE (600 000 + 400 000), nom différent de Grist = à régler. Cartographie : existe, sans programme = modification. Observatoire marin et « Sans montant » : nouveaux.
  const journal = () => [
    line({ id: 1, Projet: 'Projet A (export)', N_OPE: 'OPE-A', Montant_attribue: 600000 }), line({ id: 2, Projet: 'Projet A (export)', N_OPE: 'OPE-A2', Montant_attribue: 400000 }),
    line({ id: 3, Projet: 'Observatoire marin', N_OPE: 'OPE-N', Montant_attribue: 240000 }), line({ id: 4, Projet: 'Cartographie', N_OPE: 'OPE-C', Montant_attribue: 1300000 }),
    line({ id: 5, Projet: 'Sans montant', N_OPE: 'OPE-S', Montant_attribue: null })
  ];
  const projets = () => [
    { id: 10, Acronyme: 'PA', Projet: 'Projet A', Programme: 1, Ligne_OPE: ['L', 1], Date_debut_Projet: UTC(2024, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31), Statut_operationnel_projet: 'en cours', Type_projet: 'Projet' },
    { id: 11, Acronyme: 'CARTO', Projet: 'Cartographie', Programme: 0, Ligne_OPE: ['L', 2], Date_debut_Projet: UTC(2024, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31), Statut_operationnel_projet: 'en cours', Type_projet: 'Projet' }
  ];
  async function setup() {
    try { localStorage.removeItem(VIEW_KEY); } catch (err) { /* pas de stockage */ }
    window.__mockSetTable('Import_Financements', columnar(journal()));
    window.__mockSetTable('Projets', columnar(projets()));
    window.__mockSetTable('Lignes_OPE', columnar([{ id: 1, N_OPE: 'OPE-A', installe_chez: 1, Type_ligne_OPE: 'Projet' }, { id: 2, N_OPE: 'OPE-C', installe_chez: 1, Type_ligne_OPE: 'Projet' }]));
    window.__mockSetTable('Programmes', columnar([{ id: 1, Programme: 'FARE' }])); window.__mockSetTable('Structures', columnar([{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire fictif' }]));
    P().resetState();
    await P().open();
  }
  const clean = () => { try { localStorage.removeItem(VIEW_KEY); } catch (err) { /* pas de stockage */ } P().resetState(); };
  const withClean = body => async function () { try { await body(); } finally { clean(); } };
  const rows = () => Array.from(document.querySelectorAll('tr[data-ih-entry]')).map(tr => ({ name: tr.querySelector('td.s2 .v').textContent.trim(), amount: tr.querySelector('td.ih-amt').textContent.trim() }));
  const allChip = () => { const chip = document.querySelector('[data-ih-filter="all"]'); if (!chip.classList.contains('is-on')) click(chip); };

  describe('Import — le montant attribué des projets dans le tableau de review', function () {
    it('une colonne « Attribué » : la somme des lignes du projet, « — » quand l\'export n\'en donne pas ; pas de ligne de plus dans la page', withClean(async function () {
      await setup();
      allChip();
      assertTrue(Array.from(document.querySelectorAll('.ih-t thead th')).some(th => th.textContent.trim() === 'Attribué'), 'l\'en-tête Attribué');
      assertEqual(document.querySelectorAll('.ih-t thead tr').length, 1, 'une seule ligne d\'en-tête');
      const byName = new Map(rows().map(r => [r.name, r.amount]));
      assertEqual(byName.get('Projet A'), eur(1000000), 'deux OPE : 600 000 + 400 000');
      assertEqual(byName.get('Observatoire marin'), eur(240000));
      assertEqual(byName.get('Cartographie'), eur(1300000));
      assertEqual(byName.get('Sans montant'), '—');
      assertIncludes(document.querySelector('td.ih-amt').getAttribute('title'), 'somme des lignes de l\'export');
    }));

    it('trier par Attribué : du plus grand au plus petit ou l\'inverse, les projets sans montant toujours en dernier', withClean(async function () {
      await setup();
      allChip();
      click(document.querySelector('[data-ih-colmenu="amount"]'));
      const pop = document.getElementById('ih-colpop');
      assertEqual(pop.querySelector('[data-ih-colval]'), null, 'un montant se trie, il ne se filtre pas par valeur : pas de liste');
      assertIncludes(pop.querySelector('[data-ih-sort="desc"]').textContent, 'Plus grand d\'abord');
      click(pop.querySelector('[data-ih-sort="desc"]'));
      assertDeepEqual(rows().map(r => r.name), ['Cartographie', 'Projet A', 'Observatoire marin', 'Sans montant']);
      click(document.getElementById('ih-colpop').querySelector('[data-ih-sort="asc"]'));
      assertDeepEqual(rows().map(r => r.name), ['Observatoire marin', 'Projet A', 'Cartographie', 'Sans montant'], 'sans montant : toujours en dernier');
    }));

    it('les totaux : infobulle de chaque puce, pied de page entre parenthèses (À régler, À écrire), résumé de ce qui est affiché', withClean(async function () {
      await setup();
      const t = P().state.table;
      assertEqual(t.todo, 1); assertEqual(t.ready, 3, 'départ : Projet A à régler, trois projets à écrire');
      assertIncludes(document.querySelector('[data-ih-filter="todo"]').getAttribute('title'), `${eur(1000000)} attribués`);
      assertIncludes(document.querySelector('[data-ih-filter="all"]').getAttribute('title'), `${eur(1000000 + 240000 + 1300000)} attribués`, 'À voir : tous les projets sauf les inchangés');
      const tally = document.querySelector('.ih-tally').textContent.replace(/\s+/g, ' ');
      assertIncludes(tally, '1 à régler (1 M€)');
      assertIncludes(tally, '3 à écrire (1,5 M€)');
      assertIncludes(document.querySelector('.ih-tally').getAttribute('title'), `${eur(1000000)} à régler`);
      assertIncludes(document.querySelector('.ih-tally').getAttribute('title'), `${eur(1540000)} à écrire`);
      // La puce « À régler » : le résumé donne le montant de ce qui est affiché.
      click(document.querySelector('[data-ih-filter="todo"]'));
      assertIncludes(document.querySelector('.ih-summary').textContent.replace(/\s+/g, ' '), '1 M€ attribués affichés');
      assertIncludes(document.querySelector('.ih-summary .ih-amt-btn').getAttribute('title'), `${eur(1000000)} attribués pour le projet affiché`);
      click(document.querySelector('[data-ih-filter="add"]'));
      assertIncludes(document.querySelector('.ih-summary').textContent.replace(/\s+/g, ' '), '240 k€ attribués affichés');
    }));

    it('la fenêtre du ▾ Attribué donne le total de la liste affichée ; le pied de page, lui, ne bouge pas avec les filtres', withClean(async function () {
      await setup();
      click(document.querySelector('[data-ih-filter="mod"]'));
      click(document.querySelector('[data-ih-colmenu="amount"]'));
      assertIncludes(document.getElementById('ih-colpop').querySelector('.ih-colpop-total').textContent.replace(/\s+/g, ' '), `${eur(1300000)} attribués pour le projet affiché`.replace(/\s+/g, ' '));
      assertIncludes(document.querySelector('.ih-tally').textContent.replace(/\s+/g, ' '), '3 à écrire (1,5 M€)');
      P().state.search = 'Cartographie'; P().render();
      assertIncludes(document.querySelector('.ih-tally').textContent.replace(/\s+/g, ' '), '1 à régler (1 M€)', 'le pied de page compte toujours tout');
    }));
  });

  // Rapprochement avec Grist (04/12/2026, Antoine : « que les projets qui ne sont pas déjà présents dans le dashboard ; mon cas d'usage c'est de voir si en tout j'ai bien tous mes attribués »).
  // Fixture : Projet A (dans Grist, nom différent = à régler), Cartographie (dans Grist, programme manquant = modification prête), Stable (dans Grist, rien à changer),
  // Observatoire marin (absent, prêt), Orange (absent, structure inconnue = à régler), Écarté (absent, écarté à la main).
  async function setupRecon() {
    try { localStorage.removeItem(VIEW_KEY); } catch (err) { /* pas de stockage */ }
    const lines = [
      line({ id: 1, Projet: 'Projet A (export)', N_OPE: 'OPE-A', Montant_attribue: 600000 }), line({ id: 2, Projet: 'Projet A (export)', N_OPE: 'OPE-A2', Montant_attribue: 400000 }),
      line({ id: 3, Projet: 'Observatoire marin', N_OPE: 'OPE-N', Montant_attribue: 240000 }), line({ id: 4, Projet: 'Cartographie', N_OPE: 'OPE-C', Montant_attribue: 1300000 }),
      line({ id: 5, Projet: 'Orange', N_OPE: 'OPE-O', Montant_attribue: 5000000, Structure: 'STRUCTURE-INCONNUE' }),
      line({ id: 6, Projet: 'Stable', N_OPE: 'OPE-S', Montant_attribue: 800000 }), line({ id: 7, Projet: 'Écarté', N_OPE: 'OPE-E', Montant_attribue: 70000 })
    ];
    window.__mockSetTable('Import_Financements', columnar(lines));
    const base = { Date_debut_Projet: UTC(2024, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31), Statut_operationnel_projet: 'en cours', Type_projet: 'Projet' };
    window.__mockSetTable('Projets', columnar([
      Object.assign({ id: 10, Acronyme: 'PA', Projet: 'Projet A', Programme: 1, Ligne_OPE: ['L', 1] }, base),
      Object.assign({ id: 11, Acronyme: 'CARTO', Projet: 'Cartographie', Programme: 0, Ligne_OPE: ['L', 2] }, base),
      Object.assign({ id: 12, Acronyme: 'STABLE', Projet: 'Stable', Programme: 1, Ligne_OPE: ['L', 3] }, base)
    ]));
    window.__mockSetTable('Lignes_OPE', columnar([1, 2, 3].map((id, i) => ({ id, N_OPE: ['OPE-A', 'OPE-C', 'OPE-S'][i], installe_chez: 1, Type_ligne_OPE: 'Projet' }))));
    window.__mockSetTable('Programmes', columnar([{ id: 1, Programme: 'FARE' }])); window.__mockSetTable('Structures', columnar([{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire fictif' }]));
    P().resetState();
    await P().open();
    const skipRow = P().state.table.rows.find(r => r.entry.name === 'Écarté');
    P().state.decisions.set(skipRow.key, { mode: 'skip' });
    P().state.table = null; // le tableau est reconstruit par la page
    await P().open();
  }
  const norm = text => text.replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();

  describe('Import — rapprochement des attribués avec Grist (04/12/2026)', function () {
    it('chaque projet est dans une seule case : déjà dans Grist, absent de Grist, à confirmer, écarté ; le total est celui de l\'export', withClean(async function () {
      await setupRecon();
      const rows = P().state.table.rows, byName = name => rows.find(r => r.entry.name === name);
      assertEqual(byName('Orange').state, 'add', 'projet absent de Grist');
      assertTrue(byName('Orange').anomalies > 0, 'qui attend à cause d\'une case en souci : « à régler »');
      assertTrue(byName('Projet A (export)').anomalies > 0 || byName('Projet A').anomalies > 0, 'Projet A est dans Grist mais à régler');
      click(document.querySelector('.ih-summary .ih-amt-btn'));
      const box = document.querySelector('#ih-colpop [data-ih-recon]');
      assertTrue(!!box, 'la fenêtre du résumé donne le rapprochement');
      const text = norm(box.textContent), numbers = Array.from(box.querySelectorAll('tr.is-main td:nth-child(3), tr.is-total td:nth-child(3)')).map(td => norm(td.textContent));
      assertIncludes(text, 'Total de l\'export UB Invest');
      assertIncludes(text, '= déjà dans Grist'); assertIncludes(text, '+ absents de Grist'); assertIncludes(text, '+ écartés');
      const total = 600000 + 400000 + 240000 + 1300000 + 5000000 + 800000 + 70000;
      assertEqual(numbers[0], eur(total).replace(/[\u00a0\u202f]/g, ' '), 'total = somme des lignes de l\'export');
      const r = P().reconcileAmounts();
      assertEqual(r.grist.amount, 600000 + 400000 + 1300000 + 800000, 'dans Grist : Projet A (à régler), Cartographie (à écrire), Stable (inchangé)');
      assertEqual(r.absent.amount, 240000 + 5000000, 'absents : Observatoire marin (prêt) et Orange (à régler)');
      assertEqual(r.skip.amount, 70000);
      assertEqual(r.grist.amount + r.absent.amount + r.tbd.amount + r.skip.amount + r.other, r.total, 'l\'égalité tient : dans Grist + absents + à confirmer + écartés = total');
      assertEqual(r.grist.parts.todo.amount, 1000000, 'dans Grist mais à régler : Projet A');
      assertEqual(r.absent.parts.todo.amount, 5000000, 'absent et à régler : Orange');
      assertEqual(r.absent.parts.ready.amount, 240000);
    }));

    it('le pied de page et l\'infobulle de la puce « À régler » séparent ce qui est déjà dans Grist de ce qui est absent', withClean(async function () {
      await setupRecon();
      const t = norm(document.querySelector('.ih-tally').textContent);
      assertIncludes(t, 'à régler (6 M€, dont 5 M€ absents de Grist)');
      assertIncludes(norm(document.querySelector('.ih-tally').getAttribute('title')), `${eur(5000000)} de projets absents de Grist`.replace(/[\u00a0\u202f]/g, ' '));
      assertIncludes(norm(document.querySelector('[data-ih-filter="todo"]').getAttribute('title')), `${eur(6000000)} attribués (dont ${eur(5000000)} de projets absents de Grist)`.replace(/[\u00a0\u202f]/g, ' '));
    }));

    it('quand tous les « à régler » sont déjà dans Grist (ou tous absents), pas de « dont » inutile', withClean(async function () {
      await setup(); // un seul à régler : Projet A, dans Grist
      assertTrue(!/dont .* absents de Grist/.test(norm(document.querySelector('.ih-tally').textContent)), 'tous dans Grist : pas de précision');
      assertIncludes(norm(document.querySelector('.ih-tally').textContent), '1 à régler (1 M€)');
    }));

    it('la fenêtre s\'ouvre depuis le résumé ou depuis l\'en-tête, sans nouvelle ligne dans la page, et se referme au deuxième clic', withClean(async function () {
      await setupRecon();
      const summaryBefore = document.querySelectorAll('.ih-summary').length;
      click(document.querySelector('.ih-summary .ih-amt-btn'));
      assertEqual(P().state.colMenu.from, 'summary');
      assertTrue(!!document.getElementById('ih-colpop'), 'ouverte');
      click(document.querySelector('.ih-t [data-ih-colmenu="amount"]'));
      assertEqual(P().state.colMenu.from, '', 'depuis l\'en-tête : le total et le tri sont les mêmes');
      assertTrue(!!document.querySelector('#ih-colpop [data-ih-recon]'), 'le rapprochement est aussi là');
      click(document.querySelector('.ih-t [data-ih-colmenu="amount"]'));
      assertEqual(document.getElementById('ih-colpop'), null, 'refermée');
      assertEqual(document.querySelectorAll('.ih-summary').length, summaryBefore, 'aucune ligne de plus');
    }));
  });
}());
