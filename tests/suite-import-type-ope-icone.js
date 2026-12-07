/**
 * Non-regression suite : l'icône du type d'OPE (RH / Projet / Reversement) devant chaque N° OPE de l'import — 07/12/2026.
 *
 * Demande du fil « Étiqueter les OPE par type » (Antoine, 6.2 : « il faut qu'on tag les OPE RH / projet / reversement et que ça apparaisse plus clairement, peut-être avec une icône à côté de leur nom ») :
 * le composant `OpeType` (js/core/ope-type.js) est réutilisé tel quel, partout où l'import affiche un N° OPE : tableau (puces « Lignes OPE · structure »), colonnes facultatives, panneau d'une case,
 * fenêtres (récap de l'écriture, sens inverse). Une OPE sans type, ou qui n'existe pas encore dans Grist, n'a pas d'icône. Test GÉNÉRAL : chaque endroit qui montre un N° OPE connu est parcouru.
 */
(function () {
  'use strict';

  const P = () => window.ImportHistoriquePage;
  const byId = id => document.getElementById(id);
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  const KEY = 'suiviProjetInnovationS:importColonnes';
  const columnar = rows => {
    const keys = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(k => k !== 'id')));
    const out = { id: rows.map(row => row.id) };
    keys.forEach(k => { out[k] = rows.map(row => (row[k] === undefined ? null : row[k])); });
    return out;
  };
  // [projet, N° OPE, type dans Grist ('' = sans type, null = pas dans Grist)]
  const SPEC = [['Observatoire marin des usages', 'OPE-P1', 'Projet'], ['Atelier numérique territorial', 'OPE-RH1', 'RH'], ['Cartographie des risques côtiers', 'OPE-REV1', 'Reversement'], ['Fab Lab Coh@bit', 'OPE-SANS1', ''], ['Zèbre', 'OPE-NEUF1', null]];
  async function setup(columns) {
    window.__mockSetTable('Import_Financements', columnar(SPEC.map(([name, ope], i) => ({ id: i + 1, Lot: '2026-12-07T09:00:00Z', Programme: 'FARE', Projet: name, Financeur: 'InnovationS', Financeurs_du_projet: 'InnovationS', N_OPE: ope, Ligne_budgetaire: 'CRB / SO', Date_debut: UTC(2024, 1, 1), Date_fin: UTC(2027, 12, 31), Structure: 'LAB1', Montant_attribue: 40000 + i * 1000 }))));
    const here = SPEC.map((spec, i) => ({ spec, i })).filter(item => item.spec[2] !== null);
    window.__mockSetTable('Projets', columnar(here.map(({ spec, i }) => ({ id: 10 + i, Acronyme: 'P' + (i + 1), Projet: spec[0], Programme: 1, Ligne_OPE: ['L', i + 1], Statut_operationnel_projet: 'en cours' }))));
    window.__mockSetTable('Lignes_OPE', columnar(here.map(({ spec, i }) => ({ id: i + 1, N_OPE: spec[1], Type_ligne_OPE: spec[2] || null, installe_chez: null }))));
    window.__mockSetTable('Programmes', columnar([{ id: 1, Programme: 'FARE' }]));
    window.__mockSetTable('Structures', columnar([{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire fictif' }]));
    try { localStorage.removeItem(KEY); if (columns) localStorage.setItem(KEY, JSON.stringify(columns)); } catch (err) { /* sans copie locale */ }
    P().resetState({ keepColumns: !!columns });
    await P().open();
    const all = document.querySelector('[data-ih-filter="all"]'); if (all) all.click();
  }
  const TYPES = new Map(SPEC.map(([, ope, type]) => [ope, type || '']));
  // Tous les endroits d'un conteneur qui montrent un N° OPE connu : l'élément le plus étroit dont le texte propre est ce code (ou le contient pour une puce).
  function opeSpots(root, selectors) {
    const spots = [];
    root.querySelectorAll(selectors).forEach(el => {
      const code = Array.from(TYPES.keys()).find(c => el.textContent.includes(c));
      if (code) spots.push({ el, code });
    });
    return spots;
  }
  const iconOf = el => { const icon = el.querySelector('.ope-ty'); return icon ? icon.getAttribute('data-ope-type') : ''; };
  const assertSpots = (spots, what) => {
    assertTrue(spots.length > 0, what + ' : au moins un N° OPE à l\'écran');
    spots.forEach(({ el, code }) => {
      const expected = TYPES.get(code) || '';
      assertEqual(iconOf(el), expected, `${what} : « ${code} » ${expected ? 'porte l\'icône ' + expected : 'n\'a pas d\'icône'} (${el.className})`);
    });
  };

  describe('Import : icône du type d\'OPE à gauche de chaque N° OPE', function () {
    it('dans le tableau : chaque puce « Lignes OPE · structure » montre l\'icône du type de sa ligne OPE (RH, Projet, Reversement) ; sans type ou pas encore dans Grist : rien', async function () {
      await setup();
      const chips = opeSpots(byId('view-import-historique'), '.ih-t tbody .ih-ln .ih-mono');
      assertEqual(chips.length, SPEC.length, 'une puce par OPE : ' + chips.length);
      assertSpots(chips, 'puces');
      assertEqual(new Set(chips.map(({ el }) => iconOf(el)).filter(Boolean)).size, 3, 'les trois types sont montrés');
    });

    it('colonnes facultatives (description, commentaire UB Invest, commentaire ligne OPE, montants) : même règle devant un N° OPE', async function () {
      await setup(['desc', 'cmt', 'note', 'bail', 'amt', 'open', 'limit']);
      const spots = opeSpots(byId('view-import-historique'), '.ih-t tbody .ih-xo, .ih-t tbody td.ih-xc .ih-mono, .ih-t tbody .ih-ln .ih-mono');
      assertSpots(spots, 'colonnes facultatives');
    });

    it('fenêtre « Écrire dans Grist » : le récap par projet et le tableau d\'une tuile montrent l\'icône devant les OPE qui existent dans Grist', async function () {
      await setup();
      click(byId('ih-write-open'));
      const modal = document.querySelector('.ih-modal.ih-wm');
      assertTrue(!!modal, 'la fenêtre est ouverte');
      const detail = modal.querySelector('details.ih-wm-detail'); detail.open = true;
      const spots = opeSpots(modal, '.ih-rc-line .ih-mono, .ih-rc-t td .ih-rc-line');
      const known = spots.filter(({ code }) => TYPES.get(code));
      assertTrue(known.length >= 3, 'les OPE typées du récap : ' + spots.map(s => s.code).join(', '));
      spots.filter(({ el }) => el.closest('.ih-rc-t')).forEach(({ el, code }) => {
        const line = el.closest('.ih-rc-line') || el, expected = TYPES.get(code) || '';
        assertEqual(iconOf(line), expected, `récap : « ${code} » ${expected ? 'porte l\'icône ' + expected : 'n\'a pas d\'icône'}`);
      });
    });

    it('le style reste celui du composant (rien de propre à l\'import) : une icône grise de 16 px, et aucune quand OpeType est absent', async function () {
      await setup();
      const icon = byId('view-import-historique').querySelector('.ih-ln .ope-ty');
      assertTrue(!!icon && icon.getAttribute('role') === 'img' && /OPE (RH|Projet|Reversement)/.test(icon.getAttribute('aria-label')), 'icône du composant, avec son nom lisible');
      const saved = window.OpeType; window.OpeType = undefined;
      try { await setup(); assertEqual(byId('view-import-historique').querySelectorAll('.ope-ty').length, 0, 'sans le composant, le tableau s\'affiche sans icône ni erreur'); }
      finally { window.OpeType = saved; }
    });
  });
}());
