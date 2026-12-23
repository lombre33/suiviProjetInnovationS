/**
 * Non-regression suite : « Signaler » (js/core/signal.js, 23/12/2026) — un message prêt à coller pour la personne qui règle ce que le widget ne peut pas écrire.
 *
 * Antoine (23/12) : une OPE de Grist absente du dernier envoi d'UB Invest « ne devrait jamais arriver, sauf erreur de saisie » : orange, à vérifier, avec un bouton qui copie un message (gestionnaire si le
 * numéro est mal saisi, DR si l'OPE n'est pas rattachée). Un seul code pour le Contrôle de gestion et Finance V2 : une demande = une entrée de `CoreSignal.KINDS`.
 * Règles : le message dit l'OPE, le projet, le montant de Grist (quand ils sont connus), de quel côté elle est, et les DEUX personnes possibles ; la copie ne passe que par le presse-papiers (aucune écriture) ;
 * un échec dit sa raison, il ne lève jamais d'exception.
 */
(function () {
  'use strict';

  const S = () => window.CoreSignal;

  describe('Signaler — le message copié', function () {
    it('une demande connue donne un message complet : l\'OPE, le projet, le montant de Grist, « dernier envoi d\'UB Invest », et les deux personnes possibles (gestionnaire : numéro mal saisi ; DR : OPE pas rattachée)', function () {
      const text = S().message('absente', { codes: ['OPE-2026-0123'], projects: ['ALPHA'], amount: '80 000 €' });
      ['OPE-2026-0123', 'ALPHA', '80 000 €', 'dernier envoi d\'UB Invest', 'gestionnaire', 'mal saisi', 'DR', 'rattachée'].forEach(word => assertIncludes(text, word));
      assertTrue(text.startsWith('Bonjour,') && text.endsWith('Merci.'), 'un message poli, prêt à coller');
      assertFalse(/undefined|null|\[object/.test(text));
    });

    it('général : pour toute situation (rien, une OPE, plusieurs OPE, plusieurs projets, montant absent), le message se construit, dit chaque OPE, accorde le pluriel et n\'écrit jamais « undefined »', function () {
      const cases = [{}, { codes: [] }, { codes: ['OPE-1'] }, { codes: ['OPE-1', 'OPE-2'], projects: ['A', 'B'] }, { codes: ['OPE-1', 'OPE-2', 'OPE-3'], projects: ['A', 'B', 'C'], amount: '1 000 €' }, { codes: ['OPE-1'], projects: [null, ''], amount: null }];
      let checked = 0;
      cases.forEach(ctx => {
        const text = S().message('absente', ctx);
        assertTrue(text.length > 40, JSON.stringify(ctx));
        assertFalse(/undefined|null|\[object|,\s*,/.test(text), JSON.stringify(ctx) + ' : ' + text);
        (ctx.codes || []).forEach(code => assertIncludes(text, code));
        if ((ctx.codes || []).length > 1) { assertIncludes(text, 'Les OPE'); assertIncludes(text, 'sont dans Grist mais ne sont pas'); } else assertFalse(/Les OPE/.test(text), JSON.stringify(ctx));
        checked++;
      });
      assertEqual(checked, cases.length);
      assertEqual(S().message('inconnue', {}), '', 'une demande inconnue ne donne aucun message');
    });
  });

  describe('Signaler — la copie', function () {
    const withCopy = async (impl, fn) => { const real = window.CoreCopy.copyText; window.CoreCopy.copyText = impl; try { await fn(); } finally { window.CoreCopy.copyText = real; } };

    it('la copie passe par le presse-papiers du widget (CoreCopy) et rend { ok, text } ; aucune écriture dans Grist', async function () {
      const calls = window.__TEST_CALLS__ ? window.__TEST_CALLS__.length : 0, seen = [];
      await withCopy(value => { seen.push(value); return Promise.resolve(true); }, async () => {
        const outcome = await S().copy('absente', { codes: ['OPE-2026-0123'] });
        assertTrue(outcome.ok); assertEqual(outcome.text, seen[0]); assertIncludes(outcome.text, 'OPE-2026-0123');
      });
      assertEqual(window.__TEST_CALLS__ ? window.__TEST_CALLS__.length : 0, calls, 'aucun appel à Grist');
    });

    it('un échec dit sa raison et garde le texte (zéro impasse : l\'écran propose « Réessayer ») : copie refusée, copie qui plante, demande inconnue', async function () {
      await withCopy(() => Promise.resolve(false), async () => {
        const outcome = await S().copy('absente', { codes: ['OPE-1'] });
        assertFalse(outcome.ok); assertIncludes(outcome.reason, 'presse-papiers'); assertIncludes(outcome.text, 'OPE-1');
      });
      await withCopy(() => Promise.reject(new Error('refusé par le navigateur')), async () => {
        const outcome = await S().copy('absente', { codes: ['OPE-1'] });
        assertFalse(outcome.ok); assertEqual(outcome.reason, 'refusé par le navigateur');
      });
      const unknown = await S().copy('inconnue', {});
      assertFalse(unknown.ok); assertTrue(!!unknown.reason);
    });
  });
})();
