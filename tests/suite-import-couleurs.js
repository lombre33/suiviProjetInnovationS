/**
 * Non-regression suite : code couleur UNIQUE du tableau d'import — 07/12/2026.
 *
 * Antoine (point 12) : « ça fait quoi en bleu / italique ? encore une nouvelle DA ? il faut HARMONISER : ORANGE = soucis, BLEU = modification, GRIS ou BLANC = inchangé.
 * Il faut que ce soit clair et fluide, là il y a encore quelques freestyle. »
 *
 *  - toute cellule du tableau (case, puce de ligne OPE, pastille d'état, étiquette, sous-texte) n'a que trois états : orange (souci), bleu (modification : ajout, remplissage,
 *    retrait, rattachement), gris ou blanc (inchangé) ; jamais de vert, de rouge, de violet, ni d'italique ;
 *  - le test mesure les couleurs CALCULÉES par le navigateur avec les vraies feuilles de style, sur un tableau qui montre tous les états (inchangé, modification, ajout, à régler,
 *    en erreur, plus tard, instance sans date, financeur connu / inconnu, type de ligne) : une case qui prend un autre style fait échouer le test ;
 *  - les fenêtres (récap de l'écriture, rattachements, sens inverse, correspondances) obéissent à la même règle : aucune de leurs feuilles de style ne nomme vert, rouge ou violet.
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const P = () => window.ImportHistoriquePage;
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const KEY = 'suiviProjetInnovationS:importColonnes';
  const columnar = rows => {
    const keys = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(k => k !== 'id')));
    const out = { id: rows.map(row => row.id) };
    keys.forEach(k => { out[k] = rows.map(row => (row[k] === undefined ? null : row[k])); });
    return out;
  };
  const SHEETS = ['../style.css', '../css/import-historique.css', '../css/import-rattachements.css', '../css/import-sens-inverse.css', '../css/import-correspondances.css', '../css/import-recap.css'];

  // Un projet par état à montrer. [nom, N° OPE, financeur, instance, date instance, début export, fin export, Grist : fin d'OPE, projet dans Grist ?, type de ligne]
  const SPEC = [
    ['Observatoire marin des usages', 'OPE-1', 'InnovationS', 'CTO FARE', '2025-11-18', UTC(2024, 1, 1), UTC(2027, 12, 31), UTC(2027, 12, 31), true, ''],
    ['Atelier numérique territorial', 'OPE-2', 'IDEX', 'CTO FARE', '2025-11-18', UTC(2024, 1, 1), UTC(2028, 6, 30), UTC(2027, 12, 31), true, ''],
    ['Cartographie des risques côtiers', 'OPE-3', 'InnovationS', 'CTO FARE', '2025-11-18', UTC(2025, 1, 1), UTC(2028, 12, 31), null, false, ''],
    ['Data campus Nouvelle-Aquitaine', 'OPE-4', 'MESRI', 'Comité inconnu de Grist', '2026-01-20', UTC(2025, 9, 1), UTC(2028, 8, 31), null, false, ''],
    ['Fab Lab Coh@bit', 'OPE-5', 'InnovationS', 'CTO FARE', '2025-11-18', UTC(2026, 6, 1), UTC(2025, 1, 31), UTC(2027, 1, 31), true, ''],
    ['Plateforme de médiation scientifique', 'OPE-6', 'InnovationS', 'CTO FARE', '', UTC(2024, 1, 1), UTC(2027, 12, 31), UTC(2027, 1, 1), true, ''],
    ['Étude des marées', 'OPE-7', 'InnovationS', 'Autre comité inconnu', '2026-02-10', UTC(2025, 5, 1), UTC(2028, 4, 30), null, false, ''],
    ['Zèbre', 'OPE-8', 'InnovationS', 'CTO FARE', '2025-11-18', UTC(2024, 1, 1), UTC(2028, 12, 31), UTC(2027, 12, 31), true, 'Prolongation']
  ];
  async function setup(columns) {
    const lines = SPEC.map(([name, ope, fin, inst, instDate, start, end], i) => ({ id: i + 1, Lot: '2026-12-07T09:00:00Z', Programme: 'FARE', Projet: name, Financeur: fin, Financeurs_du_projet: fin, N_OPE: ope, Ligne_budgetaire: 'CRB / SO', Date_debut: start, Date_fin: end, Structure: 'LAB1', Montant_attribue: 40000 + i * 5000, Instance: inst, Date_instance: instDate, N_decision: '2025' + String(i + 1).padStart(4, '0') + '_1' }));
    window.__mockSetTable('Import_Financements', columnar(lines));
    const here = SPEC.map((spec, i) => ({ spec, i })).filter(item => item.spec[8]);
    window.__mockSetTable('Projets', columnar(here.map(({ spec, i }) => ({ id: 10 + i, Acronyme: 'P' + (i + 1), Projet: spec[0], Programme: 1, Ligne_OPE: ['L', i + 1], Type_projet: spec[9] || 'Projet', Statut_operationnel_projet: 'en cours', Instance_ratachee: (i === 1 || i === 5) ? null : 1 }))));  // séance à rattacher (bleu) et séance sans date d'export (info)
    window.__mockSetTable('Lignes_OPE', columnar(here.map(({ spec, i }) => ({ id: i + 1, N_OPE: spec[1], installe_chez: 1, Date_fin_OPE: spec[7], Bailleur: ['L', 1] }))));
    window.__mockSetTable('Programmes', columnar([{ id: 1, Programme: 'FARE' }]));
    window.__mockSetTable('Structures', columnar([{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire fictif' }]));
    window.__mockSetTable('Grands_Programmes', columnar([{ id: 1, Nom: 'InnovationS' }, { id: 2, Nom: 'IdEx' }]));
    window.__mockSetTable('Instances', columnar([{ id: 1, Instances: 'CTO FARE' }]));
    window.__mockSetTable('Suivi_Instance', columnar([{ id: 1, Instance: 1, Numero: '12', date: UTC(2025, 11, 18), Nom: 'CTO FARE#12 - 2025-11-18' }]));
    try { localStorage.removeItem(KEY); if (columns) localStorage.setItem(KEY, JSON.stringify(columns)); } catch (err) { /* sans copie locale */ }
    window.SubNav.wire(); window.DashboardPage.setBailleurs('both'); // le jeu d'essai mêle InnovationS, IDEX et MESRI : le filtre Financeur du sous-header (InnovationS par défaut) ne doit rien masquer
    P().resetState({ keepColumns: !!columns });
    await P().open();
    const all = document.querySelector('[data-ih-filter="all"]'); if (all) all.click();
  }

  // Couleurs calculées par le navigateur : on compare à celles des jetons du code couleur, mesurées sur un élément témoin.
  function palette(root) {
    const probe = document.createElement('span');
    root.appendChild(probe);
    const rgb = (prop, value) => { probe.style.cssText = ''; probe.style[prop] = value; return getComputedStyle(probe)[prop]; };
    const out = {
      text: ['--text', '--text-muted', '--text-faint', '--ih-new', '--ih-maybe', '--accent', '--accent-hover'].map(token => rgb('color', `var(${token})`)),
      background: ['--surface', '--surface-sunken', '--ih-new-soft', '--ih-maybe-soft', '--accent-soft'].map(token => rgb('backgroundColor', `var(${token})`)).concat(['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0.07)']),
      border: ['--border', '--ih-new', '--ih-maybe', '--accent', '--text-faint'].map(token => rgb('borderTopColor', `var(${token})`)).concat(['rgba(0, 0, 0, 0)'])
    };
    probe.remove();
    return out;
  }
  const norm = value => value.replace(/\s+/g, ' ').replace(/, 1\)/, ')').trim();
  // Chaque élément du tableau qui porte un état (fond, texte, liseré) ; renvoie ceux qui sortent du code couleur.
  function offenders(root, allowed) {
    const bad = [];
    const label = el => `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : ''} « ${(el.textContent || '').trim().slice(0, 28)} »`;
    root.querySelectorAll('.ih-t tbody *').forEach(el => {
      if (!(el.offsetWidth || el.offsetHeight)) return;
      const css = getComputedStyle(el);
      if (css.fontStyle === 'italic') bad.push(`${label(el)} : italique`);
      const hasOwnText = Array.from(el.childNodes).some(node => node.nodeType === 3 && node.textContent.trim());
      if (hasOwnText && !allowed.text.map(norm).includes(norm(css.color))) bad.push(`${label(el)} : texte ${css.color}`);
      if (!allowed.background.map(norm).includes(norm(css.backgroundColor))) bad.push(`${label(el)} : fond ${css.backgroundColor}`);
      ['Top', 'Right', 'Bottom', 'Left'].forEach(side => {
        if (parseFloat(css[`border${side}Width`]) > 0 && css[`border${side}Style`] !== 'none' && !allowed.border.map(norm).includes(norm(css[`border${side}Color`]))) bad.push(`${label(el)} : liseré ${css[`border${side}Color`]}`);
      });
    });
    return Array.from(new Set(bad));
  }

  describe('Import : code couleur — orange = souci, bleu = modification, gris ou blanc = inchangé', function () {
    let links, saved, hidden;
    async function withStyles(fn) {
      links = []; hidden = [];
      const app = document.getElementById('app-dom'); saved = app.style.cssText;
      try {
        for (const href of SHEETS) await new Promise(resolve => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href + '?col=' + Date.now(); l.onload = l.onerror = resolve; document.head.appendChild(l); links.push(l); });
        app.style.cssText = 'display:block;position:absolute;left:0;top:0;width:1400px;background:#fff;z-index:9999';
        Array.from(document.querySelectorAll('#app-dom > *')).forEach(el => { hidden.push([el, el.style.display]); el.style.display = el.id === 'view-import-historique' ? 'block' : 'none'; });
        await fn(document.getElementById('view-import-historique'));
      } finally {
        hidden.forEach(([el, display]) => { el.style.display = display; });
        app.style.cssText = saved;
        links.forEach(l => l.remove());
      }
    }
    const BASE = ['desc', 'cmt', 'note', 'bail', 'amt', 'open', 'limit'];

    it('le tableau montre tous les états, et chacun reste dans le code couleur (colonnes par défaut, puis toutes les colonnes facultatives)', async function () {
      await withStyles(async root => {
        for (const columns of [null, BASE]) {
          await setup(columns);
          // « Plus tard » : un projet à régler mis de côté (pastille grise), pour voir aussi cet état.
          const later = root.querySelector('[data-ih-later]'); if (later) later.click();
          const states = new Set(Array.from(root.querySelectorAll('.ih-t tbody td')).map(td => (td.className.match(/\bc-(add|fill|conf|bad|open)\b/) || [])[1] || 'same'));
          ['add', 'fill', 'same'].forEach(state => assertTrue(states.has(state), `le jeu d'essai montre l'état « ${state} » : ${Array.from(states)}`));
          assertTrue(states.has('open') || states.has('conf') || states.has('bad'), 'le jeu d\'essai montre un souci (orange) : ' + Array.from(states));
          const bad = offenders(root, palette(root));
          assertEqual(bad.length, 0, (columns ? 'avec toutes les colonnes' : 'colonnes par défaut') + ' — styles hors code couleur : ' + bad.join(' | '));
        }
      });
    });

    it('les trois états ont bien trois couleurs différentes (orange ≠ bleu ≠ gris/blanc)', async function () {
      await withStyles(async root => {
        await setup(null);
        const bg = sel => { const el = root.querySelector(sel); return el ? getComputedStyle(el).backgroundColor : null; };
        const blue = bg('.ih-t td.c-fill, .ih-t td.c-add'), orange = bg('.ih-t td.c-open, .ih-t td.c-conf, .ih-t td.c-bad'), same = bg('.ih-t td.c:not(.c-fill):not(.c-add):not(.c-open):not(.c-conf):not(.c-bad)');
        assertTrue(!!blue && !!orange && !!same, `trois états présents : ${blue} / ${orange} / ${same}`);
        assertTrue(new Set([blue, orange, same]).size === 3, `trois fonds différents : ${blue} / ${orange} / ${same}`);
        assertEqual(norm(blue), norm(getComputedStyle(root).getPropertyValue('--ih-new-soft').trim() ? (function () { const p = document.createElement('i'); root.appendChild(p); p.style.backgroundColor = 'var(--ih-new-soft)'; const c = getComputedStyle(p).backgroundColor; p.remove(); return c; }()) : ''), 'bleu = modification');
      });
    });

    it('un ajout est bleu comme une modification (le mot « Ajout » le distingue, pas une quatrième couleur)', async function () {
      await withStyles(async root => {
        await setup(null);
        const add = root.querySelector('.ih-t td.c-add'), fill = root.querySelector('.ih-t td.c-fill');
        assertTrue(!!add && !!fill, 'un ajout et une modification à l\'écran');
        assertEqual(getComputedStyle(add).backgroundColor, getComputedStyle(fill).backgroundColor);
        const pill = Array.from(root.querySelectorAll('.ih-pill')).find(el => /Ajout/.test(el.textContent));
        assertTrue(!!pill && /Modification|Ajout/.test(pill.textContent), 'la pastille dit « Ajout »');
        const mod = Array.from(root.querySelectorAll('.ih-pill')).find(el => /Modification/.test(el.textContent));
        assertEqual(getComputedStyle(pill).color, getComputedStyle(mod).color, 'pastille « Ajout » = pastille « Modification »');
      });
    });

    it('une instance sans date (information) est grise et droite : ni ⚠, ni italique, ni bleu', async function () {
      await withStyles(async root => {
        await setup(null);
        const cell = Array.from(root.querySelectorAll('.ih-t tbody tr')).find(tr => tr.textContent.includes('Plateforme de médiation scientifique'));
        const span = cell && cell.querySelector('td.c .v.ih-faint[title*="date de l\'instance"]');
        assertTrue(!!span, 'la case de l\'instance dit que la date manque : ' + (cell ? Array.from(cell.querySelectorAll('td')).map(td => td.className + '=' + td.textContent.trim().slice(0, 30)).join(' | ') : 'ligne absente ; filtres : ' + Array.from(root.querySelectorAll('[data-ih-filter]')).map(b => b.dataset.ihFilter + '=' + b.textContent.trim().replace(/\s+/g, ' ')).join(', ') + ' ; lignes : ' + Array.from(root.querySelectorAll('.ih-t tbody tr')).map(tr => tr.textContent.trim().slice(0, 40)).join(' || ')));
        assertFalse(/⚠/.test(span.textContent), 'pas de ⚠ : ' + span.textContent);
        assertTrue(/sans date/.test(span.textContent), span.textContent);
        assertEqual(getComputedStyle(span).fontStyle, 'normal');
      });
    });

    it('les fenêtres (récap, rattachements, sens inverse, correspondances, import) n\'emploient ni vert, ni rouge, ni violet, ni italique : seulement orange, bleu et gris', async function () {
      const read = async url => { const r = await fetch(url + '?col=' + Date.now()); if (!r.ok) throw new Error(`${url} : HTTP ${r.status}`); return r.text(); };
      const FORBIDDEN = /--ih-sure|#1a8f5e|#e5f6ee|#d84343|#fbe9e9|#6d4aad|#efe9fa|--success|--danger|font-style\s*:\s*italic/i;
      // Deux exceptions : le bouton qui CONFIRME une suppression reste rouge (une action, pas un état) ; la pastille « Totaux conformes » du contrôle de l'import BO (08/12/2026) est verte :
      // c'est un « 100 % exact » (la somme des lignes = la ligne de totaux du fichier), donc « validé » au sens du §5 (les ✓ du TABLEAU d'import UB Invest, eux, restent gris).
      const allowedRule = /\.ih-cbtn\.is-danger|\.ih-fd-ctl\.is-ok/;
      const offenders = [];
      for (const url of SHEETS.slice(1)) {
        const css = (await read(url)).replace(/\/\*[\s\S]*?\*\//g, '');
        css.replace(/([^{}]+)\{([^{}]*)\}/g, (all, selector, body) => { if (FORBIDDEN.test(body) && !allowedRule.test(selector)) offenders.push(`${url.replace('../', '')} : ${selector.trim()}`); return all; });
      }
      assertEqual(offenders.length, 0, 'règles hors code couleur : ' + offenders.join(' | '));
    });
  });
}());
