/**
 * Non-regression suite : Ctrl+Z / Ctrl+Y dans la page Instances (Antoine, 07/12/2026 : « besoin d'un contrôle Z partout sur le widget, notamment dans instances »).
 * Tout ce que la page écrit passe par la pile commune (js/core/undo.js) : une modification de champ, un ajout, une suppression, un déplacement. Ici, les cas réels
 * vus depuis la page : on édite un point, on le supprime, on en ajoute un, on change une durée — puis Ctrl+Z, et l'écran suit.
 */
(function () {
  'use strict';

  const setup = opts => window.__instancesTestSetup(opts);
  const root = () => document.getElementById('instances-root');
  const q = sel => root().querySelector(sel);
  const qa = sel => Array.from(root().querySelectorAll(sel));
  const toast = () => document.getElementById('toast');
  const U = () => window.CoreUndo;
  const calls = (type, table) => window.__TEST_CALLS__.filter(c => c.type === type && c.table === table);
  const bySel = (act, attrs) => `[data-act="${act}"]` + Object.keys(attrs || {}).map(k => `[data-${k}="${attrs[k]}"]`).join('');
  const click = (act, attrs) => { const el = q(bySel(act, attrs)); if (!el) throw new Error('Bouton introuvable : ' + act); fireMouse(el, 'click'); };
  function change(chg, attrs, value) {
    const el = q(`[data-chg="${chg}"]` + Object.keys(attrs || {}).map(k => `[data-${k}="${attrs[k]}"]`).join(''));
    if (!el) throw new Error('Champ introuvable : ' + chg);
    setValue(el, value); fire(el, 'change');
  }
  const key = (k, extra, target) => (target || document.body).dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key: k, ctrlKey: true, bubbles: true, cancelable: true }, extra || {})));
  const titles = () => qa('.in-pt:not(.in-sub) .in-ptitle').map(e => e.value);
  const time = id => (q(`.in-pt[data-pt="${id}"] .in-ptime`) || { textContent: '' }).textContent.replace(/\s+/g, ' ').trim();

  describe('Annuler partout — la page Instances', function () {
    async function open() {
      await setup();
      click('step', { v: 'odj' });
      U()._reset(); // le chargement de la page n'est pas un geste de l'utilisateur
      toast().textContent = '';
    }

    it('Ctrl+Z après avoir renommé un point : le titre d\'avant revient dans Grist ET à l\'écran ; Ctrl+Y le remet', async function () {
      await open();
      const before = q('.in-pt[data-pt="1"] .in-ptitle').value;
      change('pt-titre', { id: 1 }, 'Approbation du CR n°13');
      await waitFor(() => U().canUndo(), 'écriture suivie');
      assertEqual(U().state().undo.length, 1);
      key('z');
      await waitFor(() => q('.in-pt[data-pt="1"] .in-ptitle').value === before, 'titre d\'avant à l\'écran');
      const w = calls('UpdateRecord', 'Instance_Points').filter(c => c.id === 1 && 'Titre' in c.fields);
      assertEqual(w[w.length - 1].fields.Titre, before, 'réécrit dans Grist');
      assertTrue(toast().textContent.indexOf('Annulé : ') === 0, toast().textContent);
      key('y');
      await waitFor(() => q('.in-pt[data-pt="1"] .in-ptitle').value === 'Approbation du CR n°13', 'titre rétabli');
    });

    it('un champ de saisie garde son Ctrl+Z natif : rien n\'est annulé dans Grist tant que le curseur est dans le titre', async function () {
      await open();
      change('pt-titre', { id: 1 }, 'Autre titre');
      await waitFor(() => U().canUndo(), 'écriture suivie');
      const n = window.__TEST_CALLS__.length;
      key('z', null, q('.in-pt[data-pt="2"] .in-ptitle'));
      await wait(80);
      assertEqual(window.__TEST_CALLS__.length, n, 'aucune écriture');
      assertEqual(U().state().undo.length, 1);
    });

    it('supprimer un point : le message propose d\'annuler ; un clic le recrée sous son numéro et il revient à sa place', async function () {
      await open();
      const name = q('.in-pt[data-pt="3"] .in-ptitle').value;
      click('pt-del', { id: 3 });
      await waitFor(() => qa('.in-pt').length === 2, 'point supprimé');
      await waitFor(() => toast().textContent.indexOf('Point « ' + name + ' » supprimé') === 0, 'message d\'action');
      assertTrue(toast().textContent.indexOf('cliquez ici pour annuler') > 0, toast().textContent);
      fireMouse(toast(), 'click');
      await waitFor(() => qa('.in-pt').length === 3, 'point revenu');
      const re = calls('AddRecord', 'Instance_Points').filter(c => c.id === 3);
      assertEqual(re.length, 1, 'recréé sous le même numéro (les liens et les notes qui le visent le retrouvent)');
      assertEqual(re[0].fields.Titre, name); assertEqual(re[0].fields.Seance, 2);
      assertEqual(q('.in-pt[data-pt="3"] .in-ptitle').value, name);
    });

    it('ajouter un point puis Ctrl+Z : il disparaît de l\'ordre du jour et de Grist', async function () {
      await open();
      click('pt-add');
      await waitFor(() => qa('.in-pt').length === 4, 'point ajouté');
      await waitFor(() => U().canUndo(), 'écriture suivie');
      key('z');
      await waitFor(() => qa('.in-pt').length === 3, 'point retiré');
      assertEqual(calls('RemoveRecord', 'Instance_Points').length, 1);
    });

    it('changer une durée puis Ctrl+Z : l\'horaire des points suivants se recalcule', async function () {
      await open();
      const before = time(2);
      change('pt-duree', { id: 1 }, '20');
      await waitFor(() => time(2) !== before, 'horaires recalculés');
      key('z');
      await waitFor(() => time(2) === before, 'horaire d\'avant');
    });

    it('un pas annulé après une relecture complète de la page : la page ne montre jamais un état périmé (elle relit Grist)', async function () {
      await open();
      change('pt-titre', { id: 1 }, 'Titre A');
      await waitFor(() => U().canUndo(), 'écriture suivie');
      const stale = window.InstancesPage.state.raw.Instance_Points;
      assertTrue(!!stale, 'données de la page présentes');
      await U().undo();
      await waitFor(() => window.InstancesPage.state.raw.Instance_Points !== stale || q('.in-pt[data-pt="1"] .in-ptitle').value !== 'Titre A', 'la page a relu Grist');
      assertTrue(q('.in-pt[data-pt="1"] .in-ptitle').value !== 'Titre A');
    });
  });
})();
