/**
 * Non-regression suite : la fenêtre de confirmation « Écrire dans Grist » se lit d'un coup d'œil — 04/12/2026.
 *
 * Antoine : « cette pop-up reste illisible » (un gros paragraphe d'énumérations : « 3 projets créés, 112 projets complétés, 9 lignes OPE créées, 0 ligne OPE complétée, 111 lignes OPE avec leurs montants… »).
 * Ses préférences : des supports très clairs, le moins de texte possible.
 *
 *  - une phrase d'accroche (projets prêts, actions) ;
 *  - les chiffres en tuiles, seulement ceux qui ne sont pas à zéro ;
 *  - au plus quelques lignes courtes sur ce qui n'est PAS écrit (projets à régler, « plus tard », financeurs sans bailleur, statuts ajoutés) ;
 *  - l'ancien récapitulatif, mot pour mot, replié dans « Voir le détail » (il reste le même texte pour qui veut tout lire) ; la fenêtre reste ouverte sur ce choix.
 */
(function () {
  'use strict';

  const P = () => window.ImportHistoriquePage;
  const byId = id => document.getElementById(id);
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));
  const columnar = rows => {
    const keys = Array.from(new Set(rows.flatMap(r => Object.keys(r)).filter(k => k !== 'id')));
    const out = { id: rows.map(r => r.id) };
    keys.forEach(k => { out[k] = rows.map(r => (r[k] === undefined ? null : r[k])); });
    return out;
  };
  const line = (extra = {}) => Object.assign({
    id: 1, Lot: '2026-11-30T09:00:00Z', Programme: 'FARE', Projet: 'Projet A (export)', Financeur: 'InnovationS', N_OPE: 'OPE-A', Ligne_budgetaire: 'CRB / SO',
    Date_debut: UTC(2024, 1, 1), Date_fin: UTC(2027, 12, 31), Structure: 'LAB1', Montant_attribue: 1000
  }, extra);
  // Projet A : dans Grist, nom différent (écart orange : à régler). Observatoire marin : nouveau, prêt à écrire.
  async function setup() {
    window.__mockSetTable('Import_Financements', columnar([line(), line({ id: 2, Projet: 'Observatoire marin', N_OPE: 'OPE-N' })]));
    window.__mockSetTable('Projets', columnar([{ id: 10, Acronyme: 'PA', Projet: 'Projet A', Programme: 1, Ligne_OPE: ['L', 1], Date_debut_Projet: UTC(2024, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31), Statut_operationnel_projet: 'en cours' }]));
    window.__mockSetTable('Lignes_OPE', columnar([{ id: 1, N_OPE: 'OPE-A', installe_chez: 1, Type_ligne_OPE: 'Projet' }]));
    window.__mockSetTable('Programmes', columnar([{ id: 1, Programme: 'FARE' }])); window.__mockSetTable('Structures', columnar([{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire fictif' }]));
    P().resetState();
    await P().open();
  }
  const openModal = () => { click(byId('ih-write-open')); return byId('ih-write-modal'); };
  const tiles = modal => Array.from(modal.querySelectorAll('.ih-wm-kpis .ih-kpi')).map(el => el.textContent.replace(/\s+/g, ' ').trim());
  // Le texte VISIBLE : ce qui n'est pas dans le détail replié.
  const visibleText = modal => { const copy = modal.cloneNode(true); copy.querySelectorAll('details').forEach(d => d.remove()); return copy.textContent.replace(/\s+/g, ' ').trim(); };
  // Les chiffres d'une grosse écriture (la capture d'Antoine) : posés dans le plan, la fenêtre est redessinée.
  function bigWrite() {
    const t = P().state.table;
    t.ready = 115; t.todo = 81; t.plan.actionCount = 269;
    Object.assign(t.plan.counts, { projetsCrees: 3, projetsLies: 112, opesCreees: 9, opesCompletees: 0, montantsEcrits: 111, bailleursEcrits: 9, instancesRattachees: 113, seancesCreees: 27, textesEcrits: 129, programmesRenommes: 2 });
    t.renames = [{ from: 'Frais de gestion', to: 'Frais de gestion InnovationS' }, { from: 'Attractivité des carrières HRS4R', to: 'Attractivité des carrières' }];
    P().state.confirmWrite = true; P().render();
  }

  describe('Import — la fenêtre « Écrire dans Grist » se lit d\'un coup d\'œil', function () {
    it('une accroche et des tuiles de chiffres (jamais les zéros) à la place du paragraphe d\'énumérations', async function () {
      await setup();
      const modal = openModal();
      assertFalse(modal.hidden);
      assertIncludes(modal.querySelector('.ih-wm-head').textContent, '1 projet prêt');
      assertIncludes(modal.querySelector('.ih-wm-head').textContent, 'action');
      const found = tiles(modal);
      assertTrue(found.some(text => /^1 projet créé/.test(text)), 'tuile « 1 projet créé » : ' + found.join(' | '));
      assertFalse(found.some(text => /complétée/.test(text)), 'rien à zéro : pas de tuile « lignes OPE complétées »');
      found.forEach(text => assertFalse(/^0 /.test(text), 'aucune tuile à zéro : ' + text));
    });

    it('une grosse écriture (115 projets, 269 actions) : accroche, 9 tuiles, deux lignes courtes ; le texte visible reste court et lisible', async function () {
      await setup();
      bigWrite();
      const modal = byId('ih-write-modal');
      assertFalse(modal.hidden);
      assertIncludes(modal.querySelector('.ih-wm-head').textContent, '115 projets prêts');
      assertIncludes(modal.querySelector('.ih-wm-head').textContent, '269 actions');
      const found = tiles(modal);
      assertEqual(found.length, 11 - 2, 'onze tuiles possibles, deux à zéro (lignes OPE complétées, « Reversé à »)');
      assertTrue(found.some(text => /^112 projets complétés/.test(text)));
      assertTrue(found.some(text => /^2 programmes renommés/.test(text)));
      assertTrue(modal.querySelector('.ih-wm-kpis .is-warn').textContent.includes('programmes renommés'), 'les programmes renommés sont signalés (ils changent des noms existants)');
      assertIncludes(modal.querySelector('.ih-wm-kpis .is-warn').getAttribute('title'), '« Frais de gestion » → « Frais de gestion InnovationS »', 'les noms sont dans l\'infobulle de la tuile');
      assertDeepEqual(Array.from(modal.querySelectorAll('.ih-wm-lines li')).map(li => li.textContent.replace(/\s+/g, ' ').trim()), ['81 projets à régler : non écrits, ils restent dans le tableau']);
      assertTrue(visibleText(modal).length < 700, 'texte visible court (' + visibleText(modal).length + ' signes) : ' + visibleText(modal));
      assertFalse(/lignes OPE avec leurs montants, \d+ lignes OPE avec leur bailleur/.test(visibleText(modal)), 'plus d\'énumération au fil du texte');
    });

    it('l\'ancien récapitulatif, mot pour mot, est dans « Voir le détail » (replié) ; ouvert, il le reste quand la fenêtre est redessinée (case « J\'ai relu »)', async function () {
      await setup();
      bigWrite();
      const details = () => byId('ih-write-modal').querySelector('details.ih-wm-detail');
      assertFalse(details().open, 'replié au départ');
      assertIncludes(details().textContent, 'Prêt à écrire : 115 projets, soit 269 actions dans Grist.');
      assertIncludes(details().textContent, '112 projets complétés');
      assertIncludes(details().textContent, '2 programmes renommés comme UB Invest (« Frais de gestion » → « Frais de gestion InnovationS »');
      assertIncludes(details().textContent, '81 projets restent à régler : ils ne sont pas écrits');
      details().open = true; fire(details(), 'toggle');
      const ack = byId('ih-ack'); ack.checked = true; fire(ack, 'change');
      assertTrue(details().open, 'le détail reste ouvert après un redessin');
    });

    it('les lignes courtes : « plus tard » en violet, financeurs absents de Grands programmes, statut ajouté ; rien quand il n\'y a rien', async function () {
      await setup();
      const t = P().state.table, plan = t.plan;
      t.todo = 0; t.later = 2; plan.bailleursManquants = [{ name: 'Région X', lignes: 4, projets: 3 }, { name: 'Région Y', lignes: 1, projets: 1 }]; plan.neededChoices = ['Statut inédit'];
      P().state.confirmWrite = true; P().render();
      const lines = Array.from(byId('ih-write-modal').querySelectorAll('.ih-wm-lines li')).map(li => li.textContent.replace(/\s+/g, ' ').trim());
      assertDeepEqual(lines, ['2 projets « plus tard » : non écrits, mis de côté', 'ⓘ 2 financeurs absents de Grands programmes : bailleur non noté', '+ 1 statut ajouté à la liste de choix du statut du projet']);
      assertTrue(!!byId('ih-write-modal').querySelector('.ih-wm-lines .is-later'));
      assertIncludes(byId('ih-write-modal').querySelector('details').textContent, '« Région X » (4 lignes OPE, 3 projets écrits)', 'le détail garde les noms et les nombres');
      t.later = 0; plan.bailleursManquants = []; plan.neededChoices = [];
      P().render();
      assertEqual(byId('ih-write-modal').querySelector('.ih-wm-lines'), null, 'aucune ligne quand il n\'y a rien à dire');
    });
  });
}());
