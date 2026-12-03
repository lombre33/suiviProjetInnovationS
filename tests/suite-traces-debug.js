/**
 * Non-regression suite: traces de débogage muettes par défaut (audit Gw audit A-DEV-01 : 13 console.log laissés dans le code exécuté ;
 * StateManager.logState() déversait tout l'état — projets compris — dans la console).
 * Pour les voir : localStorage.setItem('suiviProjetInnovationS:debug', '1'), puis recharger la page.
 */
(function () {
  'use strict';

  const FLAG = 'suiviProjetInnovationS:debug';

  // Espionne tous les canaux de la console le temps de `fn`, rend ce qui a été écrit.
  async function spyConsole(fn) {
    const methods = ['log', 'debug', 'info'];
    const saved = {}; const calls = [];
    methods.forEach(name => { saved[name] = console[name]; console[name] = (...args) => { calls.push({ name, text: args.map(String).join(' ') }); }; });
    try { await fn(); } finally { methods.forEach(name => { console[name] = saved[name]; }); }
    return calls;
  }
  async function withFlag(value, fn) {
    const before = localStorage.getItem(FLAG);
    if (value === null) localStorage.removeItem(FLAG); else localStorage.setItem(FLAG, value);
    try { return await fn(); } finally { if (before === null) localStorage.removeItem(FLAG); else localStorage.setItem(FLAG, before); }
  }

  describe('Traces de débogage — muettes par défaut', () => {
    it('par défaut, ni le gestionnaire d\'état, ni les bulles, ni debugLog n\'écrivent dans la console', async () => {
      await withFlag(null, async () => {
        const calls = await spyConsole(() => {
          window.CoreState.setProjects([{ id: 1 }]);
          window.CoreState.setTable('T', [{ id: 1 }]);
          window.CoreState.logState();
          window.CoreUtils.debugLog('un message', { donnee: 'sensible' });
          window.CoreUtils.showToast('une bulle');
          window.CoreState.clearState();
        });
        assertEqual(calls.length, 0, 'console écrite : ' + calls.map(c => `${c.name}: ${c.text}`).join(' | '));
      });
    });

    it('logState() ne déverse pas l\'état tant que le drapeau n\'est pas posé, puis le fait une fois posé', async () => {
      window.CoreState.setProjects([{ id: 7, Acronyme: 'ZZTOP' }]);
      const quiet = await withFlag(null, () => spyConsole(() => window.CoreState.logState()));
      assertEqual(quiet.length, 0);
      const loud = await withFlag('1', () => spyConsole(() => window.CoreState.logState()));
      assertTrue(loud.length >= 1, 'drapeau posé : rien écrit');
      window.CoreState.clearState();
    });

    it('avec le drapeau, debugLog écrit dans la console (canal debug)', async () => {
      const calls = await withFlag('1', () => spyConsole(() => window.CoreUtils.debugLog('message de test')));
      assertEqual(calls.length, 1);
      assertEqual(calls[0].name, 'debug');
      assertIncludes(calls[0].text, 'message de test');
    });

    it('un drapeau autre que « 1 » ne l\'active pas', async () => {
      const calls = await withFlag('oui', () => spyConsole(() => window.CoreUtils.debugLog('message de test')));
      assertEqual(calls.length, 0);
    });

    it('le code du gestionnaire d\'état et des utilitaires ne contient plus d\'appel console.log', async () => {
      for (const file of ['../js/core/state.js', '../js/core/utils.js']) {
        const text = await (await fetch(file + '?t=' + Date.now())).text();
        assertFalse(/console\.log\(/.test(text), `${file} contient console.log(`);
      }
    });
  });
})();
