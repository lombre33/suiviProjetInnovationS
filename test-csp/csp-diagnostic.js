/**
 * COPIE DE TEST DE LA POLITIQUE DE CONTENU (CSP) — à supprimer avec le dossier test-csp/ une fois la CSP validée en réel.
 *
 * (2e essai : script-src avec 'unsafe-eval', car l'API de Grist plante sans lui.)
 * Le widget réel (index.html) n'a PAS de CSP depuis l'incident du 03/12/2026 (elle l'empêchait de démarrer dans le vrai Grist, à cause
 * d'une 2e règle « default-src 'none' » d'origine inconnue). Cette page (test-csp/index.html) est le même widget, sous la CSP en liste blanche,
 * pour trouver CE QUI BLOQUE sans toucher au vrai widget.
 *
 * Ce script s'exécute en tout premier, avant le widget, et affiche en bas à gauche de la page un panneau « Diagnostic CSP » :
 *  - le contexte (adresse, navigateur, cadre ou page seule),
 *  - les balises et EN-TÊTES de politique réellement reçus par la page (c'est là qu'on verra une 2e politique),
 *  - chaque blocage : règle violée, adresse bloquée, fichier et ligne, et le TEXTE COMPLET de la politique qui a bloqué
 *    (`originalPolicy`) : si une 2e politique existe, son texte apparaît ici,
 *  - l'état de Grist (`window.grist`) et de l'écran de chargement du widget.
 * Le bouton « Copier » met tout le rapport dans le presse-papiers (ou le sélectionne dans la zone de texte).
 */
(function () {
  'use strict';

  const startedAt = Date.now();
  const violations = [];
  let headersText = '(en cours…)';
  let panel = null;
  let box = null;

  document.addEventListener('securitypolicyviolation', event => {
    violations.push({
      t: Date.now() - startedAt,
      directive: event.effectiveDirective || event.violatedDirective || '',
      blocked: event.blockedURI || '',
      source: (event.sourceFile || '') + (event.lineNumber ? ':' + event.lineNumber + ':' + (event.columnNumber || 0) : ''),
      disposition: event.disposition || '',
      policy: event.originalPolicy || '',
    });
    refresh();
  });

  function safe(fn, fallback) { try { return fn(); } catch (err) { return fallback === undefined ? '(' + err.message + ')' : fallback; } }

  function contextLines() {
    return [
      'Adresse : ' + location.href,
      'Navigateur : ' + navigator.userAgent,
      'Dans un cadre : ' + (window.top !== window ? 'oui' : 'non (page seule)'),
      'Origine du cadre parent : ' + safe(() => (location.ancestorOrigins && location.ancestorOrigins.length ? Array.from(location.ancestorOrigins).join(' > ') : '(non fournie par ce navigateur)')),
      'Page précédente (referrer) : ' + (document.referrer || '(vide)'),
      'readyState : ' + document.readyState + ' · ' + Math.round((Date.now() - startedAt) / 100) / 10 + ' s depuis le début',
    ];
  }

  function metaLines() {
    const metas = Array.from(document.querySelectorAll('meta[http-equiv]'));
    if (!metas.length) return ['(aucune balise meta http-equiv)'];
    return metas.map(m => m.getAttribute('http-equiv') + ' : ' + m.getAttribute('content'));
  }

  function gristLines() {
    const loading = document.getElementById('app-loading');
    const err = document.getElementById('error-text');
    return [
      'window.grist : ' + (window.grist ? 'présent' + (typeof window.grist.ready === 'function' ? ' (grist.ready disponible)' : '') : 'ABSENT'),
      'Écran « Chargement des données… » : ' + (loading ? (loading.hidden || loading.classList.contains('hidden') || getComputedStyle(loading).display === 'none' ? 'masqué (le widget a démarré)' : 'encore affiché') : '(absent)'),
      'Message d\'erreur du widget : ' + ((err && err.textContent.trim()) || '(aucun)'),
      'Scripts du widget chargés : ' + ['CoreUtils', 'CoreState', 'CoreGrist', 'SuiviApp'].map(n => n + ' ' + (window[n] ? 'oui' : 'NON')).join(', '),
    ];
  }

  function violationLines() {
    if (!violations.length) return ['(aucun blocage)'];
    const out = [];
    violations.forEach((v, i) => {
      out.push((i + 1) + '. [' + (v.t / 1000).toFixed(1) + ' s] règle « ' + v.directive + ' » · bloqué : ' + (v.blocked || '(inconnu)') + (v.source ? ' · par : ' + v.source : '') + (v.disposition ? ' · ' + v.disposition : ''));
      out.push('   politique qui a bloqué : ' + v.policy);
    });
    return out;
  }

  function report() {
    return [
      '=== Diagnostic CSP (copie de test) ===',
      ...contextLines(),
      '',
      '--- Balises de politique dans la page ---',
      ...metaLines(),
      '',
      '--- En-têtes reçus avec la page (politiques d\'en-tête) ---',
      headersText,
      '',
      '--- État de Grist et du widget ---',
      ...gristLines(),
      '',
      '--- Blocages (' + violations.length + ') ---',
      ...violationLines(),
    ].join('\n');
  }

  function refresh() { if (box) box.value = report(); if (panel) { const n = panel.querySelector('[data-n]'); if (n) n.textContent = violations.length + ' blocage' + (violations.length > 1 ? 's' : ''); } }

  function build() {
    if (panel || !document.body) return;
    panel = document.createElement('div');
    panel.setAttribute('role', 'region');
    panel.setAttribute('aria-label', 'Diagnostic CSP');
    panel.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:2147483000;width:min(760px,calc(100vw - 16px));background:#fff;color:#111;border:2px solid #b42318;border-radius:8px;font:12px/1.4 ui-monospace,Menlo,Consolas,monospace;box-shadow:0 4px 18px rgba(0,0,0,.3)';
    const bar = document.createElement('div');
    bar.style.cssText = 'display:flex;gap:8px;align-items:center;padding:6px 8px;background:#fdecea;border-radius:6px 6px 0 0';
    const title = document.createElement('strong');
    title.textContent = 'Diagnostic CSP (copie de test) · ';
    const count = document.createElement('span');
    count.setAttribute('data-n', '');
    const spacer = document.createElement('span');
    spacer.style.flex = '1';
    const copy = document.createElement('button');
    copy.type = 'button'; copy.textContent = 'Copier le rapport';
    const hide = document.createElement('button');
    hide.type = 'button'; hide.textContent = 'Réduire';
    [copy, hide].forEach(b => { b.style.cssText = 'font:inherit;padding:3px 8px;cursor:pointer'; });
    bar.append(title, count, spacer, copy, hide);
    box = document.createElement('textarea');
    box.readOnly = true;
    box.setAttribute('aria-label', 'Rapport de diagnostic');
    box.style.cssText = 'display:block;box-sizing:border-box;width:100%;height:min(46vh,380px);border:0;padding:8px;font:inherit;resize:vertical;white-space:pre;overflow:auto';
    panel.append(bar, box);
    document.body.appendChild(panel);
    copy.addEventListener('click', () => {
      box.focus(); box.select();
      const done = () => { copy.textContent = 'Copié'; setTimeout(() => { copy.textContent = 'Copier le rapport'; }, 2000); };
      const fallback = () => { try { if (document.execCommand('copy')) done(); else copy.textContent = 'Sélectionné : fais Ctrl+C'; } catch (err) { copy.textContent = 'Sélectionné : fais Ctrl+C'; } };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(box.value).then(done, fallback); else fallback();
    });
    hide.addEventListener('click', () => { const h = box.style.display === 'none'; box.style.display = h ? 'block' : 'none'; hide.textContent = h ? 'Réduire' : 'Agrandir'; });
    refresh();
  }

  // En-têtes de la page : une requête vers soi-même (même origine : tous les en-têtes sont lisibles).
  function loadHeaders() {
    if (!window.fetch) { headersText = '(fetch indisponible)'; return; }
    fetch(location.href, { cache: 'no-store', credentials: 'omit' }).then(res => {
      const lines = ['HTTP ' + res.status];
      res.headers.forEach((value, name) => { lines.push(name + ': ' + value); });
      headersText = lines.join('\n');
      return res.text().then(text => {
        const m = text.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)"/i);
        const shown = (document.querySelector('meta[http-equiv="Content-Security-Policy"]') || {}).content;
        if (m && shown !== undefined && m[1] !== shown) headersText += '\n\n!!! PAGE EN CACHE PÉRIMÉE : la politique affichée par ce cadre n\'est pas celle du serveur à l\'instant.\n    Politique du serveur : ' + m[1] + '\n    (rouvre l\'adresse avec « ?v=3 » à la fin pour forcer le rechargement)';
        else if (m) headersText += '\n\n(la politique affichée par ce cadre est bien celle du serveur)';
        refresh();
      });
    }).catch(err => { headersText = '(lecture impossible : ' + err.message + ')'; refresh(); });
  }

  function start() {
    build();
    loadHeaders();
    // L'état de Grist et du widget change pendant le démarrage : on rafraîchit un moment.
    [1000, 3000, 7000, 12000, 20000].forEach(ms => setTimeout(refresh, ms));
  }

  window.__cspDiag = { violations: () => violations.slice(), report };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
