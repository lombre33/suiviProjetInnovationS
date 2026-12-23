/**
 * Non-regression suite : « place au contenu » (audit d'interface du 23/12/2026, lot 1).
 *
 * Ce qui entoure le contenu ne lui prend plus de rangée à 1 100 px (la largeur d'un widget encastré) :
 *   1. « Réinitialiser » est partout le même bouton (une icône, absente quand aucun filtre n'est actif), plus un grand bouton qui poussait la barre à deux lignes ;
 *   2. masquer UN volet d'Administratif ne fait plus passer la barre de 58 à 100 px ; à partir de deux, les noms restent entiers ;
 *   3. la To Do ne répète plus son nom (déjà dans l'onglet) ni une légende permanente : elle est dans une bulle « ? » ;
 *   4. l'Import UB Invest : le pied tient sur une rangée, la note au repos (qui répétait le compteur) n'est plus que lue ; un message, un échec et la note de la ligne prêtée restent visibles.
 * Les mesures lisent les VRAIES feuilles de style et le vrai index.html dans un cadre à la largeur voulue.
 */
(function () {
  'use strict';

  const SHEETS = ['css/fonts.css', 'style.css', 'kanban.css', 'css/administratif.css', 'css/installation.css', 'css/todo.css', 'css/access.css', 'css/import-historique.css'];
  const rect = el => el.getBoundingClientRect();
  const byId = id => document.getElementById(id);
  let page = null;
  async function realPage() {
    if (!page) page = new DOMParser().parseFromString(await (await fetch('../index.html', { cache: 'no-store' })).text(), 'text/html');
    return page;
  }

  // Un morceau de page dans une iframe à la largeur demandée (les paliers `@media` s'y appliquent vraiment), avec la vraie police.
  async function inFrame(width, html, run) {
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = `position:absolute;left:0;top:0;width:${width}px;height:500px;border:0;visibility:hidden;pointer-events:none`;
    frame.srcdoc = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8">${SHEETS.map(href => `<link rel="stylesheet" href="../${href}">`).join('')}</head><body><div id="main-container" class="container">${html}</div></body></html>`;
    document.body.appendChild(frame);
    try {
      await new Promise(resolve => { frame.addEventListener('load', resolve, { once: true }); });
      const doc = frame.contentDocument;
      await Promise.all([500, 600, 700, 800].map(weight => doc.fonts.load(`${weight} 13px Manrope`)));
      await doc.fonts.ready;
      return await run(doc, frame.contentWindow);
    } finally { frame.remove(); }
  }

  describe('Place au contenu — « Réinitialiser » est partout le même bouton', function () {
    it('dans une barre de filtres, remettre à zéro est une icône nommée, absente au repos : plus aucun grand bouton « Réinitialiser »', async function () {
      const doc = await realPage();
      const bars = Array.from(doc.querySelectorAll('.project-filters'));
      assertTrue(bars.length >= 6, `barres de filtres lues dans index.html : ${bars.length}`);
      const wordy = bars.flatMap(bar => Array.from(bar.querySelectorAll('button'))).filter(button => /^(tout )?réinitialiser/i.test(button.textContent.trim()));
      assertDeepEqual(wordy.map(button => button.id), [], 'boutons en toutes lettres');
      const resets = bars.map(bar => bar.querySelector('.filter-reset, .db-reset, .annu-reset')).filter(Boolean);
      assertTrue(resets.length >= 6, `Projets, Administratif, Installation, To Do, Dashboard, Annuaire : ${resets.length}`);
      resets.forEach(button => {
        assertTrue(button.hidden, `#${button.id} : absent tant qu'aucun filtre n'est actif`);
        assertTrue(!!button.getAttribute('aria-label') && !!button.title, `#${button.id} : son nom se lit (infobulle et lecteur d'écran)`);
        assertTrue(!!button.querySelector('svg') && !button.textContent.trim(), `#${button.id} : une icône`);
      });
    });

    const type = (id, value) => { const input = byId(id); input.value = value; fire(input, 'input'); };
    async function load() {
      const tables = await window.CoreGrist.loadAllTables();
      Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
    }

    it('Administratif : il apparaît avec un filtre, et disparaît une fois les filtres retirés', async function () {
      await load();
      byId('admin-clear-filters').click();
      window.renderAdministratif();
      assertTrue(byId('admin-clear-filters').hidden, 'au repos : absent');
      type('admin-filter-search', 'inn');
      assertFalse(byId('admin-clear-filters').hidden, 'recherche saisie : présent');
      byId('admin-clear-filters').click();
      assertEqual(byId('admin-filter-search').value, '', 'la recherche est vidée');
      assertTrue(byId('admin-clear-filters').hidden, 'plus rien à retirer : absent');
    });

    it('Installation : même règle, et DIESE ou AUTRE éteint compte comme un filtre', async function () {
      await load();
      byId('install-clear-filters').click();
      window.renderInstallation();
      assertTrue(byId('install-clear-filters').hidden, 'au repos : absent');
      const diese = document.querySelector('[data-install-lieu="diese"]');
      diese.click();
      assertEqual(diese.getAttribute('aria-pressed'), 'false', 'DIESE éteint');
      assertFalse(byId('install-clear-filters').hidden, 'DIESE éteint : présent');
      byId('install-clear-filters').click();
      assertEqual(diese.getAttribute('aria-pressed'), 'true', 'DIESE rallumé');
      assertTrue(byId('install-clear-filters').hidden, 'absent');
    });

    it('To Do : il apparaît quand on regarde les tâches d\'un autre, et ramène aux siennes', async function () {
      await load();
      window.renderTodo();
      const select = byId('todo-view-select');
      select.value = 'me'; fire(select, 'change');
      assertTrue(byId('todo-reset').hidden, '« Mes tâches » : absent');
      select.value = 'all'; fire(select, 'change');
      assertFalse(byId('todo-reset').hidden, 'toutes les tâches : présent');
      byId('todo-reset').click();
      assertEqual(byId('todo-view-select').value, 'me', 'retour à « Mes tâches »');
      assertTrue(byId('todo-reset').hidden, 'absent');
    });
  });

  describe('Place au contenu — la barre d\'Administratif reste sur une ligne', function () {
    // La vraie barre, avec les volets masqués que la page y pose et le bouton d'alerte d'accès (il s'y ajoute quand un droit manque).
    async function bar(labels) {
      await window.CoreGrist.loadAllTables().then(tables => Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data)));
      window.renderAdministratif();
      const before = document.querySelector('[data-admin-tab].is-active');
      document.querySelector('[data-admin-tab="notif"]').click(); // une autre suite a pu laisser l'onglet Conventions : les pastilles sont celles de l'onglet affiché
      const hide = () => Array.from(document.querySelectorAll('#admin-col-notif [data-hide-panel]'));
      for (let i = 0; i < labels; i++) hide()[0].click();
      const chips = byId('admin-hidden-panels').outerHTML;
      Array.from(document.querySelectorAll('#admin-hidden-panels [data-restore-panel]')).forEach(() => document.querySelector('#admin-hidden-panels [data-restore-panel]').click());
      assertTrue(byId('admin-hidden-panels').hidden, 'tous les volets sont revenus (rien ne reste masqué pour les autres tests)');
      if (before) before.click();
      const doc = await realPage();
      const copy = doc.querySelector('#view-administratif .project-filters').cloneNode(true);
      copy.querySelector('#admin-hidden-panels').outerHTML = chips;
      copy.insertAdjacentHTML('beforeend', '<button type="button" class="access-badge access-flag">⚠</button>');
      return copy.outerHTML;
    }

    it('un volet masqué : la barre garde sa hauteur à 700, 1 100 et 1 366 px, la pastille se lit et ne recouvre rien', async function () {
      const bare = await bar(0), one = await bar(1);
      for (const width of [1000, 1100, 1366]) {
        const rest = await inFrame(width, bare, doc => rect(doc.querySelector('.project-filters')).height);
        await inFrame(width, one, doc => {
          const root = doc.querySelector('.project-filters'), chip = root.querySelector('[data-restore-panel]');
          assertTrue(Math.abs(rect(root).height - rest) <= 1, `${width} px : ${Math.round(rect(root).height)} px pour ${Math.round(rest)} au repos`);
          assertTrue(rect(chip).width >= 70, `${width} px : la pastille montre le début du nom (${Math.round(rect(chip).width)} px)`);
          assertIncludes(chip.getAttribute('aria-label'), chip.textContent.trim(), 'le nom entier est dit');
          const items = Array.from(root.children).filter(el => rect(el).width > 1).map(rect).sort((a, b) => a.left - b.left);
          items.slice(1).forEach((r, i) => assertTrue(r.left >= items[i].right - 0.5, `${width} px : deux éléments de la barre se recouvrent (${Math.round(items[i].right)} / ${Math.round(r.left)})`));
          assertTrue(items[items.length - 1].right <= rect(root).right, `${width} px : rien ne sort de la barre`);
        });
      }
    });

    it('trois volets masqués : chaque pastille garde son nom entier (trois « Convention… » ne diraient plus lequel est lequel)', async function () {
      await inFrame(1100, await bar(3), doc => {
        const chips = Array.from(doc.querySelectorAll('[data-restore-panel] span'));
        assertEqual(chips.length, 3);
        chips.forEach(span => assertTrue(span.scrollWidth <= span.clientWidth + 1 || doc.defaultView.getComputedStyle(span).overflow === 'visible', `« ${span.textContent} » n'est pas coupé`));
      });
    });
  });

  describe('Place au contenu — une page ne répète pas son nom, une légende tient dans une bulle', function () {
    it('aucune page de l\'en-tête n\'écrit en grand le nom que son onglet montre déjà', async function () {
      const doc = await realPage();
      const doubled = Array.from(doc.querySelectorAll('.nav-btn[data-view]')).map(button => {
        const view = doc.getElementById(button.dataset.view), title = view && !view.classList.contains('placeholder-view') && view.querySelector('h2:not(.visually-hidden)');
        return title && title.textContent.trim() === button.textContent.trim() ? title.textContent.trim() : null;
      }).filter(Boolean);
      assertDeepEqual(doubled, []);
      assertTrue(!!doc.querySelector('#view-todo h2.visually-hidden'), 'le titre reste là pour un lecteur d\'écran');
    });

    it('To Do : la légende des deux points est dans la bulle « ? » de la barre, qui s\'ouvre au clic', async function () {
      const doc = await realPage();
      assertEqual(doc.querySelectorAll('#view-todo .todo-legend').length, 0, 'plus de rangée de légende');
      const help = doc.querySelector('#view-todo .todo-filters .help-icon');
      assertTrue(!!help, 'un « ? » dans la barre');
      ['Rôle', 'Tag next step', 'bleu', 'orange'].forEach(word => assertIncludes(help.dataset.helpText, word));
      const live = document.importNode(help, true);
      document.body.appendChild(live);
      try {
        live.click();
        const tip = Array.from(document.querySelectorAll('[role="tooltip"]')).find(el => el.textContent.includes('Tag next step') && rect(el).height > 0);
        assertTrue(!!tip, 'la bulle montre la légende');
      } finally { live.click(); live.remove(); fire(document, 'keydown', { key: 'Escape' }); }
    });
  });

  describe('Place au contenu — le pied et les puces de l\'Import tiennent sur une rangée', function () {
    const NOTE = '13 projets à régler ne seront pas écrits.';
    const foot = o => `<div class="${o.embed ? 'ih-embed' : ''}"><div class="ih-root"><div class="ih-actions-bar"><div class="ih-left"><span class="ih-tally" title="détail"><b>${o.tally || '37 projets'}</b> · 36 affichés, 1 hors filtres : <b class="is-bad">13 à régler</b> (1,7 M€) · 24 à écrire (1,7 M€) · 5 déjà à jour · 2 écartés</span><button type="button" class="btn btn-secondary" id="ih-next">Prochaine ↓</button><span class="ih-hist"><button type="button" class="ih-hbtn">↶</button><button type="button" class="ih-hbtn">↷</button></span></div>
      <div class="ih-right"><span class="ih-note${o.flash ? ' is-flash' : o.embed ? '' : ' visually-hidden'}">${o.flash || NOTE}</span>${o.last || ''}<button type="button" class="btn btn-primary" id="ih-write-open">Écrire 24 projets…</button></div></div></div></div>`;
    const LONG = 'Écrit : 24 projets, 31 lignes OPE, lot 2026-12-23-1140, relu : 24 sur 24 à jour, rien à vérifier dans ce lot';
    const visible = el => rect(el).width > 2 && rect(el).height > 2;
    const oneRow = doc => {
      const items = Array.from(doc.querySelectorAll('.ih-tally, #ih-next, .ih-hist, #ih-write-open')).map(rect);
      const top = Math.max(...items.map(r => r.top)), bottom = Math.min(...items.map(r => r.bottom));
      assertTrue(top < bottom, 'compteur, Prochaine, ↶ ↷ et Écrire sont sur la même rangée');
    };

    it('au repos, de 1 000 à 1 366 px : une rangée, « Écrire » entier et dans la page, la note reste lue sans prendre de place', async function () {
      for (const width of [1000, 1100, 1366]) await inFrame(width, foot({}), doc => {
        const bar = rect(doc.querySelector('.ih-actions-bar')), write = doc.getElementById('ih-write-open');
        assertTrue(bar.height <= 60, `${width} px : pied de ${Math.round(bar.height)} px`);
        oneRow(doc);
        assertFalse(visible(doc.querySelector('.ih-note')), 'la note ne répète plus le compteur à l\'écran');
        assertEqual(doc.querySelector('.ih-note').textContent, NOTE, 'elle reste dans la page (lecteur d\'écran)');
        assertTrue(rect(write).right <= bar.right && write.scrollWidth <= write.clientWidth + 1, '« Écrire » n\'est pas coupé');
      });
    });

    it('le message d\'un geste et la dernière écriture s\'affichent, toujours sur une rangée', async function () {
      for (const width of [1000, 1100]) await inFrame(width, foot({ flash: `Annulé : ${LONG}`, last: `<small class="ih-lastwrite is-ok">${LONG}</small>`, tally: '1 137 projets' }), doc => {
        assertTrue(visible(doc.querySelector('.ih-note')) && rect(doc.querySelector('.ih-note')).width > 60, `${width} px : le message se voit`);
        assertTrue(rect(doc.querySelector('.ih-actions-bar')).height <= 60, `${width} px : ${Math.round(rect(doc.querySelector('.ih-actions-bar')).height)} px`);
        oneRow(doc);
      });
    });

    it('un échec d\'écriture se lit en entier, quitte à prendre une rangée de plus', async function () {
      await inFrame(1100, foot({ last: `<small class="ih-lastwrite is-error">✕ ${LONG}. Règle d'accès : écriture refusée sur la table Projets, colonne Statut.</small>` }), doc => {
        const last = doc.querySelector('.ih-lastwrite');
        assertTrue(last.scrollWidth <= last.clientWidth + 1 && doc.defaultView.getComputedStyle(last).textOverflow !== 'ellipsis', 'jamais coupé');
        assertTrue(rect(last).right <= 1100, 'dans la page');
      });
    });

    it('la ligne prêtée au Contrôle de gestion garde sa note visible (elle porte les boutons « À trancher »)', async function () {
      await inFrame(1100, foot({ embed: true }), doc => assertTrue(visible(doc.querySelector('.ih-note')), 'note visible'));
    });

    it('les puces et leur résumé : une rangée à 1 100 px ; un refus d\'enregistrement ou un tri actif reste entier', async function () {
      const pills = ['Envois 1 envoi', 'Montants 24 lignes OPE', 'Contrôles 74 écarts', 'Totaux 41 écarts', 'Rangs OPE 0 projet', 'Couleurs'].map(text => `<details class="ih-vol"><summary>${text}</summary></details>`).join('');
      const strip = (cls, extra) => `<div class="ih-strip">${pills}<p class="ih-summary${cls}"><strong>143</strong> lignes<span class="ih-wide-only"> d'UB Invest</span> · <strong>141</strong> <span class="ih-wide-only">N° </span>OPE${extra}</p></div>`;
      await inFrame(1100, strip('', ''), doc => {
        assertTrue(rect(doc.querySelector('.ih-strip')).height <= 32, `une rangée (${Math.round(rect(doc.querySelector('.ih-strip')).height)} px)`);
        const sum = doc.querySelector('.ih-summary'); assertTrue(sum.scrollWidth <= sum.clientWidth + 1, 'résumé entier');
      });
      // Un choix de tri enregistré (le cas de tous les jours) : la mention tient, avec de grands nombres, sans couper ni passer dessous (parcours du 23/12/2026 : « 10 choix enregistrés automatiquement » coupé).
      const amount = '<span class="ih-amt-wrap"> · <button type="button" class="ih-amt-btn"><strong>13,1 M€</strong><span class="ih-wide-only"> attribués affichés</span> ▾</button></span>';
      const choices = ' · <span class="ih-muted ih-choices">94 choix<span class="ih-wide-only"> enregistrés</span></span>';
      for (const width of [1100, 1200, 1280, 1366, 1600]) await inFrame(width, strip('', amount + choices), doc => {
        const sum = doc.querySelector('.ih-summary'); assertTrue(rect(doc.querySelector('.ih-strip')).height <= 32, `${width} px : une rangée`);
        assertTrue(sum.scrollWidth <= sum.clientWidth + 1 && visible(doc.querySelector('.ih-choices')), `${width} px : la mention est entière (${sum.scrollWidth} px pour ${sum.clientWidth})`);
      });
      const long = ` <span class="ih-warn-inline" role="alert">⚠ non enregistré dans Grist : règle d'accès sur la table des brouillons (copie gardée dans ce navigateur) <button type="button" class="ih-linkbtn">Réessayer</button></span>`;
      const view = ' · <button type="button" class="ih-link ih-colview">3 filtres de colonnes · tri « Attribué » ▲ — effacer</button>';
      for (const [cls, extra, button] of [[' has-warn', long, '.ih-linkbtn'], ['', view, '.ih-colview']]) await inFrame(1100, strip(cls, extra), doc => {
        const sum = rect(doc.querySelector('.ih-summary')), b = rect(doc.querySelector(button));
        assertTrue(b.width > 0 && b.right <= sum.right + 1 && doc.defaultView.getComputedStyle(doc.querySelector('.ih-summary')).overflow === 'visible', `${button} : entier et cliquable`);
      });
    });
  });
})();
