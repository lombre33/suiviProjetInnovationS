/**
 * Non-regression suite : « Signaler » (js/core/signal.js, 23/12/2026) — un message prêt à coller pour la personne qui règle ce que le widget ne peut pas écrire.
 *
 * Antoine (23/12) : une OPE de Grist absente du dernier envoi d'UB Invest « ne devrait jamais arriver, sauf erreur de saisie » : orange, à vérifier, avec un bouton qui prépare un message. Recette du fil expert
 * (23/12) : « mêmes libellés que Finance V2 » : « Signaler à la DR / à la gestion / à la personne qui suit le projet », cas « OPE à rattacher / Numéro à vérifier / Fiche à relire ». Un seul code pour le Contrôle de
 * gestion et Finance V2 : une demande = une entrée de `CoreSignal.ASKS`.
 * Règles : le message dit le projet, l'OPE, le constat et la question ; la copie ne passe que par le presse-papiers (aucune écriture) ; un échec dit sa raison et propose « Réessayer », il ne lève jamais d'exception ;
 * la fenêtre se ferme au clic sur le voile, sur « Fermer » et à Échap. Données inventées seulement (règle d'Antoine du 23/12).
 */
(function () {
  'use strict';

  const S = () => window.CoreSignal;
  const withCopy = async (impl, fn) => { const real = window.CoreCopy.copyText; window.CoreCopy.copyText = impl; try { await fn(); } finally { window.CoreCopy.copyText = real; } };
  const modal = () => document.getElementById('sg-mail');

  describe('Signaler — les demandes et le message', function () {
    it('les trois demandes sont celles de Finance V2, dans l\'ordre : DR (OPE à rattacher), gestion (numéro à vérifier), personne qui suit le projet (fiche à relire)', function () {
      const asks = S().asks('absente', { codes: ['OPE-2026-0123'] });
      assertDeepEqual(asks.map(item => [item.to, item.short]), [['la DR', 'OPE à rattacher'], ['la gestion', 'Numéro à vérifier'], ['la personne qui suit le projet', 'Fiche à relire']]);
      asks.forEach(item => { assertIncludes(item.why, 'OPE-2026-0123'); assertTrue(item.ask.endsWith('?'), item.ask); });
      assertEqual(S().asks('inconnue', {}).length, 0, 'une demande inconnue ne propose rien');
    });

    it('le message dit le projet, l\'OPE, le constat et la question, poliment ; chaque demande a SON message', function () {
      const ctx = { codes: ['OPE-2026-0123'], projects: ['ALPHA'] }, first = S().message('absente', ctx), second = S().message('absente', ctx, 1), third = S().message('absente', ctx, 2);
      assertEqual(first, 'Bonjour,\n\nALPHA : OPE-2026-0123 n\'est pas dans le dernier envoi d\'UB Invest.\n\nPeux-tu vérifier qu\'elle est bien rattachée à son projet ?\n\nMerci');
      assertIncludes(second, 'le N° OPE-2026-0123 n\'existe pas dans le dernier envoi d\'UB Invest'); assertIncludes(second, 'Peux-tu vérifier le numéro de cette OPE ?');
      assertIncludes(third, 'la fiche du projet porte OPE-2026-0123'); assertIncludes(third, 'Peux-tu vérifier le N° OPE de la fiche projet ?');
      assertEqual(new Set([first, second, third]).size, 3);
    });

    it('plusieurs projets : le message parle de LEURS projets et des fiches des projets (jamais « ce projet »), et une longue liste de projets se dit par son nombre', function () {
      const two = { codes: ['OPE-1', 'OPE-2'], projects: ['A', 'B'] }, six = { codes: ['OPE-1', 'OPE-2'], projects: ['A', 'B', 'C', 'D', 'E', 'F'] };
      assertIncludes(S().message('absente', two, 0), 'ne sont pas dans le dernier envoi'); assertIncludes(S().message('absente', two, 0), 'rattachées à leurs projets');
      assertIncludes(S().message('absente', two, 2), 'les fiches des projets portent'); assertIncludes(S().message('absente', two, 2), 'le N° OPE des fiches projets');
      assertIncludes(S().message('absente', two, 0), 'A et B : ');
      assertIncludes(S().message('absente', { codes: ['OPE-1', 'OPE-2', 'OPE-3'] }, 0), 'OPE-1, OPE-2 et OPE-3 ne sont pas'); // des virgules, un seul « et » : onze OPE ne se lisent pas avec dix « et »
      assertIncludes(S().message('absente', six, 0), '6 projets : '); assertFalse(/A, B, C/.test(S().message('absente', six, 0)), 'la liste des six n\'est pas récitée');
      // Une OPE, un projet : les mots de Finance V2 d'avant (singulier).
      assertIncludes(S().message('absente', { codes: ['OPE-1'], projects: ['A'] }, 0), 'rattachée à son projet'); assertIncludes(S().message('absente', { codes: ['OPE-1'], projects: ['A'] }, 2), 'la fiche du projet porte');
    });

    it('général : pour toute situation (rien, une OPE, plusieurs OPE, plusieurs projets), chaque demande se construit, dit chaque OPE, accorde le pluriel et n\'écrit jamais « undefined »', function () {
      const cases = [{}, { codes: [] }, { codes: ['OPE-1'] }, { codes: ['OPE-1', 'OPE-2'], projects: ['A', 'B'] }, { codes: ['OPE-1', 'OPE-2', 'OPE-3'], projects: ['A', 'B', 'C'] }, { codes: ['OPE-1'], projects: [null, ''], name: 'NOM' }];
      let checked = 0;
      cases.forEach(ctx => [0, 1, 2].forEach(which => {
        const text = S().message('absente', ctx, which), many = (ctx.codes || []).length > 1;
        assertTrue(text.startsWith('Bonjour,') && text.endsWith('Merci'), JSON.stringify(ctx));
        assertFalse(/undefined|null|\[object|,\s*,|\(\s*\)/.test(text), JSON.stringify(ctx) + ' : ' + text);
        (ctx.codes || []).forEach(code => assertIncludes(text, code));
        if (which === 0) assertIncludes(text, many ? 'ne sont pas dans le dernier envoi' : 'n\'est pas dans le dernier envoi'); // jamais « pas rattachée » : le widget sait seulement que l'OPE n'est pas dans l'envoi
        if (which === 0) assertFalse(/pas encore rattach|est sur ce projet|sont sur/.test(text), text);
        if (ctx.name) assertIncludes(text, ctx.name);
        checked++;
      }));
      assertEqual(checked, cases.length * 3);
      assertEqual(S().message('inconnue', {}), '', 'une demande inconnue ne donne aucun message');
    });
  });

  describe('Signaler — la copie', function () {
    it('la copie passe par le presse-papiers du widget (CoreCopy) et rend { ok, text } ; aucune écriture dans Grist', async function () {
      const calls = window.__TEST_CALLS__ ? window.__TEST_CALLS__.length : 0, seen = [];
      await withCopy(value => { seen.push(value); return Promise.resolve(true); }, async () => {
        const outcome = await S().copy('absente', { codes: ['OPE-2026-0123'] }, 1);
        assertTrue(outcome.ok); assertEqual(outcome.text, seen[0]); assertIncludes(outcome.text, 'OPE-2026-0123'); assertIncludes(outcome.text, 'n\'existe pas');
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

  describe('Signaler — la fenêtre (la même que Finance V2)', function () {
    const ctx = { codes: ['OPE-2026-0123'], projects: ['ALPHA'] };
    // pas de crochet de fin dans le harnais : chaque test referme sa fenêtre même s'il échoue
    const guard = fn => async function () { try { await fn(); } finally { const left = modal(); if (left) left.remove(); } };

    it('s\'ouvre sur « Signaler à la DR » avec trois puces ; choisir une puce change le titre ET le message ; rien n\'est copié avant « Copier le message »', guard(async function () {
      const copied = [];
      await withCopy(value => { copied.push(value); return Promise.resolve(true); }, async () => {
        S().open('absente', ctx, {});
        const box = modal();
        assertTrue(!!box, 'la fenêtre est ouverte');
        assertEqual(box.querySelector('h2').textContent, 'Signaler à la DR');
        assertDeepEqual(Array.from(box.querySelectorAll('[data-sg-ask]')).map(el => el.textContent), ['OPE à rattacher', 'Numéro à vérifier', 'Fiche à relire']);
        assertEqual(box.querySelector('[data-sg-ask][aria-pressed="true"]').textContent, 'OPE à rattacher');
        box.querySelector('[data-sg-ask="1"]').click();
        assertEqual(box.querySelector('h2').textContent, 'Signaler à la gestion'); assertIncludes(box.querySelector('#sg-mail-m').textContent, 'n\'existe pas dans le dernier envoi');
        box.querySelector('[data-sg-ask="2"]').click();
        assertEqual(box.querySelector('h2').textContent, 'Signaler à la personne qui suit le projet'); assertIncludes(box.querySelector('#sg-mail-m').textContent, 'la fiche du projet porte');
        assertEqual(copied.length, 0, 'rien n\'est copié tant qu\'on ne le demande pas');
      });
    }));

    it('« Copier le message » copie le message de la puce choisie, ferme la fenêtre, rend le focus au bouton d\'origine et dit à qui', guard(async function () {
      const copied = [], from = document.createElement('button'); document.body.appendChild(from);
      const done = []; const calls = window.__TEST_CALLS__ ? window.__TEST_CALLS__.length : 0;
      try {
        await withCopy(value => { copied.push(value); return Promise.resolve(true); }, async () => {
          S().open('absente', ctx, { from, onCopied: (outcome, ask) => done.push([outcome.ok, ask.to]) });
          modal().querySelector('[data-sg-ask="1"]').click(); modal().querySelector('[data-sg-copy]').click();
          await waitFor(() => !modal() && done.length === 1, 'la fenêtre se ferme une fois le message copié');
        });
        assertEqual(copied.length, 1); assertIncludes(copied[0], 'n\'existe pas dans le dernier envoi'); assertDeepEqual(done, [[true, 'la gestion']]);
        assertTrue(document.activeElement === from, 'le focus revient au bouton « Signaler »');
        assertEqual(window.__TEST_CALLS__ ? window.__TEST_CALLS__.length : 0, calls, 'aucune écriture dans Grist');
      } finally { from.remove(); }
    }));

    it('zéro impasse : une copie refusée garde la fenêtre ouverte, dit la raison, sélectionne le texte et propose « Réessayer » ; le second essai réussit et ferme', guard(async function () {
      let allow = false; const done = [], failed = [];
      await withCopy(() => Promise.resolve(allow), async () => {
        S().open('absente', ctx, { onCopied: () => done.push(1), onFailed: outcome => failed.push(outcome.reason) });
        modal().querySelector('[data-sg-copy]').click();
        await waitFor(() => failed.length === 1, 'l\'échec est annoncé');
        assertTrue(!!modal(), 'la fenêtre reste ouverte'); assertIncludes(modal().querySelector('#sg-mail-r').textContent, '✕ Non copié'); assertIncludes(modal().querySelector('#sg-mail-r').textContent, 'presse-papiers');
        assertEqual(modal().querySelector('[data-sg-copy]').textContent, 'Réessayer');
        allow = true; modal().querySelector('[data-sg-copy]').click();
        await waitFor(() => !modal() && done.length === 1, 'le second essai réussit et ferme');
      });
    }));

    it('un clic sur le voile, « Fermer », × et Échap la ferment, sans rien copier ; une seule fenêtre à la fois suffit : la fermeture retire aussi l\'écoute d\'Échap', guard(async function () {
      const copied = [];
      await withCopy(value => { copied.push(value); return Promise.resolve(true); }, async () => {
        const closers = [box => box.dispatchEvent(new MouseEvent('click', { bubbles: true })), box => box.querySelector('[data-cp-cancel]').click(), box => box.querySelector('[data-cp-close]').click(), () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))];
        closers.forEach((close, i) => { S().open('absente', ctx, {}); assertTrue(!!modal(), `ouverte ${i}`); close(modal()); assertFalse(!!modal(), `fermée par le geste ${i}`); });
        S().open('absente', ctx, {}); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); assertFalse(!!modal());
        const outside = document.createElement('input'); document.body.appendChild(outside);
        outside.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); outside.remove(); // plus d'écoute : rien ne plante, rien ne se ferme
        assertEqual(copied.length, 0, 'fermer ne copie rien');
      });
    }));
  });
})();
