/**
 * Mémoire du navigateur rattachée au document — audit du 15/12/2026, constat M2 (lot 4, 17/12/2026).
 *
 * Le widget est servi à la même adresse pour tous les documents Grist : sa mémoire locale (localStorage) est commune. Avant, « ma ligne de préférences » (prefsRowId), les brouillons de
 * projet, les droits refusés et le brouillon d'import n'avaient pas de document dans leur clé : dans une copie du document ou un autre document, le widget reprenait la ligne (donc
 * l'identité et les réglages) d'une autre personne, ou le brouillon d'un autre dossier. Désormais chaque clé porte l'identifiant du document (CoreUtils.scopedKey / storageGet / storageSet),
 * une ligne de préférences dont l'adresse n'est pas celle de la personne n'est jamais reprise, et une mémoire d'avant est reprise UNE fois par le premier document qui la lit.
 */
(function () {
  'use strict';

  const U = () => window.CoreUtils;
  const BASE = 'suiviProjetInnovationS:test-m2';
  const PREFS = 'suiviProjetInnovationS:prefsRowId';

  function withDocument(id, fn) {
    const before = U().getDocumentKey();
    U().setDocumentKey(id);
    try { return fn(); } finally { U().setDocumentKey(before); }
  }
  function clearKeys() { Object.keys(localStorage).filter(key => key.startsWith(BASE) || key.startsWith(PREFS)).forEach(key => localStorage.removeItem(key)); }

  describe('Mémoire du navigateur par document — l\'identifiant du document dans chaque clé (CoreUtils)', function () {
    it('documentIdOf : l\'identifiant se lit au bout de l\'adresse de l\'API du document, quelle que soit la forme de l\'adresse', function () {
      [
        ['https://docs.getgrist.com/api/docs/abc123', 'abc123'],
        ['https://docs.getgrist.com/o/docs/api/docs/abc123', 'abc123'],
        ['https://equipe.getgrist.com/o/equipe/api/docs/kT3xYz9', 'kT3xYz9'],
        ['https://docs.getgrist.com/api/docs/abc123/', 'abc123'],
        ['http://127.0.0.1/api/docs/test', 'test'],
        ['', ''], ['pas une adresse', ''], [null, ''], ['https://docs.getgrist.com/api/orgs/1', '']
      ].forEach(([baseUrl, expected]) => assertEqual(U().documentIdOf(baseUrl), expected, String(baseUrl)));
    });

    it('resolveDocumentKey : lu une fois avec le jeton de Grist ; illisible ou trop lent = la mémoire « document inconnu », sans rien casser', async function () {
      const before = U().getDocumentKey(), warn = console.warn;
      console.warn = () => {};
      try {
        assertEqual(await U().resolveDocumentKey({ getAccessToken: async () => ({ baseUrl: 'https://docs.getgrist.com/api/docs/docZ', token: 'x' }) }), 'docZ');
        assertEqual(U().getDocumentKey(), 'docZ');
        assertEqual(await U().resolveDocumentKey({ getAccessToken: async () => { throw new Error('refusé'); } }), '', 'jeton refusé');
        assertEqual(U().scopedKey(BASE), BASE + ':_sans-document', 'sans document : une mémoire à part, jamais la clé commune');
        assertEqual(await U().resolveDocumentKey({ getAccessToken: () => new Promise(() => {}) }, 30), '', 'Grist ne répond pas : on n\'attend pas indéfiniment');
        assertEqual(await U().resolveDocumentKey({ getAccessToken: async () => ({ baseUrl: 'adresse sans document' }) }), '');
      } finally { console.warn = warn; U().setDocumentKey(before); }
    });

    it('setDocumentKey ne garde que des caractères sûrs pour une clé', function () {
      const before = U().getDocumentKey();
      try {
        assertEqual(U().setDocumentKey('ab:c d/é?#1'), 'abcd1');
        assertEqual(U().setDocumentKey(null), '');
        assertEqual(U().setDocumentKey('Ab_1.2-3'), 'Ab_1.2-3');
      } finally { U().setDocumentKey(before); }
    });

    it('deux documents dans le même navigateur : chacun garde SA valeur, aucun ne voit celle de l\'autre', function () {
      clearKeys();
      try {
        withDocument('docA', () => { assertTrue(U().storageSet(BASE, 'valeur A')); });
        withDocument('docB', () => { assertEqual(U().storageGet(BASE), null, 'le document B ne voit pas la valeur de A'); U().storageSet(BASE, 'valeur B'); });
        withDocument('docA', () => assertEqual(U().storageGet(BASE), 'valeur A', 'A retrouve la sienne'));
        withDocument('docB', () => assertEqual(U().storageGet(BASE), 'valeur B'));
        assertEqual(localStorage.getItem(BASE), null, 'aucune clé commune à tous les documents');
        withDocument('docA', () => { U().storageRemove(BASE); assertEqual(U().storageGet(BASE), null); });
        withDocument('docB', () => assertEqual(U().storageGet(BASE), 'valeur B', 'retirer chez A ne touche pas B'));
      } finally { clearKeys(); }
    });

    it('mémoire d\'avant (clé sans document) : reprise UNE fois par le premier document qui la lit, puis retirée (un second document ne l\'adopte pas)', function () {
      clearKeys();
      try {
        localStorage.setItem(BASE, 'ancienne valeur');
        withDocument('docA', () => assertEqual(U().storageGet(BASE), 'ancienne valeur', 'le premier document la reprend'));
        assertEqual(localStorage.getItem(BASE), null, 'l\'ancienne clé est retirée');
        assertEqual(localStorage.getItem(BASE + ':docA'), 'ancienne valeur', 'et rangée sous le document');
        withDocument('docB', () => assertEqual(U().storageGet(BASE), null, 'le second document ne reprend rien'));
      } finally { clearKeys(); }
    });

    it('document illisible (jeton refusé au démarrage) : la session garde SA mémoire, que le document suivant n\'adopte jamais (contre-essai du 17/12/2026)', function () {
      clearKeys();
      try {
        withDocument('', () => {
          assertEqual(U().scopedKey(BASE), BASE + ':_sans-document');
          assertTrue(U().storageSet(BASE, 'brouillon écrit sans document connu'));
          assertEqual(U().storageGet(BASE), 'brouillon écrit sans document connu', 'la session le retrouve');
        });
        assertEqual(localStorage.getItem(BASE), null, 'jamais de clé commune à tous les documents');
        withDocument('docA', () => assertEqual(U().storageGet(BASE), null, 'le document suivant ne reprend pas ce que la session sans document a écrit'));
        assertEqual(localStorage.getItem(BASE + ':docA'), null);
        // La ligne de préférences : même règle (c'est elle qui faisait écrire dans la ligne d'une autre personne).
        withDocument('', () => U().setCachedPrefsRowId(77));
        withDocument('docB', () => assertEqual(U().getCachedPrefsRowId(), null, 'un autre document ne reprend pas le numéro de ligne retenu sans document'));
      } finally { clearKeys(); }
    });

    it('document illisible : l\'ancienne clé (d\'avant le changement) n\'est ni lue ni retirée, elle attend un document connu qui l\'adoptera', function () {
      clearKeys();
      try {
        localStorage.setItem(BASE, 'ancienne valeur');
        withDocument('', () => { assertEqual(U().storageGet(BASE), null, 'pas lue sans document'); U().storageRemove(BASE); });
        assertEqual(localStorage.getItem(BASE), 'ancienne valeur', 'ni adoptée ni retirée');
        withDocument('docA', () => assertEqual(U().storageGet(BASE), 'ancienne valeur', 'un document connu la reprend, une fois'));
      } finally { clearKeys(); }
    });

    it('un stockage bloqué (navigation privée) ne casse rien : lecture vide, écriture refusée sans erreur', function () {
      const proto = Object.getPrototypeOf(window.localStorage), get = proto.getItem, set = proto.setItem, remove = proto.removeItem;
      try {
        proto.getItem = proto.setItem = proto.removeItem = function () { throw new Error('stockage bloqué'); };
        withDocument('docA', () => { assertEqual(U().storageGet(BASE), null); assertEqual(U().storageSet(BASE, 'x'), false); U().storageRemove(BASE); assertEqual(U().getCachedPrefsRowId(), null); });
      } finally { proto.getItem = get; proto.setItem = set; proto.removeItem = remove; }
    });
  });

  describe('Ligne de préférences — jamais celle d\'une autre personne, jamais celle d\'un autre document (CoreUtils.findCachedPrefsRow)', function () {
    const rows = [{ id: 1, Email_utilisateur: 'alice@exemple.fr' }, { id: 2, Email_utilisateur: 'bob@exemple.fr' }, { id: 3, Email_utilisateur: '' }];
    const identity = email => { window.CoreAccess.setIdentity(email ? { ok: true, email } : null); };

    it('retrouve la ligne retenue pour CE document, par son numéro', function () {
      clearKeys();
      withDocument('docA', () => { U().setCachedPrefsRowId(2); assertEqual(U().findCachedPrefsRow(rows).id, 2); });
      assertEqual(localStorage.getItem(PREFS), null, 'le numéro est rangé sous le document, pas sous la clé commune');
      assertEqual(localStorage.getItem(PREFS + ':docA'), '2');
    });

    it('dans un AUTRE document, le numéro d\'un document n\'est pas repris : la page crée sa propre ligne (première utilisation)', function () {
      clearKeys();
      withDocument('docA', () => U().setCachedPrefsRowId(2));
      withDocument('docB', () => assertEqual(U().findCachedPrefsRow(rows), null, 'ni la ligne n° 2 de B, qui est peut-être celle d\'une autre personne'));
      withDocument('docB', () => { U().setCachedPrefsRowId(1); assertEqual(U().findCachedPrefsRow(rows).id, 1); });
      withDocument('docA', () => assertEqual(U().findCachedPrefsRow(rows).id, 2, 'A garde la sienne'));
    });

    it('quand l\'adresse de la personne est connue, une ligne qui porte une autre adresse n\'est jamais reprise', function () {
      clearKeys();
      try {
        withDocument('docA', () => {
          U().setCachedPrefsRowId(2);
          identity('alice@exemple.fr');
          assertEqual(U().findCachedPrefsRow(rows), null, 'la ligne n° 2 est celle de Bob');
          identity('BOB@exemple.fr');
          assertEqual(U().findCachedPrefsRow(rows).id, 2, 'la même adresse, majuscules comprises');
          identity('');
          assertEqual(U().findCachedPrefsRow(rows).id, 2, 'adresse inconnue : on ne devine rien, la ligne retenue sert');
          U().setCachedPrefsRowId(3);
          identity('alice@exemple.fr');
          assertEqual(U().findCachedPrefsRow(rows).id, 3, 'une ligne sans adresse (jamais remplie) ne contredit personne');
        });
      } finally { identity(''); clearKeys(); }
    });

    it('numéro inconnu, ligne supprimée ou table vide : null (la page crée sa ligne), jamais d\'erreur', function () {
      clearKeys();
      withDocument('docA', () => {
        assertEqual(U().findCachedPrefsRow(rows), null, 'rien retenu');
        U().setCachedPrefsRowId(99);
        assertEqual(U().findCachedPrefsRow(rows), null, 'ligne supprimée');
        assertEqual(U().findCachedPrefsRow([]), null);
        assertEqual(U().findCachedPrefsRow(null), null);
      });
      clearKeys();
    });

    it('balayage du code : aucune page ne cherche plus sa ligne par « numéro retenu » à la main (elles passent toutes par CoreUtils.findCachedPrefsRow)', async function () {
      const html = await (await fetch('../index.html', { cache: 'no-store' })).text();
      const files = Array.from(new Set((html.match(/src="js\/[^"?]+\.js/g) || []).map(src => src.slice(5))));
      const bad = [];
      for (const file of files) {
        const text = await (await fetch('../' + file, { cache: 'no-store' })).text();
        text.split('\n').forEach((line, index) => { if (/cachedId\b.*\.find\(|find\([^)]*=== cachedId|cachedId != null \?/.test(line)) bad.push(`${file}:${index + 1}`); });
      }
      assertDeepEqual(bad, [], 'recherche à la main du numéro retenu : ' + bad.join(' ; '));
    });
  });

  describe('Mémoire par document — brouillons, refus et brouillon d\'import n\'ont plus de clé commune à tous les documents', function () {
    it('brouillon de projet : gardé sous le document ; l\'autre document n\'en voit aucun ; il revient en rouvrant le premier', function () {
      clearKeys();
      const D = window.CoreDrafts;
      try {
        withDocument('docA', () => { D._reset(); D.save('cle-1', { titre: 'Projet du document A', donnees: '{"a":1}' }); assertEqual(D.count(), 1); });
        assertTrue(!!localStorage.getItem('suiviProjetInnovationS:brouillons:docA'), 'rangé sous le document A');
        assertEqual(localStorage.getItem('suiviProjetInnovationS:brouillons'), null, 'pas de clé commune');
        withDocument('docB', () => { D._reload(); assertEqual(D.count(), 0, 'le document B ne propose pas le brouillon de A'); assertEqual(D.get('cle-1'), null); });
        withDocument('docA', () => { D._reload(); assertEqual(D.count(), 1, 'rouvrir A retrouve son brouillon'); assertEqual(D.get('cle-1').titre, 'Projet du document A'); });
      } finally { U().setDocumentKey(U().getDocumentKey()); D._reset(); clearKeys(); }
    });

    it('droits refusés : retenus par document (un refus vu dans un autre document ne s\'annonce pas ici)', function () {
      clearKeys();
      const R = window.CoreRights;
      const denied = { targets: [{ table: 'Projets', rights: ['create'] }], denied: true, at: Date.now(), message: 'Blocked by table create access rules', kind: 'rights' };
      try {
        withDocument('docA', () => { R._reset(); R.note(denied); assertTrue(R.count() > 0, 'refus retenu dans A'); });
        assertTrue(!!localStorage.getItem('suiviProjetInnovationS:refus:docA'), 'rangé sous le document A');
        withDocument('docB', () => { R._reload(); assertEqual(R.count(), 0, 'B n\'annonce pas le refus de A'); });
        withDocument('docA', () => { R._reload(); assertTrue(R.count() > 0, 'A le retrouve après rechargement'); });
      } finally { withDocument('docA', () => R._reset()); clearKeys(); }
    });

    it('balayage du code : ces clés ne se lisent ni ne s\'écrivent qu\'à travers CoreUtils.storageGet / storageSet / storageRemove', async function () {
      const html = await (await fetch('../index.html', { cache: 'no-store' })).text();
      const files = Array.from(new Set((html.match(/src="js\/[^"?]+\.js/g) || []).map(src => src.slice(5))));
      const keyed = /localStorage\.(?:getItem|setItem|removeItem)\(\s*(?:'suiviProjetInnovationS:(?:prefsRowId|brouillons|refus|importBrouillon|importBilan)'|PREFS_ROWID_STORAGE_KEY|DRAFT_STORAGE_KEY|BILAN_KEY|STORAGE_KEY)\b/;
      const bad = [];
      for (const file of files) {
        if (file === 'js/core/utils.js') continue;
        const text = await (await fetch('../' + file, { cache: 'no-store' })).text();
        text.split('\n').forEach((line, index) => {
          if (!keyed.test(line)) return;
          bad.push(`${file}:${index + 1}`);
        });
      }
      assertDeepEqual(bad, [], 'clé liée au document lue ou écrite sans passer par CoreUtils (elle serait commune à tous les documents) : ' + bad.join(' ; '));
    });

    it('au démarrage, CoreGrist.ready() lit l\'identifiant du document avant toute page', async function () {
      const text = await (await fetch('../js/core/grist-api.js', { cache: 'no-store' })).text();
      assertTrue(text.indexOf('resolveDocumentKey(gristInstance.docApi)') > 0 && text.indexOf('resolveDocumentKey(gristInstance.docApi)') < text.indexOf('SourceGuard.install(gristInstance.docApi)'), 'lu au tout début de ready(), avant que les pages ne lisent leur mémoire');
    });
  });
})();
