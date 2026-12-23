/**
 * Non-regression suite : page Instances d'un document neuf (audit d'interface du 23/12/2026, lot 2, « écrans vides »).
 *
 * Avant : « Aucune instance dans la table Instances de Grist. », un nom de table et rien à cliquer. Un écran vide = un titre, une phrase, un bouton qui règle (docs/ui-guidelines.md §8).
 * Le bouton écrit dans Grist : clic → la table a changé ET un message le dit ; refus → la raison s'affiche ; nom vide → rien n'est écrit, le message dit quoi faire ; Ctrl+Z annule.
 */
(function () {
  'use strict';

  const root = () => document.getElementById('instances-root'), q = sel => root().querySelector(sel);
  const toast = () => { const el = document.getElementById('toast'); return el && !el.classList.contains('hidden') ? el.textContent : ''; };
  const added = () => window.__TEST_CALLS__.filter(call => call.type === 'AddRecord' && call.table === 'Instances');
  async function openEmpty(run) {
    const host = document.getElementById('app-dom'), view = document.getElementById('view-instances'), before = host.getAttribute('style'), hidden = view.classList.contains('hidden');
    window.InstancesPage._setReader(false); window.InstancesPage._setWarm(false);
    host.style.cssText = 'display:block;position:absolute;left:0;top:0;width:1100px'; view.classList.remove('hidden');
    try { await window.__instancesTestSetup({ rows: data => Object.keys(data).forEach(name => { if (/^(Instances|Suivi_Instance|Instance_)/.test(name)) data[name] = []; }) }); await run(); }
    finally { view.classList.toggle('hidden', hidden); if (before == null) host.removeAttribute('style'); else host.setAttribute('style', before); }
  }
  const submit = nom => { q('[data-first-inst] input').value = nom; q('[data-first-inst] button').click(); };

  describe('Instances — document neuf : l\'écran vide crée la première instance', function () {
    it('un titre, une phrase, un bouton ; aucun nom de table', async function () {
      await openEmpty(async () => {
        const text = root().textContent.replace(/\s+/g, ' ');
        assertTrue(/Aucune instance/.test(text) && !/table|Grist/.test(text), text);
        assertEqual(q('[data-first-inst]').querySelectorAll('button').length, 1);
      });
    });

    it('nom + clic : la ligne est écrite dans Grist, la page s\'ouvre dessus et un message le dit ; Ctrl+Z la retire', async function () {
      await openEmpty(async () => {
        submit('  Comité d\'essai ');
        await waitFor(() => added().length === 1, 'écriture dans Instances');
        assertDeepEqual(added()[0].fields, { Instances: 'Comité d\'essai' }, 'le nom seul, sans espaces autour');
        await waitFor(() => /Instance « Comité d'essai » créée/.test(toast()), 'message');
        await waitFor(() => !q('[data-first-inst]') && /Aucune séance pour cette instance/.test(root().textContent), 'la page s\'ouvre sur l\'instance');
        await window.CoreUndo.undo();
        await waitFor(() => !!q('[data-first-inst]'), 'Ctrl+Z : l\'écran vide revient');
      });
    });

    it('nom vide : rien n\'est écrit et le message dit quoi faire', async function () {
      await openEmpty(async () => {
        submit('   ');
        await waitFor(() => /Écrivez d'abord le nom/.test(toast()), 'message');
        assertEqual(added().length, 0);
      });
    });

    it('Grist refuse : la raison exacte s\'affiche, l\'écran reste prêt à réessayer', async function () {
      await openEmpty(async () => {
        const docApi = window.grist.docApi, original = docApi.applyUserActions;
        docApi.applyUserActions = (actions, ...rest) => (actions.some(a => a[1] === 'Instances') ? Promise.reject(new Error('Blocked by table create access rules')) : original.call(docApi, actions, ...rest));
        try {
          submit('Comité d\'essai');
          await waitFor(() => /Enregistrement impossible/.test(toast()) && /access rules|droit|accès/i.test(toast()), 'raison du refus');
          await waitFor(() => !!q('[data-first-inst]'), 'le formulaire est toujours là');
        } finally { docApi.applyUserActions = original; }
      });
    });
  });

  describe('Instances — menu des séances', function () {
    it('jamais deux traits de séparation d\'affilée, quel que soit le nombre de séances', async function () {
      for (const keep of [1, 2, 99]) {
        await window.__instancesTestSetup({ rows: data => { data.Suivi_Instance = data.Suivi_Instance.slice(0, keep); } });
        const button = q('[data-act="menu"][data-v="seance"]'); assertTrue(!!button, `${keep} séance(s) : le choix de séance est affiché`);
        button.click();
        await waitFor(() => !!q('[data-seance-menu]'), 'menu ouvert');
        assertEqual(q('[data-seance-menu]').querySelectorAll('.in-mi-sep + .in-mi-sep').length, 0, `${keep} séance(s)`);
        button.click();
      }
    });
  });
})();
