/* =========================================================
   CORE — PIÈCES JOINTES GRIST (colonnes de type Attachments)
   =========================================================
   Partagé par la modale projet (liste en lecture) et la page Administratif
   (téléverser / afficher / télécharger / retirer la convention en PDF).

   Une colonne Attachments est une ReferenceList vers la table système _grist_Attachments :
   valeur brute ['L', id1, id2, ...], 0 ou absente quand elle est vide. Le nom du fichier
   vient de _grist_Attachments.fileName ; le contenu se lit et s'envoie par l'API REST du
   document, avec un jeton d'accès (getAccessToken).

   Deux jetons, pour deux usages (audit E6, 17/12/2026) :
    - LIRE un fichier (adresse ?auth=…, que le navigateur garde dans son historique, ses journaux et
      les en-têtes) : un jeton en LECTURE SEULE d'abord, vérifié par une requête HEAD ; le jeton qui
      porte le vrai rôle n'est demandé que si Grist le refuse. Un jeton readOnly:true est en effet
      plafonné côté serveur au rôle Lecteur (AccessTokenCredential.docAuth, grist-core) : une règle
      d'accès qui limite une pièce jointe à Éditeur/Propriétaire (le cas du document d'Antoine,
      03/11/2026) répond 403/404 à ce jeton, et le téléchargement retombe alors sur le jeton qui
      porte le vrai rôle, comme avant. Rien ne casse, mais un jeton d'écriture n'apparaît plus dans
      une adresse là où la lecture suffit.
    - ENVOYER un fichier (POST) : readOnly:false, le droit d'édition est de toute façon exigé.
   Les jetons durent quelques minutes et ne sont jamais stockés en dehors de la mémoire. */
(function (global) {
  'use strict';

  const text = value => value == null ? '' : String(value);

  // Numéros des pièces jointes d'une cellule : ['L', 3, 4] → [3, 4] ; 0, null ou vide → [].
  function ids(value) {
    if (!Array.isArray(value)) return [];
    return value.filter(v => v !== 'L' && Number.isFinite(Number(v)) && Number(v) > 0).map(Number);
  }
  // Forme attendue par Grist pour une colonne Attachments / ReferenceList.
  const encode = list => ['L', ...list];

  // ── Noms de fichier ────────────────────────────────────────────────────────────────
  // Lus à la demande dans la table système _grist_Attachments, jamais chargée par
  // CoreGrist.loadAllTables() (qui ne couvre que les tables métier). loadMeta() ne garde rien
  // au-delà de l'appel en cours : la modale projet veut une table toujours à jour à chaque
  // ouverture, et les deux champs (Notification, Convention) la demandent au même instant.
  let metaInFlight = null;
  function loadMeta() {
    if (metaInFlight) return metaInFlight;
    const request = (async () => {
      const api = global.CoreGrist?.gristInstance;
      const meta = new Map();
      if (api) {
        try {
          const table = await api.docApi.fetchTable('_grist_Attachments');
          (table.id || []).forEach((id, i) => meta.set(id, text(table.fileName?.[i])));
        } catch (err) {
          // Déjà consigné par le diagnostic d'accès (fetchTable instrumenté) : les noms de fichiers ne s'afficheront pas.
          console.warn('Lecture des pièces jointes impossible :', global.CoreAccess ? global.CoreAccess.reason(err, { op: 'read', table: '_grist_Attachments' }) : err.message);
        }
      }
      return meta;
    })();
    metaInFlight = request;
    const release = () => { if (metaInFlight === request) metaInFlight = null; };
    request.then(release, release);
    return request;
  }

  // Cache des noms pour la page Administratif, qui redessine toutes ses cartes à chaque
  // interaction : sans lui, chaque rendu relirait _grist_Attachments. Un numéro de pièce jointe
  // ne change jamais de nom ; seuls les numéros inconnus déclenchent une lecture, et un numéro
  // introuvable (pièce jointe supprimée) n'est pas redemandé avant une minute.
  const names = new Map();
  const missingSince = new Map();
  const MISSING_RETRY_MS = 60 * 1000;
  const nameOf = id => names.get(Number(id)) || '';
  const rememberName = (id, name) => { if (text(name)) names.set(Number(id), text(name)); };
  async function ensureNames(wanted) {
    const now = Date.now();
    const unknown = ids(['L', ...wanted]).filter(id => !names.has(id) && !(missingSince.has(id) && now - missingSince.get(id) < MISSING_RETRY_MS));
    if (!unknown.length) return false;
    const meta = await loadMeta();
    unknown.forEach(id => {
      if (meta.get(id)) { names.set(id, meta.get(id)); missingSince.delete(id); }
      else missingSince.set(id, Date.now());
    });
    return true;
  }

  // ── Jetons d'accès à l'API REST du document ────────────────────────────────────────
  const TOKEN_REUSE_MS = 10 * 60 * 1000;
  const PROBE_TIMEOUT_MS = 8000;
  const caches = { full: null, read: null };
  async function tokenOf(kind) {
    const api = global.CoreGrist?.gristInstance;
    if (!api) throw new Error('Grist non disponible');
    const cached = caches[kind];
    if (cached && Date.now() < cached.until) return cached.value;
    const value = await api.docApi.getAccessToken({ readOnly: kind === 'read' });
    const ttl = Number(value && value.ttlMsecs);
    caches[kind] = { value, until: Date.now() + Math.min(TOKEN_REUSE_MS, Number.isFinite(ttl) && ttl > 0 ? Math.max(0, ttl - 60 * 1000) : TOKEN_REUSE_MS) };
    return value;
  }
  // Jeton qui porte le vrai rôle de la personne : l'envoi d'un fichier, et le repli quand la lecture seule est refusée.
  const getToken = () => tokenOf('full');
  const getReadToken = () => tokenOf('read');

  // Quel jeton lit quel fichier : retenu par fichier et par cellule pour ne sonder qu'une fois (dix minutes, comme le jeton).
  const readDecisions = new Map();
  const decisionKey = (id, cell) => [id, cell && cell.tableId, cell && cell.colId, cell && cell.rowId].join('|');

  // Le jeton en lecture seule lit-il ce fichier ? Requête HEAD sans cookie. Un refus (401/403/404 : la règle d'accès limite le fichier à un rôle plus haut),
  // une erreur réseau ou une réponse trop lente : non, le jeton complet prend le relais (le comportement d'avant).
  async function readTokenWorks(token, id, cell) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS) : null;
    try {
      const response = await global.fetch(downloadUrl(token, id, cell), { method: 'HEAD', credentials: 'omit', signal: controller ? controller.signal : undefined });
      return !!response && response.ok;
    } catch (err) {
      return false;
    } finally { if (timer) clearTimeout(timer); }
  }

  // Le jeton à mettre dans l'adresse d'un fichier à LIRE ou à télécharger : lecture seule quand Grist l'accepte, sinon le jeton complet.
  async function downloadToken(id, cell) {
    const key = decisionKey(id, cell), known = readDecisions.get(key);
    if (known && Date.now() < known.until && known.full) return getToken();
    let read = null;
    try { read = await getReadToken(); } catch (err) { /* jeton en lecture seule refusé : repli sur le jeton complet */ }
    if (read && ((known && Date.now() < known.until) || await readTokenWorks(read, id, cell))) {
      readDecisions.set(key, { until: Date.now() + TOKEN_REUSE_MS, full: false });
      return read;
    }
    readDecisions.set(key, { until: Date.now() + TOKEN_REUSE_MS, full: true });
    return getToken();
  }

  // Adresse d'une pièce jointe. `cell` ({ tableId, colId, rowId }) permet à Grist de prouver
  // l'accès directement sur cette cellule plutôt que de chercher dans tout le document.
  // `inline` : affichage dans le navigateur (le PDF s'ouvre) au lieu d'un téléchargement forcé.
  function downloadUrl(token, id, cell, { inline = false } = {}) {
    const cellParams = cell ? `&tableId=${encodeURIComponent(cell.tableId)}&colId=${encodeURIComponent(cell.colId)}&rowId=${encodeURIComponent(cell.rowId)}` : '';
    return `${token.baseUrl}/attachments/${id}/download?auth=${encodeURIComponent(token.token)}${cellParams}${inline ? '&inline=1' : ''}`;
  }

  // Dirige la fenêtre déjà ouverte vers `url` ; si elle n'existe pas (fenêtre bloquée) ou refuse la
  // navigation (autre origine), en ouvre une nouvelle.
  function go(win, url) {
    if (win) { try { win.location.href = url; return; } catch (err) { /* navigation refusée : nouvelle fenêtre */ } }
    global.open(url, '_blank');
  }
  // La fenêtre est ouverte tout de suite (geste de la personne) pour que le navigateur ne la bloque
  // pas ; le jeton et le fichier n'arrivent qu'ensuite.
  function openWindow(message) {
    const win = global.open('', '_blank');
    if (win) {
      try { win.opener = null; } catch (err) { /* fenêtre d'une autre origine : sans importance */ }
      try { win.document.title = message; win.document.body.textContent = message; } catch (err) { /* fenêtre d'une autre origine */ }
    }
    return win;
  }
  const fail = (win, err) => {
    if (win) win.close();
    if (global.CoreUtils) global.CoreUtils.toastFailure(err, 'Ouverture impossible', { what: 'ouverture d\'une pièce jointe', table: '_grist_Attachments' });
  };

  // Télécharge une pièce jointe : nouvel onglet dirigé vers l'adresse de Grist, qui force le
  // téléchargement (Content-Disposition: attachment) sous le vrai nom du fichier.
  function open(id, cell, options) {
    const win = openWindow('Téléchargement en cours… vous pouvez fermer cet onglet.');
    return downloadToken(id, cell).then(token => go(win, downloadUrl(token, id, cell, options))).catch(err => fail(win, err));
  }

  // Octets d'une pièce jointe (GET avec le jeton). L'API répond en CORS à toute origine non Grist
  // (Access-Control-Allow-Origin: *), à condition de ne pas envoyer de cookie : credentials:'omit'.
  // Sert à la visionneuse de PDF du widget (js/components/pdf-viewer.js) : une adresse de pièce jointe
  // de Grist ne s'affiche pas dans le navigateur (en-tête « Content-Security-Policy: sandbox », et
  // téléchargement forcé selon la version), il faut donc lire le fichier soi-même pour l'afficher.
  // Les erreurs disent ce qui s'est passé (réseau, droits, introuvable) : elles sont affichées telles
  // quelles dans la visionneuse. Grist répond 404 quand la règle d'accès refuse la lecture.
  async function fetchBytes(id, cell) {
    const key = decisionKey(id, cell), known = readDecisions.get(key);
    const get = async token => {
      try {
        return await global.fetch(downloadUrl(token, id, cell), { credentials: 'omit' });
      } catch (err) {
        throw new Error('lecture impossible, vérifiez la connexion');
      }
    };
    let response = null;
    // Lecture seule d'abord (sauf si Grist l'a déjà refusée pour ce fichier) ; refusée (401/403/404), le jeton complet reprend, comme avant.
    if (!(known && Date.now() < known.until && known.full)) {
      let read = null;
      try { read = await getReadToken(); } catch (err) { /* repli sur le jeton complet */ }
      if (read) {
        response = await get(read);
        if (response.ok) readDecisions.set(key, { until: Date.now() + TOKEN_REUSE_MS, full: false });
        else if ([401, 403, 404].includes(response.status)) { readDecisions.set(key, { until: Date.now() + TOKEN_REUSE_MS, full: true }); response = null; }
      }
    }
    if (!response) response = await get(await getToken());
    if (!response.ok) {
      if (response.status === 401 || response.status === 403 || response.status === 404) throw new Error(`pièce jointe introuvable ou accès refusé (HTTP ${response.status})`);
      throw new Error(`HTTP ${response.status}`);
    }
    return new Uint8Array(await response.arrayBuffer());
  }

  // Envoie un fichier dans le document (POST multipart, champ « upload », droit d'édition requis) :
  // numéros des pièces jointes créées. Le fichier n'est rattaché à aucune cellule ici : c'est à
  // l'appelant d'écrire ces numéros dans la colonne.
  async function upload(file) {
    const { token, baseUrl } = await getToken();
    const form = new FormData();
    form.append('upload', file, file.name);
    let response;
    try {
      response = await global.fetch(`${baseUrl}/attachments?auth=${encodeURIComponent(token)}`, {
        method: 'POST', body: form, credentials: 'omit', headers: { 'X-Requested-With': 'XMLHttpRequest' }
      });
    } catch (err) {
      throw new Error('envoi impossible, vérifiez la connexion');
    }
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) throw new Error('droit d\'édition requis pour ajouter un fichier');
      if (response.status === 413) throw new Error('fichier trop volumineux');
      throw new Error(`HTTP ${response.status}`);
    }
    let created;
    try { created = await response.json(); } catch (err) { created = null; }
    if (!Array.isArray(created) || !created.length || !created.every(id => Number.isInteger(id) && id > 0)) throw new Error('réponse inattendue de Grist');
    return created;
  }

  // Remet à zéro les mémoires (noms, jeton) : utilisé par les tests entre deux cas, et sans danger ailleurs
  // (la prochaine demande relit simplement la table / redemande un jeton).
  function resetCaches() { names.clear(); missingSince.clear(); caches.full = null; caches.read = null; readDecisions.clear(); metaInFlight = null; }

  global.CoreAttachments = { ids, encode, loadMeta, nameOf, rememberName, ensureNames, getToken, getReadToken, downloadToken, downloadUrl, open, fetchBytes, upload, resetCaches };
}(window));
