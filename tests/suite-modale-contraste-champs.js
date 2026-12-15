/**
 * Non-regression suite GÉNÉRALE : dans la modale Projet, aucun champ n'a un texte de la couleur de son fond — 15/12/2026.
 *
 * Cas réel (Antoine, 15/12/2026, vu chez une collègue, non reproduit chez lui) : dans l'onglet « Budget et OPE », les cases des montants affichaient des chiffres BLANCS SUR BLANC.
 * Cause : l'API de widget de Grist (grist-plugin-api.js) pose `color-scheme: dark` sur <html> quand l'utilisateur a le thème sombre de Grist (ou « suivre le système » avec un
 * système sombre). Une case de saisie qui ne dit pas sa couleur de texte prend alors celle du navigateur (blanc en thème sombre), alors que le widget, lui, dessine son fond en
 * blanc : `.cp-fin input` fixait le fond et la bordure mais pas `color`. Chez Antoine (thème clair) rien ne se voit.
 *
 * Deux gardes, sur TOUS les champs de la modale (saisies, zones de texte, listes, cases de dates, chaque onglet, chaque état) :
 *  1. le thème sombre de Grist, posé exactement comme l'API le pose (<html style="color-scheme:dark">), ne change rien : le widget n'a qu'un thème clair ;
 *  2. même si le thème sombre atteignait la modale (extension de navigateur, `color-scheme` posé plus bas que <html>), AUCUN champ ne compte sur les couleurs par défaut du navigateur :
 *     texte et fond sont dits par la feuille de style, et le rapport de contraste du texte sur le fond reste d'au moins 4,5:1 (WCAG AA).
 * Un champ de plus (ou un état d'erreur de plus) est balayé sans qu'il faille y penser : la suite parcourt le DOM réel de la modale.
 */
(function () {
  'use strict';

  const modalEl = () => document.getElementById('cp-project-modal');
  const field = id => modalEl().querySelector('#cp-' + id);
  const save = () => modalEl().querySelector('[data-cp-save]').onclick();
  const toColumns = rows => {
    const cols = {};
    rows.forEach(r => Object.keys(r).forEach(k => { cols[k] = []; }));
    Object.keys(cols).forEach(k => { cols[k] = rows.map(r => (r[k] === undefined ? null : r[k])); });
    return cols;
  };
  async function loadFixtureState() {
    const tables = await window.CoreGrist.loadAllTables();
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
    return tables;
  }

  // Les feuilles de style du vrai index.html, dans le même ordre : le balayage voit la cascade réelle (pas une page de test à demi stylée).
  async function withStyles(run) {
    const html = await (await fetch('../index.html?contraste=' + Date.now())).text();
    const hrefs = [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('link[rel="stylesheet"]')].map(l => l.getAttribute('href'));
    const links = [];
    for (const href of hrefs) {
      await new Promise(resolve => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '../' + href + '?contraste=' + Date.now(); l.onload = l.onerror = resolve; document.head.appendChild(l); links.push(l); });
    }
    try { await run(); } finally { links.forEach(l => l.remove()); }
  }

  // Ce que fait grist-plugin-api.js à chaque changement de thème (ML) : un style en ligne sur <html>, jamais !important.
  const GRIST_DARK = on => {
    const root = document.documentElement;
    if (on) { root.style.setProperty('color-scheme', 'dark'); root.setAttribute('data-grist-appearance', 'dark'); root.setAttribute('data-grist-widget', 'true'); }
    else { root.style.removeProperty('color-scheme'); root.removeAttribute('data-grist-appearance'); root.removeAttribute('data-grist-widget'); }
  };

  // Couleurs calculées → [r, g, b, a].
  const parse = css => { const m = /rgba?\(([^)]+)\)/.exec(css || ''); if (!m) return [0, 0, 0, 0]; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
  const over = (top, under) => { const a = top[3] + under[3] * (1 - top[3]); if (!a) return [0, 0, 0, 0]; return [0, 1, 2].map(i => (top[i] * top[3] + under[i] * under[3] * (1 - top[3])) / a).concat(a); };
  // Fond réellement vu derrière le texte : on empile les fonds des ancêtres jusqu'à un fond opaque (la boîte de la modale est blanche).
  function backdrop(el) {
    const layers = [];
    for (let node = el; node && node.nodeType === 1; node = node.parentElement) layers.push(parse(getComputedStyle(node).backgroundColor));
    return layers.reduceRight((under, layer) => over(layer, under), [255, 255, 255, 1]);
  }
  const lum = ([r, g, b]) => { const [R, G, B] = [r, g, b].map(v => v / 255).map(c => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))); return 0.2126 * R + 0.7152 * G + 0.0722 * B; };
  const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
  const MIN_RATIO = 4.5;
  const describeEl = el => `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}${el.dataset && el.dataset.fin ? `[data-fin=${el.dataset.fin}]` : ''}`;

  // Tout champ visible : saisie (hors case à cocher et bouton), zone de texte, liste.
  const isField = el => (el.matches('textarea, select') || (el.matches('input') && !/^(checkbox|radio|button|submit|hidden|file|range|color)$/.test(el.type))) && el.getClientRects().length > 0;
  const TABS = ['general', 'porteurs', 'dates', 'budget', 'conventions'];
  function offenders(label) {
    const found = [];
    TABS.forEach(tab => {
      modalEl()._setActiveTab(tab);
      modalEl().querySelectorAll('input, textarea, select').forEach(el => {
        if (!isField(el)) return;
        const style = getComputedStyle(el);
        const text = parse(style.color), back = backdrop(el);
        const r = ratio(over(text, back), back);
        if (r < MIN_RATIO) found.push(`${label} · ${tab} · ${describeEl(el)} : texte ${style.color} sur ${style.backgroundColor} = ${r.toFixed(2)}:1`);
      });
    });
    return found;
  }
  // Un message ou un bandeau d'erreur est lu comme un champ : son texte ne doit pas se fondre dans son fond (3:1 au moins : « lisible », pas seulement conforme à la lettre du AA).
  // Détecté par ce qu'il EST (rôle alerte, champ invalide, classe qui dit une alerte), pas par une liste de noms : un état d'erreur de plus est balayé sans y penser.
  const MIN_RATIO_MESSAGE = 3;
  const ERROR_CLASS = /(^|[-_])(warn|warning|issue|error|bad|ko|danger|missing|invalid|alert)($|[-_])/;
  const isErrorState = el => !!el.closest('[role="alert"], [aria-invalid="true"], [data-dp-bad], .cp-error, .cp-conv, #cp-project-warning') ||
    [...el.classList].some(c => ERROR_CLASS.test(c)) || (el.parentElement && el.parentElement !== modalEl() && isErrorState(el.parentElement));
  const hasOwnText = el => [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
  function messageOffenders(label) {
    const found = [];
    let seen = 0;
    TABS.forEach(tab => {
      modalEl()._setActiveTab(tab);
      modalEl().querySelectorAll('*').forEach(el => {
        if (!el.getClientRects().length || el.matches('input, textarea, select, option, script, style') || !hasOwnText(el) || !isErrorState(el)) return;
        seen++;
        const style = getComputedStyle(el);
        const back = backdrop(el);
        const r = ratio(over(parse(style.color), back), back);
        if (r < MIN_RATIO_MESSAGE) found.push(`${label} · ${tab} · ${describeEl(el)} « ${el.textContent.trim().slice(0, 30)} » : texte ${style.color} sur fond ${back.map(Math.round).join(',')} = ${r.toFixed(2)}:1`);
      });
    });
    return { found, seen };
  }
  const fieldCount = () => {
    let n = 0;
    TABS.forEach(tab => { modalEl()._setActiveTab(tab); n += [...modalEl().querySelectorAll('input, textarea, select')].filter(isField).length; });
    return n;
  };

  // Des chiffres dans toutes les cases du budget et des textes dans les champs : un champ vide ne montre que son texte indicatif, ce n'est pas ce qu'on veut balayer.
  function fillEverything() {
    modalEl().querySelectorAll('[data-fin]').forEach((input, index) => { input.value = String(1000 * (index + 1)); input.dispatchEvent(new Event('input', { bubbles: true })); });
    modalEl().querySelectorAll('input[type="text"]:not([data-fin]):not([readonly]), textarea').forEach(el => { if (!el.value) { el.value = 'Texte saisi'; el.dispatchEvent(new Event('input', { bubbles: true })); } });
  }

  // Les états à balayer : la modale vide à la création, après un enregistrement refusé (rouge, tout est signalé), en modification avec son bandeau orange (champs manquants, dates fausses).
  const STATES = [
    ['création', async () => { window.ProjectModal.open(); fillEverything(); }],
    ['création refusée (rouge)', async () => {
      window.ProjectModal.open();
      const date = field('Date_debut_Projet'); date.value = '15/01'; date.dispatchEvent(new Event('input', { bubbles: true })); date.dispatchEvent(new Event('focusout', { bubbles: true }));
      await save();
      assertTrue(modalEl().querySelector('#cp-project-error').textContent.length > 0, 'le refus de la création est affiché');
      fillEverything();
    }],
    ['modification avec bandeau orange', async () => {
      const tables = await window.CoreGrist.loadAllTables();
      window.ProjectModal.open({ ...tables.Projets.find(p => p.Acronyme === 'CONVENTIX'), Description_rapide_projet: '', Action_Ligne_OPE_a_faire: '', c2026_M10_Fonctionnement: 0 });
      fillEverything();
      const date = field('Date_debut_Projet'); date.value = '15/01'; date.dispatchEvent(new Event('input', { bubbles: true })); date.dispatchEvent(new Event('focusout', { bubbles: true }));
      await save();
      modalEl().classList.remove('cp-hidden');
    }]
  ];

  describe('Modale Projet — jamais de texte de la couleur du fond, thème sombre de Grist compris (15/12/2026)', function () {
    it('le widget garde son thème clair quand Grist pose le thème sombre sur <html> (style en ligne), et le dit à tout le document', async function () {
      await withStyles(async () => {
        GRIST_DARK(true);
        try {
          assertEqual(document.documentElement.style.getPropertyValue('color-scheme'), 'dark', 'point de départ : Grist a posé le thème sombre, comme l\'API le fait');
          const scheme = getComputedStyle(document.documentElement).colorScheme; // « light only » selon le navigateur qui écrit la valeur
          assertTrue(/\blight\b/.test(scheme) && /\bonly\b/.test(scheme) && !/dark/.test(scheme), `le widget reste en thème clair, seulement (feuille de style !important) : « ${scheme} »`);
          const probe = document.createElement('input');
          document.body.appendChild(probe);
          const [r, g, b] = parse(getComputedStyle(probe).color);
          probe.remove();
          assertTrue(r + g + b < 3 * 128, `un champ sans couleur à lui garde le texte sombre du thème clair (rgb ${r}, ${g}, ${b})`);
        } finally { GRIST_DARK(false); }
      });
    });

    STATES.forEach(([state, prepare]) => {
      it(`${state} : le thème sombre de Grist (color-scheme posé sur <html>) ne change aucun champ, contraste ≥ 4,5:1`, async function () {
        await withStyles(async () => {
          await loadFixtureState();
          GRIST_DARK(true);
          try {
            await prepare();
            assertTrue(fieldCount() > 30, 'le balayage voit les champs de tous les onglets (' + fieldCount() + ')');
            const bad = offenders(state);
            assertEqual(bad.length, 0, `${bad.length} champ(s) illisible(s) :\n${bad.slice(0, 12).join('\n')}`);
            const messages = messageOffenders(state);
            assertEqual(messages.found.length, 0, `${messages.found.length} message(s) d'erreur illisible(s) :\n${messages.found.join('\n')}`);
            assertTrue(state === 'création' || messages.seen > 0, 'le balayage voit bien le message ou le bandeau d\'erreur de l\'état (sinon il ne prouverait rien)');
          } finally { GRIST_DARK(false); }
        });
      });

      it(`${state} : même si le thème sombre atteint la modale elle-même, aucun champ ne compte sur les couleurs du navigateur`, async function () {
        await withStyles(async () => {
          await loadFixtureState();
          try {
            await prepare();
            modalEl().style.setProperty('color-scheme', 'dark', 'important');
            const bad = offenders(state);
            assertEqual(bad.length, 0, `${bad.length} champ(s) illisible(s) :\n${bad.slice(0, 12).join('\n')}`);
            const messages = messageOffenders(state);
            assertEqual(messages.found.length, 0, `${messages.found.length} message(s) d'erreur illisible(s) :\n${messages.found.join('\n')}`);
          } finally { modalEl().style.removeProperty('color-scheme'); }
        });
      });
    });
  });
})();
