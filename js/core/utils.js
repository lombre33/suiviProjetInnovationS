
/* =========================================================
   CORE — UTILITAIRES GÉNÉRIQUES
   ========================================================= */
(function (global) {
  // Traces de débogage : muettes par défaut (une bulle d'erreur y recopiait son texte, qui peut citer des données du document). Pour les voir :
  // localStorage.setItem('suiviProjetInnovationS:debug', '1'), puis recharger la page.
  function debugEnabled() {
    try { return global.localStorage.getItem('suiviProjetInnovationS:debug') === '1'; } catch (err) { return false; }
  }
  function debugLog(msg, data = null) {
    if (!debugEnabled()) return;
    const timestamp = new Date().toLocaleTimeString();
    console.debug(`[${timestamp}] ${msg}`, data || '');
  }

  function debugError(msg, err) {
    const timestamp = new Date().toLocaleTimeString();
    console.error(`[${timestamp}] ❌ ${msg}`, err);
  }

  // `options` (facultatif) : { title : infobulle (le détail d'une erreur), duration : durée d'affichage en ms (défaut 4000),
  // onClick : action au clic (ouvre le détail du diagnostic d'accès, voir js/core/access-diagnostic.js) }.
  function showToast(msg, isError = false, options = null) {
    debugLog(`Toast: ${msg}`, { isError });
    const t = document.getElementById('toast');
    if (!t) {
      console.warn('Element toast non trouvé');
      return;
    }
    t.textContent = msg;
    t.classList.remove('hidden');
    t.classList.toggle('error', isError);
    const clickable = !!(options && typeof options.onClick === 'function');
    t.classList.toggle('has-detail', clickable);
    if (options && options.title) t.title = options.title; else t.removeAttribute('title');
    t.onclick = clickable ? () => { t.classList.add('hidden'); options.onClick(); } : null;
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => t.classList.add('hidden'), (options && options.duration) || 4000);
  }

  // Échec d'une lecture / écriture Grist : message expliqué (quelle table, quelle règle d'accès probable, quoi vérifier ; détail au clic,
  // voir js/core/access-diagnostic.js). Sans ce module, l'ancien message court. `lead` : début du message ; `ctx.what` : ce que
  // l'utilisateur faisait (« changement d'étape de INNOVX »).
  function toastFailure(err, lead, ctx) {
    if (global.CoreAccess && typeof global.CoreAccess.toast === 'function') return global.CoreAccess.toast(err, Object.assign({ lead }, ctx || {}));
    showToast(`${lead} (${(err && err.message) || err})`, true);
    return null;
  }

  // Même chose pour le bandeau d'erreur d'une modale : titre expliqué + détail repliable (`el` : l'élément d'erreur de la modale).
  function showErrorBox(el, err, lead, ctx) {
    if (!el) return;
    if (global.CoreAccess && typeof global.CoreAccess.showErrorBox === 'function') global.CoreAccess.showErrorBox(el, err, Object.assign({ lead }, ctx || {}));
    else el.textContent = `${lead} : ${(err && err.message) || err || 'erreur inconnue'}`;
  }

  // Le texte à mettre à la place du message brut d'une erreur Grist : la raison en clair (règle d'accès, table absente…), puis le message d'origine.
  function failureReason(err, ctx) {
    if (global.CoreAccess && typeof global.CoreAccess.reason === 'function') return global.CoreAccess.reason(err, ctx);
    return (err && err.message) || String(err || 'erreur inconnue');
  }

  // ── Mémoire du navigateur rattachée au DOCUMENT (audit du 15/12/2026, M2) ──────────────────────────────────────────────────────────────
  // Le widget tourne à la même adresse pour tous les documents Grist (copie, document de démonstration, autre équipe) : sa mémoire locale est donc commune à tous. Une clé « numéro de
  // ma ligne de préférences » ou « mes brouillons » sans document faisait reprendre, dans un autre document, la ligne (donc l'identité et les réglages) d'une autre personne, ou un
  // brouillon d'un autre dossier. Chaque clé de ce type porte maintenant l'identifiant du document (`clé:<document>`).
  //  - L'identifiant se lit UNE fois au démarrage (resolveDocumentKey, appelé par CoreGrist.ready) : l'adresse de l'API du document que Grist donne avec son jeton d'accès.
  //    S'il est illisible, la session écrit dans sa propre mémoire « document inconnu » (`clé:_sans-document`), que ni la reprise ni un autre document n'adoptent jamais : elle
  //    ne garde donc que ce qu'elle a elle-même retenu (contre-essai du 17/12/2026 : avant, ses clés sans document étaient reprises par le document suivant).
  //  - Reprise d'une mémoire d'avant ce changement : la première lecture d'un document adopte la valeur de l'ancienne clé, qui est alors RETIRÉE (un second document ne peut plus
  //    l'adopter : une seule reprise). Une session sans document connu ne lit que sa propre mémoire : l'ancienne clé attend un document connu.
  const UNKNOWN_DOCUMENT = '_sans-document';
  let documentKey = '';
  function setDocumentKey(id) { documentKey = id == null ? '' : String(id).replace(/[^A-Za-z0-9_.-]/g, ''); return documentKey; }
  const getDocumentKey = () => documentKey;
  // L'identifiant du document d'après l'adresse de son API (« …/api/docs/<id> ») ; '' si elle n'a pas cette forme.
  const documentIdOf = baseUrl => { const found = /\/docs\/([^/?#]+)\/?(?:[?#].*)?$/.exec(String(baseUrl || '')); return found ? found[1] : ''; };
  async function resolveDocumentKey(docApi, timeoutMs) {
    try {
      const wait = new Promise((resolve, reject) => setTimeout(() => reject(new Error('délai dépassé')), timeoutMs || 5000));
      const token = await Promise.race([docApi.getAccessToken({ readOnly: true }), wait]);
      return setDocumentKey(documentIdOf(token && token.baseUrl));
    } catch (err) {
      console.warn('Identifiant du document illisible, la mémoire du navigateur reste à part (« document inconnu », jamais reprise par un autre document) :', err && err.message);
      return setDocumentKey('');
    }
  }
  const scopedKey = base => `${base}:${documentKey || UNKNOWN_DOCUMENT}`;
  function storageGet(base) {
    try {
      const own = global.localStorage.getItem(scopedKey(base));
      if (own !== null || !documentKey) return own;   // document inconnu : seulement sa propre mémoire (l'ancienne clé attend un document connu)
      const legacy = global.localStorage.getItem(base);
      if (legacy === null) return null;
      global.localStorage.setItem(scopedKey(base), legacy);
      global.localStorage.removeItem(base);
      return legacy;
    } catch (err) { return null; }
  }
  function storageSet(base, value) { try { global.localStorage.setItem(scopedKey(base), value); return true; } catch (err) { return false; } }
  function storageRemove(base) { try { global.localStorage.removeItem(scopedKey(base)); } catch (err) { /* stockage bloqué : rien à retirer */ } }

  // Numéro de la ligne de préférences de la personne (Preferences_Widget), retenu dans le navigateur : une seule clé par document pour toutes les pages (Kanban, To Do,
  // Administratif, Installation, Dashboard, Annuaire, Instances), donc une seule ligne par personne.
  const PREFS_ROWID_STORAGE_KEY = 'suiviProjetInnovationS:prefsRowId';
  function getCachedPrefsRowId() {
    const raw = storageGet(PREFS_ROWID_STORAGE_KEY);
    return raw ? Number(raw) : null;
  }
  function setCachedPrefsRowId(id) { storageSet(PREFS_ROWID_STORAGE_KEY, String(id)); /* stockage bloqué : tant pis, pas de persistance entre sessions */ }
  // Adresse de la personne quand le widget la connaît déjà (page To Do) ; '' sinon : le widget ne sait pas la lire seul (voir page-todo.js).
  const knownEmail = () => {
    const known = global.CoreAccess && typeof global.CoreAccess.identity === 'function' ? global.CoreAccess.identity() : null;
    return known && known.email ? String(known.email).trim().toLowerCase() : '';
  };
  // La ligne de préférences de la personne dans `rows` (lecture de Preferences_Widget) : celle dont le numéro est retenu pour CE document, ou null (première utilisation : la page crée
  // sa ligne). Une ligne dont l'adresse (Email_utilisateur, posée par Grist) n'est pas celle de la personne, quand celle-ci est connue, n'est jamais reprise : ce serait celle d'une autre personne.
  function findCachedPrefsRow(rows) {
    const id = getCachedPrefsRowId();
    const row = id != null && Array.isArray(rows) ? rows.find(item => Number(item.id) === id) : null;
    if (!row) return null;
    const mine = knownEmail(), theirs = String(row.Email_utilisateur == null ? '' : row.Email_utilisateur).trim().toLowerCase();
    return mine && theirs.includes('@') && mine !== theirs ? null : row;
  }

  // LA création de la ligne de préférences de la personne (Preferences_Widget) : un seul endroit pour toutes les pages (audit M1, 17/12/2026 : chaque page
  // avait sa copie du « cherche la ligne retenue, sinon AddRecord », donc deux créations possibles à la suite, et deux onglets ouverts en même temps en créaient
  // chacun une). `rows` = la table déjà lue par la page. Rend { id, row, created } : `row` = la ligne trouvée (null si elle vient d'être créée : aucun champ à lire).
  // Une création en cours est attendue, jamais doublée ; une ligne créée pendant cette session est reconnue même si `rows` a été lu avant.
  let prefsRowCreation = null;
  const prefsRowsCreated = new Set();
  function resetPrefsRowSession() { prefsRowCreation = null; prefsRowsCreated.clear(); } // pour les tests : un nouveau document, rien de connu
  async function ensurePrefsRow(rows, table) {
    const tableId = table || 'Preferences_Widget';
    const cachedId = getCachedPrefsRowId();
    const found = findCachedPrefsRow(rows); // celle de CE document, et jamais celle d'une autre personne (audit M2)
    if (found) return { id: found.id, row: found, created: false };
    if (cachedId != null && prefsRowsCreated.has(cachedId)) return { id: cachedId, row: null, created: false };
    if (!prefsRowCreation) {
      prefsRowCreation = (async () => {
        const result = await global.CoreGrist.gristInstance.docApi.applyUserActions([['AddRecord', tableId, null, {}]]);
        global.CoreGrist.invalidateTable(tableId); // la ligne vient d'être ajoutée : la prochaine lecture partagée doit la contenir
        const id = extractAddedRecordId(result);
        if (id != null) { prefsRowsCreated.add(id); setCachedPrefsRowId(id); }
        return id;
      })().finally(() => { prefsRowCreation = null; });
      const id = await prefsRowCreation;
      return { id, row: null, created: true };
    }
    const id = await prefsRowCreation;
    return { id, row: null, created: false };
  }

  function gristDateToInput(value) {
    if (!value) return '';
    const date = new Date(Number(value) * 1000);
    if (Number.isNaN(date.getTime())) return '';
    return date.toISOString().slice(0, 10);
  }

  // Libellé d'une ligne OPE (table Lignes_OPE) : son numéro ; tant qu'elle n'en a pas (ligne dont on sait seulement
  // où elle sera ouverte, demande d'Antoine du 12/11/2026), « N° à venir » suivi de la structure d'installation.
  function opeLabel(ligne) {
    if (!ligne) return '';
    const numero = ligne.N_OPE == null ? '' : String(ligne.N_OPE).trim();
    if (numero) return numero;
    const chez = ligne.installe_chez && typeof ligne.installe_chez === 'object' ? ligne.installe_chez.id : ligne.installe_chez;
    const structures = chez && global.CoreState && typeof global.CoreState.getTable === 'function' ? (global.CoreState.getTable('Structures') || []) : [];
    const structure = chez ? findById(structures, chez) : null;
    const nom = structure ? String(structure.Acronyme || structure.Nom_Complet || '').trim() : '';
    return nom ? 'N° à venir · ' + nom : 'N° à venir';
  }

  function escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, char => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    })[char]);
  }

  function formatCurrency(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return '0 €';
    const [integer, decimals] = number.toFixed(2).split('.');
    const formattedInteger = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    return `${formattedInteger}${decimals === '00' ? '' : `,${decimals}`} €`;
  }

  // applyUserActions() resolves to { actionNum, retValues: [...] }, one entry per
  // action; an AddRecord's retValue is the new row's plain numeric id. This walks a
  // response defensively (nested arrays/objects, alternate key names) so callers don't
  // have to assume one exact shape.
  function extractAddedRecordId(response) {
    function visit(value, depth) {
      if (depth > 8 || value == null) return null;
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
      if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value)) && Number(value) > 0) return Number(value);
      if (Array.isArray(value)) {
        for (const item of value) {
          const id = visit(item, depth + 1);
          if (id != null) return id;
        }
        return null;
      }
      if (typeof value !== 'object') return null;
      for (const key of ['id', 'rowId', 'rowID']) {
        const id = visit(value[key], depth + 1);
        if (id != null) return id;
      }
      for (const key of ['ids', 'retValues', 'result', 'results']) {
        const id = visit(value[key], depth + 1);
        if (id != null) return id;
      }
      return null;
    }
    return visit(response, 0);
  }

  // Branche Flèches/Entrée/Échap sur un champ de recherche + sa liste de suggestions
  // (le motif ".cp-ref" répété dans project-modal.js, poste-modal.js, person-modal.js).
  // `list` est le conteneur stable des boutons <button> ; son innerHTML est reconstruit
  // à chaque frappe par le render() de l'appelant, donc on relit toujours les boutons
  // au moment de la touche plutôt que de les mettre en cache.
  function wireRefListKeyNav(input, list) {
    const items = () => Array.from(list.querySelectorAll('button'));
    const setActive = index => {
      const all = items();
      all.forEach(b => b.classList.remove('is-active'));
      if (index >= 0 && index < all.length) {
        all[index].classList.add('is-active');
        all[index].scrollIntoView({ block: 'nearest' });
      }
    };
    input.addEventListener('keydown', event => {
      if (list.classList.contains('cp-hidden')) return;
      const all = items();
      if (!all.length) return;
      const activeIndex = all.findIndex(b => b.classList.contains('is-active'));
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActive((activeIndex + 1) % all.length);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActive((activeIndex - 1 + all.length) % all.length);
      } else if (event.key === 'Enter') {
        if (activeIndex >= 0) {
          event.preventDefault();
          all[activeIndex].click();
        }
      } else if (event.key === 'Escape') {
        list.classList.add('cp-hidden');
      }
    });
  }

  // Index « clé -> ligne » d'un tableau de lignes, mémorisé par tableau (WeakMap) : remplace les
  // `rows.find(row => String(row.id) === String(id))` des pages, qui parcouraient toute la table à
  // chaque étiquette d'une carte (O(projets x lignes) à chaque rendu). Premier gagnant en cas de
  // doublon, comme find(). Les tables du widget sont remplacées en bloc à chaque rechargement
  // (CoreState.setTable) : un nouveau tableau = un nouvel index ; la longueur et la dernière ligne
  // sont vérifiées au cas où un tableau serait modifié sur place (ajout, retrait).
  const rowIndexes = new WeakMap();
  const NO_ROWS = new Map();
  function indexBy(rows, name, keyOf) {
    if (!Array.isArray(rows)) return NO_ROWS;
    let byName = rowIndexes.get(rows);
    if (!byName) { byName = new Map(); rowIndexes.set(rows, byName); }
    const last = rows.length ? rows[rows.length - 1] : undefined;
    let entry = byName.get(name);
    if (!entry || entry.length !== rows.length || entry.last !== last) {
      const map = new Map();
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (row == null) continue;
        const key = String(keyOf(row));
        if (!map.has(key)) map.set(key, row);
      }
      entry = { length: rows.length, last, map };
      byName.set(name, entry);
    }
    return entry.map;
  }
  const idKey = row => row.id;
  function findById(rows, id) { return indexBy(rows, 'id', idKey).get(String(id)); }

  // Liste de libellés rangée dans une cellule de texte (filtres Programme / Instance retenus par utilisateur, DOM compris) :
  // « A,B » — lisible dans Grist et compatible avec les préférences déjà enregistrées — tant qu'aucun libellé ne contient de
  // virgule, sinon un tableau JSON ["Programme B, volet 2","A"]. Avec une simple virgule comme séparateur, « Programme B, volet 2 »
  // se lisait comme deux choix (« Programme B » et « volet 2 ») : le filtre ne trouvait plus aucun projet. La lecture accepte les deux
  // formes ; un texte qui n'est pas un tableau JSON valide reste lu comme une liste séparée par des virgules.
  function encodeList(values) {
    const list = (values || []).map(value => String(value));
    return list.some(value => value.includes(',')) ? JSON.stringify(list) : list.join(',');
  }
  function decodeList(value) {
    const raw = value == null ? '' : String(value).trim();
    if (raw.startsWith('[')) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.map(item => String(item).trim()).filter(Boolean);
      } catch (err) { /* pas du JSON : liste séparée par des virgules */ }
    }
    return raw.split(',').map(item => item.trim()).filter(Boolean);
  }

  // Appelle `fn` une fois que les appels se sont arrêtés pendant `delay` ms (derniers arguments).
  // cancel() abandonne l'appel en attente, flush() l'exécute tout de suite. Sert aux champs de
  // recherche : chaque frappe écrivait la préférence dans Grist (une action enregistrée et
  // diffusée à chaque lettre) ; seule la dernière valeur est utile.
  function debounce(fn, delay) {
    let timer = null, pendingArgs = null;
    const run = () => { timer = null; const args = pendingArgs; pendingArgs = null; if (args) fn(...args); };
    const debounced = (...args) => { pendingArgs = args; clearTimeout(timer); timer = setTimeout(run, delay); };
    debounced.cancel = () => { clearTimeout(timer); timer = null; pendingArgs = null; };
    debounced.flush = () => { if (timer !== null) { clearTimeout(timer); run(); } };
    return debounced;
  }

  // Nom d'un projet à l'écran (règle d'Antoine, 07/12 : « le nom d'un projet affiché = l'ACRONYME partout ; le titre complet s'ouvre dans la modale ») : l'acronyme, à défaut le titre
  // complet, à défaut `fallback`. Les blancs de bord sont retirés : un acronyme fait d'espaces n'est pas un acronyme (la carte affichait un bouton sans nom). Une seule règle pour
  // toutes les pages : chacune avait la sienne (« Sans acronyme » ici, le titre là, l'identifiant ailleurs).
  const trimmed = value => (value == null ? '' : String(value)).trim();
  function projectName(project, fallback) { const p = project || {}; return trimmed(p.Acronyme) || trimmed(p.Projet) || (fallback === undefined ? '' : fallback); }
  // Table que le document n'a PLUS (la table Notifications, supprimée par Antoine le 08/12/2026) : le widget ne la recrée jamais ; il le dit en une ligne et propose
  // l'onglet voisin à la place des volets vides. `action` : { label, attr } (attr : l'attribut data-… que la page écoute).
  function tableAbsent(name) { return !!(global.CoreGrist && typeof global.CoreGrist.tableAbsent === 'function' && global.CoreGrist.tableAbsent(name)); }
  function absentTableNotice(name, action) {
    return `<div class="absent-table"><p class="absent-table-text"><strong>Table ${escapeHtml(name)} absente.</strong> Cet onglet n'a plus de données.</p>` +
      `<button type="button" class="absent-table-btn" ${action.attr}>${escapeHtml(action.label)}</button></div>`;
  }
  // Un lien saisi à la main ou écrit directement dans Grist (lien d'une convention, dossier d'un point d'ODJ…) : seuls http(s) sont ouvrables. Une valeur comme « javascript:… »,
  // « data:… » ou « file:… » ne devient jamais un href ni une adresse ouverte (audit du 15/12/2026, M13 : deux pages n'appliquaient pas la même règle). Une seule fonction pour toutes les pages.
  // Rend { value: adresse complète } (vide si la valeur est vide) ou { error: raison } ; « monserveur/doc » reçoit https://, « monserveur:8080/doc » est un hôte:port, pas un schéma.
  function normalizeLink(raw) {
    const value = raw == null ? '' : String(raw).trim();
    if (!value) return { value: '' };
    const withScheme = /^[a-z][a-z0-9+.-]*:(?!\d+(?:[/?#]|$))/i.test(value) ? value : `https://${value}`;
    let url;
    try { url = new URL(withScheme); } catch (err) { return { error: 'Lien invalide' }; }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return { error: 'Seuls les liens http(s) sont acceptés' };
    return { value: url.href };
  }
  // L'adresse à ouvrir, ou '' quand elle n'est pas un lien http(s) sûr : à utiliser partout où une valeur de Grist devient un href ou un window.open.
  const safeLink = raw => normalizeLink(raw).value || '';

  // Griser un bouton (ou un champ) en disant POURQUOI au survol, et le rendre quand la raison tombe (lot 2 de l'audit d'interface, 23/12/2026 : « Écrire 37 actions dans Grist » était grisé sans un mot). L'infobulle
  // d'origine revient avec le bouton. Un seul rendu, dans style.css ; garde-fou : tests/suite-grise.js et la règle `grise` du parcours.
  const BUSY = 'Enregistrement en cours';
  function greyOut(control, reason) {
    if (!control) return;
    // Un bouton déjà grisé dans le HTML de la page : son infobulle est une raison, pas son infobulle d'origine.
    const own = control.dataset.greyTitle !== undefined ? control.dataset.greyTitle : (control.disabled ? '' : control.getAttribute('title') || '');
    control.disabled = !!reason;
    if (reason) { control.dataset.greyTitle = own; control.title = reason; return; }
    delete control.dataset.greyTitle;
    if (own) control.title = own; else control.removeAttribute('title');
  }

  global.CoreUtils = { greyOut, BUSY, tableAbsent, absentTableNotice, trimmed, projectName, debugEnabled, indexBy, findById, debounce, encodeList, decodeList, debugLog, debugError, showToast, toastFailure, showErrorBox, failureReason, getCachedPrefsRowId, setCachedPrefsRowId, ensurePrefsRow, resetPrefsRowSession, gristDateToInput, opeLabel, escapeHtml, formatCurrency, extractAddedRecordId, wireRefListKeyNav, normalizeLink, safeLink, setDocumentKey, getDocumentKey, documentIdOf, resolveDocumentKey, scopedKey, storageGet, storageSet, storageRemove, findCachedPrefsRow };
})(window);
